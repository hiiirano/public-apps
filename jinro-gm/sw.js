// 電波の弱い場所でも開けるよう、アプリのファイルを控えておく。版が変わると古い控えを消す。
// 控えるときはブラウザの一時保存を使わず取り直す（古い index.html を控えないため）。
const CACHE = "jinro-gm-def47f72e0";
const FILES = ["./","./app.js?v=c5638140c7","./style.css?v=a12c2df98a","./manifest.webmanifest","./icon.svg","./icon-192.png","./icon-512.png","./fonts/gothic-400-0.woff2","./fonts/gothic-400-1.woff2","./fonts/gothic-400-2.woff2","./fonts/gothic-700-0.woff2","./fonts/gothic-700-1.woff2","./fonts/gothic-700-2.woff2","./fonts/mincho-800-0.woff2","./fonts/mincho-800-1.woff2","./fonts/mincho-800-2.woff2"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("jinro-gm-") && k !== CACHE).map((k) => caches.delete(k)))));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request, { ignoreSearch: e.request.mode === "navigate" })) ?? fetch(e.request)));
});
