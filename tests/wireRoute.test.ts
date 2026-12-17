import { describe, expect, it } from 'vitest';
import { TEMPLATES } from '../src/ui/examples/templates';
import { LESSONS, applyStep } from '../src/ui/learn/lessons';
import { setLayout, holeXY } from '../src/ui/board/geometry';
import { chipBodies } from '../src/ui/board/chipRects';
import { wirePath, seedOf } from '../src/ui/board/wirePath';
import { registry } from './helpers';
import type { Circuit } from '../src/engine/circuit';

function samplePath(d: string) {
  const tok = d.match(/[MLQ]|-?[\d.]+/g)!;
  const out: Array<{x:number;y:number}> = [];
  let cur = { x: 0, y: 0 }, i = 0;
  while (i < tok.length) {
    const cmd = tok[i++];
    if (cmd === 'M') { cur = { x: +tok[i++], y: +tok[i++] }; }
    else if (cmd === 'L') { const n = { x: +tok[i++], y: +tok[i++] }; for (let k = 0; k <= 30; k++) out.push({ x: cur.x + (n.x-cur.x)*k/30, y: cur.y + (n.y-cur.y)*k/30 }); cur = n; }
    else if (cmd === 'Q') { const c = { x: +tok[i++], y: +tok[i++] }, n = { x: +tok[i++], y: +tok[i++] }; for (let k = 0; k <= 40; k++) { const t=k/40,u=1-t; out.push({ x:u*u*cur.x+2*u*t*c.x+t*t*n.x, y:u*u*cur.y+2*u*t*c.y+t*t*n.y }); } cur = n; }
  }
  return out;
}
it('curved jumpers go around chips, not over them', () => {
  const benches: Array<[string, Circuit]> = TEMPLATES.map((t) => [t.id, t.build()]);
  for (const l of LESSONS) { let c = l.start(); for (const s of l.steps) c = applyStep(c, s); benches.push([l.id, c]); }
  for (const [id, c] of benches) {
    setLayout(c.boards);
    const rs = chipBodies(c.parts, (t) => registry.get(t));
    let bad = 0;
    for (const w of c.wires) {
      const a = holeXY(w.a, c), b = holeXY(w.b, c);
      if (!a || !b) continue;
      const d = wirePath('curved', a, b, seedOf(w.id), rs);
      if (samplePath(d).some((p) => rs.some((r) => p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1))) { bad++; }
    }
    // A jumper whose only way round is the far end of a packed row of chips hops over instead.
    const allowed: Record<string, number> = { sap1: 15, sap1prog: 15, bus: 4, alu: 2, seg: 2, chain: 1 };
    expect(bad, id).toBeLessThanOrEqual(allowed[id] ?? 0);
  }
});

describe('wire bends', () => {
  const a = { x: 0, y: 0 };
  const b = { x: 100, y: 60 };
  it('slide a straight wire’s middle run without adding corners', async () => {
    const { straightPoints, wirePath } = await import('../src/ui/board/wirePath');
    expect(straightPoints(a, b, 1, [], { x: 0, y: -50, dir: 'h' })).toEqual([a, { x: 0, y: -20 }, { x: 100, y: -20 }, b]);
    expect(straightPoints(a, b, 1, [], { x: 70, y: 0, dir: 'v' })).toEqual([a, { x: 120, y: 0 }, { x: 120, y: 60 }, b]);
    // one straight run has no corner to slide: the bend is ignored
    expect(wirePath('straight', a, { x: 100, y: 0 }, 1, [], { x: 0, y: 40, dir: 'h' })).toBe('M0 0 L100 0');
  });
  it('move a curved wire’s control point, ends fixed, and leave spaghetti alone', async () => {
    const { wirePath } = await import('../src/ui/board/wirePath');
    expect(wirePath('curved', a, b, 1, [], { x: 10, y: -80 })).toBe('M0 0 Q60 -50 100 60');
    expect(wirePath('spaghetti', a, b, 1, [], { x: 10, y: -80 })).toBe(wirePath('spaghetti', a, b, 1, []));
  });
});
