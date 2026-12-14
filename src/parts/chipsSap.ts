import { and, bool, not, toBits, toNumber, type Logic } from '../engine/logic';
import type { EvalContext, PartDef, PinDef, PinDir, State } from './types';

/**
 * The extra chips a SAP-1 style computer needs: flip-flops, a register, a
 * decoder, a multiplexer, RAM and an EEPROM. Real pinouts, pin 1 first.
 */

const pin = (name: string, dir: PinDir = 'in', activeLow = false): PinDef => ({ name, dir, activeLow });
const VCC = pin('VCC', 'vcc');
const GND = pin('GND', 'gnd');
const rose = (ctx: EvalContext, name: string) => ctx.prev[name] === '0' && ctx.inputs[name] === '1';
const fell = (ctx: EvalContext, name: string) => ctx.prev[name] === '1' && ctx.inputs[name] === '0';
const known = (v: Logic) => v === '0' || v === '1';

// ------------------------------------------------------ 74LS74 dual D flip-flop

/**
 * One flip-flop with active-low preset and clear. Both low forces Q and Q̅ high
 * (the datasheet's "unstable" state). Otherwise Q takes D on a rising clock.
 */
function dFlop(ctx: EvalContext, n: string, q: Logic): { q: Logic; out: Record<string, Logic> } {
  const i = ctx.inputs;
  const pre = i[`${n}PRE`];
  const clr = i[`${n}CLR`];
  if (pre === '0' && clr === '0') return { q, out: { [`${n}Q`]: '1', [`${n}QN`]: '1' } };
  if (pre === '0') q = '1';
  else if (clr === '0') q = '0';
  else if (pre !== '1' || clr !== '1') q = 'X';
  else if (rose(ctx, `${n}CLK`)) q = known(i[`${n}D`]) ? i[`${n}D`] : 'X';
  return { q, out: { [`${n}Q`]: q, [`${n}QN`]: not(q) } };
}

export const ls74: PartDef = {
  type: '74LS74',
  title: 'Dual D flip-flop',
  description: 'Two edge-triggered D flip-flops with preset and clear.',
  category: 'sequential',
  package: { kind: 'dip', pins: 14 },
  pins: [
    pin('1CLR', 'in', true), pin('1D'), pin('1CLK'), pin('1PRE', 'in', true), pin('1Q', 'out'), pin('1QN', 'out', true), GND,
    pin('2QN', 'out', true), pin('2Q', 'out'), pin('2PRE', 'in', true), pin('2CLK'), pin('2D'), pin('2CLR', 'in', true), VCC,
  ],
  delayNs: 20,
  initState: () => ({ q1: '0', q2: '0' }),
  evaluate(ctx) {
    const a = dFlop(ctx, '1', ctx.state.q1 as Logic);
    const b = dFlop(ctx, '2', ctx.state.q2 as Logic);
    return { state: { q1: a.q, q2: b.q }, outputs: { ...a.out, ...b.out } };
  },
};

// ---------------------------------------------- 74LS76 / 74LS107 dual JK flip-flops

/** One JK flip-flop that acts on the falling clock edge, as the LS parts do. */
function jkFlop(ctx: EvalContext, n: string, q: Logic, hasPreset: boolean): { q: Logic; out: Record<string, Logic> } {
  const i = ctx.inputs;
  const pre = hasPreset ? i[`${n}PRE`] : '1';
  const clr = i[`${n}CLR`];
  if (pre === '0' && clr === '0') return { q, out: { [`${n}Q`]: '1', [`${n}QN`]: '1' } };
  if (pre === '0') q = '1';
  else if (clr === '0') q = '0';
  else if (pre !== '1' || clr !== '1') q = 'X';
  else if (fell(ctx, `${n}CLK`)) {
    const j = i[`${n}J`];
    const k = i[`${n}K`];
    if (!known(j) || !known(k)) q = 'X';
    else if (j === '1' && k === '1') q = not(q);
    else if (j === '1') q = '1';
    else if (k === '1') q = '0';
  }
  return { q, out: { [`${n}Q`]: q, [`${n}QN`]: not(q) } };
}

export const ls76: PartDef = {
  type: '74LS76',
  title: 'Dual JK flip-flop, preset and clear',
  description: 'Two JK flip-flops that act on the falling clock edge. Note VCC is pin 5 and GND pin 13.',
  category: 'sequential',
  package: { kind: 'dip', pins: 16 },
  pins: [
    pin('1CLK'), pin('1PRE', 'in', true), pin('1CLR', 'in', true), pin('1J'), VCC, pin('2CLK'), pin('2PRE', 'in', true), pin('2CLR', 'in', true),
    pin('2J'), pin('2QN', 'out', true), pin('2Q', 'out'), pin('2K'), GND, pin('1QN', 'out', true), pin('1Q', 'out'), pin('1K'),
  ],
  delayNs: 20,
  initState: () => ({ q1: '0', q2: '0' }),
  evaluate(ctx) {
    const a = jkFlop(ctx, '1', ctx.state.q1 as Logic, true);
    const b = jkFlop(ctx, '2', ctx.state.q2 as Logic, true);
    return { state: { q1: a.q, q2: b.q }, outputs: { ...a.out, ...b.out } };
  },
};

export const ls107: PartDef = {
  type: '74LS107',
  title: 'Dual JK flip-flop, clear',
  description: 'Two JK flip-flops with clear, acting on the falling clock edge.',
  category: 'sequential',
  package: { kind: 'dip', pins: 14 },
  pins: [
    pin('1J'), pin('1QN', 'out', true), pin('1Q', 'out'), pin('1K'), pin('2Q', 'out'), pin('2QN', 'out', true), GND,
    pin('2J'), pin('2CLK'), pin('2CLR', 'in', true), pin('2K'), pin('1CLK'), pin('1CLR', 'in', true), VCC,
  ],
  delayNs: 20,
  initState: () => ({ q1: '0', q2: '0' }),
  evaluate(ctx) {
    const a = jkFlop(ctx, '1', ctx.state.q1 as Logic, false);
    const b = jkFlop(ctx, '2', ctx.state.q2 as Logic, false);
    return { state: { q1: a.q, q2: b.q }, outputs: { ...a.out, ...b.out } };
  },
};

// ------------------------------------------------------ 74LS273 octal register

const D8 = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8'];
const Q8 = ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'Q8'];

/** Eight D flip-flops sharing a clock and an active-low clear. Outputs always drive. */
export const ls273: PartDef = {
  type: '74LS273',
  title: 'Octal D register, clear',
  description: 'Stores 8 bits on each rising clock. CLR low clears at once.',
  category: 'sequential',
  package: { kind: 'dip', pins: 20 },
  pins: [
    pin('CLR', 'in', true), pin('Q1', 'out'), pin('D1'), pin('D2'), pin('Q2', 'out'), pin('Q3', 'out'), pin('D3'), pin('D4'), pin('Q4', 'out'), GND,
    pin('CLK'), pin('Q5', 'out'), pin('D5'), pin('D6'), pin('Q6', 'out'), pin('Q7', 'out'), pin('D7'), pin('D8'), pin('Q8', 'out'), VCC,
  ],
  delayNs: 20,
  initState: () => ({ q: ['0', '0', '0', '0', '0', '0', '0', '0'] }),
  evaluate(ctx) {
    const i = ctx.inputs;
    let q = ctx.state.q as Logic[];
    if (i.CLR === '0') q = q.map(() => '0');
    else if (i.CLR !== '1') q = q.map(() => 'X');
    else if (rose(ctx, 'CLK')) q = D8.map((d) => (known(i[d]) ? i[d] : 'X'));
    return { state: { q }, outputs: Object.fromEntries(Q8.map((n, k) => [n, q[k]])) };
  },
};

// ---------------------------------------------------------- 74LS138 decoder

const Y8 = ['Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7'];

/** 3-to-8 decoder: the selected output goes low while G1 is high and G2A, G2B are low. */
export const ls138: PartDef = {
  type: '74LS138',
  title: '3-to-8 line decoder',
  description: 'Pulls one of eight outputs low, chosen by C B A. Three enables.',
  category: 'gate',
  package: { kind: 'dip', pins: 16 },
  pins: [
    pin('A'), pin('B'), pin('C'), pin('G2A', 'in', true), pin('G2B', 'in', true), pin('G1'), pin('Y7', 'out', true), GND,
    pin('Y6', 'out', true), pin('Y5', 'out', true), pin('Y4', 'out', true), pin('Y3', 'out', true), pin('Y2', 'out', true), pin('Y1', 'out', true), pin('Y0', 'out', true), VCC,
  ],
  delayNs: 22,
  evaluate({ inputs: i }) {
    const enable = and(i.G1, not(i.G2A), not(i.G2B));
    const sel = toNumber([i.A, i.B, i.C]);
    const out: Record<string, Logic> = {};
    Y8.forEach((y, k) => {
      if (enable === '0') out[y] = '1';
      else if (enable === 'X' || sel === null) out[y] = 'X';
      else out[y] = bool(sel !== k);
    });
    return { outputs: out };
  },
};

// ------------------------------------------------------- 74LS157 multiplexer

/** Quad 2-to-1 multiplexer. SEL low picks A, high picks B. G̅ high forces every Y low. */
export const ls157: PartDef = {
  type: '74LS157',
  title: 'Quad 2-to-1 multiplexer',
  description: 'Four switches that pass A or B to Y, chosen by SEL.',
  category: 'gate',
  package: { kind: 'dip', pins: 16 },
  pins: [
    pin('SEL'), pin('1A'), pin('1B'), pin('1Y', 'out'), pin('2A'), pin('2B'), pin('2Y', 'out'), GND,
    pin('3Y', 'out'), pin('3B'), pin('3A'), pin('4Y', 'out'), pin('4B'), pin('4A'), pin('G', 'in', true), VCC,
  ],
  delayNs: 14,
  evaluate({ inputs: i }) {
    const out: Record<string, Logic> = {};
    for (const n of ['1', '2', '3', '4']) {
      const a = i[`${n}A`];
      const b = i[`${n}B`];
      let y: Logic;
      if (i.G === '1') y = '0';
      else if (i.SEL === '0') y = a;
      else if (i.SEL === '1') y = b;
      else y = a === b && known(a) ? a : 'X';
      out[`${n}Y`] = i.G === 'X' ? 'X' : known(y) ? y : 'X';
    }
    return { outputs: out };
  },
};

// ----------------------------------------------------------- 74LS189 RAM

const RA = ['A0', 'A1', 'A2', 'A3'];
const WRITE_PULSE_NS = 25;
const RD = ['D1', 'D2', 'D3', 'D4'];
const RQ = ['Q1', 'Q2', 'Q3', 'Q4'];

function preloadWords(data: unknown): Array<number | null> {
  const s = typeof data === 'string' ? data.replace(/[^0-9a-fA-F]/g, '') : '';
  return Array.from({ length: 16 }, (_, k) => (k < s.length ? parseInt(s[k], 16) : 0));
}

/**
 * 64-bit RAM, 16 words of 4 bits. With CS̅ low and WE̅ low the addressed word
 * takes D1–D4 (level-sensitive) and the outputs are off. With CS̅ low and WE̅
 * high the outputs drive the COMPLEMENT of the stored word: the real chip
 * inverts, which is why SAP-1 builds put a 74LS04 after it.
 */
export const ls189: PartDef = {
  type: '74LS189',
  title: '64-bit RAM (16 × 4)',
  description: 'Sixteen 4-bit words. Outputs are inverted and three-state.',
  category: 'memory',
  package: { kind: 'dip', pins: 16 },
  pins: [
    pin('A0'), pin('CS', 'in', true), pin('WE', 'in', true), pin('D1'), pin('Q1', 'out', true), pin('D2'), pin('Q2', 'out', true), GND,
    pin('Q3', 'out', true), pin('D3'), pin('Q4', 'out', true), pin('D4'), pin('A3'), pin('A2'), pin('A1'), VCC,
  ],
  delayNs: 35,
  // RAM forgets everything without power. props.preload (16 hex digits, word 0 first) is what it
  // holds at power-up: a stand-in for keying a program in on the DIP switches every time.
  initState: (props) => ({ mem: preloadWords(props.preload) }),
  evaluate(ctx) {
    const i = ctx.inputs;
    const addr = toNumber(RA.map((a) => i[a]));
    let mem = ctx.state.mem as Array<number | null>;
    const out: Record<string, Logic> = {};
    const off = () => RQ.forEach((q) => (out[q] = 'Z'));
    if (i.CS === '1') off();
    else if (i.CS !== '0' || !known(i.WE)) RQ.forEach((q) => (out[q] = 'X'));
    else if (i.WE === '0') {
      // A write needs WE̅ held low for the datasheet's minimum pulse (25 ns): shorter
      // glitches, such as gates settling at power-up, store nothing.
      if (ctx.prev.WE !== '0') {
        off();
        return { state: { mem, armed: false }, outputs: out, wakeAfterNs: WRITE_PULSE_NS };
      }
      if (ctx.reason === 'wake' || ctx.state.armed) {
        const data = toNumber(RD.map((d) => i[d]));
        mem = addr === null ? mem.map(() => null) : mem.map((w, k) => (k === addr ? data : w));
        off();
        return { state: { mem, armed: true }, outputs: out };
      }
      off();
    } else {
      const w = addr === null ? null : mem[addr];
      const bits = w === null ? ['X', 'X', 'X', 'X'] as Logic[] : toBits(w, 4);
      RQ.forEach((q, k) => (out[q] = not(bits[k])));
    }
    return { state: { mem, armed: false }, outputs: out };
  },
};

// ---------------------------------------------------------- 28C16 EEPROM

export const EEPROM_SIZE = 2048;
const EA = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10'];
const EIO = ['IO0', 'IO1', 'IO2', 'IO3', 'IO4', 'IO5', 'IO6', 'IO7'];

/** Contents are kept in props.data as a hex string, two digits a byte. Missing bytes read FF (erased). */
export function parseHex(data: unknown): number[] {
  const s = typeof data === 'string' ? data.replace(/[^0-9a-fA-F]/g, '') : '';
  const mem = new Array<number>(EEPROM_SIZE).fill(0xff);
  for (let k = 0; k < EEPROM_SIZE && 2 * k + 1 < s.length; k++) mem[k] = parseInt(s.slice(2 * k, 2 * k + 2), 16);
  return mem;
}

/** Hex for props.data, with trailing FF bytes dropped to keep saves small. */
export function toHex(mem: number[]): string {
  let end = mem.length;
  while (end > 0 && mem[end - 1] === 0xff) end--;
  return mem.slice(0, end).map((b) => b.toString(16).padStart(2, '0')).join('');
}

const eepromState = (props: Record<string, unknown>): State => ({ mem: parseHex(props.data), src: props.data ?? '' });

/**
 * 2K × 8 EEPROM. Reads when CE̅ and OE̅ are low and WE̅ is high. A low pulse
 * on WE̅ (with CE̅ low, OE̅ high) writes the byte on the I/O pins when WE̅
 * rises. Contents survive power loss; edit them from the inspector.
 */
export const at28c16: PartDef = {
  type: '28C16',
  title: '16K EEPROM (2K × 8)',
  description: '2048 bytes that keep their contents unpowered. Edit them in the inspector.',
  category: 'memory',
  package: { kind: 'dip', pins: 24 },
  pins: [
    pin('A7'), pin('A6'), pin('A5'), pin('A4'), pin('A3'), pin('A2'), pin('A1'), pin('A0'),
    pin('IO0', 'io'), pin('IO1', 'io'), pin('IO2', 'io'), GND,
    pin('IO3', 'io'), pin('IO4', 'io'), pin('IO5', 'io'), pin('IO6', 'io'), pin('IO7', 'io'), pin('CE', 'in', true),
    pin('A10'), pin('OE', 'in', true), pin('WE', 'in', true), pin('A9'), pin('A8'), VCC,
  ],
  delayNs: 150,
  nonVolatile: true,
  initState: eepromState,
  evaluate(ctx) {
    const i = ctx.inputs;
    let state = ctx.state;
    if ((ctx.props.data ?? '') !== state.src) state = eepromState(ctx.props);
    let mem = state.mem as number[];
    const addr = toNumber(EA.map((a) => i[a]));
    if (i.CE === '0' && i.OE === '1' && rose(ctx, 'WE') && addr !== null) {
      const byte = toNumber(EIO.map((d) => ctx.prev[d] ?? i[d]));
      if (byte !== null) mem = mem.map((b, k) => (k === addr ? byte : b));
    }
    const out: Record<string, Logic> = {};
    const reading = and(not(i.CE), not(i.OE), i.WE);
    if (reading === '1') {
      const bits = addr === null ? new Array<Logic>(8).fill('X') : toBits(mem[addr], 8);
      EIO.forEach((d, k) => (out[d] = bits[k]));
    } else EIO.forEach((d) => (out[d] = reading === '0' ? 'Z' : 'X'));
    return { state: { ...state, mem }, outputs: out };
  },
};

export const chipsSap: PartDef[] = [ls74, ls76, ls107, ls273, ls138, ls157, ls189, at28c16];
