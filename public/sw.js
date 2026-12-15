const cacheName = "san-gp-v2-" + self.registration.scope;
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName),
        res = await fetch("./", { cache: "reload" });
      const html = await res.clone().text();
      await cache.addAll(
        [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map(
          (x) => x[1],
        ),
      );
      await cache.put("./", res);
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  if (e.request.method === "GET")
    e.respondWith(
      fetch(e.request).catch(
        async () =>
          (await (
            await caches.open(cacheName)
          ).match(e.request.mode === "navigate" ? "./" : e.request)) ||
          Response.error(),
      ),
    );
});
