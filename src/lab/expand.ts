import type { HoleId } from '../board/breadboard';
import type { Circuit, PartInstance, Wire } from '../engine/circuit';
import { gateType, GATE_INPUTS } from '../parts/gates';
import type { PartDef } from '../parts/types';
import { customId, isCustom, type ChipDesign, type LabEl } from './model';

/**
 * Flattening: a custom chip's insides become ordinary parts and wires in the
 * simulator, with ids prefixed by the chip instance (`u5/g2`). Their nodes are
 * free hole ids such as `u5/g2:A`, which the breadboard never uses.
 */
export interface Ctx {
  registry: Map<string, PartDef>;
  lib: Map<string, ChipDesign>;
  parts: PartInstance[];
  wires: Wire[];
}

type PinNode = (el: Extract<LabEl, { kind: 'in' | 'out' }>) => HoleId;

const MAX_DEPTH = 8;

/** The node a port sits on: a pin's node, or the element's own port node. */
export function endpointNode(d: ChipDesign, endpoint: string, prefix: string, pinNode: PinNode): HoleId | null {
  const id = endpoint.slice(0, endpoint.indexOf(':'));
  const el = d.elements.find((e) => e.id === id);
  if (!el) return null;
  if (el.kind === 'in' || el.kind === 'out') return pinNode(el);
  return `${prefix}${endpoint}`;
}

export function expandDesign(d: ChipDesign, prefix: string, pinNode: PinNode, vcc: HoleId, gnd: HoleId, ctx: Ctx, depth = 0) {
  if (depth > MAX_DEPTH) return;
  for (const el of d.elements) {
    if (el.kind === 'gate') {
      const n = el.gate === 'not' ? 1 : el.n;
      const pins: Record<string, HoleId> = { Y: `${prefix}${el.id}:Y`, VCC: vcc, GND: gnd };
      GATE_INPUTS.slice(0, n).forEach((p) => (pins[p] = `${prefix}${el.id}:${p}`));
      ctx.parts.push({ id: `${prefix}${el.id}`, type: gateType(el.gate, n), pins });
    } else if (el.kind === 'block') {
      const def = ctx.registry.get(el.type);
      if (!def) continue;
      const pins: Record<string, HoleId> = {};
      for (const p of def.pins) pins[p.name] = p.dir === 'vcc' ? vcc : p.dir === 'gnd' ? gnd : `${prefix}${el.id}:${p.name}`;
      ctx.parts.push({ id: `${prefix}${el.id}`, type: el.type, pins });
      if (isCustom(el.type)) {
        const inner = ctx.lib.get(customId(el.type));
        if (inner) expandDesign(inner, `${prefix}${el.id}/`, (p) => `${prefix}${el.id}:${p.name}`, vcc, gnd, ctx, depth + 1);
      }
    }
  }
  for (const w of d.wires) {
    const a = endpointNode(d, w.a, prefix, pinNode);
    const b = endpointNode(d, w.b, prefix, pinNode);
    if (a && b) ctx.wires.push({ id: `${prefix}${w.id}`, a, b });
  }
}

/** The circuit the simulator runs: the bench plus the insides of every custom chip on it. */
export function expandCircuit(c: Circuit, registry: Map<string, PartDef>): Circuit {
  const lib = new Map((c.chips ?? []).map((d) => [d.id, d]));
  if (!c.parts.some((p) => isCustom(p.type))) return c;
  const ctx: Ctx = { registry, lib, parts: [], wires: [] };
  for (const part of c.parts) {
    if (!isCustom(part.type)) continue;
    const d = lib.get(customId(part.type));
    if (!d) continue;
    expandDesign(d, `${part.id}/`, (el) => part.pins[el.name] ?? `${part.id}:${el.name}`, part.pins.VCC, part.pins.GND, ctx);
  }
  return { ...c, parts: [...c.parts, ...ctx.parts], wires: [...c.wires, ...ctx.wires] };
}

export const LAB_VCC = 'lab~vcc';
export const LAB_GND = 'lab~gnd';
export const labPinNode = (id: string) => `lab~p~${id}`;
export const LAB_PREFIX = 'lab/';

/**
 * A design on the lab bench: powered for you, with a switch behind every
 * input pin so you can flip it and watch the outputs.
 */
export function labCircuit(d: ChipDesign, inputs: Record<string, boolean>, registry: Map<string, PartDef>, lib: Map<string, ChipDesign>): Circuit {
  const ctx: Ctx = { registry, lib, parts: [], wires: [] };
  ctx.parts.push({ id: 'lab~psu', type: 'charger', pins: { '+': LAB_VCC, '-': LAB_GND }, props: { plugged: true } });
  for (const el of d.elements) {
    if (el.kind === 'in') ctx.parts.push({ id: `lab~in~${el.id}`, type: 'toggle', pins: { OUT: labPinNode(el.id) }, props: { on: inputs[el.id] === true } });
  }
  expandDesign(d, LAB_PREFIX, (el) => labPinNode(el.id), LAB_VCC, LAB_GND, ctx);
  return { boards: [], parts: ctx.parts, wires: ctx.wires };
}
