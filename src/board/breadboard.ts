/**
 * Breadboard geometry: which holes share a metal strip.
 *
 * A hole id is `<boardId>.<row><column>`, for example `b1.e10`.
 *   - Terminal rows a–e and f–j, columns 1–63 (a full-size 830-point board).
 *     Each column's a–e is one strip; f–j is another, across the centre channel.
 *   - Power rails `T+`, `T-` (top) and `B-`, `B+` (bottom), positions 1–50:
 *     `b1.T+12`. Each rail runs the full length of the board.
 *
 *   - Rail strip rails `R0` to `R7`, positions 1–50: `rs1.R3.12` (note the
 *     dot before the position). Each is one long conductor of its own.
 *     Beyond each end of every rail is a two-hole tab of its own, for an LED
 *     or a resistor: `rs1.E3.1` and `E3.2` at position 1's end (1 nearest
 *     the rail), `E3.3` and `E3.4` at the far end. Each tab is its own
 *     conductor, joined to nothing.
 *
 * Any other string is treated as a free node of its own: off-board parts such
 * as the charger's leads or a clock module's pin use ids like `clk1.out`.
 */
export const COLUMNS = 63;
export const RAIL_POSITIONS = 50;
export const LOWER_ROWS = ['a', 'b', 'c', 'd', 'e'] as const;
export const UPPER_ROWS = ['f', 'g', 'h', 'i', 'j'] as const;
export const RAILS = ['T+', 'T-', 'B-', 'B+'] as const;
/** A breadboard's own power rails. */
export type BoardRail = (typeof RAILS)[number];
/** The eight rails of a rail strip, a loose bar of long conductors (a bus, or extra power). */
export const BUS_RAILS = ['R0', 'R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7'] as const;
export type BusRail = (typeof BUS_RAILS)[number];
/** The end tabs of a rail strip, one per rail: E0 to E7, holes 1–4. */
export const TABS = ['E0', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7'] as const;
export type Tab = (typeof TABS)[number];
export type Rail = BoardRail | BusRail | Tab;
export const isTab = (r: string): r is Tab => /^E[0-7]$/.test(r);
/** Rails whose hole ids put a dot before the position. */
export const isBusRail = (r: string): r is BusRail | Tab => /^[RE][0-7]$/.test(r);

export type HoleId = string;

export type ParsedHole =
  | { kind: 'terminal'; board: string; row: string; col: number }
  | { kind: 'rail'; board: string; rail: Rail; pos: number }
  | { kind: 'free'; id: string };

const TERMINAL = /^(.+)\.([a-j])(\d{1,2})$/;
const RAIL = /^(.+)\.([TB][+-])(\d{1,2})$/;
const BUS = /^(.+)\.([RE][0-7])\.(\d{1,2})$/;

export function parseHole(id: HoleId): ParsedHole {
  const t = TERMINAL.exec(id);
  if (t) {
    const col = Number(t[3]);
    if (col >= 1 && col <= COLUMNS) return { kind: 'terminal', board: t[1], row: t[2], col };
  }
  const r = RAIL.exec(id) ?? BUS.exec(id);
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
      // a rail strip's end tabs: holes 1–2 at one end, 3–4 at the other, two separate tabs
      if (isTab(h.rail)) return h.pos > 4 ? id : `${h.board}.${h.rail}${h.pos <= 2 ? 'a' : 'b'}`;
      return `${h.board}.${h.rail}`;
    case 'free':
      return h.id;
  }
}

export const hole = (board: string, row: string, col: number): HoleId => `${board}.${row}${col}`;
export const railHole = (board: string, rail: Rail, pos: number): HoleId =>
  isBusRail(rail) ? `${board}.${rail}.${pos}` : `${board}.${rail}${pos}`;
