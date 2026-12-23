const { errorText, redeemCode, redeemErrorText, requestPublic } = require("../../utils/api");
const { t, texts } = require("../../utils/i18n");
const { recognize } = require("../../utils/recognize");
const { formatTime, toDays, toMapLayers } = require("../../utils/route");

/** The tab that shows every day at once */
const OVERVIEW = -1;

Page({
  data: {
    t: texts,
    loading: true,
    error: "",
    route: null,
    days: [],
    shownDays: [],
    activeDay: OVERVIEW,
    markers: [],
    polyline: [],
    selected: 0,
    scrollTarget: "",
    introOpen: false,
    code: "",
    codeError: "",
    busy: false,
  },

  onLoad({ id = "", share = "" }) {
    this.id = /^\d+$/.test(id) ? id : "";
    this.share = share;
    // Sharing is switched on again only for free routes: the share card is a picture of this page
    wx.hideShareMenu();
    this.load();
  },

  onShow() {
    // Access ran out while the page was in the background: ask again, which locks it
    if (this.expiresAt && this.expiresAt <= Date.now()) this.load();
  },

  async load() {
    this.setData({ loading: true, error: "" });
    try {
      const { route, itineraryDays } = await this.fetchRoute();
      this.expiresAt = route.expiresAt;
      wx.setNavigationBarTitle({ title: route.name || "PlanPinGo" });
      if (route.shareable) wx.showShareMenu();
      else wx.hideShareMenu();
      const days = route.unlocked ? toDays(itineraryDays) : [];
      this.setData({ route, days, loading: false });
      this.showDay(days.length === 1 ? 0 : OVERVIEW);
    } catch (error) {
      const message = error.status === 404 || error.status === 400 ? t.notFound : errorText(error);
      // Never leave stops on screen that may no longer be open to this reader
      this.expiresAt = null;
      this.setData({ loading: false, error: message, route: null, days: [], shownDays: [], markers: [], polyline: [] });
    }
  },

  async fetchRoute() {
    if (!this.id && this.share) {
      try {
        const { data } = await requestPublic(`/api/shared/${encodeURIComponent(this.share)}`);
        const { packet } = data;
        return {
          route: {
            name: packet.name,
            description: packet.description || "",
            creator: packet.author && packet.author.name ? t.by(packet.author.name) : "",
            unlocked: true,
            shareable: true,
            until: "",
            expiresAt: null,
          },
          itineraryDays: packet.itineraryDays,
        };
      } catch (error) {
        // The route became code-gated after the link went out
        if (error.code !== "CODE_GATED") throw error;
        this.id = String(error.body.packetId);
      }
    }
    // Opened from a damaged link: the same answer as for a route that does not exist
    if (!this.id) throw Object.assign(new Error("No route in the link"), { status: 404 });
    const { data } = await requestPublic(`/api/marketplace/${this.id}`);
    return {
      route: {
        name: data.name,
        description: data.description,
        creator: data.creator && data.creator.name ? t.by(data.creator.name) : "",
        unlocked: data.unlocked,
        passExpired: data.passExpired,
        shareable: data.unlocked && !data.isCodeGated && !data.isOwner && !data.passType,
        until: data.accessExpiresAt ? t.validUntil(formatTime(data.accessExpiresAt)) : "",
        expiresAt: data.accessExpiresAt ? Date.parse(data.accessExpiresAt) : null,
      },
      itineraryDays: data.itineraryDays,
    };
  },

  showDay(activeDay) {
    const { days } = this.data;
    const shownDays = activeDay === OVERVIEW ? days : [days[activeDay]];
    const { markers, polyline } = toMapLayers(shownDays);
    this.setData({ activeDay, shownDays, markers, polyline, selected: 0, scrollTarget: "" }, () => this.fitMap());
  },

  fitMap() {
    const points = this.data.markers.map(({ longitude, latitude }) => ({ longitude, latitude }));
    if (points.length === 0) return;
    wx.createMapContext("map", this).includePoints({ points, padding: [70, 40, 40, 40] });
  },

  toggleIntro() {
    this.setData({ introOpen: !this.data.introOpen });
  },

  chooseDay(e) {
    this.showDay(Number(e.currentTarget.dataset.day));
  },

  onMarkerTap(e) {
    const markerId = Number(e.detail.markerId);
    this.setData({ selected: markerId, scrollTarget: `stop-${markerId}` });
  },

  findStop(e) {
    const markerId = Number(e.currentTarget.dataset.id);
    for (const day of this.data.days) {
      const stop = day.stops.find((s) => s.markerId === markerId);
      if (stop) return stop;
    }
    return null;
  },

  focusStop(e) {
    const stop = this.findStop(e);
    if (!stop) return;
    this.setData({ selected: stop.markerId });
    wx.createMapContext("map", this).moveToLocation({ longitude: stop.longitude, latitude: stop.latitude });
  },

  navigate(e) {
    const stop = this.findStop(e);
    if (stop) wx.openLocation({ longitude: stop.longitude, latitude: stop.latitude, name: stop.title, scale: 16 });
  },

  previewPhoto(e) {
    const stop = this.findStop(e);
    if (stop) wx.previewImage({ urls: stop.photos, current: e.currentTarget.dataset.url });
  },

  onCodeInput(e) {
    this.setData({ code: e.detail.value, codeError: "" });
  },

  async unlock() {
    if (this.data.busy) return;
    const found = recognize(this.data.code);
    if (found.type !== "code") {
      this.setData({ codeError: t.incompleteCode });
      return;
    }
    this.setData({ busy: true, codeError: "" });
    try {
      await redeemCode(found.code, this.id);
      this.setData({ code: "" });
      wx.showToast({ title: t.unlocked });
      await this.load();
    } catch (error) {
      this.setData({ codeError: redeemErrorText(error) });
    } finally {
      this.setData({ busy: false });
    }
  },

  onShareAppMessage() {
    const query = this.id ? `id=${this.id}` : `share=${encodeURIComponent(this.share)}`;
    return { title: (this.data.route && this.data.route.name) || "PlanPinGo", path: `/pages/route/index?${query}` };
  },
});
