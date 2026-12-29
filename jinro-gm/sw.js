// 電波の弱い場所でも開けるよう、アプリのファイルを控えておく。版が変わると古い控えを消す。
const CACHE = "jinro-gm-24374b92b1";
const FILES = ["./","./app.js?v=947b006eab","./style.css?v=7bc00e4d58","./manifest.webmanifest","./icon.svg","./icon-192.png","./icon-512.png","./fonts/gothic-400-0.woff2","./fonts/gothic-400-1.woff2","./fonts/gothic-400-2.woff2","./fonts/gothic-700-0.woff2","./fonts/gothic-700-1.woff2","./fonts/gothic-700-2.woff2","./fonts/mincho-800-0.woff2","./fonts/mincho-800-1.woff2","./fonts/mincho-800-2.woff2"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("jinro-gm-") && k !== CACHE).map((k) => caches.delete(k)))));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request, { ignoreSearch: e.request.mode === "navigate" })) ?? fetch(e.request)));
});
