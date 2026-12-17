import { describe, expect, it } from 'vitest';
import { toNumber } from '../src/engine/logic';
import { Simulator } from '../src/engine/simulator';
import { expandCircuit } from '../src/lab/expand';
import { Bench, registry, sameStrip, settle, timeline } from './helpers';

/**
 * Timestamped engine tests: each stimulus happens at a stated nanosecond and
 * each output change is checked against the time it should happen, so a part
 * that answers early, late or twice fails here even when it settles right.
 */
const D04 = registry.get('74LS04')!.delayNs;
const D74 = registry.get('74LS74')!.delayNs;
const D161 = registry.get('74LS161')!.delayNs;

describe('propagation delay, to the nanosecond', () => {
  const inverters = () => {
    const bench = new Bench().power();
    const p = bench.chip('u1', '74LS04', 10);
    bench.toggle('a', sameStrip(p['1A']));
    bench.wire(sameStrip(p['1Y']), p['2A']);
    bench.wire(sameStrip(p['2Y']), p['3A']);
    const sim = bench.sim();
    settle(sim);
    return sim;
  };

  it('a 74LS04 output changes exactly its delay after the input, on both edges', () => {
    const sim = inverters();
    const log = timeline(sim, { y: () => sim.pinValue('u1', '1Y') }, [[5, () => sim.setProps('a', { on: true })], [100, () => sim.setProps('a', { on: false })]], 200);
    expect(log.y).toEqual([[0, '1'], [5 + D04, '0'], [100 + D04, '1']]);
  });

  it('delays add up along a chain: three inverters take three delays', () => {
    const sim = inverters();
    const log = timeline(sim, { y: () => sim.pinValue('u1', '3Y') }, [[0, () => sim.setProps('a', { on: true })]], 100);
    expect(log.y).toEqual([[0, '1'], [3 * D04, '0']]);
  });

  it('swallows a pulse shorter than the delay (inertial delay) and passes a longer one', () => {
    const sim = inverters();
    const short = D04 - 2;
    const log = timeline(
      sim,
      { y: () => sim.pinValue('u1', '1Y') },
      [
        [10, () => sim.setProps('a', { on: true })],
        [10 + short, () => sim.setProps('a', { on: false })],
        [100, () => sim.setProps('a', { on: true })],
        [100 + D04 + 2, () => sim.setProps('a', { on: false })],
      ],
      200,
    );
    expect(log.y).toEqual([[0, '1'], [100 + D04, '0'], [100 + 2 * D04 + 2, '1']]);
  });
});

describe('clocked parts on a timeline', () => {
  const flipFlop = () => {
    const bench = new Bench().power();
    const p = bench.chip('u1', '74LS74', 10);
    bench.toggle('pre', sameStrip(p['1PRE']), true).toggle('clr', sameStrip(p['1CLR']), true);
    bench.toggle('d', sameStrip(p['1D'])).toggle('clk', sameStrip(p['1CLK']));
    const sim = bench.sim();
    settle(sim);
    return sim;
  };

  it('a 74LS74 takes D at the rising edge and answers one delay later', () => {
    const sim = flipFlop();
    const log = timeline(sim, { q: () => sim.pinValue('u1', '1Q') }, [[10, () => sim.setProps('d', { on: true })], [50, () => sim.setProps('clk', { on: true })]], 150);
    expect(log.q).toEqual([[0, '0'], [50 + D74, '1']]);
  });

  it('a change to D just after the edge is not taken, one just before it is', () => {
    const late = flipFlop();
    const after = timeline(late, { q: () => late.pinValue('u1', '1Q') }, [[50, () => late.setProps('clk', { on: true })], [51, () => late.setProps('d', { on: true })]], 150);
    expect(after.q).toEqual([[0, '0']]);
    const early = flipFlop();
    const before = timeline(early, { q: () => early.pinValue('u1', '1Q') }, [[49, () => early.setProps('d', { on: true })], [50, () => early.setProps('clk', { on: true })]], 150);
    expect(before.q).toEqual([[0, '0'], [50 + D74, '1']]);
  });

  it('D wiggling while the clock is high, and on the falling edge, never reaches Q', () => {
    const sim = flipFlop();
    const log = timeline(
      sim,
      { q: () => sim.pinValue('u1', '1Q') },
      [
        [10, () => sim.setProps('clk', { on: true })],
        [40, () => sim.setProps('d', { on: true })],
        [60, () => sim.setProps('d', { on: false })],
        [80, () => sim.setProps('d', { on: true })],
        [100, () => sim.setProps('clk', { on: false })],
      ],
      200,
    );
    expect(log.q).toEqual([[0, '0']]);
  });

  it('every 74LS161 output changes at the same instant, one delay after the edge', () => {
    const bench = new Bench().power();
    const p = bench.chip('u1', '74LS161', 10);
    for (const [id, pin] of [['clr', 'CLR'], ['load', 'LOAD'], ['enp', 'ENP'], ['ent', 'ENT']]) bench.toggle(id, sameStrip(p[pin]), true);
    bench.toggle('clk', sameStrip(p.CLK));
    const sim = bench.sim();
    settle(sim);
    const q = (n: string) => () => sim.pinValue('u1', n);
    // 0 → 1 → 2 → 3: the 1 → 2 step flips two outputs; neither may lead the other.
    const stim: Array<[number, () => void]> = [];
    for (let i = 0; i < 3; i++) {
      stim.push([20 + i * 100, () => sim.setProps('clk', { on: true })]);
      stim.push([70 + i * 100, () => sim.setProps('clk', { on: false })]);
    }
    const log = timeline(sim, { qa: q('QA'), qb: q('QB') }, stim, 350);
    expect(log.qa).toEqual([[0, '0'], [20 + D161, '1'], [120 + D161, '0'], [220 + D161, '1']]);
    expect(log.qb).toEqual([[0, '0'], [120 + D161, '1']]);
  });
});

describe('gate-level chips against whole-chip models, sampled in time', () => {
  /**
   * A gate-level 74LS161 is real gates with one delay each, so on a step where
   * a bit falls while another rises (1 → 2, 3 → 4) the falling bit, one NAND
   * deeper, lands 10 ns later and a passing count shows for that long. The real
   * chip also skews its outputs by a few ns, which is why the datasheet warns
   * against decoding them unclocked. A settle hides this; this test pins it down.
   */
  it('a gate-level 74LS161 matches the model within 40 ns of each edge, and any passing count lasts at most 10 ns', () => {
    const build = () => {
      const bench = new Bench().power();
      const p = bench.chip('u1', '74LS161', 10);
      for (const [id, pin] of [['clr', 'CLR'], ['load', 'LOAD'], ['enp', 'ENP'], ['ent', 'ENT']]) bench.toggle(id, sameStrip(p[pin]), true);
      bench.toggle('clk', sameStrip(p.CLK));
      return bench.circuit();
    };
    const model = new Simulator(build(), registry);
    const gates = new Simulator(expandCircuit(build(), registry), registry);
    for (const s of [model, gates]) settle(s);
    const count = (s: Simulator) => toNumber(['QA', 'QB', 'QC', 'QD'].map((n) => s.pinValue('u1', n)));
    for (let i = 0; i < 20; i++) {
      for (const s of [model, gates]) s.setProps('clk', { on: true });
      let stray = 0;
      for (let t = 1; t <= 100; t++) {
        gates.advance(1);
        const v = count(gates);
        if (v !== i % 16 && v !== (i + 1) % 16) stray++;
        if (t === 40) expect(v, `edge ${i}`).toBe((i + 1) % 16);
      }
      expect(stray, `edge ${i}: ns spent on a passing count`).toBeLessThanOrEqual(10);
      model.advance(100);
      expect(count(gates)).toBe(count(model));
      for (const s of [model, gates]) {
        s.setProps('clk', { on: false });
        s.advance(100);
      }
    }
  });
});
