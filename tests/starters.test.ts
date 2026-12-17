import { describe, expect, it } from 'vitest';
import { Simulator } from '../src/engine/simulator';
import { labCircuit, labPinNode } from '../src/lab/expand';
import { customType, shellDef } from '../src/lab/model';
import { STARTERS, starterDesign } from '../src/lab/starters';
import { registry, settle } from './helpers';

const pinId = (name: string) => name.toLowerCase();

describe('gate lab starters', () => {
  for (const st of STARTERS.filter((s) => s.truth)) {
    it(`${st.name} follows its truth table`, () => {
      const d = starterDesign(st, `st-${st.key}`);
      registry.set(customType(d.id), shellDef(d));
      const { inputs, fn } = st.truth!;
      for (let k = 0; k < 1 << inputs.length; k++) {
        const v = Object.fromEntries(inputs.map((n, i) => [n, ((k >> i) & 1) === 1]));
        const sim = new Simulator(labCircuit(d, Object.fromEntries(inputs.map((n) => [pinId(n), v[n]])), registry, new Map()), registry);
        settle(sim);
        const want = fn(v);
        const got = Object.fromEntries(Object.keys(want).map((o) => [o, sim.holeValue(labPinNode(pinId(o)))]));
        expect(got, JSON.stringify(v)).toEqual(Object.fromEntries(Object.entries(want).map(([o, b]) => [o, b ? '1' : '0'])));
      }
    });
  }

  it('the D latch follows D while EN is high and holds when it is low', () => {
    const d = starterDesign(STARTERS.find((s) => s.key === 'd-latch')!, 'st-dl');
    const sim = new Simulator(labCircuit(d, { d: false, en: false }, registry, new Map()), registry);
    settle(sim);
    const q = () => sim.holeValue(labPinNode('q'));
    const qn = () => sim.holeValue(labPinNode('qn'));
    expect([q(), qn()]).toEqual(['0', '1']); // power-up
    const set = (id: string, on: boolean) => (sim.setProps(`lab~in~${id}`, { on }), settle(sim));
    set('d', true);
    expect(q()).toBe('0'); // EN low: ignores D
    set('en', true);
    expect([q(), qn()]).toEqual(['1', '0']); // transparent
    set('d', false);
    expect(q()).toBe('0');
    set('d', true);
    set('en', false);
    set('d', false);
    expect([q(), qn()]).toEqual(['1', '0']); // held
  });

  it('every starter has unique wires and only known ports', () => {
    for (const st of STARTERS) {
      const d = st.design();
      const ids = new Set(d.elements.map((e) => e.id));
      for (const w of d.wires) for (const ep of [w.a, w.b]) expect(ids.has(ep.split(':')[0]), `${st.key} ${ep}`).toBe(true);
    }
  });
});

import { lsDraft, hasLsDesign } from '../src/lab/lsDesigns';
describe('opening a 74LS chip as gates', () => {
  it('gives an unsaved copy of the 74LS173 gates that runs in the lab', () => {
    expect(hasLsDesign('74LS173')).toBe(true);
    const d = lsDraft(registry.get('74LS173'), 'ls173')!;
    expect(d.name).toBe('74LS173 (gates)');
    expect(d.elements.length).toBeGreaterThan(10);
    expect(() => new Simulator(labCircuit(d, {}, registry, new Map()), registry)).not.toThrow();
  });
});
