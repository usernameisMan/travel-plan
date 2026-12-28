import { create } from "zustand";
import { API_BASE_URL, HttpError, http } from "@/lib/http";
import type { AuthUser } from "@/lib/auth";

/**
 * Sign-in with a mainland China phone number: our own session from the backend's /api/auth, next to
 * Auth0's. Pages never use this file; they call useAuth(), which puts the two together.
 */

export interface PhoneSession {
  token: string;
  /** Milliseconds since 1970 */
  expiresAt: number;
  /** When the token was issued, to know when to renew it */
  issuedAt: number;
  user: AuthUser;
}

interface SessionResponse {
  data: { token: string; expiresAt: string; user: AuthUser };
}

const STORAGE_KEY = "ppg-phone-session";
/** An active visitor gets a new 30-day session at most once a day */
const RENEW_AFTER_MS = 24 * 60 * 60 * 1000;

function readSaved(): PhoneSession | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null") as PhoneSession | null;
    return saved?.token && saved.user?.sub && saved.expiresAt > Date.now() ? saved : null;
  } catch {
    return null;
  }
}

interface PhoneSessionState {
  session: PhoneSession | null;
  /** False until this browser's saved session was looked up; the server render cannot know it */
  loaded: boolean;
  load: () => void;
}

export const usePhoneSession = create<PhoneSessionState>((set) => ({
  session: null,
  loaded: false,
  load: () => set({ session: readSaved(), loaded: true }),
}));

function saveSession({ data }: SessionResponse): PhoneSession {
  const session = { ...data, expiresAt: new Date(data.expiresAt).getTime(), issuedAt: Date.now() };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // storage is blocked: signed in until the page is reloaded
  }
  usePhoneSession.setState({ session, loaded: true });
  return session;
}

export const hasSavedPhoneSession = () => readSaved() !== null;

/** Forgets the saved session. The page keeps looking signed in until it is left, as with Auth0. */
export function clearSavedPhoneSession() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // storage is blocked: nothing was saved
  }
}

/** Keeps this tab in step when another tab signs in or out. Returns the cleanup. */
export function watchPhoneSession(): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) usePhoneSession.getState().load();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

/** Same shape as the Auth0 error, so isSessionOver() knows both */
const sessionOver = () => Object.assign(new Error("The session is over"), { error: "login_required" });

let pendingRenewal: Promise<string> | null = null;

async function renew(session: PhoneSession): Promise<string> {
  try {
    // Not http's own token handling: a 401 here is the answer, not something to renew and retry
    const response = await fetch(`${API_BASE_URL}/api/auth/session/renew`, {
      method: "POST",
      headers: { Authorization: `Bearer ${session.token}` },
    });
    if (response.status === 401) throw sessionOver();
    if (!response.ok) throw new HttpError(response.status, `HTTP error! status: ${response.status}`);
    return saveSession(await response.json()).token;
  } finally {
    pendingRenewal = null;
  }
}

/** The API token of the phone session, renewed when it is a day old; `fresh` always renews */
export async function getPhoneToken(fresh: boolean): Promise<string> {
  const { session } = usePhoneSession.getState();
  if (!session || session.expiresAt <= Date.now()) throw sessionOver();
  if (!fresh && Date.now() - session.issuedAt < RENEW_AFTER_MS) return session.token;
  pendingRenewal ??= renew(session);
  try {
    return await pendingRenewal;
  } catch (error) {
    // Offline or a server hiccup: the current token still works
    if (!fresh && (error as { error?: string }).error !== "login_required") return session.token;
    throw error;
  }
}

export interface SentCode {
  /** Seconds until another one can be asked for */
  retryAfter: number;
  /** The sender name the text message carries; missing from an older backend */
  signName?: string;
}

/** Texts a code to the number */
export async function sendPhoneCode(phone: string): Promise<SentCode> {
  const res = await http.post<{ data: SentCode }>("/api/auth/phone/code", { phone }, { requiresAuth: false });
  return res.data;
}

/** Signs in with the texted code, making the account the first time a number is seen */
export async function signInWithPhone(phone: string, code: string): Promise<void> {
  saveSession(await http.post<SessionResponse>("/api/auth/phone/session", { phone, code }, { requiresAuth: false }));
}

/** What went wrong, in words for the visitor */
export function getPhoneLoginError(error: unknown, isZh: boolean): string {
  const code = error instanceof HttpError ? error.body?.code : undefined;
  switch (code) {
    case "SMS_NOT_CONFIGURED":
      return isZh ? "短信服务还没有开通，暂时收不到验证码。" : "Text messages are not set up yet, so no code can be sent.";
    case "INVALID_PHONE":
      return isZh ? "请输入 11 位中国大陆手机号。" : "Enter an 11-digit mainland China phone number.";
    case "INVALID_CODE":
      return isZh ? "验证码不对或已过期，请核对后再试。" : "That code is wrong or has expired. Check it and try again.";
    case "CODE_TOO_SOON":
      return isZh ? "验证码刚发过，请稍等再获取。" : "A code was just sent. Wait a moment before asking for another.";
    case "PHONE_LIMIT":
      return isZh ? "这个号码获取验证码太频繁，请过一段时间再试。" : "Too many codes for this number. Try again later.";
    case "BURST_LIMIT":
      return isZh ? "获取验证码的次数太多，请 10 分钟后再试。" : "Too many codes requested. Try again in 10 minutes.";
    case "SITE_LIMIT":
      return isZh ? "今天的短信已达上限，请明天再试。" : "Today's text message limit is reached. Try again tomorrow.";
    case "TOO_MANY_CHECKS":
      return isZh ? "输错次数太多，请 10 分钟后再试。" : "Too many wrong codes. Try again in 10 minutes.";
    default:
      return isZh ? "暂时连不上短信登录服务，请稍后再试。" : "Phone sign-in cannot be reached right now. Try again later.";
  }
}
