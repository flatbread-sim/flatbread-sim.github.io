import { and, not, or, xor, type Logic } from '../engine/logic';
import type { PartDef, PinDef } from './types';

/**
 * Bare logic gates for the gate lab: one gate per part, 1 to 4 inputs.
 * They have VCC and GND pins like real silicon, so a custom chip built from
 * them only works when the chip is powered. In the lab they are powered for you.
 */
export type GateKind = 'not' | 'and' | 'or' | 'nand' | 'nor' | 'xor' | 'xnor' | 'tri';
export const GATE_KINDS: GateKind[] = ['not', 'and', 'or', 'nand', 'nor', 'xor', 'xnor', 'tri'];
/** How many inputs a gate of this kind can have: NOT has one, a tri-state buffer has its input and enable. */
export const fixedInputs = (k: GateKind) => (k === 'not' ? 1 : k === 'tri' ? 2 : null);
export const GATE_INPUTS = ['A', 'B', 'C', 'D'];

const fns: Record<GateKind, (ins: Logic[]) => Logic> = {
  not: ([a]) => not(a),
  and: (xs) => and(...xs),
  or: (xs) => or(...xs),
  nand: (xs) => not(and(...xs)),
  nor: (xs) => not(or(...xs)),
  xor: (xs) => xs.slice(1).reduce((acc, x) => xor(acc, x), xs[0]),
  xnor: (xs) => not(xs.slice(1).reduce((acc, x) => xor(acc, x), xs[0])),
  // A tri-state buffer: B enables it. Disabled, it lets go of the wire.
  tri: ([a, en]) => (en === '1' ? (a === 'Z' ? 'X' : a) : en === '0' ? 'Z' : 'X'),
};

export const gateType = (kind: GateKind, n: number) => `gate.${kind}.${fixedInputs(kind) ?? n}`;

function gate(kind: GateKind, n: number): PartDef {
  const ins = GATE_INPUTS.slice(0, n);
  const pins: PinDef[] = [...ins.map((name) => ({ name, dir: 'in' as const })), { name: 'Y', dir: 'out' }, { name: 'VCC', dir: 'vcc' }, { name: 'GND', dir: 'gnd' }];
  return {
    type: gateType(kind, n),
    title: kind === 'tri' ? 'Tri-state buffer' : `${kind.toUpperCase()} gate`,
    description: kind === 'tri' ? 'Passes A through while B (enable) is high; lets go of the wire while it is low.' : `A single ${n}-input ${kind.toUpperCase()} gate.`,
    category: 'gate',
    package: { kind: 'free' },
    pins,
    delayNs: 10,
    // At power-up a gate in a latch may start from a given value (props.init), so
    // a flip-flop built from gates powers up in a known state like the real chips here.
    evaluate: ({ inputs, reason, props }) =>
      reason === 'init' && (props.init === '0' || props.init === '1') ? { outputs: { Y: props.init } } : { outputs: { Y: fns[kind](ins.map((p) => inputs[p])) } },
  };
}

/** A wire tied to +5 V or to ground inside a chip. */
function tie(level: '0' | '1'): PartDef {
  return {
    type: `gate.tie${level}`,
    title: level === '1' ? 'Tie high' : 'Tie low',
    description: level === '1' ? 'A wire tied to +5 V.' : 'A wire tied to ground.',
    category: 'gate',
    package: { kind: 'free' },
    pins: [{ name: 'Y', dir: 'out' }, { name: 'VCC', dir: 'vcc' }, { name: 'GND', dir: 'gnd' }],
    delayNs: 0,
    evaluate: () => ({ outputs: { Y: level } }),
  };
}

export const gateParts: PartDef[] = [
  ...GATE_KINDS.flatMap((k) => (fixedInputs(k) ? [gate(k, fixedInputs(k)!)] : [2, 3, 4].map((n) => gate(k, n)))),
  tie('0'),
  tie('1'),
];
