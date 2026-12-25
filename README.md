# MML音色ジェネレータ

日本語で書いた音色のイメージから、YM2608 (OPNA) 4オペレータFM音色のパラメータ候補を生成し、
ブラウザでその場で試聴して、mucomDotNET の `.muc` 音色定義としてコピペできる静的Webアプリです。

公開先: https://mshimamura.github.io/mml-tone-generator/

## 使い方

1. 音色のイメージを日本語で入力します（例:「丸くて少し金属感のあるリード、長く伸びる」）。
   用途チップと、明るさ／太さ／金属感／アタック／持続のスライダーでも調整できます。
2. 「生成する」で候補3案（本命／明るめ／丸め）が出ます。解析根拠（どの語句が効いたか）も表示されます。
   同じ入力・同じseedでは同じ候補が再現されます。
3. 候補を切り替えて聴き比べ、画面鍵盤・PCキーボード（Q=C, W=D, …、Z/Xでオクターブ）・
   Web MIDIキーボード・用途別フレーズで試聴できます。
4. 「もっと明るく」などの微調整や、全パラメータの手動編集（Undo/Reset付き）もできます。
5. 音色番号を選んで `.muc` 音色定義（または音色定義＋サンプルMML）をコピーし、
   自分の `.muc` ファイルへ貼り付けてください。JSONでの保存・読み込みもできます。
   お気に入りと生成履歴はこの端末の localStorage に保存されます。

## 制限事項

- 生成は**ルールベース**です。外部AI・外部APIは使っておらず、入力文は端末内でのみ処理され、
  外部へ送信されません。その代わり、辞書にない表現は解釈できません
  （その場合は用途とスライダーのみで生成し、その旨を表示します）。
- 試聴は [ymfm](https://github.com/aaronsgiles/ymfm)（BSD-3-Clause）のYM2608コアを
  WebAssembly化し、AudioWorkletで駆動しています。FM 6チャンネルのみで、SSG・リズム・
  ADPCMは対象外です。エミュレーションのため実機や mml2vgm / mucomDotNET の
  レンダリングと完全には一致しません。WASMが使えない環境では独自実装の近似FMへ
  フォールバックします。最終確認は実際のMML環境で鳴らしてください。
- 出力形式は mucomDotNET の `.muc` 音色定義
  （`@番号` / `FB,AL` / `AR,DR,SR,RR,SL,TL,KS,ML,DT` ×4行）です。
  他のMMLドライバ（.gwi 等）の形式には対応していません。
- Web MIDIは対応ブラウザでのみ使えます。非対応環境ではQWERTY演奏を使ってください。

## 開発

```sh
npm install
npm run dev     # 開発サーバー
npm test        # vitest（生成・出力・FM較正の回帰テスト）
npm run build   # dist/ へ静的ビルド（base './' でサブパス配信対応）
# WASM再ビルド（wasi-sdk が必要）: WASI_SDK=/path/to/wasi-sdk bash native/build-wasm.sh
```

設計資料は [docs/spec/](docs/spec/) にあります。確定した前提は [DECISIONS.md](DECISIONS.md) を参照してください。

## デプロイ（GitHub Pages）

`.github/workflows/deploy.yml` が main への push でテスト・ビルドして GitHub Pages へデプロイします。
リポジトリの Settings → Pages で Source を「GitHub Actions」にしてください。

ワークフローファイルを push できない環境（権限不足など）では、代替として
ビルド成果物を `docs/` フォルダに置いて配信できます:

```sh
npm run build
rm -rf docs-dist && cp -r dist docs-dist   # docs/ は設計資料で使用中のため別名にする場合
```

この場合 Settings → Pages で Source を「Deploy from a branch」、Branch を `main`、
フォルダを成果物を置いたフォルダに設定してください。
（設計資料 `docs/spec/` と混ざらないよう、成果物フォルダ名は分けることを推奨します。）

## ライセンス

本アプリの独自コードは [MIT License](LICENSE)（Copyright (c) 2026 M.Shimamura）です。
第三者コンポーネント（React、Vite 等）はそれぞれのライセンスに従います。
一覧は [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) を参照してください。
生成された音色パラメータやMML断片の利用条件は、本ライセンスでは制限しません。
