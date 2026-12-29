import * as G from "./game.ts";
import type { Counts, Game, Role, Rules, Special } from "./game.ts";

// ---------- 保存 ----------
const KEY_GAME = "jinro-gm.game.v3";
const KEY_SETUP = "jinro-gm.setup.v2";
const load = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
const save = (k: string, v: string | null): void => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* 保存できなくても遊べる */ } };

interface Setup { names: string[]; counts: Counts; custom: boolean; rules: Rules }
function loadSetup(): Setup {
  const base: Setup = { names: new Array(7).fill(""), counts: G.presetFor(7), custom: false, rules: { ...G.DEFAULT_RULES } };
  try {
    const s = JSON.parse(load(KEY_SETUP) ?? "null");
    if (!s || !Array.isArray(s.names) || s.names.length < G.MIN_PLAYERS || s.names.length > G.MAX_PLAYERS) return base;
    s.rules = { ...G.DEFAULT_RULES, ...s.rules }; // 前の版に無かったルールは、おすすめで補う
    if (!s.names.every((x: unknown) => typeof x === "string" && x.length <= 12) || !G.validRules(s.rules) || !G.validCounts(s.counts)) return base;
    return { names: s.names, counts: s.counts, custom: !!s.custom, rules: s.rules };
  } catch { return base; }
}

// ---------- 画面だけの状態（保存しない。開き直すと必ず伏せた画面に戻る） ----------
let setup = loadSetup();
let game: Game | null = G.parseGame(load(KEY_GAME));
let open = false; // 役職を見る画面を開いているか
let picked: number | null = null; // 決定を押す前の仮の選択
let tiedIds: number[] = []; // 同数だった人の仮の選択
let quitAsk = false;
let opened = { roles: false, rules: false };
let rang = false;
let screenId = "";
let noVoice = !("speechSynthesis" in window);

const app = document.querySelector<HTMLElement>("#app")!;
const menu = document.querySelector<HTMLDialogElement>("#menu")!;
const live = document.querySelector<HTMLElement>("#live")!;
const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const san = (g: Game, i: number): string => `<b class="nm">${esc(G.nameOf(g, i))}</b>${G.honor(G.nameOf(g, i))}`;
const role = (r: Role, rules: Rules): string => G.roleName(r, rules.naming);

function set(next: Game | null): void {
  game = next;
  open = false;
  picked = null;
  tiedIds = [];
  save(KEY_GAME, next ? JSON.stringify(next) : null);
  render();
}
function keepSetup(): void { save(KEY_SETUP, JSON.stringify(setup)); }

// ---------- 部品 ----------
type Sky = "night" | "dawn" | "day" | "dusk" | "blood" | "fox";
/** 空の色で場面を伝える。遠くの席からも、今が夜か昼か投票かが分かる */
function page(sky: Sky, o: { kicker?: string; title: string; lead?: string; body?: string; foot?: string; big?: boolean; cls?: string; menu?: boolean }): string {
  document.body.dataset.sky = sky;
  return `<div class="page ${o.cls ?? ""}">
  <header class="sky ${o.big ? "big" : ""}">
    <div class="bar"><p class="kicker">${o.kicker ?? ""}</p>${o.menu === false ? "" : `<button type="button" class="menu" data-act="menu">メニュー</button>`}</div>
    <div class="orb" aria-hidden="true"></div>
    <div class="say">${o.title ? `<h1 tabindex="-1">${o.title}</h1>` : ""}${o.lead ? `<p class="lead">${o.lead}</p>` : ""}</div>
    <svg class="town" viewBox="0 0 1200 120" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path d="${TOWN}"/><path class="lit" d="${LIT}"/></svg>
  </header>
  <main class="ground">${o.body ?? ""}</main>
  ${o.foot ? `<footer class="foot">${o.foot}</footer>` : ""}
</div>`;
}
const TOWN = "M0 120V88L30 84 46 60 62 84 96 82V62L122 40 148 62V80H176V54L206 26 236 54V78L262 76 274 44 286 76 318 78V60H342V46H352V60L374 42 396 60V80L430 78V52L464 22 498 52V74H520V30L532 4 544 30V74H566V58L596 34 626 58V78L660 80 678 50 696 80 724 78V56L754 32 784 56V76H806V44H816V54L838 38 860 58V80L892 78 906 42 920 78 948 80V62L976 38 1004 62V80H1030V50L1062 24 1094 50V78L1122 80 1140 54 1158 80 1200 86V120Z";
const LIT = "M115 60h12v12h-12zM199 50h12v14h-12zM457 48h12v14h-12zM527 40h9v14h-9zM589 56h12v12h-12zM747 54h12v12h-12zM969 60h12v12h-12zM1055 48h12v14h-12z";

const main = (label: string, act: string, extra = ""): string => `<button type="button" class="go" data-act="${act}" ${extra}>${label}</button>`;
const sub = (label: string, act: string): string => `<button type="button" class="alt" data-act="${act}">${label}</button>`;
const hold = (label: string, act: string): string => `<button type="button" class="go hold" data-hold="${act}"><span>${label}</span></button>`;
/** 読み上げる場面の下のボタン。左でもう一度読む、右で進む */
const nav = (label: string, act: string, extra = ""): string => `<div class="nav">${noVoice || !game || !G.speech(game).length ? "" : `<button type="button" class="alt" data-act="say">もう一度<br>読む</button>`}${main(label, act, extra)}</div>`;
/** 読み上げる文を、同じ文のまま大きく出す */
const lines = (g: Game): string => G.speech(g).map((t) => `<span>${(t.match(/[^、。]+[、。]?/g) ?? [t]).map((x) => `<i>${esc(x)}</i>`).join("")}</span>`).join("");
const muted = (): string => (noVoice ? `<p class="mute">この画面では音声が出ません。上の文を読み上げてください。</p>` : "");

function pickList(g: Game, ids: number[], on: number | null | number[]): string {
  const has = (i: number): boolean => (Array.isArray(on) ? on.includes(i) : on === i);
  return `<ul class="pick">${ids.map((i) => `<li><button type="button" data-pick="${i}" aria-pressed="${has(i)}"><span class="nm">${esc(G.nameOf(g, i))}</span></button></li>`).join("")}</ul>`;
}

// ---------- 準備 ----------
function choice(name: keyof Rules, title: string, options: [string, string][], note = ""): string {
  return `<fieldset><legend>${title}</legend><div class="seg">${options.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}" ${String(setup.rules[name]) === v ? "checked" : ""}><span>${l}</span></label>`).join("")}</div>${note ? `<p class="note">${note}</p>` : ""}</fieldset>`;
}
const step = (label: string, value: string, key: string, less: boolean, more: boolean): string =>
  `<div class="step"><span>${label}</span><button type="button" data-step="${key}:-1" aria-label="${label}を減らす" ${less ? "" : "disabled"}>−</button><output>${value}</output><button type="button" data-step="${key}:1" aria-label="${label}を増やす" ${more ? "" : "disabled"}>＋</button></div>`;

function viewSetup(): string {
  const n = setup.names.length;
  const r = setup.rules;
  const problem = G.countsProblem(n, setup.counts);
  const chips = [...G.SPECIALS.filter((x) => setup.counts[x] > 0).map((x) => [x, setup.counts[x]] as [Role, number]), ["villager", Math.max(0, G.villagersIn(n, setup.counts))] as [Role, number]];
  const first = { none: "お告げなし", white: "占い師にお告げあり" }[r.firstSeer];
  return page("night", {
    cls: "setup", big: true, menu: false,
    title: "人狼GM", lead: "GM役は、音声に合わせて<br>「次へ」を押すだけ。",
    body: `<div class="cols"><section>
      <h2>参加者</h2>
      ${step("人数", `${n}人`, "n", n > G.MIN_PLAYERS, n < G.MAX_PLAYERS)}
      <p class="note">座っている順に。空欄なら番号で呼びます。ひらがなだと、正しく読み上げます。</p>
      <ol class="names">${setup.names.map((s, i) => `<li><label for="name-${i}">${i + 1}</label><input id="name-${i}" data-name="${i}" value="${esc(s)}" maxlength="12" placeholder="${i + 1}番" autocomplete="off" enterkeyhint="next"></li>`).join("")}</ol>
    </section><section>
      <h2>配役</h2>
      <p class="chips">${chips.map(([x, c]) => `<span class="${x === "wolf" ? "wolf" : ""}">${role(x, r)}<b>${c}</b></span>`).join("")}</p>
      ${problem ? `<p class="error" role="alert">${problem}</p>` : ""}
      <details data-open="roles" ${opened.roles ? "open" : ""}><summary>配役を変える</summary>
        ${G.SPECIALS.map((x) => { const i = G.LIMITS[x].indexOf(setup.counts[x]); return step(role(x, r), String(setup.counts[x]), x, i > 0, i < G.LIMITS[x].length - 1); }).join("")}
        ${setup.custom ? sub("おすすめに戻す", "preset") : ""}
      </details>
      <h2>投票</h2>
      ${choice("vote", "投票のしかた", [["point", "いっせいに指さし"], ["each", "1人ずつ選ぶ"]], { point: "「せーの」で指をさし、いちばん多かった人だけを押します。", each: "1人ずつ、だれに入れるかを押します。数えるのはアプリで、だれがだれに入れたかも残ります。" }[r.vote])}
      ${choice("tie", "同数だったとき", [["runoff", "決選投票"], ["none", "処刑なし"], ["lot", "くじで決める"]], `${{ runoff: "同数の人だけでもう一度。また同数なら、その日の犠牲者はいません。", none: "その日の犠牲者はいません。", lot: "同数の人から、アプリが1人を選びます。" }[r.tie]}${r.tie === "lot" ? "" : "GMが決まる前の初日だけは、くじで1人に決めます。"}`)}
      <h2>そのほかのルール</h2>
      <p class="note rules-now">議論${r.minutes}分、${first}</p>
      <details data-open="rules" ${opened.rules ? "open" : ""}><summary>変える</summary>
        ${step("議論の時間", `${r.minutes}分`, "min", r.minutes > G.MINUTES[0], r.minutes < G.MINUTES.at(-1)!)}
        ${choice("firstSeer", "占い師へのお告げ", [["white", "あり"], ["none", "なし"]], { white: "役職を見るときに、人狼でない人を1人、占い師だけに教えます。", none: "占いは1日目の夜からです。" }[r.firstSeer])}
        ${choice("guardRepeat", `${role("knight", r)}が同じ人を続けて守る`, [["false", "できない"], ["true", "できる"]])}
        ${choice("naming", "役職の呼び方", [["classic", "村人・騎士・共有者"], ["citizen", "市民・狩人・双子"]])}
      </details>
      <h2>GM役</h2>
      <p class="note">最初に処刑された人がGMになります。それまでは、だれが押しても大丈夫です。</p>
      ${noVoice ? `<p class="mute">この画面では音声が出ません。ChromeやSafariで開くと、アプリが読み上げます。</p>` : sub("音声を試す", "try")}
    </section></div>`,
    foot: main("役職を配る", "start", problem ? "disabled" : ""),
  });
}

// ---------- ゲーム中 ----------
function viewDeal(g: Game): string {
  const kicker = `役職を配る　${g.turn + 1}／${g.players.length}人目`;
  if (!open) {
    return page("night", {
      cls: "cover", big: true, kicker, title: san(g, g.turn), lead: "スマホをこの人へ渡してください。",
      body: `<p class="tip"><b>自分の名前だと確かめてから</b>、長押ししてください。<br>ほかの人の役職は見ないでください。</p>`,
      foot: hold(`${esc(G.callOf(g, g.turn))}が長押しで見る`, "open"),
    });
  }
  const me = g.players[g.turn];
  const [a, b] = G.secretLines(g, g.turn);
  return page("night", {
    cls: "secret", kicker: `${esc(me.name + G.honor(me.name))}だけが見る画面`, title: "", menu: false,
    body: `<div class="card"><p class="you">あなたは</p><h1 class="role" tabindex="-1">${role(me.role, g.rules)}</h1><p class="info">${esc(a)}</p><p class="info">${esc(b)}</p></div>`,
    foot: main(g.turn + 1 < g.players.length ? "とじて次の人へ" : "とじて村へ", "next"),
  });
}

function viewDawn(g: Game): string {
  return page("dawn", {
    big: true, cls: "talk", kicker: `${g.day}日目の朝`, title: lines(g),
    body: `${muted()}<p class="tip">${g.day === 1 ? "スマホをまん中に置いて、全員で始めます。" : "退場した人は、ここから話せません。役職も明かしません。"}<br>のこり${G.alive(g).length}人</p>`,
    foot: nav(G.judge(g) ? "結末を見る" : `議論を始める（${g.rules.minutes}分）`, "day"),
  });
}

const clock = (ms: number): string => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
function viewDay(g: Game): string {
  const left = G.timeLeft(g, Date.now());
  const on = g.timer.endAt !== null && left > 0;
  return page("day", {
    big: true, kicker: `${g.day}日目の昼`,
    title: `<span id="clock" role="timer">${clock(left)}</span>`, lead: `<span id="clock-say">${left ? "話し合ってください" : "時間です"}</span>`,
    body: `<div class="pair">${sub(on ? "止める" : left ? "再開する" : "時間切れ", "timer")}${sub("＋1分", "more")}</div>
      <h2>のこり${G.alive(g).length}人</h2>
      <ul class="people">${g.players.map((p, i) => `<li class="${p.alive ? "" : "gone"}"><span class="nm">${esc(p.name)}</span><small>${p.alive ? "" : fate(g, i)}</small></li>`).join("")}</ul>`,
    foot: main("投票へ進む", "vote"),
  });
}
function fate(g: Game, i: number): string {
  for (const h of g.history) {
    if (h.kind === "day" && h.executed === i) return `${h.day}日目 処刑`;
    if (h.kind === "night" && h.victims.includes(i)) return `${h.day + 1}日目 朝`;
  }
  return "";
}

function viewVote(g: Game): string {
  const kicker = `${g.day}日目　${g.runoff ? "決選投票" : "投票"}`;
  const me = G.voterOf(g);
  if (me !== null) {
    return page("dusk", {
      cls: "talk", kicker: `${kicker}　${g.voter + 1}／${G.alive(g).length}人目`, title: lines(g),
      body: `${muted()}<p class="who">投票する人<b class="nm">${esc(G.nameOf(g, me))}</b></p><p class="do">入れる相手を押すと、次の人に進みます。</p>${pickList(g, G.voteTargets(g), null)}`,
      foot: `<div class="nav">${noVoice ? "" : sub("もう一度<br>読む", "say")}<button type="button" class="alt grow" data-act="back">${G.backLabel(g)}</button></div>`,
    });
  }
  return page("dusk", {
    cls: "talk", kicker, title: lines(g),
    body: `${muted()}<p class="do">いちばん多く指された人を押してください。</p>${pickList(g, G.voteTargets(g), picked)}<p class="center">${sub(g.runoff ? "また同数だった" : "同数だった", "tie")}</p>`,
    foot: nav(picked === null ? "1人選んでください" : `${esc(G.callOf(g, picked))}を処刑`, "point", picked === null ? "disabled" : ""),
  });
}
function viewTied(g: Game): string {
  return page("dusk", {
    cls: "talk", kicker: `${g.day}日目　同数`, title: lines(g),
    body: `${muted()}<p class="do">同数だった人を、全員押してください。</p>${pickList(g, G.alive(g), tiedIds)}`,
    foot: nav(tiedIds.length < 2 ? "2人以上選んでください" : g.rules.tie === "runoff" ? "決選投票へ" : "くじで決める", "tied", tiedIds.length < 2 ? "disabled" : ""),
  });
}
const votesList = (g: Game, votes: (number | null)[]): string =>
  `<ul class="tally">${G.tallyOf(votes).map((t) => `<li><span class="nm">${esc(G.nameOf(g, t.target))}</span><b>${t.voters.length}票</b><small>${t.voters.map((v) => esc(G.nameOf(g, v))).join("・")}</small></li>`).join("")}</ul>`;
function viewCount(g: Game): string {
  return page("dusk", { cls: "talk", kicker: `${g.day}日目　開票`, title: `<span>${G.speech(g)[0]}</span>`, body: `${muted()}${votesList(g, g.votes)}`, foot: nav("結果へ", "count") });
}
function viewExec(g: Game): string {
  return page("dusk", {
    big: true, cls: "talk", kicker: `${g.day}日目　処刑`, title: lines(g),
    body: `${muted()}<p class="tip">${g.exec === null ? "" : "役職は明かさないでください。"}${g.gm === null ? "この人が、次からGMになります。" : ""}<br>まちがえたときは、メニューから戻せます。</p>`,
    foot: nav("夜へ進む", "night"),
  });
}
function viewHandover(g: Game): string {
  return page("night", {
    big: true, cls: "talk cover", kicker: "GMの交代", title: lines(g),
    body: `${muted()}<p class="tip">ここから先は、全員の役職が分かる画面になります。ほかの人には見せないでください。<br>GMは、大きい文が流れたら下の説明どおりに押すだけです。</p>`,
    foot: hold(`${esc(G.callOf(g, g.gm!))}が長押しで始める`, "gm"),
  });
}

/** 夜。GMだけが見る。上に読み上げる文、下にやることを1つだけ出す */
function viewNight(g: Game): string {
  const step = G.stepOf(g);
  const who = (x: Role): string => {
    const ids = G.having(g, x);
    return `<p class="who">${role(x, g.rules)}<b class="nm">${ids.length ? ids.map((i) => esc(G.nameOf(g, i))).join("・") : "退場ずみ"}</b></p>`;
  };
  const gone = (x: Role): string => `<p class="do">${role(x, g.rules)}はもういません。気づかれないよう、5秒ほど待ってから次へ。</p>`;
  const verdict = (i: number, x: Role): string => {
    const wolf = g.players[i].role === "wolf";
    return `<div class="verdict"><p>${san(g, i)}は</p><p class="mark" aria-hidden="true">${wolf ? "●" : "○"}</p><p class="ans">${wolf ? "人狼" : "人狼ではない"}</p></div><p class="do">この画面を${role(x, g.rules)}に見せてください。<br>うなずいたら次へ。</p>`;
  };
  if (step.endsWith("Close")) {
    return page("night", {
      big: true, cls: "talk", kicker: `${g.day}日目の夜　${g.step + 1}／${G.nightSteps(g).length}`, title: lines(g),
      body: `${muted()}<p class="do">全員の目が閉じているのを確かめてから、次へ。</p>`, foot: nav("次へ", "step"),
    });
  }
  let body = "";
  const c = G.caller(g);
  if (step === "sleep") body = `<p class="do">全員が顔をふせたら、次へ。</p>`;
  else if (step === "check") {
    const v = G.nightResult(g);
    const row = (x: Role, t: number | null, verb: string) => (t === null ? "" : `<li>${role(x, g.rules)}<span><b class="nm">${esc(G.nameOf(g, t))}</b>${verb}</span></li>`);
    body = `<ul class="check">${row("wolf", v.attack, "を襲う")}${row("seer", g.picks.seer, "を占う")}${row("knight", v.guard, "を守る")}</ul>
      <p class="dead">明日の朝の犠牲者　<b class="nm">${v.victims.map((i) => esc(G.nameOf(g, i))).join("・") || "なし"}</b></p><p class="do">合っていれば次へ。<br>朝になります。</p>`;
  } else if (step === "seerResult") {
    body = who("seer") + (g.picks.seer !== null && G.having(g, "seer").length ? verdict(g.picks.seer, "seer") : gone("seer"));
  } else if (step === "medium") {
    const t = G.executedToday(g);
    body = who("medium") + (!G.having(g, "medium").length ? gone("medium") : t === null ? `<p class="do">今日は処刑がありません。首を横にふって伝えてから、次へ。</p>` : verdict(t, "medium"));
  } else {
    const many = step === "wolf" && G.having(g, "wolf").length > 1 ? "<br>2人以上いるときは、同じ人を指すまで待ちます。" : "";
    const x = step as G.Caller;
    body = who(x) + (c ? `<p class="do">指さされた人を押してください。${many}</p>${pickList(g, G.targets(g, c), g.picks[c])}` : gone(x));
  }
  return page("night", {
    cls: "talk", kicker: `${g.day}日目の夜　${g.step + 1}／${G.nightSteps(g).length}`, title: step === "check" ? "<span>今夜の結果</span>" : lines(g), body: (step === "check" ? "" : muted()) + body,
    foot: nav(G.canNext(g) ? (step === "check" ? "次へ（朝になる）" : "次へ") : "1人選んでください", "step", G.canNext(g) ? "" : "disabled"),
  });
}

function viewEnd(g: Game): string {
  const w = g.winner!;
  const naming = g.rules;
  const winners = g.players.filter((p) => G.teamOf(p.role) === w && (w !== "fox" || p.alive));

  return page(w === "village" ? "day" : w === "wolf" ? "blood" : "fox", {
    big: true, menu: false, kicker: "決着", title: lines(g),
    cls: "talk",
    body: `${muted()}<p class="center winners">勝者　${winners.map((p) => `<b class="nm">${esc(p.name)}</b>`).join("・") || "なし"}</p>
      <div class="cols"><section><h2>全員の役職</h2><ul class="tally roles">${g.players.map((p, i) => `<li><span class="nm">${esc(p.name)}</span><b class="${p.role === "wolf" ? "wolf" : ""}">${role(p.role, naming)}</b><small>${p.alive ? "生存" : fate(g, i)}</small></li>`).join("")}</ul></section>
      <section><h2>夜に起きていたこと</h2>${story(g).map((d) => `<h3>${d.title}</h3><ul class="log">${d.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`).join("")}${sub("記録をコピー", "copy")}<textarea id="copy-text" readonly hidden aria-label="記録"></textarea></section></div>`,
    foot: `${nav("同じ配役でもう一度", "again")}${sub("参加者や配役を変える", "quit")}`,
  });
}
/** 感想戦のための記録 */
function story(g: Game): { title: string; lines: string[] }[] {
  const nm = (i: number) => G.nameOf(g, i);
  const r = (x: Role) => role(x, g.rules);
  const out: { title: string; lines: string[] }[] = [];
  if (g.white !== null) out.push({ title: "役職を見たとき", lines: [`お告げ：${nm(g.white)}は人狼ではない`] });
  for (const h of g.history) {
    if (h.kind === "day") {
      const gm = g.gm !== null && h.executed === g.gm ? "、GMになった" : "";
      out.push({ title: `${h.day}日目 昼`, lines: [...(h.votes ? G.tallyOf(h.votes).map((t) => `${nm(t.target)} ${t.voters.length}票（${t.voters.map(nm).join("・")}）`) : []), h.executed === null ? "同数で、処刑なし" : `${h.tie ? "同数からくじで" : ""}処刑：${nm(h.executed)}（${r(g.players[h.executed].role)}${gm}）`] });
      continue;
    }
    const lines: string[] = [];
    if (h.seer) lines.push(`${r("seer")}：${nm(h.seer.target)}を占い、${h.seer.wolf ? "人狼" : "人狼ではない"}`);
    if (h.guard !== null) lines.push(`${r("knight")}：${nm(h.guard)}を守った`);
    if (h.attack !== null) lines.push(`人狼：${nm(h.attack)}を襲った${h.victims.includes(h.attack) && h.attack !== h.cursed ? "" : h.attack === h.guard ? "が、守られた" : "が、死ななかった"}`);
    if (h.cursed !== null) lines.push(`${r("fox")}：${nm(h.cursed)}は占われて死んだ`);
    if (lines.length) out.push({ title: `${h.day}日目 夜`, lines });
  }
  return out;
}
const copyText = (g: Game): string =>
  [`【人狼の記録】${{ village: `${role("villager", g.rules)}陣営`, wolf: "人狼陣営", fox: "妖狐" }[g.winner!]}の勝ち`, g.players.map((p) => `${p.name}＝${role(p.role, g.rules)}`).join("／"), ...story(g).flatMap((d) => [`■ ${d.title}`, ...d.lines])].join("\n");

// ---------- 描画 ----------
function render(): void {
  const g = game;
  const html = !g ? viewSetup() : { deal: viewDeal, dawn: viewDawn, day: viewDay, vote: viewVote, tied: viewTied, count: viewCount, exec: viewExec, handover: viewHandover, night: viewNight, end: viewEnd }[g.phase](g);
  const id = g ? [g.phase, g.day, g.turn, g.step, g.voter, !!g.runoff, open].join() : "setup";
  const active = document.activeElement as HTMLElement | null;
  const back = active?.id ? `#${active.id}` : (["pick", "step", "act"] as const).map((k) => (active?.dataset[k] ? `[data-${k}="${active.dataset[k]}"]` : "")).find(Boolean);
  const y = window.scrollY;
  app.innerHTML = html;
  if (id !== screenId) {
    screenId = id;
    window.scrollTo(0, 0);
    app.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
    if (g && !open) say(G.speech(g)); else hush();
  } else {
    window.scrollTo(0, y);
    if (back) app.querySelector<HTMLElement>(back)?.focus({ preventScroll: true });
  }
  keepAwake();
}

function viewMenu(g: Game): string {
  const label = G.backLabel(g);
  const past = g.history.flatMap((h) => h.kind === "day" ? [`${h.day}日目 昼　処刑：${h.executed === null ? "なし（同数）" : esc(G.nameOf(g, h.executed))}${h.votes ? `<small>${G.tallyOf(h.votes).map((t) => `${t.voters.map((v) => esc(G.nameOf(g, v))).join("・")}→${esc(G.nameOf(g, t.target))}`).join("　")}</small>` : ""}`] : [`${h.day + 1}日目 朝　犠牲者：${h.victims.map((i) => esc(G.nameOf(g, i))).join("・") || "なし"}`]);
  const c = [...G.SPECIALS.filter((x) => g.counts[x]).map((x) => `${role(x, g.rules)}${g.counts[x]}`), `${role("villager", g.rules)}${G.villagersIn(g.players.length, g.counts)}`].join("　");
  if (quitAsk) return `<h2>このゲームをやめますか？</h2><p>ここまでの進行は消えます。参加者の名前と配役は残ります。</p><button type="button" class="go danger" data-act="quit">やめて最初に戻る</button><button type="button" class="alt" data-act="close">続ける</button>`;
  return `<h2>メニュー</h2>
    <button type="button" class="alt wide" data-act="back" ${label ? "" : "disabled"}>${label ? `ひとつ前に戻す<small>${esc(label)}</small>` : "ひとつ前に戻す<small>ここからは戻せません</small>"}</button>
    <h3>これまで</h3><ul class="log">${past.length ? past.map((l) => `<li>${l}</li>`).join("") : "<li>まだ何も起きていません</li>"}</ul>
    <h3>この村の配役</h3><p>${c}</p>
    ${g.phase === "night" ? `<details><summary>全員の役職（GMだけ）</summary><ul class="tally roles">${g.players.map((p, i) => `<li><span class="nm">${esc(p.name)}</span><b class="${p.role === "wolf" ? "wolf" : ""}">${role(p.role, g.rules)}</b><small>${p.alive ? "" : fate(g, i)}</small></li>`).join("")}</ul></details>` : ""}
    <button type="button" class="alt wide" data-act="ask-quit">ゲームをやめる</button>
    <button type="button" class="go" data-act="close">とじる</button>`;
}
function showMenu(): void { if (!game) return; menu.innerHTML = viewMenu(game); if (!menu.open) menu.showModal(); }

// ---------- 操作 ----------
const rng = (): number => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
const acts: Record<string, () => void> = {
  start: () => { keepSetup(); set(G.newGame(setup.names, setup.counts, setup.rules, rng)); },
  preset: () => { setup.custom = false; setup.counts = G.presetFor(setup.names.length); keepSetup(); render(); },
  next: () => game && set(G.passOn(game)),
  step: () => game && set(G.nextStep(game)),
  say: () => game && say(G.speech(game)),
  try: () => say(["夜になりました。", "全員、目を閉じて、顔をふせてください。"]),
  day: () => { if (game) { armBell(); rang = false; set(G.startDay(game, Date.now())); } },
  timer: () => { if (game) { armBell(); if (G.timeLeft(game, Date.now()) > 0) set(G.toggleTimer(game, Date.now())); } },
  more: () => { if (game) { armBell(); rang = false; set(G.addMinute(game, Date.now())); } },
  vote: () => game && set(G.startVote(game, Date.now())),
  point: () => game && picked !== null && set(G.pointAt(game, picked)),
  tie: () => game && set(G.declareTie(game, rng)),
  tied: () => game && set(G.setTied(game, tiedIds, rng)),
  count: () => game && set(G.closeCount(game, rng)),
  night: () => game && set(G.confirmExec(game)),
  again: () => game && set(G.newGame(game.players.map((p) => p.name), game.counts, game.rules, rng)),
  quit: () => { quitAsk = false; if (menu.open) menu.close(); set(null); },
  menu: () => { quitAsk = false; showMenu(); },
  "ask-quit": () => { quitAsk = true; showMenu(); },
  close: () => menu.close(),
  back: () => { menu.close(); if (game) set(G.back(game)); },
  copy: () => { if (game) void copy(copyText(game)); },
};
async function copy(text: string): Promise<void> {
  try { await navigator.clipboard.writeText(text); live.textContent = "記録をコピーしました"; toast("記録をコピーしました"); }
  catch { const t = app.querySelector<HTMLTextAreaElement>("#copy-text")!; t.hidden = false; t.value = text; t.focus(); t.select(); toast("下の枠から選んでコピーしてください"); }
}
function toast(text: string): void {
  const el = document.querySelector<HTMLElement>("#toast")!;
  el.textContent = text; el.hidden = false;
  setTimeout(() => { el.hidden = true; }, 2600);
}

document.addEventListener("click", (e) => {
  const b = (e.target as Element).closest<HTMLElement>("button");
  if (!b || (b as HTMLButtonElement).disabled) return;
  if (b.dataset.act) { acts[b.dataset.act]?.(); return; }
  if (b.dataset.pick && game) {
    const i = Number(b.dataset.pick);
    if (game.phase === "night") set(G.pick(game, i));
    else if (G.voterOf(game) !== null) set(G.castVote(game, i));
    else if (game.phase === "tied") { tiedIds = tiedIds.includes(i) ? tiedIds.filter((x) => x !== i) : [...tiedIds, i]; render(); }
    else { picked = i; render(); }
    return;
  }
  if (b.dataset.step) stepBy(b.dataset.step);
});
function stepBy(key: string): void {
  const [what, d] = [key.split(":")[0], Number(key.split(":")[1])];
  if (what === "n") {
    const names = [...setup.names];
    if (d > 0 && names.length < G.MAX_PLAYERS) names.push("");
    if (d < 0 && names.length > G.MIN_PLAYERS) { const empty = names.lastIndexOf(""); names.splice(empty >= 0 ? empty : names.length - 1, 1); }
    setup.names = names;
    if (!setup.custom) setup.counts = G.presetFor(names.length);
  } else if (what === "min") {
    setup.rules.minutes = G.MINUTES[Math.min(G.MINUTES.length - 1, Math.max(0, G.MINUTES.indexOf(setup.rules.minutes) + d))];
  } else {
    const r = what as Special, l = G.LIMITS[r];
    setup.counts = { ...setup.counts, [r]: l[Math.min(l.length - 1, Math.max(0, l.indexOf(setup.counts[r]) + d))] };
    setup.custom = true;
  }
  keepSetup();
  render();
}
document.addEventListener("input", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.dataset.name) { setup.names[Number(t.dataset.name)] = t.value.slice(0, 12); keepSetup(); }
});
document.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.type !== "radio") return;
  const v = t.value === "true" ? true : t.value === "false" ? false : t.value;
  setup.rules = { ...setup.rules, [t.name]: v } as Rules;
  keepSetup();
  render();
  app.querySelector<HTMLElement>(`input[name="${t.name}"]:checked`)?.focus({ preventScroll: true });
});
document.addEventListener("toggle", (e) => {
  const d = e.target as HTMLDetailsElement;
  if (d.dataset?.open) opened = { ...opened, [d.dataset.open]: d.open };
}, true);

// 長押し。前の人の押し間違いで、次の人の画面が開かないようにする
let holding = 0;
const HOLD_MS = 450;
function holdStart(el: HTMLElement): void {
  holdEnd();
  el.classList.add("on");
  holding = window.setTimeout(() => { holding = 0; if (el.dataset.hold === "gm" && game) set(G.startNight(game)); else { open = true; render(); } }, HOLD_MS);
}
function holdEnd(): void {
  if (holding) clearTimeout(holding);
  holding = 0;
  app.querySelector(".hold")?.classList.remove("on");
}
const holdOf = (e: Event): HTMLElement | null => (e.target as Element).closest?.<HTMLElement>("[data-hold]") ?? null;
document.addEventListener("pointerdown", (e) => { const h = holdOf(e); if (h) holdStart(h); });
for (const n of ["pointerup", "pointercancel"]) document.addEventListener(n, holdEnd);
document.addEventListener("keydown", (e) => {
  if (e.key !== " " && e.key !== "Enter") return;
  const h = holdOf(e);
  if (h) { e.preventDefault(); if (!e.repeat) holdStart(h); }
});
document.addEventListener("keyup", holdEnd);
document.addEventListener("contextmenu", (e) => { if (holdOf(e)) e.preventDefault(); });

// ほかのアプリに切り替えたら、役職の画面は伏せる
document.addEventListener("visibilitychange", () => {
  if (document.hidden) hush();
  if (document.hidden && open) { open = false; render(); }
  if (!document.hidden) keepAwake();
});

// ---------- 読み上げ ----------
let voice: SpeechSynthesisVoice | null = null;
let turnOfSay = 0;
let speaking: SpeechSynthesisUtterance | null = null; // 読み終わる前に捨てられて、次の文へ進まなくなるのを防ぐ
const findVoice = (): void => { const all = speechSynthesis.getVoices().filter((v) => v.lang.replace("_", "-").startsWith("ja")); voice = all.find((v) => v.localService) ?? all[0] ?? null; };
if (!noVoice) { findVoice(); speechSynthesis.addEventListener?.("voiceschanged", findVoice); }
function hush(): void { turnOfSay++; if (!noVoice) speechSynthesis.cancel(); }
/** 1文ずつ、間をあけて読む。次の画面へ進んだら、読みかけは止める */
function say(parts: string[]): void {
  hush();
  if (noVoice) return;
  const mine = turnOfSay;
  let started = false;
  const next = (k: number): void => {
    if (mine !== turnOfSay || k >= parts.length) return;
    const u = new SpeechSynthesisUtterance(parts[k]);
    u.lang = "ja-JP"; u.rate = 0.92; u.pitch = 0.85; if (voice) u.voice = voice;
    u.onstart = () => { started = true; };
    u.onend = () => { setTimeout(() => next(k + 1), 700); };
    speaking = u;
    speechSynthesis.speak(speaking);
  };
  setTimeout(() => next(0), 60);
  setTimeout(() => { if (mine === turnOfSay && !started && !document.hidden) toast("音声が出ないときは、大きい文を読み上げてください"); }, 3500);
}

// ---------- 時計と鐘 ----------
let audio: AudioContext | null = null;
function armBell(): void {
  try { audio ??= new AudioContext(); void audio.resume(); } catch { /* 音が出せない端末では表示だけ */ }
}
function bell(): void {
  try { navigator.vibrate?.([300, 150, 300]); } catch { /* なし */ }
  if (!audio) return;
  const t = audio.currentTime;
  for (const [at, hz] of [[0, 523], [0.7, 523], [1.4, 392]]) {
    const o = audio.createOscillator(), v = audio.createGain();
    o.type = "triangle"; o.frequency.value = hz;
    v.gain.setValueAtTime(0.0001, t + at); v.gain.exponentialRampToValueAtTime(0.4, t + at + 0.02); v.gain.exponentialRampToValueAtTime(0.0001, t + at + 1.6);
    o.connect(v).connect(audio.destination); o.start(t + at); o.stop(t + at + 1.7);
  }
}
setInterval(() => {
  if (!game || game.phase !== "day") return;
  const left = G.timeLeft(game, Date.now());
  const el = document.querySelector("#clock");
  if (el) el.textContent = clock(left);
  document.body.classList.toggle("hurry", left > 0 && left <= 30000);
  if (left === 0 && game.timer.endAt !== null && !rang) { rang = true; bell(); setTimeout(() => say(["時間です。", "話し合いを、やめてください。"]), 2200); set(G.toggleTimer(game, Date.now())); live.textContent = "時間です"; }
}, 250);

// 議論中や回している間に画面が消えないようにする
let asking = false;
let lock: { release(): Promise<void>; released: boolean } | null = null;
function keepAwake(): void {
  const wl = (navigator as unknown as { wakeLock?: { request(t: "screen"): Promise<NonNullable<typeof lock>> } }).wakeLock;
  if (!game && lock) { void lock.release().catch(() => {}); lock = null; }
  if (game && wl && !document.hidden && !asking && (!lock || lock.released)) { asking = true; wl.request("screen").then((l) => { lock = l; }).catch(() => {}).finally(() => { asking = false; }); }
}

menu.addEventListener("click", (e) => { if (e.target === menu) menu.close(); });
render();
