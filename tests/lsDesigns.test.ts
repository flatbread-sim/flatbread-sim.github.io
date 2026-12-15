import { describe, expect, it } from 'vitest';
import { Simulator } from '../src/engine/simulator';
import { labCircuit, labPinNode } from '../src/lab/expand';
import { libOf, lsDesign } from '../src/lab/lsDesigns';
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

describe('74LS sequential chips built from flip-flop blocks', () => {
  const lib = libOf();
  for (const type of ['74LS74', '74LS76', '74LS107', '74LS273', '74LS173', '74LS161', '74LS194']) {
    it(`${type} gate by gate matches the whole-chip model through random clocking`, () => {
      const def = registry.get(type)!;
      const d = lsDesign(def)!;
      expect(pinout(d).pins.map((p) => p.name)).toEqual(def.pins.map((p) => p.name));
      const ins = def.pins.filter((p) => p.dir === 'in').map((p) => p.name);
      const outs = def.pins.filter((p) => p.dir === 'out').map((p) => p.name);
      const clocks = ins.filter((n) => n.endsWith('CLK'));
      // Async controls sit at their resting level most of the time.
      const rest = (n: string) => (type === '74LS173' && n === 'CLR' ? false : /PRE|CLR|LOAD$/.test(n) ? true : undefined);
      let seed = 11;
      const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
      const v: Record<string, boolean> = Object.fromEntries(ins.map((n) => [n, rest(n) ?? false]));
      v.ENP = v.ENT = true;

      const real = (() => {
        const parts: never[] = [{ id: 'psu', type: 'charger', pins: { '+': 'vcc', '-': 'gnd' }, props: { plugged: true } } as never];
        const pins: Record<string, string> = {};
        for (const p of def.pins) {
          pins[p.name] = p.dir === 'vcc' ? 'vcc' : p.dir === 'gnd' ? 'gnd' : `n.${p.name}`;
          if (p.dir === 'in') parts.push({ id: `t.${p.name}`, type: 'toggle', pins: { OUT: `n.${p.name}` }, props: { on: v[p.name] } } as never);
        }
        parts.push({ id: 'u', type, pins } as never);
        return new Simulator({ boards: [], parts, wires: [] }, registry);
      })();
      const gates = new Simulator(labCircuit(d, Object.fromEntries(ins.map((n) => [`p${n}`, v[n]])), registry, lib), registry);
      settle(real);
      settle(gates);
      const set = (n: string, on: boolean) => {
        v[n] = on;
        real.setProps(`t.${n}`, { on });
        gates.setProps(`lab~in~p${n}`, { on });
        settle(real);
        settle(gates);
      };
      const check = (when: string) => {
        for (const o of outs) expect(gates.holeValue(labPinNode(`p${o}`)), `${type} ${o} ${when} ${JSON.stringify(v)}`).toBe(real.holeValue(`n.${o}`));
      };
      check('at power-up');
      for (let step = 0; step < 120; step++) {
        for (const n of ins) {
          if (clocks.includes(n)) continue;
          const r = rest(n);
          set(n, r === undefined ? rnd() < 0.5 : rnd() < 0.12 ? !r : r);
        }
        check(`step ${step} before clock`);
        for (const c of clocks) {
          set(c, !v[c]);
          check(`step ${step} after ${c} edge`);
        }
      }
    });
  }
});
