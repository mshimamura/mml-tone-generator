import type { Candidate, Intent, OperatorParams, UseCase, Voice } from './types';
import { clampVoice } from './types';

export const CARRIERS: Record<number, number[]> = {
  0: [3], 1: [3], 2: [3], 3: [3], 4: [1, 3], 5: [1, 2, 3], 6: [1, 2, 3], 7: [0, 1, 2, 3],
};
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const op = (ar: number, dr: number, sr: number, rr: number, sl: number, tl: number, ks: number, ml: number, dt: number): OperatorParams =>
  ({ ar, dr, sr, rr, sl, tl, ks, ml, dt });

const TEMPLATES: Record<UseCase, Voice> = {
  lead: { name: 'リード', fb: 3, al: 4, ops: [op(31, 14, 4, 8, 4, 26, 1, 2, 1), op(31, 10, 3, 8, 3, 3, 1, 1, 2), op(31, 16, 5, 8, 5, 34, 1, 3, 6), op(31, 11, 4, 8, 4, 9, 1, 1, 6)] },
  bass: { name: 'ベース', fb: 2, al: 6, ops: [op(31, 20, 8, 9, 8, 30, 0, 1, 0), op(31, 12, 5, 9, 5, 2, 0, 1, 0), op(31, 18, 8, 9, 8, 26, 0, 2, 0), op(31, 14, 6, 9, 6, 34, 0, 1, 0)] },
  pad: { name: 'パッド', fb: 2, al: 5, ops: [op(22, 10, 3, 6, 3, 30, 1, 2, 1), op(22, 8, 2, 6, 2, 4, 1, 1, 2), op(22, 8, 2, 6, 2, 8, 1, 1, 6), op(22, 9, 3, 6, 3, 18, 1, 2, 3)] },
  bell: { name: 'ベル', fb: 4, al: 4, ops: [op(31, 12, 6, 7, 6, 18, 2, 7, 1), op(31, 9, 5, 7, 5, 3, 2, 1, 0), op(31, 14, 7, 7, 7, 26, 2, 11, 6), op(31, 10, 6, 7, 6, 12, 2, 1, 7)] },
  arp: { name: 'アルペジオ', fb: 0, al: 7, ops: [op(31, 18, 9, 10, 7, 2, 1, 1, 0), op(31, 20, 10, 10, 8, 16, 1, 3, 0), op(31, 22, 11, 10, 9, 24, 1, 5, 0), op(31, 24, 12, 10, 10, 30, 1, 7, 0)] },
  brass: { name: 'ブラス', fb: 3, al: 3, ops: [op(26, 12, 4, 7, 4, 24, 1, 2, 1), op(26, 10, 4, 7, 4, 30, 1, 1, 2), op(26, 13, 5, 7, 5, 28, 1, 3, 6), op(26, 9, 3, 7, 3, 2, 1, 1, 1)] },
  piano: { name: 'ピアノ風', fb: 2, al: 4, ops: [op(31, 16, 7, 8, 6, 24, 2, 2, 1), op(31, 12, 6, 8, 5, 3, 2, 1, 2), op(31, 18, 8, 8, 7, 32, 2, 4, 6), op(31, 13, 7, 8, 6, 10, 2, 1, 6)] },
  guitar: { name: 'ギター風', fb: 3, al: 4, ops: [op(31, 20, 10, 9, 8, 22, 1, 2, 1), op(31, 16, 9, 9, 7, 3, 1, 1, 2), op(31, 22, 11, 9, 9, 30, 1, 3, 6), op(31, 17, 10, 9, 8, 9, 1, 1, 6)] },
  strings: { name: 'ストリングス', fb: 3, al: 5, ops: [op(20, 10, 3, 6, 3, 26, 1, 2, 1), op(20, 8, 2, 6, 2, 4, 1, 1, 3), op(20, 8, 2, 6, 2, 7, 1, 1, 7), op(20, 9, 3, 6, 3, 16, 1, 2, 2)] },
  se: { name: '効果音', fb: 6, al: 0, ops: [op(31, 18, 10, 10, 8, 14, 0, 7, 3), op(31, 16, 9, 10, 7, 20, 0, 5, 7), op(31, 14, 8, 10, 6, 24, 0, 3, 2), op(31, 12, 7, 10, 5, 2, 0, 1, 0)] },
};

function adjust(base: Voice, intent: Intent, variant: 0 | 1 | 2, rng: () => number): Voice {
  const v: Voice = JSON.parse(JSON.stringify(base)) as Voice;
  const carriers = CARRIERS[v.al];
  const mods = [0, 1, 2, 3].filter((i) => !carriers.includes(i));
  const bright = (intent.brightness - 50) / 50; // -1..1
  const metal = (intent.metallic - 30) / 70;
  const thick = (intent.thickness - 50) / 50;
  const variantModTl = variant === 1 ? -7 : variant === 2 ? 8 : 0;
  for (const i of mods) {
    v.ops[i].tl += Math.round(-bright * 13 - metal * 8 + intent.warmth * 5) + variantModTl;
    v.ops[i].tl += Math.round((rng() - 0.5) * 4);
  }
  for (const i of carriers) {
    v.ops[i].tl += Math.round(-thick * 3) + (variant === 1 ? -1 : variant === 2 ? 1 : 0);
  }
  v.fb += Math.round(bright * 1.5 + metal * 2.5 + thick * 0.8) + (variant === 1 ? 1 : variant === 2 ? -1 : 0);
  // attack: slider 0 (slow) .. 100 (instant). Template AR is the ceiling for slow-attack
  // templates (pad/strings); a high attack request can still sharpen them.
  const arFromSlider = Math.round(10 + (intent.attack / 100) * 21);
  for (const o of v.ops) o.ar = intent.attack >= 65 ? Math.max(o.ar, arFromSlider) : Math.min(o.ar, arFromSlider + 6);
  // sustain / decay on carriers, gentler on modulators
  const sus = intent.sustain / 100;
  for (let i = 0; i < 4; i++) {
    const o = v.ops[i];
    const isCarrier = carriers.includes(i);
    o.sl += Math.round((0.55 - sus) * (isCarrier ? 7 : 4) + intent.decay * (isCarrier ? 3 : 2) - 1);
    o.sr += Math.round((0.55 - sus) * (isCarrier ? 7 : 5) + intent.decay * 3 - 1.5);
    o.dr += Math.round(intent.decay * 6 - sus * 3);
    o.rr += Math.round((0.5 - sus) * 4);
  }
  // detune spread on carriers
  if (intent.detune > 0.45 && carriers.length >= 2) {
    v.ops[carriers[0]].dt = 3;
    v.ops[carriers[1]].dt = 7;
  } else if (intent.detune < 0.15) {
    for (const i of carriers) if (v.ops[i].dt === 7) v.ops[i].dt = 6;
  }
  if (variant === 2 && carriers.length >= 2) { v.ops[carriers[0]].dt = 3; v.ops[carriers[1]].dt = 7; }
  // square-wave request: odd-harmonic carriers
  if (intent.square > 0.5 && (intent.useCase === 'arp' || intent.useCase === 'lead')) {
    v.al = 7; v.fb = Math.min(v.fb, 1);
    const mls = [1, 3, 5, 7]; const tls = [2, 15, 23, 29];
    v.ops.forEach((o, i) => { o.ml = mls[i]; o.tl = tls[i] + Math.round(-bright * 4); });
  }
  return clampVoice(v);
}

export function generateCandidates(intent: Intent, seed: number, nameHint: string): Candidate[] {
  const base = TEMPLATES[intent.useCase];
  const labels = ['本命', '明るめ', '丸め'] as const;
  const notes = [
    'イメージに一番近い方向',
    'モジュレータを強めて明るく・派手に',
    'モジュレータを弱めて丸く・控えめに',
  ];
  const evidenceText = intent.evidence.length
    ? intent.evidence.map((e) => `「${e.term}」→${e.effect}`).join('、')
    : 'キーワードが見つからなかったため、用途とスライダーのみで生成';
  return labels.map((label, i) => {
    const rng = mulberry32(seed + i * 7919);
    const voice = adjust(base, intent, i as 0 | 1 | 2, rng);
    voice.name = nameHint || `${base.name}（${label}）`;
    return { voice, label, seed, reason: `${notes[i]}。根拠: ${evidenceText}` };
  });
}

export type Tweak = 'brighter' | 'rounder' | 'longer' | 'shorter' | 'thicker' | 'metallic' | 'mutate';
export function tweakVoice(voice: Voice, tweak: Tweak, seed: number): Voice {
  const v: Voice = JSON.parse(JSON.stringify(voice)) as Voice;
  const carriers = CARRIERS[v.al];
  const mods = [0, 1, 2, 3].filter((i) => !carriers.includes(i));
  const rng = mulberry32(seed);
  switch (tweak) {
    case 'brighter': mods.forEach((i) => (v.ops[i].tl -= 6)); v.fb += 1; break;
    case 'rounder': mods.forEach((i) => (v.ops[i].tl += 7)); v.fb -= 1; break;
    case 'longer': v.ops.forEach((o) => { o.sl -= 2; o.sr -= 3; o.dr -= 2; o.rr -= 1; }); break;
    case 'shorter': v.ops.forEach((o) => { o.sl += 2; o.sr += 3; o.dr += 2; o.rr += 1; }); break;
    case 'thicker': carriers.forEach((i) => (v.ops[i].tl -= 2)); v.fb += 1;
      if (carriers.length >= 2) { v.ops[carriers[0]].dt = 3; v.ops[carriers[1]].dt = 7; } break;
    case 'metallic': mods.forEach((i) => { v.ops[i].tl -= 4; if (v.ops[i].ml < 7) v.ops[i].ml += 2; }); v.fb += 1; break;
    case 'mutate':
      v.ops.forEach((o) => {
        o.tl += Math.round((rng() - 0.5) * 10);
        o.dr += Math.round((rng() - 0.5) * 6);
        o.sr += Math.round((rng() - 0.5) * 4);
        if (rng() < 0.25) o.dt = Math.floor(rng() * 8);
      });
      if (rng() < 0.4) v.fb += rng() < 0.5 ? -1 : 1;
      break;
  }
  return clampVoice(v);
}
