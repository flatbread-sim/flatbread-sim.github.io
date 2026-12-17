import { describe, expect, it } from 'vitest';
import { parseHole, railHole, stripKey } from '../src/board/breadboard';
import { boardHoles, holeXY, localHoleXY, nearestHole, setLayout } from '../src/ui/board/geometry';
import { sap1Circuit } from '../src/ui/examples/sap1';

describe('rail strip', () => {
  it('names its holes R0–R7 with a dot before the position', () => {
    expect(railHole('rs1', 'R3', 12)).toBe('rs1.R3.12');
    expect(parseHole('rs1.R3.12')).toEqual({ kind: 'rail', board: 'rs1', rail: 'R3', pos: 12 });
    expect(parseHole('rs1.R8.12').kind).toBe('free');
    expect(railHole('b1', 'T+', 12)).toBe('b1.T+12');
  });

  it('makes each rail one conductor of its own', () => {
    expect(stripKey('rs1.R3.1')).toBe(stripKey('rs1.R3.50'));
    expect(stripKey('rs1.R3.1')).not.toBe(stripKey('rs1.R4.1'));
  });

  it('has 8 × 50 holes, one pitch apart, and nothing else', () => {
    setLayout([{ id: 'rs1', kind: 'rails', x: 0, y: 0 }, { id: 'b1' }]);
    const hs = boardHoles('rs1');
    expect(hs).toHaveLength(400);
    expect(localHoleXY('rs1.R1.1')!.y - localHoleXY('rs1.R0.1')!.y).toBe(14);
    expect(localHoleXY('rs1.e10')).toBeNull();
    expect(localHoleXY('rs1.T+1')).toBeNull();
    expect(localHoleXY('b1.R0.1')).toBeNull();
    const h = holeXY('rs1.R5.7')!;
    expect(nearestHole('rs1', h)).toBe('rs1.R5.7');
  });

  it('still loads the older two-rail power strip', () => {
    setLayout([{ id: 'rail1', kind: 'strip', x: 0, y: 0 }]);
    expect(boardHoles('rail1')).toHaveLength(100);
    expect(localHoleXY('rail1.T+3')).not.toBeNull();
    expect(localHoleXY('rail1.R0.3')).toBeNull();
  });

  it('carries the SAP-1 bus: every bus pin wires straight to its rail', () => {
    const c = sap1Circuit();
    const strips = c.boards.filter((b) => b.kind === 'rails');
    expect(strips.map((b) => b.id)).toEqual(['bus1', 'bus2']);
    for (let bit = 0; bit < 8; bit++) {
      const onRail = c.wires.filter((w) => [w.a, w.b].some((h) => /^bus[12]\.R\d\./.test(h) && parseHole(h).kind === 'rail' && (parseHole(h) as { rail: string }).rail === `R${bit}`));
      // the joint between the strips, plus a jumper per bus pin
      expect(onRail.length).toBeGreaterThan(8);
    }
    // no hole is used twice
    const ends = c.wires.flatMap((w) => [w.a, w.b]).filter((h) => h.startsWith('bus'));
    expect(new Set(ends).size).toBe(ends.length);
  });
});
