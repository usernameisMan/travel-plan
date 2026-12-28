const { errorText, hasSession, isBound, requestSignedIn, signOut } = require("../../utils/api");
const { t, texts } = require("../../utils/text");
const { formatTime, toCard } = require("../../utils/route");

Page({
  data: {
    t: texts,
    signedIn: false,
    loading: false,
    loaded: false,
    error: "",
    account: null,
    /** "" while unknown, else none (only WeChat opens it), bound, or accountOnly */
    binding: "",
    leaving: false,
    unlocked: [],
    favorites: [],
    own: [],
    subscriptions: [],
  },

  onShow() {
    const signedIn = hasSession();
    this.setData({ signedIn });
    if (signedIn) this.load();
  },

  onPullDownRefresh() {
    const done = () => wx.stopPullDownRefresh();
    if (this.data.signedIn) this.load().then(done);
    else done();
  },

  openLogin() {
    const { binding } = this.data;
    wx.navigateTo({ url: `/pages/login/index${binding ? `?binding=${binding}` : ""}` });
  },

  leaveAccount() {
    if (this.data.leaving) return;
    wx.showModal({
      title: this.data.binding === "bound" ? t.unbind : t.signOut,
      content: t.unbindConfirm,
      success: async ({ confirm }) => {
        if (!confirm) return;
        this.setData({ leaving: true });
        try {
          await signOut();
          this.setData({ signedIn: false, loaded: false, binding: "", account: null, error: "", unlocked: [], favorites: [], own: [], subscriptions: [] });
        } catch (error) {
          wx.showToast({ title: errorText(error, {}, t.actionFailed), icon: "none" });
        } finally {
          this.setData({ leaving: false });
        }
      },
    });
  },

  async load() {
    this.setData({ loading: true, error: "" });
    try {
      // The routes are what the page is for: it still opens when one of the last two is missing
      const [library, packets, account, subscriptions] = await Promise.all([
        requestSignedIn("/api/marketplace/my/library"),
        requestSignedIn("/api/packets"),
        requestSignedIn("/api/me/account").catch(() => null),
        requestSignedIn("/api/marketplace/my/subscriptions").catch(() => null),
      ]);
      const unlocked = library.data.purchases
        .filter((route) => !route.isOwner)
        .map((route) => {
          const card = toCard(route, route.isPurchased);
          return route.isPurchased ? card : { ...card, until: t.expired };
        });
      this.setData({
        unlocked,
        favorites: library.data.favorites.map((route) => toCard(route, route.isPurchased)),
        own: packets.data.map((route) => toCard(route)),
        account: account && account.data,
        binding: this.readBinding(account && account.data),
        subscriptions: ((subscriptions && subscriptions.data) || [])
          .filter(({ creator }) => creator)
          .map(({ creator, expiresAt }) => ({
            id: creator.id,
            name: creator.name || t.unnamedCreator,
            until: Date.parse(expiresAt) > Date.now() ? t.validUntil(formatTime(expiresAt)) : t.expired,
          })),
        loading: false,
        loaded: true,
      });
    } catch (error) {
      this.setData({ loading: false, error: errorText(error), signedIn: hasSession() });
    }
  },

  readBinding(account) {
    // An older backend does not say how the account is signed in to
    if (!account || !account.signIns) return "";
    if (!isBound()) return "accountOnly";
    return account.signIns.includes("phone") || account.signIns.includes("auth0") ? "bound" : "none";
  },

  openRoute(e) {
    wx.navigateTo({ url: `/pages/route/index?id=${e.currentTarget.dataset.id}` });
  },

  openCreator(e) {
    wx.navigateTo({ url: `/pages/creator/index?id=${e.currentTarget.dataset.id}` });
  },

  openChecklist() {
    wx.navigateTo({ url: "/pages/checklist/index" });
  },

  openFeedback() {
    wx.navigateTo({ url: "/pages/feedback/index" });
  },
});
