# ARCHITECTURE.md — システム構成

## 1. 全体構成

```text
React UI
 ├─ Text Prompt Editor
 ├─ Sound Intent Inspector
 ├─ Candidate / Parameter Editor
 ├─ Keyboard & MIDI Input
 ├─ Preview Controls
 └─ Export / JSON Save
       │
       ▼
Application Core (TypeScript)
 ├─ Intent Parser (rules, lexicon)
 ├─ Candidate Generator
 ├─ Chip Adapter: OPN/OPNA
 ├─ Validation & Schema Migration
 └─ MUCOM88 Exporter (versioned)
       │
       ├──────────────► Audio Engine Interface
       │                    │
       │                    ▼
       │                AudioWorklet
       │                FM synthesis core
       │
       └──────────────► Clipboard / JSON download

Optional future:
 Browser-local ML model (Transformers.js or equivalent)
       └─ proposes/enriches Sound Intent; deterministic core validates output
```

GitHub Pagesは静的ファイル配信に限定し、サーバーAPI・秘密鍵・アカウントDBを前提としない。

## 2. 推奨技術

| 領域 | 提案 | 理由・注意 |
|---|---|---|
| UI | React + TypeScript | 型安全な状態・編集UI |
| Build | Vite | 静的ビルドとGitHub Pagesへの配置 |
| Audio | Web Audio API + AudioWorklet | 音声処理を専用スレッドへ分離 |
| MIDI | Web MIDI API | 対応ブラウザのみ。機能検出が必須 |
| State | React state / reducer | 初期は追加状態管理ライブラリ不要 |
| Validation | Zod等を候補 | JSON境界で厳密検証。採用時はライセンス記録 |
| Tests | Vitest + Playwright候補 | ロジックとブラウザ操作の分離 |
| Deploy | GitHub Pages + GitHub Actions | 静的成果物を公開 |

ライブラリ選定は実装開始時点でバージョン・ライセンスを再確認する。

## 3. モジュール境界

```text
src/
  app/
  features/
    prompt/
    intent/
    voice-editor/
    audition/
    export/
  core/
    intent/
    generator/
    validation/
    schema/
  chips/
    opn/
      profiles/
      mapper/
      voice/
  audio/
    engine-interface.ts
    worklet/
    fm-core/
  input/
    keyboard/
    midi/
    note-router/
  exporters/
    mucom/
      profiles/
  tests/
```

### 3.1 IntentParser
入力テキストからSound Intentを作る純粋関数として設計する。UIやAudioContextに依存させない。

```ts
parseIntent(text: string): IntentParseResult
```

辞書語彙、否定語、程度語、対比表現（「明るいが耳に痛くない」等）を段階的に扱う。初期版では解析の説明可能性を優先し、未知語を無理に分類しない。

### 3.2 CandidateGenerator
Sound Intentとseedから候補集合を作る。

```ts
generateCandidates(
  intent: SoundIntent,
  target: ChipProfile,
  options: { count: number; seed: number }
): OPNVoice[]
```

候補差はアルゴリズム、キャリア構成、変調量、包絡の方向性を組み合わせて作る。値域クランプだけでなく、音色として意味のある制約を検証する。

### 3.3 Chip Adapter
音源非依存の特徴量を、対象チップのパラメータに変換する。チップ固有機能はProfileに閉じ込める。YM2203とYM2608等の違いを曖昧にした共通パラメータを出力しない。

### 3.4 Audio Engine
UIから音源固有レジスタを直接触らず、共通APIを経由する。

```ts
interface AudioEngine {
  setVoice(voice: OPNVoice): void;
  noteOn(sourceId: string, note: number, velocity: number): void;
  noteOff(sourceId: string, note: number): void;
  allNotesOff(sourceId?: string): void;
  dispose(): void;
}
```

AudioWorkletはメインスレッドからメッセージを受け取り、音声処理を行う。メッセージ頻度が高い場合はまとめて送る。パラメータ更新時にクリックノイズが出ないよう、必要に応じて短い補間を行う。

**重要:** 初期のFMエンジンは独自実装として仕様化するか、既存実装を採用する前にコード・データ・バイナリのライセンスを確認する。mucomDotNET/MDSoundを単純にブラウザへ移植できると仮定しない。

## 4. 入力イベント設計

### 4.1 Note Router
QWERTYとMIDIを共通のNote Routerへ接続する。入力元IDをノート状態のキーに含める。

```ts
type InputSourceId = `keyboard:${string}` | `midi:${string}`;

interface ActiveNote {
  sourceId: InputSourceId;
  note: number;
  velocity: number;
}
```

同じMIDIノート番号をQWERTYとMIDIの双方が押している場合、片方のNote Offが他方の音を止めない。入力元ごとの参照数または集合で管理する。

### 4.2 QWERTY
- `KeyboardEvent.code`を利用。
- `keydown`の`repeat`を無視。
- 対応キーを押した時だけnoteOn、離した時にnoteOff。
- `input`, `textarea`, `select`, contenteditable要素にフォーカス中は演奏入力を無効化。
- `window.blur`、`document.visibilitychange`でallNotesOff。
- Reactの再レンダーやイベント登録解除時にも解放処理を行う。

### 4.3 MIDI
- APIの存在確認後、ユーザー操作でアクセスを要求。
- SysEx権限を要求しない。
- 各MIDI Inputの`midimessage`を購読。
- Note On/Offを解析。velocity=0のNote OnもNote Off扱い。
- `statechange`で接続/切断を検知。
- 切断時に当該ポートの全ノートを解放。
- 権限拒否・未対応・未接続は明確な状態表示にし、QWERTYは常時利用可能とする。

## 5. データ永続化

- 初期版ではユーザーが明示的にJSONを書き出す方式を基本とする。
- localStorage/IndexedDBは任意の利便機能であり、必須保存先にしない。
- JSONには`schemaVersion`, `generatorVersion`, `chipProfile`, `compilerProfile`を含める。
- 読み込み時はサイズ上限・JSON parse・schema validationを行う。
- 将来のスキーマ変更ではmigration関数を用意する。

## 6. Exporter

Exporterは音色モデルから独立させる。

```ts
interface VoiceExporter {
  id: string;
  targetCompiler: string;
  exportVoice(voice: OPNVoice): ExportResult;
  exportMmlSnippet(voice: OPNVoice, options: ExportOptions): ExportResult;
}
```

対象MUCOM88のバージョンごとにプロファイルを用意する。出力構文は一次資料または実コンパイルで検証する。Exporter単体テストに加えて、実コンパイラによるfixtureテストをCIまたは手動リリース手順に組み込む。

## 7. AI導入の段階

1. ルール辞書でSound Intentを生成。
2. 解析結果の編集UIと候補生成を整備。
3. 必要性が確認できたら、ブラウザ内モデルを追加検討。
4. ML出力はSound Intent候補として扱い、範囲検証・説明・決定論的変換を通す。
5. 外部APIを使う場合はGitHub PagesにAPIキーを置かず、別途バックエンドと費用・プライバシー設計を行う。

## 8. セキュリティ・プライバシー
- 入力文章は初期版では端末内処理とし、外部送信しない。
- HTMLとして入力文字列を描画せず、Reactの通常テキスト表示を使う。
- JSON読み込みはスキーマ検証し、任意コードとして実行しない。
- 依存関係をロックファイルで固定し、脆弱性更新を行う。
- モデルを導入する場合は取得元、ハッシュ、ライセンス、更新手順を記録。
- クリップボード利用が拒否された場合に手動コピー可能なテキスト領域を表示。
