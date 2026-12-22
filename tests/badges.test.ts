import { describe, expect, it } from 'vitest';
import { badgeMarks } from '../src/ui/board/badgeMarks';
import { Bench, registry, sameStrip, settle } from './helpers';

/** A 74LS04 with 1Y and 2Y wired together while their inputs disagree; its other inputs float. */
function fightBench() {
  const b = new Bench().power();
  const u1 = b.chip('u1', '74LS04', 10);
  b.toggle('t1', sameStrip(u1['1A']), false).toggle('t2', sameStrip(u1['2A']), true);
  b.wire(sameStrip(u1['1Y']), sameStrip(u1['2Y']));
  return { b, u1 };
}

describe('warning badges on the board', () => {
  it('marks a chip whose outputs fight, with a ring on each fighting pin', () => {
    const { b } = fightBench();
    const sim = b.sim();
    settle(sim);
    const marks = badgeMarks(sim.warnings(), b.circuit(), null, (t) => registry.get(t));
    const fight = marks.find((m) => m.kind === 'fight')!;
    expect(fight.part).toBe('u1');
    expect(fight.rings.map((r) => r.key).sort()).toEqual(['u1.1Y', 'u1.2Y']);
  });

  it('marks floating inputs quietly, ringing the pins only on the selected chip', () => {
    const { b } = fightBench();
    const sim = b.sim();
    settle(sim);
    const quiet = badgeMarks(sim.warnings(), b.circuit(), null, (t) => registry.get(t)).find((m) => m.kind === 'float')!;
    expect(quiet.part).toBe('u1');
    expect(quiet.rings).toEqual([]);
    const picked = badgeMarks(sim.warnings(), b.circuit(), 'u1', (t) => registry.get(t)).find((m) => m.kind === 'float')!;
    expect(picked.rings.map((r) => r.key).sort()).toEqual(['u1.3A', 'u1.4A', 'u1.5A', 'u1.6A']);
  });

  it('shows nothing once the fight is gone and every input is tied', () => {
    const b = new Bench().power();
    const u1 = b.chip('u1', '74LS04', 10);
    ['1A', '2A', '3A', '4A', '5A', '6A'].forEach((n, i) => b.toggle(`t${i}`, sameStrip(u1[n]), false));
    const sim = b.sim();
    settle(sim);
    expect(badgeMarks(sim.warnings(), b.circuit(), 'u1', (t) => registry.get(t))).toEqual([]);
  });
});
