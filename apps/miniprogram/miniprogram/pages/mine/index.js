const { errorText, hasSession, requestSignedIn, signIn } = require("../../utils/api");
const { t, texts } = require("../../utils/i18n");
const { toCard } = require("../../utils/route");

Page({
  data: { t: texts, signedIn: false, loading: false, error: "", unlocked: [], own: [], loaded: false },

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
      const [library, packets] = await Promise.all([
        requestSignedIn("/api/marketplace/my/library"),
        requestSignedIn("/api/packets"),
      ]);
      const unlocked = library.data.purchases
        .filter((route) => !route.isOwner)
        .map((route) => {
          const card = toCard(route, route.isPurchased);
          return route.isPurchased ? card : { ...card, until: t.expired };
        });
      this.setData({ unlocked, own: packets.data.map((route) => toCard(route)), loading: false, loaded: true });
    } catch (error) {
      this.setData({ loading: false, error: errorText(error) });
    }
  },

  openRoute(e) {
    wx.navigateTo({ url: `/pages/route/index?id=${e.currentTarget.dataset.id}` });
  },
});
