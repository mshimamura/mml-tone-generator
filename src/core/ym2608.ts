import type { Voice } from './types';

// Register mapping for the ymfm YM2608 (OPNA) audition engine.
// Voice parameters are already in chip notation (mucomDotNET .muc uses the
// same ranges/encodings, including DT), so this is a direct transcription.
// Operator register offsets: OP1=0, OP2=8, OP3=4, OP4=12 (chip slot order).
export type RegWrite = [port: number, addr: number, data: number];

const OP_OFFSET = [0, 8, 4, 12];
const CARRIERS: Record<number, number[]> = {
  0: [3], 1: [3], 2: [3], 3: [3], 4: [1, 3], 5: [1, 2, 3], 6: [1, 2, 3], 7: [0, 1, 2, 3],
};
export const FM_CHANNELS = 6;
const CLOCK = 7987200; // PC-88/98 OPNA clock

export function keyOnWrite(ch: number): RegWrite {
  return [0, 0x28, 0xf0 | (ch >= 3 ? ch + 1 : ch)];
}
export function keyOffWrite(ch: number): RegWrite {
  return [0, 0x28, ch >= 3 ? ch + 1 : ch];
}

export function noteOnWrites(voice: Voice, ch: number, midi: number, velocity: number): RegWrite[] {
  const port = ch >= 3 ? 1 : 0;
  const c = ch % 3;
  const writes: RegWrite[] = [];
  // Velocity is expressed as extra carrier attenuation (0.75 dB per TL step),
  // the same way a music driver implements volume.
  const velTl = Math.round((-20 * Math.log10(Math.max(0.05, Math.min(1, velocity)))) / 0.75);
  const carriers = CARRIERS[voice.al] ?? [3];
  voice.ops.forEach((op, i) => {
    const o = OP_OFFSET[i] + c;
    const tl = Math.min(127, op.tl + (carriers.includes(i) ? velTl : 0));
    writes.push(
      [port, 0x30 + o, (op.dt << 4) | op.ml],
      [port, 0x40 + o, tl],
      [port, 0x50 + o, (op.ks << 6) | op.ar],
      [port, 0x60 + o, op.dr],
      [port, 0x70 + o, op.sr],
      [port, 0x80 + o, (op.sl << 4) | op.rr],
      [port, 0x90 + o, 0], // SSG-EG off
    );
  });
  writes.push([port, 0xb0 + c, (voice.fb << 3) | voice.al]);
  writes.push([port, 0xb4 + c, 0xc0]); // pan L+R, no LFO
  const freq = 440 * Math.pow(2, (midi - 69) / 12);
  let block = 4;
  let fnum = Math.round((freq * 1048576 * 144) / (CLOCK * Math.pow(2, block - 1)));
  while (fnum > 2047 && block < 7) { block++; fnum >>= 1; }
  while (fnum < 512 && block > 0) { block--; fnum <<= 1; }
  writes.push([port, 0xa4 + c, (block << 3) | (fnum >> 8)]);
  writes.push([port, 0xa0 + c, fnum & 0xff]);
  writes.push(keyOnWrite(ch));
  return writes;
}
