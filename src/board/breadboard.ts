/**
 * Breadboard geometry: which holes share a metal strip.
 *
 * A hole id is `<boardId>.<row><column>`, for example `b1.e10`.
 *   - Terminal rows a–e and f–j, columns 1–63 (a full-size 830-point board).
 *     Each column's a–e is one strip; f–j is another, across the centre channel.
 *   - Power rails `T+`, `T-` (top) and `B-`, `B+` (bottom), positions 1–50:
 *     `b1.T+12`. Each rail runs the full length of the board.
 *
 * Any other string is treated as a free node of its own: off-board parts such
 * as the charger's leads or a clock module's pin use ids like `clk1.out`.
 */
export const COLUMNS = 63;
export const RAIL_POSITIONS = 50;
export const LOWER_ROWS = ['a', 'b', 'c', 'd', 'e'] as const;
export const UPPER_ROWS = ['f', 'g', 'h', 'i', 'j'] as const;
export const RAILS = ['T+', 'T-', 'B-', 'B+'] as const;
export type Rail = (typeof RAILS)[number];

export type HoleId = string;

export type ParsedHole =
  | { kind: 'terminal'; board: string; row: string; col: number }
  | { kind: 'rail'; board: string; rail: Rail; pos: number }
  | { kind: 'free'; id: string };

const TERMINAL = /^(.+)\.([a-j])(\d{1,2})$/;
const RAIL = /^(.+)\.([TB][+-])(\d{1,2})$/;

export function parseHole(id: HoleId): ParsedHole {
  const t = TERMINAL.exec(id);
  if (t) {
    const col = Number(t[3]);
    if (col >= 1 && col <= COLUMNS) return { kind: 'terminal', board: t[1], row: t[2], col };
  }
  const r = RAIL.exec(id);
  if (r) {
    const pos = Number(r[3]);
    if (pos >= 1 && pos <= RAIL_POSITIONS) return { kind: 'rail', board: r[1], rail: r[2] as Rail, pos };
  }
  return { kind: 'free', id };
}

/** The strip a hole belongs to. Holes with the same strip key are one conductor. */
export function stripKey(id: HoleId): string {
  const h = parseHole(id);
  switch (h.kind) {
    case 'terminal':
      return `${h.board}.${(LOWER_ROWS as readonly string[]).includes(h.row) ? 'L' : 'U'}${h.col}`;
    case 'rail':
      return `${h.board}.${h.rail}`;
    case 'free':
      return h.id;
  }
}

export const hole = (board: string, row: string, col: number): HoleId => `${board}.${row}${col}`;
export const railHole = (board: string, rail: Rail, pos: number): HoleId => `${board}.${rail}${pos}`;
