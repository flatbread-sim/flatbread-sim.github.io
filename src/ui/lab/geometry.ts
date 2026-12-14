import type { LabEl } from '../../lab/model';
import type { PartDef, PinDef } from '../../parts/types';

/** Gate lab drawing grid: every port sits on a multiple of 10. */
export const GRID = 10;
export const snap = (v: number) => Math.round(v / GRID) * GRID;

export interface Port {
  /** The port name: a gate's A..D or Y, a chip pin name, or P for a pin element. */
  name: string;
  x: number;
  y: number;
  side: 'l' | 'r';
  pin?: PinDef;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const gateInputs = (el: Extract<LabEl, { kind: 'gate' }>) => (el.gate === 'not' ? 1 : el.n);
export const gateHeight = (n: number) => (n === 1 ? 20 : n * 20);

/** A block's pins split into sides: inputs on the left, the rest on the right. Power is wired for you. */
export function blockSides(def: PartDef) {
  const pins = def.pins.filter((p) => p.dir !== 'vcc' && p.dir !== 'gnd' && !/^NC\d+$/.test(p.name));
  return { left: pins.filter((p) => p.dir === 'in'), right: pins.filter((p) => p.dir !== 'in') };
}

export const BLOCK_W = 110;
export const BLOCK_HEAD = 24;

export function elBox(el: LabEl, registry: Map<string, PartDef>): Box {
  if (el.kind === 'gate') {
    const h = gateHeight(gateInputs(el));
    return el.gate === 'not' ? { x: el.x, y: el.y - 6, w: 60, h: h + 12 } : { x: el.x, y: el.y, w: 60, h };
  }
  if (el.kind === 'in' || el.kind === 'out') return { x: el.x, y: el.y, w: 60, h: 20 };
  const def = registry.get((el as Extract<LabEl, { kind: 'block' }>).type);
  const { left, right } = def ? blockSides(def) : { left: [], right: [] };
  return { x: el.x, y: el.y, w: BLOCK_W, h: BLOCK_HEAD + Math.max(left.length, right.length, 1) * 20 };
}

export function elPorts(el: LabEl, registry: Map<string, PartDef>): Port[] {
  if (el.kind === 'gate') {
    const n = gateInputs(el);
    const h = gateHeight(n);
    const ins = ['A', 'B', 'C', 'D'].slice(0, n).map((name, i) => ({ name, x: el.x, y: el.y + 10 + 20 * i, side: 'l' as const }));
    return [...ins, { name: 'Y', x: el.x + 60, y: el.y + h / 2, side: 'r' }];
  }
  if (el.kind === 'in') return [{ name: 'P', x: el.x + 60, y: el.y + 10, side: 'r' }];
  if (el.kind === 'out') return [{ name: 'P', x: el.x, y: el.y + 10, side: 'l' }];
  const def = registry.get((el as Extract<LabEl, { kind: 'block' }>).type);
  if (!def) return [];
  const { left, right } = blockSides(def);
  return [
    ...left.map((pin, i) => ({ name: pin.name, x: el.x, y: el.y + BLOCK_HEAD + 10 + 20 * i, side: 'l' as const, pin })),
    ...right.map((pin, i) => ({ name: pin.name, x: el.x + BLOCK_W, y: el.y + BLOCK_HEAD + 10 + 20 * i, side: 'r' as const, pin })),
  ];
}

/** Where an endpoint `elId:port` sits. */
export function endpointXY(els: Map<string, LabEl>, ep: string, registry: Map<string, PartDef>): Port | null {
  const i = ep.indexOf(':');
  const el = els.get(ep.slice(0, i));
  if (!el) return null;
  const name = ep.slice(i + 1);
  return elPorts(el, registry).find((p) => p.name === name) ?? null;
}

/** An orthogonal route between two ports, leaving each one outward. */
export function wireRoute(a: Port, b: Port): string {
  // Run from the output-ish (right side) end when there is one.
  const [p, q] = a.side === 'l' && b.side === 'r' ? [b, a] : [a, b];
  const out = p.side === 'r' ? 1 : -1;
  const inn = q.side === 'l' ? -1 : 1;
  if (out === 1 && inn === -1 && q.x > p.x + 10) {
    const mx = snap((p.x + q.x) / 2);
    return `M${p.x} ${p.y}H${mx}V${q.y}H${q.x}`;
  }
  // Going backwards: step out, around and in.
  const x1 = p.x + out * 10;
  const x2 = q.x + inn * 10;
  const my = snap((p.y + q.y) / 2) + (p.y === q.y ? 20 : 0);
  return `M${p.x} ${p.y}H${x1}V${my}H${x2}V${q.y}H${q.x}`;
}

export function bounds(boxes: Box[]): Box {
  if (!boxes.length) return { x: 0, y: 0, w: 400, h: 300 };
  const x0 = Math.min(...boxes.map((b) => b.x));
  const y0 = Math.min(...boxes.map((b) => b.y));
  const x1 = Math.max(...boxes.map((b) => b.x + b.w));
  const y1 = Math.max(...boxes.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
