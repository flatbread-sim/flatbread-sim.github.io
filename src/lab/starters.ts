import type { GateKind } from '../parts/gates';
import type { ChipDesign, LabEl, LabWire } from './model';

/**
 * Gate lab starters: small classic designs to open, flip the inputs of and
 * change. Each opens as an unsaved draft. `truth` gives the expected outputs
 * for every input combination of the combinational ones, so tests can check
 * them against the simulator.
 */
export interface Starter {
  key: string;
  name: string;
  /** One line for the parts list. */
  hint: string;
  /** What to notice, shown in the lab panel while the draft is open. */
  note: string;
  design: () => Omit<ChipDesign, 'id'>;
  /** Input pin names in order, and a function from their values to the output pins' values. */
  truth?: { inputs: string[]; fn: (v: Record<string, boolean>) => Record<string, boolean> };
}

/** A tiny builder: pins and gates by name, wires written `name.port` (a pin's port is implied). */
function build(name: string, note: string, parts: [string, LabEl['kind'] | GateKind, number, number, number?, ('0' | '1')?][], links: [string, string][]) {
  const elements: LabEl[] = [];
  const kindOf = new Map<string, string>();
  for (const [id, k, x, y, n, init] of parts) {
    if ([...kindOf.keys()].some((o) => o.toLowerCase() === id.toLowerCase())) throw new Error(`starter ${name}: ${id} used twice`);
    kindOf.set(id, k);
    if (k === 'in' || k === 'out') elements.push({ id: id.toLowerCase(), kind: k, name: id, x, y });
    else elements.push({ id, kind: 'gate', gate: k as GateKind, n: n ?? 2, x, y, ...(init ? { init } : {}) });
  }
  const ep = (s: string) => {
    const [id, port] = s.split('.');
    const k = kindOf.get(id);
    if (!k) throw new Error(`starter ${name}: no part ${id}`);
    return k === 'in' || k === 'out' ? `${id.toLowerCase()}:P` : `${id}:${port ?? 'Y'}`;
  };
  const wires: LabWire[] = links.map(([a, b], i) => ({ id: `w${i + 1}`, a: ep(a), b: ep(b) }));
  return { name, note, elements, wires };
}

export const STARTERS: Starter[] = [
  {
    key: 'nand-all',
    name: 'NAND does everything',
    hint: 'NOT, AND and OR from NANDs only',
    note: 'Every gate here is a NAND. Tie both inputs together and it is a NOT; follow it with a NOT and it is an AND; invert both inputs first and it is an OR. That is why NAND is called universal.',
    design: () =>
      build(
        'NAND does everything',
        '',
        [
          ['A', 'in', 40, 60],
          ['B', 'in', 40, 220],
          ['n1', 'nand', 200, 20],
          ['n2', 'nand', 200, 100],
          ['n3', 'nand', 340, 100],
          ['n4', 'nand', 200, 180],
          ['n5', 'nand', 200, 250],
          ['n6', 'nand', 340, 210],
          ['NOT', 'out', 480, 30],
          ['AND', 'out', 480, 110],
          ['OR', 'out', 480, 220],
        ],
        [
          ['A', 'n1.A'], ['A', 'n1.B'], ['n1', 'NOT'],
          ['A', 'n2.A'], ['B', 'n2.B'], ['n2', 'n3.A'], ['n2', 'n3.B'], ['n3', 'AND'],
          ['A', 'n4.A'], ['A', 'n4.B'], ['B', 'n5.A'], ['B', 'n5.B'], ['n4', 'n6.A'], ['n5', 'n6.B'], ['n6', 'OR'],
        ],
      ),
    truth: { inputs: ['A', 'B'], fn: ({ A, B }) => ({ NOT: !A, AND: A && B, OR: A || B }) },
  },
  {
    key: 'xor-nand',
    name: 'XOR from four NANDs',
    hint: 'The classic four-gate trick',
    note: 'The first NAND is low only when A and B are both high. The middle pair each pass one input through unless both are high, and the last NAND joins them: high when exactly one input is high.',
    design: () =>
      build(
        'XOR from NANDs',
        '',
        [
          ['A', 'in', 40, 40],
          ['B', 'in', 40, 160],
          ['n1', 'nand', 180, 90],
          ['n2', 'nand', 320, 30],
          ['n3', 'nand', 320, 150],
          ['n4', 'nand', 460, 90],
          ['Y', 'out', 600, 100],
        ],
        [
          ['A', 'n1.A'], ['B', 'n1.B'],
          ['A', 'n2.A'], ['n1', 'n2.B'],
          ['n1', 'n3.A'], ['B', 'n3.B'],
          ['n2', 'n4.A'], ['n3', 'n4.B'], ['n4', 'Y'],
        ],
      ),
    truth: { inputs: ['A', 'B'], fn: ({ A, B }) => ({ Y: A !== B }) },
  },
  {
    key: 'full-adder',
    name: 'Full adder',
    hint: 'Two half adders and an OR',
    note: 'The left XOR and AND are a half adder for A and B; the right pair adds the carry in. A carry out comes from either half, so an OR joins them. Chain four of these and you have a 74LS283.',
    design: () =>
      build(
        'Full adder',
        '',
        [
          ['A', 'in', 40, 40],
          ['B', 'in', 40, 120],
          ['CIN', 'in', 40, 220],
          ['x1', 'xor', 180, 40],
          ['a1', 'and', 180, 120],
          ['x2', 'xor', 340, 80],
          ['a2', 'and', 340, 180],
          ['o1', 'or', 480, 140],
          ['S', 'out', 620, 90],
          ['COUT', 'out', 620, 150],
        ],
        [
          ['A', 'x1.A'], ['B', 'x1.B'], ['A', 'a1.A'], ['B', 'a1.B'],
          ['x1', 'x2.A'], ['CIN', 'x2.B'], ['x1', 'a2.A'], ['CIN', 'a2.B'],
          ['a1', 'o1.A'], ['a2', 'o1.B'], ['x2', 'S'], ['o1', 'COUT'],
        ],
      ),
    truth: {
      inputs: ['A', 'B', 'CIN'],
      fn: ({ A, B, CIN }) => {
        const n = +A + +B + +CIN;
        return { S: n % 2 === 1, COUT: n >= 2 };
      },
    },
  },
  {
    key: 'mux2',
    name: '2-to-1 multiplexer',
    hint: 'A select line picks the input',
    note: 'With S low the top AND lets A through; with S high the bottom AND lets B through. The NOT makes sure only one of them is ever open. The 74LS157 is four of these sharing one S.',
    design: () =>
      build(
        '2-to-1 mux',
        '',
        [
          ['A', 'in', 40, 40],
          ['B', 'in', 40, 140],
          ['S', 'in', 40, 240],
          ['n1', 'not', 180, 240],
          ['a1', 'and', 320, 40],
          ['a2', 'and', 320, 140],
          ['o1', 'or', 460, 90],
          ['Y', 'out', 600, 100],
        ],
        [
          ['S', 'n1.A'], ['A', 'a1.A'], ['n1', 'a1.B'], ['B', 'a2.A'], ['S', 'a2.B'],
          ['a1', 'o1.A'], ['a2', 'o1.B'], ['o1', 'Y'],
        ],
      ),
    truth: { inputs: ['A', 'B', 'S'], fn: ({ A, B, S }) => ({ Y: S ? B : A }) },
  },
  {
    key: 'decoder2',
    name: '2-to-4 decoder',
    hint: 'One output per input code',
    note: 'Each AND watches for one code on A1 A0, using the NOTs to look for zeros. Exactly one output is high at a time. The 74LS138 does the same for three bits, with active-low outputs.',
    design: () =>
      build(
        '2-to-4 decoder',
        '',
        [
          ['A0', 'in', 40, 40],
          ['A1', 'in', 40, 140],
          ['n0', 'not', 180, 80],
          ['n1', 'not', 180, 180],
          ['g0', 'and', 340, 20],
          ['g1', 'and', 340, 100],
          ['g2', 'and', 340, 180],
          ['g3', 'and', 340, 260],
          ['Y0', 'out', 480, 30],
          ['Y1', 'out', 480, 110],
          ['Y2', 'out', 480, 190],
          ['Y3', 'out', 480, 270],
        ],
        [
          ['A0', 'n0.A'], ['A1', 'n1.A'],
          ['n0', 'g0.A'], ['n1', 'g0.B'],
          ['A0', 'g1.A'], ['n1', 'g1.B'],
          ['n0', 'g2.A'], ['A1', 'g2.B'],
          ['A0', 'g3.A'], ['A1', 'g3.B'],
          ['g0', 'Y0'], ['g1', 'Y1'], ['g2', 'Y2'], ['g3', 'Y3'],
        ],
      ),
    truth: {
      inputs: ['A0', 'A1'],
      fn: ({ A0, A1 }) => {
        const k = +A0 + 2 * +A1;
        return { Y0: k === 0, Y1: k === 1, Y2: k === 2, Y3: k === 3 };
      },
    },
  },
  {
    key: 'd-latch',
    name: 'SR latch to D latch',
    hint: 'Memory from two NORs, level-triggered',
    note: 'The two NORs on the right feed each other: that loop is an SR latch, and it holds its state. The ANDs in front only pass D through while EN is high, so Q follows D while EN is high and freezes when it goes low. Compare the D flip-flop block, which only changes on the clock edge.',
    design: () =>
      build(
        'D latch',
        '',
        [
          ['D', 'in', 40, 40],
          ['EN', 'in', 40, 160],
          ['n1', 'not', 180, 120],
          ['a1', 'and', 320, 20],
          ['a2', 'and', 320, 120],
          ['r1', 'nor', 470, 20, 2, '1'],
          ['r2', 'nor', 470, 120, 2, '0'],
          ['QN', 'out', 620, 30],
          ['Q', 'out', 620, 130],
        ],
        [
          ['D', 'a1.A'], ['EN', 'a1.B'], ['D', 'n1.A'], ['n1', 'a2.A'], ['EN', 'a2.B'],
          ['a1', 'r1.A'], ['r2', 'r1.B'], ['r1', 'r2.A'], ['a2', 'r2.B'],
          ['r1', 'QN'], ['r2', 'Q'],
        ],
      ),
  },
  {
    key: 'majority',
    name: 'Majority vote',
    hint: 'High when two of three are on',
    note: 'Each AND checks one pair of voters; if any pair agrees on high, the OR passes it on. Majority voters keep spacecraft computers honest: three copies vote, and one faulty copy is outvoted.',
    design: () =>
      build(
        'Majority vote',
        '',
        [
          ['A', 'in', 40, 40],
          ['B', 'in', 40, 120],
          ['C', 'in', 40, 200],
          ['a1', 'and', 200, 20],
          ['a2', 'and', 200, 100],
          ['a3', 'and', 200, 180],
          ['o1', 'or', 360, 80, 3],
          ['Y', 'out', 500, 100],
        ],
        [
          ['A', 'a1.A'], ['B', 'a1.B'], ['A', 'a2.A'], ['C', 'a2.B'], ['B', 'a3.A'], ['C', 'a3.B'],
          ['a1', 'o1.A'], ['a2', 'o1.B'], ['a3', 'o1.C'], ['o1', 'Y'],
        ],
      ),
    truth: { inputs: ['A', 'B', 'C'], fn: ({ A, B, C }) => ({ Y: +A + +B + +C >= 2 }) },
  },
  {
    key: 'compare2',
    name: '2-bit comparator',
    hint: 'A equals B, and A greater than B',
    note: 'An XNOR is high when two bits match, so A = B when both pairs match. A is bigger if its high bit wins outright, or the high bits match and its low bit wins. Read it as a number: A1 A0 against B1 B0.',
    design: () =>
      build(
        '2-bit comparator',
        '',
        [
          ['A1', 'in', 40, 40],
          ['B1', 'in', 40, 110],
          ['A0', 'in', 40, 200],
          ['B0', 'in', 40, 270],
          ['x1', 'xnor', 200, 60],
          ['x0', 'xnor', 200, 200],
          ['m1', 'not', 200, 140],
          ['m0', 'not', 200, 280],
          ['e', 'and', 380, 120],
          ['g1', 'and', 380, 20],
          ['g0', 'and', 380, 200, 3],
          ['o1', 'or', 520, 60],
          ['GT', 'out', 660, 70],
          ['EQ', 'out', 660, 130],
        ],
        [
          ['A1', 'x1.A'], ['B1', 'x1.B'], ['A0', 'x0.A'], ['B0', 'x0.B'], ['B1', 'm1.A'], ['B0', 'm0.A'],
          ['x1', 'e.A'], ['x0', 'e.B'], ['e', 'EQ'],
          ['A1', 'g1.A'], ['m1', 'g1.B'],
          ['x1', 'g0.A'], ['A0', 'g0.B'], ['m0', 'g0.C'],
          ['g1', 'o1.A'], ['g0', 'o1.B'], ['o1', 'GT'],
        ],
      ),
    truth: {
      inputs: ['A1', 'A0', 'B1', 'B0'],
      fn: ({ A1, A0, B1, B0 }) => {
        const a = 2 * +A1 + +A0;
        const b = 2 * +B1 + +B0;
        return { EQ: a === b, GT: a > b };
      },
    },
  },
];

/** A fresh draft of a starter, with its note. */
export function starterDesign(s: Starter, id: string): ChipDesign {
  return { ...s.design(), id, name: s.name, note: s.note };
}
