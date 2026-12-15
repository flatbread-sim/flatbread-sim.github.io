import { parseHole } from '../../board/breadboard';
import type { PartInstance } from '../../engine/circuit';
import type { PartDef } from '../../parts/types';
import { boardOf, localHoleXY, toBench } from './geometry';
import type { Rect } from './wirePath';

/** Chip bodies on the bench, for wires to route around. */
export function chipBodies(parts: PartInstance[], defOf: (type: string) => PartDef | undefined): Rect[] {
  const out: Rect[] = [];
  for (const p of parts) {
    const def = defOf(p.type);
    if (!def || def.package.kind !== 'dip') continue;
    const first = p.pins[def.pins[0].name];
    const ph = first ? parseHole(first) : null;
    const pts = def.pins.map((pin) => (p.pins[pin.name] ? localHoleXY(p.pins[pin.name]) : null));
    if (!ph || ph.kind === 'free' || pts.some((q) => !q)) continue;
    const xs = pts.map((q) => q!.x);
    const ys = pts.map((q) => q!.y);
    const board = boardOf(ph.board);
    const [lx0, lx1, ly0, ly1] = [Math.min(...xs) - 13, Math.max(...xs) + 13, Math.min(...ys) + 3, Math.max(...ys) - 3];
    const corners = [
      { x: lx0, y: ly0 },
      { x: lx1, y: ly0 },
      { x: lx0, y: ly1 },
      { x: lx1, y: ly1 },
    ].map((c) => toBench(board, c));
    out.push({ x0: Math.min(...corners.map((c) => c.x)), y0: Math.min(...corners.map((c) => c.y)), x1: Math.max(...corners.map((c) => c.x)), y1: Math.max(...corners.map((c) => c.y)) });
  }
  return out;
}
