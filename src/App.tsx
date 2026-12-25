import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Candidate, Intent, OperatorParams, UseCase, Voice } from './core/types';
import { OP_KEYS, PARAM_RANGES, USE_CASES, clampVoice } from './core/types';
import { parseIntent, type SliderValues } from './core/intent';
import { CARRIERS, generateCandidates, tweakVoice, type Tweak } from './core/generator';
import { exportJson, exportMucSnippet, exportMucVoice, importJson } from './core/exporter';
import { REGRESSION_PATCH } from './core/fmCore';
import { AudioEngine } from './audio/engine';
import { NoteRouter, QWERTY_MAP } from './input/noteRouter';

const EXAMPLES = [
  '丸くて少し金属感のあるリード、長く伸びる',
  '太いサブベース、アタック強め',
  'きらきらしたベル、減衰長め',
  '柔らかいパッド、ゆっくり立ち上がる',
  '矩形波っぽいアルペジオ',
  '一見楽しい雰囲気でありながら少し哀愁、物悲しさの漂うメロディの音色',
];
const PHRASES: Record<UseCase, { notes: [number, number][]; label: string }> = {
  // [midi offset from base, seconds]
  lead: { label: 'リード用フレーズ', notes: [[16, .22], [15, .22], [16, .22], [15, .22], [16, .22], [11, .22], [14, .22], [12, .44], [9, .6]] },
  bass: { label: 'ベース用リフ', notes: [[0, .18], [0, .18], [12, .18], [0, .18], [0, .18], [10, .18], [0, .18], [12, .36]] },
  pad: { label: 'パッド用コード', notes: [[0, 1.6], [4, 1.6], [7, 1.6], [11, 1.6]] },
  bell: { label: 'ベル用フレーズ', notes: [[12, .5], [16, .5], [19, .5], [24, 1.2]] },
  arp: { label: 'アルペジオ', notes: [[0, .14], [4, .14], [7, .14], [12, .14], [16, .14], [19, .14], [24, .14], [19, .28]] },
  brass: { label: 'ブラス用スタブ', notes: [[0, .3], [0, .3], [7, .3], [12, .7]] },
  piano: { label: 'ピアノ風フレーズ', notes: [[12, .4], [16, .4], [19, .4], [16, .8]] },
  guitar: { label: 'ギター風フレーズ', notes: [[0, .2], [4, .2], [7, .2], [12, .5]] },
  strings: { label: 'ストリングス用コード', notes: [[0, 1.8], [4, 1.8], [7, 1.8]] },
  se: { label: '効果音テスト', notes: [[24, .15], [19, .15], [12, .15], [0, .6]] },
};
interface SavedItem { id: string; name: string; image: string; voice: Voice; seed?: number; at: number }
const LS_FAV = 'mml-tone-generator:favorites';
const LS_HIST = 'mml-tone-generator:history';
function loadSaved(key: string): SavedItem[] {
  try {
    const raw = localStorage.getItem(key);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x) => x && x.voice && Array.isArray(x.voice.ops)) : [];
  } catch { return []; }
}
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export default function App() {
  const [image, setImage] = useState(EXAMPLES[0]);
  const [useCase, setUseCase] = useState<UseCase>('lead');
  const [sliders, setSliders] = useState<SliderValues>({ brightness: 55, thickness: 55, metallic: 35, attack: 75, sustain: 60 });
  const [seed, setSeed] = useState(20261224);
  const [intent, setIntent] = useState<Intent | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [selected, setSelected] = useState(0);
  const [voice, setVoice] = useState<Voice>(REGRESSION_PATCH);
  const [baseline, setBaseline] = useState<Voice>(REGRESSION_PATCH);
  const [undoStack, setUndoStack] = useState<Voice[]>([]);
  const [voiceNumber, setVoiceNumber] = useState(1);
  const [withComment, setWithComment] = useState(true);
  const [status, setStatus] = useState('イメージを入れて「生成」を押してください。鍵盤やQキーでもすぐ鳴ります。');
  const [octave, setOctave] = useState(4);
  const [activeNotes, setActiveNotes] = useState<Set<number>>(new Set());
  const [master, setMaster] = useState(0.9);
  const [favorites, setFavorites] = useState<SavedItem[]>(() => loadSaved(LS_FAV));
  const [history, setHistory] = useState<SavedItem[]>(() => loadSaved(LS_HIST));
  const [midiState, setMidiState] = useState<string>('未接続（「MIDIを有効化」で接続）');
  const [copyFallback, setCopyFallback] = useState<string | null>(null);
  const engineRef = useRef<AudioEngine | null>(null);
  const routerRef = useRef<NoteRouter | null>(null);
  const phraseTimers = useRef<number[]>([]);
  const voiceRef = useRef(voice);
  voiceRef.current = voice;

  const engine = () => (engineRef.current ??= new AudioEngine());
  const router = () => (routerRef.current ??= new NoteRouter({
    noteOn: (key, midi, vel) => { engine().noteOn(key, midi, vel); setActiveNotes(routerRef.current!.activeMidis()); },
    noteOff: (key) => { engine().noteOff(key); setActiveNotes(routerRef.current!.activeMidis()); },
  }));
  const ensureAudio = useCallback(async () => {
    const ok = await engine().ensureStarted();
    engine().setVoice(voiceRef.current);
    engine().setMaster(master);
    if (engine().error) setStatus(engine().error!);
    return ok;
  }, [master]);

  useEffect(() => { engine().setVoice(voice); }, [voice]);
  useEffect(() => { localStorage.setItem(LS_FAV, JSON.stringify(favorites)); }, [favorites]);
  useEffect(() => { localStorage.setItem(LS_HIST, JSON.stringify(history.slice(0, 30))); }, [history]);

  const applyVoice = useCallback((v: Voice, opts: { baseline?: boolean; pushUndo?: boolean } = {}) => {
    if (opts.pushUndo) setUndoStack((s) => [...s.slice(-30), voiceRef.current]);
    setVoice(clampVoice(v));
    if (opts.baseline) setBaseline(clampVoice(v));
  }, []);

  const generate = useCallback(async (newSeed?: number) => {
    const s = newSeed ?? seed;
    const parsed = parseIntent(image, useCase, sliders);
    const cands = generateCandidates(parsed, s, '');
    setIntent(parsed); setCandidates(cands); setSelected(0);
    applyVoice(cands[0].voice, { baseline: true, pushUndo: true });
    setHistory((h) => [{
      id: `${Date.now()}-${s}`, name: cands[0].voice.name, image,
      voice: cands[0].voice, seed: s, at: Date.now(),
    }, ...h].slice(0, 30));
    setStatus(parsed.matched
      ? `生成しました（seed ${s}）。候補を切り替えて聴き比べできます。`
      : 'キーワードが見つからなかったため、用途とスライダーのみで生成しました。「明るい」「金属的」「太い」などの言葉を足すと変わります。');
    await ensureAudio();
  }, [image, useCase, sliders, seed, applyVoice, ensureAudio]);

  // QWERTY + safety all-notes-off
  useEffect(() => {
    const isFormTarget = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
    };
    const down = async (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || isFormTarget(e.target)) return;
      if (e.code === 'KeyZ') { setOctave((o) => Math.max(1, o - 1)); return; }
      if (e.code === 'KeyX') { setOctave((o) => Math.min(7, o + 1)); return; }
      const off = QWERTY_MAP[e.code];
      if (off === undefined) return;
      e.preventDefault();
      await ensureAudio();
      router().noteOn('keyboard:qwerty', (octave + 1) * 12 + off, 0.9);
    };
    const up = (e: KeyboardEvent) => {
      const off = QWERTY_MAP[e.code];
      if (off === undefined) return;
      router().noteOff('keyboard:qwerty', (octave + 1) * 12 + off);
    };
    const offAll = () => router().allNotesOff();
    const vis = () => { if (document.visibilityState === 'hidden') offAll(); };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', offAll);
    document.addEventListener('visibilitychange', vis);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', offAll);
      document.removeEventListener('visibilitychange', vis);
      offAll();
    };
  }, [octave, ensureAudio]);

  const playPhrase = async () => {
    if (!(await ensureAudio())) return;
    stopPhrase();
    const base = useCase === 'bass' ? 36 : 60;
    let t = 0;
    const phrase = PHRASES[intent?.useCase ?? useCase];
    // pad/strings notes are a chord: same start time
    const chord = useCase === 'pad' || useCase === 'strings';
    for (const [off, dur] of phrase.notes) {
      const midi = base + off;
      const start = chord ? 0 : t;
      phraseTimers.current.push(window.setTimeout(() => router().noteOn('phrase', midi, 0.9), start * 1000));
      phraseTimers.current.push(window.setTimeout(() => router().noteOff('phrase', midi), (start + dur) * 1000));
      t += dur;
    }
    setStatus(`${phrase.label}を再生中`);
  };
  const stopPhrase = () => {
    phraseTimers.current.forEach(clearTimeout);
    phraseTimers.current = [];
    router().allNotesOff('phrase');
  };
  const holdNote = async () => {
    if (!(await ensureAudio())) return;
    const midi = useCase === 'bass' ? 36 : 64;
    router().noteOn('hold', midi, 0.9);
    window.setTimeout(() => router().noteOff('hold', midi), 2500);
  };

  const enableMidi = async () => {
    const nav = navigator as Navigator & { requestMIDIAccess?: (o: { sysex: boolean }) => Promise<MIDIAccess> };
    if (!nav.requestMIDIAccess) {
      setMidiState('このブラウザはWeb MIDI非対応です。QWERTY演奏（Q=C）を使ってください。');
      return;
    }
    try {
      const access = await nav.requestMIDIAccess({ sysex: false });
      const bind = () => {
        const names: string[] = [];
        access.inputs.forEach((input) => {
          names.push(input.name ?? input.id);
          input.onmidimessage = async (msg) => {
            if (!msg.data || msg.data.length < 3) return;
            const [st, note, vel] = [msg.data[0], msg.data[1], msg.data[2]];
            const cmd = st & 0xf0;
            if (cmd === 0x90 && vel > 0) { await ensureAudio(); router().noteOn(`midi:${input.id}`, note, vel / 127); }
            else if (cmd === 0x80 || (cmd === 0x90 && vel === 0)) router().noteOff(`midi:${input.id}`, note);
          };
        });
        setMidiState(names.length ? `接続中: ${names.join(', ')}` : 'MIDI機器が見つかりません。接続すると自動で認識します。');
      };
      access.onstatechange = (e) => {
        const port = e.port;
        if (port && port.type === 'input' && port.state === 'disconnected') router().allNotesOff(`midi:${port.id}`);
        bind();
      };
      bind();
    } catch {
      setMidiState('MIDIの許可が得られませんでした。QWERTY演奏（Q=C）を使ってください。');
    }
  };

  const mucText = useMemo(() => exportMucVoice(voice, voiceNumber, withComment, image), [voice, voiceNumber, withComment, image]);
  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyFallback(null);
      setStatus(`${label}をコピーしました。.muc の音色定義部へ貼り付けてください。`);
    } catch {
      setCopyFallback(text);
      setStatus('クリップボードへ書けなかったため、下のテキスト欄から手動でコピーしてください。');
    }
  };
  const downloadJson = () => {
    const blob = new Blob([exportJson(voice, seed, image)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${voice.name.replace(/[^\w\-ぁ-んァ-ヶ一-龠]/g, '_') || 'voice'}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const importFile = async (file: File) => {
    const result = importJson(await file.text());
    if (!result.ok) { setStatus(`読み込み失敗: ${result.error}`); return; }
    applyVoice(result.voice, { baseline: true, pushUndo: true });
    if (result.imageText) setImage(result.imageText);
    if (result.seed !== undefined) setSeed(result.seed);
    setStatus(`「${result.voice.name}」を読み込みました。`);
  };

  const changed = (path: string, value: number, baseValue: number) => value !== baseValue;
  const setParam = (opIndex: number, key: keyof OperatorParams, value: number) => {
    const v: Voice = JSON.parse(JSON.stringify(voice));
    v.ops[opIndex][key] = value;
    applyVoice(v);
  };
  const sliderRow = (label: string, key: keyof SliderValues) => (
    <label className="slider-row" key={key}>
      <span>{label}</span>
      <input type="range" min={0} max={100} value={sliders[key]}
        onChange={(e) => setSliders({ ...sliders, [key]: Number(e.target.value) })} />
      <output>{sliders[key]}</output>
    </label>
  );

  return (
    <main>
      <header>
        <h1>MML音色ジェネレータ</h1>
        <p>音色のイメージを日本語で書くと、YM2608 (OPNA) 4オペレータFMのパラメータ候補を作ります。
          その場で試聴して、mucomDotNET の <code>.muc</code> 音色定義としてコピペできます。</p>
        <p className="note">生成はルールベース（外部AI不使用）で、入力は端末内でのみ処理されます。
          試聴はymfmによるYM2608エミュレーションです（SSG・リズム・ADPCMは対象外）。</p>
      </header>

      <section aria-labelledby="gen-h">
        <h2 id="gen-h">1. イメージから生成</h2>
        <label className="field">
          <span>音色のイメージ（日本語）</span>
          <textarea value={image} maxLength={2000} rows={3}
            onChange={(e) => setImage(e.target.value)}
            placeholder="例: 丸くて少し金属感のあるリード、長く伸びる" />
        </label>
        <div className="chips" aria-label="例文">
          {EXAMPLES.map((ex) => (
            <button key={ex} type="button" className="chip" onClick={() => setImage(ex)}>{ex}</button>
          ))}
        </div>
        <div className="chips" role="group" aria-label="用途">
          {USE_CASES.map((u) => (
            <button key={u.id} type="button" className={useCase === u.id ? 'chip active' : 'chip'}
              aria-pressed={useCase === u.id} onClick={() => setUseCase(u.id)}>{u.label}</button>
          ))}
        </div>
        <div className="sliders">
          {sliderRow('明るさ', 'brightness')}
          {sliderRow('太さ', 'thickness')}
          {sliderRow('金属感', 'metallic')}
          {sliderRow('アタック', 'attack')}
          {sliderRow('持続', 'sustain')}
        </div>
        <div className="row">
          <button type="button" className="primary" onClick={() => generate()}>生成する</button>
          <label>seed <input type="number" value={seed} className="seed"
            onChange={(e) => setSeed(Number(e.target.value) || 0)} /></label>
          <button type="button" onClick={() => { const s = Math.floor(Math.random() * 1e9); setSeed(s); generate(s); }}>
            別のseedで生成</button>
        </div>
        {intent && (
          <div className="intent" aria-live="polite">
            <strong>解析結果:</strong> 用途={USE_CASES.find((u) => u.id === intent.useCase)?.label}
            {' '}明るさ{intent.brightness} 太さ{intent.thickness} 金属感{intent.metallic}
            {' '}アタック{intent.attack} 持続{intent.sustain}
            {intent.evidence.length > 0 && (
              <ul>{intent.evidence.map((e, i) => <li key={i}>「{e.term}」→ {e.effect}</li>)}</ul>
            )}
          </div>
        )}
        {candidates.length > 0 && (
          <div className="candidates" role="group" aria-label="候補">
            {candidates.map((c, i) => (
              <button key={c.label} type="button" className={selected === i ? 'candidate active' : 'candidate'}
                aria-pressed={selected === i}
                onClick={async () => { setSelected(i); applyVoice(c.voice, { baseline: true }); await ensureAudio(); }}>
                <strong>{c.label}</strong>
                <span>FB{c.voice.fb} AL{c.voice.al}</span>
                <small>{c.reason}</small>
              </button>
            ))}
          </div>
        )}
        <div className="row wrap" aria-label="微調整">
          {([['brighter', 'もっと明るく'], ['rounder', 'もっと丸く'], ['longer', '減衰を長く'],
             ['shorter', '減衰を短く'], ['thicker', 'もっと太く'], ['metallic', 'もっと金属的に'],
             ['mutate', 'ランダム変異']] as [Tweak, string][]).map(([t, label]) => (
            <button key={t} type="button" onClick={async () => {
              const s = Math.floor(Math.random() * 1e9);
              applyVoice(tweakVoice(voice, t, s), { pushUndo: true });
              setStatus(`${label}（変異seed ${s}）`);
              await ensureAudio();
            }}>{label}</button>
          ))}
        </div>
      </section>

      <section aria-labelledby="play-h">
        <h2 id="play-h">2. 試聴・演奏</h2>
        <p className="note">PCキーボード: Q=C, 2=C#, W=D, 3=D#, E=E, R=F, 5=F#, T=G, 6=G#, Y=A, 7=A#, U=B, I=次のC。
          Z/Xでオクターブ移動（現在 C{octave}）。入力欄にフォーカス中は演奏キーになりません。</p>
        <div className="row wrap">
          <button type="button" onClick={playPhrase}>用途別フレーズ試聴</button>
          <button type="button" onClick={stopPhrase}>停止</button>
          <button type="button" onClick={holdNote}>長音ホールド</button>
          <button type="button" onClick={enableMidi}>MIDIを有効化</button>
          <span aria-live="polite">{midiState}</span>
          <label>音量 <input type="range" min={0} max={100} value={Math.round(master * 100)}
            onChange={(e) => { const v = Number(e.target.value) / 100; setMaster(v); engine().setMaster(v); }} /></label>
        </div>
        <div className="keyboard" role="group" aria-label="画面鍵盤">
          {Array.from({ length: 25 }, (_, i) => {
            const midi = (octave + 1) * 12 + i;
            const black = [1, 3, 6, 8, 10].includes(i % 12);
            return (
              <button key={midi} type="button"
                className={`key${black ? ' black' : ''}${activeNotes.has(midi) ? ' active' : ''}`}
                aria-label={`${NOTE_NAMES[i % 12]}${octave + Math.floor(i / 12)}`}
                onPointerDown={async (e) => { e.preventDefault(); await ensureAudio(); router().noteOn('screen', midi, 0.9); }}
                onPointerUp={() => router().noteOff('screen', midi)}
                onPointerLeave={() => router().noteOff('screen', midi)}
                onPointerCancel={() => router().noteOff('screen', midi)}>
                {i % 12 === 0 ? `C${octave + Math.floor(i / 12)}` : ''}
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="edit-h">
        <h2 id="edit-h">3. パラメータ編集</h2>
        <div className="row wrap">
          <label>音色名 <input value={voice.name} maxLength={80}
            onChange={(e) => applyVoice({ ...voice, name: e.target.value })} /></label>
          <label className={changed('fb', voice.fb, baseline.fb) ? 'changed' : ''}>
            FB (0-7) <input type="number" min={0} max={7} value={voice.fb}
              onChange={(e) => applyVoice({ ...voice, fb: Number(e.target.value) })} /></label>
          <label className={changed('al', voice.al, baseline.al) ? 'changed' : ''}>
            AL (0-7) <input type="number" min={0} max={7} value={voice.al}
              onChange={(e) => applyVoice({ ...voice, al: Number(e.target.value) })} /></label>
          <button type="button" disabled={undoStack.length === 0} onClick={() => {
            const prev = undoStack[undoStack.length - 1];
            setUndoStack(undoStack.slice(0, -1)); setVoice(prev);
          }}>Undo</button>
          <button type="button" onClick={() => { applyVoice(baseline, { pushUndo: true }); }}>Reset（生成直後へ）</button>
        </div>
        <AlgorithmDiagram al={voice.al} fb={voice.fb} />
        <div className="ops">
          {voice.ops.map((opParams, i) => (
            <fieldset key={i}>
              <legend>OP{i + 1}{CARRIERS[voice.al].includes(i) ? '（キャリア）' : '（モジュレータ）'}</legend>
              {OP_KEYS.map((k) => {
                const [lo, hi] = PARAM_RANGES[k];
                const isChanged = changed(k, opParams[k], baseline.ops[i][k]);
                return (
                  <label key={k} className={isChanged ? 'param changed' : 'param'}>
                    <span>{k.toUpperCase()} <small>{lo}-{hi}</small>{isChanged ? ' *' : ''}</span>
                    <input type="range" min={lo} max={hi} value={opParams[k]}
                      aria-label={`OP${i + 1} ${k.toUpperCase()}`}
                      onChange={(e) => setParam(i, k, Number(e.target.value))} />
                    <input type="number" min={lo} max={hi} value={opParams[k]}
                      aria-label={`OP${i + 1} ${k.toUpperCase()} 数値`}
                      onChange={(e) => setParam(i, k, Number(e.target.value))} />
                  </label>
                );
              })}
            </fieldset>
          ))}
        </div>
        <p className="note">* は生成直後から変更したパラメータです。TLは小さいほど大きく、DTは4が-0、5-7が負方向（mucom表記）です。</p>
      </section>

      <section aria-labelledby="out-h">
        <h2 id="out-h">4. コピー・保存</h2>
        <div className="row wrap">
          <label>音色番号 <input type="number" min={1} max={255} value={voiceNumber} className="seed"
            onChange={(e) => setVoiceNumber(Math.min(255, Math.max(1, Number(e.target.value) || 1)))} /></label>
          <label><input type="checkbox" checked={withComment}
            onChange={(e) => setWithComment(e.target.checked)} /> コメント行を付ける</label>
        </div>
        <pre className="preview" aria-label="音色定義プレビュー">{mucText}</pre>
        <div className="row wrap">
          <button type="button" className="primary" onClick={() => copyText(mucText, '音色定義')}>音色定義をコピー</button>
          <button type="button" onClick={() => copyText(exportMucSnippet(voice, voiceNumber, withComment, image), '音色定義＋サンプルMML')}>
            音色定義＋サンプルMMLをコピー</button>
          <button type="button" onClick={downloadJson}>JSONを保存</button>
          <label className="file-label">JSONを読み込む
            <input type="file" accept="application/json,.json" hidden
              onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ''; }} />
          </label>
          <button type="button" onClick={() => {
            setFavorites((f) => [{ id: `${Date.now()}`, name: voice.name, image, voice, seed, at: Date.now() }, ...f]);
            setStatus(`「${voice.name}」をお気に入りに保存しました（この端末のlocalStorage）。`);
          }}>お気に入りに保存</button>
        </div>
        {copyFallback !== null && (
          <label className="field"><span>手動コピー用テキスト</span>
            <textarea readOnly rows={8} value={copyFallback} onFocus={(e) => e.target.select()} /></label>
        )}
        <SavedList title="お気に入り" items={favorites}
          onLoad={(item) => { applyVoice(item.voice, { baseline: true, pushUndo: true }); setImage(item.image); }}
          onDelete={(id) => setFavorites((f) => f.filter((x) => x.id !== id))} />
        <SavedList title="生成履歴" items={history}
          onLoad={(item) => { applyVoice(item.voice, { baseline: true, pushUndo: true }); setImage(item.image); if (item.seed) setSeed(item.seed); }}
          onDelete={(id) => setHistory((h) => h.filter((x) => x.id !== id))} />
        <div className="row">
          <span>初期プリセット:</span>
          <button type="button" onClick={() => {
            applyVoice(REGRESSION_PATCH, { baseline: true, pushUndo: true });
            setImage('一見楽しい雰囲気でありながら少し哀愁、物悲しさの漂うメロディの音色');
          }}>夕日の遊園地（FB4 AL4）</button>
        </div>
      </section>

      <p className="status" role="status" aria-live="polite">{status}</p>
      <footer>
        <p>対象: YM2608 (OPNA) / mucomDotNET の .muc 音色定義。試聴エンジンは ymfm (BSD-3-Clause) のYM2608コアをWebAssembly化したものです。
          お気に入り・履歴はこの端末のlocalStorageにのみ保存されます。</p>
      </footer>
    </main>
  );
}

function SavedList({ title, items, onLoad, onDelete }: {
  title: string; items: SavedItem[];
  onLoad: (item: SavedItem) => void; onDelete: (id: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div>
      <h3>{title}</h3>
      <ul className="saved">
        {items.map((item) => (
          <li key={item.id}>
            <button type="button" onClick={() => onLoad(item)}>{item.name}</button>
            <span>{item.image.slice(0, 40)}</span>
            <button type="button" aria-label={`${item.name}を削除`} onClick={() => onDelete(item.id)}>削除</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const AL_TEXT: Record<number, string> = {
  0: 'OP1 → OP2 → OP3 → OP4（直列）',
  1: '(OP1 + OP2) → OP3 → OP4',
  2: 'OP1 と (OP2 → OP3) が OP4 を変調',
  3: '(OP1 → OP2) と OP3 が OP4 を変調',
  4: 'OP1 → OP2、OP3 → OP4（キャリア2つ）',
  5: 'OP1 が OP2・OP3・OP4 を変調（キャリア3つ）',
  6: 'OP1 → OP2、OP3・OP4 は素のキャリア',
  7: '全オペレータがキャリア（加算合成）',
};
function AlgorithmDiagram({ al, fb }: { al: number; fb: number }) {
  const carriers = CARRIERS[al];
  return (
    <div className="al-diagram" aria-label={`アルゴリズム${al}の結線`}>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className={carriers.includes(i) ? 'op-box carrier' : 'op-box'}>
          OP{i + 1}{i === 0 && fb > 0 ? ` (FB${fb})` : ''}{carriers.includes(i) ? ' → 出力' : ''}
        </span>
      ))}
      <span className="al-text">AL{al}: {AL_TEXT[al]}</span>
    </div>
  );
}
