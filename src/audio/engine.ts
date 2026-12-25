import type { Voice } from '../core/types';
import { renderNote } from '../core/fmCore';
import { FM_CHANNELS, keyOffWrite, noteOnWrites, type RegWrite } from '../core/ym2608';

// Audio engine: ymfm YM2608 (OPNA) emulation in an AudioWorklet when
// available; offline-rendered buffers from the original approximate FM core
// (src/core/fmCore.ts) as a fallback.
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private master: GainNode | null = null;
  private fallbackVoices = new Map<string, { src: AudioBufferSourceNode; gain: GainNode }>();
  private channels = new Map<string, number>(); // key -> FM channel
  private channelAge: number[] = new Array(FM_CHANNELS).fill(0);
  private tick = 0;
  private voice: Voice | null = null;
  mode: 'worklet' | 'fallback' | 'unstarted' = 'unstarted';
  error: string | null = null;

  async ensureStarted(): Promise<boolean> {
    if (this.ctx) { await this.ctx.resume(); return true; }
    try {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp).connect(this.ctx.destination);
      try {
        const base = import.meta.env.BASE_URL;
        const compile = async (): Promise<WebAssembly.Module> => {
          // The WASM binary is served base64-encoded (ym2608.wasm.b64) so it
          // can live in the repository as text; decode before compiling.
          const res = await fetch(`${base}ym2608.wasm.b64`);
          if (!res.ok) throw new Error(`ym2608.wasm.b64: HTTP ${res.status}`);
          const b64 = (await res.text()).replace(/\s/g, '');
          const bin = atob(b64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          return WebAssembly.compile(bytes);
        };
        const [module] = await Promise.all([
          compile(),
          this.ctx.audioWorklet.addModule(`${base}ymfm-worklet.js`),
        ]);
        this.node = new AudioWorkletNode(this.ctx, 'ymfm-processor', {
          numberOfOutputs: 1,
          outputChannelCount: [2],
          processorOptions: { module },
        });
        this.node.connect(this.master);
        this.mode = 'worklet';
      } catch (e) {
        this.mode = 'fallback';
        this.error = `YM2608エミュレーションを使えないため簡易再生に切り替えました: ${e instanceof Error ? e.message : String(e)}`;
      }
      await this.ctx.resume();
      return true;
    } catch (e) {
      this.error = `音声を開始できませんでした: ${e instanceof Error ? e.message : String(e)}`;
      return false;
    }
  }
  setVoice(voice: Voice) {
    this.voice = voice;
  }
  setMaster(value: number) {
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(value, this.ctx.currentTime, 0.02);
  }
  private sendWrites(writes: RegWrite[]) {
    this.node?.port.postMessage({ type: 'writes', writes });
  }
  private allocateChannel(key: string): number {
    const existing = this.channels.get(key);
    if (existing !== undefined) return existing;
    const used = new Set(this.channels.values());
    let ch = -1;
    for (let i = 0; i < FM_CHANNELS; i++) if (!used.has(i)) { ch = i; break; }
    if (ch < 0) {
      // steal the oldest channel
      ch = this.channelAge.indexOf(Math.min(...this.channelAge));
      for (const [k, v] of this.channels) if (v === ch) this.channels.delete(k);
      this.sendWrites([keyOffWrite(ch)]);
    }
    this.channels.set(key, ch);
    this.channelAge[ch] = ++this.tick;
    return ch;
  }
  noteOn(key: string, midi: number, velocity: number) {
    if (!this.ctx || !this.voice) return;
    if (this.mode === 'worklet' && this.node) {
      const ch = this.allocateChannel(key);
      this.sendWrites(noteOnWrites(this.voice, ch, midi, velocity));
      return;
    }
    // fallback: render 6s with the approximate core, release via gain ramp
    const sr = this.ctx.sampleRate;
    const data = renderNote(this.voice, midi, 6, sr);
    const buf = this.ctx.createBuffer(1, data.length, sr);
    buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const gain = this.ctx.createGain(); gain.gain.value = velocity;
    src.connect(gain).connect(this.master!);
    src.start();
    this.fallbackVoices.set(key, { src, gain });
  }
  noteOff(key: string) {
    if (this.mode === 'worklet' && this.node) {
      const ch = this.channels.get(key);
      if (ch !== undefined) {
        this.sendWrites([keyOffWrite(ch)]);
        this.channels.delete(key);
      }
      return;
    }
    const v = this.fallbackVoices.get(key);
    if (v && this.ctx) {
      const t = this.ctx.currentTime;
      v.gain.gain.setTargetAtTime(0, t, 0.06);
      v.src.stop(t + 0.4);
      this.fallbackVoices.delete(key);
    }
  }
  allNotesOff() {
    if (this.mode === 'worklet' && this.node) {
      this.sendWrites(Array.from({ length: FM_CHANNELS }, (_, ch) => keyOffWrite(ch)));
      this.channels.clear();
    }
    for (const key of [...this.fallbackVoices.keys()]) this.noteOff(key);
  }
}
