import type { HoleId } from '../board/breadboard';
import type { Props } from '../parts/types';
import type { ChipDesign } from '../lab/model';

/**
 * The circuit document: what is placed and wired. This is what gets saved,
 * shared and undone. The simulator derives everything else from it.
 */
export interface PartInstance {
  id: string;
  type: string;
  /** The hole each pin sits in, by pin name. */
  pins: Record<string, HoleId>;
  props?: Props;
}

export interface Wire {
  id: string;
  a: HoleId;
  b: HoleId;
  color?: string;
  /**
   * A shape the user dragged the wire into, its ends staying put. An offset
   * from the midpoint of the two ends, so it rides along when the ends move.
   * Curved wires: the bow's control point. Straight wires: where the middle
   * run sits, across ('h', at y) or down ('v', at x). Spaghetti ignores it.
   */
  bend?: WireBend;
}

export interface WireBend {
  x: number;
  y: number;
  dir?: 'h' | 'v';
}

export interface Board {
  id: string;
  name?: string;
  /**
   * 'board' is a full 830-point breadboard; 'rails' is a rail strip, eight
   * long rails R0–R7 for a bus or extra power; 'strip' is the older loose
   * pair of power rails (T+ and T-), still loaded from saved benches.
   */
  kind?: 'board' | 'strip' | 'rails';
  /** Where the board sits on the bench (its top-left before rotation), in drawing units. */
  x?: number;
  y?: number;
  /** Quarter turns about the board's centre, in degrees: 0, 90, 180 or 270. */
  rot?: number;
}

export interface Circuit {
  boards: Board[];
  parts: PartInstance[];
  wires: Wire[];
  /** A name and notes shown on the bench panel, set by the examples. Paragraphs split on blank lines. */
  info?: { title: string; description: string };
  /** Custom chips built in the gate lab, placeable as `custom:<id>` parts. */
  chips?: ChipDesign[];
}

export const emptyCircuit = (): Circuit => ({ boards: [], parts: [], wires: [] });
