// Core data model: YM2608 (OPNA) 4-operator FM voice in mucomDotNET notation.
export interface OperatorParams {
  ar: number; dr: number; sr: number; rr: number;
  sl: number; tl: number; ks: number; ml: number; dt: number;
}
export interface Voice {
  name: string;
  fb: number; // 0-7
  al: number; // 0-7
  ops: [OperatorParams, OperatorParams, OperatorParams, OperatorParams];
}
export const PARAM_RANGES: Record<keyof OperatorParams, [number, number]> = {
  ar: [0, 31], dr: [0, 31], sr: [0, 31], rr: [0, 15],
  sl: [0, 15], tl: [0, 127], ks: [0, 3], ml: [0, 15], dt: [0, 7],
};
export const OP_KEYS = Object.keys(PARAM_RANGES) as (keyof OperatorParams)[];
export function clampVoice(v: Voice): Voice {
  const c = (x: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, Math.round(x)));
  return {
    name: v.name, fb: c(v.fb, [0, 7]), al: c(v.al, [0, 7]),
    ops: v.ops.map((op) => {
      const o = {} as OperatorParams;
      for (const k of OP_KEYS) o[k] = c(op[k], PARAM_RANGES[k]);
      return o;
    }) as Voice['ops'],
  };
}
export function validateVoice(v: unknown): { ok: true; voice: Voice } | { ok: false; error: string } {
  if (typeof v !== 'object' || v === null) return { ok: false, error: '音色データがオブジェクトではありません' };
  const o = v as Record<string, unknown>;
  const intIn = (x: unknown, lo: number, hi: number) =>
    typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi;
  if (!intIn(o.fb, 0, 7)) return { ok: false, error: 'FB は 0-7 の整数が必要です' };
  if (!intIn(o.al, 0, 7)) return { ok: false, error: 'AL は 0-7 の整数が必要です' };
  if (!Array.isArray(o.ops) || o.ops.length !== 4) return { ok: false, error: 'オペレータは4つ必要です' };
  const ops: OperatorParams[] = [];
  for (let i = 0; i < 4; i++) {
    const raw = o.ops[i] as Record<string, unknown>;
    if (typeof raw !== 'object' || raw === null) return { ok: false, error: `OP${i + 1} が不正です` };
    const op = {} as OperatorParams;
    for (const k of OP_KEYS) {
      const [lo, hi] = PARAM_RANGES[k];
      if (!intIn(raw[k], lo, hi)) return { ok: false, error: `OP${i + 1}.${k.toUpperCase()} は ${lo}-${hi} の整数が必要です` };
      op[k] = raw[k] as number;
    }
    ops.push(op);
  }
  return {
    ok: true,
    voice: {
      name: typeof o.name === 'string' ? o.name.slice(0, 80) : '無題の音色',
      fb: o.fb as number, al: o.al as number,
      ops: ops as Voice['ops'],
    },
  };
}
export type UseCase = 'lead' | 'bass' | 'pad' | 'bell' | 'arp' | 'brass' | 'piano' | 'guitar' | 'strings' | 'se';
export const USE_CASES: { id: UseCase; label: string }[] = [
  { id: 'lead', label: 'リード' }, { id: 'bass', label: 'ベース' },
  { id: 'pad', label: 'パッド' }, { id: 'bell', label: 'ベル' },
  { id: 'arp', label: 'アルペジオ' }, { id: 'brass', label: 'ブラス' },
  { id: 'piano', label: 'ピアノ風' }, { id: 'guitar', label: 'ギター風' },
  { id: 'strings', label: 'ストリングス' }, { id: 'se', label: '効果音' },
];
export interface Intent {
  useCase: UseCase;
  brightness: number; thickness: number; metallic: number;
  attack: number; sustain: number; // 0-100 sliders
  warmth: number; decay: number; detune: number; square: number; // 0-1 derived
  evidence: { term: string; feature: string; effect: string }[];
  matched: boolean;
}
export interface Candidate {
  voice: Voice; label: string; reason: string; seed: number;
}
