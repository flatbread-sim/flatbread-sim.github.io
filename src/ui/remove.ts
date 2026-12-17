import type { Board, Circuit } from '../engine/circuit';

/**
 * Taking things off the bench, the same way from every button and key:
 * a part takes the wires plugged into its own jacks with it; a board takes
 * everything plugged into it. The charger never goes (unplug it instead),
 * and neither does the board it is on.
 */
export function removePart(c: Circuit, id: string): Circuit {
  const p = c.parts.find((x) => x.id === id);
  if (!p || p.type === 'charger') return c;
  const jack = (h: string) => h.startsWith(`${id}.`);
  return { ...c, parts: c.parts.filter((x) => x.id !== id), wires: c.wires.filter((w) => !jack(w.a) && !jack(w.b)) };
}

export function removeWire(c: Circuit, id: string): Circuit {
  return c.wires.some((w) => w.id === id) ? { ...c, wires: c.wires.filter((w) => w.id !== id) } : c;
}

export function removeBoard<C extends { boards: Board[]; parts: Circuit['parts']; wires: Circuit['wires'] }>(c: C, id: string): C {
  const on = (h: string) => h.startsWith(`${id}.`);
  if (c.parts.some((p) => p.type === 'charger' && Object.values(p.pins).some(on))) return c;
  const gone = new Set(c.parts.filter((p) => Object.values(p.pins).some(on)).map((p) => p.id));
  const jack = (h: string) => [...gone].some((g) => h.startsWith(`${g}.`));
  return {
    ...c,
    boards: c.boards.filter((b) => b.id !== id),
    parts: c.parts.filter((p) => !gone.has(p.id)),
    wires: c.wires.filter((w) => !on(w.a) && !on(w.b) && !jack(w.a) && !jack(w.b)),
  };
}

/** Holes that are gone from the bench: probes on them should go too. */
export function holeStillThere(c: Circuit, hole: string): boolean {
  const owner = hole.slice(0, hole.indexOf('.'));
  return c.boards.some((b) => b.id === owner) || c.parts.some((p) => p.id === owner) || (!c.boards.length && owner === 'b1');
}
