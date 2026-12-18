"""卓の進行（GMの機械的な部分）。

プレイヤーごとに別々の会話を持ち、他人の HO・真相・未公開カードは構造的に渡らない。
卓に流すのは「各プレイヤーが書いた【発言】」と「本人が公開を選んだ手持ちカードの本文」だけ。
"""

from __future__ import annotations

import json
import random
import re
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any, Callable

from . import prompts
from .scenario import PC, Card, Scenario, normalize_card_id

CARD_TOKEN = re.compile(r"[A-Za-zＡ-Ｚａ-ｚ]{1,4}[-－‐]?[0-9０-９]{1,3}")
SECTION = re.compile(r"【([^】\n]{1,16})】")


def sections(text: str) -> dict[str, str]:
    """【見出し】ごとに本文を切り出す。同じ見出しが2回あれば最初を使う。"""
    out: dict[str, str] = {}
    marks = list(SECTION.finditer(text))
    for i, m in enumerate(marks):
        key = m.group(1).strip()
        end = marks[i + 1].start() if i + 1 < len(marks) else len(text)
        if key not in out:
            out[key] = text[m.end():end].strip()
    return out


@dataclass
class Player:
    pc: PC
    personality: str
    system: str
    history: list[dict] = field(default_factory=list)
    held: list[str] = field(default_factory=list)  # 取得済みカードID（取得順）
    memos: list[tuple[str, str]] = field(default_factory=list)  # (フェーズ, 内心)
    vote: str | None = None
    final_report: str = ""


class Table:
    def __init__(
        self,
        scenario: Scenario,
        provider: Any,
        out_dir: Path,
        personalities: list[str] | None = None,
        seed: int | None = None,
        log: Callable[[str], None] = print,
    ):
        self.s = scenario
        self.provider = provider
        self.out_dir = out_dir
        self.log = log
        self.run_id = out_dir.name
        self.rng = random.Random(seed)
        self.events: list[str] = []  # transcript（GM視点・全情報）
        self.board_rounds: list[str] = []  # 卓に出た内容（巡ごと）
        self.revealed: dict[str, str] = {}  # 公開済みカードID → 最初に公開したPC
        self.records: list[dict] = []  # run.json に書く構造化ログ（ビューア用）
        self.seq = 0  # フェーズの通し番号（並列で書いた記録を並べ直すのに使う）
        self.report_text = ""

        names = [p.name for p in scenario.pcs]
        assigned = self._assign_personalities(personalities)
        self.players: list[Player] = []
        for pc, pers in zip(scenario.pcs, assigned):
            label, body = prompts.PERSONALITIES[pers]
            system = prompts.PLAYER_SYSTEM.format(
                pc_name=pc.name,
                rules=scenario.player_rules_text() or "- （シナリオ側の指定なし）",
                all_pcs="、".join(names),
                limit=scenario.speech_limit,
                personality_label=label,
                personality=body,
                ho=pc.ho.strip(),
                public=scenario.public.strip(),
                card_list="\n".join(f"- {c.id} {c.name}（取得条件: {c.condition or 'なし'}）" for c in scenario.cards),
            )
            self.players.append(Player(pc=pc, personality=pers, system=system))

    # ---- 準備 ----

    def _assign_personalities(self, requested: list[str] | None) -> list[str]:
        n = len(self.s.pcs)
        keys = list(prompts.PERSONALITIES)
        if requested:
            bad = [p for p in requested if p not in prompts.PERSONALITIES]
            if bad:
                raise ValueError(f"知らない性格モジュール: {bad}（使えるのは {keys}）")
            if len(requested) < n:
                raise ValueError(f"性格モジュールが {len(requested)} 個しかありません（PCは {n} 人）")
            return requested[:n]
        pool = keys[:]
        self.rng.shuffle(pool)
        return [pool[i % len(pool)] for i in range(n)]

    # ---- 呼び出し ----

    def _ask(self, p: Player, user_text: str, meta: dict) -> str:
        p.history.append({"role": "user", "content": user_text})
        reply = self.provider.complete(p.system, p.history, max_tokens=16000, meta={"pc": p.pc.name, **meta})
        p.history.append({"role": "assistant", "content": reply.history_content})
        note = "（拒否のため別モデルで回答）" if reply.fallback_used else ""
        self._event(f"#### → {p.pc.name}（{meta.get('phase')}）\n\n{_quote(user_text)}\n\n#### ← {p.pc.name}{note}\n\n{_quote(reply.text)}")
        return reply.text

    def _parallel(self, fn: Callable[[Player], None]) -> None:
        with ThreadPoolExecutor(max_workers=len(self.players)) as ex:
            list(ex.map(fn, self.players))

    def _event(self, text: str) -> None:
        self.events.append(text)

    def _rec(self, kind: str, p: Player | None = None, **data: Any) -> None:
        """構造化ログに1件足す。並列で呼ばれても最後に (seq, PC順) で並べ直す。"""
        pi = self.players.index(p) if p is not None else -1
        self.records.append({"seq": self.seq, "pi": pi, "n": len(self.records), "kind": kind,
                             **({"pc": p.pc.name} if p is not None else {}), **data})

    def _card_dict(self, cid: str) -> dict:
        c = self.s.card(cid)
        return {"id": c.id, "name": c.name, "body": c.body}

    # ---- カード ----

    def _available(self, p: Player, inv: int) -> list[Card]:
        return [c for c in self.s.cards if c.available_in(inv) and normalize_card_id(c.id) not in p.held]

    def _available_text(self, p: Player, inv: int) -> str:
        return "取得できるカード: " + "、".join(f"{c.id}" for c in self._available(p, inv))

    def _parse_cards(self, text: str) -> list[str]:
        ids: list[str] = []
        for tok in CARD_TOKEN.findall(text):
            c = self.s.card(tok)
            if c and normalize_card_id(c.id) not in ids:
                ids.append(normalize_card_id(c.id))
        return ids

    def _declare(self, p: Player, inv: int, first_text: str) -> list[str]:
        """【調査宣言】を読んで、取得条件を満たすカードを n 枚決める。"""
        n = self.s.cards_per_investigation
        text = first_text
        for attempt in range(2):
            sec = sections(text)
            memo = sec.get("内心")
            if memo and attempt == 0:
                label = "初回（議論前）" if inv == 1 else f"調査{inv}の宣言時"
                p.memos.append((label, memo))
                self._rec("memo", p, phase=label, round=inv, text=memo)
            wanted = self._parse_cards(sec.get("調査宣言", text))
            ok, problems = [], []
            for cid in wanted:
                card = self.s.card(cid)
                if cid in p.held:
                    problems.append(f"{cid} はすでに持っています")
                elif not card.available_in(inv):
                    problems.append(f"{cid} は調査{inv}ではまだ調べられません（取得条件: {card.condition}）")
                elif len(ok) < n:
                    ok.append(cid)
            if len(ok) == n:
                return ok
            if attempt == 0:
                problem = "；".join(problems) or f"カードIDを{n}枚読み取れませんでした"
                avail = "、".join(c.id for c in self._available(p, inv))
                text = self._ask(
                    p,
                    prompts.RETRY_DECLARE.format(problem=problem, available=avail, n=n),
                    {"phase": "retry_declare", "available": [c.id for c in self._available(p, inv)], "n": n},
                )
        # 2回目でも足りなければ、残りを取得できるカードから順に割り当てる（transcript に記録）
        remaining = [normalize_card_id(c.id) for c in self._available(p, inv) if normalize_card_id(c.id) not in ok]
        filled = remaining[: n - len(ok)]
        if filled:
            msg = f"{p.pc.name} の調査{inv}の宣言が読み取れなかったため、{'、'.join(filled)} を割り当てた"
            self._event(f"> GM裁定: {msg}")
            self._rec("gm", p, round=inv, text=msg)
        return ok + filled

    def _card_text(self, cid: str) -> str:
        c = self.s.card(cid)
        return f"■ {c.id} {c.name}\n{c.body}"

    # ---- フェーズ ----

    def run(self) -> dict:
        s = self.s
        self._event(
            "## 卓の構成\n\n"
            + "\n".join(f"- {p.pc.name}（ho_{p.pc.key}.md）: {prompts.PERSONALITIES[p.personality][0]}（{p.personality}）" for p in self.players)
            + f"\n- 議論 {s.rounds} 巡・調査 {s.rounds} 回（1回 {s.cards_per_investigation} 枚）・発言 {s.speech_limit} 字以内"
            + f"\n- モデル: {self.provider.model}"
        )
        self.log(f"卓を開始します（{len(self.players)}人・議論{s.rounds}巡）")

        # 0. 内心メモ＋調査1宣言
        self._event("## 開始（内心メモ＋調査1の宣言）")
        decl: dict[str, list[str]] = {}

        def initial(p: Player) -> None:
            avail = self._available(p, 1)
            text = self._ask(
                p,
                prompts.INITIAL_REQUEST.format(inv=1, n=s.cards_per_investigation, available=self._available_text(p, 1)),
                {"phase": "initial", "available": [c.id for c in avail], "n": s.cards_per_investigation},
            )
            decl[p.pc.name] = self._declare(p, 1, text)

        self._parallel(initial)
        self.seq += 1
        self.save()

        for r in range(1, s.rounds + 1):
            final = r == s.rounds
            if r > 1:
                self.log(f"調査{r}の宣言")
                self._event(f"## 調査{r}の宣言")
                board_prev = self.board_rounds[-1]

                def declare(p: Player, r=r, board_prev=board_prev) -> None:
                    avail = self._available(p, r)
                    text = self._ask(
                        p,
                        prompts.DECLARE_REQUEST.format(
                            prev_round=r - 1, board=board_prev, inv=r, n=s.cards_per_investigation, available=self._available_text(p, r)
                        ),
                        {"phase": "declare", "available": [c.id for c in avail], "n": s.cards_per_investigation},
                    )
                    decl[p.pc.name] = self._declare(p, r, text)

                self._parallel(declare)
                self.seq += 1

            for p in self.players:
                p.held.extend(decl[p.pc.name])
                self._rec("investigate", p, round=r, cards=[self._card_dict(c) for c in decl[p.pc.name]])
            self.seq += 1
            self._event(f"## 調査{r}の結果\n\n" + "\n".join(f"- {p.pc.name}: {'、'.join(decl[p.pc.name])}" for p in self.players))

            self.log(f"議論R{r}{'（最終）' if final else ''}")
            self._event(f"## 議論R{r}{'（最終弁明）' if final else ''}")
            spoken: dict[str, tuple[str, list[str]]] = {}
            board_now = "（まだ発言はありません）" if r == 1 else "（前の巡までの発言は上のとおり）"

            def discuss(p: Player, r=r, final=final, board_now=board_now) -> None:
                cards = "\n\n".join(self._card_text(c) for c in decl[p.pc.name])
                text = self._ask(
                    p,
                    prompts.DISCUSS_REQUEST.format(
                        inv=r, cards=cards, board=board_now, round=r, limit=s.speech_limit, final_note=prompts.FINAL_NOTE if final else ""
                    ),
                    {"phase": "discuss", "held": list(p.held)},
                )
                sec = sections(text)
                if sec.get("内心"):
                    p.memos.append((f"議論R{r}", sec["内心"]))
                    self._rec("memo", p, phase=f"議論R{r}", round=r, text=sec["内心"])
                speech = sec.get("発言", "").strip() or "（発言なし）"
                if len(speech) > s.speech_limit:
                    speech = speech[: s.speech_limit] + "…（字数超過分は卓に出していません）"
                reveal = []
                for cid in self._parse_cards(sec.get("公開カード", "")):
                    if cid in p.held:
                        reveal.append(cid)
                    else:
                        msg = f"{p.pc.name} が持っていない {cid} を公開しようとしたため無視した"
                        self._event(f"> GM裁定: {msg}")
                        self._rec("gm", p, round=r, text=msg)
                spoken[p.pc.name] = (speech, reveal)

            self._parallel(discuss)
            self.seq += 1

            lines = [f"◆ 議論R{r}の発言"]
            for p in self.players:
                speech, reveal = spoken[p.pc.name]
                lines.append(f"\n【{p.pc.name}】{speech}")
                for cid in reveal:
                    self.revealed.setdefault(cid, p.pc.name)
                    lines.append(f"　（{p.pc.name} がカードを公開）\n{self._card_text(cid)}")
                self._rec("speech", p, round=r, final=final, text=speech, revealed=[self._card_dict(c) for c in reveal])
            self.seq += 1
            board = "\n".join(lines)
            self.board_rounds.append(board)
            self._event("### 卓に出た内容\n\n" + _quote(board))
            self.save()

        # 投票＋最終推理書（最終巡の発言を全員が読んでから）
        self.log("秘密投票")
        self._event("## 秘密投票＋最終推理書")
        names = [p.pc.name for p in self.players]

        def vote(p: Player) -> None:
            text = self._ask(
                p,
                prompts.VOTE_REQUEST.format(round=s.rounds, board=self.board_rounds[-1], candidates="、".join(names)),
                {"phase": "vote", "candidates": names},
            )
            target = _match_name(sections(text).get("投票先", ""), names)
            if target is None:
                text2 = self._ask(p, prompts.RETRY_VOTE.format(candidates="、".join(names)), {"phase": "retry_vote", "candidates": names})
                target = _match_name(sections(text2).get("投票先", text2), names)
            p.vote = target
            p.final_report = text

        self._parallel(vote)
        for p in self.players:
            sec = sections(p.final_report)
            self._rec("vote", p, target=p.vote,
                      final={k: sec[k] for k in ("死因の理解", "根拠チェーン", "勝利条件の自己評価", "確信度") if sec.get(k)})
        self.seq += 1

        tally = Counter(p.vote or "（無効票）" for p in self.players)
        top = max(tally.values())
        leaders = [k for k, v in tally.items() if v == top]
        tally_text = "\n".join(f"- {k}: {v}票" for k, v in tally.most_common()) + (
            f"\n- 最多票: {'、'.join(leaders)}" + ("（同数）" if len(leaders) > 1 else "")
        )
        self._event("## 開票\n\n" + "\n".join(f"- {p.pc.name} → {p.vote or '（無効票）'}" for p in self.players) + "\n\n" + tally_text)
        self.tally_text = tally_text
        self.save()
        return {"tally": dict(tally), "leaders": leaders}

    # ---- 出力 ----

    def table_text(self) -> str:
        return "\n".join(f"| {p.pc.name} | {p.personality} | {self.provider.model} |" for p in self.players)

    def transcript(self) -> str:
        head = f"# 卓ログ（GM視点・全情報） — {self.s.title} {self.run_id}\n\n生成: {datetime.now():%Y-%m-%d %H:%M}\n\n"
        memos = ["## 内心メモ一覧（非公開）"]
        for p in self.players:
            for phase, memo in p.memos:
                memos.append(f"### {p.pc.name} / {phase}\n\n{_quote(memo)}")
        return head + "\n\n".join(self.events + memos) + "\n"

    def save(self) -> None:
        self.out_dir.mkdir(parents=True, exist_ok=True)
        (self.out_dir / "transcript.md").write_text(self.transcript(), encoding="utf-8")

    def write_report(self, report_provider: Any) -> str:
        user = prompts.GM_REPORT_USER.format(
            title=self.s.title,
            run_id=self.run_id,
            scenario_md=self.s.scenario_md,
            truth=self.s.truth,
            matrix=self.s.matrix or "（なし）",
            paths=self.s.paths or "（なし）",
            table="| PC | 性格 | モデル |\n|---|---|---|\n" + self.table_text(),
            tally=getattr(self, "tally_text", "（未集計）"),
            transcript=self.transcript(),
        )
        reply = report_provider.complete(
            prompts.GM_REPORT_SYSTEM, [{"role": "user", "content": user}], max_tokens=32000, meta={"phase": "report"}
        )
        (self.out_dir / "report.md").write_text(reply.text + "\n", encoding="utf-8")
        self.report_text = reply.text
        return reply.text

    def write_meta(self, extra: dict) -> None:
        log = [{k: v for k, v in r.items() if k not in ("seq", "pi", "n")}
               for r in sorted(self.records, key=lambda r: (r["seq"], r["pi"], r["n"]))]
        data = {
            "format": "madamis-testplay-run/1",
            "run_id": self.run_id,
            "scenario": self.s.title,
            "rounds": self.s.rounds,
            "speech_limit": self.s.speech_limit,
            "players": [{"pc": p.pc.name, "personality": p.personality,
                         "personality_label": prompts.PERSONALITIES[p.personality][0],
                         "held": p.held, "vote": p.vote} for p in self.players],
            **extra,
            "log": log,
            "report": self.report_text,
        }
        (self.out_dir / "run.json").write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def _match_name(text: str, names: list[str]) -> str | None:
    hits = [(text.find(n), n) for n in names if n and n in text]
    if not hits:
        # 名字だけ・名前だけで書かれた場合
        for n in names:
            parts = [n[:2], n[-2:]] if len(n) >= 3 else [n]
            for part in parts:
                if part and part in text and sum(part in m for m in names) == 1:
                    hits.append((text.find(part), n))
    if not hits:
        return None
    return sorted(hits)[0][1]


def _quote(text: str) -> str:
    return "\n".join("> " + line if line.strip() else ">" for line in text.strip().splitlines())
