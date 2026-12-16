import { describe, expect, it } from 'vitest';
import type { Circuit } from '../src/engine/circuit';
import { expandCircuit } from '../src/lab/expand';
import { applyStep, LESSONS, runCheck, stepState, tourStepMet } from '../src/ui/learn/lessons';
import { Simulator } from '../src/engine/simulator';
import { registry } from './helpers';

const firstTodo = (l: (typeof LESSONS)[number], c: Circuit) => l.steps.findIndex((s) => stepState(c, s) !== 'done');

describe('guided lessons', () => {
  for (const l of LESSONS.filter((x) => !x.tour)) {
    it(`${l.n}. ${l.title}: Show me builds it one step at a time`, () => {
      let c = l.start();
      expect(firstTodo(l, c)).toBe(0);
      l.steps.forEach((s, i) => {
        c = applyStep(c, s);
        // Each step ticks only itself: the next one is still to do.
        expect(firstTodo(l, c), `after step ${i + 1}`).toBe(i + 1 < l.steps.length ? i + 1 : -1);
      });
      const seen = new Map<string, string>();
      for (const p of c.parts)
        for (const h of Object.values(p.pins)) {
          if (h.startsWith(`${p.id}.`)) continue;
          expect(seen.get(h), h).toBeUndefined();
          seen.set(h, p.id);
        }
      for (const w of c.wires)
        for (const h of [w.a, w.b]) {
          if (!h.includes('.') || /\.OUT$/.test(h)) continue;
          expect(seen.get(h), `${w.id} at ${h}`).toBeUndefined();
          seen.set(h, w.id);
        }
    });

    for (const gate of [false, true])
      it(`${l.n}. ${l.title}: the finished build passes its check (${gate ? 'gate level' : 'whole chips'})`, () => {
        let c = l.start();
        for (const s of l.steps) c = applyStep(c, s);
        const r = runCheck(l, c, gate ? (x) => expandCircuit(x, registry) : (x) => x, registry);
        expect(r.filter((x) => !x.ok)).toEqual([]);
      });

    it(`${l.n}. ${l.title}: a half-built bench fails its check`, () => {
      let c = l.start();
      for (const s of l.steps.slice(0, -1)) c = applyStep(c, s);
      expect(runCheck(l, c, (x) => x, registry).every((x) => x.ok)).toBe(false);
    });
  }

  for (const l of LESSONS.filter((x) => x.tour))
    it(`${l.n}. ${l.title}: doing each step in turn ticks it, and the last one happens`, () => {
      let c = l.start();
      const sim = new Simulator(c, registry);
      const run = (ns: number) => {
        for (let i = 0; i < 40; i++) sim.advance(ns / 40);
      };
      run(1e6);
      const pin = (part: string, name: string) => sim.pinValue(part, name);
      l.steps.forEach((s, i) => {
        const t = s.target;
        if (t.kind === 'props') {
          c = applyStep(c, s);
          sim.setProps(t.part, t.props);
          run(1e6);
          expect(tourStepMet(c, s, pin), `step ${i + 1}`).toBe(true);
        } else if (t.kind === 'press') {
          c = { ...c, parts: c.parts.map((p) => (p.id === t.part ? { ...p, props: { ...p.props, pressed: true } } : p)) };
          sim.setProps(t.part, { pressed: true });
          run(1e6);
          expect(tourStepMet(c, s, pin)).toBe(true);
          sim.setProps(t.part, { pressed: false });
          c = { ...c, parts: c.parts.map((p) => (p.id === t.part ? { ...p, props: { ...p.props, pressed: false } } : p)) };
          run(1e6);
        } else if (t.kind === 'watch') {
          for (let k = 0; k < 60 && !tourStepMet(c, s, pin); k++) run(1e9 / 32);
          expect(tourStepMet(c, s, pin), 'the watched result').toBe(true);
        }
      });
    });

  it('a backwards LED is spotted and Show me turns it round', () => {
    const l = LESSONS[0];
    const t = l.steps[0].target as unknown as { pins: { A: string; K: string } };
    let c = l.start();
    c = { ...c, parts: [...c.parts, { id: 'd1', type: 'led', pins: { A: t.pins.K, K: t.pins.A } }] };
    expect(stepState(c, l.steps[0])).toBe('backwards');
    c = applyStep(c, l.steps[0]);
    expect(stepState(c, l.steps[0])).toBe('done');
    expect(c.parts.filter((p) => p.type === 'led')).toHaveLength(1);
  });
});
