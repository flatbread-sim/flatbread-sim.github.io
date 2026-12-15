import { describe, expect, it } from 'vitest';
import type { Circuit } from '../src/engine/circuit';
import { expandCircuit } from '../src/lab/expand';
import { applyStep, LESSONS, runCheck, stepState } from '../src/ui/learn/lessons';
import { registry } from './helpers';

const firstTodo = (l: (typeof LESSONS)[number], c: Circuit) => l.steps.findIndex((s) => stepState(c, s) !== 'done');

describe('guided lessons', () => {
  for (const l of LESSONS) {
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
