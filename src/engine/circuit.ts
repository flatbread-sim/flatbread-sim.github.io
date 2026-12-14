import type { HoleId } from '../board/breadboard';
import type { Props } from '../parts/types';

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
}

export interface Board {
  id: string;
  name?: string;
}

export interface Circuit {
  boards: Board[];
  parts: PartInstance[];
  wires: Wire[];
}

export const emptyCircuit = (): Circuit => ({ boards: [], parts: [], wires: [] });
