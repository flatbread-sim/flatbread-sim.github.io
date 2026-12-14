import type { PartDef, PinDef } from './types';

const passive = (name: string): PinDef => ({ name, dir: 'passive' });

/** A segment (an LED) is lit when its anode side is high and its cathode side is low. */
const glows = (anode: string | undefined, cathode: string | undefined) => anode === '1' && cathode === '0';

export const SEGMENTS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'DP'] as const;

/**
 * A single-digit 7-segment display in the common 10-pin layout (5161AS):
 * 1 E, 2 D, 3 COM, 4 C, 5 DP, 6 B, 7 A, 8 COM, 9 F, 10 G.
 * Common cathode by default (COM to ground, segments driven high); set
 * props.common to 'anode' for the other kind (COM to +5 V, segments pulled low).
 * Like the LED, it needs no resistor here, but a real one does.
 */
export const sevenSeg: PartDef = {
  type: '7seg',
  title: '7-segment display',
  description: 'One digit, seven segments and a decimal point. Common cathode or anode.',
  category: 'output',
  package: { kind: 'dip', pins: 10 },
  pins: ['E', 'D', 'COM', 'C', 'DP', 'B', 'A', 'COM2', 'F', 'G'].map(passive),
  delayNs: 0,
  links: () => [['COM', 'COM2']],
  initState: () => ({ lit: [] }),
  evaluate({ raw, props }) {
    const anode = props.common === 'anode';
    const com = raw.COM;
    const lit = SEGMENTS.map((s) => (anode ? glows(com, raw[s]) : glows(raw[s], com)));
    return { state: { lit } };
  },
};

/**
 * A 10-segment LED bar graph: ten LEDs side by side. Pins 1–10 are the anodes,
 * and each cathode sits opposite its anode (segment 1's cathode is pin 20).
 */
export const ledBar: PartDef = {
  type: 'ledbar',
  title: '10-segment LED bar',
  description: 'Ten LEDs in one package. Anodes on one side, cathodes opposite.',
  category: 'output',
  package: { kind: 'dip', pins: 20 },
  pins: [
    ...Array.from({ length: 10 }, (_, i) => passive(`A${i + 1}`)),
    ...Array.from({ length: 10 }, (_, i) => passive(`K${10 - i}`)),
  ],
  delayNs: 0,
  initState: () => ({ lit: [] }),
  evaluate({ raw }) {
    return { state: { lit: Array.from({ length: 10 }, (_, i) => glows(raw[`A${i + 1}`], raw[`K${i + 1}`])) } };
  },
};

export const displays: PartDef[] = [sevenSeg, ledBar];
