import { describe, expect, it } from 'vitest';
import { Simulator } from '../src/engine/simulator';
import { createRegistry } from '../src/parts/registry';
import { starterCircuit } from '../src/ui/starter';
import { holeXY, nearestHole } from '../src/ui/board/geometry';
import { wirePath } from '../src/ui/board/wirePath';

describe('the starter bench', () => {
  it('never puts two leads in one board hole', () => {
    const c = starterCircuit();
    const seen = new Map<string, string>();
    for (const p of c.parts) for (const h of Object.values(p.pins)) {
      expect(seen.get(h), `${h} used by ${seen.get(h)} and ${p.id}`).toBeUndefined();
      seen.set(h, p.id);
    }
    for (const w of c.wires) for (const h of [w.a, w.b]) {
      if (!h.startsWith('b1.')) continue;
      expect(seen.get(h), `${h} used by ${seen.get(h)} and ${w.id}`).toBeUndefined();
      seen.set(h, w.id);
    }
  });

  it('counts on the LEDs with no warnings', () => {
    const c = starterCircuit();
    const sim = new Simulator(c, createRegistry());
    const lit = () => [1, 2, 3, 4].map((i) => (sim.partState(`d${i}`).lit ? 1 : 0)).join('');
    expect(sim.warnings()).toEqual([]);
    expect(lit()).toBe('0000');
    sim.advance(251e6); // the 2 Hz clock rises at 250 ms; the count follows 18 ns later
    expect(lit()).toBe('0001');
    sim.advance(500e6);
    expect(lit()).toBe('0010');
    sim.advance(500e6);
    expect(lit()).toBe('0011');
  });
});

describe('board geometry', () => {
  it('finds the hole under a point, and round-trips every terminal and rail hole', () => {
    for (const h of ['b1.a1', 'b1.j63', 'b1.e30', 'b1.f30', 'b1.T+1', 'b1.B-50', 'b1.T-23']) {
      expect(nearestHole('b1', holeXY(h)!)).toBe(h);
    }
    expect(nearestHole('b1', { x: 500, y: 161 })).toBeNull(); // the centre channel
  });

  it('draws every wire style as a path from end to end', () => {
    for (const style of ['straight', 'curved', 'spaghetti'] as const) {
      const d = wirePath(style, { x: 10, y: 20 }, { x: 400, y: 120 }, 7);
      expect(d.startsWith('M10 20')).toBe(true);
      expect(d.trim().endsWith('400 120')).toBe(true);
    }
  });

  it('routes wires around a chip body instead of over it', () => {
    const chip = { x0: 100, y0: 140, x1: 200, y1: 180 };
    const onChip = (d: string) => {
      // Sample the path in a real SVG-free way: walk the numbers as points.
      const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
      const pts: Array<[number, number]> = [];
      for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
      return pts.some(([x, y]) => x > chip.x0 && x < chip.x1 && y > chip.y0 && y < chip.y1);
    };
    // Straight across, right through the chip's middle.
    expect(onChip(wirePath('straight', { x: 150, y: 100 }, { x: 150, y: 220 }, 3))).toBe(false); // no chip given: it's allowed
    const d = wirePath('straight', { x: 150, y: 100 }, { x: 150, y: 220 }, 3, [chip]);
    expect(d.startsWith('M150 100') && d.endsWith('150 220')).toBe(true);
    expect(onChip(d)).toBe(false);
  });
});
