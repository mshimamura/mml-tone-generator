# Third-Party Licenses

本アプリの独自コードは MIT License（[LICENSE](LICENSE)）です。
第三者コンポーネントはそれぞれのライセンスに従います。
正確なバージョンは `package-lock.json` で固定されています。

## ランタイム依存（配布物に含まれるもの）

| パッケージ | バージョン | ライセンス |
|---|---|---|
| react | 19.3.1 | MIT |
| react-dom | 19.3.1 | MIT |
| scheduler | 0.28.0 | MIT |

## 開発依存（配布物には含まれないもの）

| パッケージ | バージョン | ライセンス |
|---|---|---|
| vite | 6.4.6 | MIT |
| @vitejs/plugin-react | 4.7.0 | MIT |
| typescript | 5.9.3 | Apache-2.0 |
| vitest | 3.2.7 | MIT |
| @types/react | 19.3.4 | MIT |
| @types/react-dom | 19.3.0 | MIT |
| @types/node | 26.6.12 | MIT |

上記の推移的依存（esbuild、rollup、babel 系、chai 等）も含め、
`package-lock.json` に記録された全パッケージのライセンスは
MIT / ISC / Apache-2.0 / BSD-3-Clause / CC-BY-4.0（caniuse-lite、開発時のみ）のいずれかです。

## 同梱している第三者コード

| コンポーネント | バージョン | ライセンス | 場所 |
|---|---|---|---|
| ymfm (Aaron Giles) | commit 7c14828549bcfc0fde5347aa32518eb25386d68b | BSD-3-Clause | `native/ymfm/`（ソース）、`public/ym2608.wasm.b64`（ビルド成果物、base64） |

ymfm のライセンス文は `native/ymfm/LICENSE` に同梱しています。
WASMのビルド手順は `native/build-wasm.sh`（wasi-sdk使用）を参照してください。

## 同梱していないもの

- mucomDotNET / MDSound 等のGPLコードは使用・同梱していません。
  試聴のフォールバック用FMシンセは独自実装です。
- 第三者の音色データ（voice.dat 等）は同梱していません。
  初期プリセット「夕日の遊園地」は本アプリ作者の生成物です。
- AIモデル・学習データは使用していません。日本語ルール辞書は独自作成です。
