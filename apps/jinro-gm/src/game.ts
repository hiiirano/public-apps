// 人狼の進行とルール（画面に触らない純関数だけ）。状態は JSON でそのまま保存できる。

export type Role = "villager" | "wolf" | "seer" | "medium" | "knight" | "madman" | "mason" | "fox";
export type Special = Exclude<Role, "villager">;
export type Counts = Record<Special, number>;
export type Team = "village" | "wolf" | "fox";

export interface Rules {
  /** 役職の呼び方。一般（村人・騎士・共有者）か、市民・狩人・双子か */
  naming: "classic" | "citizen";
  /** 初日の占い。なし／人狼でない人を1人おしえる */
  firstSeer: "none" | "white";
  /** 同じ人を2晩つづけて守れるか */
  guardRepeat: boolean;
  /** 投票。いっせいに指をさす／1人ずつ、だれに入れるかを選ぶ */
  vote: "point" | "each";
  /** 同数のとき。決選投票（それでも同数なら処刑なし）／処刑なし／くじ */
  tie: "runoff" | "none" | "lot";
  /** 議論の時間（分） */
  minutes: number;
}

export interface Player {
  name: string;
  role: Role;
  alive: boolean;
}

export interface NightLog {
  kind: "night";
  day: number;
  attack: number | null;
  guard: number | null;
  seer: { target: number; wolf: boolean } | null;
  victims: number[];
  cursed: number | null;
}
export interface DayLog {
  kind: "day";
  day: number;
  executed: number | null;
  /** 1人ずつ投票したときの、だれがだれに入れたか */
  votes: (number | null)[] | null;
  tie: "none" | "lot" | null;
}
export type Log = NightLog | DayLog;

/** 夜にGMが指さしを受けて入れる役職 */
export type Caller = "wolf" | "seer" | "knight";
export type Called = Caller | "medium";
export type Step = "sleep" | Called | "seerResult" | `${Called}Close` | "check";
export type Phase = "deal" | "dawn" | "day" | "vote" | "tied" | "count" | "exec" | "handover" | "night" | "end";

export interface Game {
  v: 3;
  players: Player[];
  rules: Rules;
  counts: Counts;
  phase: Phase;
  day: number;
  /** 役職を配るとき、スマホを回す順番の何人目か */
  turn: number;
  /** GM。最初に処刑された人がなる */
  gm: number | null;
  /** 夜の何番目の場面か（nightSteps の番号） */
  step: number;
  picks: Record<Caller, number | null>;
  /** 初日に占い師へ教える「人狼でない人」 */
  white: number | null;
  timer: { left: number; endAt: number | null };
  /** 1人ずつ投票するとき、残っている人の何人目か */
  voter: number;
  votes: (number | null)[];
  /** 決選投票の候補。最初の投票なら null */
  runoff: number[] | null;
  /** 同数のまま決めたとき、処刑なしにしたか、くじにしたか */
  tie: "none" | "lot" | null;
  exec: number | null;
  history: Log[];
  winner: Team | null;
}

export type Rng = () => number;

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 16;
export const SPECIALS: Special[] = ["wolf", "seer", "medium", "knight", "madman", "mason", "fox"];
export const LIMITS: Record<Special, number[]> = {
  wolf: [1, 2, 3, 4],
  seer: [0, 1],
  medium: [0, 1],
  knight: [0, 1],
  madman: [0, 1, 2],
  mason: [0, 2, 3],
  fox: [0, 1],
};
export const MINUTES = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15];
export const DEFAULT_RULES: Rules = { naming: "classic", firstSeer: "white", guardRepeat: false, vote: "point", tie: "runoff", minutes: 5 };

const LABEL: Record<Rules["naming"], Record<Role, string>> = {
  classic: { villager: "村人", wolf: "人狼", seer: "占い師", medium: "霊媒師", knight: "騎士", madman: "狂人", mason: "共有者", fox: "妖狐" },
  citizen: { villager: "市民", wolf: "人狼", seer: "占い師", medium: "霊媒師", knight: "狩人", madman: "狂人", mason: "双子", fox: "妖狐" },
};
export const roleName = (r: Role, naming: Rules["naming"]): string => LABEL[naming][r];
export const teamOf = (r: Role): Team => (r === "wolf" || r === "madman" ? "wolf" : r === "fox" ? "fox" : "village");

// ---------- 配役 ----------

/** 人数ごとのおすすめ。[人狼, 占い, 霊媒, 騎士, 狂人, 共有, 妖狐] */
const PRESET: Record<number, number[]> = {
  4: [1, 1, 0, 0, 0, 0, 0],
  5: [1, 1, 0, 0, 0, 0, 0],
  6: [1, 1, 0, 1, 1, 0, 0],
  7: [2, 1, 0, 1, 0, 0, 0],
  8: [2, 1, 1, 1, 0, 0, 0],
  9: [2, 1, 1, 1, 1, 0, 0],
  10: [2, 1, 1, 1, 1, 0, 0],
  11: [2, 1, 1, 1, 1, 2, 0],
  12: [3, 1, 1, 1, 1, 2, 0],
  13: [3, 1, 1, 1, 1, 2, 0],
  14: [3, 1, 1, 1, 1, 2, 1],
  15: [3, 1, 1, 1, 1, 2, 1],
  16: [3, 1, 1, 1, 1, 2, 1],
};
export function presetFor(n: number): Counts {
  const row = PRESET[Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, n))];
  return Object.fromEntries(SPECIALS.map((r, i) => [r, row[i]])) as Counts;
}
export const villagersIn = (n: number, c: Counts): number => n - SPECIALS.reduce((s, r) => s + c[r], 0);

/** 始められない配役なら理由を返す */
export function countsProblem(n: number, c: Counts): string | null {
  if (villagersIn(n, c) < 0) return "役職の数が参加者より多くなっています";
  if (c.wolf < 1) return "人狼が1人以上いります";
  if (c.wolf >= n - c.wolf - c.fox) return "人狼が多すぎて、始めた時点で勝負がついてしまいます";
  return null;
}

/** 空欄は「1番」、同じ名前には番号をつける */
export function displayNames(raw: string[]): string[] {
  const base = raw.map((s, i) => s.trim() || `${i + 1}番`);
  const used = new Set<string>();
  return base.map((name) => {
    let out = name;
    for (let k = 2; used.has(out); k++) out = `${name}(${k})`;
    used.add(out);
    return out;
  });
}

function shuffle<T>(list: T[], rng: Rng): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const pickOne = <T>(list: T[], rng: Rng): T | null => (list.length ? list[Math.floor(rng() * list.length)] : null);

export function newGame(names: string[], counts: Counts, rules: Rules, rng: Rng): Game {
  const n = names.length;
  const problem = countsProblem(n, counts);
  if (n < MIN_PLAYERS || n > MAX_PLAYERS || problem) throw new Error(problem ?? "人数が範囲の外です");
  const deck: Role[] = SPECIALS.flatMap((r) => new Array<Role>(counts[r]).fill(r));
  while (deck.length < n) deck.push("villager");
  const roles = shuffle(deck, rng);
  const players = displayNames(names).map((name, i) => ({ name, role: roles[i], alive: true }));
  const hasSeer = roles.includes("seer");
  const white =
    rules.firstSeer === "white" && hasSeer
      ? pickOne(players.flatMap((p, i) => (["seer", "wolf", "fox"].includes(p.role) ? [] : [i])), rng)
      : null;
  return {
    v: 3, players, rules: { ...rules }, counts: { ...counts }, phase: "deal", day: 1, turn: 0,
    gm: null, step: 0, picks: { ...NO_PICKS }, white, timer: { left: rules.minutes * 60000, endAt: null }, voter: 0, votes: new Array(n).fill(null), runoff: null, tie: null, exec: null, history: [], winner: null,
  };
}

// ---------- 見る ----------

const NO_PICKS: Record<Caller, number | null> = { wolf: null, seer: null, knight: null };
export const alive = (g: Game): number[] => g.players.flatMap((p, i) => (p.alive ? [i] : []));
/** 敬称をつける。「けんたさん」「ゆいちゃん」のように名前に入っていれば、重ねない */
export const honor = (name: string): string => (/(さん|くん|ちゃん|さま|君|様|先生|せんせい)$/.test(name) ? "" : "さん");
export const nameOf = (g: Game, i: number): string => g.players[i].name;
export const callOf = (g: Game, i: number): string => nameOf(g, i) + honor(nameOf(g, i));
export const having = (g: Game, r: Role): number[] => alive(g).filter((i) => g.players[i].role === r);
const nightLogs = (g: Game): NightLog[] => g.history.filter((h): h is NightLog => h.kind === "night");
export const lastGuard = (g: Game): number | null => nightLogs(g).at(-1)?.guard ?? null;
export const executedToday = (g: Game): number | null => g.history.find((h): h is DayLog => h.kind === "day" && h.day === g.day)?.executed ?? null;

/** 夜の場面の並び。目を閉じる場面と、目を開けて動く場面を分ける（前の役職と目が合わないように）。
 *  退場した役職も必ず呼ぶ（呼ばないと、だれが退場したか分かってしまう） */
export function nightSteps(g: Game): Step[] {
  const c = g.counts;
  return ["sleep", "wolf", "wolfClose", ...(c.seer ? (["seer", "seerResult", "seerClose"] as Step[]) : []), ...(c.medium ? (["medium", "mediumClose"] as Step[]) : []), ...(c.knight ? (["knight", "knightClose"] as Step[]) : []), "check"];
}
export const stepOf = (g: Game): Step => nightSteps(g)[g.step];
/** いまの場面で相手を入れてもらう役職。いなければ null */
export function caller(g: Game): Caller | null {
  if (g.phase !== "night") return null;
  const s = stepOf(g);
  return (s === "wolf" || s === "seer" || s === "knight") && having(g, s).length ? s : null;
}
/** 選べる相手だけを返す */
export function targets(g: Game, c: Caller): number[] {
  return alive(g).filter((i) => {
    const role = g.players[i].role;
    if (role === c) return false;
    return !(c === "knight" && !g.rules.guardRepeat && lastGuard(g) === i);
  });
}
export interface NightResult { attack: number | null; guard: number | null; seer: NightLog["seer"]; cursed: number | null; victims: number[] }
export function nightResult(g: Game): NightResult {
  const { wolf: attack, seer: seen, knight: guard } = g.picks;
  const seer = seen === null ? null : { target: seen, wolf: g.players[seen].role === "wolf" };
  const cursed = seen !== null && g.players[seen].role === "fox" ? seen : null;
  const dead = new Set<number>();
  if (attack !== null && attack !== guard && g.players[attack].role !== "fox") dead.add(attack);
  if (cursed !== null) dead.add(cursed);
  return { attack, guard, seer, cursed, victims: [...dead].sort((a, b) => a - b) }; // 席の順。死因が分からないようにする
}

/** 役職を配るとき、その人だけに見せる2行 */
export function secretLines(g: Game, who: number): [string, string] {
  const me = g.players[who];
  const same = g.players.flatMap((p, i) => (p.role === me.role && i !== who ? [p.name] : [])).join("・");
  switch (me.role) {
    case "wolf":
      return [same ? `仲間は ${same}` : "仲間はいません。1人で戦います", "夜に呼ばれたら目を開け、襲う相手を指さします"];
    case "seer":
      return ["夜に呼ばれたら目を開け、占う相手を指さします", g.white !== null ? `お告げ：${callOf(g, g.white)}は人狼ではありません` : "人狼かどうかを、GMが教えます"];
    case "medium":
      return ["夜に呼ばれたら目を開けます", "その日に処刑された人が人狼だったかを、GMが教えます"];
    case "knight":
      return ["夜に呼ばれたら目を開け、守る相手を指さします", g.rules.guardRepeat ? "自分は守れません" : "自分と、前の晩に守った人は守れません"];
    case "madman":
      return ["人狼が勝てば、あなたの勝ちです", "だれが人狼かは分かりません。夜は目を閉じたままです"];
    case "mason":
      return [`相方は ${same}`, "相方が人狼でないことは確かです。夜は目を閉じたままです"];
    case "fox":
      return ["最後まで生き残れば、あなたの一人勝ちです", "襲われても死にませんが、占われると死にます"];
    default:
      return ["特別な力はありません", "話し合いと投票で人狼を見つけます。夜は目を閉じたままです"];
  }
}

const sans = (g: Game, ids: number[]): string => ids.map((i) => `${callOf(g, i)}`).join("と、");

/** 読み上げる文。1つずつ間をあけて読む。夜は、退場した役職がいても文が変わらないようにする */
export function speech(g: Game): string[] {
  const r = (x: Role) => roleName(x, g.rules.naming);
  switch (g.phase) {
    case "deal": return g.turn === 0 ? ["これから、役職を配ります。", "スマホを順番に回して、自分の名前が出たときだけ、長押ししてください。", `はじめは、${sans(g, [0])}です。`] : [`次は、${sans(g, [g.turn])}です。`];
    case "dawn": {
      if (g.day === 1) return ["朝になりました。", `この村には、人狼が${g.counts.wolf}人、まぎれています。`];
      const v = nightLogs(g).at(-1)!.victims;
      return ["朝になりました。全員、目を開けてください。", v.length ? `昨夜の犠牲者は、${sans(g, v)}です。` : "昨夜の犠牲者は、いませんでした。"];
    }
    case "day": return [`${g.day}日目の昼です。`, "話し合いを始めてください。"];
    case "vote": {
      const again = g.runoff ? ["投票が、同数になりました。", `${sans(g, g.runoff)}の、決選投票です。`] : ["投票の時間です。"];
      if (g.rules.vote === "point") return [...again, g.runoff ? "合図で、もう一度、指をさしてください。" : "処刑したい人を決めて、合図で指をさしてください。", "せーの！"];
      const now = sans(g, [voterOf(g)!]);
      return g.voter === 0 ? [...again, "1人ずつ、処刑したい人を選んでください。", `はじめは、${now}です。`] : [`次は、${now}です。`];
    }
    case "tied": return ["同数の人を、確かめます。"];
    case "count": return ["開票します。", ...tallyOf(g.votes).map((t) => `${sans(g, [t.target])}、${t.voters.length}票。`)];
    case "exec": {
      if (g.exec === null) return ["投票が、同数になりました。", "今日の犠牲者は、いません。"];
      return g.tie === "lot" ? ["投票が、同数になりました。", "くじで決めます。", `${sans(g, [g.exec])}が、処刑されました。`] : [`${sans(g, [g.exec])}が、処刑されました。`];
    }
    case "handover": return [`ここからは、${callOf(g, g.gm!)}がゲームマスターです。`, "スマホを受け取ってください。"];
    case "night": {
      const s = stepOf(g);
      if (s.endsWith("Close")) return [`${r(s.slice(0, -5) as Role)}は、目を閉じてください。`];
      switch (s) {
        case "sleep": return ["夜になりました。", "全員、目を閉じて、顔をふせてください。"];
        case "wolf": return ["人狼は、目を開けてください。", "襲う相手を、指さしてください。"];
        case "seer": return [`${r("seer")}は、目を開けてください。`, "占う相手を、指さしてください。"];
        case "seerResult": return ["占いの結果は、こちらです。"];
        case "medium": return [`${r("medium")}は、目を開けてください。`, "今日処刑された人の結果は、こちらです。"];
        case "knight": return [`${r("knight")}は、目を開けてください。`, "守る相手を、指さしてください。"];
        default: return []; // 最後の確認はGMだけが見る。読み上げない
      }
    }
    case "end":
      return { village: ["人狼は、すべていなくなりました。", `${r("villager")}たちの勝ちです。`], wolf: ["人狼が、村を乗っ取りました。", "人狼たちの勝ちです。"], fox: ["生き残っていたのは、妖狐でした。", "妖狐の勝ちです。"] }[g.winner!];
    default: return [];
  }
}

// ---------- 進める ----------

/** 役職を見た。次の人へ。全員おわったら1日目の朝 */
export function passOn(g: Game): Game {
  if (g.phase !== "deal") return g;
  return g.turn + 1 < g.players.length ? { ...g, turn: g.turn + 1 } : { ...g, phase: "dawn", turn: 0 };
}

export function judge(g: Game): Team | null {
  const live = g.players.filter((p) => p.alive);
  const wolves = live.filter((p) => p.role === "wolf").length;
  const foxes = live.filter((p) => p.role === "fox").length;
  const humans = live.length - wolves - foxes;
  if (wolves > 0 && wolves < humans) return null;
  if (foxes > 0) return "fox";
  return wolves === 0 ? "village" : "wolf";
}

/** 朝の発表のあと。勝負がついていれば結果へ、でなければ議論へ */
export function startDay(g: Game, now: number): Game {
  if (g.phase !== "dawn") return g;
  const winner = judge(g);
  if (winner) return { ...g, phase: "end", winner };
  const left = g.rules.minutes * 60000;
  return { ...g, phase: "day", timer: { left, endAt: now + left } };
}

export const timeLeft = (g: Game, now: number): number => Math.max(0, g.timer.endAt === null ? g.timer.left : g.timer.endAt - now);
export function toggleTimer(g: Game, now: number): Game {
  const left = timeLeft(g, now);
  return { ...g, timer: { left, endAt: g.timer.endAt === null && left > 0 ? now + left : null } };
}
export function addMinute(g: Game, now: number): Game {
  const left = Math.min(60 * 60000, timeLeft(g, now) + 60000);
  return { ...g, timer: { left, endAt: g.timer.endAt === null && timeLeft(g, now) > 0 ? null : now + left } };
}

const newVote = (g: Game, runoff: number[] | null): Game => ({ ...g, phase: "vote", voter: 0, votes: g.players.map(() => null), runoff, tie: null, exec: null });
export function startVote(g: Game, now: number): Game {
  return g.phase === "day" ? newVote({ ...g, timer: { left: timeLeft(g, now), endAt: null } }, null) : g;
}
/** 1人ずつ投票するとき、いま選ぶ人 */
export const voterOf = (g: Game): number | null => (g.phase === "vote" && g.rules.vote === "each" ? (alive(g)[g.voter] ?? null) : null);
/** 投票で選べる相手。決選投票では候補だけ */
export const voteTargets = (g: Game): number[] => { const me = voterOf(g); return (g.runoff ?? alive(g)).filter((i) => i !== me); };
export function tallyOf(votes: (number | null)[]): { target: number; voters: number[] }[] {
  const map = new Map<number, number[]>();
  votes.forEach((t, i) => { if (t !== null) map.set(t, [...(map.get(t) ?? []), i]); });
  return [...map].map(([target, voters]) => ({ target, voters })).sort((a, b) => b.voters.length - a.voters.length || a.target - b.target);
}

/** 指さし投票で、いちばん多かった人を入れる */
export function pointAt(g: Game, target: number): Game {
  return g.phase === "vote" && g.rules.vote === "point" && voteTargets(g).includes(target) ? { ...g, phase: "exec", exec: target } : g;
}
/** 指さし投票が同数だった。だれが同数かを知る必要があれば選んでもらい、なければそのまま決める */
export function declareTie(g: Game, rng: Rng): Game {
  if (g.phase !== "vote" || g.rules.vote !== "point") return g;
  if (g.runoff) return settleTie(g, g.runoff, rng);
  return g.rules.tie === "none" && g.gm !== null ? settleTie(g, [], rng) : { ...g, phase: "tied" };
}
export function setTied(g: Game, ids: number[], rng: Rng): Game {
  const list = alive(g).filter((i) => ids.includes(i));
  return g.phase === "tied" && list.length >= 2 ? settleTie(g, list, rng) : g;
}
/** 1人ずつの投票。選ぶと次の人へ、全員おわったら開票へ */
export function castVote(g: Game, target: number): Game {
  const me = voterOf(g);
  if (me === null || !voteTargets(g).includes(target)) return g;
  const votes = g.votes.map((v, i) => (i === me ? target : v));
  return g.voter + 1 < alive(g).length ? { ...g, votes, voter: g.voter + 1 } : { ...g, votes, phase: "count" };
}
export function closeCount(g: Game, rng: Rng): Game {
  if (g.phase !== "count") return g;
  const tally = tallyOf(g.votes);
  const top = tally.filter((t) => t.voters.length === tally[0].voters.length).map((t) => t.target);
  return top.length === 1 ? { ...g, phase: "exec", exec: top[0] } : settleTie(g, top, rng);
}
/** 同数の決め方。GMが決まっていない初日だけは、処刑なしにせず、くじで1人に決める */
function settleTie(g: Game, ids: number[], rng: Rng): Game {
  if (g.rules.tie === "runoff" && !g.runoff) return newVote(g, ids);
  if (g.rules.tie === "lot" || g.gm === null) return { ...g, phase: "exec", exec: pickOne(ids, rng), tie: "lot" };
  return { ...g, phase: "exec", exec: null, tie: "none" };
}
/** 処刑を確定する。最初に処刑された人がGMになる */
export function confirmExec(g: Game): Game {
  if (g.phase !== "exec") return g;
  const players = g.players.map((p, i) => (i === g.exec ? { ...p, alive: false } : p));
  const log: DayLog = { kind: "day", day: g.day, executed: g.exec, votes: g.rules.vote === "each" ? g.votes : null, tie: g.tie };
  const next: Game = { ...g, players, history: [...g.history, log], exec: null, voter: 0, votes: g.players.map(() => null), runoff: null, tie: null, step: 0, picks: { ...NO_PICKS } };
  const winner = judge(next);
  if (winner) return { ...next, phase: "end", winner };
  return g.gm === null ? { ...next, phase: "handover", gm: g.exec } : { ...next, phase: "night" };
}
export const startNight = (g: Game): Game => (g.phase === "handover" ? { ...g, phase: "night" } : g);

/** 指さされた相手を入れる。「次へ」を押すまでも、戻ってからも入れ直せる */
export function pick(g: Game, target: number): Game {
  const c = caller(g);
  return c && targets(g, c).includes(target) ? { ...g, picks: { ...g.picks, [c]: target } } : g;
}
export const canNext = (g: Game): boolean => { const c = caller(g); return g.phase === "night" && (c === null || g.picks[c] !== null); };
/** 夜の次の場面へ。最後の確認を終えたら朝になる */
export function nextStep(g: Game): Game {
  if (!canNext(g)) return g;
  if (g.step + 1 < nightSteps(g).length) return { ...g, step: g.step + 1 };
  const res = nightResult(g);
  const players = g.players.map((p, i) => (res.victims.includes(i) ? { ...p, alive: false } : p));
  return { ...g, players, history: [...g.history, { kind: "night", day: g.day, ...res }], day: g.day + 1, phase: "dawn", step: 0, picks: { ...NO_PICKS } };
}

// ---------- 戻す ----------

/** 「ひとつ前に戻す」で何が起きるか。戻せないときは null */
export function backLabel(g: Game): string | null {
  if (g.phase === "deal" && g.turn > 0) return `${callOf(g, g.turn - 1)}の番に戻す`;
  if (g.phase === "vote") return g.voter > 0 ? `${callOf(g, alive(g)[g.voter - 1])}の投票に戻す` : g.runoff ? "最初の投票からやり直す" : "話し合いに戻す";
  if (g.phase === "count") return `${callOf(g, alive(g).at(-1)!)}の投票に戻す`;
  if (g.phase === "tied") return "投票に戻す";
  if (g.phase === "exec") return g.rules.vote === "each" ? "開票に戻す" : "処刑する人を選び直す";
  if (g.phase === "night" && g.step > 0) return "夜のひとつ前の場面に戻す";
  return null;
}
export function back(g: Game): Game {
  if (backLabel(g) === null) return g;
  if (g.phase === "deal") return { ...g, turn: g.turn - 1 };
  const revote = (voter: number): Game => { const me = alive(g)[voter]; return { ...g, phase: "vote", voter, votes: g.votes.map((v, i) => (i === me ? null : v)) }; };
  if (g.phase === "vote") return g.voter > 0 ? revote(g.voter - 1) : g.runoff ? newVote(g, null) : { ...g, phase: "day" };
  if (g.phase === "count") return revote(alive(g).length - 1);
  if (g.phase === "tied") return { ...g, phase: "vote" };
  if (g.phase === "exec") return { ...g, phase: g.rules.vote === "each" ? "count" : "vote", exec: null, tie: null };
  return { ...g, step: g.step - 1 };
}

// ---------- 保存 ----------

const isInt = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const PHASES: Phase[] = ["deal", "dawn", "day", "vote", "tied", "count", "exec", "handover", "night", "end"];

export function validRules(r: any): r is Rules {
  return !!r && ["classic", "citizen"].includes(r.naming) && ["none", "white"].includes(r.firstSeer) &&
    typeof r.guardRepeat === "boolean" && ["point", "each"].includes(r.vote) && ["runoff", "none", "lot"].includes(r.tie) && MINUTES.includes(r.minutes);
}
export const validCounts = (c: any): c is Counts => !!c && SPECIALS.every((r) => LIMITS[r].includes(c[r]));

/** 保存した内容を調べて読む。少しでもおかしければ null（最初から） */
export function parseGame(raw: string | null): Game | null {
  try {
    const g = JSON.parse(raw ?? "null");
    if (!g || g.v !== 3 || !Array.isArray(g.players) || !isInt(g.players.length, MIN_PLAYERS, MAX_PLAYERS)) return null;
    const n = g.players.length;
    const id = (v: unknown) => v === null || isInt(v, 0, n - 1);
    const ids = (a: unknown): boolean => Array.isArray(a) && a.every((v) => isInt(v, 0, n - 1));
    const roles = [...SPECIALS, "villager"];
    if (!g.players.every((p: any) => p && typeof p.name === "string" && p.name.length <= 40 && roles.includes(p.role) && typeof p.alive === "boolean")) return null;
    if (!validRules(g.rules) || !validCounts(g.counts) || !PHASES.includes(g.phase) || !isInt(g.day, 1, 40)) return null;
    if (!isInt(g.turn, 0, n - 1) || !isInt(g.step, 0, nightSteps(g).length - 1) || !id(g.gm) || !id(g.white) || !id(g.exec)) return null;
    if (!g.picks || !id(g.picks.wolf) || !id(g.picks.seer) || !id(g.picks.knight) || ((g.phase === "night" || g.phase === "handover") && g.gm === null)) return null;
    const votes = (a: unknown): boolean => Array.isArray(a) && a.length === n && a.every(id);
    const tie = (t: unknown): boolean => t === null || t === "none" || t === "lot";
    if (!votes(g.votes) || !isInt(g.voter, 0, Math.max(0, alive(g).length - 1)) || !(g.runoff === null || (ids(g.runoff) && g.runoff.length >= 2)) || !tie(g.tie)) return null;
    if (g.phase === "count" && !g.votes.some((v: unknown) => v !== null)) return null;
    if (!g.timer || !isInt(Math.round(g.timer.left), 0, 3600000) || !(g.timer.endAt === null || Number.isFinite(g.timer.endAt))) return null;
    if (!(g.winner === null || ["village", "wolf", "fox"].includes(g.winner)) || (g.phase === "end") !== (g.winner !== null)) return null;
    const okLog = (h: any): boolean =>
      !!h && isInt(h.day, 1, 40) &&
      (h.kind === "day"
        ? id(h.executed) && (h.votes === null || votes(h.votes)) && tie(h.tie)
        : h.kind === "night" && id(h.attack) && id(h.guard) && id(h.cursed) && ids(h.victims) &&
          (h.seer === null || (isInt(h.seer?.target, 0, n - 1) && typeof h.seer.wolf === "boolean")));
    if (g.phase === "dawn" && g.day > 1 && g.history.at?.(-1)?.kind !== "night") return null;
    return Array.isArray(g.history) && g.history.every(okLog) ? g : null;
  } catch {
    return null;
  }
}
