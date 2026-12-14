import { describe, expect, it } from 'vitest';
import { dipHoles, rowPairs } from '../src/board/place';
import { parseHole } from '../src/board/breadboard';
import { registry } from './helpers';

describe('7-segment placement', () => {
  const def = registry.get('7seg')!;

  it('allows only row pairs on opposite halves of the board', () => {
    const top = new Set(['f', 'g', 'h', 'i', 'j']);
    for (const [bottom, upper] of rowPairs(def)) {
      expect(top.has(bottom)).toBe(false);
      expect(top.has(upper)).toBe(true);
    }
    expect(rowPairs(registry.get('74LS00')!)).toEqual([['e', 'f']]);
  });

  it('seats both pin rows on the chosen pair with no two pins on one strip', () => {
    for (const rows of rowPairs(def)) {
      const pins = Object.values(dipHoles(def, 'b1', 20, rows)).map((h) => parseHole(h));
      const strips = new Set(pins.map((p) => (p.kind === 'terminal' ? `${p.col}${'abcde'.includes(p.row) ? 'L' : 'U'}` : '?')));
      expect(strips.size).toBe(pins.length);
      expect(new Set(pins.map((p) => (p.kind === 'terminal' ? p.row : '?')))).toEqual(new Set(rows));
    }
  });
});
