import { and, bool, not, or, toBits, toNumber, xor, type Logic } from '../engine/logic';
import type { EvalContext, PartDef, PinDef, PinDir } from './types';

/**
 * 74LS-series chips with their real pinouts (pin 1 first). Delays are the
 * datasheet typical figures, rounded.
 */

const pin = (name: string, dir: PinDir = 'in', activeLow = false): PinDef => ({ name, dir, activeLow });
const VCC = pin('VCC', 'vcc');
const GND = pin('GND', 'gnd');
const rose = (ctx: EvalContext, name: string) => ctx.prev[name] === '0' && ctx.inputs[name] === '1';

// ------------------------------------------------------------------ gates

type Gate2 = (a: Logic, b: Logic) => Logic;

/** The 7400 family's quad 2-input layout: 1A 1B 1Y 2A 2B 2Y GND 3Y 3A 3B 4Y 4A 4B VCC. */
function quad2(type: string, title: string, fn: Gate2, delayNs: number): PartDef {
  return {
    type,
    title,
    description: `${title}, four independent gates.`,
    category: 'gate',
    package: { kind: 'dip', pins: 14 },
    pins: [
      pin('1A'), pin('1B'), pin('1Y', 'out'), pin('2A'), pin('2B'), pin('2Y', 'out'), GND,
      pin('3Y', 'out'), pin('3A'), pin('3B'), pin('4Y', 'out'), pin('4A'), pin('4B'), VCC,
    ],
    delayNs,
    evaluate: ({ inputs: i }) => ({
      outputs: { '1Y': fn(i['1A'], i['1B']), '2Y': fn(i['2A'], i['2B']), '3Y': fn(i['3A'], i['3B']), '4Y': fn(i['4A'], i['4B']) },
    }),
  };
}

export const ls00 = quad2('74LS00', 'Quad 2-input NAND', (a, b) => not(and(a, b)), 10);
export const ls08 = quad2('74LS08', 'Quad 2-input AND', (a, b) => and(a, b), 10);
export const ls32 = quad2('74LS32', 'Quad 2-input OR', (a, b) => or(a, b), 14);
export const ls86 = quad2('74LS86', 'Quad 2-input XOR', xor, 12);

/** 74LS02 has its own layout: outputs come first in each gate. */
export const ls02: PartDef = {
  type: '74LS02',
  title: 'Quad 2-input NOR',
  description: 'Quad 2-input NOR, four independent gates.',
  category: 'gate',
  package: { kind: 'dip', pins: 14 },
  pins: [
    pin('1Y', 'out'), pin('1A'), pin('1B'), pin('2Y', 'out'), pin('2A'), pin('2B'), GND,
    pin('3A'), pin('3B'), pin('3Y', 'out'), pin('4A'), pin('4B'), pin('4Y', 'out'), VCC,
  ],
  delayNs: 10,
  evaluate: ({ inputs: i }) => ({
    outputs: {
      '1Y': not(or(i['1A'], i['1B'])), '2Y': not(or(i['2A'], i['2B'])),
      '3Y': not(or(i['3A'], i['3B'])), '4Y': not(or(i['4A'], i['4B'])),
    },
  }),
};

export const ls04: PartDef = {
  type: '74LS04',
  title: 'Hex inverter',
  description: 'Six NOT gates.',
  category: 'gate',
  package: { kind: 'dip', pins: 14 },
  pins: [
    pin('1A'), pin('1Y', 'out'), pin('2A'), pin('2Y', 'out'), pin('3A'), pin('3Y', 'out'), GND,
    pin('4Y', 'out'), pin('4A'), pin('5Y', 'out'), pin('5A'), pin('6Y', 'out'), pin('6A'), VCC,
  ],
  delayNs: 10,
  evaluate: ({ inputs: i }) => ({
    outputs: Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`${n}Y`, not(i[`${n}A`])])),
  }),
};

// ---------------------------------------------------------- 74LS161 counter

/**
 * Synchronous 4-bit binary counter. CLR low clears at once; on a rising CLK,
 * LOAD low loads A–D, otherwise it counts when ENP and ENT are both high.
 * RCO is high when ENT is high and the count is 15.
 * Power-up count is 0 (real chips start random; see the honest footnotes).
 */
export const ls161: PartDef = {
  type: '74LS161',
  title: '4-bit binary counter',
  description: 'Synchronous counter with load and asynchronous clear.',
  category: 'sequential',
  package: { kind: 'dip', pins: 16 },
  pins: [
    pin('CLR', 'in', true), pin('CLK'), pin('A'), pin('B'), pin('C'), pin('D'), pin('ENP'), GND,
    pin('LOAD', 'in', true), pin('ENT'), pin('QD', 'out'), pin('QC', 'out'), pin('QB', 'out'), pin('QA', 'out'), pin('RCO', 'out'), VCC,
  ],
  delayNs: 18,
  initState: () => ({ q: 0 }),
  evaluate(ctx) {
    const i = ctx.inputs;
    let q = ctx.state.q as number | null;
    if (i.CLR === '0') q = 0;
    else if (rose(ctx, 'CLK')) {
      if (i.LOAD === '0') q = toNumber([i.A, i.B, i.C, i.D]);
      else if (i.ENP === '1' && i.ENT === '1') q = q === null ? null : (q + 1) & 15;
      else if (i.ENP !== '0' && i.ENT !== '0') q = null; // an X enable makes the count unknown
    }
    const bits: Logic[] = q === null ? ['X', 'X', 'X', 'X'] : toBits(q, 4);
    const rco = q === null ? 'X' : and(i.ENT, bool(q === 15));
    return { state: { q }, outputs: { QA: bits[0], QB: bits[1], QC: bits[2], QD: bits[3], RCO: rco } };
  },
};

// ------------------------------------------------- 74LS194 shift register

/**
 * 4-bit bidirectional universal shift register. CLR low clears at once. On a
 * rising CLK, S1 S0 pick the job: 00 hold, 01 shift right (SR into QA, each
 * bit moves toward QD), 10 shift left (SL into QD, toward QA), 11 load A–D.
 */
export const ls194: PartDef = {
  type: '74LS194',
  title: '4-bit shift register',
  description: 'Shifts left or right, loads in parallel, or holds. Clear.',
  category: 'sequential',
  package: { kind: 'dip', pins: 16 },
  pins: [
    pin('CLR', 'in', true), pin('SR'), pin('A'), pin('B'), pin('C'), pin('D'), pin('SL'), GND,
    pin('S0'), pin('S1'), pin('CLK'), pin('QD', 'out'), pin('QC', 'out'), pin('QB', 'out'), pin('QA', 'out'), VCC,
  ],
  delayNs: 14,
  initState: () => ({ q: 0 }),
  evaluate(ctx) {
    const i = ctx.inputs;
    let q = ctx.state.q as number | null;
    const known = (...v: Logic[]) => v.every((x) => x === '0' || x === '1');
    if (i.CLR === '0') q = 0;
    else if (rose(ctx, 'CLK')) {
      if (!known(i.S0, i.S1)) q = null;
      else if (i.S1 === '0' && i.S0 === '1') q = q === null || !known(i.SR) ? null : ((q << 1) & 15) | (i.SR === '1' ? 1 : 0);
      else if (i.S1 === '1' && i.S0 === '0') q = q === null || !known(i.SL) ? null : (q >> 1) | (i.SL === '1' ? 8 : 0);
      else if (i.S1 === '1' && i.S0 === '1') q = known(i.A, i.B, i.C, i.D) ? toNumber([i.A, i.B, i.C, i.D]) : null;
    }
    const bits: Logic[] = q === null ? ['X', 'X', 'X', 'X'] : toBits(q, 4);
    return { state: { q }, outputs: { QA: bits[0], QB: bits[1], QC: bits[2], QD: bits[3] } };
  },
};

// --------------------------------------------------------- 74LS173 register

/**
 * 4-bit D register with three-state outputs. CLR high clears at once. On a
 * rising CLK it loads 1D–4D when G1 and G2 are both low. Outputs drive only
 * when M and N are both low; otherwise they are released (Z).
 */
export const ls173: PartDef = {
  type: '74LS173',
  title: '4-bit register, three-state',
  description: 'D register with load enables and three-state outputs.',
  category: 'sequential',
  package: { kind: 'dip', pins: 16 },
  pins: [
    pin('M', 'in', true), pin('N', 'in', true), pin('1Q', 'out'), pin('2Q', 'out'), pin('3Q', 'out'), pin('4Q', 'out'), pin('CLK'), GND,
    pin('G1', 'in', true), pin('G2', 'in', true), pin('4D'), pin('3D'), pin('2D'), pin('1D'), pin('CLR'), VCC,
  ],
  delayNs: 23,
  initState: () => ({ q: 0 }),
  evaluate(ctx) {
    const i = ctx.inputs;
    let q = ctx.state.q as number | null;
    if (i.CLR === '1') q = 0;
    else if (rose(ctx, 'CLK')) {
      if (i.G1 === '0' && i.G2 === '0') q = toNumber([i['1D'], i['2D'], i['3D'], i['4D']]);
      else if (i.G1 !== '1' && i.G2 !== '1') q = null;
    }
    const enabled = or(i.M, i.N);
    const bits: Logic[] = q === null ? ['X', 'X', 'X', 'X'] : toBits(q, 4);
    const out = (b: Logic): Logic => (enabled === '0' ? b : enabled === '1' ? 'Z' : 'X');
    return { state: { q }, outputs: { '1Q': out(bits[0]), '2Q': out(bits[1]), '3Q': out(bits[2]), '4Q': out(bits[3]) } };
  },
};

// ------------------------------------------------------ 74LS245 transceiver

const A_PINS = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8'];
const B_PINS = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8'];

/**
 * Octal bus transceiver. With OE low, DIR high drives A onto B and DIR low
 * drives B onto A. With OE high both sides are released.
 */
export const ls245: PartDef = {
  type: '74LS245',
  title: 'Octal bus transceiver',
  description: 'Connects two 8-bit buses in either direction, or neither.',
  category: 'bus',
  package: { kind: 'dip', pins: 20 },
  pins: [
    pin('DIR'), ...A_PINS.map((n) => pin(n, 'io')), GND,
    ...[...B_PINS].reverse().map((n) => pin(n, 'io')), pin('OE', 'in', true), VCC,
  ],
  delayNs: 12,
  evaluate({ inputs: i }) {
    const out: Record<string, Logic> = {};
    const enabled = i.OE === '0';
    const aToB = enabled && i.DIR === '1';
    const bToA = enabled && i.DIR === '0';
    const unknown = i.OE === 'X' || (enabled && i.DIR === 'X');
    for (let k = 0; k < 8; k++) {
      out[B_PINS[k]] = aToB ? i[A_PINS[k]] : unknown ? 'X' : 'Z';
      out[A_PINS[k]] = bToA ? i[B_PINS[k]] : unknown ? 'X' : 'Z';
    }
    return { outputs: out };
  },
};

// ------------------------------------------------------------ 74LS283 adder

/** 4-bit binary full adder: Σ = A + B + C0, carry out on C4. */
export const ls283: PartDef = {
  type: '74LS283',
  title: '4-bit binary full adder',
  description: 'Adds two 4-bit numbers and a carry in. Chain C4 to the next C0 for 8 bits.',
  category: 'arithmetic',
  package: { kind: 'dip', pins: 16 },
  pins: [
    pin('S2', 'out'), pin('B2'), pin('A2'), pin('S1', 'out'), pin('A1'), pin('B1'), pin('C0'), GND,
    pin('C4', 'out'), pin('S4', 'out'), pin('B4'), pin('A4'), pin('S3', 'out'), pin('A3'), pin('B3'), VCC,
  ],
  delayNs: 24,
  evaluate({ inputs: i }) {
    const a = toNumber([i.A1, i.A2, i.A3, i.A4]);
    const b = toNumber([i.B1, i.B2, i.B3, i.B4]);
    const c = toNumber([i.C0]);
    if (a === null || b === null || c === null) {
      return { outputs: { S1: 'X', S2: 'X', S3: 'X', S4: 'X', C4: 'X' } };
    }
    const sum = toBits(a + b + c, 5);
    return { outputs: { S1: sum[0], S2: sum[1], S3: sum[2], S4: sum[3], C4: sum[4] } };
  },
};

export const chips74: PartDef[] = [ls00, ls02, ls04, ls08, ls32, ls86, ls161, ls173, ls194, ls245, ls283];
