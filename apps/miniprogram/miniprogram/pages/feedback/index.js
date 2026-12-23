const { errorText, hasSession, requestSignedIn, signIn } = require("../../utils/api");
const { t, texts } = require("../../utils/text");
const { formatTime } = require("../../utils/route");

// Same limits as apps/api/api/feedback.ts
const MIN_LENGTH = 5;
// Tells the admin console the feedback came from the mini program (apps/admin FeedbackView)
const PAGE_PATH = "/miniprogram";

Page({
  data: { t: texts, signedIn: false, loading: false, busy: false, loaded: false, error: "", content: "", pending: false, items: [] },

  onLoad() {
    const signedIn = hasSession();
    this.setData({ signedIn });
    if (signedIn) this.load();
  },

  async signIn() {
    if (this.data.loading) return;
    this.setData({ loading: true, error: "" });
    try {
      await signIn();
      this.setData({ signedIn: true });
      await this.load();
    } catch (error) {
      this.setData({ loading: false, error: errorText(error) });
    }
  },

  async load() {
    this.setData({ loading: true, error: "" });
    try {
      const { data, hasPending } = await requestSignedIn("/api/feedback/mine");
      this.setData({
        loading: false,
        loaded: true,
        pending: hasPending,
        items: data.map((item) => ({
          id: item.id,
          content: item.content,
          meta: `${t.feedbackStatus[item.status] || item.status} · ${formatTime(item.createdAt)}`,
        })),
      });
    } catch (error) {
      this.setData({ loading: false, error: errorText(error) });
    }
  },

  onInput(e) {
    this.setData({ content: e.detail.value, error: "" });
  },

  async submit() {
    if (this.data.busy) return;
    const content = this.data.content.trim();
    if (content.length < MIN_LENGTH) {
      this.setData({ error: t.feedbackTooShort });
      return;
    }
    this.setData({ busy: true, error: "" });
    try {
      await requestSignedIn("/api/feedback", { method: "POST", data: { content, pagePath: PAGE_PATH } });
      this.setData({ content: "", pending: true });
      wx.showToast({ title: t.feedbackSent });
      await this.load();
    } catch (error) {
      if (error.code === "FEEDBACK_PENDING") this.setData({ pending: true });
      else this.setData({ error: errorText(error, { INVALID_CONTENT: t.feedbackTooShort }, t.actionFailed) });
    } finally {
      this.setData({ busy: false });
    }
  },
});
