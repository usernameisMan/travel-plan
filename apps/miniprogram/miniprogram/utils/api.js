// Requests to the backend, and the WeChat sign-in that goes with them.

const { API_ORIGIN } = require("../config");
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

let signingIn = null;

/** Signs in with WeChat and returns the token; calls made at the same time share one sign-in */
function signIn() {
  if (!signingIn) {
    signingIn = wxLoginCode()
      .then((code) => send("/api/wechat/session", { method: "POST", data: { code } }))
      .then(({ data }) => {
        wx.setStorageSync(SESSION_KEY, { token: data.token, expiresAt: Date.parse(data.expiresAt) });
        return data.token;
      })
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
  return byCode[code] || fallback;
}

/** Uses up a share code. With `routeId`, only a code for that route is accepted. */
async function redeemCode(code, routeId) {
  const path = routeId ? `/api/marketplace/${routeId}/redeem` : "/api/redeem";
  const { data } = await requestSignedIn(path, { method: "POST", data: { code } });
  return data;
}

const redeemErrorText = (error) => errorText(error, t.redeemErrors, t.redeemFailed);

module.exports = { errorText, hasSession, redeemCode, redeemErrorText, requestPublic, requestSignedIn, signIn };
