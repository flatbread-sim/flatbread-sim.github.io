import type { Circuit } from '../../engine/circuit';
import type { Warning } from '../../engine/simulator';
import type { PartDef } from '../../parts/types';
import { holeXY, type Pt } from './geometry';

export interface Mark {
  part: string;
  kind: 'fight' | 'float';
  at: Pt;
  /** The pins to ring: fighting outputs always, floating inputs only on the selected chip. */
  rings: Array<{ key: string; at: Pt }>;
}

/** Where the board's warning badges go, from the bench's warnings. */
export function badgeMarks(warnings: Warning[], circuit: Circuit, selectedId: string | null, defOf: (type: string) => PartDef | undefined): Mark[] {
  const fights = new Map<string, Set<string>>(); // part -> fighting pins
  const floats = new Map<string, Set<string>>(); // part -> floating pins
  for (const w of warnings) {
    if (w.kind === 'floating') {
      if (!floats.has(w.partId)) floats.set(w.partId, new Set());
      floats.get(w.partId)!.add(w.pin);
    } else if (w.kind === 'conflict') {
      const holes = new Set(w.holes);
      for (const id of w.parts) {
        const part = circuit.parts.find((p) => p.id === id);
        const def = part && defOf(part.type);
        if (!part || !def) continue;
        const pins = def.pins.filter((d) => d.dir !== 'in' && d.dir !== 'passive' && holes.has(part.pins[d.name])).map((d) => d.name);
        if (!fights.has(id)) fights.set(id, new Set());
        pins.forEach((n) => fights.get(id)!.add(n));
      }
    }
  }
  const out: Mark[] = [];
  const place = (id: string, kind: Mark['kind'], pins: Set<string>, ringed: boolean) => {
    const part = circuit.parts.find((p) => p.id === id);
    if (!part) return;
    const pts = Object.values(part.pins)
      .map((h) => holeXY(h, circuit))
      .filter((q): q is Pt => !!q);
    if (!pts.length) return;
    // Top corners of the part: the fight badge on the right, the floating one on the left.
    const x = kind === 'fight' ? Math.max(...pts.map((q) => q.x)) + 12 : Math.min(...pts.map((q) => q.x)) - 12;
    const y = Math.min(...pts.map((q) => q.y)) + 2;
    const rings = ringed
      ? [...pins].flatMap((n) => {
          const at = part.pins[n] ? holeXY(part.pins[n], circuit) : null;
          return at ? [{ key: `${id}.${n}`, at }] : [];
        })
      : [];
    out.push({ part: id, kind, at: { x, y }, rings });
  };
  fights.forEach((pins, id) => place(id, 'fight', pins, true));
  floats.forEach((pins, id) => place(id, 'float', pins, id === selectedId));
  return out;
}
