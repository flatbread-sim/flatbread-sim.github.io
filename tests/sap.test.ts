import { describe, expect, it } from 'vitest';
import { toNumber, type Logic } from '../src/engine/logic';
import { toHex } from '../src/parts/chipsSap';
import { Bench, sameStrip, settle } from './helpers';

/**
 * Put one chip on the board with a toggle on each named input, so a test can
 * set inputs by pin name and read outputs.
 */
function rig(type: string, inputs: Record<string, boolean>, props?: Record<string, unknown>) {
  const bench = new Bench().power();
  const pins = bench.chip('u1', type, 10);
  if (props) bench.parts.find((p) => p.id === 'u1')!.props = props;
  for (const [name, on] of Object.entries(inputs)) bench.toggle(`t.${name}`, sameStrip(pins[name]), on);
  const sim = bench.sim();
  settle(sim);
  const set = (vals: Record<string, boolean | number>) => {
    for (const [name, v] of Object.entries(vals)) sim.setProps(`t.${name}`, { on: Boolean(v) });
    settle(sim);
  };
  const get = (pin: string): Logic => sim.pinValue('u1', pin);
  const num = (names: string[]) => toNumber(names.map(get));
  /** Drive a group of input pins (little-endian) from a number. */
  const put = (names: string[], n: number) => set(Object.fromEntries(names.map((p, k) => [p, (n >> k) & 1])));
  const pulse = (pin: string, from: boolean) => {
    set({ [pin]: !from });
    set({ [pin]: from });
  };
  return { sim, set, get, num, put, pulse };
}

describe('74LS74 dual D flip-flop', () => {
  const inputs = { '1CLR': true, '1PRE': true, '1D': false, '1CLK': false, '2CLR': true, '2PRE': true, '2D': false, '2CLK': false };

  it('takes D on the rising edge only', () => {
    const c = rig('74LS74', inputs);
    expect(c.get('1Q')).toBe('0');
    c.set({ '1D': 1 });
    expect(c.get('1Q')).toBe('0');
    c.set({ '1CLK': 1 });
    expect([c.get('1Q'), c.get('1QN')]).toEqual(['1', '0']);
    c.set({ '1D': 0, '1CLK': 0 });
    expect(c.get('1Q')).toBe('1');
    expect(c.get('2Q')).toBe('0'); // the other flip-flop is independent
  });

  it('preset and clear act at once; both low drive Q and Q̅ high', () => {
    const c = rig('74LS74', inputs);
    c.set({ '1PRE': 0 });
    expect(c.get('1Q')).toBe('1');
    c.set({ '1PRE': 1, '1CLR': 0 });
    expect(c.get('1Q')).toBe('0');
    c.set({ '1PRE': 0 });
    expect([c.get('1Q'), c.get('1QN')]).toEqual(['1', '1']);
  });
});

describe.each([
  ['74LS76', true],
  ['74LS107', false],
])('%s JK flip-flop', (type, hasPreset) => {
  const inputs: Record<string, boolean> = { '1CLR': true, '1J': false, '1K': false, '1CLK': true };
  if (hasPreset) inputs['1PRE'] = true;

  it('follows the JK truth table on the falling edge', () => {
    const c = rig(type, inputs);
    const clock = () => c.pulse('1CLK', true); // high, low, high: one falling edge
    c.set({ '1J': 1 });
    expect(c.get('1Q')).toBe('0'); // nothing without a clock
    c.set({ '1CLK': 0 });
    expect(c.get('1Q')).toBe('1'); // set
    c.set({ '1CLK': 1 });
    expect(c.get('1Q')).toBe('1'); // rising edge does nothing
    c.set({ '1J': 0 });
    clock();
    expect(c.get('1Q')).toBe('1'); // J=K=0 holds
    c.set({ '1K': 1 });
    clock();
    expect(c.get('1Q')).toBe('0'); // reset
    c.set({ '1J': 1 });
    clock();
    expect(c.get('1Q')).toBe('1'); // toggle
    clock();
    expect([c.get('1Q'), c.get('1QN')]).toEqual(['0', '1']);
  });

  it('clear acts without a clock', () => {
    const c = rig(type, inputs);
    c.set({ '1J': 1 });
    c.pulse('1CLK', true);
    expect(c.get('1Q')).toBe('1');
    c.set({ '1CLR': 0 });
    expect(c.get('1Q')).toBe('0');
  });
});

describe('74LS273 octal register', () => {
  const D = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8'];
  const Q = ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'Q8'];
  const inputs = { CLR: true, CLK: false, ...Object.fromEntries(D.map((d) => [d, false])) };

  it('loads all 8 bits on a rising clock and clears at once', () => {
    const c = rig('74LS273', inputs);
    c.put(D, 0xa5);
    expect(c.num(Q)).toBe(0);
    c.set({ CLK: 1 });
    expect(c.num(Q)).toBe(0xa5);
    c.put(D, 0x3c);
    c.set({ CLK: 0 });
    expect(c.num(Q)).toBe(0xa5);
    c.set({ CLR: 0 });
    expect(c.num(Q)).toBe(0);
  });
});

describe('74LS138 decoder', () => {
  const Y = ['Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7'];
  const lowOutputs = (c: ReturnType<typeof rig>) => Y.filter((y) => c.get(y) === '0');

  it('pulls exactly the selected output low', () => {
    const c = rig('74LS138', { A: false, B: false, C: false, G1: true, G2A: false, G2B: false });
    for (let n = 0; n < 8; n++) {
      c.put(['A', 'B', 'C'], n);
      expect(lowOutputs(c)).toEqual([`Y${n}`]);
    }
  });

  it('holds every output high unless G1 is high and G2A, G2B are low', () => {
    const c = rig('74LS138', { A: false, B: false, C: false, G1: true, G2A: false, G2B: false });
    for (const off of [{ G1: 0 }, { G2A: 1 }, { G2B: 1 }] as Array<Record<string, number>>) {
      c.set(off);
      expect(lowOutputs(c)).toEqual([]);
      c.set({ G1: 1, G2A: 0, G2B: 0 });
    }
  });
});

describe('74LS157 multiplexer', () => {
  it('passes A when SEL is low, B when high, and forces 0 when G̅ is high', () => {
    const ins: Record<string, boolean> = { SEL: false, G: false };
    for (const n of [1, 2, 3, 4]) Object.assign(ins, { [`${n}A`]: false, [`${n}B`]: false });
    const c = rig('74LS157', ins);
    const A = ['1A', '2A', '3A', '4A'];
    const B = ['1B', '2B', '3B', '4B'];
    const Y = ['1Y', '2Y', '3Y', '4Y'];
    c.put(A, 0b1010);
    c.put(B, 0b0110);
    expect(c.num(Y)).toBe(0b1010);
    c.set({ SEL: 1 });
    expect(c.num(Y)).toBe(0b0110);
    c.set({ G: 1 });
    expect(c.num(Y)).toBe(0);
  });
});

describe('74LS189 RAM', () => {
  const A = ['A0', 'A1', 'A2', 'A3'];
  const D = ['D1', 'D2', 'D3', 'D4'];
  const Q = ['Q1', 'Q2', 'Q3', 'Q4'];
  const inputs = { CS: false, WE: true, A0: false, A1: false, A2: false, A3: false, D1: false, D2: false, D3: false, D4: false };

  it('writes each word and reads it back inverted', () => {
    const c = rig('74LS189', inputs);
    for (let a = 0; a < 16; a++) {
      c.put(A, a);
      c.put(D, (a * 7) & 15);
      c.pulse('WE', true);
    }
    for (let a = 0; a < 16; a++) {
      c.put(A, a);
      expect(c.num(Q)).toBe(~(a * 7) & 15);
    }
  });

  it('releases the outputs while writing and while CS̅ is high', () => {
    const c = rig('74LS189', inputs);
    c.set({ WE: 0 });
    expect(Q.map(c.get)).toEqual(['Z', 'Z', 'Z', 'Z']);
    c.set({ WE: 1, CS: 1 });
    expect(Q.map(c.get)).toEqual(['Z', 'Z', 'Z', 'Z']);
  });
});

describe('28C16 EEPROM', () => {
  const A = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10'];
  const IO = ['IO0', 'IO1', 'IO2', 'IO3', 'IO4', 'IO5', 'IO6', 'IO7'];
  const inputs = { CE: false, OE: false, WE: true, ...Object.fromEntries(A.map((a) => [a, false])) };
  const data = toHex([0x12, 0x34, 0x56, ...new Array(2045).fill(0xff)].map((b, k) => (k === 2047 ? 0x99 : b)));

  it('reads the contents given in props, FF where erased', () => {
    const c = rig('28C16', inputs, { data });
    const at = (n: number) => (c.put(A, n), c.num(IO));
    expect([at(0), at(1), at(2), at(3), at(2047)]).toEqual([0x12, 0x34, 0x56, 0xff, 0x99]);
  });

  it('releases the data pins unless CE̅ and OE̅ are low', () => {
    const c = rig('28C16', inputs, { data });
    c.set({ OE: 1 });
    expect(IO.map(c.get)).toEqual(new Array(8).fill('Z'));
    c.set({ OE: 0, CE: 1 });
    expect(IO.map(c.get)).toEqual(new Array(8).fill('Z'));
  });

  it('keeps its contents with the power unplugged', () => {
    const c = rig('28C16', inputs, { data });
    c.sim.setProps('psu', { plugged: false });
    settle(c.sim);
    expect(c.get('IO0')).toBe('Z');
    c.sim.setProps('psu', { plugged: true });
    settle(c.sim);
    c.put(A, 1);
    expect(c.num(IO)).toBe(0x34);
  });

  it('a low pulse on WE̅ writes the byte on the I/O pins', () => {
    const c = rig('28C16', { ...inputs, OE: true, ...Object.fromEntries(IO.map((d) => [d, false])) }, { data });
    c.put(A, 5);
    c.put(IO, 0xc3);
    c.pulse('WE', true);
    const mem = c.sim.partState('u1').mem as number[];
    expect([mem[4], mem[5], mem[6]]).toEqual([0xff, 0xc3, 0xff]);
  });

  it('a new data prop replaces the contents', () => {
    const c = rig('28C16', inputs, { data });
    c.sim.setProps('u1', { data: 'ab' });
    settle(c.sim);
    expect(c.num(IO)).toBe(0xab);
  });
});

describe('displays', () => {
  it('7-segment: common cathode lights segments driven high', () => {
    const c = rig('7seg', { A: true, B: false, G: true, DP: false, COM: false }, {});
    expect(c.sim.partState('u1').lit).toEqual([true, false, false, false, false, false, true, false]);
  });

  it('7-segment: common anode lights segments pulled low', () => {
    const c = rig('7seg', { A: false, B: true, COM: true }, { common: 'anode' });
    const lit = c.sim.partState('u1').lit as boolean[];
    expect([lit[0], lit[1]]).toEqual([true, false]);
  });

  it('LED bar: each segment lights from its anode to the opposite cathode', () => {
    const c = rig('ledbar', { A1: true, K1: false, A2: true, K2: true, A10: true, K10: false });
    const lit = c.sim.partState('u1').lit as boolean[];
    expect([lit[0], lit[1], lit[9], lit[5]]).toEqual([true, false, true, false]);
  });
});
