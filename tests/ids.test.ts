import { describe, expect, it } from 'vitest';
import { nextId } from '../src/ui/ids';

describe('part ids', () => {
  it('never refill a gap: the next chip is one past the highest', () => {
    const c = { boards: [], wires: [], parts: [{ id: 'u1' }, { id: 'u3' }, { id: 'd7' }, { id: 'usb' }].map((p) => ({ ...p, type: 'x', pins: {} })) };
    expect(nextId('u', c)).toBe('u4');
    expect(nextId('d', c)).toBe('d8');
    expect(nextId('r', c)).toBe('r1');
  });
});
