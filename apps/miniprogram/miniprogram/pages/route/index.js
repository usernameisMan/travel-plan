const { errorText, hasSession, redeemCode, redeemErrorText, requestPublic, requestSignedIn } = require("../../utils/api");
const { readCopy, removeCopy, saveCopy } = require("../../utils/copies");
const { readDeparture, toDateText, withDates, writeDeparture } = require("../../utils/departure");
const { t, texts } = require("../../utils/text");
const { recognize } = require("../../utils/recognize");
const { formatTime, toDays, toMapLayers } = require("../../utils/route");
const { readStamps, syncStamps, toggleStamp } = require("../../utils/stamps");

/** The tab that shows every day at once */
const OVERVIEW = -1;
/** Stamps are sent together once the reader stops tapping */
const STAMP_SYNC_DELAY_MS = 1500;
/** Opened from Moments: WeChat shows a preview without sign-in, storage or other pages */
const IN_MOMENTS = wx.getLaunchOptionsSync().scene === 1154;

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
    inMoments: IN_MOMENTS,
    today: toDateText(new Date()),
    departure: "",
    stamped: {},
    stampProgress: "",
    stampNote: "",
    nextStop: null,
    favoriteBusy: false,
    copyBusy: false,
    copied: false,
  },

  onLoad({ id = "", share = "" }) {
    this.id = /^\d+$/.test(id) ? id : "";
    this.share = share;
    // Sharing is switched on again only for free routes: the share card is a picture of this page
    this.setSharing(false);
    this.load();
  },

  onShow() {
    // Access ran out while the page was in the background: ask again, which locks it
    if (this.expiresAt && this.expiresAt <= Date.now()) this.load();
  },

  onHide() {
    this.sendStamps();
  },

  onUnload() {
    this.sendStamps();
  },

  setSharing(on) {
    // Moments opens the page in a preview without these calls, sign-in or other pages
    if (IN_MOMENTS) return;
    if (on) wx.showShareMenu({ menus: ["shareAppMessage", "shareTimeline"] });
    else wx.hideShareMenu();
  },

  async load() {
    this.setData({ loading: true, error: "" });
    try {
      const { route, itineraryDays } = await this.fetchRoute();
      if (route.unlocked) saveCopy(route, itineraryDays);
      else removeCopy(route.id);
      this.show(route, itineraryDays);
    } catch (error) {
      const missing = error.status === 404 || error.status === 400;
      if (missing && this.id) removeCopy(this.id);
      const copy = error.code === "NETWORK" && this.id ? readCopy(this.id) : null;
      if (copy) {
        // The route may have become code-gated since, so an old copy is never shared
        const route = { ...copy.route, shareable: false, canCopy: false, offline: t.offlineCopy(formatTime(copy.savedAt)) };
        this.show(route, copy.itineraryDays);
        return;
      }
      // Never leave stops on screen that may no longer be open to this reader
      this.expiresAt = null;
      this.setSharing(false);
      this.setData({
        loading: false,
        error: missing ? t.notFound : errorText(error),
        route: null,
        days: [],
        shownDays: [],
        markers: [],
        polyline: [],
      });
    }
  },

  show(route, itineraryDays) {
    this.expiresAt = route.expiresAt;
    wx.setNavigationBarTitle({ title: route.name || "PlanPinGo" });
    this.setSharing(route.shareable);
    const departure = readDeparture(route.id);
    const days = route.unlocked ? withDates(toDays(itineraryDays), departure) : [];
    this.setData({ route, days, departure, loading: false });
    this.showStamps();
    this.syncStamps();
    const today = days.findIndex((day) => day.isToday);
    this.showDay(today >= 0 ? today : days.length === 1 ? 0 : OVERVIEW);
  },

  async fetchRoute() {
    if (!this.id && this.share) {
      try {
        const { data } = await requestPublic(`/api/shared/${encodeURIComponent(this.share)}`);
        const { packet } = data;
        this.id = String(packet.id);
        return {
          route: {
            id: this.id,
            // This answer does not say whether the reader keeps the route as a favorite already;
            // adding it twice does no harm
            favorite: false,
            canCopy: true,
            creatorId: packet.author ? packet.author.id : "",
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
        id: this.id,
        favorite: data.isFavorited,
        canCopy: data.canClone && !data.isOwner,
        creatorId: data.creator ? data.creator.id : "",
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

  /** `stop` is picked out on the map and in the list once the day is on screen */
  showDay(activeDay, stop) {
    const { days } = this.data;
    const shownDays = activeDay === OVERVIEW ? days : [days[activeDay]];
    const { markers, polyline } = toMapLayers(shownDays);
    this.setData({ activeDay, shownDays, markers, polyline, selected: 0, scrollTarget: "" }, () => {
      if (stop) this.pickStop(stop);
      else this.fitMap();
    });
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
    if (stop) this.moveTo(stop);
  },

  pickStop(stop) {
    this.setData({ scrollTarget: `stop-${stop.markerId}` });
    this.moveTo(stop);
  },

  moveTo(stop) {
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

  chooseDeparture(e) {
    this.setDeparture(e.detail.value);
  },

  clearDeparture() {
    this.setDeparture("");
  },

  setDeparture(departure) {
    writeDeparture(this.data.route.id, departure);
    const days = withDates(this.data.days, departure);
    this.setData({ departure, days });
    const today = days.findIndex((day) => day.isToday);
    this.showDay(today >= 0 ? today : this.data.activeDay);
  },

  /** Puts the stamps kept on the phone on screen, with the progress and the first stop without one */
  showStamps() {
    const { route, days } = this.data;
    const stamped = {};
    readStamps(route.id).stamped.forEach((id) => {
      stamped[id] = true;
    });
    let total = 0;
    let done = 0;
    let nextStop = null;
    days.forEach((day) => {
      day.stops.forEach((stop) => {
        total += 1;
        if (stamped[stop.id]) done += 1;
        else if (!nextStop) nextStop = { markerId: stop.markerId, title: stop.title, day: day.index };
      });
    });
    this.setData({
      stamped,
      nextStop,
      stampProgress: total === 0 ? "" : done === total ? t.stampAllDone(total) : t.stampProgress(done, total),
      stampNote: done > 0 && !hasSession() ? t.stampGuestNote : "",
    });
  },

  toggleStamp(e) {
    const stop = this.findStop(e);
    if (!stop) return;
    toggleStamp(this.data.route.id, stop.id);
    this.showStamps();
    clearTimeout(this.stampTimer);
    this.stampTimer = setTimeout(() => this.sendStamps(), STAMP_SYNC_DELAY_MS);
    this.stampsWaiting = true;
  },

  /** Stamps tapped just before leaving go out right away */
  sendStamps() {
    if (!this.stampsWaiting) return;
    clearTimeout(this.stampTimer);
    this.stampsWaiting = false;
    this.syncStamps();
  },

  async syncStamps() {
    const { route } = this.data;
    if (!route || !route.unlocked) return;
    try {
      await syncStamps(route.id);
      this.showStamps();
    } catch (error) {
      // They stay on the phone and go out the next time
    }
  },

  openNextStop() {
    const { nextStop, days } = this.data;
    const stop = days[nextStop.day].stops.find((s) => s.markerId === nextStop.markerId);
    this.showDay(nextStop.day, stop);
  },

  async toggleFavorite() {
    if (this.data.favoriteBusy) return;
    const { route } = this.data;
    this.setData({ favoriteBusy: true });
    try {
      const { data } = await requestSignedIn(`/api/marketplace/${route.id}/favorite`, {
        method: route.favorite ? "DELETE" : "POST",
      });
      this.setData({ "route.favorite": data.isFavorited });
    } catch (error) {
      wx.showToast({ title: errorText(error, {}, t.actionFailed), icon: "none" });
    } finally {
      this.setData({ favoriteBusy: false });
    }
  },

  async saveCopy() {
    if (this.data.copyBusy || this.data.copied) return;
    this.setData({ copyBusy: true });
    try {
      await requestSignedIn(`/api/marketplace/${this.data.route.id}/clone`, { method: "POST" });
      this.setData({ copied: true });
      wx.showToast({ title: t.copySaved, icon: "none" });
    } catch (error) {
      wx.showToast({ title: errorText(error, {}, t.actionFailed), icon: "none" });
    } finally {
      this.setData({ copyBusy: false });
    }
  },

  openCreator() {
    const { creatorId } = this.data.route;
    if (creatorId && !IN_MOMENTS) wx.navigateTo({ url: `/pages/creator/index?id=${creatorId}` });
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

  /** Moments shows the title and the mini program's logo, never a picture of the page */
  onShareTimeline() {
    return {
      title: (this.data.route && this.data.route.name) || "PlanPinGo",
      query: this.id ? `id=${this.id}` : `share=${encodeURIComponent(this.share)}`,
    };
  },

  onShareAppMessage() {
    const query = this.id ? `id=${this.id}` : `share=${encodeURIComponent(this.share)}`;
    return { title: (this.data.route && this.data.route.name) || "PlanPinGo", path: `/pages/route/index?${query}` };
  },
});
