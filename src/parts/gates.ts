import { and, not, or, xor, type Logic } from '../engine/logic';
import type { PartDef, PinDef } from './types';

/**
 * Bare logic gates for the gate lab: one gate per part, 1 to 4 inputs.
 * They have VCC and GND pins like real silicon, so a custom chip built from
 * them only works when the chip is powered. In the lab they are powered for you.
 */
export type GateKind = 'not' | 'and' | 'or' | 'nand' | 'nor' | 'xor' | 'xnor';
export const GATE_KINDS: GateKind[] = ['not', 'and', 'or', 'nand', 'nor', 'xor', 'xnor'];
export const GATE_INPUTS = ['A', 'B', 'C', 'D'];

const fns: Record<GateKind, (ins: Logic[]) => Logic> = {
  not: ([a]) => not(a),
  and: (xs) => and(...xs),
  or: (xs) => or(...xs),
  nand: (xs) => not(and(...xs)),
  nor: (xs) => not(or(...xs)),
  xor: (xs) => xs.slice(1).reduce((acc, x) => xor(acc, x), xs[0]),
  xnor: (xs) => not(xs.slice(1).reduce((acc, x) => xor(acc, x), xs[0])),
};

export const gateType = (kind: GateKind, n: number) => `gate.${kind}.${kind === 'not' ? 1 : n}`;

function gate(kind: GateKind, n: number): PartDef {
  const ins = GATE_INPUTS.slice(0, n);
  const pins: PinDef[] = [...ins.map((name) => ({ name, dir: 'in' as const })), { name: 'Y', dir: 'out' }, { name: 'VCC', dir: 'vcc' }, { name: 'GND', dir: 'gnd' }];
  return {
    type: gateType(kind, n),
    title: `${kind.toUpperCase()} gate`,
    description: `A single ${n}-input ${kind.toUpperCase()} gate.`,
    category: 'gate',
    package: { kind: 'free' },
    pins,
    delayNs: 10,
    evaluate: ({ inputs }) => ({ outputs: { Y: fns[kind](ins.map((p) => inputs[p])) } }),
  };
}

export const gateParts: PartDef[] = GATE_KINDS.flatMap((k) => (k === 'not' ? [gate(k, 1)] : [2, 3, 4].map((n) => gate(k, n))));
