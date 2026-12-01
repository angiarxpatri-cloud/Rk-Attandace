const CACHE = "rk-static-v2";
const PRECACHE = ["/offline.html", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (event.request.mode === "navigate") {
    event.respondWith(fetch(event.request).catch(() => caches.match("/offline.html")));
    return;
  }
  if (PRECACHE.includes(url.pathname)) {
    event.respondWith(caches.match(event.request).then((cached) => cached || fetch(event.request)));
  }
});

function safePath(value) {
  const href = String(value || "/login");
  if (!href.startsWith("/") || href.startsWith("//") || href.includes("\\") || href.includes("://")) return "/login";
  return href;
}

self.addEventListener("push", (event) => {
  const fallback = { title: "RK Life Care", body: "You have an update. Sign in to view it.", href: "/login" };
  let payload = fallback;
  try {
    const raw = event.data?.json() || {};
    const data = raw.data && typeof raw.data === "object" ? { ...raw, ...raw.data } : raw;
    payload = {
      title: String(data.title || fallback.title).slice(0, 80),
      body: String(data.body || fallback.body).slice(0, 180),
      href: safePath(data.href),
    };
  } catch {
    payload = fallback;
  }
  event.waitUntil(self.registration.showNotification(payload.title, {
    body: payload.body,
    icon: "/icons/icon-192.png",
    data: { href: payload.href },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(safePath(event.notification.data?.href), self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find((client) => new URL(client.url).origin === self.location.origin);
    if (existing && "focus" in existing) {
      await existing.focus();
      if ("navigate" in existing) {
        try { await existing.navigate(target); } catch { /* The focused window stays open. */ }
      }
      return;
    }
    await self.clients.openWindow(target);
  })());
});

self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") self.skipWaiting();
});
