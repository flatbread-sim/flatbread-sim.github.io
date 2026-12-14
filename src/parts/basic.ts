import { bool, type Logic } from '../engine/logic';
import type { PartDef, PinDef } from './types';

/**
 * The duct-taped USB charger: drives +5 V and ground onto whatever its two
 * leads are pushed into. Unplugged, both leads float.
 */
export const charger: PartDef = {
  type: 'charger',
  title: 'Duct-taped charger',
  description: 'USB wall block, spliced cable, tape-wrapped leads. +5 V and ground. Tap to unplug.',
  category: 'power',
  package: { kind: 'free' },
  pins: [
    { name: '+', dir: 'out' },
    { name: '-', dir: 'out' },
  ],
  delayNs: 0,
  evaluate({ props }) {
    const on = props.plugged !== false;
    return { outputs: { '+': on ? '1' : 'Z', '-': on ? '0' : 'Z' }, strength: { '+': 'supply', '-': 'supply' } };
  },
};

/** A switch tile: one output, flipped by the user. */
export const toggle: PartDef = {
  type: 'toggle',
  title: 'Toggle switch',
  description: 'Drives its output low or high. Tap to flip.',
  category: 'input',
  package: { kind: 'free' },
  pins: [{ name: 'OUT', dir: 'out' }],
  delayNs: 0,
  evaluate: ({ props }) => ({ outputs: { OUT: bool(props.on === true) } }),
};

/** A push button: high only while held. */
export const button: PartDef = {
  type: 'button',
  title: 'Push button',
  description: 'Momentary: drives high while pressed, low when released.',
  category: 'input',
  package: { kind: 'free' },
  pins: [{ name: 'OUT', dir: 'out' }],
  delayNs: 0,
  evaluate: ({ props }) => ({ outputs: { OUT: bool(props.pressed === true) } }),
};

/**
 * The clock module. Toggles its output every half period while running.
 * `hz` sets the speed; `running: false` holds the output where it is.
 */
export const clock: PartDef = {
  type: 'clock',
  title: 'Clock module',
  description: 'Square wave from 0.5 Hz up. Pause it and step one pulse at a time.',
  category: 'input',
  package: { kind: 'free' },
  pins: [{ name: 'OUT', dir: 'out' }],
  delayNs: 0,
  initState: () => ({ level: '0', armed: false }),
  evaluate({ reason, state, props }) {
    const running = props.running !== false;
    const hz = Math.max(0.001, Number(props.hz ?? 1));
    const half = 1e9 / hz / 2;
    let level = state.level as Logic;
    let armed = state.armed === true;
    if (reason === 'wake') {
      armed = false;
      if (running) level = level === '1' ? '0' : '1';
    }
    if (typeof props.pulse === 'number' && props.pulse !== state.pulse) {
      // A manual step: rising edge now; the falling edge comes on the next step or wake.
      level = level === '1' ? '0' : '1';
    }
    const wake = running && !armed ? half : undefined;
    return {
      outputs: { OUT: level },
      state: { level, armed: armed || wake !== undefined, pulse: props.pulse },
      wakeAfterNs: wake,
    };
  },
};

/**
 * A resistor. It never fights a real driver: it passes the strong value it
 * sees on one side to the other side weakly, which is all a pull-up, a
 * pull-down or an LED series resistor does in a digital circuit.
 */
export const resistor: PartDef = {
  type: 'resistor',
  title: 'Resistor',
  description: 'Pull-up, pull-down or LED series resistor. Passes a value weakly.',
  category: 'passive',
  package: { kind: 'free' },
  pins: [
    { name: '1', dir: 'passive' },
    { name: '2', dir: 'passive' },
  ],
  delayNs: 0,
  evaluate({ strongRaw }) {
    const a = strongRaw['1'];
    const b = strongRaw['2'];
    const out: Record<string, Logic> = { '1': 'Z', '2': 'Z' };
    if (a !== 'Z' && b === 'Z') out['2'] = a;
    if (b !== 'Z' && a === 'Z') out['1'] = b;
    return { outputs: out, strength: { '1': 'weak', '2': 'weak' } };
  },
};

/** An LED: lit when the anode is high and the cathode is low. */
export const led: PartDef = {
  type: 'led',
  title: 'LED',
  description: 'Lights when its anode (long leg) is high and its cathode is low.',
  category: 'output',
  package: { kind: 'free' },
  pins: [
    { name: 'A', dir: 'passive' },
    { name: 'K', dir: 'passive' },
  ],
  delayNs: 0,
  initState: () => ({ lit: false }),
  evaluate: ({ raw }) => ({ state: { lit: raw.A === '1' && raw.K === '0' } }),
};

/**
 * A DIP switch bank. Each position is a contact between pin i and pin
 * (2n + 1 - i); closing it joins the two strips with metal.
 */
export function dipSwitch(positions: 4 | 8): PartDef {
  const n = positions;
  const pins: PinDef[] = [];
  for (let i = 1; i <= 2 * n; i++) pins.push({ name: String(i), dir: 'passive' });
  return {
    type: `dip${n}`,
    title: `DIP switch (${n})`,
    description: `${n} switches in a DIP package. ON joins the pins on either side.`,
    category: 'input',
    package: { kind: 'dip', pins: 2 * n },
    pins,
    delayNs: 0,
    links(props) {
      const on = (props.on as boolean[] | undefined) ?? [];
      const out: Array<[string, string]> = [];
      for (let i = 1; i <= n; i++) if (on[i - 1]) out.push([String(i), String(2 * n + 1 - i)]);
      return out;
    },
    evaluate: () => ({}),
  };
}

export const basicParts: PartDef[] = [charger, toggle, button, clock, resistor, led, dipSwitch(4), dipSwitch(8)];
