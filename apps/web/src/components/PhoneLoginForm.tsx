"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { JournalButton } from "@/components/journal";
import { HttpError } from "@/lib/http";
import { getPhoneLoginError, sendPhoneCode, signInWithPhone } from "@/lib/phoneSession";
import { useLanguageStore } from "@/store/languageStore";

const PHONE_PATTERN = /^1[3-9]\d{9}$/;
const CODE_PATTERN = /^\d{6}$/;

/** Digits only, without the +86 a phone's autofill may put in front */
const cleanPhone = (raw: string) => raw.replace(/\D/g, "").replace(/^86(?=1)/, "").slice(0, 11);

type Field = "phone" | "code" | "consent";

/**
 * Signs in or up with a phone number and a texted code. Once it succeeds useAuth() reports the visitor
 * as signed in, and the page around the form takes them on. The form is there whether or not the
 * backend can send messages yet; asking for a code says so when it cannot.
 */
export function PhoneLoginForm() {
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState<"sending" | "signingIn" | null>(null);
  const [error, setError] = useState<{ message: string; field?: Field } | null>(null);
  /** The number the last code went to, who the message is from, and when it may be asked for again */
  const [sent, setSent] = useState<{ phone: string; resendAt: number; delivered: boolean; signName?: string } | null>(null);
  const [now, setNow] = useState(0);
  const phoneRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const consentRef = useRef<HTMLInputElement>(null);

  const resendAt = sent?.resendAt ?? 0;
  useEffect(() => {
    if (!resendAt) return;
    const timer = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= resendAt) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendAt]);

  // Another number can be tried at once, so a typo does not cost a minute
  const sentHere = sent?.phone === phone ? sent : null;
  const secondsLeft = sentHere ? Math.max(0, Math.ceil((sentHere.resendAt - now) / 1000)) : 0;

  const startCooldown = (seconds: number, delivered: boolean, signName?: string) => {
    setNow(Date.now());
    setSent({ phone, resendAt: Date.now() + seconds * 1000, delivered, signName });
  };

  const showFieldError = (field: Field, message: string) => {
    setError({ field, message });
    ({ phone: phoneRef, code: codeRef, consent: consentRef })[field].current?.focus();
  };

  /** The number and the consent are needed before anything is sent */
  const checkBasics = (): boolean => {
    if (!PHONE_PATTERN.test(phone)) {
      showFieldError("phone", isZh ? "请输入 11 位中国大陆手机号。" : "Enter an 11-digit mainland China phone number.");
      return false;
    }
    if (!consent) {
      showFieldError("consent", isZh ? "请先阅读并勾选下面的说明。" : "Please read and tick the note below first.");
      return false;
    }
    return true;
  };

  const showRequestError = (err: unknown) => {
    const body = err instanceof HttpError ? err.body : undefined;
    // Which variables to set in the backend's Vercel project, for whoever is setting the site up
    if (body?.missingConfig) console.warn("Phone sign-in is missing backend variables:", body.missingConfig);
    const field: Field | undefined = body?.code === "INVALID_PHONE" ? "phone" : body?.code === "INVALID_CODE" ? "code" : undefined;
    setError({ field, message: getPhoneLoginError(err, isZh) });
  };

  const handleSend = async () => {
    if (busy || !checkBasics()) return;
    setBusy("sending");
    setError(null);
    try {
      const { retryAfter, signName } = await sendPhoneCode(phone);
      startCooldown(retryAfter, true, signName);
      setCode("");
      codeRef.current?.focus();
    } catch (err) {
      const retryAfter = err instanceof HttpError ? Number(err.body?.retryAfter) : 0;
      if (retryAfter > 0) startCooldown(retryAfter, sentHere?.delivered ?? false, sentHere?.signName);
      showRequestError(err);
    } finally {
      setBusy(null);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !checkBasics()) return;
    if (!CODE_PATTERN.test(code)) {
      showFieldError("code", isZh ? "请输入短信里的 6 位验证码。" : "Enter the 6-digit code from the text message.");
      return;
    }
    setBusy("signingIn");
    setError(null);
    try {
      await signInWithPhone(phone, code);
    } catch (err) {
      showRequestError(err);
    } finally {
      setBusy(null);
    }
  };

  const sentNotice = () => {
    const name = sentHere?.signName;
    if (isZh) return `验证码已发送，5 分钟内有效。${name ? `短信由【${name}】代发，请留意查收。` : ""}`;
    return `Code sent. It works for 5 minutes.${name ? ` The text message comes from 【${name}】 on our behalf.` : ""}`;
  };

  const describe = (field: Field) => (error?.field === field ? "phone-login-error" : undefined);

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4 text-left">
      <div className="space-y-1.5">
        <label htmlFor="login-phone" className="block text-sm font-semibold text-ink">
          {isZh ? "手机号（中国大陆 +86）" : "Phone number (mainland China, +86)"}
        </label>
        <input
          ref={phoneRef}
          id="login-phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          value={phone}
          onChange={(e) => {
            setPhone(cleanPhone(e.target.value));
            setError(null);
          }}
          readOnly={busy !== null}
          aria-invalid={error?.field === "phone"}
          aria-describedby={describe("phone")}
          className="j-field text-[17px]"
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="login-code" className="block text-sm font-semibold text-ink">
          {isZh ? "短信验证码" : "Code from the text message"}
        </label>
        <div className="flex gap-2.5">
          <input
            ref={codeRef}
            id="login-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
              setError(null);
            }}
            readOnly={busy === "signingIn"}
            aria-invalid={error?.field === "code"}
            aria-describedby={describe("code")}
            className="j-field min-w-0 flex-1 font-round text-[17px] font-semibold tracking-[0.12em]"
          />
          <JournalButton
            onClick={handleSend}
            loading={busy === "sending"}
            disabled={busy !== null || secondsLeft > 0}
            className="min-h-12 shrink-0 px-3.5 text-sm tabular-nums"
          >
            {secondsLeft > 0
              ? isZh
                ? `${secondsLeft} 秒后重发`
                : `Resend in ${secondsLeft}s`
              : isZh
              ? "获取验证码"
              : "Send code"}
          </JournalButton>
        </div>
        <p role="status" className="text-sm text-mint-deep empty:hidden">
          {sentHere?.delivered && !error ? sentNotice() : null}
        </p>
      </div>

      {error && (
        <p id="phone-login-error" role="alert" className="text-sm text-peach-deep">
          {error.message}
        </p>
      )}

      <JournalButton type="submit" variant="primary" loading={busy === "signingIn"} disabled={busy !== null} className="w-full">
        {isZh ? "登录 / 注册" : "Sign in or sign up"}
      </JournalButton>

      <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-ink-soft">
        <input
          ref={consentRef}
          type="checkbox"
          checked={consent}
          onChange={(e) => {
            setConsent(e.target.checked);
            setError(null);
          }}
          aria-invalid={error?.field === "consent"}
          aria-describedby={describe("consent")}
          className="mt-0.5 h-5 w-5 flex-shrink-0 accent-peach-deep"
        />
        <span>
          {isZh
            ? "我同意用手机号注册和登录：号码会交给阿里云用来发送和核对验证码；PlanPinGo 不保存号码原文，只保存加密后的标识，存放在服务器上。新号码会自动注册。"
            : "I agree to sign up and sign in with my phone number. It is passed to Alibaba Cloud to text and check the code; PlanPinGo keeps only an encrypted identifier of it, not the number, on servers outside mainland China. A new number gets a new account."}
        </span>
      </label>
    </form>
  );
}
