"""シナリオパッケージの読み込み。

ディレクトリ構成は docs/scenario-format.md を参照。
プレイヤーに渡してよい情報（HO・公開情報・カード名称・決まった項目名のルール行）と、
GMだけが読む情報（truth / matrix / paths / scenario.md の残り）をここで分けておく。
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

# scenario.md のうち、この項目名の行だけをプレイヤーに渡す。
# それ以外の行（設計メモなど）は GM（レポート生成）だけが読む。
PLAYER_RULE_KEYS = ("フェーズ構成", "調査ルール", "嘘の可否", "発言字数上限", "タイブレーク", "人数")
NUMERIC_KEYS = ("発言字数上限", "議論巡数", "調査枚数")

DEFAULT_RULES = {
    "嘘の可否": "虚偽の主張可。ただし取得カードの記載内容を偽って読み上げるのは不可（所持の秘匿は可）",
    "調査ルール": "取得カードは取得者のみ閲覧。議論中に自分の意思で公開可。同一カードの複数人取得可",
}

CARD_HEADING = re.compile(r"^#{2,4}\s*([A-Za-z]{1,4}-?\d{1,3})\s+(.+?)\s*$")
RULE_LINE = re.compile(r"^\s*[-*]\s*([^:：\n]{1,20})\s*[:：]\s*(.+?)\s*$")


class ScenarioError(Exception):
    pass


@dataclass
class Card:
    id: str
    name: str
    condition: str
    body: str
    first_round: int = 1          # この調査回から取得できる
    only_round: int | None = None  # この調査回でだけ取得できる
    condition_understood: bool = True

    def available_in(self, investigation: int) -> bool:
        if self.only_round is not None:
            return investigation == self.only_round
        return investigation >= self.first_round


@dataclass
class PC:
    key: str   # ho_<key>.md の <key>
    name: str  # 卓で呼ぶ名前
    ho: str    # HO 全文


@dataclass
class Scenario:
    root: Path
    title: str
    scenario_md: str
    public: str
    truth: str
    matrix: str | None
    paths: str | None
    cards: list[Card]
    pcs: list[PC]
    rules: dict[str, str] = field(default_factory=dict)
    speech_limit: int = 400
    rounds: int = 2
    cards_per_investigation: int = 1

    def card(self, card_id: str) -> Card | None:
        cid = normalize_card_id(card_id)
        for c in self.cards:
            if normalize_card_id(c.id) == cid:
                return c
        return None

    def player_rules_text(self) -> str:
        lines = []
        for key in PLAYER_RULE_KEYS:
            if key in self.rules:
                value = self.rules[key]
                if key == "発言字数上限":
                    value = f"{self.speech_limit}字"
                lines.append(f"- {key}: {value}")
        return "\n".join(lines)


def normalize_card_id(card_id: str) -> str:
    s = card_id.strip().upper().translate(str.maketrans("０１２３４５６７８９－", "0123456789-"))
    return s.replace("‐", "-").replace("−", "-")


def _read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def _parse_condition(card: Card) -> None:
    cond = card.condition.translate(str.maketrans("０１２３４５６７８９", "0123456789"))
    m_only = re.search(r"調査\s*(\d+)\s*のみ", cond)
    m_from = re.search(r"調査\s*(\d+)\s*(から|以降)", cond)
    if m_only:
        card.only_round = int(m_only.group(1))
    elif m_from:
        card.first_round = int(m_from.group(1))
    elif cond.strip() in ("", "なし", "いつでも", "常時"):
        pass
    else:
        # 読めない条件（「中間イベント後」など）は調査1から取れる扱いにし、validate で警告する
        card.condition_understood = False


def parse_cards(text: str) -> list[Card]:
    cards: list[Card] = []
    current: Card | None = None
    body_lines: list[str] = []
    in_body = False

    def flush() -> None:
        nonlocal current, body_lines
        if current is not None:
            current.body = "\n".join(body_lines).strip()
            _parse_condition(current)
            cards.append(current)
        current, body_lines = None, []

    for line in text.splitlines():
        m = CARD_HEADING.match(line)
        if m:
            flush()
            current = Card(id=m.group(1), name=m.group(2), condition="", body="")
            in_body = False
            continue
        if current is None:
            continue
        if re.match(r"^#{1,4}\s", line):  # カード以外の見出しでカードの終わり
            flush()
            continue
        m_cond = re.match(r"^\s*[-*]\s*取得条件\s*[:：]\s*(.*)$", line)
        m_body = re.match(r"^\s*[-*]\s*本文\s*[:：]\s*(.*)$", line)
        if m_cond and not in_body:
            current.condition = m_cond.group(1).strip()
        elif m_body:
            in_body = True
            body_lines.append(m_body.group(1))
        elif in_body:
            body_lines.append(line)
        elif line.strip():
            # 「本文:」が無い書き方なら、取得条件以外の行を本文として扱う
            body_lines.append(line)
    flush()
    return cards


def _pc_name(key: str, ho_text: str) -> str:
    for line in ho_text.splitlines():
        if line.startswith("#"):
            title = line.lstrip("#").strip()
            title = re.sub(r"^(HO|ハンドアウト)\s*[:：]\s*", "", title)
            title = re.sub(r"\s*(ハンドアウト|HO)\b.*$", "", title)
            title = re.split(r"[（(【\[]", title)[0].strip()
            if title:
                return title
            break
    return key


def load_scenario(root: str | Path) -> Scenario:
    root = Path(root)
    if not root.is_dir():
        raise ScenarioError(f"シナリオのフォルダが見つかりません: {root}")
    missing = [n for n in ("scenario.md", "public.md", "truth.md", "cards.md") if not (root / n).exists()]
    ho_files = sorted(root.glob("ho_*.md"))
    if not ho_files:
        missing.append("ho_<PC>.md（1人分以上）")
    if missing:
        raise ScenarioError("必須ファイルがありません: " + ", ".join(missing))

    scenario_md = _read(root / "scenario.md")
    title = next((l.lstrip("#").strip() for l in scenario_md.splitlines() if l.startswith("#")), root.name)

    rules: dict[str, str] = dict(DEFAULT_RULES)
    for line in scenario_md.splitlines():
        m = RULE_LINE.match(line)
        if m:
            rules[m.group(1).strip()] = m.group(2).strip()

    def num(key: str, default: int) -> int:
        if key not in rules:
            return default
        m = re.search(r"\d+", rules[key].translate(str.maketrans("０１２３４５６７８９", "0123456789")))
        return int(m.group(0)) if m else default

    pcs = []
    for f in ho_files:
        key = f.stem[3:]
        text = _read(f)
        pcs.append(PC(key=key, name=_pc_name(key, text), ho=text))

    cards = parse_cards(_read(root / "cards.md"))
    if not cards:
        raise ScenarioError("cards.md からカードを1枚も読み取れませんでした（見出しは「### C1 名称」の形にしてください）")

    return Scenario(
        root=root,
        title=title,
        scenario_md=scenario_md,
        public=_read(root / "public.md"),
        truth=_read(root / "truth.md"),
        matrix=_read(root / "matrix.md") if (root / "matrix.md").exists() else None,
        paths=_read(root / "paths.md") if (root / "paths.md").exists() else None,
        cards=cards,
        pcs=pcs,
        rules=rules,
        speech_limit=num("発言字数上限", 400),
        rounds=max(1, num("議論巡数", 2)),
        cards_per_investigation=max(1, num("調査枚数", 1)),
    )


def validate(s: Scenario) -> list[str]:
    """問題点（警告）を返す。空なら問題なし。"""
    warnings = []
    names = [p.name for p in s.pcs]
    if len(set(names)) != len(names):
        warnings.append(f"PC名が重複しています: {names}（HOの1行目の見出しを確認してください）")
    ids = [normalize_card_id(c.id) for c in s.cards]
    dup = sorted({i for i in ids if ids.count(i) > 1})
    if dup:
        warnings.append(f"カードIDが重複しています: {dup}")
    for c in s.cards:
        if not c.body:
            warnings.append(f"{c.id} の本文が空です")
        if not c.condition_understood:
            warnings.append(
                f"{c.id} の取得条件「{c.condition}」を読めません。調査1から取れる扱いにします"
                "（「調査2のみ」「調査2から可」の形なら読めます）"
            )
        if c.only_round and c.only_round > s.rounds:
            warnings.append(f"{c.id} は調査{c.only_round}のみですが、議論巡数が{s.rounds}なので取得できません")
    for r in range(1, s.rounds + 1):
        avail = [c for c in s.cards if c.available_in(r)]
        if len(avail) < s.cards_per_investigation:
            warnings.append(f"調査{r}で取れるカードが{len(avail)}枚しかありません（1人{s.cards_per_investigation}枚）")
    if s.matrix is None or s.paths is None:
        warnings.append("matrix.md / paths.md が無いので、レポートの想定経路との比較は一部省かれます")
    return warnings
