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

// The cutting mat with the peach pin pressed down again and again, like a stamp (DESIGN.md)
export const APP_LOADING_STYLE =
  ".app-loading{display:none}" +
  "html[data-app-loading] body{visibility:hidden}" +
  "html[data-app-loading] .app-loading{visibility:visible;position:fixed;inset:0;z-index:9999;display:flex;" +
  "flex-direction:column;align-items:center;justify-content:center;gap:14px;background-color:#dcefe5;" +
  "background-image:var(--j-mat-image,none);background-size:var(--j-mat-size,auto);background-position:-1px -1px;" +
  "color:#5a524d;font-size:14px}" +
  ".app-loading-mark{width:40px;height:40px;transform-origin:50% 100%;animation:app-loading-press 1.1s cubic-bezier(.16,1,.3,1) infinite}" +
  'html[data-app-loading="zh"] .app-loading [lang="en"],html[data-app-loading="en"] .app-loading [lang="zh-CN"]{display:none}' +
  "@keyframes app-loading-press{0%,100%{transform:translateY(-6px)}45%{transform:translateY(0) scale(1.06,.9)}60%{transform:translateY(0)}}" +
  "@media (prefers-reduced-motion:reduce){.app-loading-mark{animation:none}}";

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
