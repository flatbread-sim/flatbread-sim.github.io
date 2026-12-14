import type { PartInstance } from '../engine/circuit';
import type { PartDef } from '../parts/types';
import { hole, type HoleId } from './breadboard';

/**
 * Pin holes for a DIP part straddling the centre channel with pin 1 at row e,
 * column `col`. Pins 1..n/2 run left to right along row e; the rest come back
 * right to left along row f, as on a real chip seen from above (notch left).
 */
export function dipHoles(def: PartDef, board: string, col: number): Record<string, HoleId> {
  if (def.package.kind !== 'dip') throw new Error(`${def.type} is not a DIP part`);
  const n = def.package.pins;
  const half = n / 2;
  const out: Record<string, HoleId> = {};
  def.pins.forEach((p, i) => {
    out[p.name] = i < half ? hole(board, 'e', col + i) : hole(board, 'f', col + (n - 1 - i));
  });
  return out;
}

/** A DIP part instance placed with pin 1 at row e, column `col`. */
export function placeDip(id: string, def: PartDef, board: string, col: number, props?: Record<string, unknown>): PartInstance {
  return { id, type: def.type, pins: dipHoles(def, board, col), props };
}
