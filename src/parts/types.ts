import type { Logic, Strength } from '../engine/logic';

/**
 * How a pin behaves electrically.
 *  - in:  read only
 *  - out: drives only
 *  - io:  reads and drives (bus pins such as the 74LS245's A and B sides)
 *  - vcc / gnd: supply pins; a chip does nothing unless VCC is 1 and GND is 0
 *  - passive: joined to other pins by `links` (switch contacts) or handled by
 *    the part itself (resistor ends, LED legs)
 */
export type PinDir = 'in' | 'out' | 'io' | 'vcc' | 'gnd' | 'passive';

export interface PinDef {
  name: string;
  dir: PinDir;
  /** Active-low pins are drawn with a bar over the name (CLR, LOAD, OE). */
  activeLow?: boolean;
}

export type Props = Record<string, unknown>;
export type State = Record<string, unknown>;

export interface EvalContext {
  /** Why the part is being evaluated. `wake` follows a `wakeAfterNs` request. */
  reason: 'init' | 'input' | 'wake';
  /** Input values after the floating-input rule is applied (never 'Z' unless strict and undriven reads 'X'). */
  inputs: Record<string, Logic>;
  /** Input values at the previous evaluation, for edge detection. */
  prev: Record<string, Logic>;
  /** Raw net values on every pin, including 'Z' for undriven nets. */
  raw: Record<string, Logic>;
  /** Strong-only net values on every pin: what a resistor sees from each side. */
  strongRaw: Record<string, Logic>;
  state: State;
  props: Props;
  /** True when VCC is 1 and GND is 0, or the part has no supply pins. */
  powered: boolean;
}

export interface EvalResult {
  /** Values to drive. Omitted pins keep their last value; 'Z' releases the pin. */
  outputs?: Record<string, Logic>;
  /** Override the strength of a driven pin (resistors drive weakly). */
  strength?: Record<string, Strength>;
  state?: State;
  /** Ask to be evaluated again after this many nanoseconds (clocks). */
  wakeAfterNs?: number;
}

export interface PartDef {
  type: string;
  /** Short human name for the palette and inspector. */
  title: string;
  description: string;
  category: 'power' | 'input' | 'output' | 'passive' | 'gate' | 'sequential' | 'bus' | 'arithmetic' | 'memory' | 'custom';
  /** Physical package, used for placement and drawing. */
  package: { kind: 'dip'; pins: number } | { kind: 'free' };
  pins: PinDef[];
  /** Typical propagation delay from input change to output change, in ns. */
  delayNs: number;
  initState?(props: Props): State;
  /** Keeps its state through power loss (EEPROM). Other chips forget when unpowered. */
  nonVolatile?: boolean;
  /** Pin pairs that are joined by metal (a closed switch contact). Changing these rebuilds the nets. */
  links?(props: Props): Array<[string, string]>;
  evaluate(ctx: EvalContext): EvalResult;
}

/** Pin names for a DIP part in pin-number order. */
export const dipPins = (...names: Array<string | [string, PinDir, boolean?]>): PinDef[] =>
  names.map((n) => (typeof n === 'string' ? { name: n, dir: 'in' } : { name: n[0], dir: n[1], activeLow: n[2] }));
