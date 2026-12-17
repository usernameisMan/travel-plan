// iPhone and iPad browsers zoom the page when a field opens the keyboard. A maximum scale of 1 stops
// that, while Safari still lets people pinch to zoom. Android never zooms on focus and would lose
// pinch zoom, so it is left alone. The router inserts a fresh viewport tag when the page changes,
// hence the observer.
export const VIEWPORT_LOCK_SCRIPT =
  '(function(){var n=navigator;if(!/iP(hone|ad|od)/.test(n.userAgent)&&!(n.platform==="MacIntel"&&n.maxTouchPoints>1))return;' +
  "function lock(){document.querySelectorAll('meta[name=\"viewport\"]').forEach(function(m){" +
  'if(!/maximum-scale/.test(m.content))m.content+=", maximum-scale=1"})}' +
  "lock();new MutationObserver(lock).observe(document.head,{childList:true})})()";
