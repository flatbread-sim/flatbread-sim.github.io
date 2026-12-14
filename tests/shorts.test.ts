import { describe, expect, it } from 'vitest';
import { Simulator } from '../src/engine/simulator';
import { createRegistry } from '../src/parts/registry';
import { starterCircuit } from '../src/ui/starter';
import { Bench, sameStrip, settle } from './helpers';

describe('shorts against the supply', () => {
  it('a counter output wired to +5 V does not hang the simulator, keeps the chip powered, and warns', () => {
    const c = starterCircuit();
    const sim = new Simulator(c, createRegistry());
    sim.advance(300e6);
    const wire = c.wires.find((w) => w.a === 'b1.h9')!; // QA's jumper to its LED
    const started = performance.now();
    sim.setCircuit({ ...c, wires: c.wires.map((w) => (w === wire ? { ...w, b: 'b1.T+30' } : w)) });
    let shorted = false;
    for (let i = 0; i < 60; i++) {
      sim.advance(16e6); // one second of animation frames
      shorted ||= sim.warnings().some((w) => w.kind === 'conflict' && w.short); // whenever QA tries to go low
    }
    expect(performance.now() - started).toBeLessThan(2000);
    expect(sim.isPowered('u1')).toBe(true);
    expect(sim.holeValue('b1.T+1')).toBe('1'); // the rail holds
    expect(shorted).toBe(true);
    expect(sim.oscillating).toBe(false);
  });

  it('+5 V wired straight to ground reads X and is reported as a short', () => {
    const sim = new Bench().power().wire('b1.T+10', 'b1.T-10').sim();
    settle(sim);
    expect(sim.holeValue('b1.T+3')).toBe('X');
    expect(sim.warnings()).toContainEqual(expect.objectContaining({ kind: 'conflict', short: true }));
  });

  it('a pull-up never fights an output, and an output never pulls the rail down', () => {
    const bench = new Bench().power();
    const p = bench.chip('u1', '74LS04', 10);
    bench.toggle('s', sameStrip(p['1A']), true); // 1Y drives low
    bench.wire(sameStrip(p['1Y']), 'b1.T+20');
    const sim = bench.sim();
    settle(sim);
    expect(sim.holeValue('b1.T+40')).toBe('1');
    expect(sim.isPowered('u1')).toBe(true);
  });
});

describe('fast oscillators', () => {
  it('a ring that toggles every 10 ns cannot freeze a frame: work per call is capped and flagged', () => {
    const bench = new Bench().power();
    const p = bench.chip('u1', '74LS04', 10);
    bench.wire(sameStrip(p['1Y']), sameStrip(p['1A']));
    const sim = bench.sim({ maxEventsPerCall: 50_000 });
    const started = performance.now();
    sim.advance(16e6); // a whole animation frame of a 50 MHz ring
    expect(performance.now() - started).toBeLessThan(1000);
    expect(sim.oscillating).toBe(true);
    expect(sim.warnings()).toContainEqual(expect.objectContaining({ kind: 'oscillation' }));
  });
});
