import { describe, expect, it } from 'vitest';
import type { Circuit } from '../src/engine/circuit';
import { holeStillThere, removeBoard, removePart, removeWire } from '../src/ui/remove';

const bench = (): Circuit => ({
  boards: [{ id: 'b1' }, { id: 'b2', x: 0, y: 400 }],
  parts: [
    { id: 'psu', type: 'charger', pins: { '+': 'b1.T+1', '-': 'b1.T-1' } },
    { id: 'clk', type: 'clock', pins: { OUT: 'clk.OUT' }, props: { pos: { x: -120, y: 200 } } },
    { id: 'u1', type: '74LS04', pins: { '1A': 'b2.e10', '1Y': 'b2.e11' } },
    { id: 'u2', type: '74LS04', pins: { '1A': 'b1.e10' } },
  ],
  wires: [
    { id: 'w1', a: 'clk.OUT', b: 'b2.a10' },
    { id: 'w2', a: 'b1.a3', b: 'b2.a3' },
    { id: 'w3', a: 'b1.a5', b: 'b1.a7' },
  ],
});

describe('taking things off the bench', () => {
  it('a module goes with the wires on its jacks, and nothing else', () => {
    const c = removePart(bench(), 'clk');
    expect(c.parts.map((p) => p.id)).toEqual(['psu', 'u1', 'u2']);
    expect(c.wires.map((w) => w.id)).toEqual(['w2', 'w3']);
  });

  it('the charger stays, and an unknown id changes nothing', () => {
    const c = bench();
    expect(removePart(c, 'psu')).toBe(c);
    expect(removePart(c, 'nope')).toBe(c);
    expect(removeWire(c, 'nope')).toBe(c);
  });

  it('a board takes its parts and every wire touching it, including wires to those parts', () => {
    const c = removeBoard(bench(), 'b2');
    expect(c.boards.map((b) => b.id)).toEqual(['b1']);
    expect(c.parts.map((p) => p.id)).toEqual(['psu', 'clk', 'u2']);
    expect(c.wires.map((w) => w.id)).toEqual(['w3']);
  });

  it("the charger's board stays", () => {
    const c = bench();
    expect(removeBoard(c, 'b1')).toBe(c);
  });

  it('knows which probe holes are gone', () => {
    const c = removePart(removeBoard(bench(), 'b2'), 'clk');
    expect(holeStillThere(c, 'b1.e10')).toBe(true);
    expect(holeStillThere(c, 'b2.e10')).toBe(false);
    expect(holeStillThere(c, 'clk.OUT')).toBe(false);
  });
});
