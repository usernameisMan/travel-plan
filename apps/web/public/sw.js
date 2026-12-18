// Keeps opened pages and their scripts available without a connection.
// Trip data is stored by src/lib/offlineTrips.ts, and API responses are never cached here.
const PAGES = "planpingo-pages-v1";
const ASSETS = "planpingo-assets-v1";
const LIMITS = { [PAGES]: 50, [ASSETS]: 250 };
// On a weak signal, show the stored page instead of a blank screen
const PAGE_TIMEOUT_MS = 5000;

const OFFLINE_PAGE = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PlanPinGo</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;color:#3a3532;background:#dcefe5;text-align:center}main{padding:28px 24px;max-width:320px;background:#fffdf9;border-radius:8px;box-shadow:0 22px 40px -22px rgba(36,80,64,.42),0 2px 5px rgba(36,80,64,.12)}h1{font-size:20px;margin:0 0 8px}p{font-size:14px;line-height:1.6;color:#5a524d;margin:0 0 20px}a{display:block;padding:12px 20px;margin-top:12px;border-radius:14px;font-size:14px;font-weight:700;text-decoration:none;background:#f2836b;color:#3a3532;border:2px solid #3a3532}a+a{background:#fffdf9;border-width:1.5px}</style></head><body><main><h1>当前没有网络</h1><p>这个页面没有保存在手机上。之前打开过的行程仍然可以查看。<br><span lang="en">You are offline. Trips you opened before are still available.</span></p><a href="/packets">我的旅行计划 · My plans</a><a href="">重试 · Try again</a></main></body></html>`;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((name) => name.startsWith("planpingo-") && !LIMITS[name]).map((name) => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

const store = async (name, key, response) => {
  const cache = await caches.open(name);
  await cache.put(key, response);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - LIMITS[name])).map((old) => cache.delete(old)));
};

const openPage = async (event, url) => {
  const stored = await (await caches.open(PAGES)).match(url.pathname);
  const fresh = fetch(event.request).then((response) => {
    // Sign-in callbacks carry one-time codes in the address, so only plain addresses are stored
    if (response.ok && !response.redirected && !url.search) {
      event.waitUntil(store(PAGES, url.pathname, response.clone()));
    }
    return response;
  });
  if (!stored) {
    return fresh.catch(
      () => new Response(OFFLINE_PAGE, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } })
    );
  }
  const timeout = new Promise((resolve) => setTimeout(() => resolve(stored), PAGE_TIMEOUT_MS));
  return Promise.race([fresh.catch(() => stored), timeout]);
};

// File names under /_next/static change with their content
const openAsset = async (event) => {
  const stored = await (await caches.open(ASSETS)).match(event.request);
  if (stored) return stored;
  const response = await fetch(event.request);
  if (response.ok) event.waitUntil(store(ASSETS, event.request, response.clone()));
  return response;
};

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") event.respondWith(openPage(event, url));
  else if (url.pathname.startsWith("/_next/static/")) event.respondWith(openAsset(event));
});
