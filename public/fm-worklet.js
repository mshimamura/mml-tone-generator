// AudioWorklet FM processor: original phase-modulation implementation.
// Mirrors src/core/fmCore.ts (same calibration constants); the harmonic-ratio
// regression test renders this file directly so the two cannot silently drift
// in calibration. Loaded relative to the page base (GitHub Pages subpath safe).
const CAL = {
  betaMax: 7.0, tlDbPerStep: 0.75, slDbPerStep: 3,
  envBase: 5.6, rrBase: 126, dtCentsPerStep: 3, fbGainAt4: 1.0,
};
const DT_SIGN = [0, 1, 2, 3, 0, -1, -2, -3];
const CARRIERS = { 0: [3], 1: [3], 2: [3], 3: [3], 4: [1, 3], 5: [1, 2, 3], 6: [1, 2, 3], 7: [0, 1, 2, 3] };

class FmVoice {
  constructor(voice, midi, velocity) {
    this.voice = voice; this.midi = midi; this.velocity = velocity;
    this.freq = 440 * Math.pow(2, (midi - 69) / 12);
    this.phase = [0, 0, 0, 0]; this.envDb = [-60, -60, -60, -60];
    this.stage = ['attack', 'attack', 'attack', 'attack'];
    this.prevOp1 = 0; this.released = false;
  }
  release() {
    this.released = true;
    this.stage = this.stage.map((s) => (s === 'done' ? s : 'release'));
  }
  get finished() {
    return this.stage.every((s) => s === 'done') ||
      (this.released && this.envDb.every((d) => d <= -60));
  }
  stepEnv(i) {
    const op = this.voice.ops[i];
    const ks = Math.pow(2, (op.ks * (this.midi - 72)) / 48);
    const stage = this.stage[i];
    if (stage === 'attack') {
      const t = 0.002 * Math.pow(2, (31 - op.ar) / 2);
      this.envDb[i] += 60 / t / sampleRate;
      if (this.envDb[i] >= 0) { this.envDb[i] = 0; this.stage[i] = 'decay'; }
    } else if (stage === 'decay') {
      this.envDb[i] -= (CAL.envBase * Math.pow(2, op.dr / 4) * ks) / sampleRate;
      if (this.envDb[i] <= -CAL.slDbPerStep * op.sl) this.stage[i] = 'sustain';
    } else if (stage === 'sustain') {
      this.envDb[i] -= (CAL.envBase * Math.pow(2, op.sr / 4) * ks) / sampleRate;
    } else if (stage === 'release') {
      this.envDb[i] -= (CAL.rrBase * Math.pow(2, (op.rr - 7) / 2)) / sampleRate;
    }
    if (this.envDb[i] <= -70) { this.envDb[i] = -70; this.stage[i] = 'done'; }
    return Math.pow(10, this.envDb[i] / 20);
  }
  render() {
    const voice = this.voice;
    const amps = [0, 1, 2, 3].map((i) => this.stepEnv(i));
    const beta = voice.ops.map((op, i) =>
      CAL.betaMax * Math.pow(10, (-op.tl * CAL.tlDbPerStep) / 20) * amps[i]);
    for (let i = 0; i < 4; i++) {
      const op = voice.ops[i];
      const ml = op.ml === 0 ? 0.5 : op.ml;
      const cents = DT_SIGN[op.dt] * CAL.dtCentsPerStep;
      this.phase[i] += (2 * Math.PI * this.freq * ml * Math.pow(2, cents / 1200)) / sampleRate;
      if (this.phase[i] > 1e6) this.phase[i] %= 2 * Math.PI;
    }
    const fbGain = voice.fb === 0 ? 0 : Math.min(2.2, CAL.fbGainAt4 * Math.pow(2, (voice.fb - 4) / 2));
    const v = [0, 0, 0, 0];
    v[0] = Math.sin(this.phase[0] + fbGain * amps[0] * this.prevOp1);
    this.prevOp1 = v[0];
    switch (voice.al) {
      case 0: v[1] = Math.sin(this.phase[1] + beta[0] * v[0]);
              v[2] = Math.sin(this.phase[2] + beta[1] * v[1]);
              v[3] = Math.sin(this.phase[3] + beta[2] * v[2]); break;
      case 1: v[1] = Math.sin(this.phase[1]);
              v[2] = Math.sin(this.phase[2] + beta[0] * v[0] + beta[1] * v[1]);
              v[3] = Math.sin(this.phase[3] + beta[2] * v[2]); break;
      case 2: v[1] = Math.sin(this.phase[1]);
              v[2] = Math.sin(this.phase[2] + beta[1] * v[1]);
              v[3] = Math.sin(this.phase[3] + beta[0] * v[0] + beta[2] * v[2]); break;
      case 3: v[1] = Math.sin(this.phase[1] + beta[0] * v[0]);
              v[2] = Math.sin(this.phase[2]);
              v[3] = Math.sin(this.phase[3] + beta[1] * v[1] + beta[2] * v[2]); break;
      case 4: v[1] = Math.sin(this.phase[1] + beta[0] * v[0]);
              v[2] = Math.sin(this.phase[2]);
              v[3] = Math.sin(this.phase[3] + beta[2] * v[2]); break;
      case 5: v[1] = Math.sin(this.phase[1] + beta[0] * v[0]);
              v[2] = Math.sin(this.phase[2] + beta[0] * v[0]);
              v[3] = Math.sin(this.phase[3] + beta[0] * v[0]); break;
      case 6: v[1] = Math.sin(this.phase[1] + beta[0] * v[0]);
              v[2] = Math.sin(this.phase[2]);
              v[3] = Math.sin(this.phase[3]); break;
      default: v[1] = Math.sin(this.phase[1]); v[2] = Math.sin(this.phase[2]); v[3] = Math.sin(this.phase[3]);
    }
    let out = 0;
    for (const i of CARRIERS[voice.al]) {
      out += Math.pow(10, (-voice.ops[i].tl * CAL.tlDbPerStep) / 20) * amps[i] * v[i];
    }
    return out * this.velocity * 0.5;
  }
}

class FmProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.voices = new Map(); // key -> FmVoice
    this.currentVoice = null;
    this.master = 0.8;
    this.port.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'setVoice') this.currentVoice = m.voice;
      else if (m.type === 'noteOn' && this.currentVoice) {
        this.voices.set(m.key, new FmVoice(this.currentVoice, m.midi, m.velocity));
      } else if (m.type === 'noteOff') {
        const v = this.voices.get(m.key);
        if (v) v.release();
      } else if (m.type === 'allNotesOff') {
        for (const v of this.voices.values()) v.release();
      } else if (m.type === 'setMaster') this.master = m.value;
    };
  }
  process(_inputs, outputs) {
    const out = outputs[0];
    const left = out[0];
    const right = out[1] || out[0];
    for (let n = 0; n < left.length; n++) {
      let s = 0;
      for (const v of this.voices.values()) s += v.render();
      s = Math.tanh(s * this.master);
      left[n] = s;
      if (right !== left) right[n] = s;
    }
    for (const [key, v] of this.voices) if (v.finished) this.voices.delete(key);
    return true;
  }
}
registerProcessor('mml-fm-processor', FmProcessor);
