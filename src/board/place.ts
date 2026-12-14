import type { PartInstance } from '../engine/circuit';
import type { PartDef } from '../parts/types';
import { hole, type HoleId } from './breadboard';

/**
 * Pin holes for a DIP part straddling the centre channel with pin 1 at row e,
 * column `col`. Pins 1..n/2 run left to right along row e; the rest come back
 * right to left along row f, as on a real chip seen from above (notch left).
 */
export function dipHoles(def: PartDef, board: string, col: number, rows: readonly [bottom: string, top: string] = ['e', 'f']): Record<string, HoleId> {
  if (def.package.kind !== 'dip') throw new Error(`${def.type} is not a DIP part`);
  const n = def.package.pins;
  const half = n / 2;
  const out: Record<string, HoleId> = {};
  def.pins.forEach((p, i) => {
    out[p.name] = i < half ? hole(board, rows[0], col + i) : hole(board, rows[1], col + (n - 1 - i));
  });
  return out;
}

/**
 * Where a part's two pin rows may sit. Chips straddle the channel on rows e
 * and f. A 7-segment display may sit higher or lower as long as its rows
 * stay on opposite halves, so no two of its pins share a strip: 0.3" apart
 * (e and f) like small displays, or 0.6" apart like the common 0.56" ones.
 */
export function rowPairs(def: PartDef): ReadonlyArray<readonly [string, string]> {
  if (def.type === '7seg')
    return [
      ['e', 'f'],
      ['e', 'i'],
      ['d', 'h'],
      ['c', 'g'],
      ['b', 'f'],
    ];
  return [['e', 'f']];
}

/** A DIP part instance placed with pin 1 at row e, column `col`. */
export function placeDip(id: string, def: PartDef, board: string, col: number, props?: Record<string, unknown>): PartInstance {
  return { id, type: def.type, pins: dipHoles(def, board, col), props };
}
