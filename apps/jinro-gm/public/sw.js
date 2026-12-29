// 電波の弱い場所でも開けるよう、アプリのファイルを控えておく。版が変わると古い控えを消す。
const CACHE = "jinro-gm-__VERSION__";
const FILES = ["__FILES__"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("jinro-gm-") && k !== CACHE).map((k) => caches.delete(k)))));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request, { ignoreSearch: e.request.mode === "navigate" })) ?? fetch(e.request)));
});
