import { describe, expect, it } from 'vitest';
import { parseIntent } from '../src/core/intent';
import { generateCandidates, tweakVoice } from '../src/core/generator';
import { exportJson, exportMucSnippet, exportMucVoice, importJson } from '../src/core/exporter';
import { REGRESSION_PATCH } from '../src/core/fmCore';
import { PARAM_RANGES, OP_KEYS } from '../src/core/types';
import { NoteRouter } from '../src/input/noteRouter';

const sliders = { brightness: 55, thickness: 55, metallic: 35, attack: 75, sustain: 60 };

describe('IntentParser', () => {
  it('parses Japanese keywords with evidence', () => {
    const intent = parseIntent('丸くて少し金属感のあるリード、長く伸びる', 'lead', sliders);
    expect(intent.matched).toBe(true);
    expect(intent.useCase).toBe('lead');
    expect(intent.metallic).toBeGreaterThan(sliders.metallic);
    expect(intent.sustain).toBeGreaterThan(sliders.sustain);
    expect(intent.evidence.length).toBeGreaterThanOrEqual(3);
  });
  it('detects use case from text', () => {
    expect(parseIntent('太いサブベース', 'lead', sliders).useCase).toBe('bass');
    expect(parseIntent('きらきらしたベル', 'lead', sliders).useCase).toBe('bell');
  });
  it('handles negation', () => {
    const plain = parseIntent('明るいリード', 'lead', sliders);
    const negated = parseIntent('明るくないリード', 'lead', sliders);
    expect(negated.brightness).toBeLessThan(plain.brightness);
  });
  it('reports no match for unknown text', () => {
    const intent = parseIntent('あいうえお', 'lead', sliders);
    expect(intent.matched).toBe(false);
  });
});

describe('CandidateGenerator', () => {
  it('is deterministic for the same seed', () => {
    const intent = parseIntent('金属的で鋭いリード', 'lead', sliders);
    const a = generateCandidates(intent, 42, '');
    const b = generateCandidates(intent, 42, '');
    expect(a).toEqual(b);
    expect(a.map((c) => c.label)).toEqual(['本命', '明るめ', '丸め']);
  });
  it('keeps every parameter in range for all use cases', () => {
    for (const useCase of ['lead', 'bass', 'pad', 'bell', 'arp', 'brass', 'piano', 'guitar', 'strings', 'se'] as const) {
      const intent = parseIntent('明るく太く金属的で長く伸びる', useCase, { brightness: 100, thickness: 100, metallic: 100, attack: 100, sustain: 100 });
      for (const c of generateCandidates(intent, 7, '')) {
        expect(c.voice.fb).toBeGreaterThanOrEqual(0); expect(c.voice.fb).toBeLessThanOrEqual(7);
        expect(c.voice.al).toBeGreaterThanOrEqual(0); expect(c.voice.al).toBeLessThanOrEqual(7);
        for (const op of c.voice.ops) {
          for (const k of OP_KEYS) {
            const [lo, hi] = PARAM_RANGES[k];
            expect(op[k]).toBeGreaterThanOrEqual(lo);
            expect(op[k]).toBeLessThanOrEqual(hi);
          }
        }
      }
    }
  });
  it('bright variant has stronger modulators than round variant', () => {
    const intent = parseIntent('リード', 'lead', sliders);
    const [, bright, round] = generateCandidates(intent, 1, '');
    const modTl = (v: typeof bright.voice) => v.ops[0].tl + v.ops[2].tl;
    expect(modTl(bright.voice)).toBeLessThan(modTl(round.voice));
  });
  it('tweaks stay in range and mutate is seed-reproducible', () => {
    const a = tweakVoice(REGRESSION_PATCH, 'mutate', 99);
    const b = tweakVoice(REGRESSION_PATCH, 'mutate', 99);
    expect(a).toEqual(b);
    for (const t of ['brighter', 'rounder', 'longer', 'shorter', 'thicker', 'metallic'] as const) {
      const v = tweakVoice(REGRESSION_PATCH, t, 1);
      expect(v.fb).toBeGreaterThanOrEqual(0); expect(v.fb).toBeLessThanOrEqual(7);
    }
  });
});

describe('Exporter', () => {
  it('exports exact .muc voice definition', () => {
    expect(exportMucVoice(REGRESSION_PATCH, 1, false)).toBe([
      '  @1',
      '  4,4',
      '  31,16,5,7,4,23,2,2,2',
      '  31,10,4,7,3,3,1,1,3',
      '  31,20,7,7,6,31,2,3,6',
      '  31,12,5,7,4,9,1,1,7',
    ].join('\n'));
  });
  it('exports comment and snippet', () => {
    const text = exportMucSnippet(REGRESSION_PATCH, 12, true, '哀愁のメロディ');
    expect(text).toContain('; 夕日の遊園地 / 哀愁のメロディ (AL4)');
    expect(text).toContain('  @12');
    expect(text).toContain('A C128 L @12 v12 p3');
  });
});

describe('JSON import/export', () => {
  it('round-trips', () => {
    const result = importJson(exportJson(REGRESSION_PATCH, 123, 'テスト'));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.voice).toEqual(REGRESSION_PATCH);
      expect(result.seed).toBe(123);
    }
  });
  it('rejects unknown schemaVersion and out-of-range values', () => {
    expect(importJson(JSON.stringify({ schemaVersion: 99, voice: REGRESSION_PATCH })).ok).toBe(false);
    const bad = JSON.parse(exportJson(REGRESSION_PATCH));
    bad.voice.ops[0].tl = 200;
    const r = importJson(JSON.stringify(bad));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('TL');
    expect(importJson('not json').ok).toBe(false);
  });
});

describe('NoteRouter', () => {
  it('keeps a pitch sounding until all sources release', () => {
    const events: string[] = [];
    const router = new NoteRouter({
      noteOn: (key) => events.push(`on:${key}`),
      noteOff: (key) => events.push(`off:${key}`),
    });
    router.noteOn('keyboard:qwerty', 60);
    router.noteOn('midi:1', 60);
    router.noteOn('keyboard:qwerty', 60); // double press ignored
    router.noteOff('keyboard:qwerty', 60);
    expect(router.activeMidis().has(60)).toBe(true);
    router.allNotesOff('midi:1');
    expect(router.activeMidis().size).toBe(0);
    expect(events).toEqual(['on:keyboard:qwerty:60', 'on:midi:1:60', 'off:keyboard:qwerty:60', 'off:midi:1:60']);
  });
});
