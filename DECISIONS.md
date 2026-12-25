# DECISIONS.md — 確定事項

設計仕様書（[docs/spec/](docs/spec/)、ユーザー原文・未改変）の未決事項への回答として、
以下を確定前提として実装した。

## 対象チップ・出力形式

- 主対象は **YM2608 (OPNA)**、4オペレータFM。
- 出力は mucomDotNET の `.muc` 音色定義。形式は実コンパイル検証済みの既知形式:
  `  @番号` / `  FB,AL` / 各オペレータ `  AR,DR,SR,RR,SL,TL,KS,ML,DT` ×4行。
- パラメータ範囲: FB/AL 0-7、AR/DR/SR 0-31、RR/SL 0-15、TL 0-127、KS 0-3、ML 0-15、DT 0-7。
  DTはmucom表記（4=-0、5-7が負方向）。

## 生成方式

- 外部AI・外部APIは使わない。日本語ルール辞書で Sound Intent を解析し、
  決定論的（seed再現可能）に候補3案（本命／明るめ／丸め）を生成する。
- 解析根拠（効いた語句）をUIに表示する。未知の表現は無理に解釈せず、その旨を表示する。

## 試聴エンジン

- ymfm（BSD-3-Clause、Aaron Giles）のYM2608コアをWebAssembly化し
  （`native/ymfm/` にソース同梱、`native/build-wasm.sh` でビルド）、
  AudioWorklet（`public/ymfm-worklet.js`）で駆動する。レジスタ変換は
  `src/core/ym2608.ts`（OP順序 0/8/4/12、DTはチップ表記と同一、ベロシティは
  キャリアTL加算）。FM 6チャンネルのみでSSG・リズム・ADPCMは対象外。
  mucomDotNET/MDSound（GPL-3.0）のWASM化は、Pages配信がバイナリ配布となり
  MIT維持ができないため採用しない（2026-12-25決定）。
  WASMが使えない環境では独自実装の位相変調FMコア（`src/core/fmCore.ts`）の
  オフライン描画へフォールバックする。
- 較正定数は `src/core/fmCore.ts` の `CAL` に集約:
  TL 0.75dB/stepで変調指数、SL 3dB/step、DR/SRは4ステップで倍速のdBリニア減衰、
  KSで高音ほど速く、RR7≈126dB/s、DT最大±9セント級、FBはOP1エンベロープ追従。
- 回帰基準パッチ「夕日の遊園地」（FB4 AL4）でE5を鳴らしたときの倍音比・減衰を
  `tests/fm.test.ts` で数値テストする（フォールバック用TSコアとymfm WASMの両方）。
  試聴はエミュレーションであり実機完全再現ではない旨をUIとREADMEに明記する。

## 演奏入力

- QWERTY: Q=C, 2=C#, W=D, 3=D#, E=E, R=F, 5=F#, T=G, 6=G#, Y=A, 7=A#, U=B, I=次のC。
  Z/Xでオクターブ。`KeyboardEvent.code` 使用、`repeat` 無視、入力欄フォーカス中は横取りしない、
  blur / visibilitychange で all-notes-off。
- Note Router は sourceId 付きで、同一音の二重押しや入力元ごとの解放を管理する。
- Web MIDI: `sysex: false`、velocity対応、切断時に該当入力元のノートを解放、
  非対応・権限拒否時はQWERTYへフォールバック表示。

## 保存

- サーバーなし。お気に入り・生成履歴は localStorage。
- JSON export/import は `schemaVersion` を持ち、範囲外・未知バージョンを拒否する。
- Museスペース版のお気に入り「夕日の遊園地」は初期プリセットとして同梱（ユーザーの生成物）。

## 技術・デプロイ

- Vite + React + TypeScript。依存は react / react-dom のみ（devに vite / typescript / vitest 等）。
- GitHub Pages のプロジェクトページで動くよう `base: './'`。AudioWorkletも base 相対で読む。
- `.github/workflows/deploy.yml` で Pages へデプロイする。
  ワークフローファイルの push には権限問題があり得るため、代替として
  ビルド成果物をブランチ上のフォルダから配信する手順を README に記載した
  （設計資料 `docs/spec/` と混ざらないよう成果物フォルダは分ける）。

## ライセンス（決定済み）

- 公開リポジトリは **mshimamura/mml-tone-generator**（公開）。
- 独自コードは **MIT License**（著作権者 M.Shimamura、2026年）。`LICENSE` ファイルを配置済み。
- 第三者コンポーネントは各ライセンスに従う（[THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)）。
- 第三者の音色データ・GPLコード（mucomDotNET / MDSound 等）は同梱していない。
  FMエンジンとルール辞書は独自実装。
