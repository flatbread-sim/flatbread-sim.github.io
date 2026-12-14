import { COLUMNS, LOWER_ROWS, parseHole, RAIL_POSITIONS, RAILS, UPPER_ROWS, type HoleId, type Rail } from '../../board/breadboard';
import type { Circuit, PartInstance } from '../../engine/circuit';

/**
 * Board drawing coordinates, in SVG units. One hole pitch is 14 units
 * (0.1 inch). The board's top-left corner is (0, 0); modules such as the
 * charger and the clock sit to its left at negative x.
 */
export const PITCH = 14;
export const BOARD_W = 948;
export const BOARD_H = 322;

export const colX = (col: number) => 40 + PITCH * (col - 1);

/** y of each terminal row: j..f above the channel, e..a below. */
export const ROW_Y: Record<string, number> = { j: 84, i: 98, h: 112, g: 126, f: 140, e: 182, d: 196, c: 210, b: 224, a: 238 };
export const RAIL_Y: Record<Rail, number> = { 'T+': 26, 'T-': 40, 'B-': 282, 'B+': 296 };

/** Rail holes come in groups of five with a gap, ten groups along the board. */
export const railX = (pos: number) => 54 + 84 * Math.floor((pos - 1) / 5) + PITCH * ((pos - 1) % 5);

export interface Pt {
  x: number;
  y: number;
}

/** Where a module's jacks sit relative to its `pos`, by part type and pin. */
export const JACKS: Record<string, Record<string, Pt>> = {
  clock: { OUT: { x: 60, y: 30 } },
  toggle: { OUT: { x: 52, y: 22 } },
  button: { OUT: { x: 52, y: 22 } },
};

export function partPos(p: PartInstance): Pt {
  const pos = p.props?.pos as Pt | undefined;
  return pos ?? { x: -130, y: 230 };
}

/** The drawing position of any hole: on a board, or a module's jack. */
export function holeXY(h: HoleId, circuit?: Circuit): Pt | null {
  const ph = parseHole(h);
  if (ph.kind === 'terminal') return { x: colX(ph.col), y: ROW_Y[ph.row] };
  if (ph.kind === 'rail') return { x: railX(ph.pos), y: RAIL_Y[ph.rail] };
  if (!circuit) return null;
  const dot = h.lastIndexOf('.');
  const part = circuit.parts.find((p) => p.id === h.slice(0, dot));
  const jack = part && JACKS[part.type]?.[h.slice(dot + 1)];
  if (!part || !jack) return null;
  const at = partPos(part);
  return { x: at.x + jack.x, y: at.y + jack.y };
}

/** Every hole on a board, with its position, for hit-testing and drawing. */
export function boardHoles(board: string): Array<{ id: HoleId; x: number; y: number }> {
  const out: Array<{ id: HoleId; x: number; y: number }> = [];
  for (let c = 1; c <= COLUMNS; c++) {
    for (const r of [...UPPER_ROWS, ...LOWER_ROWS]) out.push({ id: `${board}.${r}${c}`, x: colX(c), y: ROW_Y[r] });
  }
  for (const rail of RAILS) for (let p = 1; p <= RAIL_POSITIONS; p++) out.push({ id: `${board}.${rail}${p}`, x: railX(p), y: RAIL_Y[rail] });
  return out;
}

/** The nearest board hole within `reach` units of a point, or null. */
export function nearestHole(board: string, pt: Pt, reach = 9): HoleId | null {
  const c = Math.round((pt.x - 40) / PITCH) + 1;
  let best: HoleId | null = null;
  let bestD = reach * reach;
  const consider = (id: HoleId, x: number, y: number) => {
    const d = (x - pt.x) ** 2 + (y - pt.y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = id;
    }
  };
  if (c >= 1 && c <= COLUMNS) for (const [r, y] of Object.entries(ROW_Y)) consider(`${board}.${r}${c}`, colX(c), y);
  for (const rail of RAILS) {
    const y = RAIL_Y[rail];
    if (Math.abs(y - pt.y) > reach) continue;
    for (let p = 1; p <= RAIL_POSITIONS; p++) consider(`${board}.${rail}${p}`, railX(p), y);
  }
  return best;
}
