import type { LabEl } from '../../lab/model';
import type { PartDef, PinDef } from '../../parts/types';
import { fixedInputs } from '../../parts/gates';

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

export const gateInputs = (el: Extract<LabEl, { kind: 'gate' }>) => fixedInputs(el.gate) ?? el.n;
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
  if (el.kind === 'tie') return { x: el.x, y: el.y, w: 40, h: 20 };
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
  if (el.kind === 'tie') return [{ name: 'Y', x: el.x + 40, y: el.y + 10, side: 'r' }];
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
export function wireRoute(a: Port, b: Port, lane?: number, back = 0): string {
  // Run from the output-ish (right side) end when there is one.
  const [p, q] = a.side === 'l' && b.side === 'r' ? [b, a] : [a, b];
  const out = p.side === 'r' ? 1 : -1;
  const inn = q.side === 'l' ? -1 : 1;
  if (out === 1 && inn === -1 && q.x > p.x + 10) {
    const mx = lane === undefined ? snap((p.x + q.x) / 2) : Math.min(q.x - 10, p.x + 10 + lane * 10);
    return p.y === q.y ? `M${p.x} ${p.y}H${q.x}` : `M${p.x} ${p.y}H${mx}V${q.y}H${q.x}`;
  }
  // Going backwards: step out, around and in.
  // `back` spreads several such wires apart so different nets never share a line.
  const x1 = p.x + out * (8 + 4 * back);
  const x2 = q.x + inn * (8 + 4 * back);
  const my = snap((p.y + q.y) / 2) + (p.y === q.y ? 20 : 0) + 4 * back;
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

export interface Route {
  d: string;
  /** Junction dots where one net branches. */
  dots: Array<{ x: number; y: number }>;
}

/**
 * Route every wire. Wires from the same output share one vertical trunk; each
 * output in a column gets its own lane, so different nets never run on top
 * of each other and look joined.
 */
export function routeWires(wires: Array<{ id: string; a: string; b: string }>, els: Map<string, LabEl>, registry: Map<string, PartDef>): Map<string, Route> {
  const ends = wires.map((w) => {
    const a = endpointXY(els, w.a, registry);
    const b = endpointXY(els, w.b, registry);
    if (!a || !b) return null;
    const [p, q, src] = a.side === 'l' && b.side === 'r' ? [b, a, w.b] : [a, b, w.a];
    return { w, p, q, src };
  });
  // Lanes: sources in the same column, top to bottom, that drive a wire going right.
  const bySrc = new Map<string, { p: Port; qs: Port[] }>();
  for (const e of ends) {
    if (!e || e.p.side !== 'r' || e.q.side !== 'l' || e.q.x <= e.p.x + 10) continue;
    const g = bySrc.get(e.src) ?? { p: e.p, qs: [] };
    g.qs.push(e.q);
    bySrc.set(e.src, g);
  }
  const lane = new Map<string, number>();
  const cols = new Map<number, string[]>();
  for (const [src, g] of bySrc) cols.set(g.p.x, [...(cols.get(g.p.x) ?? []), src]);
  for (const srcs of cols.values()) {
    // Straight-across-only sources need no lane.
    const need = srcs.filter((s) => bySrc.get(s)!.qs.some((q) => q.y !== bySrc.get(s)!.p.y));
    need.sort((a, b) => bySrc.get(a)!.p.y - bySrc.get(b)!.p.y).forEach((s, i) => lane.set(s, i));
  }
  const out = new Map<string, Route>();
  const backs = new Map<number, number>();
  for (const e of ends) {
    if (!e) continue;
    const l = lane.get(e.src);
    const forward = e.p.side === 'r' && e.q.side === 'l' && e.q.x > e.p.x + 10;
    let back = 0;
    if (!forward) {
      back = backs.get(e.q.x) ?? 0;
      backs.set(e.q.x, back + 1);
    }
    const d = wireRoute(e.p, e.q, l, back % 4);
    const dots: Route['dots'] = [];
    const g = bySrc.get(e.src);
    if (g && l !== undefined && g.qs.length > 1 && e.q.y !== e.p.y) {
      const mx = Math.min(e.q.x - 10, e.p.x + 10 + l * 10);
      const ys = [g.p.y, ...g.qs.map((q) => q.y)];
      const lo = Math.min(...ys);
      const hi = Math.max(...ys);
      if (e.q.y > lo && e.q.y < hi) dots.push({ x: mx, y: e.q.y });
      if (g.p.y > lo && g.p.y < hi) dots.push({ x: mx, y: g.p.y });
    }
    out.set(e.w.id, { d, dots });
  }
  return out;
}
