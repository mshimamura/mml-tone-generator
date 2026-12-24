import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REGRESSION_PATCH, renderNote } from '../src/core/fmCore';

// Harmonic ratio measurement: Hann window + DFT peak search within ±1.5%
// of each harmonic (detuned carriers shift peaks slightly off exact k*f0).
function harmonicRatios(samples: Float32Array, sampleRate: number, f0: number, t0: number, t1: number): number[] {
  const seg = samples.slice(Math.floor(t0 * sampleRate), Math.floor(t1 * sampleRate));
  const n = seg.length;
  const mag = (freq: number) => {
    let re = 0, im = 0;
    for (let i = 0; i < n; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
      const ph = (2 * Math.PI * freq * i) / sampleRate;
      re += seg[i] * w * Math.cos(ph);
      im -= seg[i] * w * Math.sin(ph);
    }
    return Math.hypot(re, im);
  };
  const amps: number[] = [];
  for (let k = 1; k <= 5; k++) {
    let best = 0;
    for (let f = f0 * k * 0.985; f <= f0 * k * 1.015; f += 1) best = Math.max(best, mag(f));
    amps.push(best);
  }
  return amps.map((a) => a / amps[0]);
}
function rms(samples: Float32Array, sampleRate: number, t0: number, t1: number): number {
  const seg = samples.slice(Math.floor(t0 * sampleRate), Math.floor(t1 * sampleRate));
  return Math.sqrt(seg.reduce((s, x) => s + x * x, 0) / seg.length);
}

// Reference (mml2vgm render of the same patch, E5): 2f≈0.03, 3f≈0.155,
// 4f≈0.03, 5f≈0.04 over the first ~0.23s; hold RMS decays to ~0.41.
function expectRegressionProfile(samples: Float32Array, sampleRate: number) {
  const h = harmonicRatios(samples, sampleRate, 659.255, 0, 0.23);
  console.log(`harmonics 2f=${h[1].toFixed(3)} 3f=${h[2].toFixed(3)} 4f=${h[3].toFixed(3)} 5f=${h[4].toFixed(3)}`);
  expect(h[1]).toBeGreaterThan(0.01); expect(h[1]).toBeLessThan(0.05);
  expect(h[2]).toBeGreaterThan(0.10); expect(h[2]).toBeLessThan(0.21);
  expect(h[3]).toBeGreaterThan(0.01); expect(h[3]).toBeLessThan(0.055);
  expect(h[4]).toBeGreaterThan(0.015); expect(h[4]).toBeLessThan(0.07);
  const ratio = rms(samples, sampleRate, 0.15, 0.2) / rms(samples, sampleRate, 0, 0.05);
  console.log(`hold RMS ratio=${ratio.toFixed(3)}`);
  expect(ratio).toBeGreaterThan(0.25);
  expect(ratio).toBeLessThan(0.65);
}

describe('FM core calibration', () => {
  it('regression patch E5 matches reference harmonic profile (TS core)', () => {
    const samples = renderNote(REGRESSION_PATCH, 76, 0.5, 48000);
    expectRegressionProfile(samples, 48000);
  });
  it('release decays quickly (RR7)', () => {
    const samples = renderNote(REGRESSION_PATCH, 76, 1.0, 48000, 0.3);
    const before = rms(samples, 48000, 0.25, 0.3);
    const after = rms(samples, 48000, 0.65, 0.75);
    expect(after / before).toBeLessThan(0.05);
  });
  it('AudioWorklet file renders the same profile', () => {
    const code = readFileSync(new URL('../public/fm-worklet.js', import.meta.url), 'utf8');
    let ProcessorClass: (new () => {
      port: { onmessage: ((e: { data: unknown }) => void) | null };
      process: (i: unknown, o: Float32Array[][]) => boolean;
    }) | null = null;
    const sandbox = {
      sampleRate: 48000,
      AudioWorkletProcessor: class { port = { onmessage: null as ((e: { data: unknown }) => void) | null }; },
      registerProcessor: (_name: string, cls: typeof ProcessorClass) => { ProcessorClass = cls; },
    };
    new Function('sampleRate', 'AudioWorkletProcessor', 'registerProcessor', code)(
      sandbox.sampleRate, sandbox.AudioWorkletProcessor, sandbox.registerProcessor);
    expect(ProcessorClass).not.toBeNull();
    const proc = new ProcessorClass!();
    proc.port.onmessage!({ data: { type: 'setVoice', voice: REGRESSION_PATCH } });
    proc.port.onmessage!({ data: { type: 'noteOn', key: 'test', midi: 76, velocity: 1 } });
    const total = 128 * 188;
    const out = new Float32Array(total);
    for (let pos = 0; pos < total; pos += 128) {
      const block = [new Float32Array(128), new Float32Array(128)];
      proc.process([], [block]);
      out.set(block[0], pos);
    }
    expectRegressionProfile(out, 48000);
  });
});
