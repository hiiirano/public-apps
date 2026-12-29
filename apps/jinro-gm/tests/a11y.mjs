// 全部の場面を擬似ブラウザ（jsdom）で開き、axe-core で違反を調べる。あわせて配色のコントラストとオフライン用の控えも調べる。
// 使い方: npm run build && JSDOM=<jsdom の入口> AXE=<axe.min.js> node tests/a11y.mjs
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import vm from "node:vm";
import * as G from "../src/game.ts";
const { JSDOM } = await import(process.env.JSDOM ?? "jsdom");
const axe = readFileSync(process.env.AXE ?? "node_modules/axe-core/axe.min.js", "utf8");
const at = (p) => new URL(p, import.meta.url);
const html = readFileSync(at("../dist-preview/index.html"), "utf8").replace('type="module"', "");

// ---------- 場面をひととおり作る ----------
const roles = ["wolf", "wolf", "madman", "seer", "medium", "knight", "villager", "villager", "villager"];
const make = (rules) => { const g = G.newGame(["たなか", "さとう", ...new Array(7).fill("")], G.presetFor(9), { ...G.DEFAULT_RULES, ...rules }, Math.random); return { ...g, white: g.white === null ? null : 6, players: g.players.map((p, i) => ({ ...p, role: roles[i] })) }; };
const rng = () => 0;
const screens = { 準備: null };
for (const vote of ["point", "each"]) {
  let g = make({ vote });
  const add = (name) => { screens[`${name}（${vote}）`] = g; };
  add("役職を渡す");
  while (g.phase === "deal") g = G.passOn(g);
  add("1日目の朝"); g = G.startDay(g, Date.now()); add("議論"); g = G.startVote(g, Date.now()); add("投票");
  if (vote === "each") {
    while (g.phase === "vote") g = G.castVote(g, G.voteTargets(g).at(-1));
    add("開票"); while (g.phase !== "exec") g = g.phase === "vote" ? G.castVote(g, G.voteTargets(g).at(-1)) : G.closeCount(g, rng);
  } else {
    g = G.declareTie(g, rng); add("同数の人を選ぶ"); g = G.setTied(g, [7, 8], rng); add("決選投票"); g = G.pointAt(g, 8);
  }
  add("処刑"); g = G.confirmExec(g); add("GMの交代"); g = G.startNight(g);
  while (g.phase === "night") { const c = G.caller(g); if (c) g = G.pick(g, G.targets(g, c)[0]); add(`夜 ${G.stepOf(g)}`); g = G.nextStep(g); }
  add("2日目の朝");
  while (g.phase !== "end") {
    const c = G.caller(g);
    if (c) g = G.pick(g, G.targets(g, c)[0]);
    g = g.phase === "dawn" ? G.startDay(g, 0) : g.phase === "day" ? G.startVote(g, 0) : g.phase === "vote" ? (vote === "each" ? G.castVote(g, G.voteTargets(g)[0]) : G.pointAt(g, G.alive(g).find((i) => roles[i] === "wolf"))) : g.phase === "count" ? G.closeCount(g, rng) : g.phase === "exec" ? G.confirmExec(g) : G.nextStep(g);
  }
  add("決着");
}

// ---------- axe（色は jsdom では測れないので下で別に計算する） ----------
let bad = 0;
for (const [name, g] of Object.entries(screens)) {
  const w = new JSDOM(html, { runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true, beforeParse(x) {
    x.scrollTo = () => {}; x.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    if (g) x.localStorage.setItem("jinro-gm.game.v3", JSON.stringify(g));
  } }).window;
  if (!g) for (const d of w.document.querySelectorAll("details")) d.open = true;
  w.eval(axe);
  for (const part of g ? ["画面", "メニュー"] : ["画面"]) {
    if (part === "メニュー") { const b = w.document.querySelector('[data-act="menu"]'); if (!b) continue; b.click(); }
    const res = await w.axe.run(w.document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] }, rules: { "color-contrast": { enabled: false }, "target-size": { enabled: false } } });
    for (const v of res.violations) { bad++; console.log("NG", name, part, v.id, v.nodes[0].html.slice(0, 140)); }
  }
  w.close();
}
console.log(`axe：${Object.keys(screens).length} 場面、違反 ${bad} 件`);

// ---------- コントラスト（4.5:1 以上） ----------
const css = readFileSync(at("../src/style.css"), "utf8");
const lum = (h) => { const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const vars = (s) => Object.fromEntries([...s.matchAll(/--([\w-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
const base = { gold: vars(css.match(/:root \{[^}]*\}/)[0]).gold, ...vars(css.match(/\nbody \{ --sky1[^}]*\}/)[0]) };
const skies = { night: base, ...Object.fromEntries([...css.matchAll(/body\[data-sky="(\w+)"\] \{([^}]*)\}/g)].map((m) => [m[1], { ...base, ...vars(m[2]) }])) };
let pairs = 0;
for (const [name, v] of Object.entries(skies)) {
  const list = [["on-sky", "sky1"], ["on-sky", "sky2"], ["ink", "earth"], ["ink", "panel"], ["soft", "earth"], ["soft", "panel"], ["gold", "earth"], ["gold", "panel"], ["earth", "ink"]].map(([a, b]) => [a, b, v[a], v[b]]);
  list.push(["人狼の赤", "earth", "#ff9a92", v.earth], ["ボタンの文字", "gold", "#1c1430", v.gold]);
  if (name === "day") list.push(["残り30秒", "sky1", "#8f1420", v.sky1], ["残り30秒", "sky2", "#8f1420", v.sky2]);
  for (const [a, b, x, y] of list) { pairs++; if (ratio(x, y) < 4.5) { bad++; console.log("NG", name, a, b, ratio(x, y).toFixed(2)); } }
}
console.log(`コントラスト：${Object.keys(skies).length} 種類の空、${pairs} 組`);

// ---------- 公開用のファイルとオフライン ----------
const page = readFileSync(at("../dist/index.html"), "utf8"), app = readFileSync(at("../dist/app.js"), "utf8"), style = readFileSync(at("../dist/style.css"), "utf8"), sw = readFileSync(at("../dist/sw.js"), "utf8");
const files = JSON.parse(sw.match(/const FILES = (\[.*?\]);/)[1]);
for (const f of files) assert.ok(existsSync(at(`../dist/${f.split("?")[0]}`)), `${f} が無い`);
for (const [, f] of page.matchAll(/(?:href|src)="\.\/([^"]+)"/g)) { assert.ok(existsSync(at(`../dist/${f.split("?")[0]}`)), `${f} が無い`); }
for (const f of ["app.js", "style.css"]) assert.ok(files.some((x) => page.includes(x) && x.includes(f)), `${f} が控えに入っていない`);
for (const [, f] of style.matchAll(/url\("\.\/([^"]+)"\)/g)) assert.ok(files.includes(`./${f}`), `${f} が控えに入っていない`);
for (const [n, s] of Object.entries({ app, style, page })) assert.deepEqual([...s.matchAll(/https?:\/\/[^\s"'`)]+/g)].map((m) => m[0]), [], `${n} に外部の宛先がある`);
assert.ok(!/fetch\(|XMLHttpRequest|WebSocket|sendBeacon/.test(app), "通信する命令がない"); assert.ok(!/\sstyle="|<style|<script>/.test(page + app), "CSP で止まる書き方がない");
for (const i of JSON.parse(readFileSync(at("../dist/manifest.webmanifest"), "utf8")).icons) assert.ok(existsSync(at(`../dist/${i.src}`)), i.src);
{ // Service Worker を模擬の控えで動かし、通信を切ってもページと部品が返るか
  const on = {}, store = new Map(), root = "https://example.test/jinro-gm/", full = (u) => new URL(typeof u === "string" ? u : u.url, root).href;
  const cache = { addAll: async (l) => { for (const u of l) store.set(full(u), `中身:${u.url ?? u}`); }, match: async (r, o) => { const u = full(r); return store.get(u) ?? (o?.ignoreSearch ? store.get(u.split("?")[0]) : undefined); } };
  vm.runInNewContext(sw, { self: { addEventListener: (n, f) => { on[n] = f; }, location: { origin: "https://example.test" } }, caches: { open: async () => cache, keys: async () => [], delete: async () => true }, fetch: async () => { throw new Error("オフライン"); }, URL, Promise, Request: class { constructor(url, o) { this.url = url; assert.equal(o.cache, "reload"); } } });
  const run = (n, e) => new Promise((ok, ng) => on[n]({ ...e, waitUntil: (p) => p.then(ok, ng), respondWith: (p) => p.then(ok, ng) }));
  await run("install", {});
  assert.equal(await run("fetch", { request: { method: "GET", url: `${root}?utm=1`, mode: "navigate" } }), "中身:./");
  for (const f of files.slice(1)) assert.equal(await run("fetch", { request: { method: "GET", url: full(f), mode: "cors" } }), `中身:${f}`);
}
console.log(`公開用のファイル：控え ${files.length} 個、外部の宛先 0 件、オフラインの模擬 合格`);
process.exit(bad ? 1 : 0);
