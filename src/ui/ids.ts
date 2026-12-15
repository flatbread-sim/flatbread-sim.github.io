import type { Circuit } from '../engine/circuit';

/**
 * The next friendly id: u1, u2… for chips, d1… for LEDs. Always one past the
 * highest on the bench, so a gap left by a removed part is never refilled and
 * numbers keep the order parts were added in.
 */
export function nextId(prefix: string, circuit: Circuit): string {
  const re = new RegExp(`^${prefix}(\\d+)$`);
  let top = 0;
  for (const p of circuit.parts) {
    const m = re.exec(p.id);
    if (m) top = Math.max(top, Number(m[1]));
  }
  return `${prefix}${top + 1}`;
}
