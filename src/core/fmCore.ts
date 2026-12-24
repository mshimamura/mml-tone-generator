import type { Voice } from './types';
import { CARRIERS } from './generator';

// Original phase-modulation FM core (no third-party DSP code).
// Calibration constants are kept in one place. They were tuned against a
// reference render of the regression patch below through mml2vgm:
//   E5 harmonics 2f≈0.03, 3f≈0.155, 4f≈0.03, 5f≈0.04, hold RMS decaying.
// This is an approximation of the chip, not exact emulation.
export const CAL = {
  /** Modulation index at TL=0 (radians of phase deviation). */
  betaMax: 7.0,
  /** TL step size in dB. */
  tlDbPerStep: 0.75,
  /** SL step size in dB. */
  slDbPerStep: 3,
  /** DR/SR decay speed: dB/s = envBase * 2^(rate/4) (doubles every 4 steps). */
  envBase: 5.6,
  /** RR decay speed: dB/s = rrBase * 2^((rr-7)/2); RR7 ≈ 126 dB/s. */
  rrBase: 126,
  /** DT step in cents (mucom notation, max ±3 steps ≈ ±9 cents). */
  dtCentsPerStep: 3,
  /** Feedback gain at FB=4; doubles every 2 FB steps. */
  fbGainAt4: 1.0,
};
const DT_SIGN = [0, 1, 2, 3, 0, -1, -2, -3]; // mucom DT: 4 = -0, 5-7 negative

export interface FmNoteState {
  voice: Voice;
  freq: number;
  midi: number;
  velocity: number;
  phase: [number, number, number, number];
  envDb: [number, number, number, number];
  stage: ('attack' | 'decay' | 'sustain' | 'release' | 'done')[];
  prevOp1: number;
  released: boolean;
}
export function createNote(voice: Voice, midi: number, velocity = 0.9): FmNoteState {
  return {
    voice, midi, velocity,
    freq: 440 * Math.pow(2, (midi - 69) / 12),
    phase: [0, 0, 0, 0], envDb: [-60, -60, -60, -60],
    stage: ['attack', 'attack', 'attack', 'attack'],
    prevOp1: 0, released: false,
  };
}
export function releaseNote(note: FmNoteState) {
  note.released = true;
  note.stage = note.stage.map((s) => (s === 'done' ? s : 'release')) as FmNoteState['stage'];
}
function ksFactor(ks: number, midi: number) {
  return Math.pow(2, (ks * (midi - 72)) / 48);
}
function stepEnvelope(note: FmNoteState, i: number, sampleRate: number): number {
  const op = note.voice.ops[i];
  const ks = ksFactor(op.ks, note.midi);
  switch (note.stage[i]) {
    case 'attack': {
      const t = 0.002 * Math.pow(2, (31 - op.ar) / 2);
      note.envDb[i] += 60 / t / sampleRate;
      if (note.envDb[i] >= 0) { note.envDb[i] = 0; note.stage[i] = 'decay'; }
      break;
    }
    case 'decay': {
      note.envDb[i] -= (CAL.envBase * Math.pow(2, op.dr / 4) * ks) / sampleRate;
      if (note.envDb[i] <= -CAL.slDbPerStep * op.sl) note.stage[i] = 'sustain';
      break;
    }
    case 'sustain': {
      note.envDb[i] -= (CAL.envBase * Math.pow(2, op.sr / 4) * ks) / sampleRate;
      break;
    }
    case 'release': {
      note.envDb[i] -= (CAL.rrBase * Math.pow(2, (op.rr - 7) / 2)) / sampleRate;
      break;
    }
    case 'done': break;
  }
  if (note.envDb[i] <= -70) { note.envDb[i] = -70; note.stage[i] = 'done'; }
  return Math.pow(10, note.envDb[i] / 20);
}
/** Render one sample. Returns mono float, roughly -1..1 before master gain. */
export function renderSample(note: FmNoteState, sampleRate: number): number {
  const { voice } = note;
  const amps = [0, 1, 2, 3].map((i) => stepEnvelope(note, i, sampleRate));
  const beta = voice.ops.map((op, i) =>
    CAL.betaMax * Math.pow(10, (-op.tl * CAL.tlDbPerStep) / 20) * amps[i]);
  for (let i = 0; i < 4; i++) {
    const op = voice.ops[i];
    const ml = op.ml === 0 ? 0.5 : op.ml;
    const cents = DT_SIGN[op.dt] * CAL.dtCentsPerStep;
    note.phase[i] += (2 * Math.PI * note.freq * ml * Math.pow(2, cents / 1200)) / sampleRate;
    if (note.phase[i] > 1e6) note.phase[i] %= 2 * Math.PI;
  }
  const fbGain = voice.fb === 0 ? 0 : Math.min(2.2, CAL.fbGainAt4 * Math.pow(2, (voice.fb - 4) / 2));
  const v: number[] = [0, 0, 0, 0];
  v[0] = Math.sin(note.phase[0] + fbGain * amps[0] * note.prevOp1);
  note.prevOp1 = v[0];
  switch (voice.al) {
    case 0: v[1] = Math.sin(note.phase[1] + beta[0] * v[0]);
            v[2] = Math.sin(note.phase[2] + beta[1] * v[1]);
            v[3] = Math.sin(note.phase[3] + beta[2] * v[2]); break;
    case 1: v[1] = Math.sin(note.phase[1]);
            v[2] = Math.sin(note.phase[2] + beta[0] * v[0] + beta[1] * v[1]);
            v[3] = Math.sin(note.phase[3] + beta[2] * v[2]); break;
    case 2: v[1] = Math.sin(note.phase[1]);
            v[2] = Math.sin(note.phase[2] + beta[1] * v[1]);
            v[3] = Math.sin(note.phase[3] + beta[0] * v[0] + beta[2] * v[2]); break;
    case 3: v[1] = Math.sin(note.phase[1] + beta[0] * v[0]);
            v[2] = Math.sin(note.phase[2]);
            v[3] = Math.sin(note.phase[3] + beta[1] * v[1] + beta[2] * v[2]); break;
    case 4: v[1] = Math.sin(note.phase[1] + beta[0] * v[0]);
            v[2] = Math.sin(note.phase[2]);
            v[3] = Math.sin(note.phase[3] + beta[2] * v[2]); break;
    case 5: v[1] = Math.sin(note.phase[1] + beta[0] * v[0]);
            v[2] = Math.sin(note.phase[2] + beta[0] * v[0]);
            v[3] = Math.sin(note.phase[3] + beta[0] * v[0]); break;
    case 6: v[1] = Math.sin(note.phase[1] + beta[0] * v[0]);
            v[2] = Math.sin(note.phase[2]);
            v[3] = Math.sin(note.phase[3]); break;
    default: v[1] = Math.sin(note.phase[1]); v[2] = Math.sin(note.phase[2]); v[3] = Math.sin(note.phase[3]);
  }
  let out = 0;
  for (const i of CARRIERS[voice.al]) {
    out += Math.pow(10, (-voice.ops[i].tl * CAL.tlDbPerStep) / 20) * amps[i] * v[i];
  }
  return out * note.velocity * 0.5;
}
export function isFinished(note: FmNoteState): boolean {
  return note.stage.every((s) => s === 'done') ||
    (note.released && note.envDb.every((d) => d <= -60));
}
/** Offline render for tests / fallback playback. noteOffAt in seconds (optional). */
export function renderNote(voice: Voice, midi: number, seconds: number, sampleRate = 48000, noteOffAt?: number): Float32Array {
  const note = createNote(voice, midi, 1);
  const out = new Float32Array(Math.floor(seconds * sampleRate));
  for (let n = 0; n < out.length; n++) {
    if (noteOffAt !== undefined && n === Math.floor(noteOffAt * sampleRate)) releaseNote(note);
    out[n] = renderSample(note, sampleRate);
  }
  return out;
}
export const REGRESSION_PATCH: Voice = {
  name: '夕日の遊園地', fb: 4, al: 4,
  ops: [
    { ar: 31, dr: 16, sr: 5, rr: 7, sl: 4, tl: 23, ks: 2, ml: 2, dt: 2 },
    { ar: 31, dr: 10, sr: 4, rr: 7, sl: 3, tl: 3, ks: 1, ml: 1, dt: 3 },
    { ar: 31, dr: 20, sr: 7, rr: 7, sl: 6, tl: 31, ks: 2, ml: 3, dt: 6 },
    { ar: 31, dr: 12, sr: 5, rr: 7, sl: 4, tl: 9, ks: 1, ml: 1, dt: 7 },
  ],
};
