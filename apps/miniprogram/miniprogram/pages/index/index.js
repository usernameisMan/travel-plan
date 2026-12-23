const { errorText, redeemCode, redeemErrorText, requestPublic } = require("../../utils/api");
const { t, texts } = require("../../utils/i18n");
const { recognize } = require("../../utils/recognize");
const { toCard } = require("../../utils/route");

const PAGE_SIZE = 20;

Page({
  data: { t: texts, input: "", error: "", busy: false, query: "", routes: [], loading: true, listError: "", hasMore: false },

  onLoad() {
    this.loadRoutes("");
  },

  onPullDownRefresh() {
    this.loadRoutes(this.data.query).then(() => wx.stopPullDownRefresh());
  },

  onReachBottom() {
    if (this.data.hasMore && !this.data.loading) this.loadRoutes(this.data.query, this.nextOffset);
  },

  onInput(e) {
    this.setData({ input: e.detail.value, error: "" });
  },

  submit() {
    if (this.data.busy) return;
    const found = recognize(this.data.input);
    this.setData({ error: "" });
    if (found.type === "empty") this.setData({ error: t.emptyInput });
    else if (found.type === "incompleteCode") this.setData({ error: t.incompleteCode });
    else if (found.type === "code") this.redeem(found.code);
    else if (found.type === "shared") wx.navigateTo({ url: `/pages/route/index?share=${found.shareCode}` });
    else if (found.type === "route") wx.navigateTo({ url: `/pages/route/index?id=${found.id}` });
    else this.loadRoutes(found.q);
  },

  async redeem(code) {
    this.setData({ busy: true });
    try {
      const result = await redeemCode(code);
      this.setData({ input: "" });
      const id = result.boundPacketId || result.packetId;
      // A reading subscription opens many routes: they are listed on My routes
      if (id) wx.navigateTo({ url: `/pages/route/index?id=${id}` });
      else wx.switchTab({ url: "/pages/mine/index" });
    } catch (error) {
      this.setData({ error: redeemErrorText(error) });
    } finally {
      this.setData({ busy: false });
    }
  },

  /** Free routes only: a code-gated route is reached with its code or link */
  async loadRoutes(query, offset = 0) {
    // A slower answer to an earlier search must not replace this one
    const request = (this.listRequest = (this.listRequest || 0) + 1);
    this.setData({ query, loading: true, listError: "", ...(offset ? {} : { routes: [], hasMore: false }) });
    try {
      const body = await requestPublic(
        `/api/marketplace?price=free&limit=${PAGE_SIZE}&offset=${offset}&q=${encodeURIComponent(query)}`
      );
      if (request !== this.listRequest) return;
      this.nextOffset = body.nextOffset;
      const cards = body.data.map((route) => toCard(route));
      this.setData({ routes: this.data.routes.concat(cards), hasMore: body.hasMore, loading: false });
    } catch (error) {
      if (request === this.listRequest) this.setData({ loading: false, listError: errorText(error) });
    }
  },

  retry() {
    this.loadRoutes(this.data.query, this.data.routes.length ? this.nextOffset : 0);
  },

  clearSearch() {
    this.setData({ input: "" });
    this.loadRoutes("");
  },

  openRoute(e) {
    wx.navigateTo({ url: `/pages/route/index?id=${e.currentTarget.dataset.id}` });
  },

  onShareAppMessage() {
    return { title: `PlanPinGo · ${t.heading}`, path: "/pages/index/index" };
  },
});
