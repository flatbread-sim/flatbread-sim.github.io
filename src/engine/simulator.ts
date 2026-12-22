import { stripKey, type HoleId } from '../board/breadboard';
import type { EvalContext, EvalResult, PartDef, PinDef, State } from '../parts/types';
import type { Circuit, PartInstance } from './circuit';
import type { Drive, Logic } from './logic';
import { EventQueue } from './queue';

/**
 * How an undriven input reads.
 *  - 'ttl': like a real 74LS chip, a floating input reads HIGH (and is listed as a warning).
 *  - 'strict': a floating input reads X, so the mistake shows up in the outputs.
 */
export type FloatingPolicy = 'ttl' | 'strict';

export interface SimOptions {
  floating?: FloatingPolicy;
  /** Events allowed at one instant before the circuit is called oscillating. */
  maxEventsPerInstant?: number;
  /**
   * Events processed in one runUntil call at most. A circuit that rings every
   * few nanoseconds would otherwise take millions of events per animation
   * frame and freeze the page; past this budget the simulation falls behind
   * real time instead, and reports an oscillation.
   */
  maxEventsPerCall?: number;
}

export type Warning =
  | { kind: 'floating'; partId: string; pin: string }
  /** Outputs fighting on one net. `short` means one of them is the power supply. */
  | { kind: 'conflict'; net: number; holes: HoleId[]; short: boolean; parts: string[] }
  | { kind: 'unpowered'; partId: string }
  | { kind: 'oscillation'; atNs: number };

interface Net {
  drivers: Map<string, Drive>;
  readers: Set<number>;
  value: Logic;
  strong: Logic;
  conflict: boolean;
  short: boolean;
  holes: Set<HoleId>;
}

/** One pin of a live part, worked out once per rebuild so evaluation does no lookups by name. */
interface LivePin {
  name: string;
  dir: PinDef['dir'];
  /** Net index, or -1 when the pin is in no hole. */
  net: number;
  /** Key of this pin's entry in its net's drivers. */
  key: string;
}

interface LivePart {
  inst: PartInstance;
  def: PartDef;
  pinNet: Record<string, number>;
  pins: LivePin[];
  /** Goes up whenever `state` is replaced, so a view can skip redrawing a part that did not change. */
  rev: number;
  state: State;
  prev: Record<string, Logic>;
  driven: Record<string, Drive>;
  pending: Record<string, number>;
  /** Time of an already-queued input evaluation, to avoid queueing duplicates. */
  evalQueuedAt: number;
  /** When a clock-like part asked to be woken next, so a rebuild can keep its rhythm. */
  nextWakeAt: number | null;
  powered: boolean;
}

type SimEvent =
  | { kind: 'eval'; part: number; reason: EvalContext['reason'] }
  | { kind: 'drive'; part: number; pin: string; key: string; drive: Drive; token: number };

const READS = new Set(['in', 'io', 'vcc', 'gnd', 'passive']);
const DRIVES = new Set(['out', 'io', 'passive']);

/**
 * What a part's evaluate() sees. A class, so every part gets the same object shape (fast property
 * reads in the models); raw and strong-only levels are read by few parts, so they are built on demand.
 */
class Ctx implements EvalContext {
  readonly powered = true;
  private rawCache: Record<string, Logic> | null = null;
  private strongCache: Record<string, Logic> | null = null;
  constructor(
    readonly reason: EvalContext['reason'],
    readonly inputs: Record<string, Logic>,
    readonly prev: Record<string, Logic>,
    readonly state: State,
    readonly props: Record<string, unknown>,
    private readonly pins: LivePin[],
    private readonly nets: Net[],
  ) {}
  get raw() {
    if (!this.rawCache) {
      const r: Record<string, Logic> = {};
      for (const pin of this.pins) r[pin.name] = pin.net < 0 ? 'Z' : this.nets[pin.net].value;
      this.rawCache = r;
    }
    return this.rawCache;
  }
  get strongRaw() {
    if (!this.strongCache) {
      const r: Record<string, Logic> = {};
      for (const pin of this.pins) r[pin.name] = pin.net < 0 ? 'Z' : this.nets[pin.net].strong;
      this.strongCache = r;
    }
    return this.strongCache;
  }
}

/** Fold one more driver into a strength class's value, as resolveValues does over a list. */
function merge(acc: Logic, v: Logic): Logic {
  if (v === 'Z' || acc === 'X') return acc;
  if (v === 'X') return 'X';
  if (acc === 'Z') return v;
  return acc === v ? acc : 'X';
}

class UnionFind {
  private parent = new Map<string, string>();
  find(x: string): string {
    let root = x;
    for (let p = this.parent.get(root); p !== undefined && p !== root; p = this.parent.get(root)) root = p;
    if (!this.parent.has(root)) this.parent.set(root, root);
    // Path compression: point everything on the way straight at the root.
    while (x !== root) {
      const next = this.parent.get(x) ?? root;
      this.parent.set(x, root);
      x = next;
    }
    return root;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(rb, ra);
  }
}

export class Simulator {
  /** Simulated time in nanoseconds. */
  now = 0;
  oscillating = false;
  private parts: LivePart[] = [];
  private byId = new Map<string, number>();
  private nets: Net[] = [];
  private netOfStrip = new Map<string, number>();
  private queue = new EventQueue<SimEvent>();
  private tokens = 0;
  private floating: FloatingPolicy;
  private maxEvents: number;
  private maxPerCall: number;

  constructor(
    private circuit: Circuit,
    private registry: Map<string, PartDef>,
    options: SimOptions = {},
  ) {
    this.floating = options.floating ?? 'ttl';
    this.maxEvents = options.maxEventsPerInstant ?? 20000;
    this.maxPerCall = options.maxEventsPerCall ?? 100000;
    this.load(circuit, new Map());
  }

  // ---------------------------------------------------------------- building

  private load(circuit: Circuit, keep: Map<string, LivePart>) {
    this.circuit = circuit;
    this.oscillating = false;
    this.parts = circuit.parts.map((inst) => {
      const def = this.registry.get(inst.type);
      if (!def) throw new Error(`Unknown part type "${inst.type}" (${inst.id})`);
      const old = keep.get(inst.id);
      const reuse = old && old.def === def;
      return {
        inst,
        def,
        pinNet: {},
        pins: [],
        rev: 0,
        state: reuse ? old.state : def.initState?.(inst.props ?? {}) ?? {},
        prev: reuse ? old.prev : {},
        driven: reuse ? old.driven : {},
        pending: {},
        evalQueuedAt: -1,
        nextWakeAt: reuse ? old.nextWakeAt : null,
        powered: reuse ? old.powered : false,
      };
    });
    this.byId = new Map(this.parts.map((p, i) => [p.inst.id, i]));
    this.buildNets();
    this.queue.clear();
    this.parts.forEach((p, i) => {
      this.schedule(this.now, { kind: 'eval', part: i, reason: keep.size ? 'input' : 'init' });
      if (p.nextWakeAt !== null && p.nextWakeAt >= this.now) this.queue.push(p.nextWakeAt, { kind: 'eval', part: i, reason: 'wake' });
    });
    this.runUntil(this.now);
  }

  private buildNets() {
    const uf = new UnionFind();
    const touch = (h: HoleId) => uf.find(stripKey(h));
    for (const w of this.circuit.wires) uf.union(stripKey(w.a), stripKey(w.b));
    for (const p of this.parts) {
      for (const pin of p.def.pins) {
        const h = p.inst.pins[pin.name];
        if (h !== undefined) touch(h);
      }
      for (const [a, b] of p.def.links?.(p.inst.props ?? {}) ?? []) {
        const ha = p.inst.pins[a];
        const hb = p.inst.pins[b];
        if (ha !== undefined && hb !== undefined) uf.union(stripKey(ha), stripKey(hb));
      }
    }
    const rootToNet = new Map<string, number>();
    this.nets = [];
    this.netOfStrip = new Map();
    const netFor = (h: HoleId): number => {
      const strip = stripKey(h);
      const root = uf.find(strip);
      let n = rootToNet.get(root);
      if (n === undefined) {
        n = this.nets.length;
        rootToNet.set(root, n);
        this.nets.push({ drivers: new Map(), readers: new Set(), value: 'Z', strong: 'Z', conflict: false, short: false, holes: new Set() });
      }
      this.netOfStrip.set(strip, n);
      this.nets[n].holes.add(h);
      return n;
    };
    for (const w of this.circuit.wires) {
      netFor(w.a);
      netFor(w.b);
    }
    this.parts.forEach((p, i) => {
      p.pins = [];
      for (const pin of p.def.pins) {
        const h = p.inst.pins[pin.name];
        const n = h === undefined ? -1 : netFor(h);
        p.pins.push({ name: pin.name, dir: pin.dir, net: n, key: `${i}:${pin.name}` });
        if (n < 0) continue;
        p.pinNet[pin.name] = n;
        if (READS.has(pin.dir)) this.nets[n].readers.add(i);
      }
      for (const [pin, drive] of Object.entries(p.driven)) {
        const n = p.pinNet[pin];
        if (n !== undefined && drive.value !== 'Z') this.nets[n].drivers.set(`${i}:${pin}`, drive);
      }
    });
    this.nets.forEach((net) => this.resolveNet(net));
  }

  private resolveNet(net: Net): boolean {
    // One pass over the drivers, no arrays: per strength, the resolved value (resolveValues)
    // and whether two of them disagree on a 0 or 1 (isConflict).
    let p: Logic = 'Z';
    let st: Logic = 'Z';
    let w: Logic = 'Z';
    let pSeen: Logic | null = null;
    let sSeen: Logic | null = null;
    let pFight = false;
    let sFight = false;
    let strongVals: Logic[] | null = null;
    for (const d of net.drivers.values()) {
      const v = d.value;
      if (d.strength === 'supply') {
        p = merge(p, v);
        if (v === '0' || v === '1') {
          if (pSeen === null) pSeen = v;
          else if (pSeen !== v) pFight = true;
        }
      } else if (d.strength === 'strong') {
        st = merge(st, v);
        if (v === '0' || v === '1') {
          if (sSeen === null) sSeen = v;
          else if (sSeen !== v) sFight = true;
        }
        if (v !== 'Z') (strongVals ??= []).push(v);
      } else w = merge(w, v);
    }
    // The supply holds the net; chip outputs only decide it when no supply is on it.
    const s = p !== 'Z' ? p : st;
    const v = s !== 'Z' ? s : w;
    const changed = s !== net.strong || v !== net.value;
    net.strong = s;
    net.value = v;
    net.short = pFight || (p !== 'Z' && strongVals !== null && strongVals.some((x) => x !== p));
    net.conflict = net.short || sFight;
    return changed;
  }

  // ------------------------------------------------------------------ events

  private schedule(t: number, ev: SimEvent) {
    if (ev.kind === 'eval' && ev.reason === 'input') {
      const p = this.parts[ev.part];
      if (p.evalQueuedAt === t) return;
      p.evalQueuedAt = t;
    }
    this.queue.push(t, ev);
  }

  /** Process every event up to and including time `t` (ns). */
  /** Goes up whenever anything may have changed, so a view can skip redrawing a bench that stood still. */
  version = 0;

  runUntil(t: number) {
    if (!this.queue.empty && this.queue.peekTime()! <= t) this.version++;
    let instant = -1;
    let count = 0;
    let budget = this.maxPerCall;
    while (!this.queue.empty && this.queue.peekTime()! <= t) {
      if (--budget < 0) {
        // Too busy to keep up: stop here and carry on from this point next call.
        this.oscillating = true;
        return;
      }
      const { time, item } = this.queue.pop()!;
      this.now = time;
      if (time !== instant) {
        instant = time;
        count = 0;
      }
      if (++count > this.maxEvents) {
        this.oscillating = true;
        while (!this.queue.empty && this.queue.peekTime() === time) this.queue.pop();
        continue;
      }
      if (item.kind === 'eval') this.evaluate(item.part, item.reason);
      else this.applyDrive(item);
    }
    if (t > this.now) this.now = t;
  }

  /** Advance simulated time by `ns`. */
  advance(ns: number) {
    this.runUntil(this.now + ns);
  }

  private applyDrive(ev: Extract<SimEvent, { kind: 'drive' }>) {
    const p = this.parts[ev.part];
    if (p.pending[ev.pin] !== ev.token) return; // superseded (inertial delay)
    delete p.pending[ev.pin];
    p.driven[ev.pin] = ev.drive;
    const n = p.pinNet[ev.pin];
    if (n === undefined) return;
    const net = this.nets[n];
    const key = ev.key;
    if (ev.drive.value === 'Z') net.drivers.delete(key);
    else net.drivers.set(key, ev.drive);
    if (this.resolveNet(net)) {
      for (const r of net.readers) this.schedule(this.now, { kind: 'eval', part: r, reason: 'input' });
    }
  }

  private drive(partIdx: number, pin: string, drive: Drive, delay: number, key?: string) {
    const p = this.parts[partIdx];
    const cur = p.driven[pin] ?? { value: 'Z', strength: 'strong' };
    if (cur.value === drive.value && cur.strength === drive.strength) {
      delete p.pending[pin]; // cancel any pending change back
      return;
    }
    const token = ++this.tokens;
    p.pending[pin] = token;
    this.queue.push(this.now + delay, { kind: 'drive', part: partIdx, pin, key: key ?? `${partIdx}:${pin}`, drive, token });
  }

  private evaluate(i: number, reason: EvalContext['reason']) {
    const p = this.parts[i];
    if (reason === 'input' && p.evalQueuedAt === this.now) p.evalQueuedAt = -1;
    if (reason === 'wake') p.nextWakeAt = null;
    const nets = this.nets;
    const pins = p.pins;
    const inputs: Record<string, Logic> = {};
    let vcc: Logic | null = null;
    let gnd: Logic | null = null;
    for (let k = 0; k < pins.length; k++) {
      const pin = pins[k];
      const v = pin.net < 0 ? 'Z' : nets[pin.net].value;
      const dir = pin.dir;
      if (dir === 'in' || dir === 'io') inputs[pin.name] = v !== 'Z' ? v : this.floating === 'ttl' ? '1' : 'X';
      else if (dir === 'passive') inputs[pin.name] = v;
      else if (dir === 'vcc') vcc = v;
      else if (dir === 'gnd') gnd = v;
    }
    const hasSupply = vcc !== null || gnd !== null;
    const powered = !hasSupply || (vcc === '1' && gnd === '0');
    const props = p.inst.props ?? {};

    if (!powered) {
      // A dark chip drives nothing and forgets its state.
      if (p.powered && !p.def.nonVolatile) {
        p.state = p.def.initState?.(props) ?? {};
        p.rev++;
      }
      p.powered = false;
      for (const pin of pins) if (DRIVES.has(pin.dir)) this.drive(i, pin.name, { value: 'Z', strength: 'strong' }, 0, pin.key);
      p.prev = inputs;
      return;
    }
    const wasPowered = p.powered;
    p.powered = true;

    const ctx = new Ctx(
      wasPowered || !hasSupply ? reason : 'init',
      inputs,
      wasPowered || !hasSupply ? p.prev : {},
      p.state,
      props,
      pins,
      nets,
    );
    const result: EvalResult = p.def.evaluate(ctx);
    if (result.state && result.state !== p.state) {
      p.state = result.state;
      p.rev++;
    }
    p.prev = inputs;
    const delay = reason === 'init' ? 0 : p.def.delayNs;
    const outs = result.outputs;
    if (outs) {
      for (const pin in outs) this.drive(i, pin, { value: outs[pin], strength: result.strength?.[pin] ?? 'strong' }, delay);
    }
    if (result.wakeAfterNs !== undefined) {
      p.nextWakeAt = this.now + result.wakeAfterNs;
      this.queue.push(p.nextWakeAt, { kind: 'eval', part: i, reason: 'wake' });
    }
  }

  // ----------------------------------------------------------------- editing

  /** Replace the circuit (after an edit). Parts that kept their id keep their state. */
  setCircuit(circuit: Circuit) {
    this.version++;
    this.load(circuit, new Map(this.parts.map((p) => [p.inst.id, p])));
  }

  /** Change one part's props, such as flipping a switch or unplugging the charger. */
  setProps(partId: string, patch: Record<string, unknown>) {
    this.version++;
    const i = this.byId.get(partId);
    if (i === undefined) throw new Error(`No part ${partId}`);
    const p = this.parts[i];
    p.inst = { ...p.inst, props: { ...(p.inst.props ?? {}), ...patch } };
    this.circuit = { ...this.circuit, parts: this.circuit.parts.map((q) => (q.id === partId ? p.inst : q)) };
    if (p.def.links) {
      this.setCircuit(this.circuit);
      return;
    }
    this.schedule(this.now, { kind: 'eval', part: i, reason: 'input' });
    this.runUntil(this.now);
  }

  setFloatingPolicy(policy: FloatingPolicy) {
    this.floating = policy;
    this.parts.forEach((_, i) => this.schedule(this.now, { kind: 'eval', part: i, reason: 'input' }));
    this.runUntil(this.now);
  }

  // ----------------------------------------------------------------- reading

  /** The value on the net a hole belongs to. */
  holeValue(h: HoleId): Logic {
    const n = this.netOfStrip.get(stripKey(h));
    return n === undefined ? 'Z' : this.nets[n].value;
  }

  /** A stable id for the net a hole belongs to, for highlighting, or null if nothing touches it. */
  netOf(h: HoleId): number | null {
    return this.netOfStrip.get(stripKey(h)) ?? null;
  }

  pinValue(partId: string, pin: string): Logic {
    const p = this.part(partId);
    const n = p.pinNet[pin];
    return n === undefined ? 'Z' : this.nets[n].value;
  }

  partState(partId: string): State {
    return this.part(partId).state;
  }

  /** Goes up whenever the part's state is replaced: same number, same state. */
  partRev(partId: string): number {
    return this.part(partId).rev;
  }

  isPowered(partId: string): boolean {
    return this.part(partId).powered;
  }

  pinDefs(partId: string): PinDef[] {
    return this.part(partId).def.pins;
  }

  warnings(): Warning[] {
    const out: Warning[] = [];
    this.parts.forEach((p) => {
      const supplied = p.def.pins.some((d) => d.dir === 'vcc');
      if (!supplied) return;
      if (!p.powered) {
        out.push({ kind: 'unpowered', partId: p.inst.id });
        return;
      }
      for (const pin of p.def.pins) {
        if (pin.dir !== 'in') continue;
        const n = p.pinNet[pin.name];
        if (n === undefined || this.nets[n].value === 'Z') out.push({ kind: 'floating', partId: p.inst.id, pin: pin.name });
      }
    });
    this.nets.forEach((net, n) => {
      if (!net.conflict) return;
      const parts = [...new Set([...net.drivers.keys()].map((k) => this.parts[Number(k.split(':')[0])].inst.id))];
      out.push({ kind: 'conflict', net: n, holes: [...net.holes], short: net.short, parts });
    });
    if (this.oscillating) out.push({ kind: 'oscillation', atNs: this.now });
    return out;
  }

  private part(id: string): LivePart {
    const i = this.byId.get(id);
    if (i === undefined) throw new Error(`No part ${id}`);
    return this.parts[i];
  }
}
