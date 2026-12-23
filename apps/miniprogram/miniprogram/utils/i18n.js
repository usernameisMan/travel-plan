// All text the mini program shows, in Chinese and English. The language follows WeChat's own setting.

const zh = {
  tabSearch: "查攻略",
  tabMine: "我的路线",
  loading: "加载中…",
  retry: "重试",
  network: "网络连接失败，请稍后重试",
  serverError: "服务暂时不可用，请稍后重试",
  signInFailed: "微信登录失败，请稍后重试",
  signInClosed: "微信登录还没有开通，暂时不能使用分享码",

  heading: "查一条能跟着走的路线",
  inputLabel: "输入分享码查看路线，也可以粘贴分享链接，或搜索目的地",
  inputPlaceholder: "PPG-XXXX-XXXX / 链接 / 成都",
  submit: "查看",
  codeNote: "分享码由路线创作者提供，每个只能用一次。首次使用会用微信登录，路线保存在「我的路线」。",
  freeRoutes: "免费路线",
  searchResults: "搜索结果",
  clearSearch: "清除搜索",
  noResults: "没有找到相关的免费路线，换个地名试试",
  noFreeRoutes: "还没有免费路线",
  emptyInput: "先输入分享码、链接或目的地",
  incompleteCode: "分享码不完整，格式是 PPG-XXXX-XXXX",

  unlockedRoutes: "已解锁的路线",
  ownRoutes: "我自己的路线",
  signInPrompt: "登录后，用分享码解锁的路线会保存在这里。",
  signIn: "微信登录",
  mineEmpty: "还没有路线。去「查攻略」输入分享码，解锁后会出现在这里。",
  accountNote: "小程序账号和网站账号目前是分开的，在网站解锁的路线不会出现在这里。",

  overview: "全部",
  day: (n) => `第 ${n} 天`,
  dayCount: (n) => `${n} 天`,
  stopCount: (n) => `${n} 站`,
  by: (name) => `创作者：${name}`,
  validUntil: (date) => `有效期至 ${date}`,
  expired: "已到期",
  locked: "这条路线需要分享码",
  passExpired: "查看权限已到期，输入新的分享码可以继续查看。",
  lockedNote: "输入创作者给你的分享码，就能查看每天的站点和地图。",
  codePlaceholder: "PPG-XXXX-XXXX",
  unlock: "解锁",
  unlocked: "已解锁",
  navigate: "导航",
  ticket: "门票",
  entrance: "入口",
  duration: "时长",
  tips: "提示",
  noStops: "这一天还没有站点",
  notFound: "没有找到这条路线，可能已删除或不再公开",
  mapNote: "虚线只表示先后顺序，不是实际道路。",

  redeemErrors: {
    INVALID_CODE: "分享码无效或已被使用，请核对后重试",
    OWN_ROUTE: "这是你自己的路线，不用分享码，分享码未被消耗",
    ALREADY_SUBSCRIBED: "你的阅读订阅已包含这条路线，分享码未被消耗",
    CREATOR_EMPTY: "这位创作者目前没有需要解锁的路线，分享码未被消耗",
    ALREADY_UNLOCKED: "你已永久解锁这条路线，分享码未被消耗",
    ROUTE_NOT_FOUND: "这个分享码对应的路线已被删除",
    ROUTE_DISABLED: "这条路线已被停用，分享码未被消耗",
  },
  redeemFailed: "没有解锁成功，请稍后重试",
};

const en = {
  tabSearch: "Find a route",
  tabMine: "My routes",
  loading: "Loading…",
  retry: "Try again",
  network: "No connection. Please try again later",
  serverError: "The service is unavailable. Please try again later",
  signInFailed: "WeChat sign-in failed. Please try again later",
  signInClosed: "WeChat sign-in is not open yet, so share codes cannot be used for now",

  heading: "Find a route you can follow",
  inputLabel: "Enter a share code to open a route, paste a share link, or search for a destination",
  inputPlaceholder: "PPG-XXXX-XXXX / link / Chengdu",
  submit: "Open",
  codeNote:
    "Share codes come from the route's creator and work once. The first one signs you in with WeChat, and the route is kept in My routes.",
  freeRoutes: "Free routes",
  searchResults: "Search results",
  clearSearch: "Clear search",
  noResults: "No free routes found. Try another place",
  noFreeRoutes: "No free routes yet",
  emptyInput: "Enter a share code, a link or a destination first",
  incompleteCode: "This code is incomplete. It looks like PPG-XXXX-XXXX",

  unlockedRoutes: "Unlocked routes",
  ownRoutes: "Your own routes",
  signInPrompt: "Sign in to keep the routes you open with a share code here.",
  signIn: "Sign in with WeChat",
  mineEmpty: "No routes yet. Enter a share code in Find a route and it will show up here.",
  accountNote:
    "Mini program and website accounts are separate for now, so routes unlocked on the website are not listed here.",

  overview: "All",
  day: (n) => `Day ${n}`,
  dayCount: (n) => (n === 1 ? "1 day" : `${n} days`),
  stopCount: (n) => (n === 1 ? "1 stop" : `${n} stops`),
  by: (name) => `By ${name}`,
  validUntil: (date) => `Open until ${date}`,
  expired: "Expired",
  locked: "This route needs a share code",
  passExpired: "Your access has ended. Enter a new share code to keep reading.",
  lockedNote: "Enter the share code from the creator to see each day's stops and the map.",
  codePlaceholder: "PPG-XXXX-XXXX",
  unlock: "Unlock",
  unlocked: "Unlocked",
  navigate: "Navigate",
  ticket: "Tickets",
  entrance: "Entrance",
  duration: "Time needed",
  tips: "Tips",
  noStops: "No stops on this day yet",
  notFound: "Route not found. It may have been deleted or is no longer public",
  mapNote: "Dashed lines only show the order of stops, not the roads.",

  redeemErrors: {
    INVALID_CODE: "This code is invalid or already used",
    OWN_ROUTE: "This is your own route. The code was not used",
    ALREADY_SUBSCRIBED: "Your subscription already includes this route. The code was not used",
    CREATOR_EMPTY: "This creator has no locked routes right now. The code was not used",
    ALREADY_UNLOCKED: "You already own this route. The code was not used",
    ROUTE_NOT_FOUND: "The route for this code no longer exists",
    ROUTE_DISABLED: "This route was taken down. The code was not used",
  },
  redeemFailed: "Could not unlock the route. Please try again later",
};

function readLanguage() {
  try {
    const info = wx.getAppBaseInfo ? wx.getAppBaseInfo() : wx.getSystemInfoSync();
    return String(info.language || "zh_CN");
  } catch (error) {
    return "zh_CN";
  }
}

const isZh = readLanguage().toLowerCase().startsWith("zh");
const t = isZh ? zh : en;

/** The plain strings only: page data cannot hold functions */
const texts = {};
Object.keys(t).forEach((key) => {
  if (typeof t[key] === "string") texts[key] = t[key];
});

module.exports = { isZh, t, texts };
