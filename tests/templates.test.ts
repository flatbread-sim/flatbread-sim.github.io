import { describe, expect, it } from 'vitest';
import type { Circuit } from '../src/engine/circuit';
import { Simulator } from '../src/engine/simulator';
import { expandCircuit } from '../src/lab/expand';
import { HEX_SEGMENTS, TEMPLATES } from '../src/ui/examples/templates';
import { registry } from './helpers';

const byId = (id: string) => TEMPLATES.find((t) => t.id === id)!;

function bench(id: string, gateLevel: boolean) {
  const c: Circuit = byId(id).build();
  const sim = new Simulator(gateLevel ? expandCircuit(c, registry) : c, registry);
  const set = (part: string, on: boolean) => {
    sim.setProps(part, { on });
    sim.advance(1000);
  };
  const press = (part: string) => {
    sim.setProps(part, { pressed: true });
    sim.advance(1000);
    sim.setProps(part, { pressed: false });
    sim.advance(1000);
  };
  const dips = (part: string, bits: number, n = 4) => {
    sim.setProps(part, { on: Array.from({ length: n }, (_, i) => ((bits >> i) & 1) === 1) });
    sim.advance(1000);
  };
  const lit = (part: string) => (sim.partState(part).lit ? 1 : 0);
  const bar = (part: string) => (sim.partState(part).lit as boolean[]).map((x) => (x ? 1 : 0)).join('');
  sim.advance(1000);
  return { c, sim, set, press, dips, lit, bar };
}

describe('template gallery', () => {
  for (const t of TEMPLATES) {
    it(`${t.title}: every hole holds one lead`, () => {
      const c = t.build();
      const seen = new Map<string, string>();
      for (const p of c.parts) for (const [pin, h] of Object.entries(p.pins)) {
        if (h.startsWith(`${p.id}.`)) continue; // a module's own jack
        expect(seen.get(h), `${p.id}.${pin} at ${h}`).toBeUndefined();
        seen.set(h, `${p.id}.${pin}`);
      }
      for (const w of c.wires) for (const h of [w.a, w.b]) {
        if (!h.includes('.') || /^[a-z]+\d*\.OUT$/.test(h)) continue;
        expect(seen.get(h), `${w.id} at ${h}`).toBeUndefined();
        seen.set(h, w.id);
      }
      expect(c.info?.title).toBeTruthy();
    });
  }

  for (const gl of [false, true]) {
    const model = gl ? 'gate-level' : 'whole-chip';
    describe(model, () => {
      it('templates power up with no warnings', () => {
        for (const t of TEMPLATES) {
          if (t.id === 'sap1') continue; // has its own tests
          const { sim } = bench(t.id, gl);
          expect(sim.warnings(), t.id).toEqual([]);
        }
      });

      it('LED and switch', () => {
        const b = bench('led', gl);
        expect(b.lit('d1')).toBe(0);
        b.set('sw', true);
        expect(b.lit('d1')).toBe(1);
      });

      it('gate tester shows every truth table', () => {
        const b = bench('gates', gl);
        const rows: string[] = [];
        for (const [x, y] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
          b.set('a', x === 1);
          b.set('b', y === 1);
          rows.push([1, 2, 3, 4, 5, 6].map((i) => b.lit(`d${i}`)).join(''));
        }
        // AND OR NAND NOR XOR NOT-A
        expect(rows).toEqual(['001101', '011011', '011010', '110000']);
      });

      it('full adder adds three bits', () => {
        const b = bench('adder1', gl);
        for (let n = 0; n < 8; n++) {
          b.set('a', (n & 1) === 1);
          b.set('b', (n & 2) === 2);
          b.set('cin', (n & 4) === 4);
          const sum = (n & 1) + ((n >> 1) & 1) + ((n >> 2) & 1);
          expect(`${b.lit('d1')}${b.lit('d2')}`, `n=${n}`).toBe(sum.toString(2).padStart(2, '0'));
        }
      });

      it('4-bit adder', () => {
        const b = bench('adder4', gl);
        for (const [x, y] of [[0, 0], [5, 3], [15, 1], [9, 9], [15, 15]]) {
          b.dips('sw1', x);
          b.dips('sw2', y);
          const leds = [1, 2, 3, 4, 5].map((i) => b.lit(`d${i}`)).join('');
          expect(leds, `${x}+${y}`).toBe((x + y).toString(2).padStart(5, '0'));
        }
      });

      it('mux and decoder', () => {
        const b = bench('mux', gl);
        for (let n = 0; n < 8; n++) {
          b.set('a', (n & 1) === 1);
          b.set('b', (n & 2) === 2);
          b.set('sel', (n & 4) === 4);
          const want = (n & 4 ? (n >> 1) & 1 : n & 1);
          expect(b.lit('d1'), `mux n=${n}`).toBe(want);
          expect(b.bar('bar1').slice(0, 8), `dec n=${n}`).toBe([7, 6, 5, 4, 3, 2, 1, 0].map((i) => (i === n ? 1 : 0)).join(''));
        }
      });

      it('SR latch sets, holds and resets', () => {
        const b = bench('latch', gl);
        expect(b.lit('d1') + '' + b.lit('d2')).toBe('01');
        b.set('r', true);
        expect(b.lit('d1') + '' + b.lit('d2')).toBe('01');
        b.set('s', false);
        expect(b.lit('d1') + '' + b.lit('d2')).toBe('10');
        b.set('s', true);
        expect(b.lit('d1') + '' + b.lit('d2')).toBe('10');
        b.set('r', false);
        expect(b.lit('d1') + '' + b.lit('d2')).toBe('01');
      });

      it('divide by two toggles on each rising edge', () => {
        const b = bench('div2', gl);
        const qs: number[] = [];
        for (let i = 0; i < 8; i++) {
          b.sim.advance(500e6); // 1 Hz: half a period
          qs.push(b.lit('d2'));
        }
        expect(qs.join('')).toMatch(/^(1100|0011|0110|1001)+$/);
      });

      it('7-segment counter shows hex digits', () => {
        const b = bench('seg', gl);
        const seen: number[] = [];
        for (let i = 0; i < 4; i++) {
          const lit = b.sim.partState('ds1').lit as boolean[];
          seen.push(lit.slice(0, 7).reduce((acc, on, j) => acc | ((on ? 1 : 0) << j), 0));
          b.sim.advance(500e6); // 2 Hz: one full period
        }
        expect(seen).toEqual([0, 1, 2, 3].map((d) => HEX_SEGMENTS[d]));
      });

      it('divider chain counts across chips', () => {
        const b = bench('chain', gl);
        for (let i = 0; i < 37; i++) b.sim.advance(125e6); // 8 Hz
        const n = parseInt(b.bar('bar1'), 2);
        expect(n).toBeGreaterThanOrEqual(36);
        expect(n).toBeLessThanOrEqual(38);
      });

      it('register and bus move a value from the switches to A to B', () => {
        const b = bench('bus', gl);
        expect(b.bar('bar1').slice(0, 4)).toBe('0000');
        b.dips('sw1', 0b1011);
        b.set('swout', false);
        expect(b.bar('bar1').slice(0, 4)).toBe('1011');
        b.set('ain', false);
        b.press('clk');
        b.set('ain', true);
        b.set('swout', true);
        expect(b.bar('bar1').slice(0, 4)).toBe('0000');
        b.set('aout', false);
        expect(b.bar('bar1').slice(0, 4)).toBe('1011');
        b.set('bin', false);
        b.press('clk');
        b.set('bin', true);
        b.set('aout', true);
        b.set('bout', false);
        expect(b.bar('bar1').slice(0, 4)).toBe('1011');
        expect(b.sim.warnings()).toEqual([]);
      });

      it('ALU adds and subtracts', () => {
        const b = bench('alu', gl);
        const read = () => b.bar('bar1');
        for (const [x, y, sub] of [[5, 3, 0], [9, 9, 0], [7, 2, 1], [2, 7, 1], [6, 6, 1]]) {
          b.dips('sw1', x);
          b.dips('sw2', y);
          b.set('sub', sub === 1);
          const r = sub ? x + ((~y) & 15) + 1 : x + y;
          const bits = read();
          expect(bits[0] + bits.slice(2, 6), `${x}${sub ? '-' : '+'}${y}`).toBe((r & 31).toString(2).padStart(5, '0'));
        }
      });

      it('RAM writes and reads back', () => {
        const b = bench('ram', gl);
        const data = [3, 12, 9, 6];
        data.forEach((d, a) => {
          b.dips('sw1', a);
          b.dips('sw2', d);
          b.press('wr');
        });
        b.dips('sw2', 0);
        data.forEach((d, a) => {
          b.dips('sw1', a);
          expect(b.bar('bar1').slice(0, 4), `addr ${a}`).toBe(d.toString(2).padStart(4, '0'));
        });
      });
    });
  }
});
