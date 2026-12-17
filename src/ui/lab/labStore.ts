import { create } from 'zustand';
import type { Logic } from '../../engine/logic';
import { Simulator } from '../../engine/simulator';
import { endpointNode, labCircuit, labPinNode, LAB_PREFIX } from '../../lab/expand';
import type { ChipDesign } from '../../lab/model';
import type { GateKind } from '../../parts/gates';
import { libOf } from '../../lab/lsDesigns';
import { newId, registry, useStore } from '../store';

/** What the lab palette places: an element without its id and position. */
export type LabTemplate = { kind: 'gate'; gate: GateKind; n: number } | { kind: 'tie'; level: '0' | '1' } | { kind: 'in' | 'out' } | { kind: 'block'; type: string };

export type LabTool = { kind: 'select' } | { kind: 'wire' } | { kind: 'place'; what: LabTemplate };
export type LabSel = { kind: 'el' | 'wire'; id: string } | null;

const LAB_KEY = 'flatbread.lab.v1';

export const halfAdder = (): ChipDesign => ({
  id: newId('c'),
  name: 'Half adder',
  elements: [
    { id: 'i1', kind: 'in', name: 'A', x: 40, y: 60 },
    { id: 'i2', kind: 'in', name: 'B', x: 40, y: 140 },
    { id: 'g1', kind: 'gate', gate: 'xor', n: 2, x: 200, y: 50 },
    { id: 'g2', kind: 'gate', gate: 'and', n: 2, x: 200, y: 150 },
    { id: 'o1', kind: 'out', name: 'S', x: 340, y: 60 },
    { id: 'o2', kind: 'out', name: 'C', x: 340, y: 160 },
  ],
  wires: [
    { id: 'w1', a: 'i1:P', b: 'g1:A' },
    { id: 'w2', a: 'i2:P', b: 'g1:B' },
    { id: 'w3', a: 'i1:P', b: 'g2:A' },
    { id: 'w4', a: 'i2:P', b: 'g2:B' },
    { id: 'w5', a: 'g1:Y', b: 'o1:P' },
    { id: 'w6', a: 'g2:Y', b: 'o2:P' },
  ],
});

export const blankChip = (): ChipDesign => ({ id: newId('c'), name: 'New chip', elements: [], wires: [] });

interface Saved {
  draft: ChipDesign;
  inputs: Record<string, boolean>;
}

function load(): Saved {
  try {
    const raw = localStorage.getItem(LAB_KEY);
    if (raw) {
      const s = JSON.parse(raw) as Saved;
      if (s.draft?.elements && s.draft.wires) return { draft: s.draft, inputs: s.inputs ?? {} };
    }
  } catch {
    /* start fresh */
  }
  return { draft: halfAdder(), inputs: {} };
}

const lib = () => libOf(useStore.getState().circuit.chips);
const build = (d: ChipDesign, inputs: Record<string, boolean>) => labCircuit(d, inputs, registry, lib());

const start = load();

/** The lab's own simulator: the design on the lab bench, powered, with a switch behind each input pin. */
export const labSim = new Simulator(build(start.draft, start.inputs), registry, { floating: useStore.getState().floating });
labSim.advance(1e5);

/** The value on a port of the design being edited. */
export function labValue(d: ChipDesign, ep: string): Logic {
  const node = endpointNode(d, ep, LAB_PREFIX, (el) => labPinNode(el.id));
  return node ? labSim.holeValue(node) : 'Z';
}

interface LabStore extends Saved {
  tool: LabTool;
  sel: LabSel;
  /** First end of a wire being drawn: `elId:port`. */
  wireFrom: string | null;
  past: ChipDesign[];
  future: ChipDesign[];
  /** The design as last saved to the chip library, to tell when there are unsaved changes. */
  savedJson: string | null;
  /** Bumped when the simulator settles after a change, so views redraw. */
  tick: number;
  change(fn: (d: ChipDesign) => ChipDesign, record?: boolean): void;
  /** Remember the design before a drag so the whole drag undoes in one step. */
  checkpoint(): void;
  undo(): void;
  redo(): void;
  setTool(t: LabTool): void;
  select(s: LabSel): void;
  setWireFrom(ep: string | null): void;
  toggleInput(id: string): void;
  open(d: ChipDesign, saved: boolean): void;
  markSaved(): void;
}

function persist(s: Saved) {
  try {
    localStorage.setItem(LAB_KEY, JSON.stringify({ draft: s.draft, inputs: s.inputs }));
  } catch {
    /* keep working */
  }
}

function settle(d: ChipDesign, inputs: Record<string, boolean>) {
  labSim.setCircuit(build(d, inputs));
  labSim.advance(1e5);
}

export const useLab = create<LabStore>((set, get) => ({
  ...start,
  tool: { kind: 'select' },
  sel: null,
  wireFrom: null,
  past: [],
  future: [],
  savedJson: (useStore.getState().circuit.chips ?? []).some((c) => JSON.stringify(c) === JSON.stringify(start.draft)) ? JSON.stringify(start.draft) : null,
  tick: 0,

  change(fn, record = true) {
    const before = get().draft;
    const draft = fn(before);
    if (draft === before) return;
    settle(draft, get().inputs);
    persist({ draft, inputs: get().inputs });
    set({ draft, tick: get().tick + 1, ...(record ? { past: [...get().past.slice(-99), before], future: [] } : {}) });
  },
  checkpoint() {
    set({ past: [...get().past.slice(-99), get().draft], future: [] });
  },
  undo() {
    const { past, draft, future } = get();
    const prev = past[past.length - 1];
    if (!prev) return;
    settle(prev, get().inputs);
    persist({ draft: prev, inputs: get().inputs });
    set({ draft: prev, past: past.slice(0, -1), future: [draft, ...future], sel: null, tick: get().tick + 1 });
  },
  redo() {
    const { past, draft, future } = get();
    const next = future[0];
    if (!next) return;
    settle(next, get().inputs);
    persist({ draft: next, inputs: get().inputs });
    set({ draft: next, past: [...past, draft], future: future.slice(1), sel: null, tick: get().tick + 1 });
  },
  setTool: (tool) => set({ tool, wireFrom: null }),
  select: (sel) => set({ sel }),
  setWireFrom: (wireFrom) => set({ wireFrom }),
  toggleInput(id) {
    const inputs = { ...get().inputs, [id]: !get().inputs[id] };
    try {
      labSim.setProps(`lab~in~${id}`, { on: inputs[id] });
      labSim.advance(1e5);
    } catch {
      settle(get().draft, inputs);
    }
    persist({ draft: get().draft, inputs });
    set({ inputs, tick: get().tick + 1 });
  },
  open(d, saved) {
    const draft = structuredClone(d);
    settle(draft, {});
    persist({ draft, inputs: {} });
    // Opening or clearing is one undo step, so a stray tap never loses a draft.
    set({ draft, inputs: {}, past: [...get().past.slice(-99), get().draft], future: [], sel: null, wireFrom: null, tool: { kind: 'select' }, savedJson: saved ? JSON.stringify(draft) : null, tick: get().tick + 1 });
  },
  markSaved: () => set({ savedJson: JSON.stringify(get().draft) }),
}));

/** The next free element id with this prefix: g1, g2… */
export function nextElId(d: ChipDesign, prefix: string) {
  const used = new Set([...d.elements.map((e) => e.id), ...d.wires.map((w) => w.id)]);
  for (let n = 1; ; n++) if (!used.has(`${prefix}${n}`)) return `${prefix}${n}`;
}

/** A fresh pin name: A, B, C… for inputs, Y, Y2, Y3… for outputs. */
export function nextPinName(d: ChipDesign, kind: 'in' | 'out') {
  const used = new Set(d.elements.flatMap((e) => (e.kind === 'in' || e.kind === 'out' ? [e.name] : [])));
  if (kind === 'in') {
    for (const c of 'ABCDEFGHIJKLMNOPRSTUVWX') if (!used.has(c)) return c;
    for (let n = 1; ; n++) if (!used.has(`IN${n}`)) return `IN${n}`;
  }
  if (!used.has('Y')) return 'Y';
  for (let n = 2; ; n++) if (!used.has(`Y${n}`)) return `Y${n}`;
}

/** Remove an element and every wire on its ports. */
export const removeEl = (d: ChipDesign, id: string): ChipDesign => ({
  ...d,
  elements: d.elements.filter((e) => e.id !== id),
  wires: d.wires.filter((w) => !w.a.startsWith(`${id}:`) && !w.b.startsWith(`${id}:`)),
  order: d.order?.filter((x) => x !== id),
});
