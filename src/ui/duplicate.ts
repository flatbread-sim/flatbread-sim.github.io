import type { Board, Circuit, PartInstance, Wire } from '../engine/circuit';
import { nextId } from './ids';

/**
 * Copy a board with every part sitting wholly on it and every wire whose two
 * ends land on it (or on a jack of a copied part). Wires that leave the board
 * are not copied: their far ends would need holes that are already taken.
 * The charger is never copied (a bench has one supply).
 */
export function duplicateBoard(c: Circuit, id: string, at: { x: number; y: number }): Circuit {
  const src = c.boards.find((b) => b.id === id);
  if (!src) return c;
  const kind = src.kind ?? 'board';
  const prefix = kind === 'rails' ? 'rs' : kind === 'strip' ? 'rail' : 'b';
  let n = 1;
  while (c.boards.some((b) => b.id === `${prefix}${n}`)) n++;
  const nid = `${prefix}${n}`;
  const board: Board = { ...src, id: nid, name: `${src.name ?? (kind === 'rails' ? 'Rail strip' : kind === 'strip' ? 'Power strip' : 'Board')} copy`, x: at.x, y: at.y };

  const on = (h: string) => h.startsWith(`${id}.`);
  const moveHole = (h: string) => `${nid}.${h.slice(id.length + 1)}`;
  let out: Circuit = { ...c, boards: [...c.boards, board] };

  const partMap = new Map<string, string>();
  const parts: PartInstance[] = [];
  for (const p of c.parts) {
    const holes = Object.values(p.pins);
    if (p.type === 'charger' || !holes.length || !holes.every(on)) continue;
    const pid = nextId(p.id.replace(/\d+$/, '') || 'p', out);
    partMap.set(p.id, pid);
    const copy: PartInstance = { ...p, id: pid, pins: Object.fromEntries(Object.entries(p.pins).map(([k, h]) => [k, moveHole(h)])) };
    if (p.props) copy.props = structuredClone(p.props);
    parts.push(copy);
    out = { ...out, parts: [...out.parts, copy] };
  }

  // a wire end maps if it is on the board, or on a jack (`<part>.<jack>`) of a copied part
  const mapEnd = (h: string): string | null => {
    if (on(h)) return moveHole(h);
    const dot = h.indexOf('.');
    const owner = dot > 0 ? partMap.get(h.slice(0, dot)) : undefined;
    return owner ? `${owner}${h.slice(dot)}` : null;
  };
  const used = new Set(out.wires.map((w) => w.id));
  let w = 1;
  const wires: Wire[] = [];
  for (const wire of c.wires) {
    const a = mapEnd(wire.a);
    const b = mapEnd(wire.b);
    if (!a || !b) continue;
    while (used.has(`w${w}`)) w++;
    used.add(`w${w}`);
    wires.push({ ...wire, id: `w${w}`, a, b });
  }
  return { ...out, parts: out.parts, wires: [...out.wires, ...wires] };
}
