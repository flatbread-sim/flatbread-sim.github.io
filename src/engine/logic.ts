/**
 * Four-valued digital logic.
 *
 *   '0' low, '1' high, 'X' unknown or conflict, 'Z' undriven (floating).
 *
 * There are no voltages in Flatbread: a net is one of these four values.
 */
export type Logic = '0' | '1' | 'X' | 'Z';

/**
 * A driver's strength. The power supply beats any chip output (a 74LS output
 * tied to +5 V cannot pull the rail down), a chip output beats a pull
 * resistor.
 */
export type Strength = 'supply' | 'strong' | 'weak';

export interface Drive {
  value: Logic;
  strength: Strength;
}

/** Resolve the drivers of one strength class on a net. */
export function resolveValues(values: Iterable<Logic>): Logic {
  let result: Logic = 'Z';
  for (const v of values) {
    if (v === 'Z') continue;
    if (v === 'X') return 'X';
    if (result === 'Z') result = v;
    else if (result !== v) return 'X';
  }
  return result;
}

/** True when two or more strong drivers disagree: a bus fight. */
export function isConflict(values: Iterable<Logic>): boolean {
  let seen: Logic | null = null;
  for (const v of values) {
    if (v === 'Z' || v === 'X') continue;
    if (seen === null) seen = v;
    else if (seen !== v) return true;
  }
  return false;
}

export const not = (a: Logic): Logic => (a === '0' ? '1' : a === '1' ? '0' : 'X');

export function and(...xs: Logic[]): Logic {
  if (xs.some((x) => x === '0')) return '0';
  return xs.every((x) => x === '1') ? '1' : 'X';
}

export function or(...xs: Logic[]): Logic {
  if (xs.some((x) => x === '1')) return '1';
  return xs.every((x) => x === '0') ? '0' : 'X';
}

export function xor(a: Logic, b: Logic): Logic {
  if ((a !== '0' && a !== '1') || (b !== '0' && b !== '1')) return 'X';
  return a === b ? '0' : '1';
}

export const bool = (b: boolean): Logic => (b ? '1' : '0');

/** Read a little-endian group of bits as a number, or null if any bit is not 0 or 1. */
export function toNumber(bits: Logic[]): number | null {
  let n = 0;
  for (let i = 0; i < bits.length; i++) {
    const b = bits[i];
    if (b === '1') n |= 1 << i;
    else if (b !== '0') return null;
  }
  return n;
}

/** Spread a number into little-endian bits. */
export function toBits(n: number, width: number): Logic[] {
  const out: Logic[] = [];
  for (let i = 0; i < width; i++) out.push(bool(((n >> i) & 1) === 1));
  return out;
}
