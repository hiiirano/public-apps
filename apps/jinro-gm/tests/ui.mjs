// 見本のHTMLを擬似ブラウザ（jsdom）で動かし、画面の操作だけで最後まで遊べるかを確かめる。見た目と実際の音は確かめられない。
// 使い方: npm run build && JSDOM=<jsdom の入口> node tests/ui.mjs [卓の番号]
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { JSDOM } = await import(process.env.JSDOM ?? "jsdom");
const html = readFileSync(new URL("../dist-preview/index.html", import.meta.url), "utf8").replace('type="module"', "");
const FAST = 20; // 待ち時間を20倍速にする
const wait = (ms) => new Promise((r) => setTimeout(r, ms / FAST));
let store = {}, errors = [], spoken = [];
function boot(voice) {
  const dom = new JSDOM(html, { runScripts: "dangerously", url: "https://example.test/", pretendToBeVisual: true, beforeParse(w) {
    w.scrollTo = () => {}; const st = w.setTimeout.bind(w); w.setTimeout = (f, ms) => st(f, ms / FAST);
    w.HTMLDialogElement.prototype.showModal = function () { this.open = true; }; w.HTMLDialogElement.prototype.close = function () { this.open = false; };
    if (voice) {
      w.SpeechSynthesisUtterance = function (text) { this.text = text; };
      w.speechSynthesis = { getVoices: () => [{ lang: "ja-JP", localService: true }], cancel() {}, addEventListener() {}, speak(u) { spoken.push(u.text); u.onstart?.(); st(() => u.onend?.(), 1); } };
    }
    for (const [k, v] of Object.entries(store)) w.localStorage.setItem(k, v);
    w.addEventListener("error", (e) => errors.push(e.message));
  } });
  const w = dom.window, d = w.document, $ = (s) => d.querySelector(s), $$ = (s) => [...d.querySelectorAll(s)];
  const click = (s) => { const el = typeof s === "string" ? $(s) : s; assert.ok(el, `${s} が無い：${$("#app").textContent.slice(0, 80)}`); assert.ok(!el.disabled, `${s} が押せない`); el.click(); };
  const hold = async (ms) => { $("[data-hold]").dispatchEvent(new w.Event("pointerdown", { bubbles: true })); await wait(ms); d.dispatchEvent(new w.Event("pointerup", { bubbles: true })); };
  return { w, d, $, $$, click, hold, text: () => $("#app").textContent, state: () => JSON.parse(w.localStorage.getItem("jinro-gm.game.v3") ?? "null"), save: () => { store = { ...w.localStorage }; } };
}
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const ROLES = ["人狼", "占い師", "霊媒師", "騎士", "狂人", "共有者", "妖狐", "村人"];

async function play({ n, first, seed, voice, vote, tie }) {
  store = {};
  let a = boot(voice), x = seed;
  const rnd = (list) => list[(x = (x * 48271) % 2147483647) % list.length];
  while (a.$$("[data-name]").length < n) a.click('[data-step="n:1"]');
  while (a.$$("[data-name]").length > n) a.click('[data-step="n:-1"]');
  const inp = a.$("#name-0"); inp.value = "<b>あ</b>"; inp.dispatchEvent(new a.w.Event("input", { bubbles: true }));
  for (const [k, v] of Object.entries({ firstSeer: first, vote, tie })) { const r = a.$(`input[name="${k}"][value="${v}"]`); r.checked = true; r.dispatchEvent(new a.w.Event("change", { bubbles: true })); }
  ok(!!a.$('[data-act="try"]') === voice, "音声を試すボタン");
  a.click('[data-act="start"]');
  // 役職を配る
  const shapes = new Set();
  for (let i = 0; i < n; i++) {
    if (i === 0) { await a.hold(120); ok(!a.$(".secret"), "短く押しただけでは開かない"); ok(a.$("h1").textContent.includes("<b>あ</b>"), "名前は文字のまま出る"); }
    ok(!ROLES.some((q) => a.text().includes(q)), "渡す画面に役職が出ていない");
    await a.hold(900); ok(a.$(".secret .role"), "長押しで役職が出る");
    shapes.add([...a.$(".ground").querySelectorAll("*")].map((e) => e.tagName + e.className).join());
    if (i === 1) { a.save(); a = boot(voice); ok(a.$("[data-hold]") && !a.$(".secret"), "開き直すと伏せた画面"); await a.hold(900); }
    a.click('[data-act="next"]');
  }
  ok(shapes.size === 1, "役職の画面の形は全員同じ");
  let steps = 0, handed = 0, backed = false, moved = 0, ties = 0;
  while (a.state().phase !== "end") {
    assert.ok(++steps < 1000);
    const g = a.state();
    if (g.phase !== "day" && a.$(".sky h1").textContent !== "今夜の結果") ok(!voice === !!a.$(".mute"), "音声が出ない端末では、そう書いてある");
    if (g.phase === "handover") { handed++; ok(!ROLES.some((q) => a.text().includes(q)), "GMに渡す画面に役職が出ていない"); await a.hold(900); continue; }
    if (g.phase === "vote" && vote === "each") {
      const list = a.$$("[data-pick]"), me = a.$(".who .nm").textContent;
      ok(list.length > 0 && !list.some((b) => b.textContent === me), "自分には入れられない");
      a.click(rnd(list));
      if (!backed) { backed = true; a.click('.foot [data-act="back"]'); ok(a.state().voter === g.voter, "1人戻せる"); }
      continue;
    }
    if (g.phase === "tied") {
      ok(a.$('[data-act="tied"]').disabled, "2人選ぶまで進めない");
      a.click(a.$$("[data-pick]")[0]); a.click(a.$$("[data-pick]")[1]); a.click('[data-act="tied"]');
      ok(a.state().phase !== "tied", "同数の人を選んで進む");
      continue;
    }
    if (g.phase === "vote") {
      if (steps % 3 === 0) { ties++; a.click('[data-act="tie"]'); continue; }
      ok(a.$('[data-act="point"]').disabled, "選ぶまで進めない");
      a.click(rnd(a.$$("[data-pick]"))); a.click('[data-act="point"]');
      if (!backed) { backed = true; a.click('[data-act="menu"]'); a.click('#menu [data-act="back"]'); ok(a.state().phase === "vote", "選び直せる"); }
      continue;
    }
    if (g.phase === "day") { a.click('[data-act="timer"]'); ok(a.state().timer.endAt === null, "止まる"); a.click('[data-act="more"]'); a.click('[data-act="timer"]'); a.click('[data-act="vote"]'); continue; }
    if (g.phase === "night") {
      const sky = a.$(".sky h1").textContent;
      ok(!(sky.includes("閉じて") && sky.includes("開けて")), "閉じると開けるは別の画面");
      const picks = a.$$("[data-pick]");
      if (picks.length) {
        ok(a.$('[data-act="step"]').disabled, "選ぶまで進めない");
        a.click(rnd(picks));
        const t = rnd(a.$$("[data-pick]")), id = t.dataset.pick;
        a.click(t);
        ok(a.$('[aria-pressed="true"]').dataset.pick === id, "選び直せる");
        if (moved++ === 0) {
          a.click('[data-act="step"]'); a.click('[data-act="menu"]');
          ok(a.$$("#menu .roles li").length === n, "GMは役職の一覧を見られる");
          a.click('#menu [data-act="back"]');
          ok(a.$('[aria-pressed="true"]').dataset.pick === id, "戻ると前の選択が残っている");
        }
      }
      if (a.$(".verdict") && g.step === 4) ok(a.$(".ans").textContent === (g.players[g.picks.seer].role === "wolf" ? "人狼" : "人狼ではない"), "占いの答えが正しい");
      a.click('[data-act="step"]');
      continue;
    }
    a.click(".foot .go");
  }
  ok(handed <= 1, "GMの交代は1回だけ");
  ok(a.$$("#app .roles li").length === n, "全員の役職");
  ok(!a.$("#app b b"), "名前がタグにならない");
  a.click('[data-act="copy"]'); await wait(200);
  ok(!a.$("#copy-text").hidden && a.$("#copy-text").value.includes("人狼の記録"), "コピーできないときは文を出す");
  if (voice) { await wait(6000); spoken = []; a.click('[data-act="say"]'); await wait(6000); ok(spoken.length === 2 && spoken[1].includes("勝ち"), `順に読む ${spoken}`); }
  const w = a.state().winner;
  a.click('[data-act="again"]'); ok(a.state().phase === "deal", "もう一度");
  a.click('[data-act="menu"]'); a.click('[data-act="ask-quit"]'); a.click('#menu [data-act="quit"]');
  ok(a.state() === null && a.$("#name-0").value === "<b>あ</b>", "やめても名前が残る");
  return `${w}（${steps}画面、同数${ties}回）`;
}
const cases = [
  { n: 5, first: "white", seed: 11, voice: true, vote: "point", tie: "runoff" }, { n: 9, first: "none", seed: 5, voice: true, vote: "each", tie: "runoff" }, { n: 14, first: "white", seed: 77, voice: true, vote: "point", tie: "none" },
  { n: 7, first: "white", seed: 123, voice: false, vote: "each", tie: "lot" }, { n: 12, first: "white", seed: 999, voice: false, vote: "point", tie: "lot" },
];
const only = process.argv[2], wins = [];
for (const [i, c] of cases.entries()) if (only === undefined || Number(only) === i) wins.push(await play(c));
assert.deepEqual(errors, []);
console.log(`画面の操作 ${checks} 件すべて合格（${wins.length} 卓、勝者 ${wins.join("・")}）`);
process.exit(0);
