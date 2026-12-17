import { describe, expect, it } from 'vitest';
import { toNumber } from '../src/engine/logic';
import { Simulator } from '../src/engine/simulator';
import { expandCircuit } from '../src/lab/expand';
import { SAP1_PROGRAMS, sap1Circuit } from '../src/ui/examples/sap1';
import { registry } from './helpers';

const HZ = 100_000;

function boot(program: number[], gateLevel: boolean) {
  const c = sap1Circuit(program);
  c.parts.find((p) => p.id === 'clock')!.props = { ...c.parts.find((p) => p.id === 'clock')!.props, hz: HZ };
  const sim = new Simulator(gateLevel ? expandCircuit(c, registry) : c, registry);
  const out = () => toNumber([1, 2, 3, 4, 5, 6, 7, 8].map((n) => sim.pinValue('u35', `Q${n}`)));
  const halted = () => sim.pinValue('u1', '1A') === '1';
  // One clock at a time: a single long advance would hit the simulator's per-call event budget.
  const cycles = (n: number) => {
    for (let i = 0; i < n; i++) sim.advance(1e9 / HZ);
  };
  return { c, sim, out, halted, cycles };
}

describe('SAP-1 build', () => {
  it('lights the bus LEDs at the top of the bus with whatever is on the bus', () => {
    const { sim, cycles } = boot(SAP1_PROGRAMS.count.bytes, false);
    let seen = 0;
    for (let i = 0; i < 400; i++) {
      cycles(1);
      const bus = toNumber([0, 1, 2, 3, 4, 5, 6, 7].map((b) => sim.holeValue(`bus1.R${b}.1`)));
      const leds = [0, 1, 2, 3, 4, 5, 6, 7].reduce((n, b) => n | (sim.partState(`led_bus${b}`)?.lit === true ? 1 << b : 0), 0);
      expect(leds).toBe(bus);
      if (bus) seen++;
    }
    expect(seen).toBeGreaterThan(0);
  });

  it('uses every hole at most once and never joins two different pins in one strip by accident', () => {
    const c = sap1Circuit();
    const seen = new Map<string, string>();
    for (const p of c.parts) for (const [pin, h] of Object.entries(p.pins)) {
      expect(seen.get(h), `${p.id}.${pin} at ${h}`).toBeUndefined();
      seen.set(h, `${p.id}.${pin}`);
    }
    for (const w of c.wires) for (const h of [w.a, w.b]) {
      if (!/\.[a-jTB]/.test(h.slice(h.indexOf('.')))) continue; // module jacks take any number of wires
      expect(seen.get(h), `wire ${w.id} at ${h}`).toBeUndefined();
      seen.set(h, w.id);
    }
  });

  for (const gateLevel of [false, true]) {
    describe(gateLevel ? 'gate-level chips' : 'whole-chip models', () => {
      it('adds 28 + 14 and halts showing 42', () => {
        const m = boot(SAP1_PROGRAMS.add.bytes, gateLevel);
        m.cycles(40);
        expect(m.halted()).toBe(true);
        expect(m.out()).toBe(42);
        expect(m.sim.partState('ds0').lit).toEqual([true, true, false, true, true, false, true, false]); // 2
        expect(m.sim.partState('ds1').lit).toEqual([false, true, true, false, false, true, true, false]); // 4
        expect(m.sim.partState('ds2').lit).toEqual(new Array(8).fill(false)); // leading zero stays dark
        expect(m.sim.warnings().filter((w) => w.kind !== 'floating')).toEqual([]);
      });

      it('multiplies 7 × 6 with a loop and a conditional jump', () => {
        const m = boot(SAP1_PROGRAMS.multiply.bytes, gateLevel);
        m.cycles(400);
        expect(m.halted()).toBe(true);
        expect(m.out()).toBe(42);
      });

      it('subtracts 100 − 58 and counts down from 10 to 0', () => {
        const m = boot(SAP1_PROGRAMS.subtract.bytes, gateLevel);
        m.cycles(40);
        expect([m.halted(), m.out()]).toEqual([true, 42]);
        const d = boot(SAP1_PROGRAMS.countdown.bytes, gateLevel);
        const seen: number[] = [];
        for (let i = 0; i < 300 && !d.halted(); i++) {
          d.cycles(5);
          const v = d.out();
          if (v !== null && v !== seen[seen.length - 1]) seen.push(v);
        }
        expect(d.halted()).toBe(true);
        expect(seen).toEqual([0, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0]); // the output register powers up at 0
      }, 60_000);

      it('shows the Fibonacci numbers up to 144, then starts again', () => {
        const m = boot(SAP1_PROGRAMS.fibonacci.bytes, gateLevel);
        const seen: number[] = [];
        for (let i = 0; i < 400; i++) {
          m.cycles(5);
          const v = m.out();
          if (v !== null && v !== seen[seen.length - 1]) seen.push(v);
        }
        expect(seen.slice(0, 12)).toEqual([0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144]);
        expect(seen[12]).toBe(0);
      }, 60_000);

      it('counts up by 3 past 255 and back down to 0', () => {
        const m = boot(SAP1_PROGRAMS.count.bytes, gateLevel);
        const seen: number[] = [];
        for (let i = 0; i < 1500; i++) {
          m.cycles(5);
          const v = m.out();
          if (v !== null && v !== seen[seen.length - 1]) seen.push(v);
        }
        expect(seen.slice(0, 4)).toEqual([0, 3, 6, 9]);
        expect(seen).toContain(255);
        const top = seen.indexOf(255);
        expect(seen.slice(top, top + 3)).toEqual([255, 252, 249]);
      }, 60_000);
    });
  }
});

describe('SAP-1 program editing', () => {
  it('reads and writes the 16 bytes held in the RAM chips', async () => {
    const { sap1Program, withSap1Program } = await import('../src/ui/examples/sap1');
    const c = sap1Circuit(SAP1_PROGRAMS.add.bytes);
    expect(sap1Program(c)).toEqual(SAP1_PROGRAMS.add.bytes);
    expect(sap1Program(withSap1Program(c, SAP1_PROGRAMS.fibonacci.bytes))).toEqual(SAP1_PROGRAMS.fibonacci.bytes);
  });
});

describe('SAP-1 probe holes in the app', () => {
  it('sit on the clock, step counter and HLT', () => {
    const c = sap1Circuit();
    const pin = (id: string, p: string) => c.parts.find((q) => q.id === id)!.pins[p];
    expect(pin('u2', '1Y')).toBe('clk.e12');
    expect([pin('u16', 'QA'), pin('u16', 'QB'), pin('u16', 'QC')]).toEqual(['ctl.f4', 'ctl.f5', 'ctl.f6']);
    expect(pin('u1', '1A')).toBe('clk.e2');
  });
});

describe('SAP-1 program files', () => {
  it('round-trip every ready-made program and read hand-written ones', async () => {
    const { sap1ToText, sap1FromText } = await import('../src/ui/examples/sap1');
    for (const p of Object.values(SAP1_PROGRAMS)) expect(sap1FromText(sap1ToText(p.bytes, p.title))).toEqual(p.bytes);
    expect(sap1FromText('ldi 5\nout\nhlt ; done\nE: 0x2A\nF: $ff')).toEqual([0x55, 0xe0, 0xf0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 42, 255]);
    expect(() => sap1FromText('LDA')).toThrow(/Line 1/);
    expect(() => sap1FromText('0: 300')).toThrow(/0 to 255/);
  });
});
