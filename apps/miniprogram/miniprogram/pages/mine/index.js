const { errorText, hasSession, requestSignedIn, signIn } = require("../../utils/api");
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
      this.setData({ loading: false, error: errorText(error) });
    }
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
