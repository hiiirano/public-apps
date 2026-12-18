# madamis-testplay

マーダーミステリー（マダミス）の制作中シナリオを **AIプレイヤーに遊ばせて、解けるかを確かめる** ツールです。
人間のテスターを集める前に、「各PCが真相や勝利条件にたどり着く道が本当にあるか」を機械的に検算します。

- プレイヤーはPCごとに別々のAIで、渡されるのは **自分のHO・公開情報・自分が取ったカード・卓に出た発言だけ** です。他人のHOや真相は構造的に見えません。
- 議論は全員が同時に発言を書く「巡」単位で進み、最後に秘密投票と最終推理書を集めます。
- 卓が終わると、真相・情報行列・想定経路を見たGM役のAIが **検証レポート** を書きます。

## 何がわかって、何がわからないか

| わかること | わからないこと |
|---|---|
| 各PCが勝利条件にたどり着く道が実在するか | 面白いか（人の感情はAIで代わりにならない） |
| 真相に必要な情報の交差が実際に起きるか | 議論の盛り上がり・間・空気 |
| 議論の前から1人で真相が確定してしまうPCがいないか | GMの負担・実際の所要時間 |
| 一度も場に出ないカードやHOの情報 | |
| ミスリードが強すぎて全員が外れないか | |

AIプレイヤーは忘れず、全部読みます。だから人間の卓より正解率は高く出ます。
**AIで解けないなら、人間ではまず解けません**（この結果は強く信じてよい）。逆に、AIで解けても人間で解けるとは限りません。

## 必要なもの

- Python 3.10 以上
- **あなた自身の Claude API の利用環境**（料金はあなたのアカウントに請求されます）

このツールにはサーバーがありません。あなたのPCから Anthropic の API を直接呼ぶだけです。
APIキーをこのツールが保存・表示・送信することはありません。認証は Anthropic の公式SDKに任せています。
シナリオの本文は、卓を回すときに Anthropic の API へ送られます。

## はじめかた

紹介ページと見本のログ: https://hiiirano.github.io/public-apps/madamis-testplay/

```bash
pip install "git+https://github.com/hiiirano/public-apps#subdirectory=apps/madamis-testplay"
```

手元で直しながら使うなら、リポジトリを取ってこのフォルダで `pip install -e .` でも入ります。

### Claude API の認証（どちらか）

1. `ant auth login`（Anthropic の CLI でブラウザからサインイン。キーを作らなくて済みます）
2. 環境変数 `ANTHROPIC_API_KEY` に、[Claude Console](https://console.anthropic.com/) で作ったAPIキーを設定

```bash
export ANTHROPIC_API_KEY=sk-ant-...   # 例。キーはリポジトリやログに書かないでください
```

APIキーを使う場合は、このツール専用のキーを作り、Console で利用上限（spend limit）を設定しておくのがおすすめです。

### まず無料で流れを見る

```bash
madamis-testplay check examples/mini_matsuri        # シナリオを読み込めるか確認
madamis-testplay run examples/mini_matsuri --mock   # APIを使わずに卓の流れだけ確認
```

`--mock` では、AIの代わりに決まった返答で卓が進みます（推理はしません）。出力の形を見るためのものです。

### 本番

```bash
madamis-testplay run examples/mini_matsuri
```

始める前に、API呼び出しのおよその回数を表示して確認します（`-y` で省略）。
3人卓・議論2巡なら呼び出しは16回ほどです。終わると使ったトークン数を表示します。

主なオプション:

| オプション | 意味 |
|---|---|
| `--model` | 使うモデル（既定: `claude-opus-5-5`） |
| `--effort` | 考える深さ `low` / `medium` / `high` / `xhigh` / `max`（既定: `high`。低いほど安く速い） |
| `--personalities logic,meta,cautious` | PCの順（`ho_*.md` のファイル名順）に性格を指定 |
| `--rounds` / `--cards` | 議論の巡数・1回の調査で取る枚数（scenario.md の指定より優先） |
| `--seed` | 性格の割り当てを固定 |
| `--no-report` | 検証レポートを書かない |
| `--out` | 出力先（既定: `./runs`） |

## 出力

`runs/run_<日時>_<名前>/` に次のファイルができます。

- `transcript.md` … 全ログ（GM視点）。各プレイヤーへの指示と返答、内心メモ、卓に出た発言、開票
- `report.md` … 検証レポート（PC別の到達判定・死にカード・設計違反チェック・改修提案）
- `run.json` … 性格の割り当て・取ったカード・投票・使ったトークン数・場面ごとのログ・検証レポート

`transcript.md` と `report.md`、`run.json` には真相が書かれます。共有するときは気をつけてください。

### ログを読みやすく見る

[紹介ページ](https://hiiirano.github.io/public-apps/madamis-testplay/)の「自分の run.json を開く」で `run.json` を選ぶと、
巡ごとの発言・内心メモ・投票・検証レポートを切り替えて読めます。ファイルはブラウザの中だけで読み、どこにも送りません。

## 性格モジュール

同じシナリオでも、プレイヤーの考え方を変えて何卓か回すと弱いところが見えやすくなります。

| 名前 | 考え方 |
|---|---|
| `meta` | 配られた情報の書かれ方から作者の意図を読む |
| `intuition` | 第一印象と人物観察で動く |
| `logic` | 時系列表を作り、矛盾で詰める |
| `cautious` | 自分の秘密を守るのを最優先にする |
| `aggressive` | 質問で他PCを追い込む |

## シナリオの書き方

1つのフォルダに Markdown ファイルを置きます。詳しくは [docs/scenario-format.md](docs/scenario-format.md)、
見本は [examples/mini_matsuri](examples/mini_matsuri)（動作確認用の3人ミニシナリオ）です。

```
my_scenario/
  scenario.md   # タイトルとルール（必須）
  public.md     # 全員が知っている公開情報（必須）
  truth.md      # 真相。GM（レポート）だけが読む（必須）
  ho_<pc>.md    # PCごとのハンドアウト（人数分・必須）
  cards.md      # 調査カード（必須）
  matrix.md     # 情報行列。GMだけが読む（任意・あるとレポートが詳しくなる）
  paths.md      # 想定到達経路。GMだけが読む（任意・あるとレポートが詳しくなる）
```

## 注意

- AIの推理は毎回少しずつ違います。1卓の結果で決めず、性格を変えて何卓か回してください。
- 暴力描写などが理由で、AIが回答を断ることがあります。そのときは対応しているモデルでは自動で別のモデルに切り替えて続け、ログに残します（`--no-fallback` で無効）。
- レポートの改修提案は提案です。採るかどうかは作者が決めてください。

## このフォルダの中身

| 場所 | 中身 |
|---|---|
| `src/madamis_testplay/` | ツール本体（Python） |
| `examples/` | 見本のシナリオ |
| `tests/` | `test_offline.py`（APIなしの単体テスト）・`web_check.mjs`（紹介ページの動作確認） |
| `web/` | 紹介ページとログビューアの部品。`npm run build` で `dist/index.html` 1枚にまとまる |
| `docs/` | シナリオの書き方と、要件・画面・テスト・リリースノート |

```bash
npm test            # Python の単体テスト
npm run build       # 紹介ページを dist/ に作る
npm install && npm run test:web   # 紹介ページの動作確認（jsdom）
```

## ライセンス

- プログラム: MIT License（[LICENSE](LICENSE)）
- サンプルシナリオ（`examples/`）: CC BY 4.0
