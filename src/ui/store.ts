import { create } from 'zustand';
import { railHole, type HoleId } from '../board/breadboard';
import type { Circuit, PartInstance, Wire } from '../engine/circuit';
import { Simulator, type FloatingPolicy } from '../engine/simulator';
import { createRegistry } from '../parts/registry';
import { traces } from './frame';
import { starterCircuit } from './starter';

export const registry = createRegistry();

export type { WireStyle } from './board/wirePath';
import type { WireStyle } from './board/wirePath';
export type Tool =
  | { kind: 'select' }
  | { kind: 'wire' }
  /** Placing a part from the palette. Two-leg parts take two taps; `first` is the first hole. */
  | { kind: 'place'; type: string; first?: HoleId };

export const WIRE_COLORS = ['red', 'black', 'orange', 'yellow', 'green', 'blue', 'white'] as const;
export type WireColor = (typeof WIRE_COLORS)[number];

const SAVE_KEY = 'flatbread.circuit.v1';
const PREFS_KEY = 'flatbread.prefs.v1';

export type Theme = 'night' | 'day' | 'mint';

interface Prefs {
  wireStyle: WireStyle;
  wireColor: WireColor;
  floating: FloatingPolicy;
  /** Moving a part carries along wire ends plugged into its strips. */
  wiresFollow: boolean;
  /** Hovering a hole or wire lights up its whole net. */
  netHighlight: boolean;
  theme: Theme;
}

function loadCircuit(): Circuit {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const c = JSON.parse(raw) as Circuit;
      if (c.parts.every((p) => registry.has(p.type))) return c;
    }
  } catch {
    /* a bad save falls back to the starter circuit */
  }
  return starterCircuit();
}

function loadPrefs(): Prefs {
  const fallback: Prefs = { wireStyle: 'curved', wireColor: 'yellow', floating: 'ttl', wiresFollow: true, netHighlight: true, theme: 'night' };
  try {
    return { ...fallback, ...(JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<Prefs>) };
  } catch {
    return fallback;
  }
}

const initial = loadCircuit();
const prefs = loadPrefs();
document.documentElement.dataset.theme = prefs.theme;

/** The one simulator. React reads from it on each animation frame. */
export const sim = new Simulator(initial, registry, { floating: prefs.floating });

interface Store extends Prefs {
  circuit: Circuit;
  past: Circuit[];
  future: Circuit[];
  tool: Tool;
  /** First end of a wire being drawn. */
  wireFrom: HoleId | null;
  selected: { kind: 'part' | 'wire' | 'board'; id: string } | null;
  /** Holes whose values the timing diagram follows. */
  probes: Array<{ hole: HoleId; label: string }>;
  hoverHole: HoleId | null;

  /** Apply a structural edit (undoable). */
  edit(fn: (c: Circuit) => Circuit): void;
  undo(): void;
  redo(): void;
  /** Change a part's props: switches, the charger plug, clock speed. Not undoable. */
  setProps(partId: string, patch: Record<string, unknown>): void;
  setTool(tool: Tool): void;
  setWireFrom(h: HoleId | null): void;
  select(sel: Store['selected']): void;
  setHoverHole(h: HoleId | null): void;
  setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void;
  addProbe(hole: HoleId, label: string): void;
  removeProbe(hole: HoleId): void;
  reset(): void;
  /** Empty the bench: one board and the charger. Undoable. */
  clear(): void;
  /** Power-cycle the circuit: every chip back to its power-up state, wiring untouched. */
  powerCycle(): void;
}

let ids = 0;
export const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(ids++).toString(36)}`;

const save = (c: Circuit) => {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(c));
  } catch {
    /* storage full or blocked: keep working */
  }
};

export const useStore = create<Store>((set, get) => ({
  ...prefs,
  circuit: initial,
  past: [],
  future: [],
  tool: { kind: 'select' },
  wireFrom: null,
  selected: null,
  probes: [
    { hole: 'clk.OUT', label: 'CLK' },
    { hole: 'b1.h9', label: 'QA' },
    { hole: 'b1.h10', label: 'QB' },
    { hole: 'b1.h11', label: 'QC' },
    { hole: 'b1.h12', label: 'QD' },
  ],
  hoverHole: null,

  edit(fn) {
    const before = get().circuit;
    const after = fn(before);
    if (after === before) return;
    sim.setCircuit(after);
    save(after);
    set({ circuit: after, past: [...get().past.slice(-99), before], future: [] });
  },
  undo() {
    const { past, circuit, future } = get();
    const prev = past[past.length - 1];
    if (!prev) return;
    sim.setCircuit(prev);
    save(prev);
    set({ circuit: prev, past: past.slice(0, -1), future: [circuit, ...future], selected: null });
  },
  redo() {
    const { past, circuit, future } = get();
    const next = future[0];
    if (!next) return;
    sim.setCircuit(next);
    save(next);
    set({ circuit: next, past: [...past, circuit], future: future.slice(1), selected: null });
  },
  setProps(partId, patch) {
    sim.setProps(partId, patch);
    const circuit = {
      ...get().circuit,
      parts: get().circuit.parts.map((p) => (p.id === partId ? { ...p, props: { ...(p.props ?? {}), ...patch } } : p)),
    };
    save(circuit);
    set({ circuit });
  },
  setTool: (tool) => set({ tool, wireFrom: null }),
  setWireFrom: (wireFrom) => set({ wireFrom }),
  select: (selected) => set({ selected }),
  setHoverHole: (hoverHole) => set({ hoverHole }),
  setPref(key, value) {
    if (key === 'floating') sim.setFloatingPolicy(value as FloatingPolicy);
    set({ [key]: value } as Partial<Store>);
    const { wireStyle, wireColor, floating, wiresFollow, netHighlight, theme } = get();
    if (key === 'theme') document.documentElement.dataset.theme = value as string;
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ wireStyle, wireColor, floating, wiresFollow, netHighlight, theme }));
    } catch {
      /* private mode: keep the choice for this visit */
    }
  },
  addProbe(hole, label) {
    if (get().probes.some((p) => p.hole === hole)) return;
    set({ probes: [...get().probes, { hole, label }].slice(-8) });
  },
  removeProbe: (hole) => set({ probes: get().probes.filter((p) => p.hole !== hole) }),
  reset() {
    get().edit(() => starterCircuit());
  },
  clear() {
    get().edit((c) => {
      const charger = c.parts.find((p) => p.type === 'charger');
      return {
        boards: [{ id: 'b1', name: 'Main board' }],
        parts: [{ id: charger?.id ?? 'psu', type: 'charger', pins: defaultChargerPins('b1'), props: { plugged: true } }],
        wires: [],
      };
    });
    get().select(null);
  },
  powerCycle() {
    sim.setCircuit({ ...get().circuit, parts: [] });
    sim.setCircuit(get().circuit);
    traces.clear();
  },
}));

// ------------------------------------------------------------ edit helpers

export const addWire = (c: Circuit, w: Omit<Wire, 'id'>): Circuit => ({ ...c, wires: [...c.wires, { ...w, id: newId('w') }] });
export const addPart = (c: Circuit, p: PartInstance): Circuit => ({ ...c, parts: [...c.parts, p] });
export const removeItem = (c: Circuit, id: string): Circuit => ({
  ...c,
  parts: c.parts.filter((p) => p.id !== id),
  // Wires plugged into a removed module's jack go with it.
  wires: c.wires.filter((w) => w.id !== id && !w.a.startsWith(`${id}.`) && !w.b.startsWith(`${id}.`)),
});
export const updatePart = (c: Circuit, id: string, fn: (p: PartInstance) => PartInstance): Circuit => ({
  ...c,
  parts: c.parts.map((p) => (p.id === id ? fn(p) : p)),
});

/** Which part leg or wire end sits in each hole, so two leads never share one. */
export function occupancy(c: Circuit): Map<HoleId, string> {
  const m = new Map<HoleId, string>();
  for (const p of c.parts) for (const h of Object.values(p.pins)) m.set(h, p.id);
  for (const w of c.wires) {
    m.set(w.a, w.id);
    m.set(w.b, w.id);
  }
  return m;
}

export const defaultChargerPins = (board: string) => ({ '+': railHole(board, 'T+', 1), '-': railHole(board, 'T-', 1) });
