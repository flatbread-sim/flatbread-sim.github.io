import { RAIL_POSITIONS, railHole, type Rail } from '../board/breadboard';
import { placeDip } from '../board/place';
import type { Circuit, PartInstance, Wire } from '../engine/circuit';
import { ls161 } from '../parts/chips74';
import { colX, railX } from './board/geometry';

/** The rail hole closest to a column, for short, tidy power jumpers. */
export function railNearFree(board: string, rail: Rail, col: number, used?: Set<string>): string {
  let best: string | null = null;
  let bestD = Infinity;
  for (let p = 1; p <= RAIL_POSITIONS; p++) {
    const h = railHole(board, rail, p);
    const d = Math.abs(railX(p) - colX(col));
    if (d < bestD && !used?.has(h)) {
      best = h;
      bestD = d;
    }
  }
  used?.add(best!);
  return best!;
}

/**
 * What a new visitor sees: the charger on the rails, the clock module into a
 * 74LS161, and its four outputs lighting LEDs through resistors to ground.
 */
export function starterCircuit(): Circuit {
  const b = 'b1';
  const chip = placeDip('u1', ls161, b, 7);
  const parts: PartInstance[] = [
    { id: 'psu', type: 'charger', pins: { '+': railHole(b, 'T+', 1), '-': railHole(b, 'T-', 1) }, props: { plugged: true, pos: { x: -128, y: 4 } } },
    { id: 'clk', type: 'clock', pins: { OUT: 'clk.OUT' }, props: { hz: 2, running: true, pos: { x: -128, y: 232 } } },
    chip,
  ];
  let n = 0;
  const used = new Set<string>([railHole(b, 'T+', 1), railHole(b, 'T-', 1), railHole(b, 'T+', 50), railHole(b, 'B+', 50), railHole(b, 'T-', 49), railHole(b, 'B-', 49)]);
  const railNear = (bb: string, rail: Rail, col: number) => railNearFree(bb, rail, col, used);
  const wires: Wire[] = [];
  const w = (a: string, bb: string, color: string) => wires.push({ id: `s${++n}`, a, b: bb, color });

  w(`${b}.j7`, railNear(b, 'T+', 7), 'red'); // VCC
  w(`${b}.a14`, railNear(b, 'B-', 14), 'black'); // GND
  w(`${b}.a7`, railNear(b, 'B+', 6), 'red'); // CLR high
  w(`${b}.a13`, railNear(b, 'B+', 12), 'red'); // ENP high
  for (const c of [9, 10, 11, 12]) w(`${b}.a${c}`, railNear(b, 'B-', c), 'black'); // A–D low
  w(`${b}.j14`, railNear(b, 'T+', 15), 'red'); // LOAD high
  w(`${b}.j13`, railNear(b, 'T+', 12), 'red'); // ENT high
  w('clk.OUT', `${b}.b8`, 'white'); // clock into CLK

  // QD QC QB QA (f12..f9) to four LEDs, most significant on the left. Each LED
  // straddles the channel (anode up top), with its resistor down to ground.
  [12, 11, 10, 9].forEach((qCol, i) => {
    const col = 40 + i * 3;
    w(`${b}.h${qCol}`, `${b}.h${col}`, 'yellow');
    parts.push({ id: `d${i + 1}`, type: 'led', pins: { A: `${b}.f${col}`, K: `${b}.e${col}` }, props: { color: 'green' } });
    parts.push({ id: `r${i + 1}`, type: 'resistor', pins: { '1': `${b}.b${col}`, '2': railNear(b, 'B-', col) } });
  });

  w(railHole(b, 'T+', 50), railHole(b, 'B+', 50), 'red');
  w(railHole(b, 'T-', 49), railHole(b, 'B-', 49), 'black');
  return {
    boards: [{ id: b, name: 'Main board' }],
    parts,
    wires,
    info: {
      title: '4-bit counter',
      description:
        "A 74LS161 counts the clock module's pulses and shows the count in binary on four LEDs, most significant on the left. It rolls over from 15 to 0.\n\nChange the speed in the top bar, or pause the clock and step it one pulse at a time. Hover a wire or hole to see everything joined to it.",
    },
  };
}
