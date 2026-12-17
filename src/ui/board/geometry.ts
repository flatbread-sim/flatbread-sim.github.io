import { BUS_RAILS, CAP, CAP_HOLES, COLUMNS, LOWER_ROWS, parseHole, RAIL_POSITIONS, RAILS, railHole, UPPER_ROWS, type BoardRail, type HoleId, type Rail } from '../../board/breadboard';
import type { Board, Circuit, PartInstance } from '../../engine/circuit';

/**
 * Board drawing coordinates, in SVG units. One hole pitch is 14 units
 * (0.1 inch). The board's top-left corner is (0, 0); modules such as the
 * charger and the clock sit to its left at negative x.
 */
export const PITCH = 14;
export const BOARD_W = 948;
export const BOARD_H = 322;
/** A loose power strip: two rails, the same length as a board. */
export const STRIP_H = 56;
const STRIP_RAIL_Y: Partial<Record<Rail, number>> = { 'T+': 21, 'T-': 35 };
/** A rail strip: eight long rails, R0 at the top, one pitch apart. */
export const RAILSTRIP_H = 140;
const BUS_RAIL_Y: Partial<Record<Rail, number>> = Object.fromEntries(BUS_RAILS.map((r, i) => [r, 21 + PITCH * i]));

// ------------------------------------------------------------ bench layout

/**
 * Where each board sits on the bench. Kept here, outside React, so any
 * drawing helper can turn a hole id into bench coordinates; the board view
 * refreshes it from the circuit on every render.
 */
const layout = new Map<string, Board>();
export function setLayout(boards: Board[]) {
  layout.clear();
  for (const b of boards) layout.set(b.id, b);
}
export const boardOf = (id: string): Board => layout.get(id) ?? { id };
/** Not a breadboard: a loose power strip or a rail strip. Only rails, no terminal rows, no chips. */
export const isStrip = (b: Board) => b.kind === 'strip' || b.kind === 'rails';
export const isRailStrip = (b: Board) => b.kind === 'rails';
export const boardSize = (b: Board): Pt => ({ x: BOARD_W, y: isRailStrip(b) ? RAILSTRIP_H : isStrip(b) ? STRIP_H : BOARD_H });
/** The y of each rail on a loose strip, by kind. */
const stripRailY = (b: Board) => (isRailStrip(b) ? BUS_RAIL_Y : STRIP_RAIL_Y);
/** A rail strip's ground cap holes sit one pitch beyond each end of the rails, level with them. */
export const CAP_X = [40, 880] as const;
function capXY(pos: number): Pt | null {
  if (pos < 1 || pos > CAP_HOLES) return null;
  const end = pos > CAP_HOLES / 2 ? 1 : 0;
  return { x: CAP_X[end], y: 21 + PITCH * ((pos - 1) % (CAP_HOLES / 2)) };
}

/** Board-local point to bench point before grid alignment: turn about the board's centre, then shift. */
function rawBench(b: Board, p: Pt): Pt {
  const { x: w, y: h } = boardSize(b);
  const r = (((b.rot ?? 0) % 360) + 360) % 360;
  const dx = p.x - w / 2;
  const dy = p.y - h / 2;
  const [rx, ry] = r === 90 ? [-dy, dx] : r === 180 ? [-dx, -dy] : r === 270 ? [dy, -dx] : [dx, dy];
  return { x: rx + w / 2 + (b.x ?? 0), y: ry + h / 2 + (b.y ?? 0) };
}

/**
 * Every board's holes sit on one bench-wide 14-unit lattice (x ≡ 12, y ≡ 0),
 * whatever the board's kind or turn, so holes line up across boards and
 * strips. This is the small nudge that puts a board's first hole on it.
 */
function gridNudge(b: Board): Pt {
  const ref = rawBench(b, isStrip(b) ? { x: railX(1), y: 21 } : { x: colX(1), y: ROW_Y.j });
  const near = (v: number, want: number) => {
    const d = (((want - v) % PITCH) + PITCH) % PITCH;
    return d > PITCH / 2 ? d - PITCH : d;
  };
  return { x: near(ref.x, 12), y: near(ref.y, 0) };
}

/** Board-local point to bench point. */
export function toBench(b: Board, p: Pt): Pt {
  const q = rawBench(b, p);
  const n = gridNudge(b);
  return { x: q.x + n.x, y: q.y + n.y };
}

export function toLocal(b: Board, p0: Pt): Pt {
  const n = gridNudge(b);
  const p = { x: p0.x - n.x, y: p0.y - n.y };
  const { x: w, y: h } = boardSize(b);
  const r = (((b.rot ?? 0) % 360) + 360) % 360;
  const dx = p.x - (b.x ?? 0) - w / 2;
  const dy = p.y - (b.y ?? 0) - h / 2;
  const [rx, ry] = r === 90 ? [dy, -dx] : r === 180 ? [-dx, -dy] : r === 270 ? [-dy, dx] : [dx, dy];
  return { x: rx + w / 2, y: ry + h / 2 };
}

/** The SVG transform that draws board-local content in place on the bench. */
export function boardTransform(b: Board): string {
  const { x: w, y: h } = boardSize(b);
  const n = gridNudge(b);
  return `translate(${(b.x ?? 0) + n.x} ${(b.y ?? 0) + n.y}) rotate(${b.rot ?? 0} ${w / 2} ${h / 2})`;
}

/** The bench rectangle a board covers. */
export function boardBounds(b: Board): { x: number; y: number; w: number; h: number } {
  const { x: w, y: h } = boardSize(b);
  const corners = [toBench(b, { x: 0, y: 0 }), toBench(b, { x: w, y: h })];
  const x = Math.min(corners[0].x, corners[1].x);
  const y = Math.min(corners[0].y, corners[1].y);
  return { x, y, w: Math.abs(corners[0].x - corners[1].x), h: Math.abs(corners[0].y - corners[1].y) };
}

/** The board under a bench point, topmost (last) first. */
export function boardAt(pt: Pt): Board | null {
  const all = [...layout.values()].reverse();
  for (const b of all) {
    const l = toLocal(b, pt);
    const s = boardSize(b);
    if (l.x >= 0 && l.y >= 0 && l.x <= s.x && l.y <= s.y) return b;
  }
  return null;
}
export const allBoards = () => [...layout.values()];

export const colX = (col: number) => 40 + PITCH * (col - 1);

/** y of each terminal row: j..f above the channel, e..a below. */
export const ROW_Y: Record<string, number> = { j: 84, i: 98, h: 112, g: 126, f: 140, e: 182, d: 196, c: 210, b: 224, a: 238 };
export const RAIL_Y: Record<BoardRail, number> = { 'T+': 26, 'T-': 40, 'B-': 282, 'B+': 296 };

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
/** A board hole's position in its own board's coordinates. */
export function localHoleXY(h: HoleId, on?: Board): Pt | null {
  const ph = parseHole(h);
  if (ph.kind === 'terminal') return isStrip(on ?? boardOf(ph.board)) ? null : { x: colX(ph.col), y: ROW_Y[ph.row] };
  if (ph.kind === 'rail') {
    const b = on ?? boardOf(ph.board);
    if (!isStrip(b)) {
      const y = RAIL_Y[ph.rail as BoardRail];
      return y === undefined ? null : { x: railX(ph.pos), y };
    }
    if (ph.rail === CAP) return isRailStrip(b) ? capXY(ph.pos) : null;
    const y = stripRailY(b)[ph.rail];
    return y === undefined ? null : { x: railX(ph.pos), y };
  }
  return null;
}

export function holeXY(h: HoleId, circuit?: Circuit): Pt | null {
  const ph = parseHole(h);
  if (ph.kind !== 'free') {
    const l = localHoleXY(h);
    return l && toBench(boardOf(ph.board), l);
  }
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
  const b = boardOf(board);
  const add = (id: HoleId, x: number, y: number) => out.push({ id, ...toBench(b, { x, y }) });
  if (isStrip(b)) {
    for (const [rail, y] of Object.entries(stripRailY(b))) for (let p = 1; p <= RAIL_POSITIONS; p++) add(railHole(board, rail as Rail, p), railX(p), y!);
    if (isRailStrip(b)) for (let p = 1; p <= CAP_HOLES; p++) add(railHole(board, CAP, p), capXY(p)!.x, capXY(p)!.y);
    return out;
  }
  for (let c = 1; c <= COLUMNS; c++) {
    for (const r of [...UPPER_ROWS, ...LOWER_ROWS]) add(`${board}.${r}${c}`, colX(c), ROW_Y[r]);
  }
  for (const rail of RAILS) for (let p = 1; p <= RAIL_POSITIONS; p++) add(`${board}.${rail}${p}`, railX(p), RAIL_Y[rail]);
  return out;
}

/** The nearest board hole within `reach` units of a point, or null. */
export function nearestHole(board: string, bench: Pt, reach = 9): HoleId | null {
  const b = boardOf(board);
  const pt = toLocal(b, bench);
  const strip = isStrip(b);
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
  if (!strip && c >= 1 && c <= COLUMNS) for (const [r, y] of Object.entries(ROW_Y)) consider(`${board}.${r}${c}`, colX(c), y);
  for (const [rail, y] of Object.entries(strip ? stripRailY(b) : RAIL_Y)) {
    if (y === undefined || Math.abs(y - pt.y) > reach) continue;
    for (let p = 1; p <= RAIL_POSITIONS; p++) consider(railHole(board, rail as Rail, p), railX(p), y);
  }
  if (isRailStrip(b)) for (let p = 1; p <= CAP_HOLES; p++) consider(railHole(board, CAP, p), capXY(p)!.x, capXY(p)!.y);
  return best;
}

/** The nearest hole on any board. */
export function nearestHoleAnywhere(pt: Pt, reach = 9): HoleId | null {
  const b = boardAt(pt);
  if (b) return nearestHole(b.id, pt, reach);
  for (const o of allBoards()) {
    const h = nearestHole(o.id, pt, reach);
    if (h) return h;
  }
  return null;
}
