import type { Circuit } from '../engine/circuit';

/**
 * The next friendly id: u1, u2… for chips, d1… for LEDs. Takes the lowest
 * free number, so a gap left by a removed part is filled again.
 */
export function nextId(prefix: string, circuit: Circuit): string {
  const used = new Set(circuit.parts.map((p) => p.id));
  for (let n = 1; ; n++) if (!used.has(`${prefix}${n}`)) return `${prefix}${n}`;
}
