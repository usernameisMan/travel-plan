const { errorText, hasSession, redeemCode, redeemErrorText, requestPublic, requestSignedIn } = require("../../utils/api");
const { t, texts } = require("../../utils/text");
const { listCopies } = require("../../utils/copies");
const { recognize } = require("../../utils/recognize");
const { toCard } = require("../../utils/route");
const { read, write } = require("../../utils/storage");

const PAGE_SIZE = 20;
const MAX_RECENT = 5;
/** The newest announcement version closed on this phone */
const ANNOUNCEMENT_KEY = "announcementRead";

Page({
  data: {
    t: texts,
    input: "",
    error: "",
    busy: false,
    query: "",
    sort: "newest",
    routes: [],
    loading: true,
    listError: "",
    hasMore: false,
    recent: [],
    announcement: null,
  },

  onLoad() {
    this.loadRoutes("");
    this.loadAnnouncement();
  },

  onShow() {
    this.setData({ recent: listCopies().slice(0, MAX_RECENT) });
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
    if (!this.data.busy) this.open(recognize(this.data.input));
  },

  /** The scanner also takes a picture from the album (onlyFromCamera is off by default) */
  scan() {
    if (this.data.busy) return;
    this.setData({ error: "" });
    wx.scanCode({
      scanType: ["qrCode"],
      success: ({ result }) => {
        const found = recognize(result);
        // Any other QR code: searching for its content would make no sense
        if (["code", "shared", "route", "creator"].includes(found.type)) this.open(found);
        else this.setData({ error: t.scanUnknown });
      },
      fail: ({ errMsg }) => {
        if (!/cancel/.test(errMsg || "")) this.setData({ error: t.scanFailed });
      },
    });
  },

  open(found) {
    this.setData({ error: "" });
    if (found.type === "empty") this.setData({ error: t.emptyInput });
    else if (found.type === "incompleteCode") this.setData({ error: t.incompleteCode });
    else if (found.type === "code") this.redeem(found.code);
    else if (found.type === "shared") wx.navigateTo({ url: `/pages/route/index?share=${found.shareCode}` });
    else if (found.type === "route") wx.navigateTo({ url: `/pages/route/index?id=${found.id}` });
    else if (found.type === "creator") wx.navigateTo({ url: `/pages/creator/index?id=${found.id}` });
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
        `/api/marketplace?price=free&sort=${this.data.sort}&limit=${PAGE_SIZE}&offset=${offset}&q=${encodeURIComponent(query)}`
      );
      if (request !== this.listRequest) return;
      this.nextOffset = body.nextOffset;
      const cards = body.data.map((route) => toCard(route));
      this.setData({ routes: this.data.routes.concat(cards), hasMore: body.hasMore, loading: false });
    } catch (error) {
      if (request === this.listRequest) this.setData({ loading: false, listError: errorText(error) });
    }
  },

  /** Extra information: when it cannot be loaded the page simply goes without it */
  async loadAnnouncement() {
    try {
      const { data } = await requestPublic("/api/announcements/current");
      if (data && !data.read && data.version > read(ANNOUNCEMENT_KEY, 0)) this.setData({ announcement: data });
    } catch (error) {
      // Shown next time
    }
  },

  closeAnnouncement() {
    const { version } = this.data.announcement;
    write(ANNOUNCEMENT_KEY, version);
    this.setData({ announcement: null });
    if (hasSession()) {
      requestSignedIn("/api/announcements/read", { method: "POST", data: { version } }).catch(() => {});
    }
  },

  chooseSort(e) {
    const { sort } = e.currentTarget.dataset;
    if (sort === this.data.sort) return;
    this.setData({ sort });
    this.loadRoutes(this.data.query);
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
