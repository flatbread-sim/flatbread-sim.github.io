import { dipHoles } from '../board/place';
import type { HoleId } from '../board/breadboard';
import type { Circuit, PartInstance } from '../engine/circuit';
import type { PartDef } from '../parts/types';
import { COLUMNS } from '../board/breadboard';
import { boardOf, localHoleXY, nearestHole, partPos, PITCH, toBench, toLocal, type Pt } from './board/geometry';
import { occupancy } from './store';

/** The next free friendly id: u1, u2… for chips, d1… for LEDs. */
export function nextId(prefix: string, circuit: Circuit): string {
  const used = new Set(circuit.parts.map((p) => p.id));
  for (let n = 1; ; n++) if (!used.has(`${prefix}${n}`)) return `${prefix}${n}`;
}

export type PlaceKind = 'dip' | 'twoLeg' | 'module';

export const placeKind = (def: PartDef): PlaceKind =>
  def.package.kind === 'dip' ? 'dip' : def.type === 'led' || def.type === 'resistor' ? 'twoLeg' : 'module';

/** Size of a module tile, so a new one lands centred under the pointer. */
export const MODULE_SIZE: Record<string, Pt> = { clock: { x: 60, y: 58 }, toggle: { x: 52, y: 44 }, button: { x: 52, y: 44 }, charger: { x: 62, y: 90 } };

export interface Candidate {
  part: PartInstance;
  ok: boolean;
}

const free = (holes: HoleId[], occ: Map<HoleId, string>, self?: string) => holes.every((h) => !occ.has(h) || occ.get(h) === self);

/** A DIP part straddling the channel, centred under the pointer. */
export function dipCandidate(def: PartDef, board: string, pt: Pt, circuit: Circuit, id = nextId(def.type.startsWith('dip') ? 'sw' : 'u', circuit), props?: Record<string, unknown>): Candidate {
  const half = def.package.kind === 'dip' ? def.package.pins / 2 : 0;
  const local = toLocal(boardOf(board), pt);
  const col = Math.round((local.x - 40) / PITCH) + 1 - Math.floor((half - 1) / 2);
  const clamped = Math.max(1, Math.min(COLUMNS - half + 1, col));
  const part: PartInstance = { id, type: def.type, pins: dipHoles(def, board, clamped), props };
  return { part, ok: free(Object.values(part.pins), occupancy(circuit), id) };
}

export function twoLegCandidate(def: PartDef, a: HoleId, b: HoleId, circuit: Circuit): Candidate {
  const [p1, p2] = def.type === 'led' ? ['A', 'K'] : ['1', '2'];
  const part: PartInstance = { id: nextId(def.type === 'led' ? 'd' : 'r', circuit), type: def.type, pins: { [p1]: a, [p2]: b }, props: def.type === 'led' ? { color: 'red' } : undefined };
  return { part, ok: a !== b && free([a, b], occupancy(circuit)) };
}

export function moduleCandidate(def: PartDef, pt: Pt, circuit: Circuit): Candidate {
  const size = MODULE_SIZE[def.type] ?? { x: 50, y: 40 };
  const id = nextId(def.type === 'clock' ? 'clk' : def.type === 'toggle' ? 'in' : def.type === 'button' ? 'btn' : 'm', circuit);
  const pins: Record<string, HoleId> = {};
  for (const pin of def.pins) pins[pin.name] = `${id}.${pin.name}`;
  const props: Record<string, unknown> = { pos: { x: Math.round(pt.x - size.x / 2), y: Math.round(pt.y - size.y / 2) } };
  if (def.type === 'clock') Object.assign(props, { hz: 1, running: true });
  return { part: { id, type: def.type, pins, props }, ok: true };
}

/**
 * Move a part by a pointer offset. Board parts snap to the hole grid and
 * must land on free holes; modules move freely.
 */
export function movedCandidate(def: PartDef, orig: PartInstance, d: Pt, circuit: Circuit): Candidate {
  if (placeKind(def) === 'module') {
    const at = partPos(orig);
    return { part: { ...orig, props: { ...orig.props, pos: { x: Math.round(at.x + d.x), y: Math.round(at.y + d.y) } } }, ok: true };
  }
  const pins: Record<string, HoleId> = {};
  let ok = true;
  for (const [pin, h] of Object.entries(orig.pins)) {
    // Snap the drag in the board's own frame, so a turned board still moves chips along its rows.
    const board = boardOf(h.slice(0, h.indexOf('.')));
    const o = toLocal(board, { x: 0, y: 0 });
    const dl = toLocal(board, d);
    const sx = Math.round((dl.x - o.x) / PITCH) * PITCH;
    const sy = placeKind(def) === 'dip' ? 0 : Math.round((dl.y - o.y) / PITCH) * PITCH;
    const at = localHoleXY(h);
    const next = at && nearestHole(board.id, toBench(board, { x: at.x + sx, y: at.y + sy }), 4);
    if (!next) {
      ok = false;
      pins[pin] = h;
    } else pins[pin] = next;
  }
  const part = { ...orig, pins };
  return { part, ok: ok && free(Object.values(pins), occupancy(circuit), orig.id) };
}
