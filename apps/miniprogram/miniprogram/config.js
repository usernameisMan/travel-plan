// Where the mini program sends its requests. Released versions need this domain in the mini program's
// request whitelist (mp.weixin.qq.com), which WeChat only accepts for ICP-filed domains.
// Nothing secret belongs here: the AppSecret lives in the backend's environment variables.
const SITE_ORIGIN = "https://www.planpingo.site";
// The same backend and data without the website's domain in front, so the simulator works while that
// domain is down or waiting for its ICP filing
const BACKEND_ORIGIN = "https://travel-plan-server-less-node.vercel.app";

/**
 * True only in the simulator of WeChat DevTools. Do not switch on envVersion instead: WeChat reviews the
 * "develop" version, so reviewers would get an address that is not whitelisted.
 */
function inDevTools() {
  try {
    const info = wx.getDeviceInfo ? wx.getDeviceInfo() : wx.getSystemInfoSync();
    return info.platform === "devtools";
  } catch (error) {
    return false;
  }
}

module.exports = { API_ORIGIN: inDevTools() ? BACKEND_ORIGIN : SITE_ORIGIN };
