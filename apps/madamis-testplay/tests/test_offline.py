"""API を使わないテスト。`python -m unittest discover tests` で走る。"""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from madamis_testplay.game import Table, _match_name, sections  # noqa: E402
from madamis_testplay.provider import MockProvider, Reply, Usage  # noqa: E402
from madamis_testplay.scenario import load_scenario, parse_cards, validate  # noqa: E402

SAMPLE = ROOT / "examples" / "mini_matsuri"


class RecordingMock(MockProvider):
    """プレイヤーに渡った文面をすべて記録する。"""

    def __init__(self, script=None):
        super().__init__(seed=3)
        self.seen: dict[str, list[str]] = {}
        self.script = script or {}

    def complete(self, system, messages, *, max_tokens=16000, meta=None):
        meta = meta or {}
        pc = meta.get("pc", "_gm")
        texts = [system] + [m["content"] for m in messages if m["role"] == "user"]
        self.seen.setdefault(pc, []).append("\n".join(texts))
        key = (pc, meta.get("phase"))
        if key in self.script and self.script[key]:
            self.usage.add(None)
            text = self.script[key].pop(0)
            return Reply(text=text, history_content=text, model="mock")
        return super().complete(system, messages, max_tokens=max_tokens, meta=meta)


class ScenarioTests(unittest.TestCase):
    def test_load_sample(self):
        s = load_scenario(SAMPLE)
        self.assertEqual([p.name for p in s.pcs], ["浅井千夏", "宮下健", "森陽太"])
        self.assertEqual(len(s.cards), 6)
        self.assertEqual(s.card("c5").only_round, 2)
        self.assertEqual(s.speech_limit, 400)
        self.assertEqual(validate(s), [])

    def test_player_rules_exclude_designer_notes(self):
        s = load_scenario(SAMPLE)
        rules = s.player_rules_text()
        self.assertIn("嘘の可否", rules)
        self.assertNotIn("細い経路", rules)
        self.assertNotIn("商品ではありません", rules)

    def test_card_formats(self):
        text = """# カード
## 探索カード
### AB-1 机の上（公）
- 取得条件: 調査2から可
- 本文: 一行目
  二行目
### AB-2 床
- 取得条件: 中間イベント後
- 本文: なにか
## 別の見出し
説明文
"""
        cards = parse_cards(text)
        self.assertEqual([c.id for c in cards], ["AB-1", "AB-2"])
        self.assertEqual(cards[0].first_round, 2)
        self.assertIn("二行目", cards[0].body)
        self.assertFalse(cards[1].condition_understood)
        self.assertNotIn("説明文", cards[1].body)

    def test_sections_and_names(self):
        sec = sections("【内心】あ\nい\n【発言】こんにちは【公開カード】なし")
        self.assertEqual(sec["内心"], "あ\nい")
        self.assertEqual(sec["公開カード"], "なし")
        names = ["森陽太", "浅井千夏", "宮下健"]
        self.assertEqual(_match_name("浅井千夏（会計）", names), "浅井千夏")
        self.assertEqual(_match_name("犯人は宮下さん", names), "宮下健")
        self.assertIsNone(_match_name("わからない", names))


class TableTests(unittest.TestCase):
    def _run(self, provider):
        s = load_scenario(SAMPLE)
        with tempfile.TemporaryDirectory() as d:
            t = Table(s, provider, Path(d) / "run_test", seed=1, log=lambda m: None)
            result = t.run()
            t.write_report(provider)
            files = sorted(p.name for p in (Path(d) / "run_test").iterdir())
            transcript = (Path(d) / "run_test" / "transcript.md").read_text(encoding="utf-8")
        return s, t, result, files, transcript

    def test_information_isolation(self):
        """他PCのHO・真相・未公開カードの本文がプレイヤーに渡らないこと。"""
        prov = RecordingMock()
        s, t, _, files, _ = self._run(prov)
        self.assertEqual(files, ["report.md", "transcript.md"])
        truth_marker = "犯人は浅井千夏"
        for p in t.players:
            seen = "\n".join(prov.seen[p.pc.name])
            self.assertNotIn(truth_marker, seen)
            self.assertNotIn("想定到達経路", seen)
            self.assertNotIn("情報行列", seen)
            for other in t.players:
                if other is not p:
                    # 他人のHOに固有の行が混ざっていないか
                    unique = [l for l in other.pc.ho.splitlines() if len(l) > 15 and l not in p.pc.ho]
                    for line in unique:
                        self.assertNotIn(line, seen, f"{p.pc.name} に {other.pc.name} のHOが漏れた")
            visible = set(p.held) | set(t.revealed)
            for c in s.cards:
                if c.id not in visible:
                    self.assertNotIn(c.body, seen, f"{p.pc.name} に未取得・未公開の {c.id} が漏れた")
        # レポート係（GM）だけが真相を見る
        self.assertIn(truth_marker, "\n".join(prov.seen["_gm"]))

    def test_invalid_declaration_is_retried_then_assigned(self):
        script = {
            ("森陽太", "initial"): ["【内心】x\n【調査宣言】C5 が見たい"],
            ("森陽太", "retry_declare"): ["【調査宣言】C9"],
        }
        prov = RecordingMock(script)
        _, t, _, _, transcript = self._run(prov)
        yota = next(p for p in t.players if p.pc.name == "森陽太")
        self.assertTrue(t.s.card(yota.held[0]).available_in(1))
        self.assertIn("GM裁定", transcript)
        self.assertIn("調査1ではまだ調べられません", "\n".join(prov.seen["森陽太"]))

    def test_cannot_reveal_unheld_card(self):
        script = {("浅井千夏", "discuss"): ["【内心】x\n【発言】C6を見せます\n【公開カード】C6", "【内心】y\n【発言】以上\n【公開カード】なし"]}
        prov = RecordingMock(script)
        s, t, _, _, transcript = self._run(prov)
        minato = next(p for p in t.players if p.pc.name == "浅井千夏")
        if "C6" not in minato.held:
            self.assertNotIn("C6", t.revealed)
            self.assertIn("持っていない C6", transcript)

    def test_speech_is_truncated(self):
        long = "あ" * 900
        script = {("宮下健", "discuss"): [f"【内心】x\n【発言】{long}\n【公開カード】なし"]}
        prov = RecordingMock(script)
        _, t, _, _, _ = self._run(prov)
        self.assertNotIn("あ" * 401, t.board_rounds[0])
        self.assertIn("字数超過", t.board_rounds[0])

    def test_vote_tally(self):
        script = {(n, "vote"): [f"【投票先】浅井千夏\n【確信度】高"] for n in ["森陽太", "宮下健"]}
        prov = RecordingMock(script)
        _, _, result, _, _ = self._run(prov)
        self.assertEqual(result["leaders"], ["浅井千夏"])


class UsageTests(unittest.TestCase):
    def test_usage_summary(self):
        u = Usage()
        u.add(None)
        self.assertIn("1 回", u.summary())


if __name__ == "__main__":
    unittest.main()
