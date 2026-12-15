import type { Circuit } from '../../engine/circuit';
import { starterCircuit } from '../starter';
import { Kit } from './kit';
import { sap1Circuit } from './sap1';

/**
 * The template gallery: ready-made benches, smallest idea first. Every one is
 * a working circuit, and tests/templates.test.ts drives each through its job.
 */
export interface Template {
  id: string;
  level: number; // 0 = start, 1–5 as in the lessons
  title: string;
  blurb: string;
  chips: string;
  build: () => Circuit;
  /** Timing probes to show: part, pin, label. */
  probes?: Array<[string, string, string]>;
}

const W = { sig: 'green', in: 'orange', clk: 'white', bus: 'yellow', ctl: 'blue' };

const hexOf = (mem: number[]) => mem.map((b) => b.toString(16).padStart(2, '0')).join('');

/** Segment bits A–G (IO0–IO6) for the hex digits 0–F. */
export const HEX_SEGMENTS = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f, 0x77, 0x7c, 0x39, 0x5e, 0x79, 0x71];

function blank(): Circuit {
  const k = new Kit();
  k.board('b1', 'Main board', 0, 0);
  k.charger('b1');
  return k.done({
    title: 'Blank bench',
    description: 'One breadboard with the charger plugged into its top rails. The top and bottom rails are already joined at the right-hand end, so +5 V and ground reach both sides.\n\nPick a part from the left and drop it on the board to start.',
  });
}

function ledSwitch(): Circuit {
  const k = new Kit();
  const b = k.board('b1', 'Main board', 0, 0);
  k.charger(b);
  const sw = k.input('sw', 'toggle', 'SW', 0);
  k.skip(b, 8);
  k.led('d1', b, 'OUT', 'red');
  k.on('OUT', W.in, sw);
  return k.done({
    title: 'LED and switch',
    description: 'The smallest useful circuit. The switch drives its wire high (+5 V) or low (0 V). The LED lights when its anode, the long leg on top, is high and its cathode is low. The resistor below it limits the current, as it must on a real bench.\n\nFlip the switch to light the LED. Try flipping the LED round (select it, then Flip) and see why polarity matters.',
  });
}

function gateTester(): Circuit {
  const k = new Kit();
  const b = k.board('b1', 'Main board', 0, 0);
  k.charger(b);
  const a = k.input('a', 'toggle', 'A', 0);
  const bb = k.input('b', 'toggle', 'B', 1);
  k.on('A', W.in, a);
  k.on('B', W.ctl, bb);
  const gates: Array<[string, string]> = [['74LS08', 'AND'], ['74LS32', 'OR'], ['74LS00', 'NAND'], ['74LS02', 'NOR'], ['74LS86', 'XOR']];
  gates.forEach(([type, name], i) => {
    const p = k.chip(`u${i + 1}`, type, b);
    k.on('A', W.in, p['1A']);
    k.on('B', W.ctl, p['1B']);
    k.on(name, W.sig, p['1Y']);
    k.unused(p, '2A', '2B', '3A', '3B', '4A', '4B');
  });
  const inv = k.chip('u6', '74LS04', b);
  k.on('A', W.in, inv['1A']);
  k.on('NOT', W.sig, inv['1Y']);
  k.unused(inv, '2A', '3A', '4A', '5A', '6A');
  ['AND', 'OR', 'NAND', 'NOR', 'XOR', 'NOT'].forEach((n, i) => k.led(`d${i + 1}`, b, n, 'red'));
  return k.done({
    title: 'Gate tester',
    description: 'All six basic gates side by side, each fed by switches A and B. The LEDs on the right show, from left to right: AND, OR, NAND, NOR, XOR and NOT A.\n\nWork through all four combinations of A and B and write down which LEDs light. That table is each gate\'s truth table.',
  });
}

function fullAdder(): Circuit {
  const k = new Kit();
  const b = k.board('b1', 'Main board', 0, 0);
  k.charger(b);
  k.on('A', W.in, k.input('a', 'toggle', 'A', 0));
  k.on('B', W.ctl, k.input('b', 'toggle', 'B', 1));
  k.on('CIN', 'white', k.input('cin', 'toggle', 'CARRY IN', 2));
  const x = k.chip('u1', '74LS86', b);
  const n = k.chip('u2', '74LS08', b);
  const o = k.chip('u3', '74LS32', b);
  k.on('A', W.in, x['1A'], n['1A']);
  k.on('B', W.ctl, x['1B'], n['1B']);
  k.on('AXB', W.sig, x['1Y'], x['2A'], n['2A']);
  k.on('CIN', 'white', x['2B'], n['2B']);
  k.on('S', 'yellow', x['2Y']);
  k.on('AB', W.sig, n['1Y'], o['1A']);
  k.on('XC', W.sig, n['2Y'], o['1B']);
  k.on('COUT', 'yellow', o['1Y']);
  k.unused(x, '3A', '3B', '4A', '4B');
  k.unused(n, '3A', '3B', '4A', '4B');
  k.unused(o, '2A', '2B', '3A', '3B', '4A', '4B');
  k.skip(b, 4);
  k.led('d1', b, 'COUT', 'red');
  k.led('d2', b, 'S', 'green');
  return k.done({
    title: 'Half and full adder',
    description: 'One bit of binary addition. The first XOR and AND make a half adder: A XOR B is the sum bit, A AND B is the carry. A second half adder adds the carry in, and an OR combines the two carries.\n\nThe left LED is carry out, the right is the sum. With all three switches on, 1 + 1 + 1 = 11 in binary: both LEDs light.',
  });
}

function adder4(): Circuit {
  const k = new Kit();
  const b = k.board('b1', 'Main board', 0, 0);
  k.charger(b);
  k.switches('sw1', b, ['A1', 'A2', 'A3', 'A4'], W.in, 1);
  k.switches('sw2', b, ['B1', 'B2', 'B3', 'B4'], W.ctl, 5);
  k.skip(b, 1);
  const u = k.chip('u1', '74LS283', b);
  for (const i of [1, 2, 3, 4]) {
    k.on(`A${i}`, W.in, u[`A${i}`]);
    k.on(`B${i}`, W.ctl, u[`B${i}`]);
    k.on(`S${i}`, W.sig, u[`S${i}`]);
  }
  k.lo(u.C0);
  k.on('C4', 'yellow', u.C4);
  k.skip(b, 2);
  k.led('d1', b, 'C4', 'red');
  ['S4', 'S3', 'S2', 'S1'].forEach((s, i) => k.led(`d${i + 2}`, b, s, 'green'));
  return k.done({
    title: '4-bit adder',
    description: 'The left DIP switch sets A and the right one sets B, switch 1 being the lowest bit. The 74LS283 adds them in one go, the way four full adders chained by their carries would.\n\nThe LEDs show the sum, most significant on the left, with the red carry LED as a fifth bit: 1111 + 0001 = 1 0000.',
  });
}

function muxDecoder(): Circuit {
  const k = new Kit();
  const b = k.board('b1', 'Main board', 0, 0);
  k.charger(b);
  k.on('A', W.in, k.input('a', 'toggle', 'A', 0));
  k.on('B', W.ctl, k.input('b', 'toggle', 'B', 1));
  k.on('SEL', 'white', k.input('sel', 'toggle', 'SELECT', 2));
  const m = k.chip('u1', '74LS157', b);
  k.on('SEL', 'white', m.SEL);
  k.lo(m.G);
  k.on('A', W.in, m['1A']);
  k.on('B', W.ctl, m['1B']);
  k.on('Y', 'yellow', m['1Y']);
  k.unused(m, '2A', '2B', '3A', '3B', '4A', '4B');
  k.led('d1', b, 'Y', 'red');
  k.skip(b, 1);
  const d = k.chip('u2', '74LS138', b);
  k.on('A', W.in, d.A);
  k.on('B', W.ctl, d.B);
  k.on('SEL', 'white', d.C);
  k.hi(d.G1);
  k.lo(d.G2A);
  k.lo(d.G2B);
  for (let i = 0; i < 8; i++) k.on(`Y${i}`, W.sig, d[`Y${i}`]);
  k.skip(b, 1);
  k.bar('bar1', b, ['~Y7', '~Y6', '~Y5', '~Y4', '~Y3', '~Y2', '~Y1', '~Y0', null, null]);
  return k.done({
    title: 'Mux and decoder',
    description: 'Two chips that route signals. The 74LS157 multiplexer passes A to its LED when SELECT is low and B when it is high.\n\nThe 74LS138 decoder reads A, B and SELECT as a 3-bit number (A is the lowest bit) and pulls exactly one of its eight outputs low. The LED bar lights that output, Y7 on the left to Y0 on the right.',
  });
}

function srLatch(): Circuit {
  const k = new Kit();
  const b = k.board('b1', 'Main board', 0, 0);
  k.charger(b);
  k.on('S', W.in, k.input('s', 'toggle', 'SET (low)', 0, { on: true }));
  k.on('R', W.ctl, k.input('r', 'toggle', 'RESET (low)', 1, { on: false }));
  const u = k.chip('u1', '74LS00', b);
  k.on('S', W.in, u['1A']);
  k.on('R', W.ctl, u['2B']);
  k.on('Q', 'yellow', u['1Y'], u['2A']);
  k.on('QN', W.sig, u['2Y'], u['1B']);
  k.unused(u, '3A', '3B', '4A', '4B');
  k.skip(b, 4);
  k.led('d1', b, 'Q', 'green');
  k.led('d2', b, 'QN', 'red');
  return k.done({
    title: 'SR latch',
    description: 'Two NAND gates, each feeding the other: the simplest memory. The inputs are active low. Pull SET low and Q (green) turns on; pull RESET low and it turns off. With both high, the latch holds whatever it last held.\n\nIt starts with RESET low. Flip RESET high and notice that nothing changes: that is the latch remembering.',
  });
}

function divideByTwo(): Circuit {
  const k = new Kit();
  const b = k.board('b1', 'Main board', 0, 0);
  k.charger(b);
  const clk = k.module('clk', 'clock', { x: -150, y: 190 }, { hz: 1, running: true });
  const u = k.chip('u1', '74LS74', b);
  k.on('CLK', W.clk, clk, u['1CLK']);
  k.on('QN', W.sig, u['1QN'], u['1D']);
  k.on('Q', 'yellow', u['1Q']);
  k.hi(u['1PRE']);
  k.hi(u['1CLR']);
  k.hi(u['2PRE']);
  k.hi(u['2CLR']);
  k.unused(u, '2D', '2CLK');
  k.skip(b, 4);
  k.led('d1', b, 'CLK', 'yellow', W.clk);
  k.led('d2', b, 'Q', 'green');
  return k.done({
    title: 'Divide by two',
    description: 'A 74LS74 D flip-flop copies D to Q on each rising clock edge. Here D is wired to its own inverted output, so every edge flips Q. Q runs at exactly half the clock\'s speed.\n\nThe yellow LED is the clock, the green one is Q. Pause the clock and step it to watch Q change only on rising edges.',
  });
}

function sevenSegCounter(): Circuit {
  const k = new Kit();
  const b = k.board('b1', 'Main board', 0, 0);
  k.charger(b);
  const clk = k.module('clk', 'clock', { x: -150, y: 190 }, { hz: 2, running: true });
  const c = k.chip('u1', '74LS161', b);
  k.on('CLK', W.clk, clk, c.CLK);
  k.hi(c.CLR);
  k.hi(c.LOAD);
  k.hi(c.ENP);
  k.hi(c.ENT);
  k.unused(c, 'A', 'B', 'C', 'D');
  k.skip(b, 1);
  const mem = HEX_SEGMENTS.slice();
  const r = k.chip('u2', '28C16', b, { data: hexOf(mem) });
  (['QA', 'QB', 'QC', 'QD'] as const).forEach((q, i) => k.on(q, 'yellow', c[q], r[`A${i}`]));
  k.unused(r, 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'CE', 'OE');
  k.hi(r.WE);
  k.skip(b, 1);
  const s = k.chip('ds1', '7seg', b);
  const segs = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
  segs.forEach((g, i) => k.on(`SEG${g}`, W.sig, r[`IO${i}`], s[g]));
  k.lo(s.COM);
  return k.done({
    title: 'Counter on a 7-segment',
    description: 'A 74LS161 counts from 0 to 15. Its four outputs are the address of a 28C16 EEPROM, and each of the first 16 bytes holds the segment pattern for that digit, 0 to F. The EEPROM is a lookup table: binary in, picture out.\n\nSelect the EEPROM and open its editor to see the 16 bytes. Change one and that digit changes.',
  });
}

function dividerChain(): Circuit {
  const k = new Kit();
  const b = k.board('b1', 'Main board', 0, 0);
  k.charger(b);
  const clk = k.module('clk', 'clock', { x: -150, y: 190 }, { hz: 8, running: true });
  const cs = [1, 2, 3].map((i) => k.chip(`u${i}`, '74LS161', b));
  cs.forEach((c, i) => {
    k.on('CLK', W.clk, c.CLK);
    k.hi(c.CLR);
    k.hi(c.LOAD);
    k.unused(c, 'A', 'B', 'C', 'D');
    if (i === 0) {
      k.hi(c.ENP);
      k.hi(c.ENT);
    } else k.on(`RCO${i}`, W.ctl, cs[i - 1].RCO, c.ENP, c.ENT);
    (['QA', 'QB', 'QC', 'QD'] as const).forEach((q, j) => k.on(`Q${i * 4 + j}`, 'yellow', c[q]));
  });
  k.on('CLK', W.clk, clk);
  k.skip(b, 1);
  k.bar('bar1', b, ['Q9', 'Q8', 'Q7', 'Q6', 'Q5', 'Q4', 'Q3', 'Q2', 'Q1', 'Q0']);
  return k.done({
    title: 'Clock divider chain',
    description: 'Three 74LS161 counters share one clock. Each chip\'s ripple carry out (RCO) goes high on its count of 15 and enables the next chip, so together they count to 4095 in step with the clock.\n\nThe bar shows the lowest ten bits, bit 0 on the right. Each LED blinks half as fast as the one to its right: a chain of divide-by-two stages.',
  });
}

function registerBusBuild(): Circuit {
  const k = new Kit();
  const b = k.board('b1', 'Main board', 0, 0);
  k.charger(b);
  k.on('SWOUT', W.ctl, k.input('swout', 'toggle', 'SW OUT', 0, { on: true }));
  k.on('AIN', W.ctl, k.input('ain', 'toggle', 'A IN', 1, { on: true }));
  k.on('AOUT', W.ctl, k.input('aout', 'toggle', 'A OUT', 2, { on: true }));
  k.on('BIN', W.ctl, k.input('bin', 'toggle', 'B IN', 3, { on: true }));
  k.on('BOUT', W.ctl, k.input('bout', 'toggle', 'B OUT', 4, { on: true }));
  k.on('CLK', W.clk, k.input('clk', 'button', 'CLOCK', 5));
  k.switches('sw1', b, ['D1', 'D2', 'D3', 'D4'], W.in, 1);
  const t = k.chip('u1', '74LS245', b);
  k.hi(t.DIR);
  k.on('SWOUT', W.ctl, t.OE);
  for (const i of [1, 2, 3, 4]) {
    k.on(`D${i}`, W.in, t[`A${i}`]);
    k.on(`BUS${i}`, W.bus, t[`B${i}`]);
    k.pull(`r${10 + i}`, t[`B${i}`]); // the bus reads 0 when nothing drives it
  }
  k.unused(t, 'A5', 'A6', 'A7', 'A8');
  const regs: Array<[string, string, string]> = [['u2', 'AIN', 'AOUT'], ['u3', 'BIN', 'BOUT']];
  for (const [id, inn, out] of regs) {
    const r = k.chip(id, '74LS173', b);
    k.on('CLK', W.clk, r.CLK);
    k.lo(r.CLR);
    k.on(inn, W.ctl, r.G1, r.G2);
    k.on(out, W.ctl, r.M, r.N);
    for (const i of [1, 2, 3, 4]) k.on(`BUS${i}`, W.bus, r[`${i}D`], r[`${i}Q`]);
  }
  k.skip(b, 1);
  k.bar('bar1', b, ['BUS4', 'BUS3', 'BUS2', 'BUS1', null, null, null, null, null, null]);
  return k.done({
    title: 'Register and bus',
    description: 'Three things share one 4-bit bus: the DIP switches (through a 74LS245 buffer) and two 74LS173 registers, A and B. The LED bar shows the bus, bit 4 on the left. Only one thing may drive the bus at a time.\n\nAll the control switches are active low: LOW means on. To copy the switches into A: set the DIP switches, flip SW OUT and A IN low, press CLOCK, then flip them back high. To show A on the bus, flip A OUT low. Try moving a value from A to B.',
  });
}

function alu(): Circuit {
  const k = new Kit();
  const b = k.board('b1', 'Main board', 0, 0);
  k.charger(b);
  k.on('SUB', 'white', k.input('sub', 'toggle', 'SUBTRACT', 0));
  k.switches('sw1', b, ['A1', 'A2', 'A3', 'A4'], W.in, 1);
  k.switches('sw2', b, ['B1', 'B2', 'B3', 'B4'], W.ctl, 5);
  const x = k.chip('u1', '74LS86', b);
  const u = k.chip('u2', '74LS283', b);
  for (const i of [1, 2, 3, 4]) {
    k.on(`B${i}`, W.ctl, x[`${i}A`]);
    k.on('SUB', 'white', x[`${i}B`]);
    k.on(`X${i}`, W.ctl, x[`${i}Y`], u[`B${i}`]);
    k.on(`A${i}`, W.in, u[`A${i}`]);
    k.on(`S${i}`, W.sig, u[`S${i}`]);
  }
  k.on('SUB', 'white', u.C0);
  k.on('C4', 'yellow', u.C4);
  k.skip(b, 1);
  k.bar('bar1', b, ['C4', null, 'S4', 'S3', 'S2', 'S1', null, null, null, null]);
  return k.done({
    title: 'ALU',
    description: 'An arithmetic unit that adds or subtracts. A is the left DIP switch and B the right, switch 1 the lowest bit. With SUBTRACT low, the 74LS283 adds A + B. With it high, the XOR gates invert every bit of B and the carry in adds 1: that is A + (−B) in two\'s complement, which is A − B.\n\nThe bar shows the carry on the far left, then the 4-bit result. When subtracting, a lit carry means no borrow (A was at least B).',
  });
}

function ram(): Circuit {
  const k = new Kit();
  const b = k.board('b1', 'Main board', 0, 0);
  k.charger(b);
  k.on('WRITE', 'white', k.input('wr', 'button', 'WRITE', 0));
  k.switches('sw1', b, ['AD0', 'AD1', 'AD2', 'AD3'], W.in, 1);
  k.switches('sw2', b, ['DI1', 'DI2', 'DI3', 'DI4'], W.ctl, 5);
  const inv = k.chip('u1', '74LS04', b);
  k.on('WRITE', 'white', inv['1A']);
  k.on('WEN', 'white', inv['1Y']);
  k.unused(inv, '2A', '3A', '4A', '5A', '6A');
  const m = k.chip('u2', '74LS189', b);
  for (const i of [0, 1, 2, 3]) k.on(`AD${i}`, W.in, m[`A${i}`]);
  for (const i of [1, 2, 3, 4]) {
    k.on(`DI${i}`, W.ctl, m[`D${i}`]);
    k.on(`Q${i}`, W.sig, m[`Q${i}`]);
  }
  k.lo(m.CS);
  k.on('WEN', 'white', m.WE);
  k.skip(b, 1);
  k.bar('bar1', b, ['~Q4', '~Q3', '~Q2', '~Q1', null, null, null, null, null, null]);
  return k.done({
    title: 'RAM',
    description: 'Sixteen 4-bit words in a 74LS189. The left DIP switch picks an address (0 to 15) and the right one sets the data. Press WRITE to store the data at that address. The inverter turns the button into the active-low write pulse the chip wants.\n\nThe bar shows the word stored at the current address. The 189 outputs each bit inverted, so the bar\'s LEDs are wired to light on a low output. Write a few words, then step through the addresses to read them back.',
  });
}

export const TEMPLATES: Template[] = [
  { id: 'blank', level: 0, title: 'Blank bench', blurb: 'A board with the charger on its rails', chips: '', build: blank },
  { id: 'led', level: 1, title: 'LED and switch', blurb: 'A switch lights an LED through a resistor', chips: '', build: ledSwitch },
  { id: 'gates', level: 1, title: 'Gate tester', blurb: 'All six basic gates, side by side', chips: '00 02 04 08 32 86', build: gateTester },
  { id: 'adder1', level: 2, title: 'Half and full adder', blurb: 'One bit of addition from gates', chips: '08 32 86', build: fullAdder },
  { id: 'adder4', level: 2, title: '4-bit adder', blurb: 'Two DIP switches added by a 283', chips: '283', build: adder4 },
  { id: 'mux', level: 2, title: 'Mux and decoder', blurb: 'Pick one input; light one of eight', chips: '138 157', build: muxDecoder },
  { id: 'latch', level: 3, title: 'SR latch', blurb: 'Two NANDs that remember a bit', chips: '00', build: srLatch },
  { id: 'div2', level: 3, title: 'Divide by two', blurb: 'A D flip-flop toggling on the clock', chips: '74', build: divideByTwo, probes: [['clk', 'OUT', 'CLK'], ['u1', '1Q', 'Q']] },
  { id: 'counter', level: 3, title: '4-bit counter', blurb: 'A 161 counting on four LEDs', chips: '161', build: starterCircuit, probes: [['clk', 'OUT', 'CLK'], ['u1', 'QA', 'QA'], ['u1', 'QB', 'QB'], ['u1', 'QC', 'QC'], ['u1', 'QD', 'QD']] },
  { id: 'seg', level: 3, title: 'Counter on a 7-segment', blurb: 'An EEPROM turns binary into a digit', chips: '161 28C16', build: sevenSegCounter, probes: [['clk', 'OUT', 'CLK'], ['u1', 'QA', 'QA'], ['u1', 'QB', 'QB'], ['u1', 'QC', 'QC'], ['u1', 'QD', 'QD']] },
  { id: 'chain', level: 3, title: 'Clock divider chain', blurb: 'Three 161s chained by their carry', chips: '161', build: dividerChain, probes: [['clk', 'OUT', 'CLK'], ['u1', 'QA', 'Q0'], ['u1', 'QD', 'Q3'], ['u1', 'RCO', 'RCO1'], ['u2', 'QA', 'Q4']] },
  { id: 'bus', level: 4, title: 'Register and bus', blurb: 'Two registers share one bus', chips: '173 245', build: registerBusBuild, probes: [['clk', 'OUT', 'CLK'], ['u2', 'G1', 'A IN'], ['u2', 'M', 'A OUT']] },
  { id: 'alu', level: 4, title: 'ALU', blurb: 'Add and subtract with a carry flag', chips: '86 283', build: alu },
  { id: 'ram', level: 4, title: 'RAM', blurb: 'Write and read 16 words by hand', chips: '04 189', build: ram, probes: [['wr', 'OUT', 'WRITE'], ['u2', 'WE', 'WE']] },
  { id: 'sap1', level: 5, title: 'SAP-1 computer', blurb: 'The whole 8-bit computer, running', chips: 'all of them', build: () => sap1Circuit() },
];

export const LEVELS = ['Start', 'First circuits', 'Combining gates', 'Memory and time', 'Building blocks', 'A computer'];
