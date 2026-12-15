import { describe, expect, it } from 'vitest';
import { toNumber, type Logic } from '../src/engine/logic';
import type { Simulator } from '../src/engine/simulator';
import { Bench, sameStrip, settle } from './helpers';

const read = (sim: Simulator, id: string, pins: string[]) => toNumber(pins.map((p) => sim.pinValue(id, p)));

/** Pulse a toggle-driven clock line: low, then high, settling after each. */
function tick(sim: Simulator, clk: string) {
  sim.setProps(clk, { on: false });
  settle(sim);
  sim.setProps(clk, { on: true });
  settle(sim);
}

describe('74LS161 counter', () => {
  const build = () => {
    const bench = new Bench().power();
    const p = bench.chip('u1', '74LS161', 10);
    const sw = (id: string, pin: string, on: boolean) => bench.toggle(id, sameStrip(p[pin]), on);
    sw('clr', 'CLR', true);
    sw('load', 'LOAD', true);
    sw('enp', 'ENP', true);
    sw('ent', 'ENT', true);
    sw('clk', 'CLK', false);
    ['A', 'B', 'C', 'D'].forEach((n, i) => sw(`d${n}`, n, [true, false, true, false][i])); // 5
    const sim = bench.sim();
    settle(sim);
    return sim;
  };
  const Q = ['QA', 'QB', 'QC', 'QD'];

  it('powers up at 0 and counts on each rising edge, wrapping at 16', () => {
    const sim = build();
    expect(read(sim, 'u1', Q)).toBe(0);
    for (let n = 1; n <= 17; n++) {
      tick(sim, 'clk');
      expect(read(sim, 'u1', Q)).toBe(n & 15);
    }
  });

  it('does not count on a falling edge', () => {
    const sim = build();
    sim.setProps('clk', { on: true });
    settle(sim);
    expect(read(sim, 'u1', Q)).toBe(1);
    sim.setProps('clk', { on: false });
    settle(sim);
    expect(read(sim, 'u1', Q)).toBe(1);
  });

  it('RCO goes high at 15 only while ENT is high', () => {
    const sim = build();
    for (let n = 0; n < 15; n++) tick(sim, 'clk');
    expect(sim.pinValue('u1', 'RCO')).toBe('1');
    sim.setProps('ent', { on: false });
    settle(sim);
    expect(sim.pinValue('u1', 'RCO')).toBe('0');
  });

  it('holds when ENP or ENT is low', () => {
    const sim = build();
    tick(sim, 'clk');
    sim.setProps('enp', { on: false });
    tick(sim, 'clk');
    expect(read(sim, 'u1', Q)).toBe(1);
  });

  it('LOAD low loads A–D on the next rising edge, not before (synchronous)', () => {
    const sim = build();
    sim.setProps('load', { on: false });
    settle(sim);
    expect(read(sim, 'u1', Q)).toBe(0);
    tick(sim, 'clk');
    expect(read(sim, 'u1', Q)).toBe(5);
  });

  it('CLR low clears at once, without a clock (asynchronous)', () => {
    const sim = build();
    tick(sim, 'clk');
    tick(sim, 'clk');
    expect(read(sim, 'u1', Q)).toBe(2);
    sim.setProps('clr', { on: false });
    settle(sim);
    expect(read(sim, 'u1', Q)).toBe(0);
    tick(sim, 'clk'); // still held clear
    expect(read(sim, 'u1', Q)).toBe(0);
  });

  it('forgets its count when the power is cut', () => {
    const sim = build();
    tick(sim, 'clk');
    tick(sim, 'clk');
    sim.setProps('psu', { plugged: false });
    settle(sim);
    sim.setProps('psu', { plugged: true });
    settle(sim);
    expect(read(sim, 'u1', Q)).toBe(0);
  });
});

describe('74LS173 register', () => {
  const build = () => {
    const bench = new Bench().power();
    const p = bench.chip('u1', '74LS173', 10);
    const sw = (id: string, pin: string, on: boolean) => bench.toggle(id, sameStrip(p[pin]), on);
    ['M', 'N', 'G1', 'G2', 'CLR', 'CLK'].forEach((n) => sw(n.toLowerCase(), n, false));
    ['1D', '2D', '3D', '4D'].forEach((n, i) => sw(`d${i + 1}`, n, [true, true, false, true][i])); // 11
    const sim = bench.sim();
    settle(sim);
    return sim;
  };
  const Q = ['1Q', '2Q', '3Q', '4Q'];

  it('loads on a rising edge when G1 and G2 are low', () => {
    const sim = build();
    expect(read(sim, 'u1', Q)).toBe(0);
    tick(sim, 'clk');
    expect(read(sim, 'u1', Q)).toBe(11);
  });

  it('ignores the clock when either G is high', () => {
    const sim = build();
    sim.setProps('g2', { on: true });
    tick(sim, 'clk');
    expect(read(sim, 'u1', Q)).toBe(0);
  });

  it('releases its outputs (Z) when M or N is high, and keeps the value inside', () => {
    const sim = build();
    tick(sim, 'clk');
    sim.setProps('m', { on: true });
    settle(sim);
    expect(Q.map((q) => sim.pinValue('u1', q))).toEqual(['Z', 'Z', 'Z', 'Z']);
    sim.setProps('m', { on: false });
    settle(sim);
    expect(read(sim, 'u1', Q)).toBe(11);
  });

  it('CLR high clears at once', () => {
    const sim = build();
    tick(sim, 'clk');
    sim.setProps('clr', { on: true });
    settle(sim);
    expect(read(sim, 'u1', Q)).toBe(0);
  });
});

describe('74LS245 transceiver', () => {
  const A = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8'];
  const B = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8'];

  it('DIR high copies A to B, OE high releases B', () => {
    const bench = new Bench().power();
    const p = bench.chip('u1', '74LS245', 10);
    bench.toggle('dir', sameStrip(p.DIR), true).toggle('oe', sameStrip(p.OE), false);
    A.forEach((n, i) => bench.toggle(`a${i}`, sameStrip(p[n]), ((0xa5 >> i) & 1) === 1));
    const sim = bench.sim();
    settle(sim);
    expect(read(sim, 'u1', B)).toBe(0xa5);
    sim.setProps('oe', { on: true });
    settle(sim);
    expect(B.every((n) => sim.pinValue('u1', n) === 'Z')).toBe(true);
  });

  it('DIR low copies B to A', () => {
    const bench = new Bench().power();
    const p = bench.chip('u1', '74LS245', 10);
    bench.toggle('dir', sameStrip(p.DIR), false).toggle('oe', sameStrip(p.OE), false);
    B.forEach((n, i) => bench.toggle(`b${i}`, sameStrip(p[n]), ((0x3c >> i) & 1) === 1));
    const sim = bench.sim();
    settle(sim);
    expect(read(sim, 'u1', A)).toBe(0x3c);
  });
});

describe('74LS283 adder', () => {
  it('adds every pair of 4-bit numbers with and without carry in', () => {
    const bench = new Bench().power();
    const p = bench.chip('u1', '74LS283', 10);
    const ins = ['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4', 'C0'];
    ins.forEach((n) => bench.toggle(n, sameStrip(p[n]), false));
    const sim = bench.sim();
    settle(sim);
    for (let a = 0; a < 16; a++) {
      for (let b = 0; b < 16; b++) {
        for (let c = 0; c < 2; c++) {
          for (let k = 0; k < 4; k++) {
            sim.setProps(`A${k + 1}`, { on: ((a >> k) & 1) === 1 });
            sim.setProps(`B${k + 1}`, { on: ((b >> k) & 1) === 1 });
          }
          sim.setProps('C0', { on: c === 1 });
          settle(sim);
          expect(read(sim, 'u1', ['S1', 'S2', 'S3', 'S4', 'C4']), `${a}+${b}+${c}`).toBe(a + b + c);
        }
      }
    }
  });

  it('an unknown input makes the sum unknown', () => {
    const bench = new Bench().power();
    bench.chip('u1', '74LS283', 10);
    const sim = bench.sim({ floating: 'strict' });
    settle(sim);
    expect(sim.pinValue('u1', 'S1')).toBe('X');
  });
});

describe('a small SAP-1-style slice: counter, register and bus', () => {
  it('a 74LS173 latches a 74LS161 count through a 74LS245 onto a shared bus', () => {
    const bench = new Bench().power();
    const pc = bench.chip('pc', '74LS161', 2);
    const bus = bench.chip('buf', '74LS245', 14);
    const reg = bench.chip('reg', '74LS173', 40);
    // Counter: always counting, never cleared or loaded.
    for (const n of ['CLR', 'LOAD', 'ENP', 'ENT']) bench.wire(sameStrip(pc[n]), 'b1.T+30');
    for (const n of ['A', 'B', 'C', 'D']) bench.wire(sameStrip(pc[n]), 'b1.T-30');
    // Buffer: A side from the counter, B side is the bus, A→B, enabled by a switch.
    bench.wire(sameStrip(bus.DIR), 'b1.T+31');
    bench.toggle('busOE', sameStrip(bus.OE), true);
    (['QA', 'QB', 'QC', 'QD'] as const).forEach((q, i) => bench.wire(sameStrip(pc[q]), sameStrip(bus[`A${i + 1}`])));
    for (const n of ['A5', 'A6', 'A7', 'A8']) bench.wire(sameStrip(bus[n]), 'b1.T-31');
    // Register: D inputs from the bus, outputs always on, loads when the switch drops G1.
    (['1D', '2D', '3D', '4D'] as const).forEach((d, i) => bench.wire(sameStrip(reg[d]), sameStrip(bus[`B${i + 1}`])));
    for (const n of ['M', 'N', 'G2', 'CLR']) bench.wire(sameStrip(reg[n]), 'b1.T-32');
    bench.toggle('regIn', sameStrip(reg.G1), true);
    // One shared clock line.
    bench.toggle('clk', 'b1.a60', false);
    bench.wire('b1.b60', sameStrip(pc.CLK)).wire('b1.c60', sameStrip(reg.CLK));
    const sim = bench.sim();
    settle(sim);

    tick(sim, 'clk');
    tick(sim, 'clk');
    tick(sim, 'clk'); // count = 3, register not loading
    expect(read(sim, 'pc', ['QA', 'QB', 'QC', 'QD'])).toBe(3);
    expect(read(sim, 'reg', ['1Q', '2Q', '3Q', '4Q'])).toBe(0);
    expect(sim.pinValue('buf', 'B1')).toBe('Z'); // bus floats while the buffer is off

    sim.setProps('busOE', { on: false });
    sim.setProps('regIn', { on: false });
    settle(sim);
    tick(sim, 'clk'); // register loads 3 off the bus; counter goes to 4 on the same edge
    expect(read(sim, 'reg', ['1Q', '2Q', '3Q', '4Q'])).toBe(3);
    expect(read(sim, 'pc', ['QA', 'QB', 'QC', 'QD'])).toBe(4);
  });
});

describe('LEDs, resistors and switches', () => {
  it('an LED through a resistor to ground lights from a high output, and not from a low one', () => {
    const bench = new Bench().power();
    const p = bench.chip('u1', '74LS04', 10);
    bench.toggle('s', sameStrip(p['1A']), false);
    // 1Y → LED anode; cathode → resistor → ground.
    bench.part({ id: 'd1', type: 'led', pins: { A: sameStrip(p['1Y']), K: 'b1.a30' } });
    bench.part({ id: 'r1', type: 'resistor', pins: { '1': 'b1.b30', '2': 'b1.T-30' } });
    const sim = bench.sim();
    settle(sim);
    expect(sim.partState('d1').lit).toBe(true);
    sim.setProps('s', { on: true });
    settle(sim);
    expect(sim.partState('d1').lit).toBe(false);
  });

  it('an LED in backwards stays dark', () => {
    const bench = new Bench().power();
    bench.part({ id: 'd1', type: 'led', pins: { A: 'b1.T-10', K: 'b1.T+10' } });
    const sim = bench.sim();
    settle(sim);
    expect(sim.partState('d1').lit).toBe(false);
  });

  it('a DIP switch joins the strips on either side only while ON', () => {
    const bench = new Bench().power();
    bench.part({ id: 'sw', type: 'dip4', pins: { '1': 'b1.e20', '2': 'b1.e21', '3': 'b1.e22', '4': 'b1.e23', '5': 'b1.f23', '6': 'b1.f22', '7': 'b1.f21', '8': 'b1.f20' }, props: { on: [false, false, false, false] } });
    bench.wire('b1.a20', 'b1.T+20');
    const sim = bench.sim();
    settle(sim);
    expect(sim.holeValue('b1.j20')).toBe('Z');
    sim.setProps('sw', { on: [true, false, false, false] });
    settle(sim);
    expect(sim.holeValue('b1.j20')).toBe('1');
    expect(sim.holeValue('b1.j21')).toBe('Z');
  });
});

describe('clock module', () => {
  it('toggles every half period and keeps time across an edit', () => {
    const bench = new Bench();
    bench.part({ id: 'clk', type: 'clock', pins: { OUT: 'b1.a5' }, props: { hz: 1_000_000 } }); // 500 ns half period
    const sim = bench.sim();
    const at = (ns: number): Logic => {
      sim.runUntil(ns);
      return sim.holeValue('b1.e5');
    };
    expect(at(0)).toBe('0');
    expect(at(499)).toBe('0');
    expect(at(500)).toBe('1');
    expect(at(1000)).toBe('0');
    sim.setCircuit({ ...bench.circuit(), wires: [{ id: 'w', a: 'b1.b5', b: 'b1.j40' }] });
    expect(at(1499)).toBe('0');
    expect(at(1500)).toBe('1');
    expect(sim.holeValue('b1.f40')).toBe('1');
  });

  it('paused, it only moves when stepped', () => {
    const bench = new Bench();
    bench.part({ id: 'clk', type: 'clock', pins: { OUT: 'b1.a5' }, props: { hz: 1_000_000, running: false } });
    const sim = bench.sim();
    sim.advance(5000);
    expect(sim.holeValue('b1.a5')).toBe('0');
    sim.setProps('clk', { pulse: 1 });
    expect(sim.holeValue('b1.a5')).toBe('1');
    sim.setProps('clk', { pulse: 2 });
    expect(sim.holeValue('b1.a5')).toBe('0');
  });
});

describe('74LS194 shift register', () => {
  const build = () => {
    const bench = new Bench().power();
    const p = bench.chip('u1', '74LS194', 10);
    const sw = (id: string, pin: string, on: boolean) => bench.toggle(id, sameStrip(p[pin]), on);
    sw('clr', 'CLR', true);
    sw('s0', 'S0', false);
    sw('s1', 'S1', false);
    sw('sr', 'SR', false);
    sw('sl', 'SL', false);
    sw('clk', 'CLK', false);
    ['A', 'B', 'C', 'D'].forEach((n, i) => sw(`d${n}`, n, [true, false, true, true][i])); // 13
    const sim = bench.sim();
    settle(sim);
    return sim;
  };
  const Q = ['QA', 'QB', 'QC', 'QD'];
  const mode = (sim: Simulator, s1: boolean, s0: boolean) => {
    sim.setProps('s1', { on: s1 });
    sim.setProps('s0', { on: s0 });
    settle(sim);
  };

  it('loads, shifts right and left, holds, and clears', () => {
    const sim = build();
    expect(read(sim, 'u1', Q)).toBe(0);
    mode(sim, true, true);
    tick(sim, 'clk');
    expect(read(sim, 'u1', Q)).toBe(13); // QA=1 QB=0 QC=1 QD=1
    mode(sim, false, false);
    tick(sim, 'clk');
    expect(read(sim, 'u1', Q)).toBe(13);
    mode(sim, false, true); // shift right: SR (0) into QA, QA toward QD
    tick(sim, 'clk');
    expect(read(sim, 'u1', Q)).toBe((13 << 1) & 15);
    sim.setProps('sl', { on: true });
    mode(sim, true, false); // shift left: SL (1) into QD
    tick(sim, 'clk');
    expect(read(sim, 'u1', Q)).toBe((((13 << 1) & 15) >> 1) | 8);
    sim.setProps('clr', { on: false });
    settle(sim);
    expect(read(sim, 'u1', Q)).toBe(0);
  });
});
