// Source-aware note routing: the same pitch held from two sources
// (e.g. QWERTY + MIDI) keeps sounding until both release it.
export interface NoteSink {
  noteOn(voiceKey: string, midi: number, velocity: number): void;
  noteOff(voiceKey: string): void;
}
export class NoteRouter {
  private held = new Map<string, { sourceId: string; midi: number }>();
  constructor(private sink: NoteSink) {}
  noteOn(sourceId: string, midi: number, velocity = 0.9) {
    const key = `${sourceId}:${midi}`;
    if (this.held.has(key)) return; // double-press from same source
    this.held.set(key, { sourceId, midi });
    this.sink.noteOn(key, midi, velocity);
  }
  noteOff(sourceId: string, midi: number) {
    const key = `${sourceId}:${midi}`;
    if (!this.held.delete(key)) return;
    this.sink.noteOff(key);
  }
  allNotesOff(sourceId?: string) {
    for (const [key, v] of [...this.held]) {
      if (sourceId === undefined || v.sourceId === sourceId) {
        this.held.delete(key);
        this.sink.noteOff(key);
      }
    }
  }
  activeMidis(): Set<number> {
    return new Set([...this.held.values()].map((v) => v.midi));
  }
}
export const QWERTY_MAP: Record<string, number> = {
  KeyQ: 0, Digit2: 1, KeyW: 2, Digit3: 3, KeyE: 4, KeyR: 5, Digit5: 6,
  KeyT: 7, Digit6: 8, KeyY: 9, Digit7: 10, KeyU: 11, KeyI: 12,
};
