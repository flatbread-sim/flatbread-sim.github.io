import { hole, railHole, type HoleId } from '../src/board/breadboard';
import { placeDip } from '../src/board/place';
import type { Circuit, PartInstance, Wire } from '../src/engine/circuit';
import { Simulator, type SimOptions } from '../src/engine/simulator';
import { createRegistry } from '../src/parts/registry';

export const registry = createRegistry();

/** A small fluent builder for test circuits on one board, `b1`. */
export class Bench {
  parts: PartInstance[] = [];
  wires: Wire[] = [];
  private n = 0;

  /** The charger on the top rails: T+ is +5 V, T- is ground. */
  power(plugged = true) {
    this.parts.push({ id: 'psu', type: 'charger', pins: { '+': railHole('b1', 'T+', 1), '-': railHole('b1', 'T-', 1) }, props: { plugged } });
    return this;
  }

  /** Place a DIP chip with pin 1 at e<col>, and wire its VCC/GND to the rails if `supply`. */
  chip(id: string, type: string, col: number, supply = true) {
    const def = registry.get(type)!;
    const inst = placeDip(id, def, 'b1', col);
    this.parts.push(inst);
    if (supply) {
      if (inst.pins.VCC) this.wire(inst.pins.VCC, railHole('b1', 'T+', 2));
      if (inst.pins.GND) this.wire(inst.pins.GND, railHole('b1', 'T-', 2));
    }
    return inst.pins;
  }

  /** A toggle whose output is pushed into `at`. */
  toggle(id: string, at: HoleId, on = false) {
    this.parts.push({ id, type: 'toggle', pins: { OUT: at }, props: { on } });
    return this;
  }

  part(inst: PartInstance) {
    this.parts.push(inst);
    return this;
  }

  wire(a: HoleId, b: HoleId) {
    this.wires.push({ id: `w${++this.n}`, a, b });
    return this;
  }

  circuit(): Circuit {
    return { boards: [{ id: 'b1' }], parts: this.parts, wires: this.wires };
  }

  sim(options?: SimOptions) {
    return new Simulator(this.circuit(), registry, options);
  }
}

/** A hole in the same strip as `h`, but a different row, so tests prove strips conduct. */
export function sameStrip(h: HoleId): HoleId {
  const m = /^(.+)\.([a-j])(\d+)$/.exec(h)!;
  const row = m[2] <= 'e' ? (m[2] === 'a' ? 'b' : 'a') : m[2] === 'j' ? 'i' : 'j';
  return hole(m[1], row, Number(m[3]));
}

/** Let everything settle (1 µs is far longer than any chain of 74LS delays in these tests). */
export const settle = (sim: Simulator) => sim.advance(1000);
