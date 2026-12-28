// Requests to the backend, and the sign-in that goes with them. Normally WeChat signs in silently, to the
// account this WeChat user is bound to (or one of its own until it is bound). Signing in with a phone
// number or a password binds it; when that is not possible yet, the account's own session is kept.

const { API_ORIGIN } = require("../config");
const { clearCopies } = require("./copies");
const { t } = require("./text");

const SESSION_KEY = "session";
// Renew before the token runs out, so it does not end in the middle of a visit
const RENEW_BEFORE_MS = 24 * 60 * 60 * 1000;

class ApiError extends Error {
  /** status 0 = no answer from the server */
  constructor(status, code, body) {
    super(code || `HTTP ${status}`);
    this.status = status;
    this.code = code || "";
    this.body = body || null;
  }
}

function send(path, { method = "GET", data, token } = {}) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: `${API_ORIGIN}${path}`,
      method,
      data,
      header: token ? { Authorization: `Bearer ${token}` } : {},
      success: ({ statusCode, data: body }) => {
        if (statusCode >= 200 && statusCode < 300 && body && body.success) resolve(body);
        else reject(new ApiError(statusCode, body && body.code, body));
      },
      fail: () => reject(new ApiError(0, "NETWORK")),
    });
  });
}

/** Signed in on this phone before, even if the token has run out since */
function hasSession() {
  return Boolean(wx.getStorageSync(SESSION_KEY));
}

function wxLoginCode() {
  return new Promise((resolve, reject) => {
    wx.login({
      success: ({ code }) => (code ? resolve(code) : reject(new ApiError(0, "SIGN_IN_FAILED"))),
      fail: () => reject(new ApiError(0, "SIGN_IN_FAILED")),
    });
  });
}

/** The check refreshAccountSession made in this visit */
let accountCheck = null;

/** `via`: "wechat" can be renewed silently, "account" is a phone or password session not bound to WeChat */
function keepSession({ token, expiresAt }, via) {
  accountCheck = null;
  wx.setStorageSync(SESSION_KEY, { token, expiresAt: Date.parse(expiresAt), via });
  return token;
}

const isAccountSession = (session) => Boolean(session) && session.via === "account";

/** Binds this WeChat user to the account of `token` and keeps the session that comes back */
async function bindWechat(token) {
  const code = await wxLoginCode();
  const { data } = await send("/api/wechat/bind", { method: "POST", data: { code }, token });
  keepSession(data, "wechat");
  return data.outcome;
}

/**
 * Signs in to an existing account, or a new one for a new phone number, and binds this WeChat user to it.
 * `credential`: { phone, code } or { username, password }. Returns whether WeChat is bound now.
 */
async function signInWithAccount(credential) {
  const path = credential.phone ? "/api/auth/phone/session" : "/api/auth/password/session";
  const { data } = await send(path, { method: "POST", data: credential });
  let outcome = "";
  try {
    outcome = await bindWechat(data.token);
  } catch (error) {
    // Signed in all the same; binding is tried again the next time the mini program is opened
    keepSession(data, "account");
  }
  // Same person as before only when nothing was bound to another account
  if (outcome !== "linked" && outcome !== "merged") clearCopies();
  return Boolean(outcome);
}

/** Leaves the account on this phone. A bound WeChat user is taken off it first; its data stays there. */
async function signOut() {
  if (!isAccountSession(wx.getStorageSync(SESSION_KEY))) await requestSignedIn("/api/me/wechat", { method: "DELETE" });
  wx.removeStorageSync(SESSION_KEY);
  clearCopies();
}

/** Once per visit: binds what could not be bound at sign-in, or else renews the session that is running out */
function refreshAccountSession(session) {
  if (!accountCheck) {
    accountCheck = bindWechat(session.token)
      .then(() => wx.getStorageSync(SESSION_KEY).token)
      .catch(async (error) => {
        if (error.status !== 401 && session.expiresAt - Date.now() > RENEW_BEFORE_MS) return session.token;
        try {
          const { data } = await send("/api/auth/session/renew", { method: "POST", token: session.token });
          return keepSession(data, "account");
        } catch (renewError) {
          if (renewError.status === 401) throw accountSessionOver();
          return session.token;
        }
      });
  }
  return accountCheck;
}

/** WeChat's silent sign-in would open another account here, so the person has to sign in again */
function accountSessionOver() {
  wx.removeStorageSync(SESSION_KEY);
  accountCheck = null;
  return new ApiError(401, "SIGN_IN_AGAIN");
}

let signingIn = null;

/** Signs in with WeChat and returns the token; calls made at the same time share one sign-in */
function signIn() {
  if (!signingIn) {
    signingIn = wxLoginCode()
      .then((code) => send("/api/wechat/session", { method: "POST", data: { code } }))
      .then(({ data }) => keepSession(data, "wechat"))
      .catch((error) => {
        // Keep "no connection" and "not open yet" apart from a sign-in that was refused
        if (error.code === "NETWORK" || error.code === "WECHAT_NOT_CONFIGURED") throw error;
        throw new ApiError(error.status || 0, "SIGN_IN_FAILED");
      });
    const done = () => {
      signingIn = null;
    };
    signingIn.then(done, done);
  }
  return signingIn;
}

function getToken() {
  const session = wx.getStorageSync(SESSION_KEY);
  if (isAccountSession(session)) return refreshAccountSession(session);
  if (session && session.token && session.expiresAt - Date.now() > RENEW_BEFORE_MS) {
    return Promise.resolve(session.token);
  }
  return signIn();
}

/** A request that needs an account; signs in first when there is none */
async function requestSignedIn(path, options = {}) {
  const token = await getToken();
  try {
    return await send(path, { ...options, token });
  } catch (error) {
    // Refused before anything was done, so sending it again is safe
    if (error.status !== 401) throw error;
    if (isAccountSession(wx.getStorageSync(SESSION_KEY))) throw accountSessionOver();
    return send(path, { ...options, token: await signIn() });
  }
}

/** A public request that shows more to someone signed in. Reading free routes never starts a sign-in. */
async function requestPublic(path) {
  let token;
  if (hasSession()) {
    try {
      token = await getToken();
    } catch (error) {
      token = undefined;
    }
  }
  return send(path, { token });
}

/** A sentence for the person; `byCode` holds the texts of the codes this call can answer with */
function errorText(error, byCode = {}, fallback = t.serverError) {
  const code = error && error.code;
  if (code === "NETWORK") return t.network;
  if (code === "WECHAT_NOT_CONFIGURED") return t.signInClosed;
  if (code === "SIGN_IN_FAILED") return t.signInFailed;
  if (code === "SIGN_IN_AGAIN") return t.signInAgain;
  return byCode[code] || fallback;
}

/** Uses up a share code. With `routeId`, only a code for that route is accepted. */
async function redeemCode(code, routeId) {
  const path = routeId ? `/api/marketplace/${routeId}/redeem` : "/api/redeem";
  const { data } = await requestSignedIn(path, { method: "POST", data: { code } });
  return data;
}

const redeemErrorText = (error) => errorText(error, t.redeemErrors, t.redeemFailed);

/** Texts a sign-in code. Returns { retryAfter, signName }. */
async function sendPhoneCode(phone) {
  const { data } = await send("/api/auth/phone/code", { method: "POST", data: { phone } });
  return data;
}

const isBound = () => !isAccountSession(wx.getStorageSync(SESSION_KEY));

module.exports = {
  errorText,
  hasSession,
  isBound,
  redeemCode,
  redeemErrorText,
  requestPublic,
  requestSignedIn,
  sendPhoneCode,
  signIn,
  signInWithAccount,
  signOut,
};
