import { railHole } from '../board/breadboard';
import { placeDip } from '../board/place';
import type { Circuit, PartInstance, Wire } from '../engine/circuit';
import { ls161 } from '../parts/chips74';

/**
 * The engine preview's circuit, built the way a person would on the bench:
 * charger on the top rails, a 74LS161 straddling the channel at column 10,
 * the clock module into CLK, and an LED plus resistor on each output.
 */
export function counterDemo(): Circuit {
  const chip = placeDip('u1', ls161, 'b1', 10);
  const p = chip.pins;
  const up = (h: string) => h.replace(/\.([a-j])/, (_, r: string) => `.${r <= 'e' ? 'a' : 'j'}`);
  const parts: PartInstance[] = [
    { id: 'psu', type: 'charger', pins: { '+': railHole('b1', 'T+', 1), '-': railHole('b1', 'T-', 1) }, props: { plugged: true } },
    { id: 'clk', type: 'clock', pins: { OUT: 'b1.a3' }, props: { hz: 2, running: true } },
    chip,
  ];
  const wires: Wire[] = [
    { id: 'vcc', a: up(p.VCC), b: railHole('b1', 'T+', 12) },
    { id: 'gnd', a: up(p.GND), b: railHole('b1', 'T-', 14) },
    { id: 'clkw', a: 'b1.b3', b: up(p.CLK) },
    ...['CLR', 'LOAD', 'ENP', 'ENT'].map((n) => ({ id: `hi-${n}`, a: up(p[n]), b: railHole('b1', 'T+', 20) })),
    // Unused load inputs tied low, as you would on the bench, so nothing floats.
    ...['A', 'B', 'C', 'D'].map((n) => ({ id: `lo-${n}`, a: up(p[n]), b: railHole('b1', 'T-', 20) })),
  ];
  // Outputs QA..QD each feed an LED; each LED's cathode goes through a resistor to ground.
  ['QA', 'QB', 'QC', 'QD'].forEach((q, i) => {
    const col = 40 + i * 4;
    wires.push({ id: `led-${q}`, a: up(p[q]), b: `b1.a${col}` });
    parts.push({ id: `led${i}`, type: 'led', pins: { A: `b1.b${col}`, K: `b1.b${col + 1}` } });
    parts.push({ id: `r${i}`, type: 'resistor', pins: { '1': `b1.c${col + 1}`, '2': railHole('b1', 'T-', 30 + i) } });
  });
  return { boards: [{ id: 'b1', name: 'Board 1' }], parts, wires };
}
