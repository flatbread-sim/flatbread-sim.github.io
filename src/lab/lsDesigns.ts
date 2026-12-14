import type { GateKind } from '../parts/gates';
import type { PartDef } from '../parts/types';
import type { ChipDesign, LabEl, LabWire } from './model';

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
  /** A gate whose inputs come from `ins`; returns its output port. */
  gate(gate: GateKind, x: number, y: number, ins: string[]) {
    const id = `g${++this.n}`;
    this.els.push({ id, kind: 'gate', gate, n: ins.length, x, y });
    ins.forEach((src, i) => this.wire(src, `${id}:${'ABCD'[i]}`));
    return `${id}:Y`;
  }
  wire(a: string, b: string) {
    this.wires.push({ id: `w${this.wires.length + 1}`, a, b });
  }
  design(def: PartDef, note?: string): LsDesign {
    const order = def.pins.filter((p) => p.dir !== 'vcc' && p.dir !== 'gnd').map((p) => `p${p.name}`);
    return { id: def.type, name: def.type, elements: this.els, wires: this.wires, order, note };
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

const BUILDERS: Record<string, (def: PartDef) => LsDesign> = {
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
