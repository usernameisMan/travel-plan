"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { Paper, Washi, journalButtonClass } from "@/components/journal";
import { ShellStamp } from "@/components/ShellStamp";
import { toast } from "@/components/ui/toaster";
import { Wordmark } from "@/components/Wordmark";
import { useLanguageStore } from "@/store/languageStore";
import { isSafeReturnTo } from "@/lib/loginHref";
import { hasSavedSession, readLastLoginReturnTo, useAuth } from "@/lib/auth";
import { PhoneLoginForm } from "@/components/PhoneLoginForm";

/** How long the hand-off to Auth0 may take before the visitor gets buttons to act on */
const FALLBACK_DELAY_MS = 3000;

// Where to go after signing in: ?returnTo=/path from the page that sent the visitor here
function readReturnTo(): string | undefined {
  if (typeof window === "undefined") return undefined;
  const value = new URLSearchParams(window.location.search).get("returnTo");
  return isSafeReturnTo(value) ? value : undefined;
}

/** Auth0's error code when the callback failed; AuthProvider sends the visitor here with ?error=… */
function readCallbackError(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("error");
}

/** Where this sign-in leads; after a failed Auth0 login the page that started it is remembered */
function readDestination(): string {
  return readReturnTo() ?? (readCallbackError() ? readLastLoginReturnTo() : undefined) ?? "/packets";
}

/** A short name for where the visitor goes next, so the status line can say it */
function describeDestination(path: string, isZh: boolean): string {
  if (path.startsWith("/createTravelPlan")) return isZh ? "路线编辑器" : "the route editor";
  if (path.startsWith("/packets")) return isZh ? "我的路线" : "My routes";
  if (path.startsWith("/travelPlans")) return isZh ? "精选路线" : "Routes";
  if (path.startsWith("/creator")) return isZh ? "分享码管理" : "Access codes";
  if (path.startsWith("/credits")) return isZh ? "购买积分" : "Credits";
  return isZh ? "刚才的页面" : "the page you were on";
}

const primaryButtonClass = journalButtonClass("primary", "md", "px-6");
const secondaryButtonClass = journalButtonClass("paper", "md", "px-6");

/** The cutting mat with one sheet of paper on it: every state of the sign-in hand-off sits here */
function LoginSheet({ children, role, washi = "stripe" }: { children: ReactNode; role?: "alert" | "status"; washi?: "stripe" | "grid" | "mint" }) {
  return (
    <div className="j-mat flex justify-center items-center min-h-full px-4 py-10">
      <Paper role={role} className="w-full max-w-md text-center px-7 pt-9 pb-8 sm:px-10">
        <Washi pattern={washi} className="-top-3 left-1/2 w-28 -translate-x-1/2 -rotate-3" />
        {children}
      </Paper>
    </div>
  );
}

export default function LoginPage() {
  const { login, isAuthenticated, isLoading, error, getToken } = useAuth();
  const setToken = useAuthStore((state) => state.setToken);
  const { language, initialized: languageInitialized } = useLanguageStore();
  const isZh = language === "zh";

  // Read after mount (the server render has no URL); it never changes while this page is open
  const [query, setQuery] = useState<{ callbackError: string | null; returnTo: string; savedSession: boolean } | null>(null);
  const [showFallback, setShowFallback] = useState(false);
  const startedRef = useRef(false);

  useEffect(() => {
    setQuery({ callbackError: readCallbackError(), returnTo: readDestination(), savedSession: hasSavedSession() });
  }, []);

  const callbackError = query?.callbackError ?? null;
  const returnTo = query?.returnTo ?? "/packets";

  // replace: Back on the Auth0 page returns to the page before /login, not to this spinner
  const signIn = () => login({ returnTo, replace: true, auth0: true });

  // Chinese pages sign in right here with a phone number; Auth0 is only the way in for older accounts
  const phoneFirst = languageInitialized && isZh;

  const hasError = Boolean(error || callbackError);

  useEffect(() => {
    if (startedRef.current || !query) return;
    if (languageInitialized && !phoneFirst && !isLoading && !isAuthenticated && !hasError) {
      startedRef.current = true;
      signIn();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, languageInitialized, phoneFirst, isLoading, isAuthenticated, hasError]);

  // If the hand-off stalls, or the page comes back from the back-forward cache with the spinner
  // frozen, offer buttons instead of spinning forever
  useEffect(() => {
    const timer = window.setTimeout(() => setShowFallback(true), FALLBACK_DELAY_MS);
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setShowFallback(true);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const finishLogin = async () => {
      if (isAuthenticated) {
        try {
          const token = await getToken();
          if (!cancelled) {
            setToken(token);
          }
        } catch (err) {
          console.error('Failed to get access token:', err);
        } finally {
          if (!cancelled && typeof window !== "undefined") {
            // replace: Back from the destination skips this page
            window.location.replace(readDestination());
          }
        }
      }
    };

    finishLogin();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, getToken, setToken]);

  // Without a saved session there is nothing to wait for, and Auth0 may take long to answer from China
  if (phoneFirst && !isAuthenticated && query && (!isLoading || !query.savedSession)) {
    return (
      <LoginSheet>
        <Wordmark className="justify-center" />
        <h1 className="mt-4 mb-6 font-display font-normal text-[26px] tracking-[0.03em] text-ink">
          {isZh ? "手机号登录" : "Sign in with your phone"}
        </h1>
        {callbackError && (
          <p role="alert" className="mb-5 rounded-card border-[1.5px] border-dashed border-peach-deep px-3.5 py-3 text-left text-sm text-peach-deep">
            {isZh
              ? "刚才的邮箱登录没有完成，可以再试一次；一直不行请联系 l2025y@foxmail.com。"
              : "The email sign-in was not completed. Try again; if it keeps failing, write to l2025y@foxmail.com."}
          </p>
        )}
        <PhoneLoginForm />
        <div className="mt-6 border-t-[1.5px] border-dashed border-ink/20 pt-5">
          <button
            type="button"
            onClick={() => {
              login({ returnTo, auth0: true }).catch((err) => {
                console.error("Could not open the Auth0 sign-in page:", err);
                toast.error(isZh ? "没能打开邮箱登录页，请再试一次。" : "Could not open the email sign-in page. Please try again.");
              });
            }}
            className={journalButtonClass("paper", "md", "w-full")}
          >
            {isZh ? "老用户用邮箱登录" : "Existing users: sign in by email"}
          </button>
          <p className="mt-2 text-xs leading-relaxed text-ink-muted">
            {isZh
              ? "以前注册过的账号请从这里登录（会打开 auth0.com）。改用手机号会得到一个新的空账号。"
              : "Use this for an account you already have (opens auth0.com). A phone number gives you a new, empty account."}
          </p>
        </div>
        <Link href="/?home=1" className="tap-area mt-4 inline-block text-sm font-semibold text-mint-deep underline-offset-2 hover:underline">
          {isZh ? "回到首页" : "Back to home"}
        </Link>
      </LoginSheet>
    );
  }

  if (hasError && !isAuthenticated && !phoneFirst) {
    // The raw message is for debugging, not for the visitor
    console.error("Login failed:", error ?? callbackError);
    const denied = callbackError === "access_denied";
    return (
      <LoginSheet role="alert" washi="grid">
        <ShellStamp icon={AlertCircle} tone="peach" className="mx-auto mb-4" />
        <h1 className="font-display font-normal text-[26px] tracking-[0.03em] text-ink mb-2 text-balance">
          {denied ? (isZh ? "登录没有完成" : "Sign-in was not completed") : isZh ? "没能登录" : "Could not sign you in"}
        </h1>
        <p className="text-sm text-ink-soft mb-6">
          {denied
            ? isZh
              ? "登录被取消了，或者这个账号暂时不能登录。可以再试一次，换个账号也行；一直不行请联系 l2025y@foxmail.com。"
              : "Sign-in was cancelled, or this account cannot sign in right now. Try again, or use another account; if it keeps failing, write to l2025y@foxmail.com."
            : isZh
            ? "可能是登录页停留太久，或网络中断了。再试一次通常就好；一直不行请联系 l2025y@foxmail.com。"
            : "The sign-in page may have timed out, or the connection dropped. Trying again usually works; if not, write to l2025y@foxmail.com."}
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <button type="button" onClick={signIn} className={primaryButtonClass}>
            {isZh ? "重新登录" : "Try again"}
          </button>
          <Link href="/?home=1" className={secondaryButtonClass}>
            {isZh ? "回到首页" : "Back to home"}
          </Link>
        </div>
      </LoginSheet>
    );
  }

  if (isAuthenticated) {
    return (
      <LoginSheet role="status" washi="mint">
        <ShellStamp icon={CheckCircle2} tone="mint" className="mx-auto mb-4" />
        <p className="text-base font-bold text-ink">
          {isZh
            ? `已登录，正在打开${describeDestination(returnTo, true)}…`
            : `Signed in. Opening ${describeDestination(returnTo, false)}…`}
        </p>
      </LoginSheet>
    );
  }

  // The language or a saved session is still being looked up
  if (!languageInitialized || phoneFirst) {
    return (
      <LoginSheet role="status">
        <Wordmark className="justify-center" />
        <Loader2 className="mx-auto mt-6 w-7 h-7 text-peach-deep animate-spin" aria-hidden="true" />
        <p className="mt-4 text-base font-bold text-ink">{isZh ? "正在检查登录状态…" : "Checking your sign-in…"}</p>
      </LoginSheet>
    );
  }

  // Until Auth0 takes over, say where the visitor is going and why the address changes
  return (
    <LoginSheet>
      <div role="status">
        <Wordmark className="justify-center" />
        <div className="mt-6 flex justify-center" aria-hidden="true">
          <Loader2 className="w-7 h-7 text-peach-deep animate-spin" />
        </div>
        <p className="mt-4 text-base font-bold text-ink">
          {isZh ? "正在打开 Auth0 登录页…" : "Opening the Auth0 sign-in page…"}
        </p>
        <p className="mt-1.5 text-sm text-ink-soft">
          {!query
            ? null
            : isZh
            ? `地址会暂时变成 auth0.com，登录后回到${describeDestination(returnTo, true)}。`
            : `The address briefly changes to auth0.com; afterwards you come back to ${describeDestination(returnTo, false)}.`}
        </p>
      </div>
      {showFallback && (
        <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
          <button type="button" onClick={signIn} className={primaryButtonClass}>
            {isZh ? "没有跳转？去登录" : "Not moving? Sign in"}
          </button>
          <Link href="/?home=1" className={secondaryButtonClass}>
            {isZh ? "回到首页" : "Back to home"}
          </Link>
        </div>
      )}
    </LoginSheet>
  );
}
