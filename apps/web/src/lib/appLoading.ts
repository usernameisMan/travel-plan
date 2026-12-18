// The first visit shows a small loading sign until the page works and its text is in the right
// language. The script runs before the first paint, components/AppLoading ends the loading, and the
// timer shows the page anyway if the bundles never arrive. Without JavaScript nothing is hidden.

const MAX_LOADING_MS = 10000;

/**
 * Keep this free of backslashes: the production build turned "\\b" inside the string into a
 * backspace character, so no language ever matched. The language rule is the same as in
 * store/languageStore.
 */
export const APP_LOADING_SCRIPT =
  '(function(){var d=document.documentElement,s=null;try{s=localStorage.getItem("user-language")}catch(e){}' +
  "var n=navigator,l=n.languages&&n.languages.length?n.languages:[n.language]," +
  'm=[].find.call(l,function(x){return /^(zh|en)(-|$)/i.test(x||"")});' +
  'd.dataset.appLoading=s==="zh"||s==="en"?s:/^zh/i.test(m||"")?"zh":"en";' +
  `setTimeout(function(){delete d.dataset.appLoading},${MAX_LOADING_MS})})()`;

export const APP_LOADING_STYLE =
  ".app-loading{display:none}" +
  "html[data-app-loading] body{visibility:hidden}" +
  "html[data-app-loading] .app-loading{visibility:visible;position:fixed;inset:0;z-index:9999;display:flex;" +
  "flex-direction:column;align-items:center;justify-content:center;gap:12px;background:#fff;color:#4b5563;font-size:14px}" +
  ".app-loading-ring{width:28px;height:28px;border-radius:50%;border:3px solid rgb(var(--brand-200,184 225 253));" +
  "border-top-color:rgb(var(--brand-600,4 101 160));animation:app-loading-spin .8s linear infinite}" +
  'html[data-app-loading="zh"] .app-loading [lang="en"],html[data-app-loading="en"] .app-loading [lang="zh-CN"]{display:none}' +
  "@keyframes app-loading-spin{to{transform:rotate(360deg)}}" +
  "@media (prefers-reduced-motion:reduce){.app-loading-ring{animation:none}}";

let leavingPage = false;

/** Call before a full page load that replaces this page, so it does not flash in between. */
export const keepLoadingUntilReload = () => {
  leavingPage = true;
};

export const finishAppLoading = () => {
  if (!leavingPage) delete document.documentElement.dataset.appLoading;
};

/** The home page sends signed-in visitors to /packets, unless the address asks for the home page. */
export const isHomeRequested = () => new URLSearchParams(window.location.search).get("home") === "1";

/** True when Auth0 will probably sign the visitor in: a saved session, or the return from its login page. */
export const expectsSignIn = () => {
  const params = new URLSearchParams(window.location.search);
  if (params.has("code") && params.has("state")) return true;
  try {
    return Object.keys(window.localStorage).some((key) => key.startsWith("@@auth0spajs@@"));
  } catch {
    return false;
  }
};
