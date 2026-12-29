# 人狼GM（jinro-gm）

対面の人狼を、音声の読み上げと「次へ」だけで進めるアプリ。GMをやったことがない人でも、役職配りから夜の行動、朝の発表、勝敗の判定まで進められる。最初に処刑された人がそのままGMになるので、専任のGMはいらない。4〜16人、登録不要・通信なし・オフライン対応。

公開: https://hiiirano.github.io/public-apps/jinro-gm/

## 開発
Node 22.13 以上。組み立てに追加のライブラリはいらない（TypeScript の型は Node の機能で外す）。

```bash
npm run build      # 公開用（dist/）と、1枚で動く見本（dist-preview/）
npm test           # ルールの単体テスト＋ランダム5,000卓
npm install --no-save jsdom axe-core
npm run test:ui    # 通しプレイ・アクセシビリティ・配色・オフラインの検査
npm run fonts      # 画面の文言を変えたらフォントを作り直す（python3）
npm run icons      # アイコンを描き直す（python3 と Pillow）
```

## 構成
| ファイル | 役割 |
|---|---|
| src/game.ts | 進行とルール、読み上げる文、保存の検証（純関数） |
| src/main.ts | 画面、読み上げ、時計 |
| src/style.css | 見た目 |
| src/fonts/ | 画面の文字だけに絞ったフォント（OFL） |
| public/ | アイコン、マニフェスト、オフライン対応 |
| docs/ | 要件定義・画面仕様・テスト・リリースノート |
