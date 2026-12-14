import { describe, expect, it } from 'vitest';
import { Simulator } from '../src/engine/simulator';
import { labCircuit, labPinNode } from '../src/lab/expand';
import { lsDesign } from '../src/lab/lsDesigns';
import { pinout } from '../src/lab/model';
import { registry, settle } from './helpers';

/** The real chip, powered, with toggles on its inputs. */
function realChip(type: string, inputs: Record<string, boolean>) {
  const def = registry.get(type)!;
  const parts = [{ id: 'psu', type: 'charger', pins: { '+': 'vcc', '-': 'gnd' }, props: { plugged: true } }];
  const pins: Record<string, string> = {};
  for (const p of def.pins) {
    pins[p.name] = p.dir === 'vcc' ? 'vcc' : p.dir === 'gnd' ? 'gnd' : `n.${p.name}`;
    if (p.dir === 'in') parts.push({ id: `t.${p.name}`, type: 'toggle', pins: { OUT: `n.${p.name}` }, props: { on: inputs[p.name] } } as never);
  }
  parts.push({ id: 'u', type, pins } as never);
  const sim = new Simulator({ boards: [], parts, wires: [] }, registry);
  settle(sim);
  return (name: string) => sim.holeValue(`n.${name}`);
}

describe('74LS gate-level designs', () => {
  for (const type of ['74LS00', '74LS02', '74LS04', '74LS08', '74LS32', '74LS86', '74LS283', '74LS157', '74LS138']) {
    it(`${type} matches the real chip and its pinout`, () => {
      const def = registry.get(type)!;
      const d = lsDesign(def)!;
      expect(pinout(d).pins.map((p) => p.name)).toEqual(def.pins.map((p) => p.name));
      const ins = def.pins.filter((p) => p.dir === 'in').map((p) => p.name);
      const outs = def.pins.filter((p) => p.dir === 'out').map((p) => p.name);
      let seed = 7;
      const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31) < 0.5;
      for (let t = 0; t < 40; t++) {
        const v = Object.fromEntries(ins.map((n) => [n, rnd()]));
        const real = realChip(type, v);
        const sim = new Simulator(labCircuit(d, Object.fromEntries(ins.map((n) => [`p${n}`, v[n]])), registry, new Map()), registry);
        settle(sim);
        for (const o of outs) expect(sim.holeValue(labPinNode(`p${o}`)), `${type} ${o} for ${JSON.stringify(v)}`).toBe(real(o));
      }
    });
  }
});
