import { create } from 'zustand';
import { railHole, type HoleId } from '../board/breadboard';
import type { Circuit, PartInstance, Wire } from '../engine/circuit';
import { Simulator, type FloatingPolicy } from '../engine/simulator';
import { createRegistry } from '../parts/registry';
import { TEMPLATES } from './examples/templates';
import { dipHoles } from '../board/place';
import { customType, shellDef, isCustom, customId, uses, type ChipDesign } from '../lab/model';
import { expandCircuit } from '../lab/expand';
import { libOf, lsDesign } from '../lab/lsDesigns';
import type { Warning } from '../engine/simulator';
import { traces } from './frame';
import { starterCircuit } from './starter';
import { forgetCurrent } from './saves';
import { holeStillThere, removeBoard, removePart, removeWire } from './remove';

export const registry = createRegistry();

/** Register the bench shell of every custom chip the circuit carries. */
export function syncChips(c: Circuit) {
  for (const d of c.chips ?? []) registry.set(customType(d.id), shellDef(d));
}

/** What the simulator runs: the bench with every custom chip's insides plugged in. */
export function simCircuit(c: Circuit): Circuit {
  syncChips(c);
  return expandCircuit(c, registry);
}

/** The top-level part a simulator part belongs to: `u5/g2` is inside `u5`. */
export const topPart = (id: string) => (id.includes('/') ? id.slice(0, id.indexOf('/')) : id);

/**
 * Warnings as the bench should see them: a gate inside a custom chip is
 * reported as the chip, and the chip's own unpowered warning stands for all
 * its insides.
 */
export function benchWarnings(): Warning[] {
  const out: Warning[] = [];
  const seen = new Set<string>();
  for (const w of sim.warnings()) {
    if ((w.kind === 'unpowered' || w.kind === 'floating') && w.partId.includes('/')) continue;
    if (w.kind === 'conflict') {
      const parts = [...new Set(w.parts.map(topPart))];
      const key = `c${parts.join()}${w.short}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ ...w, parts });
    } else out.push(w);
  }
  return out;
}

export type { WireStyle } from './board/wirePath';
import type { WireStyle } from './board/wirePath';
export type Tool =
  | { kind: 'select' }
  | { kind: 'wire' }
  /** Placing a part from the palette. Two-leg parts take two taps; `first` is the first hole. */
  | { kind: 'place'; type: string; first?: HoleId };

export const WIRE_COLORS = ['red', 'black', 'orange', 'yellow', 'green', 'blue', 'white'] as const;
export type WireColor = (typeof WIRE_COLORS)[number];

const STARTER_PROBES = [
  { hole: 'clk.OUT', label: 'CLK' },
  { hole: 'b1.h9', label: 'QA' },
  { hole: 'b1.h10', label: 'QB' },
  { hole: 'b1.h11', label: 'QC' },
  { hole: 'b1.h12', label: 'QD' },
];

/** The SAP-1's clock and its step counter, so a new visitor sees each instruction's five steps. */
const SAP1_PROBES = [
  { hole: 'clk.e12', label: 'CLK' },
  { hole: 'ctl.f4', label: 'T0' },
  { hole: 'ctl.f5', label: 'T1' },
  { hole: 'ctl.f6', label: 'T2' },
  { hole: 'clk.e2', label: 'HLT' },
];

const SAVE_KEY = 'flatbread.circuit.v1';
const PREFS_KEY = 'flatbread.prefs.v1';
/** The bench's timing probes, saved beside it so a reload keeps them. */
const PROBES_KEY = 'flatbread.probes.v1';

export type Theme = 'night' | 'day' | 'slate';

interface Prefs {
  wireStyle: WireStyle;
  wireColor: WireColor;
  floating: FloatingPolicy;
  /** Moving a part carries along wire ends plugged into its strips. */
  wiresFollow: boolean;
  /** Hovering a hole or wire lights up its whole net. */
  netHighlight: boolean;
  /** Floating inputs and fighting outputs are marked on the board itself. */
  boardWarnings: boolean;
  theme: Theme;
  /** The phone's controls tray is showing. */
  tray: boolean;
}

/** Set when the bench came from this browser's save rather than the starter. */
let restored = false;

function loadCircuit(): Circuit {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const c = JSON.parse(raw) as Circuit;
      syncChips(c);
      if (c.parts.every((p) => registry.has(p.type))) {
        restored = true;
        return c;
      }
    }
  } catch {
    /* a bad save falls back to the starter circuit */
  }
  return starterCircuit();
}

function loadPrefs(): Prefs {
  const fallback: Prefs = { wireStyle: 'curved', wireColor: 'yellow', floating: 'ttl', wiresFollow: true, netHighlight: true, boardWarnings: true, theme: 'night', tray: true };
  try {
    const p = { ...fallback, ...(JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<Prefs>) };
    if ((p.theme as string) === 'mint') p.theme = 'slate'; // the old name for the coral-and-mint theme
    return p;
  } catch {
    return fallback;
  }
}

const initial = loadCircuit();
/**
 * The probes saved with the bench, minus any whose hole is gone. A bench saved before probes were
 * kept gets none, rather than the starter bench's, which point at holes it may not use.
 */
function loadProbes(c: Circuit): Array<{ hole: HoleId; label: string }> {
  try {
    const raw = localStorage.getItem(PROBES_KEY);
    if (raw) return (JSON.parse(raw) as Array<{ hole: HoleId; label: string }>).filter((p) => holeStillThere(c, p.hole));
  } catch {
    /* a bad save falls back like a missing one */
  }
  return restored ? [] : STARTER_PROBES;
}
const prefs = loadPrefs();
document.documentElement.dataset.theme = prefs.theme;

/** The one simulator. React reads from it on each animation frame. */
export const sim = new Simulator(simCircuit(initial), registry, { floating: prefs.floating });

export type Mode = 'bench' | 'lab' | 'learn';

interface Store extends Prefs {
  /** The breadboard bench, or the gate lab where custom chips are built. */
  mode: Mode;
  setMode(mode: Mode): void;
  /** Save a custom chip design (new or edited). Chips already on the bench take its new pinout. */
  saveChip(d: ChipDesign): void;
  /** Turn a 74LS chip on the board into an editable custom copy, in place. Returns the new design. */
  copyChip(partId: string): ChipDesign | null;
  /** Delete a custom chip that nothing uses. Returns false if it is in use. */
  deleteChip(id: string): boolean;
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
  /** A hole tapped in Select: its net stays lit until tapped again (touch has no hover). */
  pinnedHole: HoleId | null;
  setPinnedHole(h: HoleId | null): void;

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
  /** Take a part, wire or board off the bench (undoable), with whatever depended on it. */
  remove(sel: NonNullable<Store['selected']>): void;
  reset(): void;
  /** Bumped when a whole new bench is loaded, so the view fits it. */
  fitN: number;
  /** Empty the bench: one board and the charger. Undoable. */
  clear(): void;
  /** Replace the bench with a ready-made build. Undo brings the old bench back. */
  loadExample(name: 'counter' | 'sap1'): void;
  /** Replace the bench with a template from the gallery. */
  loadTemplate(id: string): void;
  /** The Templates gallery is open. */
  gallery: boolean;
  setGallery(open: boolean): void;
  /** Replace the bench with one from a file or link. Throws if it uses parts this version lacks. */
  loadBench(c: Circuit): void;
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
  mode: 'bench',
  setMode: (mode) => set({ mode, tool: { kind: 'select' }, wireFrom: null }),
  saveChip(d) {
    const type = customType(d.id);
    const old = registry.get(type);
    const def = shellDef(d);
    get().edit((c) => {
      const chips = c.chips ?? [];
      const has = chips.some((x) => x.id === d.id);
      return {
        ...c,
        chips: has ? chips.map((x) => (x.id === d.id ? d : x)) : [...chips, d],
        parts: c.parts.map((p) => {
          if (p.type !== type || !old) return p;
          // Re-seat the chip with its new pinout, pin 1 where pin 1 was.
          const pin1 = p.pins[old.pins[0].name];
          const m = /^(.*)\.e(\d+)$/.exec(pin1 ?? '');
          if (!m) return p;
          return { ...p, pins: dipHoles(def, m[1], Math.min(Number(m[2]), 64 - def.pins.length / 2)) };
        }),
      };
    });
  },
  copyChip(partId) {
    const part = get().circuit.parts.find((p) => p.id === partId);
    const src = part && lsDesign(registry.get(part.type));
    if (!part || !src) return null;
    const names = new Set((get().circuit.chips ?? []).map((c) => c.name));
    let name = `${part.type} copy`;
    for (let n = 2; names.has(name); n++) name = `${part.type} copy ${n}`;
    const d: ChipDesign = { id: newId('c'), name, elements: structuredClone(src.elements), wires: structuredClone(src.wires), order: [...(src.order ?? [])] };
    registry.set(customType(d.id), shellDef(d));
    get().edit((c) => ({
      ...c,
      chips: [...(c.chips ?? []), d],
      // Same pinout as the original, so the copy sits in the very same holes.
      parts: c.parts.map((p) => (p.id === partId ? { ...p, type: customType(d.id) } : p)),
    }));
    return d;
  },
  deleteChip(id) {
    const c = get().circuit;
    const lib = libOf(c.chips);
    const used = c.parts.some((p) => isCustom(p.type) && customId(p.type) === id) || (c.chips ?? []).some((d) => d.id !== id && uses(d, lib).has(id));
    if (used) return false;
    get().edit((x) => ({ ...x, chips: (x.chips ?? []).filter((d) => d.id !== id) }));
    return true;
  },
  circuit: initial,
  past: [],
  future: [],
  tool: { kind: 'select' },
  wireFrom: null,
  selected: null,
  probes: loadProbes(initial),
  hoverHole: null,
  pinnedHole: null,

  edit(fn) {
    const before = get().circuit;
    const after = fn(before);
    if (after === before) return;
    sim.setCircuit(simCircuit(after));
    save(after);
    set({ circuit: after, past: [...get().past.slice(-99), before], future: [] });
  },
  undo() {
    const { past, circuit, future } = get();
    const prev = past[past.length - 1];
    if (!prev) return;
    sim.setCircuit(simCircuit(prev));
    save(prev);
    set({ circuit: prev, past: past.slice(0, -1), future: [circuit, ...future], selected: null });
  },
  redo() {
    const { past, circuit, future } = get();
    const next = future[0];
    if (!next) return;
    sim.setCircuit(simCircuit(next));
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
  setTool: (tool) => set({ tool, wireFrom: null, pinnedHole: null }),
  setWireFrom: (wireFrom) => set({ wireFrom }),
  select: (selected) => set({ selected }),
  setHoverHole: (hoverHole) => set({ hoverHole }),
  setPinnedHole: (pinnedHole) => set({ pinnedHole }),
  setPref(key, value) {
    if (key === 'floating') sim.setFloatingPolicy(value as FloatingPolicy);
    set({ [key]: value } as Partial<Store>);
    const { wireStyle, wireColor, floating, wiresFollow, netHighlight, boardWarnings, theme, tray } = get();
    if (key === 'theme') document.documentElement.dataset.theme = value as string;
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ wireStyle, wireColor, floating, wiresFollow, netHighlight, boardWarnings, theme, tray }));
    } catch {
      /* private mode: keep the choice for this visit */
    }
  },
  addProbe(hole, label) {
    if (get().probes.some((p) => p.hole === hole)) return;
    set({ probes: [...get().probes, { hole, label }].slice(-8) });
  },
  removeProbe: (hole) => set({ probes: get().probes.filter((p) => p.hole !== hole) }),
  remove(sel) {
    const before = get().circuit;
    get().edit((c) => (sel.kind === 'part' ? removePart(c, sel.id) : sel.kind === 'wire' ? removeWire(c, sel.id) : removeBoard(c, sel.id)));
    const c = get().circuit;
    if (c === before) return;
    const sel2 = get().selected;
    if (sel2 && !(sel2.kind === 'part' ? c.parts : sel2.kind === 'wire' ? c.wires : c.boards).some((x) => x.id === sel2.id)) get().select(null);
    set({ probes: get().probes.filter((p) => holeStillThere(c, p.hole)) });
  },
  reset() {
    get().edit((c) => ({ ...starterCircuit(), chips: c.chips }));
    traces.clear();
    set({ probes: STARTER_PROBES });
  },
  loadBench(c) {
    syncChips(c);
    const unknown = [...new Set(c.parts.filter((p) => !registry.has(p.type)).map((p) => p.type))];
    if (unknown.length) throw new Error(`This bench uses parts Flatbread doesn't have: ${unknown.join(', ')}.`);
    // Custom chips you already have stay; the bench's own come along.
    const mine = get().circuit.chips ?? [];
    const theirs = c.chips ?? [];
    const chips = [...theirs, ...mine.filter((d) => !theirs.some((t) => t.id === d.id))];
    get().edit(() => ({ ...c, chips }));
    forgetCurrent();
    get().select(null);
    traces.clear();
    set({ probes: [], fitN: get().fitN + 1, pinnedHole: null });
  },
  loadExample(name) {
    get().loadTemplate(name);
  },
  gallery: false,
  fitN: 0,
  setGallery: (gallery) => set({ gallery }),
  loadTemplate(id) {
    const t = TEMPLATES.find((x) => x.id === id);
    if (!t) return;
    const built = withDefaultPins(t.build());
    get().edit((c) => ({ ...built, chips: c.chips }));
    forgetCurrent();
    get().select(null);
    traces.clear();
    const probes =
      id === 'sap1'
        ? SAP1_PROBES
        : (t.probes ?? []).flatMap(([part, pin, label]) => {
            const p = built.parts.find((q) => q.id === part);
            const hole = p?.pins[pin];
            return hole ? [{ hole, label }] : [];
          });
    set({ probes, fitN: get().fitN + 1, pinnedHole: null });
  },
  clear() {
    get().edit((c) => {
      const charger = c.parts.find((p) => p.type === 'charger');
      return {
        boards: [{ id: 'b1', name: 'Main board' }],
        parts: [{ id: charger?.id ?? 'psu', type: 'charger', pins: defaultChargerPins('b1'), props: { plugged: true } }],
        wires: [],
        chips: c.chips,
      };
    });
    forgetCurrent();
    get().select(null);
    // The old bench's timing probes go with it.
    traces.clear();
    set({ probes: [], fitN: get().fitN + 1, pinnedHole: null });
  },
  powerCycle() {
    sim.setCircuit({ ...get().circuit, parts: [] });
    sim.setCircuit(simCircuit(get().circuit));
    traces.clear();
  },
}));

/**
 * A ready-made bench's outputs pinned to the phone's controls tray: every
 * 7-segment display, and the LEDs and LED bars too when there are only a few.
 */
export function withDefaultPins(c: Circuit): Circuit {
  if (c.parts.some((p) => p.props?.pinned !== undefined)) return c;
  const shown = c.parts.filter((p) => p.type === 'led' || p.type === 'ledbar');
  const pin = (p: PartInstance) => p.type === '7seg' || ((p.type === 'led' || p.type === 'ledbar') && shown.length <= 6);
  return { ...c, parts: c.parts.map((p) => (pin(p) ? { ...p, props: { ...(p.props ?? {}), pinned: true } } : p)) };
}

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

// Keep the probes with the bench across reloads.
useStore.subscribe((s, prev) => {
  if (s.probes === prev.probes) return;
  try {
    localStorage.setItem(PROBES_KEY, JSON.stringify(s.probes));
  } catch {
    /* storage full or blocked: keep working */
  }
});
