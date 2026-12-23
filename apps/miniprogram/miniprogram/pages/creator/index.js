const { errorText, requestPublic } = require("../../utils/api");
const { t, texts } = require("../../utils/text");
const { toCard } = require("../../utils/route");

Page({
  data: { t: texts, loading: true, error: "", creator: null, routes: [] },

  onLoad({ id = "" }) {
    this.id = id;
    this.load();
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh());
  },

  async load() {
    this.setData({ loading: true, error: "" });
    try {
      const { data } = await requestPublic(`/api/marketplace/creators/${encodeURIComponent(this.id)}`);
      this.setData({
        loading: false,
        creator: { name: data.name || t.unnamedCreator, bio: data.bio },
        // Code-gated routes are listed only once this reader has unlocked them, as in the search
        routes: data.routes
          .filter((route) => route.isPurchased)
          // Every row would repeat the name at the top of the page
          .map((route) => toCard({ ...route, creator: null })),
      });
    } catch (error) {
      this.setData({ loading: false, creator: null, error: error.status === 404 ? t.creatorNotFound : errorText(error) });
    }
  },

  openRoute(e) {
    wx.navigateTo({ url: `/pages/route/index?id=${e.currentTarget.dataset.id}` });
  },

  onShareAppMessage() {
    const { creator } = this.data;
    return { title: creator ? creator.name : "PlanPinGo", path: `/pages/creator/index?id=${encodeURIComponent(this.id)}` };
  },
});
