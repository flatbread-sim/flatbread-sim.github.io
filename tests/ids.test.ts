import { describe, expect, it } from 'vitest';
import { nextId } from '../src/ui/ids';

describe('part ids', () => {
  it('take the lowest free number, refilling gaps', () => {
    const c = { boards: [], wires: [], parts: [{ id: 'u1' }, { id: 'u3' }, { id: 'd7' }, { id: 'usb' }].map((p) => ({ ...p, type: 'x', pins: {} })) };
    expect(nextId('u', c)).toBe('u2');
    expect(nextId('d', c)).toBe('d1');
    expect(nextId('r', c)).toBe('r1');
  });
});
