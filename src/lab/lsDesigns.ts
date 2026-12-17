import type { GateKind } from '../parts/gates';
import type { PartDef } from '../parts/types';
import { customType, type ChipDesign, type LabEl, type LabWire } from './model';

/**
 * Gate-level insides of 74LS chips, drawn from their datasheet logic
 * diagrams, for the live peek and for "make a custom copy". Pin names and
 * pin order match the real parts, so a copy drops in where the original was.
 */

class Builder {
  els: LabEl[] = [];
  wires: LabWire[] = [];
  private n = 0;
  in(name: string, x: number, y: number) {
    const id = `p${name}`;
    this.els.push({ id, kind: 'in', name, x, y });
    return `${id}:P`;
  }
  out(name: string, x: number, y: number, from: string) {
    const id = `p${name}`;
    this.els.push({ id, kind: 'out', name, x, y });
    this.wire(from, `${id}:P`);
  }
  /** A gate whose inputs come from `ins` (null: wire it later); returns its id. */
  gateId(gate: GateKind, x: number, y: number, ins: Array<string | null>, init?: '0' | '1') {
    const id = `g${++this.n}`;
    this.els.push({ id, kind: 'gate', gate, n: ins.length, x, y, ...(init ? { init } : {}) });
    ins.forEach((src, i) => src && this.wire(src, `${id}:${'ABCD'[i]}`));
    return id;
  }
  /** A gate whose inputs come from `ins`; returns its output port. */
  gate(gate: GateKind, x: number, y: number, ins: string[], init?: '0' | '1') {
    return `${this.gateId(gate, x, y, ins, init)}:Y`;
  }
  /** A whole chip inside: wire `ins` (its pin name to a source); returns a port getter. */
  block(type: string, x: number, y: number, ins: Record<string, string>) {
    const id = `k${++this.n}`;
    this.els.push({ id, kind: 'block', type, x, y });
    for (const [pin, src] of Object.entries(ins)) this.wire(src, `${id}:${pin}`);
    return (pin: string) => `${id}:${pin}`;
  }
  tie(level: '0' | '1', x: number, y: number) {
    const id = `t${++this.n}`;
    this.els.push({ id, kind: 'tie', level, x, y });
    return `${id}:Y`;
  }
  wire(a: string, b: string) {
    this.wires.push({ id: `w${this.wires.length + 1}`, a, b });
  }
  design(def: PartDef, note?: string): LsDesign {
    const order = def.pins.filter((p) => p.dir !== 'vcc' && p.dir !== 'gnd').map((p) => `p${p.name}`);
    const size = def.pins.length;
    const vcc = def.pins.findIndex((p) => p.dir === 'vcc') + 1;
    const gnd = def.pins.findIndex((p) => p.dir === 'gnd') + 1;
    const power = vcc === size && gnd === size / 2 ? undefined : { vcc, gnd, size };
    return { id: def.type, name: def.type, elements: this.els, wires: this.wires, order, note, ...(power ? { power } : {}) };
  }
}

export interface LsDesign extends ChipDesign {
  /** Shown above the drawing when it is an equivalent rather than the datasheet's exact gates. */
  note?: string;
}

function quad2(def: PartDef, gate: GateKind): LsDesign {
  const b = new Builder();
  for (let g = 1; g <= 4; g++) {
    const y = (g - 1) * 90;
    const a = b.in(`${g}A`, 0, y);
    const bb = b.in(`${g}B`, 0, y + 40);
    b.out(`${g}Y`, 260, y + 20, b.gate(gate, 140, y + 10, [a, bb]));
  }
  return b.design(def);
}

function hex(def: PartDef): LsDesign {
  const b = new Builder();
  for (let g = 1; g <= 6; g++) {
    const y = (g - 1) * 50;
    b.out(`${g}Y`, 240, y, b.gate('not', 130, y + 10 - 10, [b.in(`${g}A`, 0, y)]));
  }
  return b.design(def);
}

function adder(def: PartDef): LsDesign {
  const b = new Builder();
  let carry = b.in('C0', 0, 0);
  for (let i = 1; i <= 4; i++) {
    const y = (i - 1) * 170 + 50;
    const a = b.in(`A${i}`, 0, y);
    const bb = b.in(`B${i}`, 0, y + 40);
    const x1 = b.gate('xor', 160, y + 10, [a, bb]);
    const s = b.gate('xor', 320, y + 20, [x1, carry]);
    const a1 = b.gate('and', 160, y + 90, [a, bb]);
    const a2 = b.gate('and', 320, y + 80, [x1, carry]);
    carry = b.gate('or', 460, y + 90, [a2, a1]);
    b.out(`S${i}`, 600, y + 30, s);
  }
  b.out('C4', 600, 3 * 170 + 50 + 100, carry);
  return b.design(def, 'Drawn as four full adders in a ripple chain. The real chip adds a carry look-ahead so it is faster, with the same answers.');
}

function mux(def: PartDef): LsDesign {
  const b = new Builder();
  const sel = b.in('SEL', 0, 0);
  const g = b.in('G', 0, 50);
  const nsel = b.gate('not', 110, 0, [sel]);
  const en = b.gate('not', 110, 50, [g]);
  for (let k = 1; k <= 4; k++) {
    const y = 110 + (k - 1) * 150;
    const a = b.in(`${k}A`, 0, y);
    const bb = b.in(`${k}B`, 0, y + 70);
    const ga = b.gate('and', 260, y, [a, nsel, en]);
    const gb = b.gate('and', 260, y + 70, [bb, sel, en]);
    b.out(`${k}Y`, 520, y + 50, b.gate('or', 400, y + 40, [ga, gb]));
  }
  return b.design(def);
}

function decoder(def: PartDef): LsDesign {
  const b = new Builder();
  const g1 = b.in('G1', 0, 0);
  const g2a = b.in('G2A', 0, 40);
  const g2b = b.in('G2B', 0, 80);
  const any2 = b.gate('nor', 120, 50, [g2a, g2b]);
  const en = b.gate('and', 240, 20, [g1, any2]);
  const sel = ['A', 'B', 'C'].map((n, i) => {
    const t = b.in(n, 0, 150 + i * 50);
    return [b.gate('not', 120, 150 + i * 50, [t]), t] as const;
  });
  for (let k = 0; k < 8; k++) {
    const ins = [en, ...sel.map(([inv, t], bit) => ((k >> bit) & 1 ? t : inv))];
    b.out(`Y${k}`, 520, 130 + k * 100 + 30, b.gate('nand', 400, 130 + k * 100, ins));
  }
  return b.design(def);
}

// ------------------------------------------------------------ building blocks

export const DFF = 'dff';
export const JKFF = 'jkff';

/**
 * The edge-triggered D flip-flop of the 74LS74 datasheet: six 3-input NANDs.
 * Two little latches catch D while the clock is low and pass it to the
 * output latch on the rising edge. PRE and CLR are active low.
 */
function dffDesign(): ChipDesign {
  const b = new Builder();
  const pre = b.in('PRE', 0, 0);
  const clk = b.in('CLK', 0, 170);
  const d = b.in('D', 0, 340);
  const clr = b.in('CLR', 0, 420);
  // Power-up values: a settled state with the clock high and Q low, like the chips here.
  const g1 = b.gateId('nand', 220, 20, [pre, null, null], '0');
  const g2 = b.gateId('nand', 220, 120, [`${g1}:Y`, clr, clk], '1');
  const g3 = b.gateId('nand', 220, 220, [`${g2}:Y`, clk, null], '0');
  const g4 = b.gateId('nand', 220, 320, [`${g3}:Y`, clr, d], '1');
  b.wire(`${g4}:Y`, `${g1}:B`);
  b.wire(`${g2}:Y`, `${g1}:C`);
  b.wire(`${g4}:Y`, `${g3}:C`);
  const q = b.gateId('nand', 420, 70, [pre, `${g2}:Y`, null], '0');
  const qn = b.gateId('nand', 420, 220, [`${q}:Y`, clr, `${g3}:Y`], '1');
  b.wire(`${qn}:Y`, `${q}:C`);
  b.out('Q', 580, 90, `${q}:Y`);
  b.out('QN', 580, 240, `${qn}:Y`);
  return { id: DFF, name: 'D flip-flop', elements: b.els, wires: b.wires, order: ['pD', 'pCLK', 'pPRE', 'pCLR', 'pQ', 'pQN'] };
}

/**
 * A JK flip-flop that acts on the falling clock edge, like the 74LS76 and 107:
 * a D flip-flop fed with J·Q̅ + K̅·Q and clocked through an inverter.
 */
function jkDesign(): ChipDesign {
  const b = new Builder();
  const j = b.in('J', 0, 0);
  const k = b.in('K', 0, 60);
  const clk = b.in('CLK', 0, 200);
  const pre = b.in('PRE', 0, 260);
  const clr = b.in('CLR', 0, 320);
  const kn = b.gate('not', 130, 60, [k]);
  const ckn = b.gate('not', 130, 200, [clk]);
  const set = b.gateId('and', 260, 0, [j, null]);
  const keep = b.gateId('and', 260, 70, [kn, null]);
  const dIn = b.gate('or', 380, 30, [`${set}:Y`, `${keep}:Y`]);
  const ff = b.block(customType(DFF), 500, 20, { D: dIn, CLK: ckn, PRE: pre, CLR: clr });
  b.wire(ff('QN'), `${set}:B`);
  b.wire(ff('Q'), `${keep}:B`);
  b.out('Q', 700, 50, ff('Q'));
  b.out('QN', 700, 90, ff('QN'));
  return { id: JKFF, name: 'JK flip-flop', elements: b.els, wires: b.wires, order: ['pJ', 'pK', 'pCLK', 'pPRE', 'pCLR', 'pQ', 'pQN'] };
}

/** Ready-made blocks for the gate lab, built from gates you can look inside. */
export const BUILTINS: ChipDesign[] = [dffDesign(), jkDesign()];
export const isBuiltin = (id: string) => BUILTINS.some((d) => d.id === id);

/** Every chip design a circuit can use: the ready-made blocks plus your own. */
export const libOf = (chips: ChipDesign[] = []) => new Map([...BUILTINS, ...chips].map((d) => [d.id, d]));

// ------------------------------------------------------------ registers

function dualD(def: PartDef): LsDesign {
  const b = new Builder();
  for (const n of [1, 2]) {
    const y = (n - 1) * 200;
    const ff = b.block(customType(DFF), 180, y, {
      D: b.in(`${n}D`, 0, y),
      CLK: b.in(`${n}CLK`, 0, y + 40),
      PRE: b.in(`${n}PRE`, 0, y + 80),
      CLR: b.in(`${n}CLR`, 0, y + 120),
    });
    b.out(`${n}Q`, 380, y + 30, ff('Q'));
    b.out(`${n}QN`, 380, y + 70, ff('QN'));
  }
  return b.design(def);
}

function dualJK(def: PartDef, preset: boolean): LsDesign {
  const b = new Builder();
  const high = preset ? null : b.tie('1', 60, 440);
  for (const n of [1, 2]) {
    const y = (n - 1) * 220;
    const ff = b.block(customType(JKFF), 180, y, {
      J: b.in(`${n}J`, 0, y),
      K: b.in(`${n}K`, 0, y + 40),
      CLK: b.in(`${n}CLK`, 0, y + 80),
      PRE: high ?? b.in(`${n}PRE`, 0, y + 120),
      CLR: b.in(`${n}CLR`, 0, y + 160),
    });
    b.out(`${n}Q`, 380, y + 30, ff('Q'));
    b.out(`${n}QN`, 380, y + 70, ff('QN'));
  }
  return b.design(def, preset ? undefined : "The 74LS107 has no preset pin, so each flip-flop's preset is tied high inside.");
}

function octal(def: PartDef): LsDesign {
  const b = new Builder();
  const clk = b.in('CLK', 0, 0);
  const clr = b.in('CLR', 0, 50);
  const high = b.tie('1', 60, 110);
  for (let k = 1; k <= 8; k++) {
    const y = 160 + (k - 1) * 120;
    const ff = b.block(customType(DFF), 200, y, { D: b.in(`D${k}`, 0, y + 20), CLK: clk, PRE: high, CLR: clr });
    b.out(`Q${k}`, 400, y + 20, ff('Q'));
  }
  return b.design(def);
}

function reg173(def: PartDef): LsDesign {
  const b = new Builder();
  const m = b.in('M', 0, 0);
  const n = b.in('N', 0, 40);
  const g1 = b.in('G1', 0, 100);
  const g2 = b.in('G2', 0, 140);
  const clk = b.in('CLK', 0, 200);
  const clrIn = b.in('CLR', 0, 240);
  const show = b.gate('nor', 140, 0, [m, n]);
  const load = b.gate('nor', 140, 100, [g1, g2]);
  const hold = b.gate('not', 260, 110, [load]);
  const clr = b.gate('not', 140, 240, [clrIn]);
  const high = b.tie('1', 300, 280);
  for (let k = 1; k <= 4; k++) {
    const y = 320 + (k - 1) * 170;
    const dIn = b.in(`${k}D`, 0, y);
    const take = b.gateId('and', 260, y, [dIn, load]);
    const keep = b.gateId('and', 260, y + 60, [null, hold]);
    const dff = b.block(customType(DFF), 520, y, { D: b.gate('or', 400, y + 20, [`${take}:Y`, `${keep}:Y`]), CLK: clk, PRE: high, CLR: clr });
    b.wire(dff('Q'), `${keep}:A`);
    b.out(`${k}Q`, 840, y + 20, b.gate('tri', 700, y + 20, [dff('Q'), show]));
  }
  return b.design(def, 'CLR is active high on this chip, so it goes through an inverter to the flip-flops. The outputs are tri-state buffers, on while M and N are both low.');
}

function counter(def: PartDef): LsDesign {
  const b = new Builder();
  const clrIn = b.in('CLR', 0, 0);
  const clk = b.in('CLK', 0, 40);
  const ld = b.in('LOAD', 0, 100);
  const enp = b.in('ENP', 0, 160);
  const ent = b.in('ENT', 0, 200);
  const nld = b.gate('not', 140, 100, [ld]);
  const en = b.gate('and', 140, 170, [enp, ent]);
  const high = b.tie('1', 300, 40);
  const names = ['A', 'B', 'C', 'D'];
  const qs: string[] = [];
  // Each bit flips when counting is on and every bit below it is 1.
  for (let i = 0; i < 4; i++) {
    const y = 280 + i * 180;
    const p = b.in(names[i], 0, y + 40);
    const tId = i === 0 ? null : b.gateId('and', 140, y - 30, [en, ...Array<null>(i).fill(null)]);
    const t = tId ? `${tId}:Y` : en;
    const flipId = b.gateId('xor', 280, y, [null, t]);
    const count = b.gateId('and', 420, y, [`${flipId}:Y`, ld]);
    const load = b.gate('and', 420, y + 70, [p, nld]);
    const ff = b.block(customType(DFF), 680, y, { D: b.gate('or', 560, y + 20, [`${count}:Y`, load]), CLK: clk, PRE: high, CLR: clrIn });
    b.wire(ff('Q'), `${flipId}:A`);
    if (tId) qs.forEach((q, k) => b.wire(q, `${tId}:${'BCD'[k]}`));
    qs.push(ff('Q'));
    b.out(`Q${names[i]}`, 880, y + 20, ff('Q'));
  }
  const all = b.gate('and', 760, 0, qs);
  b.out('RCO', 1000, 10, b.gate('and', 880, 0, [ent, all]));
  return b.design(def, 'Four D flip-flops. On each rising clock a bit flips when ENP and ENT are high and every lower bit is 1; LOAD low loads A to D instead. CLR clears at once.');
}

function shift194(def: PartDef): LsDesign {
  const b = new Builder();
  const clr = b.in('CLR', 0, 0);
  const clk = b.in('CLK', 0, 40);
  const s0 = b.in('S0', 0, 100);
  const s1 = b.in('S1', 0, 140);
  const sr = b.in('SR', 0, 200);
  const sl = b.in('SL', 0, 240);
  const n0 = b.gate('not', 120, 100, [s0]);
  const n1 = b.gate('not', 120, 140, [s1]);
  const hold = b.gate('and', 240, 60, [n1, n0]);
  const right = b.gate('and', 240, 120, [n1, s0]);
  const left = b.gate('and', 240, 180, [s1, n0]);
  const load = b.gate('and', 240, 240, [s1, s0]);
  const high = b.tie('1', 300, 300);
  const names = ['A', 'B', 'C', 'D'];
  const ffs = names.map((_, k) => b.block(customType(DFF), 760, 340 + k * 200, { CLK: clk, PRE: high, CLR: clr }));
  const q = (k: number) => ffs[k]('Q');
  names.forEach((name, k) => {
    const y = 340 + k * 200;
    const p = b.in(name, 0, y + 120);
    const keep = b.gate('and', 420, y, [hold, q(k)]);
    const fromLeft = b.gate('and', 420, y + 40, [right, k === 0 ? sr : q(k - 1)]);
    const fromRight = b.gate('and', 420, y + 80, [left, k === 3 ? sl : q(k + 1)]);
    const take = b.gate('and', 420, y + 120, [load, p]);
    b.wire(b.gate('or', 600, y + 40, [keep, fromLeft, fromRight, take]), ffs[k]('D'));
    b.out(`Q${name}`, 960, y + 20, q(k));
  });
  return b.design(
    def,
    'Four D flip-flops, each fed by a 4-way selector: S1 S0 = 00 keeps its own bit, 01 takes the bit to its left (QA takes SR), 10 the bit to its right (QD takes SL), 11 the parallel input. Logically the same as the datasheet diagram, drawn as plain AND-OR.',
  );
}

const BUILDERS: Record<string, (def: PartDef) => LsDesign> = {
  '74LS194': shift194,
  '74LS74': dualD,
  '74LS76': (d) => dualJK(d, true),
  '74LS107': (d) => dualJK(d, false),
  '74LS273': octal,
  '74LS173': reg173,
  '74LS161': counter,
  '74LS00': (d) => quad2(d, 'nand'),
  '74LS02': (d) => quad2(d, 'nor'),
  '74LS08': (d) => quad2(d, 'and'),
  '74LS32': (d) => quad2(d, 'or'),
  '74LS86': (d) => quad2(d, 'xor'),
  '74LS04': hex,
  '74LS283': adder,
  '74LS157': mux,
  '74LS138': decoder,
};

const cache = new Map<string, LsDesign>();

/** The gate-level design of a 74LS chip, or undefined if it is not drawn yet. */
export function lsDesign(def: PartDef | undefined): LsDesign | undefined {
  if (!def || !BUILDERS[def.type]) return undefined;
  let d = cache.get(def.type);
  if (!d) cache.set(def.type, (d = BUILDERS[def.type](def)));
  return d;
}

export const hasLsDesign = (type: string) => type in BUILDERS;

/** A 74LS chip's gates as a fresh, unsaved lab draft: look inside, flip its inputs, change it. */
export function lsDraft(def: PartDef | undefined, id: string): ChipDesign | undefined {
  const src = lsDesign(def);
  if (!def || !src) return undefined;
  return {
    id,
    name: `${def.type} (gates)`,
    elements: structuredClone(src.elements),
    wires: structuredClone(src.wires),
    order: [...(src.order ?? [])],
    ...(src.power ? { power: { ...src.power } } : {}),
    note: src.note ?? `The gates inside a ${def.type}, ${def.title.toLowerCase()}. This is a copy: changing it does not touch the real chip. Save it to use your version on the bench.`,
  };
}
