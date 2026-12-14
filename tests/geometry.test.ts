import { describe, expect, it } from 'vitest';
import { boardHoles, holeXY, setLayout, toLocal } from '../src/ui/board/geometry';
import type { Board } from '../src/engine/circuit';

const mod = (v: number) => ((Math.round(v) % 14) + 14) % 14;

describe('bench layout', () => {
  it('puts every board and strip hole column on one 14-unit lattice, at any turn', () => {
    for (const rot of [0, 90, 180, 270]) {
      const boards: Board[] = [
        { id: 'b1' },
        { id: 'b2', kind: 'board', x: 14 * 3, y: 14 * 30, rot },
        { id: 'rail1', kind: 'strip', x: 14 * 70, y: 14 * 5, rot },
      ];
      setLayout(boards);
      for (const b of boards) {
        for (const h of boardHoles(b.id)) {
          // Terminal holes and every rail hole's along-the-rail position share the lattice.
          if (/\.[a-j]\d+$/.test(h.id)) expect([mod(h.x), mod(h.y)]).toEqual([12, 0]);
        }
        const rails = boardHoles(b.id).filter((h) => /T\+/.test(h.id));
        const along = (b.rot ?? 0) % 180 ? rails.map((h) => mod(h.y)) : rails.map((h) => mod(h.x));
        expect([...new Set(along)]).toEqual([(b.rot ?? 0) % 180 ? 0 : 12]);
      }
    }
  });

  it('toLocal undoes the placement', () => {
    setLayout([{ id: 'rail1', kind: 'strip', x: 140, y: 280, rot: 90 }]);
    const p = holeXY('rail1.T+7')!;
    const l = toLocal({ id: 'rail1', kind: 'strip', x: 140, y: 280, rot: 90 }, p);
    expect(Math.round(l.y)).toBe(21);
  });
});
