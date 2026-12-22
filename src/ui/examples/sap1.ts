import { BUS_RAILS, hole, TABS, railHole, type HoleId } from '../../board/breadboard';
import type { Circuit } from '../../engine/circuit';
import { Kit } from './kit';

/**
 * A complete SAP-1, the 8-bit breadboard computer, built from the same parts
 * a visitor would use: 74LS chips on real breadboards, every connection a
 * jumper wire through a real hole. Layout follows the classic build: clock,
 * PC, MAR and RAM, instruction register, A and B registers, ALU with flags,
 * output register with decimal display, and microcoded control logic.
 *
 * Instruction set (opcode in the high nibble, address or value in the low):
 *   0 NOP  1 LDA a  2 ADD a  3 SUB a  4 STA a  5 LDI n  6 JMP a  7 JC a
 *   8 JZ a  E OUT  F HLT
 */

// ------------------------------------------------------------------ microcode

const HLT = 1 << 15, MI = 1 << 14, RI = 1 << 13, RO = 1 << 12, IO = 1 << 11, II = 1 << 10, AI = 1 << 9, AO = 1 << 8;
const EO = 1 << 7, SU = 1 << 6, BI = 1 << 5, OI = 1 << 4, CE = 1 << 3, CO = 1 << 2, J = 1 << 1, FI = 1 << 0;
/** Signals whose chip pins are active low. The EEPROMs store them inverted, so an idle word has them high. */
const ACTIVE_LOW = MI | RO | IO | II | AI | AO | EO | BI | CO | J | FI;

export const SAP1_SIGNALS = ['HLT', 'MI', 'RI', 'RO', 'IO', 'II', 'AI', 'AO', 'EO', 'SU', 'BI', 'OI', 'CE', 'CO', 'J', 'FI'];

const FETCH = [MI | CO, RO | II | CE];
const OPS: Record<number, number[]> = {
  0x0: [],
  0x1: [IO | MI, RO | AI],
  0x2: [IO | MI, RO | BI, EO | AI | FI],
  0x3: [IO | MI, RO | BI, EO | AI | SU | FI],
  0x4: [IO | MI, AO | RI],
  0x5: [IO | AI],
  0x6: [IO | J],
  0x7: [], // JC: filled in per flag below
  0x8: [], // JZ
  0xe: [AO | OI],
  0xf: [HLT],
};

/** Control word for an instruction at a step, given the carry and zero flags. */
export function controlWord(op: number, step: number, cf: boolean, zf: boolean): number {
  let steps = OPS[op] ?? [];
  if (op === 0x7 && cf) steps = [IO | J];
  if (op === 0x8 && zf) steps = [IO | J];
  const word = [...FETCH, ...steps][step] ?? 0;
  return word ^ ACTIVE_LOW;
}

/**
 * Both control EEPROMs hold the same image. Address: A0–A2 step, A3–A6
 * opcode, A7 which byte (0 = left chip, high byte), A8 carry, A9 zero.
 */
export function microcodeImage(): number[] {
  const mem = new Array<number>(2048).fill(0xff);
  for (let addr = 0; addr < 1024; addr++) {
    const step = addr & 7;
    const op = (addr >> 3) & 15;
    const right = (addr >> 7) & 1;
    const w = controlWord(op, step, ((addr >> 8) & 1) === 1, ((addr >> 9) & 1) === 1);
    mem[addr] = right ? w & 0xff : w >> 8;
  }
  return mem;
}

/** Segment bits for IO0–IO6 = A–G. */
const DIGITS = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f];

/** One display EEPROM per digit: address = the 8-bit output value. Leading zeros stay dark. */
export function digitImage(place: 0 | 1 | 2): number[] {
  const mem = new Array<number>(2048).fill(0xff);
  for (let v = 0; v < 256; v++) {
    const d = Math.floor(v / 10 ** place) % 10;
    const blank = place > 0 && v < 10 ** place;
    mem[v] = blank ? 0 : DIGITS[d];
  }
  return mem;
}

const hex = (mem: number[]) => {
  let end = mem.length;
  while (end > 0 && mem[end - 1] === 0xff) end--;
  return mem.slice(0, end).map((b) => b.toString(16).padStart(2, '0')).join('');
};

/** Programs, 16 bytes each. */
export const SAP1_PROGRAMS: Record<string, { title: string; bytes: number[] }> = {
  add: { title: '28 + 14 = 42', bytes: [0x1e, 0x2f, 0xe0, 0xf0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 28, 14] },
  // Count up by 3 to 255, then back down to 0, forever (carry and zero flags).
  count: { title: 'Count up and down by 3', bytes: [0xe0, 0x2f, 0x74, 0x60, 0x3f, 0xe0, 0x80, 0x64, 0, 0, 0, 0, 0, 0, 0, 3] },
  // Multiply 7 × 6 by repeated addition, then OUT and HLT.
  multiply: {
    title: '7 × 6 = 42',
    bytes: [0x1e, 0x3c, 0x76, 0x1d, 0xe0, 0xf0, 0x4e, 0x1d, 0x2f, 0x4d, 0x60, 0, 1, 0, 6, 7],
  },
  // 100 − 58: SUB sets the borrow through the ALU's subtract line.
  subtract: { title: '100 − 58 = 42', bytes: [0x1e, 0x3f, 0xe0, 0xf0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 100, 58] },
  // Count down from 10, show 0 and halt: JZ catches the zero flag.
  countdown: { title: 'Count down from 10', bytes: [0x5a, 0xe0, 0x3f, 0x85, 0x61, 0xe0, 0xf0, 0, 0, 0, 0, 0, 0, 0, 0, 1] },
  // Fibonacci: x and y in 13 and 14, shown up to 144; when the next sum overflows, JC starts again.
  fibonacci: { title: 'Fibonacci, forever', bytes: [0x51, 0x4e, 0x50, 0xe0, 0x2e, 0x4f, 0x1e, 0x4d, 0x1f, 0x4e, 0x1d, 0x70, 0x63, 0, 0, 0] },
};

/** The instruction set by opcode, for the program editor. `arg` is false where the low nibble is unused. */
export const SAP1_OPS: Record<number, { name: string; arg: boolean }> = {
  0x0: { name: 'NOP', arg: false },
  0x1: { name: 'LDA', arg: true },
  0x2: { name: 'ADD', arg: true },
  0x3: { name: 'SUB', arg: true },
  0x4: { name: 'STA', arg: true },
  0x5: { name: 'LDI', arg: true },
  0x6: { name: 'JMP', arg: true },
  0x7: { name: 'JC', arg: true },
  0x8: { name: 'JZ', arg: true },
  0xe: { name: 'OUT', arg: false },
  0xf: { name: 'HLT', arg: false },
};

/** The 16 program bytes held in a SAP-1 bench's RAM chips (u7 low nibbles, u8 high), or null if this is not one. */
export function sap1Program(c: Circuit): number[] | null {
  const lo = c.parts.find((p) => p.id === 'u7' && p.type === '74LS189');
  const hi = c.parts.find((p) => p.id === 'u8' && p.type === '74LS189');
  if (!lo || !hi || !c.info?.title.startsWith('SAP-1')) return null;
  const nib = (v: unknown, i: number) => (typeof v === 'string' ? parseInt(v[i] ?? '0', 16) || 0 : 0);
  return Array.from({ length: 16 }, (_, i) => (nib(hi.props?.preload, i) << 4) | nib(lo.props?.preload, i));
}

/** The same bench with these 16 bytes as its RAM's power-up contents. */
export function withSap1Program(c: Circuit, bytes: number[]): Circuit {
  return {
    ...c,
    parts: c.parts.map((p) =>
      p.id === 'u7' || p.id === 'u8' ? { ...p, props: { ...(p.props ?? {}), preload: nibbles(bytes, p.id === 'u8') } } : p,
    ),
  };
}

const SAP1_INFO = {
  title: 'SAP-1 computer',
  description: [
    'The classic 8-bit breadboard computer, built only from 74LS chips, two EEPROMs of microcode and jumper wires. It starts with a program that counts up by 3 past 255 (the carry flag), then back down to 0 (the zero flag), forever. Pick another, or write your own, under Program below.',
    'Left column, top to bottom: clock and programming switches, memory address register and 16 bytes of RAM, RAM output and instruction register, control logic. Down the middle: the 8-bit bus, two rail strips joined end to end (rail 7 on the left, rail 0 on the right). Right column: program counter and A register, ALU with zero detect, B register with flags and the display, output register with its digit decoders.',
    'Bottom row: LEDs for the control word (HLT MI RI RO IO II AI AO, then EO SU BI OI CE CO J FI), MAR and RAM on the left; PC, ALU (with carry and zero), B and the flags on the right. The bus has a red LED for each bit at the top of the strip, with a resistor from its end tab to ground on the nearest board, as on Ben Eater’s build; the opcode, step and A register have LEDs beside their chips. A lit LED is a 1, or a control signal switched on.',
    'Each instruction takes five clock steps: two to fetch, up to three to execute. Watch them on the step LEDs or the T0–T2 traces below.',
    'Instructions (high nibble): 1 LDA, 2 ADD, 3 SUB, 4 STA, 5 LDI, 6 JMP, 7 JC, 8 JZ, E OUT, F HLT. Edit the bytes under Program and press Load and run, or key them in like the real thing: turn on PROG, set an address and a byte on the DIP switches and press WRITE.',
  ].join('\n\n'),
};

const BUS = 'yellow';
const CTRL = 'blue';
const DATA = 'green';
const CLOCK = 'white';
const MISC = 'orange';

/** Split 16 program bytes into the two RAM chips' nibbles, as hex for their preload. */
const nibbles = (bytes: number[], high: boolean) => bytes.map((b) => ((high ? b >> 4 : b) & 15).toString(16)).join('');

export function sap1Circuit(program: number[] = SAP1_PROGRAMS.count.bytes): Circuit {
  const k = new Kit();
  const W = 1176; // room between the columns for the bus
  const H = 360;
  const L1 = k.board('clk', 'Clock & programming', 0, 0);
  const L2 = k.board('ram', 'MAR & RAM', 0, H);
  const L3 = k.board('ir', 'RAM out & IR', 0, 2 * H);
  const L4 = k.board('ctl', 'Control logic', 0, 3 * H);
  const R1 = k.board('pc', 'PC & A register', W, 0);
  const R2 = k.board('alu', 'ALU & zero flag', W, H);
  const R3 = k.board('bfl', 'B, flags & display', W, 2 * H);
  const R4 = k.board('out', 'Output', W, 3 * H);
  const L5 = k.board('leds1', 'Control word & RAM LEDs', 0, 4 * H);
  const R5 = k.board('leds2', 'PC, ALU, B & flags LEDs', W, 4 * H);
  // The bus: two rail strips stood on end between the columns, joined end to end, as on Ben Eater's build.
  const S1 = k.railStrip('bus1', 'Bus (top)', 990, 0);
  const S2 = k.railStrip('bus2', 'Bus (bottom)', 990, 980);
  k.joinStrips(S1, S2, BUS);
  // A red LED on each bus bit at the very top, as on Ben's build: from its rail into the
  // rail's end tab, then a resistor from the tab to ground on the nearest board
  // (bits 7–4 to the left column's top board, 3–0 to the right's).
  for (let b = 0; b < 8; b++) {
    const a = railHole(S1, BUS_RAILS[b], 1);
    const kk = railHole(S1, TABS[b], 1);
    const r = railHole(S1, TABS[b], 2);
    k.claim(a, kk, r);
    k.parts.push({ id: `led_bus${b}`, type: 'led', pins: { A: a, K: kk }, props: { color: 'red' } });
    k.parts.push({ id: `rbus${b}`, type: 'resistor', pins: { '1': r, '2': b >= 4 ? k.rail(L1, 'T-', 63) : k.rail(R1, 'T-', 1) } });
  }
  k.parts.push({ id: 'psu', type: 'charger', pins: { '+': railHole(L1, 'T+', 1), '-': railHole(L1, 'T-', 1) }, props: { plugged: true, pos: { x: -128, y: 4 } } });
  k.claim(railHole(L1, 'T+', 1), railHole(L1, 'T-', 1));
  k.feed(L1, L2);
  k.feed(L2, L3);
  k.feed(L3, L4);
  k.feed(L1, R1);
  k.feed(R1, R2);
  k.feed(R2, R3);
  k.feed(R3, R4);
  k.feed(L4, L5);

  k.feed(R4, R5);

  for (let b = 0; b < 8; b++) k.busNet(`BUS${b}`, b, [S1, S2], BUS);
  const bus = (bit: number, ...ends: HoleId[]) => k.on(`BUS${bit}`, BUS, ...ends);
  const sig = (name: string, ...ends: HoleId[]) => k.on(name, CTRL, ...ends);

  // ---- clock, reset and programming inputs (left, board 1)
  const clkMod = k.module('clock', 'clock', { x: -150, y: 110 }, { hz: 32, running: true });
  const rst = k.module('reset', 'toggle', { x: -150, y: 190 }, { on: false });
  const prog = k.module('prog', 'toggle', { x: -150, y: 250 }, { on: false });
  const wr = k.module('write', 'button', { x: -150, y: 310 }, {});

  const ck04 = k.chip('u1', '74LS04', L1); // 1: ~HLT, 2: ~CLK, 3: ~RST, 4: ~WRITE
  const ck08 = k.chip('u2', '74LS08', L1); // 1: CLK = clock & ~HLT, 2: OUT clock = CLK & OI, 3: step clear
  const we00 = k.chip('u3', '74LS00', L1); // 1: run-mode WE = ~(CLK & RI)
  sig('HLT', ck04['1A']);
  k.on('nHLT', CLOCK, ck04['1Y'], ck08['1B']);
  k.on('CLKMOD', CLOCK, clkMod, ck08['1A']);
  k.on('CLK', CLOCK, ck08['1Y'], ck04['2A'], ck08['2A'], we00['1A']);
  k.on('nCLK', CLOCK, ck04['2Y']);
  sig('OI', ck08['2B']);
  k.on('OUTCLK', CLOCK, ck08['2Y']);
  k.on('RST', MISC, rst, ck04['3A']);
  k.on('nRST', MISC, ck04['3Y'], ck08['3A']);
  k.on('WRITE', MISC, wr, ck04['4A']);
  k.on('nWRITE', MISC, ck04['4Y']);
  sig('RI', we00['1B']);
  k.on('RUNWE', CTRL, we00['1Y']);
  for (const n of ['5A', '6A']) k.lo(ck04[n]);
  for (const n of ['4A', '4B']) k.lo(ck08[n]);
  for (const n of ['2A', '2B', '3A', '3B', '4A', '4B']) k.lo(we00[n]);
  k.on('PROG', MISC, prog);

  // Address and data switches for keying in a program, pulled down when open.
  k.skip(L1, 2);
  const da = k.chip('sw1', 'dip4', L1, { on: [false, false, false, false] });
  k.skip(L1, 1);
  const dd = k.chip('sw2', 'dip8', L1, { on: new Array(8).fill(false) });
  for (let i = 1; i <= 4; i++) {
    k.hi(da[String(i)]);
    k.pull(`ra${i}`, da[String(9 - i)]);
    k.on(`SWA${i - 1}`, DATA, da[String(9 - i)]);
  }
  for (let i = 1; i <= 8; i++) {
    k.hi(dd[String(i)]);
    k.pull(`rd${i}`, dd[String(17 - i)]);
    k.on(`SWD${i - 1}`, DATA, dd[String(17 - i)]);
  }

  // ---- MAR and RAM (left, board 2)
  const mar = k.chip('u4', '74LS173', L2);
  const amux = k.chip('u5', '74LS157', L2);
  const wmux = k.chip('u6', '74LS157', L2);
  const ramLo = k.chip('u7', '74LS189', L2, { preload: nibbles(program, false) });
  const ramHi = k.chip('u8', '74LS189', L2, { preload: nibbles(program, true) });
  const dmuxLo = k.chip('u9', '74LS157', L2);
  const dmuxHi = k.chip('u10', '74LS157', L2);
  k.lo(mar.M);
  k.lo(mar.N);
  sig('MI', mar.G1, mar.G2);
  k.on('CLK', CLOCK, mar.CLK);
  k.on('RST', MISC, mar.CLR);
  const muxIn = ['1', '2', '3', '4'];
  for (let b = 0; b < 4; b++) {
    bus(b, mar[`${b + 1}D`]);
    k.on(`MAR${b}`, DATA, mar[`${b + 1}Q`], amux[`${muxIn[b]}A`]);
    k.on(`SWA${b}`, DATA, amux[`${muxIn[b]}B`]);
    k.on(`ADDR${b}`, DATA, amux[`${muxIn[b]}Y`], ramLo[`A${b}`], ramHi[`A${b}`]);
  }
  for (const m of [amux, wmux, dmuxLo, dmuxHi]) {
    k.on('PROG', MISC, m.SEL);
    k.lo(m.G);
  }
  k.on('RUNWE', CTRL, wmux['1A']);
  k.on('nWRITE', MISC, wmux['1B']);
  k.on('RAMWE', CTRL, wmux['1Y'], ramLo.WE, ramHi.WE);
  for (const n of ['2A', '2B', '3A', '3B', '4A', '4B']) k.lo(wmux[n]);
  k.lo(ramLo.CS);
  k.lo(ramHi.CS);
  for (let b = 0; b < 4; b++) {
    bus(b, dmuxLo[`${muxIn[b]}A`]);
    bus(b + 4, dmuxHi[`${muxIn[b]}A`]);
    k.on(`SWD${b}`, DATA, dmuxLo[`${muxIn[b]}B`]);
    k.on(`SWD${b + 4}`, DATA, dmuxHi[`${muxIn[b]}B`]);
    k.on(`RIN${b}`, DATA, dmuxLo[`${muxIn[b]}Y`], ramLo[`D${b + 1}`]);
    k.on(`RIN${b + 4}`, DATA, dmuxHi[`${muxIn[b]}Y`], ramHi[`D${b + 1}`]);
    k.on(`RQ${b}`, DATA, ramLo[`Q${b + 1}`]);
    k.on(`RQ${b + 4}`, DATA, ramHi[`Q${b + 1}`]);
  }

  // ---- RAM output and instruction register (left, board 3)
  const inv1 = k.chip('u11', '74LS04', L3);
  const inv2 = k.chip('u12', '74LS04', L3);
  const ramOut = k.chip('u13', '74LS245', L3);
  const irLo = k.chip('u14', '74LS173', L3);
  const irHi = k.chip('u15', '74LS173', L3);
  // The 74LS189 inverts its outputs; six plus two inverters put them right again.
  const invs = [...[1, 2, 3, 4, 5, 6].map((n) => [inv1, n] as const), [inv2, 1] as const, [inv2, 2] as const];
  invs.forEach(([chip, n], b) => {
    k.on(`RQ${b}`, DATA, chip[`${n}A`]);
    k.on(`RD${b}`, DATA, chip[`${n}Y`], ramOut[`A${b + 1}`]);
  });
  for (const n of ['3A', '4A', '5A', '6A']) k.lo(inv2[n]);
  k.hi(ramOut.DIR);
  sig('RO', ramOut.OE);
  for (let b = 0; b < 8; b++) bus(b, ramOut[`B${b + 1}`]);
  for (const [r, base] of [[irLo, 0], [irHi, 4]] as const) {
    sig('II', r.G1, r.G2);
    k.on('CLK', CLOCK, r.CLK);
    k.on('RST', MISC, r.CLR);
    for (let b = 0; b < 4; b++) bus(base + b, r[`${b + 1}D`]);
  }
  sig('IO', irLo.M, irLo.N); // the low nibble (address or value) goes back onto the bus
  for (let b = 0; b < 4; b++) bus(b, irLo[`${b + 1}Q`]);
  k.lo(irHi.M);
  k.lo(irHi.N);
  for (let b = 0; b < 4; b++) k.on(`OP${b}`, DATA, irHi[`${b + 1}Q`]);

  // ---- control logic (left, board 4)
  const step = k.chip('u16', '74LS161', L4);
  const dec = k.chip('u17', '74LS138', L4);
  const romL = k.chip('u18', '28C16', L4, { data: hex(microcodeImage()) });
  const romR = k.chip('u19', '28C16', L4, { data: hex(microcodeImage()) });
  k.on('nCLK', CLOCK, step.CLK);
  k.hi(step.ENP);
  k.hi(step.ENT);
  k.hi(step.LOAD);
  for (const n of ['A', 'B', 'C', 'D']) k.lo(step[n]);
  k.on('STEPCLR', MISC, step.CLR, ck08['3Y']);
  k.on('T5', MISC, dec.Y5, ck08['3B']); // T5 resets the step counter: five steps per instruction
  k.hi(dec.G1);
  k.lo(dec.G2A);
  k.lo(dec.G2B);
  ['QA', 'QB', 'QC'].forEach((q, b) => k.on(`T${b}`, DATA, step[q], dec['ABC'[b]], romL[`A${b}`], romR[`A${b}`]));
  for (let b = 0; b < 4; b++) k.on(`OP${b}`, DATA, romL[`A${b + 3}`], romR[`A${b + 3}`]);
  k.lo(romL.A7);
  k.hi(romR.A7);
  k.on('CF', DATA, romL.A8, romR.A8);
  k.on('ZF', DATA, romL.A9, romR.A9);
  for (const r of [romL, romR]) {
    k.lo(r.A10);
    k.lo(r.CE);
    k.lo(r.OE);
    k.hi(r.WE);
  }
  SAP1_SIGNALS.slice(0, 8).forEach((s, i) => sig(s, romL[`IO${7 - i}`]));
  SAP1_SIGNALS.slice(8).forEach((s, i) => sig(s, romR[`IO${7 - i}`]));

  // ---- program counter and A register (right, board 1)
  const pc = k.chip('u20', '74LS161', R1);
  const pcOut = k.chip('u21', '74LS245', R1);
  const aLo = k.chip('u22', '74LS173', R1);
  const aHi = k.chip('u23', '74LS173', R1);
  const aOut = k.chip('u24', '74LS245', R1);
  k.on('CLK', CLOCK, pc.CLK);
  k.on('nRST', MISC, pc.CLR);
  sig('CE', pc.ENP, pc.ENT);
  sig('J', pc.LOAD);
  ['A', 'B', 'C', 'D'].forEach((n, b) => bus(b, pc[n]));
  ['QA', 'QB', 'QC', 'QD'].forEach((q, b) => k.on(`PC${b}`, DATA, pc[q], pcOut[`A${b + 1}`]));
  for (let b = 4; b < 8; b++) k.lo(pcOut[`A${b + 1}`]);
  k.hi(pcOut.DIR);
  sig('CO', pcOut.OE);
  for (let b = 0; b < 8; b++) bus(b, pcOut[`B${b + 1}`]);
  for (const [r, base] of [[aLo, 0], [aHi, 4]] as const) {
    sig('AI', r.G1, r.G2);
    k.on('CLK', CLOCK, r.CLK);
    k.on('RST', MISC, r.CLR);
    k.lo(r.M);
    k.lo(r.N);
    for (let b = 0; b < 4; b++) {
      bus(base + b, r[`${b + 1}D`]);
      k.on(`A${base + b}`, DATA, r[`${b + 1}Q`], aOut[`A${base + b + 1}`]);
    }
  }
  k.hi(aOut.DIR);
  sig('AO', aOut.OE);
  for (let b = 0; b < 8; b++) bus(b, aOut[`B${b + 1}`]);

  // ---- ALU and zero detect (right, board 2)
  const x1 = k.chip('u25', '74LS86', R2);
  const x2 = k.chip('u26', '74LS86', R2);
  const add1 = k.chip('u27', '74LS283', R2);
  const add2 = k.chip('u28', '74LS283', R2);
  const eOut = k.chip('u29', '74LS245', R2);
  const nor = k.chip('u30', '74LS02', R2);
  const and = k.chip('u31', '74LS08', R2);
  for (let b = 0; b < 8; b++) {
    const [x, g] = b < 4 ? [x1, b + 1] : [x2, b - 3];
    const [s, n] = b < 4 ? [add1, b + 1] : [add2, b - 3];
    k.on(`B${b}`, DATA, x[`${g}A`]);
    sig('SU', x[`${g}B`]);
    k.on(`BX${b}`, DATA, x[`${g}Y`], s[`B${n}`]);
    k.on(`A${b}`, DATA, s[`A${n}`]);
    k.on(`SUM${b}`, DATA, s[`S${n}`], eOut[`A${b + 1}`], nor[`${(b >> 1) + 1}${b & 1 ? 'B' : 'A'}`]);
  }
  sig('SU', add1.C0);
  k.on('C3', DATA, add1.C4, add2.C0);
  k.on('CARRY', DATA, add2.C4);
  k.hi(eOut.DIR);
  sig('EO', eOut.OE);
  for (let b = 0; b < 8; b++) bus(b, eOut[`B${b + 1}`]);
  k.on('Z01', DATA, nor['1Y'], and['1A']);
  k.on('Z23', DATA, nor['2Y'], and['1B']);
  k.on('Z45', DATA, nor['3Y'], and['2A']);
  k.on('Z67', DATA, nor['4Y'], and['2B']);
  k.on('Z03', DATA, and['1Y'], and['3A']);
  k.on('Z47', DATA, and['2Y'], and['3B']);
  k.on('ZERO', DATA, and['3Y']);
  k.lo(and['4A']);
  k.lo(and['4B']);

  // ---- B register, flags and display (right, board 3)
  const bLo = k.chip('u32', '74LS173', R3);
  const bHi = k.chip('u33', '74LS173', R3);
  const flags = k.chip('u34', '74LS173', R3);
  for (const [r, base] of [[bLo, 0], [bHi, 4]] as const) {
    sig('BI', r.G1, r.G2);
    k.on('CLK', CLOCK, r.CLK);
    k.on('RST', MISC, r.CLR);
    k.lo(r.M);
    k.lo(r.N);
    for (let b = 0; b < 4; b++) {
      bus(base + b, r[`${b + 1}D`]);
      k.on(`B${base + b}`, DATA, r[`${b + 1}Q`]);
    }
  }
  sig('FI', flags.G1, flags.G2);
  k.on('CLK', CLOCK, flags.CLK);
  k.on('RST', MISC, flags.CLR);
  k.lo(flags.M);
  k.lo(flags.N);
  k.on('CARRY', DATA, flags['1D']);
  k.on('ZERO', DATA, flags['2D']);
  k.lo(flags['3D']);
  k.lo(flags['4D']);
  k.on('CF', DATA, flags['1Q']);
  k.on('ZF', DATA, flags['2Q']);
  k.skip(R3, 3);
  const digits = [2, 1, 0].map((place) => ({ place, seg: k.chip(`ds${place}`, '7seg', R3) }));
  // Bus pull-downs: an undriven bus reads 0, as on the real build.
  k.skip(R3, 2);
  for (let b = 0; b < 8; b++) {
    const col = 63 - b;
    const h = hole(R3, 'a', col);
    bus(b, h);
    k.pull(`rb${b}`, hole(R3, 'b', col));
  }

  // ---- LEDs, as on the real build: a lit LED means a 1, or a control signal asserted
  const bits8 = (pre: string) => [7, 6, 5, 4, 3, 2, 1, 0].map((b) => `${pre}${b}`);
  const bits4 = (pre: string) => [3, 2, 1, 0].map((b) => `${pre}${b}`);
  k.bar('led_ir', L3, [...bits4('OP'), null, null, null, null]);
  for (let t = 0; t < 5; t++) k.on(`STEP${t}`, MISC, dec[`Y${t}`]);
  k.bar('led_step', L4, ['~STEP0', '~STEP1', '~STEP2', '~STEP3', '~STEP4', null, null, null, null, null]);
  k.bar('led_a', R1, bits8('A'));
  const low = new Set(['MI', 'RO', 'IO', 'II', 'AI', 'AO', 'EO', 'BI', 'CO', 'J', 'FI']);
  const ctl = (names: string[]) => names.map((n) => (low.has(n) ? `~${n}` : n));
  k.bar('led_ctl1', L5, ctl(SAP1_SIGNALS.slice(0, 8)));
  k.bar('led_ctl2', L5, ctl(SAP1_SIGNALS.slice(8)));
  k.bar('led_mar', L5, bits4('ADDR'));
  k.bar('led_ram', L5, bits8('RD'));
  k.bar('led_pc', R5, bits4('PC'));
  k.bar('led_alu', R5, [...bits8('SUM'), 'CARRY', 'ZERO']);
  k.bar('led_b', R5, bits8('B'));
  k.bar('led_flags', R5, ['CF', 'ZF']);

  // ---- output register and digit decoders (right, board 4)
  const out = k.chip('u35', '74LS273', R4);
  k.on('OUTCLK', CLOCK, out.CLK);
  k.on('nRST', MISC, out.CLR);
  const roms = [2, 1, 0].map((place) => k.chip(`u${38 - place}`, '28C16', R4, { data: hex(digitImage(place as 0 | 1 | 2)) }));
  for (let b = 0; b < 8; b++) {
    bus(b, out[`D${b + 1}`]);
    k.on(`OUT${b}`, DATA, out[`Q${b + 1}`], ...roms.map((r) => r[`A${b}`]));
  }
  roms.forEach((r, i) => {
    for (const n of ['A8', 'A9', 'A10', 'CE', 'OE']) k.lo(r[n]);
    k.hi(r.WE);
    const seg = digits[i].seg;
    'ABCDEFG'.split('').forEach((s, b) => k.on(`SEG${i}${s}`, DATA, r[`IO${b}`], seg[s]));
    k.lo(seg.COM);
  });

  return k.done(SAP1_INFO);
}

/**
 * A SAP-1 program as a plain text file you can read and edit anywhere:
 * one byte per line, `addr: MNEMONIC operand` or `addr: number`, `;` starts a comment.
 */
/** A link fragment carrying only the program: `#sap1=` and the 16 bytes in hex. It opens the stock SAP-1 with them in RAM. */
export const sap1Hash = (bytes: number[]) => `#sap1=${bytes.map((b) => (b & 255).toString(16).padStart(2, '0')).join('')}`;

/** The program in a `#sap1=…` fragment, or null if there is none. */
export function sap1FromHash(hash: string): number[] | null {
  const m = /^#sap1=([0-9a-fA-F]{32})$/.exec(hash);
  return m ? (m[1].match(/../g) ?? []).map((h) => parseInt(h, 16)) : null;
}

export function sap1ToText(bytes: number[], title = 'My program'): string {
  const lines = [`; Flatbread SAP-1 program: ${title}`, '; One byte per line: address, then an instruction or a number. ; starts a comment.', ''];
  bytes.forEach((b, i) => {
    const op = SAP1_OPS[b >> 4];
    const code = op && (op.arg || (b & 15) === 0) ? `${op.name}${op.arg ? ` ${b & 15}` : ''}` : String(b);
    lines.push(`${i.toString(16).toUpperCase()}: ${code.padEnd(8)}; ${b.toString(16).toUpperCase().padStart(2, '0')} = ${b}`);
  });
  return lines.join('\n') + '\n';
}

/** Read a program file back: 16 bytes, or an error that says which line is wrong. */
export function sap1FromText(text: string): number[] {
  const bytes = new Array<number>(16).fill(0);
  const byName = new Map(Object.entries(SAP1_OPS).map(([k, v]) => [v.name, { code: Number(k), arg: v.arg }]));
  const num = (s: string) => (/^0x[0-9a-f]+$/i.test(s) ? parseInt(s, 16) : /^\$[0-9a-f]+$/i.test(s) ? parseInt(s.slice(1), 16) : /^\d+$/.test(s) ? Number(s) : NaN);
  let at = 0;
  text.split(/\r?\n/).forEach((raw, n) => {
    let line = raw.replace(/;.*/, '').trim();
    if (!line) return;
    const m = /^([0-9a-f]{1,2})\s*:\s*(.*)$/i.exec(line);
    if (m) {
      at = parseInt(m[1], 16);
      line = m[2].trim();
    }
    if (at > 15) throw new Error(`Line ${n + 1}: the SAP-1 only has addresses 0 to F.`);
    const [word, arg, extra] = line.split(/\s+/);
    const op = byName.get(word.toUpperCase());
    let b: number;
    if (op) {
      const v = arg === undefined ? 0 : num(arg);
      if (extra !== undefined || (op.arg && arg === undefined) || (!op.arg && arg !== undefined) || !(v >= 0 && v <= 15))
        throw new Error(`Line ${n + 1}: ${word.toUpperCase()} ${op.arg ? 'takes one number from 0 to 15' : 'takes no number'}.`);
      b = (op.code << 4) | v;
    } else {
      b = num(word);
      if (arg !== undefined || !(b >= 0 && b <= 255)) throw new Error(`Line ${n + 1}: expected an instruction or a number from 0 to 255, not "${line}".`);
    }
    bytes[at++] = b;
  });
  return bytes;
}
