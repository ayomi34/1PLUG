/* OnePlug service worker — deliberately conservative for a wallet app.
 *
 * HARD RULES:
 *  - /api/* is NEVER cached (balances, payments, auth stay network-only,
 *    so a customer can never see a stale balance or stale history).
 *  - Cross-origin requests (Supabase, fonts, Paystack) are never touched.
 *  - Page navigations are network-first; offline falls back to the
 *    branded offline page instead of a cached (possibly stale) dashboard.
 *  - Only static assets (hashed _next files, css/js/images/fonts) are
 *    cache-first, then stored for next time.
 *
 * Bump STATIC_CACHE when the caching strategy itself changes.
 */
const STATIC_CACHE = "oneplug-static-v10"; // v10: purge stale v9 logos/icons (OnePlug rebrand) — versioned asset URLs below
const PRECACHE = ["/offline.html", "/offline-art.png", "/branding/logo-green.png?v=2", "/icons/icon-192.png?v=2"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC_CACHE);
      await cache.addAll(PRECACHE);
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k !== STATIC_CACHE).map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // Supabase/fonts/Paystack: untouched
  if (url.pathname.startsWith("/api/")) return; // NEVER cache API data
  if (url.pathname === "/sw.js" || url.pathname === "/manifest.webmanifest") return;

  // Page navigations: network-first, offline page as fallback.
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          return await fetch(request);
        } catch {
          const cache = await caches.open(STATIC_CACHE);
          const offline = await cache.match("/offline.html");
          return offline || Response.error();
        }
      })()
    );
    return;
  }

  // Static assets: cache-first, then network (and store for next visit).
  if (
    url.pathname.startsWith("/_next/static/") ||
    /\.(?:css|js|png|jpe?g|svg|ico|woff2?|ttf)$/i.test(url.pathname)
  ) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        const hit = await cache.match(request);
        if (hit) return hit;
        try {
          const res = await fetch(request);
          if (res.ok) cache.put(request, res.clone());
          return res;
        } catch {
          return Response.error();
        }
      })()
    );
  }
});
