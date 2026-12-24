# IMPLEMENTATION_PLAN.md — 実装タスク一覧

## Phase 0: 技術・権利の確定
- [ ] 最初に対応するOPN/OPNAチップProfileを1つ選ぶ
- [ ] 対象MUCOM88実装・バージョンを固定する
- [ ] 音色定義構文を一次資料と実コンパイルで確認
- [ ] FM試聴エンジンの独自実装/既存コード利用を決定
- [ ] 依存候補のライセンス一覧を作る
- [ ] GitHub Pagesのbase pathとデプロイ構成を決定

**完了条件:** チップProfileとMML出力対象が明文化され、権利未確認素材を配布しない方針が確定。

## Phase 1: アプリ骨格・音色データ
- [ ] Vite + React + TypeScriptプロジェクト作成
- [ ] GitHub Pages向けbuild/base設定
- [ ] Sound IntentとOPNVoiceの型定義
- [ ] チップProfileごとの値域定義
- [ ] JSON schema validation
- [ ] JSON export/import
- [ ] パラメータ編集UI
- [ ] Undo/Reset
- [ ] Unit test基盤

**完了条件:** 音色データを作成・編集・保存・再読込できる。

## Phase 2: 文章解析と候補生成
- [ ] 日本語キーワード辞書
- [ ] 否定語・程度語・対比語の処理
- [ ] Sound Intent解析器
- [ ] 解析根拠の表示
- [ ] 解析結果の手動調整
- [ ] OPN Adapter
- [ ] 候補生成とseed管理
- [ ] 候補比較UI
- [ ] 既知の入力例に対する回帰テスト

**完了条件:** 代表的な文章から再現可能な候補を複数生成できる。

## Phase 3: 音声エンジンと演奏入力
- [ ] AudioEngine interface
- [ ] AudioWorkletの起動・停止
- [ ] FMコアの最小発音
- [ ] 4オペレーター接続/アルゴリズム
- [ ] エンベロープとノートオフ
- [ ] 音程・音量・velocity対応
- [ ] QWERTY keydown/keyup
- [ ] QWERTYのQ=C、W=D配列
- [ ] repeat抑止・入力欄フォーカス除外
- [ ] blur/visibilitychange時all-notes-off
- [ ] sourceId付きNote Router
- [ ] Web MIDI API機能検出・permission
- [ ] MIDI Note On/Off・velocity
- [ ] MIDI hotplug/disconnect処理
- [ ] 非対応時のQWERTY fallback
- [ ] 単音/音階試聴UI
- [ ] 長時間発音・残留ノート・レイテンシ試験

**完了条件:** QWERTYで演奏でき、対応環境ではMIDIでも演奏でき、ノート残留がない。

## Phase 4: MUCOM88 Exporter
- [ ] 対象バージョンの音色構文を確認
- [ ] Exporter Profile定義
- [ ] 音色定義出力
- [ ] サンプルMML出力
- [ ] プレビューUI
- [ ] Clipboard APIと手動コピーfallback
- [ ] 実コンパイラfixtureテスト
- [ ] 既知の音色で発音比較
- [ ] 検証済み/未検証の表示

**完了条件:** 出力を対象MUCOM88実装でコンパイルできる。記法を推測したままリリースしない。

## Phase 5: 品質・公開
- [ ] キーボード操作とアクセシビリティ確認
- [ ] Chrome/Edge等のブラウザ試験
- [ ] Web MIDI非対応ブラウザ試験
- [ ] 低スペック端末で負荷測定
- [ ] セキュリティ・依存関係監査
- [ ] LICENSE/NOTICE/THIRD_PARTY_LICENSES整備
- [ ] READMEと利用方法
- [ ] GitHub Actionsでbuild/test/deploy
- [ ] GitHub Pagesで公開
- [ ] バグ報告テンプレート

**完了条件:** 初期リリースの受け入れ条件を満たし、制限事項と権利情報を公開している。

## Phase 6: 将来拡張
- [ ] Transformers.js等のブラウザ内モデル評価
- [ ] モデル重みライセンス・サイズ・メモリ評価
- [ ] ML解析結果をSound Intentへ統合
- [ ] 追加音源アダプタ（例: YM2151等）の検討
- [ ] MMLフレーズによる試聴
- [ ] 変更箇所だけの再生成
- [ ] ユーザー投稿・共有（別途規約/サーバー設計）
