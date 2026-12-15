import { describe, expect, it } from 'vitest';
import { starterCircuit } from '../src/ui/starter';
import { duplicateBoard } from '../src/ui/duplicate';

describe('duplicating a board', () => {
  it('copies the parts and wires on it to a new board, with fresh ids', () => {
    const c = starterCircuit();
    const d = duplicateBoard(c, 'b1', { x: 0, y: 500 });
    expect(d.boards.map((b) => b.id)).toEqual(['b1', 'b2']);
    expect(d.boards[1]).toMatchObject({ name: 'Main board copy', x: 0, y: 500 });

    const onB1 = c.parts.filter((p) => p.type !== 'charger' && Object.values(p.pins).every((h) => h.startsWith('b1.')));
    const onB2 = d.parts.filter((p) => Object.values(p.pins).every((h) => h.startsWith('b2.')));
    expect(onB2.length).toBe(onB1.length);
    expect(onB2.map((p) => p.type).sort()).toEqual(onB1.map((p) => p.type).sort());

    const inner = c.wires.filter((w) => w.a.startsWith('b1.') && w.b.startsWith('b1.'));
    const copied = d.wires.filter((w) => w.a.startsWith('b2.') && w.b.startsWith('b2.'));
    expect(copied.length).toBe(inner.length);

    expect(new Set(d.parts.map((p) => p.id)).size).toBe(d.parts.length);
    expect(new Set(d.wires.map((w) => w.id)).size).toBe(d.wires.length);
    expect(d.parts.filter((p) => p.type === 'charger').length).toBe(1);
    // the original is untouched
    expect(d.parts.slice(0, c.parts.length)).toEqual(c.parts);
  });

  it('copies props deeply, so editing the copy leaves the original alone', () => {
    const c = starterCircuit();
    const withProps = c.parts.find((p) => p.props && Object.values(p.pins).every((h) => h.startsWith('b1.')));
    if (!withProps) return;
    const d = duplicateBoard(c, 'b1', { x: 0, y: 500 });
    expect(d.parts.filter((p) => p.props).every((p, _, all) => all.filter((q) => q.props === p.props).length === 1)).toBe(true);
  });
});
