import type { PartDef, PinDef } from '../parts/types';
import type { GateKind } from '../parts/gates';

/**
 * A custom chip: a little schematic built in the gate lab from bare gates,
 * 74LS chips and other custom chips, with named input and output pins.
 * Saved with the circuit, placed on a board like any DIP chip, and simulated
 * by plugging its real insides back into the circuit (never a black box).
 */
export type LabEl =
  /** `init` is the value the gate's output starts at on power-up, for gates in a latch. */
  | { id: string; kind: 'gate'; gate: GateKind; n: number; x: number; y: number; init?: '0' | '1' }
  /** A wire tied high (+5 V) or low (ground). */
  | { id: string; kind: 'tie'; level: '0' | '1'; x: number; y: number }
  | { id: string; kind: 'in' | 'out'; name: string; x: number; y: number }
  /** A whole chip inside the chip: a 74LS part or another custom chip. Its power is wired for you. */
  | { id: string; kind: 'block'; type: string; x: number; y: number };

/** A wire between two ports, each written `elementId:port`. Pins have the single port `P`. */
export interface LabWire {
  id: string;
  a: string;
  b: string;
}

export interface ChipDesign {
  id: string;
  name: string;
  elements: LabEl[];
  wires: LabWire[];
  /** Pin element ids in pin-number order (power pins excluded). Missing: inputs then outputs, top to bottom. */
  order?: string[];
  /** Where VCC and GND go, for chips like the 74LS76 that break the usual corners. */
  power?: { vcc: number; gnd: number; size: number };
  /** For starters: what to notice, shown in the lab panel. */
  note?: string;
}

export const CUSTOM = 'custom:';
export const customType = (id: string) => `${CUSTOM}${id}`;
export const isCustom = (type: string) => type.startsWith(CUSTOM);
export const customId = (type: string) => type.slice(CUSTOM.length);

/** How a chip is labelled: its part number, or a custom chip's own name. */
export const chipLabel = (def: PartDef) => (isCustom(def.type) ? def.title : def.type);

export const pinEls = (d: ChipDesign) => d.elements.filter((e): e is Extract<LabEl, { kind: 'in' | 'out' }> => e.kind === 'in' || e.kind === 'out');

/** The pin elements in pin order. */
export function pinOrder(d: ChipDesign) {
  const pins = pinEls(d);
  const byId = new Map(pins.map((p) => [p.id, p]));
  const listed = (d.order ?? []).map((id) => byId.get(id)).filter((p): p is NonNullable<typeof p> => !!p);
  const rest = pins
    .filter((p) => !listed.includes(p))
    .sort((a, b) => (a.kind === b.kind ? a.y - b.y || a.x - b.x : a.kind === 'in' ? -1 : 1));
  return [...listed, ...rest];
}

export interface Pinout {
  /** DIP pin count: even, at least 8. */
  size: number;
  /** Pin definitions in pin-number order: the chip's pins, GND, VCC and NC fillers. */
  pins: PinDef[];
  /** The lab pin element behind each named chip pin. */
  element: Record<string, string>;
}

/**
 * Lay the chip's pins out like a 74-series part: GND at the last pin of the
 * bottom row, VCC at the last pin overall, the rest in order around them.
 */
export function pinout(d: ChipDesign): Pinout {
  const pins = pinOrder(d);
  const size = d.power?.size ?? Math.max(8, pins.length + 2 + ((pins.length + 2) % 2));
  const gndAt = d.power?.gnd ?? size / 2;
  const vccAt = d.power?.vcc ?? size;
  const out: PinDef[] = [];
  const element: Record<string, string> = {};
  let k = 0;
  let nc = 0;
  for (let n = 1; n <= size; n++) {
    if (n === gndAt) out.push({ name: 'GND', dir: 'gnd' });
    else if (n === vccAt) out.push({ name: 'VCC', dir: 'vcc' });
    else if (k < pins.length) {
      const p = pins[k++];
      out.push({ name: p.name, dir: p.kind === 'in' ? 'in' : 'out' });
      element[p.name] = p.id;
    } else out.push({ name: `NC${++nc}`, dir: 'passive' });
  }
  return { size, pins: out, element };
}

/**
 * The part definition the bench sees for a custom chip: a shell with the
 * chip's pinout that reads its inputs (for warnings) and drives nothing.
 * The gates inside do the work.
 */
export function shellDef(d: ChipDesign): PartDef {
  const p = pinout(d);
  return {
    type: customType(d.id),
    title: d.name,
    description: `Your custom chip: ${pinEls(d).length} pins, built in the gate lab.`,
    category: 'custom',
    package: { kind: 'dip', pins: p.size },
    pins: p.pins,
    delayNs: 0,
    evaluate: () => ({}),
  };
}

/** Pin names must be unique and non-empty; returns the problems found. */
export function designProblems(d: ChipDesign): string[] {
  const out: string[] = [];
  const names = pinEls(d).map((p) => p.name.trim());
  if (!names.length) out.push('Add at least one input or output pin.');
  if (names.some((n) => !n)) out.push('Every pin needs a name.');
  const dup = names.find((n, i) => n && names.indexOf(n) !== i);
  if (dup) out.push(`Two pins are both called "${dup}".`);
  if (names.some((n) => n === 'VCC' || n === 'GND' || /^NC\d+$/.test(n))) out.push('VCC, GND and NC are reserved pin names.');
  return out;
}

/** Custom chip ids this design uses, directly or inside its blocks. */
export function uses(d: ChipDesign, lib: Map<string, ChipDesign>, seen = new Set<string>()): Set<string> {
  for (const e of d.elements) {
    if (e.kind !== 'block' || !isCustom(e.type)) continue;
    const id = customId(e.type);
    if (seen.has(id)) continue;
    seen.add(id);
    const inner = lib.get(id);
    if (inner) uses(inner, lib, seen);
  }
  return seen;
}
