const { errorText, hasSession, sendPhoneCode, signIn, signInWithAccount } = require("../../utils/api");
const { t, texts } = require("../../utils/text");

const PHONE_PATTERN = /^1[3-9]\d{9}$/;
const CODE_PATTERN = /^\d{6}$/;

/** Digits only, without the +86 a keyboard may fill in */
const cleanPhone = (raw) => raw.replace(/\D/g, "").replace(/^86(?=1)/, "").slice(0, 11);

// Opened from My routes. WeChat's rules (2.5.12) do not let a phone number be required, so there is
// always a way to go on without one.
Page({
  data: {
    t: texts,
    method: "phone",
    note: t.loginMergeNote,
    canSkip: true,
    phone: "",
    code: "",
    consent: false,
    username: "",
    password: "",
    sending: false,
    busy: false,
    resend: "",
    notice: "",
    error: "",
  },

  onLoad({ binding = "" }) {
    this.setData({
      note: binding === "bound" ? t.loginSwitchNote : t.loginMergeNote,
      canSkip: !hasSession(),
    });
  },

  onUnload() {
    clearInterval(this.timer);
  },

  chooseMethod(e) {
    this.setData({ method: e.currentTarget.dataset.method, error: "" });
  },

  onInput(e) {
    const { field } = e.currentTarget.dataset;
    const value = field === "phone" ? cleanPhone(e.detail.value) : e.detail.value;
    this.setData({ [field]: value, error: "" });
  },

  toggleConsent() {
    this.setData({ consent: !this.data.consent, error: "" });
  },

  /** What is missing before the number may be sent anywhere */
  phoneProblem() {
    if (!PHONE_PATTERN.test(this.data.phone)) return t.phoneInvalid;
    return this.data.consent ? "" : t.consentNeeded;
  },

  startCountdown(seconds) {
    clearInterval(this.timer);
    const endsAt = Date.now() + seconds * 1000;
    const tick = () => {
      const left = Math.ceil((endsAt - Date.now()) / 1000);
      this.setData({ resend: left > 0 ? t.resendIn(left) : "" });
      if (left <= 0) clearInterval(this.timer);
    };
    tick();
    this.timer = setInterval(tick, 1000);
  },

  async sendCode() {
    if (this.data.sending || this.data.busy || this.data.resend) return;
    const problem = this.phoneProblem();
    if (problem) {
      this.setData({ error: problem });
      return;
    }
    this.setData({ sending: true, error: "", notice: "" });
    try {
      const { retryAfter, signName } = await sendPhoneCode(this.data.phone);
      this.setData({ code: "", notice: t.codeSent(signName) });
      this.startCountdown(retryAfter);
    } catch (error) {
      const retryAfter = Number(error.body && error.body.retryAfter);
      if (retryAfter > 0) this.startCountdown(retryAfter);
      this.setData({ error: errorText(error, t.loginErrors) });
    } finally {
      this.setData({ sending: false });
    }
  },

  async submit() {
    if (this.data.busy) return;
    const { method, phone, code, username, password } = this.data;
    const byPhone = method === "phone";
    const problem = byPhone
      ? this.phoneProblem() || (CODE_PATTERN.test(code) ? "" : t.codeInvalid)
      : username.trim() && password
        ? ""
        : t.passwordNeeded;
    if (problem) {
      this.setData({ error: problem });
      return;
    }
    await this.finish(() => signInWithAccount(byPhone ? { phone, code } : { username: username.trim(), password }));
  },

  async skip() {
    if (!this.data.busy) await this.finish(signIn);
  },

  async finish(run) {
    this.setData({ busy: true, error: "" });
    try {
      await run();
      wx.showToast({ title: t.loggedIn });
      // My routes loads again when it is shown
      wx.switchTab({ url: "/pages/mine/index" });
    } catch (error) {
      this.setData({ error: errorText(error, t.loginErrors) });
    } finally {
      this.setData({ busy: false });
    }
  },
});
