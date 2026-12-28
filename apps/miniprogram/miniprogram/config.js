// Where the mini program sends all its requests, in WeChat DevTools as well as on phones. Only
// planpingo.site or one of its subdomains may be used here, never the backend's own vercel.app address.
// The domain has to pass /api/* on to the backend. Released versions also need it in the mini program's
// request whitelist (mp.weixin.qq.com), which WeChat only accepts for ICP-filed domains.
// Nothing secret belongs here: the AppSecret lives in the backend's environment variables.
module.exports = {
  API_ORIGIN: "https://www.planpingo.site",
};
