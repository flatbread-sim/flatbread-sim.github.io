import { describe, expect, it } from 'vitest';
import { hole } from '../src/board/breadboard';
import { placeDip } from '../src/board/place';
import { Simulator } from '../src/engine/simulator';
import { expandCircuit, labCircuit, labPinNode } from '../src/lab/expand';
import { pinout, shellDef, customType, type ChipDesign, type LabEl } from '../src/lab/model';
import { Bench, registry, sameStrip, settle } from './helpers';

const pin = (id: string, kind: 'in' | 'out', name: string, y = 0): LabEl => ({ id, kind, name, x: 0, y });
const g = (id: string, gate: 'and' | 'xor' | 'or' | 'nor' | 'nand' | 'not', n = 2): LabEl => ({ id, kind: 'gate', gate, n, x: 0, y: 0 });
const w = (a: string, b: string, i: number) => ({ id: `w${i}`, a, b });

const halfAdder: ChipDesign = {
  id: 'ha',
  name: 'Half adder',
  elements: [pin('a', 'in', 'A', 0), pin('b', 'in', 'B', 1), pin('s', 'out', 'S', 0), pin('c', 'out', 'C', 1), g('x', 'xor'), g('n', 'and')],
  wires: [w('a:P', 'x:A', 1), w('b:P', 'x:B', 2), w('a:P', 'n:A', 3), w('b:P', 'n:B', 4), w('x:Y', 's:P', 5), w('n:Y', 'c:P', 6)],
};

/** Run a design in the lab with these inputs and read its output pins. */
function lab(d: ChipDesign, inputs: Record<string, boolean>, lib: ChipDesign[] = []) {
  const libMap = new Map(lib.map((x) => [x.id, x]));
  for (const x of [d, ...lib]) registry.set(customType(x.id), shellDef(x));
  const sim = new Simulator(labCircuit(d, inputs, registry, libMap), registry);
  settle(sim);
  const out = (id: string) => sim.holeValue(labPinNode(id));
  return { sim, out };
}

describe('gate lab', () => {
  it('a half adder from an XOR and an AND follows its truth table', () => {
    for (const [a, b, s, c] of [
      [0, 0, '0', '0'],
      [0, 1, '1', '0'],
      [1, 0, '1', '0'],
      [1, 1, '0', '1'],
    ] as const) {
      const { out } = lab(halfAdder, { a: !!a, b: !!b });
      expect([out('s'), out('c')]).toEqual([s, c]);
    }
  });

  it('an SR latch from two NORs remembers', () => {
    const latch: ChipDesign = {
      id: 'sr',
      name: 'SR latch',
      elements: [pin('s', 'in', 'S'), pin('r', 'in', 'R'), pin('q', 'out', 'Q'), g('n1', 'nor'), g('n2', 'nor')],
      wires: [w('r:P', 'n1:A', 1), w('n2:Y', 'n1:B', 2), w('s:P', 'n2:A', 3), w('n1:Y', 'n2:B', 4), w('n1:Y', 'q:P', 5)],
    };
    const l = lab(latch, { s: true, r: false });
    expect(l.out('q')).toBe('1');
    l.sim.setProps('lab~in~s', { on: false });
    settle(l.sim);
    expect(l.out('q')).toBe('1'); // held
    l.sim.setProps('lab~in~r', { on: true });
    settle(l.sim);
    expect(l.out('q')).toBe('0');
    l.sim.setProps('lab~in~r', { on: false });
    settle(l.sim);
    expect(l.out('q')).toBe('0'); // held
  });

  it('a full adder built from two half-adder chips and an OR', () => {
    const full: ChipDesign = {
      id: 'fa',
      name: 'Full adder',
      elements: [
        pin('a', 'in', 'A'), pin('b', 'in', 'B'), pin('ci', 'in', 'CIN'), pin('s', 'out', 'S'), pin('co', 'out', 'COUT'),
        { id: 'h1', kind: 'block', type: customType('ha'), x: 0, y: 0 },
        { id: 'h2', kind: 'block', type: customType('ha'), x: 0, y: 0 },
        g('o', 'or'),
      ],
      wires: [
        w('a:P', 'h1:A', 1), w('b:P', 'h1:B', 2), w('h1:S', 'h2:A', 3), w('ci:P', 'h2:B', 4),
        w('h2:S', 's:P', 5), w('h1:C', 'o:A', 6), w('h2:C', 'o:B', 7), w('o:Y', 'co:P', 8),
      ],
    };
    for (let n = 0; n < 8; n++) {
      const [a, b, c] = [n & 1, (n >> 1) & 1, (n >> 2) & 1];
      const { out } = lab(full, { a: !!a, b: !!b, ci: !!c }, [halfAdder]);
      const sum = a + b + c;
      expect([out('s'), out('co')]).toEqual([String(sum & 1), String(sum >> 1)]);
    }
  });

  it('a 74LS00 can sit inside a custom chip, powered for you', () => {
    const inv: ChipDesign = {
      id: 'inv',
      name: 'NAND as NOT',
      elements: [pin('a', 'in', 'A'), pin('y', 'out', 'Y'), { id: 'u', kind: 'block', type: '74LS00', x: 0, y: 0 }],
      wires: [w('a:P', 'u:1A', 1), w('a:P', 'u:1B', 2), w('u:1Y', 'y:P', 3)],
    };
    expect(lab(inv, { a: true }).out('y')).toBe('0');
    expect(lab(inv, { a: false }).out('y')).toBe('1');
  });
});

describe('custom chips on the bench', () => {
  it('lays pins out like a 74 part: GND last on the bottom row, VCC last', () => {
    const p = pinout(halfAdder);
    expect(p.size).toBe(8);
    expect(p.pins.map((x) => x.name)).toEqual(['A', 'B', 'S', 'GND', 'C', 'NC1', 'NC2', 'VCC']);
  });

  it('works on a board only when VCC and GND are wired', () => {
    registry.set(customType('ha'), shellDef(halfAdder));
    const bench = new Bench().power();
    const pins = bench.chip('u1', customType('ha'), 10);
    bench.toggle('ta', sameStrip(pins.A), true);
    bench.toggle('tb', sameStrip(pins.B), true);
    const c = { ...bench.circuit(), chips: [halfAdder] };
    const sim = new Simulator(expandCircuit(c, registry), registry);
    settle(sim);
    expect([sim.pinValue('u1', 'S'), sim.pinValue('u1', 'C')]).toEqual(['0', '1']);

    // Without power the insides are dark: outputs float.
    const dark = new Bench().power();
    dark.chip('u1', customType('ha'), 10, false);
    dark.toggle('ta', sameStrip(hole('b1', 'e', 10)), true);
    const sim2 = new Simulator(expandCircuit({ ...dark.circuit(), chips: [halfAdder] }, registry), registry);
    settle(sim2);
    expect(sim2.pinValue('u1', 'C')).toBe('Z');
    void placeDip;
  });
});
