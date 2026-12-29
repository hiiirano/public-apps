import { test } from "node:test";
import assert from "node:assert/strict";
import * as G from "./game.ts";
import type { Counts, Game, NightLog, Role, Rules } from "./game.ts";

const seeded = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const R: Rules = { ...G.DEFAULT_RULES, firstSeer: "none", tie: "none" };
/** 役職を指定した盤面 */
function table(roles: Role[], rules: Partial<Rules> = {}): Game {
  const counts = Object.fromEntries(G.SPECIALS.map((r) => [r, roles.filter((x) => x === r).length])) as Counts;
  const g = G.newGame(roles.map(() => ""), counts, { ...R, ...rules }, seeded(1));
  return { ...g, players: g.players.map((p, i) => ({ ...p, role: roles[i] })) };
}
const dealt = (g: Game): Game => { while (g.phase === "deal") g = G.passOn(g); return g; };
/** 朝から処刑まで進める */
const voting = (g: Game): Game => G.startVote(G.startDay(g, 0), 0);
const execute = (g: Game, t: number | null): Game => G.confirmExec(t === null ? G.declareTie(voting(g), seeded(1)) : G.pointAt(voting(g), t));
/** 夜を最後まで進める */
function night(g: Game, p: { wolf?: number; seer?: number; knight?: number }): Game {
  g = G.startNight(g);
  while (g.phase === "night") {
    const c = G.caller(g);
    if (c) { const n = G.pick(g, p[c]!); assert.notEqual(n, g, `${c} が ${p[c]} を選べない`); g = n; }
    const n = G.nextStep(g); assert.notEqual(n, g); g = n;
  }
  return g;
}
const victims = (g: Game) => (g.history.findLast((h) => h.kind === "night") as NightLog).victims;

test("おすすめ配役は4〜16人のすべてで始められる", () => {
  for (let n = 4; n <= 16; n++) { const c = G.presetFor(n); assert.equal(G.countsProblem(n, c), null); assert.ok(G.villagersIn(n, c) >= 2); assert.ok(G.validCounts(c)); }
});
test("始められない配役を断る", () => {
  assert.ok(G.countsProblem(4, { ...G.presetFor(4), wolf: 2 }));
  assert.ok(G.countsProblem(4, G.presetFor(16)));
  assert.throws(() => G.newGame(["", "", "", ""], { ...G.presetFor(4), wolf: 2 }, R, Math.random));
});
test("名前：空欄は番号、同名には印", () => {
  assert.deepEqual(G.displayNames(["", "たなか", " たなか ", "1番"]), ["1番", "たなか", "たなか(2)", "1番(2)"]);
});
test("配り方に偏りがない（人狼になる席は均等）", () => {
  const rng = seeded(7), hit = new Array(9).fill(0), N = 9000;
  for (let k = 0; k < N; k++) G.newGame(new Array(9).fill(""), G.presetFor(9), R, rng).players.forEach((p, i) => { if (p.role === "wolf") hit[i]++; });
  for (const h of hit) assert.ok(Math.abs(h / N - 2 / 9) < 0.02, String(hit));
});
test("お告げは人狼・妖狐・本人にならない", () => {
  const rng = seeded(3);
  for (let k = 0; k < 2000; k++) { const g = G.newGame(new Array(14).fill(""), G.presetFor(14), { ...R, firstSeer: "white" }, rng); assert.ok(!["wolf", "fox", "seer"].includes(g.players[g.white!].role)); }
});

const NINE: Role[] = ["wolf", "wolf", "madman", "seer", "medium", "knight", "villager", "villager", "villager"];
test("最初に処刑された人がGMになり、2回目以降の処刑ではかわらない", () => {
  let g = dealt(table(NINE));
  assert.equal(g.phase, "dawn"); assert.equal(g.day, 1);
  g = execute(g, 8);
  assert.equal(g.phase, "handover"); assert.equal(g.gm, 8);
  g = execute(night(g, { wolf: 6, seer: 0, knight: 7 }), 7);
  assert.equal(g.phase, "night"); assert.equal(g.gm, 8);
});
test("9人村を通しで：護衛・襲撃・霊媒の相手・決着", () => {
  let g = execute(dealt(table(NINE)), 8);
  assert.equal(G.executedToday(g), 8);
  g = night(g, { wolf: 6, seer: 0, knight: 6 });
  assert.deepEqual(victims(g), []); assert.equal(g.day, 2);
  g = execute(g, 0);
  assert.equal(G.executedToday(g), 0);
  assert.ok(!G.targets(g, "knight").includes(6), "同じ人を続けて守れない");
  g = night(g, { wolf: 6, seer: 1, knight: 7 });
  assert.deepEqual(victims(g), [6]);
  g = execute(g, 1);
  assert.equal(g.winner, "village");
});
test("連続護衛ありなら同じ人を守れる", () => {
  const g = execute(night(execute(dealt(table(NINE, { guardRepeat: true })), 8), { wolf: 7, seer: 0, knight: 6 }), null);
  assert.ok(G.targets(g, "knight").includes(6));
});
test("選べる相手：人狼は仲間を、占い師と騎士は自分を選べない。退場者は出ない", () => {
  const g = G.startNight(execute(dealt(table(NINE)), 8));
  assert.deepEqual(G.targets(g, "wolf"), [2, 3, 4, 5, 6, 7]);
  assert.ok(!G.targets(g, "seer").includes(3)); assert.ok(!G.targets(g, "knight").includes(5));
  for (const c of ["wolf", "seer", "knight"] as const) assert.ok(!G.targets(g, c).includes(8));
});
test("役職が退場しても、夜の場面の数と読み上げは変わらない", () => {
  const all = (g: Game) => { const out: string[][] = []; g = G.startNight(g); while (g.phase === "night") { out.push(G.speech(g)); const c = G.caller(g); if (c) g = G.pick(g, G.targets(g, c)[0]); g = G.nextStep(g); } return out; };
  const base = all(execute(dealt(table(NINE)), 8));
  for (const dead of [3, 4, 5]) assert.deepEqual(all(execute(dealt(table(NINE)), dead)), base);
  assert.equal(base.length, 11);
  assert.ok(!base.flat().some((t) => /人狼です|人狼では|番/.test(t)), "夜の読み上げに、名前や結果が入らない");
  // 目を閉じる文と、目を開ける文は、必ず別の場面になる
  for (const s of base) assert.ok(!(s.join().includes("閉じて") && s.join().includes("開けて")), s.join());
  for (const [i, who] of [[2, "人狼"], [5, "占い師"], [7, "霊媒師"], [9, "騎士"]] as const) { assert.deepEqual(base[i], [`${who}は、目を閉じてください。`]); assert.ok(base[i + 1].length === 0 || base[i + 1][0].includes("目を開けて")); }
});
test("入れていない役職があると次へ進めない。退場した役職は飛ばせる", () => {
  let g = G.nextStep(G.startNight(execute(dealt(table(NINE)), 3)));
  assert.equal(G.stepOf(g), "wolf"); assert.equal(G.nextStep(g), g);
  g = G.nextStep(G.pick(g, 6)); assert.equal(G.stepOf(g), "wolfClose");
  g = G.nextStep(g); assert.equal(G.stepOf(g), "seer"); assert.equal(G.caller(g), null);
  assert.equal(G.stepOf(G.nextStep(g)), "seerResult");
});
test("人狼の数が村の人数以上になったら人狼の勝ち", () => {
  let g = execute(dealt(table(["wolf", "villager", "villager", "villager"])), 1);
  assert.equal(g.phase, "handover");
  g = G.startDay(night(g, { wolf: 2 }), 0);
  assert.equal(g.winner, "wolf");
});
const FOX: Role[] = ["fox", "seer", "wolf", "villager", "villager", "villager", "villager"];
test("妖狐：襲われても死なず、占われると死ぬ", () => {
  const g = execute(dealt(table(FOX)), 6);
  assert.deepEqual(victims(night(g, { wolf: 0, seer: 2 })), []);
  assert.deepEqual(victims(night(g, { wolf: 3, seer: 0 })), [0, 3]);
});
test("妖狐が残っていれば、村も人狼も勝てない", () => {
  const g = dealt(table(FOX));
  assert.equal(execute(g, 2).winner, "fox");
  const h = execute(night(execute(g, 3), { wolf: 4, seer: 2 }), 5); // 残り 妖狐・占い・人狼・村1
  assert.equal(h.phase, "night");
  assert.equal(G.startDay(night(h, { wolf: 6, seer: 2 }), 0).winner, "fox");
});
test("戻す：夜は前の場面で入れ直せる。朝になったら戻せない", () => {
  let g = G.nextStep(G.startNight(execute(dealt(table(NINE)), 8)));
  g = G.nextStep(G.pick(g, 6)); g = G.back(g);
  assert.equal(G.stepOf(g), "wolf"); assert.equal(g.picks.wolf, 6);
  g = G.pick(g, 7); assert.equal(g.picks.wolf, 7);
  g = night(g, { wolf: 7, seer: 0, knight: 6 });
  assert.equal(G.backLabel(g), null); assert.deepEqual(victims(g), [7]);
  const v = G.startVote(G.startDay(g, 0), 1000); assert.equal(G.back(v).phase, "day");
  const e = G.back(G.pointAt(v, 0)); assert.equal(e.phase, "vote"); assert.ok(e.players[0].alive);
});
const pointTable = (rules: Partial<Rules>, gm: boolean): Game => { const g = dealt(table(NINE, rules)); return voting(gm ? night(execute(g, 8), { wolf: 7, seer: 0, knight: 6 }) : g); };
test("指さしで同数：決選投票。また同数なら犠牲者なし、初日だけはくじ", () => {
  for (const gm of [false, true]) {
    const v = pointTable({ tie: "runoff" }, gm), t = G.declareTie(v, seeded(1));
    assert.equal(t.phase, "tied"); assert.equal(G.setTied(t, [0], seeded(1)), t, "2人以上");
    const r = G.setTied(t, [4, 0], seeded(1));
    assert.equal(r.phase, "vote"); assert.deepEqual(G.voteTargets(r), [0, 4]); assert.equal(G.pointAt(r, 5), r);
    assert.ok(G.speech(r).join().includes("1番さんと、5番さんの、決選投票"));
    assert.equal(G.pointAt(r, 4).exec, 4);
    const again = G.declareTie(r, seeded(2));
    assert.equal(again.phase, "exec");
    if (gm) { assert.equal(again.exec, null); assert.deepEqual(G.speech(again), ["投票が、同数になりました。", "今日の犠牲者は、いません。"]); assert.equal(G.confirmExec(again).phase, "night"); }
    else { assert.ok([0, 4].includes(again.exec!)); assert.equal(again.tie, "lot"); }
  }
});
test("指さしで同数：処刑なし／くじ", () => {
  assert.equal(G.declareTie(pointTable({ tie: "none" }, true), seeded(1)).exec, null);
  const first = G.setTied(G.declareTie(pointTable({ tie: "none" }, false), seeded(1)), [1, 2], seeded(1));
  assert.ok([1, 2].includes(first.exec!)); assert.equal(G.confirmExec(first).phase, "handover");
  const hit = [0, 0], rng = seeded(9), t = G.declareTie(pointTable({ tie: "lot" }, true), rng);
  for (let i = 0; i < 4000; i++) hit[[2, 5].indexOf(G.setTied(t, [2, 5], rng).exec!)]++;
  assert.ok(Math.abs(hit[0] - 2000) < 160, String(hit));
});
const castAll = (g: Game, to: Record<number, number>): Game => { while (G.voterOf(g) !== null) { const n = G.castVote(g, to[G.voterOf(g)!]); assert.notEqual(n, g); g = n; } return g; };
test("1人ずつの投票：数えるのも同数の判定も自動。自分には入れられない", () => {
  const v = voting(dealt(table(["wolf", "villager", "villager", "villager", "villager"], { vote: "each", tie: "runoff" })));
  assert.equal(G.castVote(v, 0), v); assert.equal(G.pointAt(v, 1), v);
  const one = castAll(v, { 0: 1, 1: 0, 2: 0, 3: 1, 4: 0 });
  assert.equal(one.phase, "count"); assert.deepEqual(G.speech(one), ["開票します。", "1番さん、3票。", "2番さん、2票。"]);
  const e = G.closeCount(one, seeded(1)); assert.equal(e.exec, 0);
  assert.deepEqual((G.confirmExec(e).history[0] as G.DayLog).votes, [1, 0, 0, 1, 0]);
  const run = G.closeCount(castAll(v, { 0: 1, 1: 0, 2: 0, 3: 1, 4: 2 }), seeded(1));
  assert.equal(run.phase, "vote"); assert.deepEqual(run.runoff, [0, 1]); assert.equal(run.voter, 0);
  assert.deepEqual(G.voteTargets(run), [1]); assert.equal(G.castVote(run, 2), run);
  assert.equal(G.closeCount(castAll(run, { 0: 1, 1: 0, 2: 0, 3: 0, 4: 1 }), seeded(1)).exec, 0);
});
test("投票を戻す：1人ずつ戻せて、処刑の前なら開票にも戻れる", () => {
  let g = voting(dealt(table(NINE, { vote: "each" })));
  g = G.castVote(G.castVote(g, 1), 0); assert.equal(G.backLabel(g), "2番さんの投票に戻す");
  g = G.back(g); assert.equal(g.voter, 1); assert.deepEqual(g.votes.slice(0, 2), [1, null]);
  assert.equal(G.back(G.back(g)).phase, "day");
  g = castAll(g, { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0 });
  assert.equal(G.back(G.closeCount(g, seeded(1))).phase, "count"); assert.equal(G.back(g).voter, 8);
});
test("タイマー：止める・足す・投票に行くと止まる", () => {
  let g = G.startDay(dealt(table(NINE)), 0);
  assert.equal(G.timeLeft(g, 60000), 240000);
  g = G.toggleTimer(g, 60000); assert.equal(G.timeLeft(g, 999999), 240000);
  g = G.addMinute(g, 0); assert.equal(G.timeLeft(g, 999999), 300000);
  g = G.toggleTimer(g, 0); assert.equal(G.timeLeft(g, 400000), 0);
  g = G.addMinute(g, 400000); assert.equal(G.timeLeft(g, 430000), 30000);
  assert.equal(G.startVote(g, 430000).timer.endAt, null);
});
test("でたらめに5000回遊んでも必ず終わり、途中の保存も読み戻せる", () => {
  const rng = seeded(42); const wins: Record<string, number> = { village: 0, wolf: 0, fox: 0 };
  const any = <T>(a: T[]): T => { assert.ok(a.length, "選べる人がいない"); return a[Math.floor(rng() * a.length)]; };
  for (let k = 0; k < 5000; k++) {
    const n = 4 + Math.floor(rng() * 13);
    let g = G.newGame(new Array(n).fill(""), G.presetFor(n), { naming: k % 2 ? "classic" : "citizen", firstSeer: k % 3 ? "white" : "none", guardRepeat: rng() < 0.5, vote: k % 4 < 2 ? "point" : "each", tie: (["runoff", "none", "lot"] as const)[k % 3], minutes: 3 }, rng), steps = 0;
    while (g.phase !== "end") {
      assert.ok(++steps < 3000);
      if (steps % 7 === 0) assert.deepEqual(G.parseGame(JSON.stringify(g)), g);
      assert.ok((G.speech(g).length > 0 || G.stepOf(g) === "check") && !/undefined|null/.test(G.speech(g).join()));
      if (rng() < 0.05) { g = G.back(g); continue; }
      const c = G.caller(g);
      if (c) g = G.pick(g, any(G.targets(g, c)));
      g = g.phase === "deal" ? G.passOn(g) : g.phase === "dawn" ? G.startDay(g, 0) : g.phase === "day" ? G.startVote(g, 0) : g.phase === "vote" ? (G.voterOf(g) !== null ? G.castVote(g, any(G.voteTargets(g))) : rng() < 0.3 ? G.declareTie(g, rng) : G.pointAt(g, any(G.voteTargets(g))))
        : g.phase === "tied" ? G.setTied(g, G.alive(g).slice(0, 2 + Math.floor(rng() * 2)), rng) : g.phase === "count" ? G.closeCount(g, rng)
        : g.phase === "exec" ? G.confirmExec(g) : g.phase === "handover" ? G.startNight(g) : G.nextStep(g);
    }
    assert.deepEqual(G.parseGame(JSON.stringify(g)), g);
    wins[g.winner!]++;
  }
  assert.ok(wins.village > 200 && wins.wolf > 200 && wins.fox > 20, JSON.stringify(wins));
});
test("壊れた保存は捨てる", () => {
  const g = night(execute(dealt(table(NINE)), 8), { wolf: 6, seer: 0, knight: 7 });
  assert.deepEqual(G.parseGame(JSON.stringify(g)), g);
  const bad: unknown[] = [null, 1, {}, [], { ...g, v: 2 }, { ...g, players: g.players.slice(0, 3) }, { ...g, turn: 99 }, { ...g, step: 99 }, { ...g, phase: "x" }, { ...g, picks: null }, { ...g, votes: [1] }, { ...g, voter: 40 }, { ...g, runoff: [1] }, { ...g, tie: "x" }, { ...g, phase: "count" }, { ...g, rules: { ...g.rules, tie: "x" } }, { ...g, white: 77 }, { ...g, phase: "end" }, { ...g, phase: "night", gm: null }, { ...g, history: [{ kind: "night" }] }, { ...g, history: [] }, { ...g, rules: { ...g.rules, minutes: 9999 } }, { ...g, timer: null }];
  for (const b of bad) assert.equal(G.parseGame(JSON.stringify(b)), null, JSON.stringify(b)?.slice(0, 60));
  assert.equal(G.parseGame("{こわれ"), null); assert.equal(G.parseGame(null), null);
});

test("名前に敬称が入っていれば重ねない", () => {
  for (const n of ["けんたさん", "ゆいちゃん", "そらくん", "田中先生"]) assert.equal(G.honor(n), "", n);
  for (const n of ["たなか", "9番", "さとみ"]) assert.equal(G.honor(n), "さん", n);
});
