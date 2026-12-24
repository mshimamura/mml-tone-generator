import type { Intent, UseCase } from './types';

// Deterministic Japanese rule dictionary. No external AI, no network:
// the input text never leaves the device.
interface Rule {
  terms: string[]; feature: string; effect: string;
  apply: (i: Mutable) => void;
}
interface Mutable {
  useCase?: UseCase;
  brightness: number; thickness: number; metallic: number;
  attack: number; sustain: number;
  warmth: number; decay: number; detune: number; square: number;
}
const up = (k: keyof Mutable, d: number) => (i: Mutable) => { (i[k] as number) += d; };
const setUse = (u: UseCase, label: string): Rule['apply'] => (i) => { i.useCase = u; void label; };

const RULES: Rule[] = [
  // use cases / instruments
  { terms: ['ベース', '低音', 'サブ'], feature: '用途', effect: 'ベース寄り', apply: setUse('bass', 'ベース') },
  { terms: ['ベル', '鐘', '鈴', 'チャイム', '鉄琴'], feature: '用途', effect: 'ベル寄り', apply: setUse('bell', 'ベル') },
  { terms: ['パッド', 'コード', '和音', '弦楽', 'ストリングス'], feature: '用途', effect: 'パッド寄り', apply: setUse('pad', 'パッド') },
  { terms: ['アルペジオ', '琶音'], feature: '用途', effect: 'アルペジオ寄り', apply: setUse('arp', 'アルペジオ') },
  { terms: ['ブラス', 'トランペット', '金管', 'ホーン'], feature: '用途', effect: 'ブラス寄り', apply: setUse('brass', 'ブラス') },
  { terms: ['ピアノ', 'エレピ', '鍵盤'], feature: '用途', effect: 'ピアノ風', apply: setUse('piano', 'ピアノ風') },
  { terms: ['ギター', '弦を弾', 'ピック'], feature: '用途', effect: 'ギター風', apply: setUse('guitar', 'ギター風') },
  { terms: ['効果音', 'SE', 'レーザー', '爆発'], feature: '用途', effect: '効果音寄り', apply: setUse('se', '効果音') },
  { terms: ['リード', 'メロディ', '主旋律', 'シンセリード'], feature: '用途', effect: 'リード寄り', apply: setUse('lead', 'リード') },
  // brightness
  { terms: ['明るい', '明るく', 'きらきら', 'キラキラ', '輝', '華やか', '派手', '鮮やか'], feature: '明るさ', effect: '明るさ↑', apply: up('brightness', 28) },
  { terms: ['暗い', '暗く', 'こもっ', '地味', '落ち着い', '渋い'], feature: '明るさ', effect: '明るさ↓', apply: up('brightness', -28) },
  { terms: ['鋭い', '鋭く', '尖っ', '刺さる', '硬質', '硬い', 'かたい'], feature: '明るさ/アタック', effect: '明るさ↑ アタック↑', apply: (i) => { i.brightness += 18; i.attack += 18; } },
  { terms: ['丸い', '丸く', '柔らかい', '柔らかく', 'やわらか', '温かい', '暖かい', 'あたたか', 'まろやか'], feature: '丸さ', effect: '明るさ↓ 温かさ↑', apply: (i) => { i.brightness -= 20; i.warmth += 0.35; } },
  { terms: ['冷たい', '冷たく', 'クール', '澄んだ', '透明'], feature: '質感', effect: '明るさ↑ 温かさ↓', apply: (i) => { i.brightness += 12; i.warmth -= 0.2; } },
  // metallic
  { terms: ['金属', 'メタリック', '鉄', 'ガラス', 'クリスタル', 'ざらつ', 'ざらざら', '歪', 'ひず'], feature: '金属感', effect: '金属感↑', apply: up('metallic', 32) },
  { terms: ['木', '木質', 'マリンバ', '竹'], feature: '金属感', effect: '金属感↓ 温かさ↑', apply: (i) => { i.metallic -= 25; i.warmth += 0.25; } },
  // thickness
  { terms: ['太い', '太く', '厚い', '厚く', '重い', '重厚', '迫力', 'うなる', '唸る'], feature: '太さ', effect: '太さ↑', apply: up('thickness', 30) },
  { terms: ['細い', '細く', '軽い', '軽く', '薄い', '繊細'], feature: '太さ', effect: '太さ↓', apply: up('thickness', -26) },
  // attack / decay / sustain
  { terms: ['アタック強', '立ち上がりが速', '速い立ち上がり', 'パーカッシブ', '打撃', '叩く', 'はじく', '弾くような'], feature: 'アタック', effect: 'アタック↑', apply: up('attack', 30) },
  { terms: ['ゆっくり立ち上が', 'スローアタック', 'ふわっと', 'じわっと', '膨らむ'], feature: 'アタック', effect: 'アタック↓', apply: up('attack', -38) },
  { terms: ['長く伸び', '長く響', '余韻が長', '減衰が長', 'サステイン長', '持続'], feature: '持続', effect: '持続↑', apply: (i) => { i.sustain += 30; i.decay -= 0.2; } },
  { terms: ['短く切れ', '余韻が短', '減衰が短', 'すぐ消え', 'スタッカート', 'プラック'], feature: '持続', effect: '持続↓ 減衰↑', apply: (i) => { i.sustain -= 32; i.decay += 0.35; } },
  { terms: ['減衰', 'フェード', 'だんだん小さく'], feature: '減衰', effect: '減衰↑', apply: up('decay', 0.25) },
  // waveform-ish
  { terms: ['矩形波', 'スクエア', 'ファミコン', '8bit', '8ビット', 'チップチューン'], feature: '波形', effect: '矩形波寄り', apply: (i) => { i.square += 0.7; i.brightness += 10; } },
  { terms: ['ノコギリ', 'ソウトゥース', '鋸'], feature: '波形', effect: '明るさ↑ 金属感↑', apply: (i) => { i.brightness += 22; i.metallic += 12; } },
  { terms: ['サイン波', '正弦波', '純音', '笛', 'フルート', 'オカリナ'], feature: '波形', effect: '明るさ↓ 丸さ↑', apply: (i) => { i.brightness -= 30; i.warmth += 0.3; } },
  { terms: ['デチューン', 'コーラス', 'うねり', '広がり', '揺れ', 'ビブラート', '哀愁', '物悲し', '切な'], feature: '揺れ', effect: 'デチューン↑', apply: up('detune', 0.45) },
  { terms: ['オクターブ上', '高音の倍音', '倍音が強'], feature: '倍音', effect: '明るさ↑', apply: up('brightness', 16) },
  { terms: ['夕日', '夕焼け', '黄昏', 'ノスタルジ', '懐かし'], feature: '雰囲気', effect: '温かさ↑ デチューン↑', apply: (i) => { i.warmth += 0.3; i.detune += 0.3; i.brightness -= 6; } },
  { terms: ['宇宙', 'SF', 'サイバー', '未来的'], feature: '雰囲気', effect: '金属感↑ デチューン↑', apply: (i) => { i.metallic += 16; i.detune += 0.3; } },
  { terms: ['水', '水滴', 'ぽこぽこ', '泡'], feature: '雰囲気', effect: '丸さ↑ 減衰↑', apply: (i) => { i.warmth += 0.25; i.decay += 0.3; i.brightness -= 8; } },
];
const NEGATIONS = ['ない', 'すぎない', '抑え', '控えめ', '少しだけ', 'ほんのり'];

export interface SliderValues { brightness: number; thickness: number; metallic: number; attack: number; sustain: number }

export function parseIntent(text: string, useCase: UseCase, sliders: SliderValues): Intent {
  const m: Mutable = {
    brightness: sliders.brightness, thickness: sliders.thickness,
    metallic: sliders.metallic, attack: sliders.attack, sustain: sliders.sustain,
    warmth: 0.4, decay: 0.35, detune: 0.25, square: 0,
  };
  const evidence: Intent['evidence'] = [];
  const src = text.slice(0, 2000);
  for (const rule of RULES) {
    for (const term of rule.terms) {
      const idx = src.indexOf(term);
      if (idx < 0) continue;
      // crude negation: 「明るくない」「金属感を抑えて」within 8 chars after the term
      const after = src.slice(idx + term.length, idx + term.length + 5);
      const negated = NEGATIONS.some((n) => after.includes(n));
      if (negated) {
        const before: Mutable = { ...m };
        rule.apply(m);
        // invert numeric deltas, keep useCase
        for (const k of ['brightness', 'thickness', 'metallic', 'attack', 'sustain', 'warmth', 'decay', 'detune', 'square'] as const) {
          m[k] = before[k] - (m[k] - before[k]) * 0.7;
        }
        m.useCase = before.useCase;
        evidence.push({ term, feature: rule.feature, effect: `${rule.effect} を否定→逆方向` });
      } else {
        rule.apply(m);
        evidence.push({ term, feature: rule.feature, effect: rule.effect });
      }
      break; // one hit per rule
    }
  }
  const clamp100 = (x: number) => Math.min(100, Math.max(0, Math.round(x)));
  const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
  return {
    useCase: m.useCase ?? useCase,
    brightness: clamp100(m.brightness), thickness: clamp100(m.thickness),
    metallic: clamp100(m.metallic), attack: clamp100(m.attack), sustain: clamp100(m.sustain),
    warmth: clamp01(m.warmth), decay: clamp01(m.decay),
    detune: clamp01(m.detune), square: clamp01(m.square),
    evidence, matched: evidence.length > 0,
  };
}
