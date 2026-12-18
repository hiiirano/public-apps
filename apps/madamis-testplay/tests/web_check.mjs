// dist/index.html を jsdom で開いて、ログビューアの主な動きを確かめる。
// 使い方: npm install && npm run build && npm run test:web
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import assert from "node:assert/strict";

const distPath = process.env.DIST_HTML || new URL("../dist/index.html", import.meta.url);
const html = readFileSync(distPath, "utf8");
const dom = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, url: "https://example.invalid/madamis-testplay/" });
const { window } = dom;
const doc = window.document;
const $ = (s) => doc.querySelector(s);
const $$ = (s) => [...doc.querySelectorAll(s)];
const wait = (ms = 50) => new Promise((r) => setTimeout(r, ms));
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("ok -", name); };

// 1. 外部へ取りに行くものがない（リンクの href 以外に http が無い）
ok("外部の読み込みなし・CSPあり", () => {
  for (const e of $$("[src]")) assert.ok(!/^https?:/.test(e.getAttribute("src")), e.outerHTML);
  for (const e of $$("link[href]")) assert.ok(!/^https?:/.test(e.getAttribute("href")), e.outerHTML);
  const csp = $('meta[http-equiv="Content-Security-Policy"]');
  assert.ok(csp, "CSP がない");
  assert.match(csp.content, /default-src 'none'/);
});

// 2. 見本が表示される
ok("見本の表示", () => {
  assert.equal($("#sample-note").hidden, false);
  assert.equal($$("#run-head .players li").length, 3);
  assert.ok($$("#log .item.speech").length >= 6);
  assert.ok($$("#log .item.memo").length >= 6);
  assert.equal($$(".tabs .tab").length, 5); // すべて・第1巡・第2巡・投票・検証レポート
});

// 3. 内心メモを隠せる
ok("内心メモの切り替え", () => {
  const cb = $("#show-memo");
  cb.checked = false; cb.dispatchEvent(new window.Event("change"));
  assert.equal($$("#log .item.memo").length, 0);
  cb.checked = true; cb.dispatchEvent(new window.Event("change"));
  assert.ok($$("#log .item.memo").length > 0);
});

// 4. タブ
const tab = (label) => $$(".tabs .tab").find((b) => b.textContent === label);
ok("タブの切り替え", () => {
  tab("投票").click();
  assert.equal($$("#log .item").length, 3);
  assert.ok($$("#log .item").every((e) => e.classList.contains("vote")));
  assert.equal(tab("投票").getAttribute("aria-pressed"), "true");
  tab("第2巡").click();
  assert.equal($$("#log .item.speech").length, 3);
  tab("検証レポート").click();
  assert.ok($$("#log .report h3").length >= 2);
  tab("すべて").click();
  assert.ok($$("#log .phase").length >= 3);
});

// ファイル選択をまねる
async function openFile(obj) {
  const input = $("#file");
  const text = typeof obj === "string" ? obj : JSON.stringify(obj);
  const file = new window.File([text], "run.json", { type: "application/json" });
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  input.dispatchEvent(new window.Event("change"));
  await wait(80);
}

// 5. 壊れたファイル・古い形式は理由つきで断る
await openFile("{not json");
ok("壊れたJSONを断る", () => { assert.equal($("#load-error").hidden, false); assert.equal($("#sample-note").hidden, false); });
await openFile({ run_id: "x", players: [] });
ok("古い形式を断る", () => assert.match($("#load-error").textContent, /古い版/));

// 6. 自分の run.json：文字はそのまま文字として出す（HTML として解釈しない）
const evil = "<img src=x onerror=alert(1)><script>alert(2)</script>";
await openFile({
  format: "madamis-testplay-run/1", scenario: evil, rounds: 3, speech_limit: 400,
  players: [{ pc: "A" + evil, personality: "logic", vote: "B" }, { pc: "B", personality: "meta", vote: null }],
  tally: { B: 1, "（無効票）": 1 }, log: [
    { kind: "speech", pc: "A" + evil, round: 3, text: "**太字**と" + evil, revealed: [{ id: "C1", name: evil, body: evil }] },
    { kind: "vote", pc: "B", target: null, final: { "確信度": "低" } },
    { kind: "unknown-kind", pc: "B" },
  ], report: "# 見出し\n- " + evil,
});
ok("自分のファイルを開ける", () => {
  assert.equal($("#load-error").hidden, true);
  assert.equal($("#sample-note").hidden, true);
  assert.equal($("#back-sample").hidden, false);
  assert.equal($$(".tabs .tab").length, 6); // 3巡ぶん
});
ok("HTMLとして解釈しない", () => {
  assert.equal($$("#app img").length, 0);
  assert.equal($$("#log script, #run-head script").length, 0);
  assert.ok($("#run-head .title").textContent.includes("<img"));
  assert.ok($$("#log strong").length >= 1);
  tab("投票").click();
  assert.match($("#log .vote .target").textContent, /無効票/);
});
$("#back-sample").click();
ok("見本に戻せる", () => { assert.equal($("#sample-note").hidden, false); assert.equal($$("#run-head .players li").length, 3); });

window.close();
console.log(`\n${n} 件すべて合格`);
