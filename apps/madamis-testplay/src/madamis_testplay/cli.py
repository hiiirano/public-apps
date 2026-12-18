"""madamis-testplay コマンド。

  madamis-testplay check <シナリオフォルダ>          # 読み込めるか確認（APIは使わない）
  madamis-testplay run <シナリオフォルダ> --mock     # APIを使わずに流れだけ確認
  madamis-testplay run <シナリオフォルダ>            # 自分のAPIで卓を回す
"""

from __future__ import annotations

import argparse
import sys
from datetime import datetime
from pathlib import Path

from . import __version__, prompts
from .game import Table
from .provider import AnthropicProvider, MockProvider, ProviderError
from .scenario import ScenarioError, load_scenario, validate

DEFAULT_MODEL = "claude-opus-5-5"
EFFORTS = ("low", "medium", "high", "xhigh", "max")


def _print_scenario(s) -> None:
    print(f"シナリオ: {s.title}")
    print(f"PC: {len(s.pcs)}人 — " + "、".join(f"{p.name}（ho_{p.key}.md）" for p in s.pcs))
    print(f"カード: {len(s.cards)}枚 — " + "、".join(c.id for c in s.cards))
    for r in range(1, s.rounds + 1):
        print(f"  調査{r}で取れる: " + "、".join(c.id for c in s.cards if c.available_in(r)))
    print(f"議論 {s.rounds} 巡 / 調査1回 {s.cards_per_investigation} 枚 / 発言 {s.speech_limit} 字以内")
    print("プレイヤーに渡すルール行:")
    print("  " + (s.player_rules_text().replace("\n", "\n  ") or "（なし）"))


def cmd_check(args) -> int:
    try:
        s = load_scenario(args.scenario)
    except ScenarioError as e:
        print(f"エラー: {e}", file=sys.stderr)
        return 2
    _print_scenario(s)
    warnings = validate(s)
    if warnings:
        print("\n注意:")
        for w in warnings:
            print(f"  - {w}")
    else:
        print("\n問題は見つかりませんでした。")
    return 0


def cmd_run(args) -> int:
    try:
        s = load_scenario(args.scenario)
    except ScenarioError as e:
        print(f"エラー: {e}", file=sys.stderr)
        return 2
    if args.rounds:
        s.rounds = args.rounds
    if args.cards:
        s.cards_per_investigation = args.cards

    personalities = [x.strip() for x in args.personalities.split(",")] if args.personalities else None
    label = args.label or Path(args.scenario).resolve().name
    run_id = f"run_{datetime.now():%Y%m%d_%H%M%S}_{label}"
    out_dir = Path(args.out) / run_id

    calls = len(s.pcs) * (2 * s.rounds + 1) + 1
    if args.mock:
        provider = MockProvider(seed=args.seed or 0)
        report_provider = provider
    else:
        print(f"シナリオ「{s.title}」を {len(s.pcs)} 人・議論 {s.rounds} 巡で回します。")
        print(f"モデル {args.model}（effort {args.effort}）。API呼び出しはおよそ {calls} 回です。")
        print("料金はあなた自身の Claude API アカウントに請求されます。シナリオ本文は Anthropic の API に送られます。")
        if not args.yes:
            try:
                ans = input("続けますか？ [y/N] ").strip().lower()
            except EOFError:
                ans = ""
            if ans not in ("y", "yes"):
                print("中止しました。")
                return 1
        try:
            provider = AnthropicProvider(args.model, args.effort, use_fallbacks=not args.no_fallback)
        except ProviderError as e:
            print(f"エラー: {e}", file=sys.stderr)
            return 2
        report_provider = provider

    try:
        table = Table(s, provider, out_dir, personalities=personalities, seed=args.seed, log=lambda m: print(f"・{m}"))
    except ValueError as e:
        print(f"エラー: {e}", file=sys.stderr)
        return 2

    try:
        result = table.run()
        if not args.no_report:
            print("・GMが検証レポートを書いています")
            table.write_report(report_provider)
    except ProviderError as e:
        table.save()
        print(f"\nエラー: {e}", file=sys.stderr)
        print(f"途中までのログ: {out_dir / 'transcript.md'}", file=sys.stderr)
        return 3
    except KeyboardInterrupt:
        table.save()
        print(f"\n中断しました。途中までのログ: {out_dir / 'transcript.md'}", file=sys.stderr)
        return 130

    table.write_meta({"model": provider.model, "effort": None if args.mock else args.effort, "usage": provider.usage.summary(), **result})
    print("\n開票:")
    print(table.tally_text)
    print(f"\n出力: {out_dir}")
    print(f"  transcript.md（全ログ）{'' if args.no_report else ' / report.md（検証レポート）'} / run.json")
    print(provider.usage.summary())
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="madamis-testplay", description="マーダーミステリーのシナリオをAIプレイヤーに遊ばせて、解けるかを確かめる")
    ap.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    sub = ap.add_subparsers(dest="cmd", required=True)

    c = sub.add_parser("check", help="シナリオを読み込めるか確認する（APIは使わない）")
    c.add_argument("scenario", help="シナリオのフォルダ")
    c.set_defaults(func=cmd_check)

    r = sub.add_parser("run", help="卓を回す")
    r.add_argument("scenario", help="シナリオのフォルダ")
    r.add_argument("--mock", action="store_true", help="APIを使わず決まった返答で流れだけ確認する（無料）")
    r.add_argument("--model", default=DEFAULT_MODEL, help=f"使うモデル（既定: {DEFAULT_MODEL}）")
    r.add_argument("--effort", default="high", choices=EFFORTS, help="考える深さ（既定: high。低いほど安く速い）")
    r.add_argument("--personalities", help="PCの順（ho_*.md のファイル名順）に性格をカンマ区切りで: " + ",".join(prompts.PERSONALITIES))
    r.add_argument("--rounds", type=int, help="議論の巡数（scenario.md の指定より優先）")
    r.add_argument("--cards", type=int, help="1回の調査で取るカードの枚数（scenario.md の指定より優先）")
    r.add_argument("--label", help="出力フォルダ名に付ける名前")
    r.add_argument("--out", default="runs", help="出力先（既定: ./runs）")
    r.add_argument("--seed", type=int, help="性格の割り当てを固定する乱数の種")
    r.add_argument("--no-report", action="store_true", help="検証レポートを書かない（ログだけ）")
    r.add_argument("--no-fallback", action="store_true", help="回答拒否時に別モデルへ切り替える機能を使わない")
    r.add_argument("-y", "--yes", action="store_true", help="確認を出さずに始める")
    r.set_defaults(func=cmd_run)

    args = ap.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
