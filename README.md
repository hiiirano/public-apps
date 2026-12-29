# public-apps

[無人ライン](https://mujinline.com/) で紹介している、ブラウザで試せる小さなアプリのソースです。アプリ名から公開画面を開けます。

## 行政書士試験の学習例

[失踪宣告の問題を解く](https://hiiirano.github.io/public-apps/joubiyori/?q=01a) ｜ [条文日和の設計と検証](apps/joubiyori/README.md)

船が沈没し、乗客が行方不明になったとき、死亡とみなされるのはいつでしょうか。まず自分で○×を決め、解説から民法31条と30条を読み比べてみてください。

## 公開アプリ

| アプリ | できること | ソース |
|---|---|---|
| [条文日和｜行政書士試験](https://hiiirano.github.io/public-apps/joubiyori/) | 絵で解く○×問題。迷ったらその場で条文を確認 | [フォルダ](apps/joubiyori/) |
| [割り勘](https://hiiirano.github.io/public-apps/warikan/) | 飲み会の会計を、多め・少なめ・おごり込みで30秒で | [フォルダ](apps/warikan/) |
| [筋トレ記録](https://hiiirano.github.io/public-apps/gym-log/) | マシンも自重も、前回を見ながら記録 | [フォルダ](apps/gym-log/) |
| [週間献立プランナー](https://hiiirano.github.io/public-apps/meal-planner/) | 苦手も残り物も、絵で選べる1週間の朝昼晩 | [フォルダ](apps/meal-planner/) |
| [家計簿ノート](https://hiiirano.github.io/public-apps/kakeibo/) | 使いすぎを月の途中で先回りする家計簿 | [フォルダ](apps/kakeibo/) |
| [PFC・TDEE計算](https://hiiirano.github.io/public-apps/macro-planner/) | 目標カロリーとPFCを、ごはん何杯分で | [フォルダ](apps/macro-planner/) |
| [在庫管理](https://hiiirano.github.io/public-apps/pantry-tracker/) | 冷蔵庫の中と期限が絵でひと目でわかる | [フォルダ](apps/pantry-tracker/) |
| [暗記カード](https://hiiirano.github.io/public-apps/flashcards/) | めくって覚える、紙の単語カード | [フォルダ](apps/flashcards/) |
| [ヒエヒエ冷蔵庫](https://hiiirano.github.io/public-apps/fridge-puzzle/) | 冷蔵庫をそろえたら、なぜか持ち主当て | [フォルダ](apps/fridge-puzzle/) |
| [日陰MAP 新宿β](https://hiiirano.github.io/public-apps/shade-map/) | 地下と屋根で日なたを何分減らせるか比べる | [フォルダ](apps/shade-map/) |
| [星と余白（占い）](https://hiiirano.github.io/public-apps/fortune/) | タロット・易・数秘など11種類を、仕組みつきで試す | [フォルダ](apps/fortune/) |
| [マダミスAIテストプレイ](https://hiiirano.github.io/public-apps/madamis-testplay/) | 自作のマダミスをAIだけで1卓遊ばせ、解けるかを確かめる | [フォルダ](apps/madamis-testplay/) |
| [人狼GM](https://hiiirano.github.io/public-apps/jinro-gm/) | 音声と「次へ」だけで、はじめてでも人狼を進行できる | [フォルダ](apps/jinro-gm/) |

## 掲載と配信

[一覧データ](deploy/apps.json) の掲載順と `show` を無人ラインが参照します。[GitHub Pages の入口](https://hiiirano.github.io/public-apps/) は [別のHTML](deploy/index.html) です。追加時は両方のリンクを確認してください。

各アプリのディレクトリで依存関係をインストールし、対象アプリのテストとビルドを実施します。公開ファイルは `gh-pages` ブランチの各アプリのフォルダ、一覧用の画像は `shots/<slug>.jpg` に置きます。ソースを main に入れただけでは配信ファイルは更新されません。

[deploy.sh](deploy.sh) は全アプリのビルドとスマホ画面の撮影を行い、`gh-pages` を強制更新します。単体の修正では、既存の配信ブランチの内容を保持し、対象アプリと関連する一覧・画像の差分だけを反映する方法もあります。
