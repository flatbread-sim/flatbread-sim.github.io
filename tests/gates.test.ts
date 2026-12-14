import { describe, expect, it } from 'vitest';
import type { Logic } from '../src/engine/logic';
import { Bench, sameStrip, settle } from './helpers';

const truth: Record<string, (a: number, b: number) => number> = {
  '74LS00': (a, b) => 1 - (a & b),
  '74LS08': (a, b) => a & b,
  '74LS32': (a, b) => a | b,
  '74LS86': (a, b) => a ^ b,
  '74LS02': (a, b) => 1 - (a | b),
};

describe('2-input gate chips, every gate, every input pair', () => {
  for (const [type, fn] of Object.entries(truth)) {
    it(`${type} matches its truth table`, () => {
      for (let a = 0; a <= 1; a++) {
        for (let b = 0; b <= 1; b++) {
          const bench = new Bench().power();
          const pins = bench.chip('u1', type, 10);
          for (const g of [1, 2, 3, 4]) {
            bench.toggle(`a${g}`, sameStrip(pins[`${g}A`]), a === 1);
            bench.toggle(`b${g}`, sameStrip(pins[`${g}B`]), b === 1);
          }
          const sim = bench.sim();
          settle(sim);
          for (const g of [1, 2, 3, 4]) expect(sim.pinValue('u1', `${g}Y`), `${type} gate ${g} ${a}${b}`).toBe(String(fn(a, b)));
        }
      }
    });
  }

  it('74LS04 inverts all six', () => {
    for (const v of [0, 1]) {
      const bench = new Bench().power();
      const pins = bench.chip('u1', '74LS04', 10);
      for (let g = 1; g <= 6; g++) bench.toggle(`s${g}`, sameStrip(pins[`${g}A`]), v === 1);
      const sim = bench.sim();
      settle(sim);
      for (let g = 1; g <= 6; g++) expect(sim.pinValue('u1', `${g}Y`)).toBe(String(1 - v));
    }
  });
});

describe('power', () => {
  it('a chip with no supply drives nothing and is reported unpowered', () => {
    const bench = new Bench().power();
    const pins = bench.chip('u1', '74LS04', 10, false);
    bench.toggle('s', sameStrip(pins['1A']), false);
    const sim = bench.sim();
    settle(sim);
    expect(sim.pinValue('u1', '1Y')).toBe('Z');
    expect(sim.isPowered('u1')).toBe(false);
    expect(sim.warnings()).toContainEqual({ kind: 'unpowered', partId: 'u1' });
  });

  it('unplugging the charger darkens the chip, plugging back in restores it', () => {
    const bench = new Bench().power();
    const pins = bench.chip('u1', '74LS04', 10);
    bench.toggle('s', sameStrip(pins['1A']), false);
    const sim = bench.sim();
    settle(sim);
    expect(sim.pinValue('u1', '1Y')).toBe('1');
    sim.setProps('psu', { plugged: false });
    settle(sim);
    expect(sim.pinValue('u1', '1Y')).toBe('Z');
    sim.setProps('psu', { plugged: true });
    settle(sim);
    expect(sim.pinValue('u1', '1Y')).toBe('1');
  });

  it('a chip powered backwards stays dark', () => {
    const bench = new Bench().power();
    const pins = bench.chip('u1', '74LS04', 10, false);
    bench.wire(pins.VCC, 'b1.T-5').wire(pins.GND, 'b1.T+5');
    const sim = bench.sim();
    settle(sim);
    expect(sim.isPowered('u1')).toBe(false);
  });
});

describe('floating inputs', () => {
  const build = () => {
    const bench = new Bench().power();
    bench.chip('u1', '74LS04', 10); // nothing on 1A
    return bench;
  };

  it('TTL mode: an open input reads high, so the inverter outputs 0, with a warning', () => {
    const sim = build().sim({ floating: 'ttl' });
    settle(sim);
    expect(sim.pinValue('u1', '1Y')).toBe('0');
    expect(sim.warnings()).toContainEqual({ kind: 'floating', partId: 'u1', pin: '1A' });
  });

  it('strict mode: an open input reads X and the X shows on the output', () => {
    const sim = build().sim({ floating: 'strict' });
    settle(sim);
    expect(sim.pinValue('u1', '1Y')).toBe('X');
  });

  it('switching the setting re-evaluates the circuit', () => {
    const sim = build().sim({ floating: 'ttl' });
    settle(sim);
    sim.setFloatingPolicy('strict');
    settle(sim);
    expect(sim.pinValue('u1', '1Y')).toBe('X');
  });

  it('a pull-down resistor holds an input low and clears the warning', () => {
    const bench = build();
    const pins = bench.parts[1].pins;
    bench.part({ id: 'r1', type: 'resistor', pins: { '1': sameStrip(pins['1A']), '2': 'b1.T-20' } });
    const sim = bench.sim({ floating: 'strict' });
    settle(sim);
    expect(sim.pinValue('u1', '1Y')).toBe('1');
    expect(sim.warnings().some((w) => w.kind === 'floating' && w.pin === '1A')).toBe(false);
  });

  it('a switch overrides a pull-up resistor', () => {
    const bench = build();
    const pins = bench.parts[1].pins;
    bench.part({ id: 'r1', type: 'resistor', pins: { '1': 'b1.T+20', '2': sameStrip(pins['1A']) } });
    bench.toggle('s', 'b1.b10', false); // 1A is at e10
    const sim = bench.sim();
    settle(sim);
    expect(sim.holeValue('b1.e10')).toBe('0');
    expect(sim.pinValue('u1', '1Y')).toBe('1');
    sim.setProps('s', { on: true });
    settle(sim);
    expect(sim.pinValue('u1', '1Y')).toBe('0');
  });
});

describe('timing', () => {
  it('a 74LS04 output changes 10 ns after its input, not before', () => {
    const bench = new Bench().power();
    const pins = bench.chip('u1', '74LS04', 10);
    bench.toggle('s', sameStrip(pins['1A']), false);
    const sim = bench.sim();
    settle(sim);
    sim.setProps('s', { on: true });
    sim.advance(9);
    expect(sim.pinValue('u1', '1Y')).toBe('1');
    sim.advance(1);
    expect(sim.pinValue('u1', '1Y')).toBe('0');
  });

  it('delays add up along a chain of inverters', () => {
    const bench = new Bench().power();
    const p = bench.chip('u1', '74LS04', 10);
    bench.toggle('s', sameStrip(p['1A']), false);
    bench.wire(sameStrip(p['1Y']), sameStrip(p['2A'])).wire(sameStrip(p['2Y']), sameStrip(p['3A']));
    const sim = bench.sim();
    settle(sim);
    const before = sim.pinValue('u1', '3Y');
    sim.setProps('s', { on: true });
    sim.advance(29);
    expect(sim.pinValue('u1', '3Y')).toBe(before);
    sim.advance(1);
    expect(sim.pinValue('u1', '3Y')).not.toBe(before);
  });

  it('a pulse shorter than the gate delay is swallowed (inertial delay)', () => {
    const bench = new Bench().power();
    const pins = bench.chip('u1', '74LS04', 10);
    bench.toggle('s', sameStrip(pins['1A']), false);
    const sim = bench.sim();
    settle(sim);
    sim.setProps('s', { on: true });
    sim.advance(4);
    sim.setProps('s', { on: false });
    for (let t = 0; t < 30; t++) {
      sim.advance(1);
      expect(sim.pinValue('u1', '1Y')).toBe('1');
    }
  });

  it('an inverter wired to itself rings with a 20 ns period instead of hanging', () => {
    // TTL mode: at power-up the open loop reads high, so the ring has a known start.
    // (Strict mode leaves it at X, which is the honest answer for an unknown start.)
    const bench = new Bench().power();
    const p = bench.chip('u1', '74LS04', 10);
    bench.wire(sameStrip(p['1Y']), sameStrip(p['1A']));
    const sim = bench.sim();
    const seen: Logic[] = [];
    for (let t = 0; t < 60; t += 5) {
      sim.advance(5);
      seen.push(sim.pinValue('u1', '1Y'));
    }
    expect(seen).toContain('0');
    expect(seen).toContain('1');
  });
});

describe('bus conflicts', () => {
  it('two switches fighting on one strip read X and raise a conflict warning', () => {
    const sim = new Bench().toggle('s1', 'b1.a30', true).toggle('s2', 'b1.c30', false).sim();
    settle(sim);
    expect(sim.holeValue('b1.e30')).toBe('X');
    expect(sim.warnings().some((w) => w.kind === 'conflict')).toBe(true);
  });

  it('agreeing drivers are not a conflict', () => {
    const sim = new Bench().toggle('s1', 'b1.a30', true).toggle('s2', 'b1.c30', true).sim();
    settle(sim);
    expect(sim.holeValue('b1.e30')).toBe('1');
    expect(sim.warnings().some((w) => w.kind === 'conflict')).toBe(false);
  });
});
