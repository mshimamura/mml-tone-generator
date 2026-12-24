import type { Voice } from './types';
import { validateVoice } from './types';

// mucomDotNET .muc voice definition. This exact layout (two-space indent,
// FB,AL line, then AR,DR,SR,RR,SL,TL,KS,ML,DT per operator) is the format
// verified by compiling with the mucomDotNET console compiler.
export function exportMucVoice(voice: Voice, number: number, withComment: boolean, imageText = ''): string {
  const lines: string[] = [];
  if (withComment) {
    const title = voice.name.replace(/[\r\n;]/g, ' ').trim();
    const img = imageText.replace(/[\r\n;]/g, ' ').trim();
    lines.push(`; ${title}${img ? ` / ${img}` : ''} (AL${voice.al})`);
  }
  lines.push(`  @${number}`);
  lines.push(`  ${voice.fb},${voice.al}`);
  for (const o of voice.ops) {
    lines.push(`  ${o.ar},${o.dr},${o.sr},${o.rr},${o.sl},${o.tl},${o.ks},${o.ml},${o.dt}`);
  }
  return lines.join('\n');
}

export function exportMucSnippet(voice: Voice, number: number, withComment: boolean, imageText = ''): string {
  return [
    exportMucVoice(voice, number, withComment, imageText),
    '',
    `A C128 L @${number} v12 p3`,
    'A o5e16d+16e16d+16e16b16d16c16 o4a8r8 o4c16e16a16b16',
  ].join('\n');
}

export const JSON_SCHEMA_VERSION = 1;
export interface VoiceJson {
  schemaVersion: 1;
  kind: 'mml-tone-generator/voice';
  chipProfile: 'YM2608';
  compilerProfile: 'mucomDotNET (.muc)';
  generatorVersion: string;
  seed?: number;
  imageText?: string;
  voice: Voice;
}
export function exportJson(voice: Voice, seed?: number, imageText?: string): string {
  const data: VoiceJson = {
    schemaVersion: JSON_SCHEMA_VERSION,
    kind: 'mml-tone-generator/voice',
    chipProfile: 'YM2608',
    compilerProfile: 'mucomDotNET (.muc)',
    generatorVersion: '0.1.0',
    ...(seed !== undefined ? { seed } : {}),
    ...(imageText ? { imageText } : {}),
    voice,
  };
  return JSON.stringify(data, null, 2);
}
const MAX_JSON_BYTES = 64 * 1024;
export function importJson(text: string): { ok: true; voice: Voice; seed?: number; imageText?: string } | { ok: false; error: string } {
  if (new Blob([text]).size > MAX_JSON_BYTES) return { ok: false, error: 'JSONが大きすぎます（上限64KB）' };
  let data: unknown;
  try { data = JSON.parse(text); } catch { return { ok: false, error: 'JSONとして読み取れません' }; }
  if (typeof data !== 'object' || data === null) return { ok: false, error: 'JSONの形式が不正です' };
  const o = data as Record<string, unknown>;
  if (o.schemaVersion !== JSON_SCHEMA_VERSION) {
    return { ok: false, error: `未対応の schemaVersion です: ${String(o.schemaVersion)}（対応: ${JSON_SCHEMA_VERSION}）` };
  }
  const checked = validateVoice(o.voice);
  if (!checked.ok) return checked;
  return {
    ok: true, voice: checked.voice,
    seed: typeof o.seed === 'number' ? o.seed : undefined,
    imageText: typeof o.imageText === 'string' ? o.imageText.slice(0, 2000) : undefined,
  };
}
