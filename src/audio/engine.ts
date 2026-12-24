import type { Voice } from '../core/types';
import { renderNote } from '../core/fmCore';

// Audio engine: AudioWorklet phase-modulation FM when available,
// offline-rendered buffers (same FM core) as a fallback.
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private master: GainNode | null = null;
  private fallbackVoices = new Map<string, { src: AudioBufferSourceNode; gain: GainNode }>();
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
        const url = `${import.meta.env.BASE_URL}fm-worklet.js`;
        await this.ctx.audioWorklet.addModule(url);
        this.node = new AudioWorkletNode(this.ctx, 'mml-fm-processor', { numberOfOutputs: 1, outputChannelCount: [2] });
        this.node.connect(this.master);
        this.mode = 'worklet';
        if (this.voice) this.node.port.postMessage({ type: 'setVoice', voice: this.voice });
      } catch (e) {
        this.mode = 'fallback';
        this.error = `AudioWorkletを使えないため簡易再生に切り替えました: ${e instanceof Error ? e.message : String(e)}`;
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
    this.node?.port.postMessage({ type: 'setVoice', voice });
  }
  setMaster(value: number) {
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(value, this.ctx.currentTime, 0.02);
  }
  noteOn(key: string, midi: number, velocity: number) {
    if (!this.ctx || !this.voice) return;
    if (this.mode === 'worklet' && this.node) {
      this.node.port.postMessage({ type: 'noteOn', key, midi, velocity });
      return;
    }
    // fallback: render 6s with the same core, release via gain ramp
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
      this.node.port.postMessage({ type: 'noteOff', key });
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
    this.node?.port.postMessage({ type: 'allNotesOff' });
    for (const key of [...this.fallbackVoices.keys()]) this.noteOff(key);
  }
}
