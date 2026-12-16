import { hole, parseHole, railHole, stripKey, type HoleId, type Rail } from '../../board/breadboard';
import { dipHoles } from '../../board/place';
import type { Circuit, PartInstance } from '../../engine/circuit';
import { Simulator, type FloatingPolicy } from '../../engine/simulator';
import { allParts } from '../../parts/registry';
import { Kit } from '../examples/kit';
import { railNearFree } from '../starter';
import { nextId } from '../ids';

/**
 * Guided build lessons. Every step names exactly what to place or wire and
 * where; the step ticks itself off once the bench has it, whatever order the
 * learner works in. A behaviour check at the end confirms it works.
 */

export type Target =
  /** A part whose legs sit in these holes' strips (a chip: these exact holes). */
  | { kind: 'part'; type: string; pins: Record<string, HoleId>; props?: Record<string, unknown> }
  /** A jumper joining the strips of two holes, either way round. */
  | { kind: 'wire'; a: HoleId; b: HoleId; color: string };

export interface Step {
  /** What to do, with **bold** for names. */
  text: string;
  /** Why it matters, in a sentence. */
  why: string;
  target: Target;
}

export interface Case {
  /** Input id → on (toggles) or pressed (buttons), or a DIP switch's switches. */
  inputs: Record<string, boolean | boolean[]>;
  /** One per output, in order: should that LED be lit? */
  lit: boolean[];
}

export interface Lesson {
  id: string;
  n: number;
  level: number;
  title: string;
  blurb: string;
  intro: string[];
  start(): Circuit;
  steps: Step[];
  /** The LEDs the check reads, found by the hole their anode sits in. */
  outputs: Array<{ name: string; at: HoleId }>;
  cases: Case[];
  /** Run the cases in order on one powered-up circuit, for builds that remember. */
  sequential?: boolean;
  nowTry: string;
}

const defs = new Map(allParts.map((d) => [d.type, d]));
const B = 'b1';
const h = (row: string, col: number) => hole(B, row, col);

/** Rail holes picked so no two steps in a lesson want the same one. */
function rails() {
  const used = new Set<string>([railHole(B, 'T+', 1), railHole(B, 'T-', 1), railHole(B, 'T+', 50), railHole(B, 'T-', 50), railHole(B, 'B+', 50), railHole(B, 'B-', 50)]);
  return (r: Rail, col: number) => railNearFree(B, r, col, used);
}

const chip = (type: string, col: number): Target => ({ kind: 'part', type, pins: dipHoles(defs.get(type)!, B, col) });
const led = (col: number): Target => ({ kind: 'part', type: 'led', pins: { A: h('f', col), K: h('e', col) }, props: { color: 'red' } });
const res = (a: HoleId, b: HoleId): Target => ({ kind: 'part', type: 'resistor', pins: { '1': a, '2': b } });
const wire = (a: HoleId, b: HoleId, color = 'yellow'): Target => ({ kind: 'wire', a, b, color });

/** A bare board with the charger plugged in, and the named input tiles beside it. */
function bench(inputs: Array<[id: string, type: 'toggle' | 'button', label: string]> = []) {
  return () => {
    const k = new Kit();
    k.board(B, 'Main board', 0, 0);
    k.charger(B);
    inputs.forEach(([id, type, label], i) => k.input(id, type, label, i));
    return k.done();
  };
}

/** The steps that seat an LED at a column with its resistor down to ground. */
function ledSteps(col: number, rail: ReturnType<typeof rails>, name = 'an LED'): Step[] {
  return [
    {
      text: `Place ${name} across the channel: **long leg (+) in f${col}**, **short leg in e${col}**. Tap the long-leg hole first.`,
      why: 'An LED only lets current through one way, from its long leg (anode) to its short leg (cathode).',
      target: led(col),
    },
    {
      text: `Place a **resistor** from **b${col}** down to the **blue ground rail** below it.`,
      why: 'The resistor limits the current, so the LED doesn’t burn out. Holes a to e in a column are one strip, so b joins the LED’s short leg.',
      target: res(h('b', col), rail('B-', col)),
    },
  ];
}

function power(col: number, gnd: number, rail: ReturnType<typeof rails>): Step[] {
  return [
    {
      text: `Wire **j${col}** to the **red + rail** at the top. That strip holds the chip’s **VCC** pin.`,
      why: 'Every chip needs +5 V on its VCC pin (top left, pin 14 here) or it does nothing.',
      target: wire(h('j', col), rail('T+', col), 'red'),
    },
    {
      text: `Wire **a${gnd}** to the **blue − rail** at the bottom. That strip holds the chip’s **GND** pin.`,
      why: 'And ground on GND (bottom right, pin 7). Power and ground wires are red and black by habit, so you can check them at a glance.',
      target: wire(h('a', gnd), rail('B-', gnd), 'black'),
    },
  ];
}

// ------------------------------------------------------------------ lessons

function firstLight(): Lesson {
  const r = rails();
  return {
    id: 'light',
    n: 1,
    level: 1,
    title: 'First light',
    blurb: 'One LED, one resistor, one wire',
    intro: [
      'The charger is already plugged into the **top rails**: red is +5 V, blue is ground. A jumper at the right-hand end carries them down to the **bottom rails** too.',
      'You’ll light one LED straight from the supply.',
    ],
    start: bench(),
    steps: [
      ...ledSteps(20, r),
      {
        text: 'Wire **j20** to the **red + rail** at the top.',
        why: 'Holes f to j in a column are one strip, so this feeds +5 V to the LED’s long leg. The LED lights as soon as the circuit is whole.',
        target: wire(h('j', 20), r('T+', 20), 'red'),
      },
    ],
    outputs: [{ name: 'LED', at: h('f', 20) }],
    cases: [{ inputs: {}, lit: [true] }],
    nowTry: 'Select the LED and press **Flip** in the inspector. It goes dark: backwards, it blocks the current. Flip it back.',
  };
}

function switches(): Lesson {
  const r = rails();
  return {
    id: 'switches',
    n: 2,
    level: 1,
    title: 'Switches and buttons',
    blurb: 'Inputs you can flick and press',
    intro: [
      'Left of the board are two inputs: a **toggle A** that stays where you put it, and a **button B** that is only on while you hold it.',
      'Each has a jack on its right edge: +5 V when on, ground when off. That is a logic **1** and **0**.',
    ],
    start: bench([
      ['a', 'toggle', 'A'],
      ['b', 'button', 'B'],
    ]),
    steps: [
      ...ledSteps(20, r, 'an LED'),
      { text: 'Wire the jack of **toggle A** to **j20**.', why: 'Now the toggle, not the rail, feeds the LED. Flick it and watch.', target: wire('a.OUT', h('j', 20), 'yellow') },
      ...ledSteps(30, r, 'a second LED'),
      { text: 'Wire the jack of **button B** to **j30**.', why: 'Hold the button down: the LED stays lit only while you press.', target: wire('b.OUT', h('j', 30), 'green') },
    ],
    outputs: [
      { name: 'LED A', at: h('f', 20) },
      { name: 'LED B', at: h('f', 30) },
    ],
    cases: [
      { inputs: { a: false, b: false }, lit: [false, false] },
      { inputs: { a: true, b: false }, lit: [true, false] },
      { inputs: { a: false, b: true }, lit: [false, true] },
    ],
    nowTry: 'Move the wire from button B over to **j20** too. Now either input lights LED A. Wiring two outputs together like that is risky on real chips; the next lessons do it properly.',
  };
}

function firstChip(): Lesson {
  const r = rails();
  return {
    id: 'inverter',
    n: 3,
    level: 1,
    title: 'Your first chip',
    blurb: 'A 74LS04 turns 1 into 0',
    intro: [
      'A **74LS04** holds six **NOT gates** (inverters). Each one outputs the opposite of its input.',
      'Chips straddle the middle channel so every pin gets its own strip. Pin 1 is bottom left, next to the notch; the pins count up to the right, then back along the top.',
    ],
    start: bench([['a', 'toggle', 'A']]),
    steps: [
      { text: 'Place a **74LS04** with **pin 1 in e10**, across the channel.', why: 'Its pins land in e10 to e16 and f10 to f16. Each column is now one pin.', target: chip('74LS04', 10) },
      ...power(10, 16, r),
      { text: 'Wire the jack of **toggle A** to **a10**, the strip of pin 1 (**1A**, the first gate’s input).', why: 'The toggle drives the gate’s input.', target: wire('a.OUT', h('a', 10), 'yellow') },
      ...ledSteps(25, r),
      { text: 'Wire **c11** to **j25**. Pin 2 (**1Y**) is the gate’s output.', why: 'The LED shows the output: lit when A is off, dark when A is on.', target: wire(h('c', 11), h('j', 25), 'green') },
    ],
    outputs: [{ name: 'NOT A', at: h('f', 25) }],
    cases: [
      { inputs: { a: false }, lit: [true] },
      { inputs: { a: true }, lit: [false] },
    ],
    nowTry: 'The five unused gates have floating inputs; the warnings list says so. A floating 74LS input reads as 1. Try tying **pin 3 (2A)** to ground with a black wire and watch its warning go.',
  };
}

function andOr(): Lesson {
  const r = rails();
  return {
    id: 'andor',
    n: 4,
    level: 2,
    title: 'AND and OR',
    blurb: 'Two chips, two inputs, two answers',
    intro: [
      'A **74LS08** has four **AND** gates: the output is 1 only when both inputs are 1. A **74LS32** has four **OR** gates: 1 when either input is.',
      'Both chips share the same pinout: gate 1 takes **1A** (pin 1) and **1B** (pin 2), and outputs on **1Y** (pin 3).',
    ],
    start: bench([
      ['a', 'toggle', 'A'],
      ['b', 'toggle', 'B'],
    ]),
    steps: [
      { text: 'Place a **74LS08** with **pin 1 in e10**.', why: 'Four AND gates in one package.', target: chip('74LS08', 10) },
      ...power(10, 16, r),
      { text: 'Place a **74LS32** with **pin 1 in e20**.', why: 'Four OR gates, same pinout.', target: chip('74LS32', 20) },
      ...power(20, 26, r),
      { text: 'Wire **toggle A** to **a10** (the AND’s 1A).', why: 'A feeds the AND gate…', target: wire('a.OUT', h('a', 10), 'yellow') },
      { text: 'Wire **b10** to **b20**, joining 1A of both chips.', why: '…and, through this jumper, the OR gate too. One signal can feed many inputs.', target: wire(h('b', 10), h('b', 20), 'yellow') },
      { text: 'Wire **toggle B** to **a11** (the AND’s 1B).', why: 'B is the second input.', target: wire('b.OUT', h('a', 11), 'blue') },
      { text: 'Wire **b11** to **b21**, joining 1B of both chips.', why: 'Now both gates see the same A and B.', target: wire(h('b', 11), h('b', 21), 'blue') },
      ...ledSteps(40, r, 'an LED for AND'),
      { text: 'Wire **c12** (AND 1Y) to **j40**.', why: 'This LED shows A AND B.', target: wire(h('c', 12), h('j', 40), 'green') },
      ...ledSteps(45, r, 'an LED for OR'),
      { text: 'Wire **c22** (OR 1Y) to **j45**.', why: 'This one shows A OR B.', target: wire(h('c', 22), h('j', 45), 'green') },
    ],
    outputs: [
      { name: 'A AND B', at: h('f', 40) },
      { name: 'A OR B', at: h('f', 45) },
    ],
    cases: [
      { inputs: { a: false, b: false }, lit: [false, false] },
      { inputs: { a: true, b: false }, lit: [false, true] },
      { inputs: { a: false, b: true }, lit: [false, true] },
      { inputs: { a: true, b: true }, lit: [true, true] },
    ],
    nowTry: 'Swap the **74LS32** for a **74LS86** (XOR) in the same holes. The second LED now lights when A and B differ, but not when both are on.',
  };
}

function nandOr(): Lesson {
  const r = rails();
  return {
    id: 'nand',
    n: 5,
    level: 2,
    title: 'NAND does everything',
    blurb: 'Build OR from three NAND gates',
    intro: [
      'A **NAND** gate is an AND with its output flipped. Any logic at all can be built from NANDs alone.',
      'Here you’ll make OR. Tie a NAND’s two inputs together and it becomes NOT. And **NOT A NAND NOT B** is the same as **A OR B** (De Morgan’s law).',
    ],
    start: bench([
      ['a', 'toggle', 'A'],
      ['b', 'toggle', 'B'],
    ]),
    steps: [
      { text: 'Place a **74LS00** with **pin 1 in e10**.', why: 'Four NAND gates. Gates 1 and 2 are along the bottom, 3 and 4 along the top.', target: chip('74LS00', 10) },
      ...power(10, 16, r),
      { text: 'Wire **toggle A** to **a10** (gate 1, input 1A).', why: 'Gate 1 will be NOT A.', target: wire('a.OUT', h('a', 10), 'yellow') },
      { text: 'Wire **b10** to **b11**, tying 1A and 1B together.', why: 'With both inputs the same, NAND gives the opposite: NOT A, on pin 3.', target: wire(h('b', 10), h('b', 11), 'yellow') },
      { text: 'Wire **toggle B** to **a13** (gate 2, input 2A).', why: 'Gate 2 will be NOT B.', target: wire('b.OUT', h('a', 13), 'blue') },
      { text: 'Wire **b13** to **b14**, tying 2A and 2B together.', why: 'NOT B comes out on pin 6.', target: wire(h('b', 13), h('b', 14), 'blue') },
      { text: 'Wire **c12** (NOT A) to **g15**, pin 9 (**3A**).', why: 'Gate 3 takes both inverted inputs…', target: wire(h('c', 12), h('g', 15), 'orange') },
      { text: 'Wire **c15** (NOT B) to **h14**, pin 10 (**3B**).', why: '…and NANDs them: the result is A OR B, on pin 8.', target: wire(h('c', 15), h('h', 14), 'orange') },
      ...ledSteps(30, r),
      { text: 'Wire **g16** (pin 8, **3Y**) to **j30**.', why: 'The LED lights when A or B (or both) is on.', target: wire(h('g', 16), h('j', 30), 'green') },
    ],
    outputs: [{ name: 'A OR B', at: h('f', 30) }],
    cases: [
      { inputs: { a: false, b: false }, lit: [false] },
      { inputs: { a: true, b: false }, lit: [true] },
      { inputs: { a: false, b: true }, lit: [true] },
      { inputs: { a: true, b: true }, lit: [true] },
    ],
    nowTry: 'Make AND instead with the spare gate 4: feed **3Y** into both of gate 4’s inputs (pins 12 and 13), take the output from pin 11, and remove the NOT gates’ jumpers so A and B go straight into gate 3. NAND then NOT is AND.',
  };
}

function parity(): Lesson {
  const r = rails();
  return {
    id: 'parity',
    n: 6,
    level: 2,
    title: 'Odd one out',
    blurb: 'XOR gates count the ones',
    intro: [
      'An **XOR** gate outputs 1 when its inputs differ. Chain them and the result is 1 when an **odd number** of inputs are on. That is a **parity** bit, which real systems add to data to catch a flipped bit.',
      'The **74LS86** has the same pinout as the 74LS00, with XOR gates inside.',
    ],
    start: bench([
      ['a', 'toggle', 'A'],
      ['b', 'toggle', 'B'],
      ['c', 'toggle', 'C'],
      ['d', 'toggle', 'D'],
    ]),
    steps: [
      { text: 'Place a **74LS86** with **pin 1 in e10**.', why: 'Four XOR gates.', target: chip('74LS86', 10) },
      ...power(10, 16, r),
      { text: 'Wire **toggle A** to **a10** (1A).', why: 'Gate 1 compares A and B.', target: wire('a.OUT', h('a', 10), 'yellow') },
      { text: 'Wire **toggle B** to **a11** (1B).', why: 'Its output, on pin 3, is A XOR B.', target: wire('b.OUT', h('a', 11), 'yellow') },
      { text: 'Wire **toggle C** to **a13** (2A).', why: 'Gate 2 compares C and D.', target: wire('c.OUT', h('a', 13), 'blue') },
      { text: 'Wire **toggle D** to **a14** (2B).', why: 'Its output, on pin 6, is C XOR D.', target: wire('d.OUT', h('a', 14), 'blue') },
      { text: 'Wire **c12** (1Y) to **g15** (3A).', why: 'Gate 3 combines the two halves…', target: wire(h('c', 12), h('g', 15), 'orange') },
      { text: 'Wire **c15** (2Y) to **h14** (3B).', why: '…so its output is A XOR B XOR C XOR D.', target: wire(h('c', 15), h('h', 14), 'orange') },
      ...ledSteps(30, r),
      { text: 'Wire **h16** (3Y) to **j30**.', why: 'The LED lights when one or three switches are on.', target: wire(h('h', 16), h('j', 30), 'green') },
    ],
    outputs: [{ name: 'Odd', at: h('f', 30) }],
    cases: Array.from({ length: 16 }, (_, n) => {
      const bits = [0, 1, 2, 3].map((i) => ((n >> i) & 1) === 1);
      return { inputs: { a: bits[0], b: bits[1], c: bits[2], d: bits[3] }, lit: [bits.filter(Boolean).length % 2 === 1] };
    }),
    nowTry: 'Use the spare gate 4 (pins 11 to 13) to flip the answer: tie one input to +5 V and feed 3Y into the other. XOR with 1 is NOT, so the new LED lights for an **even** count.',
  };
}

// ------------------------------------------------------------------ a planner for longer builds

/**
 * Lays out a lesson step by step: picks a free hole in each strip as wires
 * need them, nearest the chip first, and writes the hole names into the text.
 */
function planner(start: Circuit) {
  const used = new Set<string>();
  for (const p of start.parts) for (const x of Object.values(p.pins)) used.add(x);
  for (const w of start.wires) used.add(w.a), used.add(w.b);
  const rail = rails();
  const railFree = (r: Rail, col: number) => {
    let h = rail(r, col);
    while (used.has(h)) h = rail(r, col);
    used.add(h);
    return h;
  };
  const tap = (h: HoleId): HoleId => {
    const p = parseHole(h);
    if (p.kind !== 'terminal') return h;
    const rows = 'abcde'.includes(p.row) ? 'dcba' : 'ghij';
    for (const r of rows) {
      const x = hole(p.board, r, p.col);
      if (!used.has(x)) {
        used.add(x);
        return x;
      }
    }
    throw new Error(`no free hole near ${h}`);
  };
  const chips = new Map<string, { type: string; pins: Record<string, HoleId> }>();
  const self = {
    tap,
    railFree,
    /** Place a chip with pin 1 at e<col>, and the two steps that power it. */
    chip(name: string, type: string, col: number, why: string): Step[] {
      const t = chip(type, col) as Extract<Target, { kind: 'part' }>;
      for (const x of Object.values(t.pins)) used.add(x);
      chips.set(name, { type, pins: t.pins });
      const def = defs.get(type)!;
      const vcc = t.pins.VCC;
      const gnd = t.pins.GND;
      const top = tap(vcc);
      const bottom = tap(gnd);
      const vccN = def.pins.findIndex((p) => p.name === 'VCC') + 1;
      const gndN = def.pins.findIndex((p) => p.name === 'GND') + 1;
      return [
        { text: `Place a **${type}** with **pin 1 in e${col}**.`, why, target: t },
        { text: `Wire **${at(top)}** to the **red + rail**: pin ${vccN} is **VCC**.`, why: 'Power first, every time: a chip without it does nothing.', target: wire(top, railFree('T+', Number(at(top).slice(1))), 'red') },
        { text: `Wire **${at(bottom)}** to the **blue − rail**: pin ${gndN} is **GND**.`, why: 'And ground. Now the chip is alive.', target: wire(bottom, railFree('B-', Number(at(bottom).slice(1))), 'black') },
      ];
    },
    /** A chip pin's hole, and its name and number for the text. */
    pin(name: string, pin: string) {
      const c = chips.get(name)!;
      const n = defs.get(c.type)!.pins.findIndex((p) => p.name === pin) + 1;
      return { hole: c.pins[pin], label: `pin ${n} (**${pin}**)` };
    },
    /** A jumper from a jack or a pin's strip to another pin's strip. */
    link(from: HoleId, to: HoleId, text: (a: string, b: string) => string, why: string, color = 'yellow'): Step {
      const a = tap(from);
      const b = tap(to);
      return { text: text(at(a), at(b)), why, target: wire(a, b, color) };
    },
    /** An LED at a column with its resistor, then the wire that feeds it from a pin's strip. */
    led(col: number, from: HoleId, name: string, why: string, color = 'green'): Step[] {
      used.add(h('f', col));
      used.add(h('e', col));
      const k = tap(h('e', col));
      const r = railFree('B-', col);
      const src = tap(from);
      const dst = tap(h('f', col));
      return [
        { text: `Place an LED for **${name}**: **long leg in f${col}**, **short leg in e${col}**.`, why: 'Long leg (anode) towards the signal, short leg towards ground.', target: led(col) },
        { text: `Place a **resistor** from **${at(k)}** down to the **blue ground rail**.`, why: 'It limits the LED’s current.', target: res(k, r) },
        { text: `Wire **${at(src)}** to **${at(dst)}**.`, why, target: wire(src, dst, color) },
      ];
    },
    tie(from: HoleId, to: 'hi' | 'lo', text: (a: string) => string, why: string): Step {
      const a = tap(from);
      const p = parseHole(a) as { row: string; col: number };
      const r: Rail = 'abcde'.includes(p.row) ? (to === 'hi' ? 'B+' : 'B-') : to === 'hi' ? 'T+' : 'T-';
      return { text: text(at(a)), why, target: wire(a, railFree(r, p.col), to === 'hi' ? 'red' : 'black') };
    },
  };
  return self;
}

/** `b1.c12` → `c12`. */
const at = (x: HoleId) => x.slice(x.indexOf('.') + 1);

const truth2 = (fn: (a: boolean, b: boolean) => boolean[]): Case[] =>
  [
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ].map(([a, b]) => ({ inputs: { a, b }, lit: fn(a, b) }));

function halfAdder(): Lesson {
  const start = bench([
    ['a', 'toggle', 'A'],
    ['b', 'toggle', 'B'],
  ]);
  const c0 = start();
  const P = planner(c0);
  const steps: Step[] = [
    ...P.chip('x', '74LS86', 10, 'XOR: 1 when the inputs differ. That is the sum bit.'),
    ...P.chip('n', '74LS08', 20, 'AND: 1 only when both are 1. That is the carry.'),
  ];
  const x1a = P.pin('x', '1A'), x1b = P.pin('x', '1B'), n1a = P.pin('n', '1A'), n1b = P.pin('n', '1B');
  steps.push(
    P.link('a.OUT', x1a.hole, (_, b) => `Wire **toggle A** to **${b}**, the XOR’s ${x1a.label}.`, 'A goes to both gates…'),
    P.link(x1a.hole, n1a.hole, (a, b) => `Wire **${a}** to **${b}**, the AND’s ${n1a.label}.`, '…through this jumper.'),
    P.link('b.OUT', x1b.hole, (_, b) => `Wire **toggle B** to **${b}**, the XOR’s ${x1b.label}.`, 'And so does B.', 'blue'),
    P.link(x1b.hole, n1b.hole, (a, b) => `Wire **${a}** to **${b}**, the AND’s ${n1b.label}.`, 'Both gates now see A and B.', 'blue'),
    ...P.led(40, P.pin('x', '1Y').hole, 'Sum', 'The XOR output is the sum’s ones digit.'),
    ...P.led(45, P.pin('n', '1Y').hole, 'Carry', 'The AND output is the carry: 1 + 1 = 10 in binary.', 'orange'),
  );
  return {
    id: 'halfadd',
    n: 7,
    level: 2,
    title: 'Half adder',
    blurb: 'Add two bits with XOR and AND',
    intro: [
      'Adding two single bits gives a two-bit answer: 0+0 = 00, 0+1 = 01, 1+1 = **10**. The right digit is the **sum**, the left one the **carry**.',
      'The sum is 1 when exactly one input is 1: that is **XOR**. The carry is 1 only when both are: that is **AND**. Two gates, and you have a half adder.',
    ],
    start,
    steps,
    outputs: [
      { name: 'Sum', at: h('f', 40) },
      { name: 'Carry', at: h('f', 45) },
    ],
    cases: truth2((a, b) => [a !== b, a && b]),
    nowTry: 'Count it on your fingers: with both toggles on, Sum is off and Carry is on, which is 2 in binary. A half adder can’t take a carry in from a lower bit. The next lesson fixes that.',
  };
}

function fullAdder(): Lesson {
  const start = bench([
    ['a', 'toggle', 'A'],
    ['b', 'toggle', 'B'],
    ['c', 'toggle', 'CARRY IN'],
  ]);
  const P = planner(start());
  const steps: Step[] = [
    ...P.chip('x', '74LS86', 8, 'Two XORs make the sum of three bits.'),
    ...P.chip('n', '74LS08', 18, 'Two ANDs spot the two ways to carry.'),
    ...P.chip('o', '74LS32', 28, 'One OR joins those two carries.'),
  ];
  const p = (c: string, n: string) => P.pin(c, n);
  steps.push(
    P.link('a.OUT', p('x', '1A').hole, (_, b) => `Wire **toggle A** to **${b}**, XOR ${p('x', '1A').label}.`, 'The first XOR takes A and B.'),
    P.link('b.OUT', p('x', '1B').hole, (_, b) => `Wire **toggle B** to **${b}**, XOR ${p('x', '1B').label}.`, 'Its output, A XOR B, is the half sum.', 'blue'),
    P.link(p('x', '1A').hole, p('n', '1A').hole, (a, b) => `Wire **${a}** to **${b}**, AND ${p('n', '1A').label}.`, 'The first AND also takes A…'),
    P.link(p('x', '1B').hole, p('n', '1B').hole, (a, b) => `Wire **${a}** to **${b}**, AND ${p('n', '1B').label}.`, '…and B: it is 1 when A and B carry on their own.', 'blue'),
    P.link(p('x', '1Y').hole, p('x', '2A').hole, (a, b) => `Wire **${a}** (XOR 1Y) to **${b}**, XOR ${p('x', '2A').label}.`, 'The second XOR adds the carry in to the half sum…', 'orange'),
    P.link('c.OUT', p('x', '2B').hole, (_, b) => `Wire **toggle CARRY IN** to **${b}**, XOR ${p('x', '2B').label}.`, '…so its output, on 2Y, is the full sum.', 'white'),
    P.link(p('x', '1Y').hole, p('n', '2A').hole, (a, b) => `Wire **${a}** (the half sum) to **${b}**, AND ${p('n', '2A').label}.`, 'The second AND looks at the half sum…', 'orange'),
    P.link(p('x', '2B').hole, p('n', '2B').hole, (a, b) => `Wire **${a}** (carry in) to **${b}**, AND ${p('n', '2B').label}.`, '…and the carry in: one input plus the carry in also makes a carry.', 'white'),
    P.link(p('n', '1Y').hole, p('o', '1A').hole, (a, b) => `Wire **${a}** (AND 1Y) to **${b}**, OR ${p('o', '1A').label}.`, 'Either way of carrying…', 'green'),
    P.link(p('n', '2Y').hole, p('o', '1B').hole, (a, b) => `Wire **${a}** (AND 2Y) to **${b}**, OR ${p('o', '1B').label}.`, '…gives a carry out.', 'green'),
    ...P.led(45, p('x', '2Y').hole, 'Sum', 'The full sum, from the second XOR.'),
    ...P.led(50, p('o', '1Y').hole, 'Carry out', 'The carry out, from the OR.', 'orange'),
  );
  const cases: Case[] = [];
  for (let n = 0; n < 8; n++) {
    const [a, b, c] = [n & 1, n & 2, n & 4].map(Boolean);
    const total = +a + +b + +c;
    cases.push({ inputs: { a, b, c }, lit: [total % 2 === 1, total >= 2] });
  }
  return {
    id: 'fulladd',
    n: 8,
    level: 2,
    title: 'Full adder from gates',
    blurb: 'Three bits in, sum and carry out',
    intro: [
      'A **full adder** adds three bits: A, B and a **carry in** from the column to its right. Chain four and you can add 4-bit numbers, one column at a time, like long addition.',
      'It is two half adders and an OR gate. It takes three chips and the longest wiring yet, so take it a step at a time.',
    ],
    start,
    steps,
    outputs: [
      { name: 'Sum', at: h('f', 45) },
      { name: 'Carry', at: h('f', 50) },
    ],
    cases,
    nowTry: 'Build the same thing in the **Gate lab** from bare gates, and save it as a chip. Then it’s one part you can place on the bench as many times as you like.',
  };
}

function fourBitAdder(): Lesson {
  const start = () => {
    const k = new Kit();
    k.board(B, 'Main board', 0, 0);
    k.charger(B);
    k.switches('swa', B, ['A1', 'A2', 'A3', 'A4'], 'yellow', 1);
    k.switches('swb', B, ['B1', 'B2', 'B3', 'B4'], 'blue', 5);
    k.skip(B, 18);
    k.led('d11', B, 'C4', 'red');
    ['S4', 'S3', 'S2', 'S1'].forEach((s, i) => k.led(`d${12 + i}`, B, s, 'green'));
    return k.done();
  };
  const c0 = start();
  const P = planner(c0);
  const sw = (id: string, i: number) => {
    const p = c0.parts.find((x) => x.id === id)!;
    return p.pins[String(8 - i)];
  };
  const ledAt = (id: string) => c0.parts.find((x) => x.id === id)!.pins.A;
  const steps: Step[] = [...P.chip('u', '74LS283', 14, 'A whole 4-bit adder: four full adders with their carries chained inside.')];
  const c0pin = P.pin('u', 'C0');
  steps.push(P.tie(c0pin.hole, 'lo', (a) => `Wire **${a}** to the **blue − rail**: ${c0pin.label} is the carry in, and nothing carries into bit 1.`, 'An input left floating reads as 1 on a 74LS chip, which would add one extra.'));
  for (const [side, id, color] of [
    ['A', 'swa', 'yellow'],
    ['B', 'swb', 'blue'],
  ] as const)
    for (let i = 0; i < 4; i++) {
      const pin = P.pin('u', `${side}${i + 1}`);
      steps.push(P.link(sw(id, i), pin.hole, (a, b) => `Wire **${a}** (switch ${i + 1} of the ${side} switch) to **${b}**, ${pin.label}.`, i === 0 ? `Switch 1 is the lowest bit of ${side}.` : `Bit ${i + 1} of ${side}.`, color));
    }
  const outs: Array<[string, string, string]> = [
    ['S1', 'd15', 'Sum bit 1, the lowest: the rightmost LED.'],
    ['S2', 'd14', 'Sum bit 2.'],
    ['S3', 'd13', 'Sum bit 3.'],
    ['S4', 'd12', 'Sum bit 4.'],
    ['C4', 'd11', 'The carry out of bit 4: a fifth bit, on the red LED.'],
  ];
  for (const [pinName, led, why] of outs) {
    const pin = P.pin('u', pinName);
    steps.push(P.link(pin.hole, ledAt(led), (a, b) => `Wire **${a}**, ${pin.label}, to **${b}**.`, why, pinName === 'C4' ? 'orange' : 'green'));
  }
  const bits = (n: number) => [0, 1, 2, 3].map((i) => ((n >> i) & 1) === 1);
  const cases: Case[] = [
    [0, 0],
    [1, 1],
    [5, 3],
    [9, 6],
    [15, 1],
    [15, 15],
  ].map(([a, b]) => {
    const s = a + b;
    return { inputs: { swa: bits(a), swb: bits(b) }, lit: [s >= 16, ...[3, 2, 1, 0].map((i) => ((s >> i) & 1) === 1)] };
  });
  return {
    id: 'adder4',
    n: 9,
    level: 4,
    title: '4-bit adder',
    blurb: 'A 74LS283 adds two numbers at once',
    intro: [
      'The **74LS283** holds four full adders like the one you built, chained by their carries. It adds two 4-bit numbers, 0 to 15 each, in one go.',
      'The two **DIP switches** are already wired: each switch drives a strip high when on, and a resistor pulls it low when off. The five LEDs are in place too. You’ll wire the chip in between.',
    ],
    start,
    steps,
    outputs: [
      { name: 'C4', at: ledAt('d11') },
      { name: 'S4', at: ledAt('d12') },
      { name: 'S3', at: ledAt('d13') },
      { name: 'S2', at: ledAt('d14') },
      { name: 'S1', at: ledAt('d15') },
    ],
    cases,
    nowTry: 'Set A to 1111 and B to 0001. The carry ripples through all four bits and the answer is 1 0000: sixteen. Then wire **C0** to + instead of − and every sum goes up by one.',
  };
}

function mux(): Lesson {
  const start = bench([
    ['a', 'toggle', 'A'],
    ['b', 'toggle', 'B'],
    ['s', 'toggle', 'SELECT'],
  ]);
  const P = planner(start());
  const steps: Step[] = [...P.chip('m', '74LS157', 10, 'Four switches in one chip, all thrown by one SELECT pin.')];
  const g = P.pin('m', 'G');
  const sel = P.pin('m', 'SEL');
  const a = P.pin('m', '1A');
  const b = P.pin('m', '1B');
  steps.push(
    P.tie(g.hole, 'lo', (x) => `Wire **${x}** to the **black − rail** at the top: ${g.label} is the enable, active low.`, 'The bar over G means “on when low”. High, it would force every output to 0.'),
    P.link('s.OUT', sel.hole, (_, y) => `Wire **toggle SELECT** to **${y}**, ${sel.label}.`, 'SELECT picks which input gets through.', 'white'),
    P.link('a.OUT', a.hole, (_, y) => `Wire **toggle A** to **${y}**, ${a.label}.`, 'A passes when SELECT is low…'),
    P.link('b.OUT', b.hole, (_, y) => `Wire **toggle B** to **${y}**, ${b.label}.`, '…and B when SELECT is high.', 'blue'),
    ...P.led(30, P.pin('m', '1Y').hole, 'Y', 'Y follows whichever input is selected.'),
  );
  const cases: Case[] = [];
  for (let n = 0; n < 8; n++) {
    const [av, bv, sv] = [n & 1, n & 2, n & 4].map(Boolean);
    cases.push({ inputs: { a: av, b: bv, s: sv }, lit: [sv ? bv : av] });
  }
  return {
    id: 'mux',
    n: 10,
    level: 4,
    title: 'Pick one: the multiplexer',
    blurb: 'A 74LS157 chooses between two inputs',
    intro: [
      'A **multiplexer** (mux) is a switch made of gates: one SELECT input decides which of two signals reaches the output.',
      'Computers use them everywhere to choose where data comes from. The **74LS157** has four, sharing one SELECT and one enable.',
    ],
    start,
    steps,
    outputs: [{ name: 'Y', at: h('f', 30) }],
    cases,
    nowTry: 'Peek inside: select the chip and open **Gate-level logic** in the inspector. Each channel is two ANDs and an OR, with an inverter on SELECT.',
  };
}

function srLatch(): Lesson {
  const start = bench([
    ['s', 'toggle', 'SET (low)'],
    ['r', 'toggle', 'RESET (low)'],
  ]);
  const P = planner(start());
  const steps: Step[] = [...P.chip('u', '74LS00', 10, 'Two NAND gates, wired into each other, make one bit of memory.')];
  const p = (n: string) => P.pin('u', n);
  steps.push(
    P.link('s.OUT', p('1A').hole, (_, y) => `Wire **toggle SET** to **${y}**, ${p('1A').label}.`, 'SET goes into the first NAND…'),
    P.link('r.OUT', p('2B').hole, (_, y) => `Wire **toggle RESET** to **${y}**, ${p('2B').label}.`, '…and RESET into the second.', 'blue'),
    P.link(p('1Y').hole, p('2A').hole, (a, b) => `Wire **${a}** (1Y, which is **Q**) to **${b}**, ${p('2A').label}.`, 'Each gate’s output feeds the other’s input…', 'orange'),
    P.link(p('2Y').hole, p('1B').hole, (a, b) => `Wire **${a}** (2Y, which is **not Q**) to **${b}**, ${p('1B').label}.`, '…so the pair holds itself in whichever state it was last pushed into.', 'orange'),
    ...P.led(30, p('1Y').hole, 'Q', 'Q: the bit the latch remembers.'),
    ...P.led(35, p('2Y').hole, 'not Q', 'Always the opposite of Q.', 'blue'),
  );
  return {
    id: 'srlatch',
    n: 11,
    level: 3,
    title: 'SR latch: one bit of memory',
    blurb: 'Two NAND gates that remember',
    intro: [
      'Everything so far forgets: the outputs follow the inputs. Feed two gates back into each other and they **remember**.',
      'This latch has two inputs, both **active low**: pull SET low and Q becomes 1; pull RESET low and Q becomes 0. With both high, Q stays as it was. Keep both toggles on (high) except when you use one.',
    ],
    start,
    steps,
    outputs: [
      { name: 'Q', at: h('f', 30) },
      { name: 'not Q', at: h('f', 35) },
    ],
    sequential: true,
    cases: [
      { inputs: { s: false, r: true }, lit: [true, false] },
      { inputs: { s: true, r: true }, lit: [true, false] },
      { inputs: { s: true, r: false }, lit: [false, true] },
      { inputs: { s: true, r: true }, lit: [false, true] },
      { inputs: { s: false, r: true }, lit: [true, false] },
    ],
    nowTry: 'Pull both SET and RESET low at once. Both LEDs light, which is the “forbidden” state. Now release both together: which one wins is a race.',
  };
}

function flipFlop(): Lesson {
  const start = bench([
    ['d', 'toggle', 'D'],
    ['k', 'button', 'CLOCK'],
  ]);
  const P = planner(start());
  const steps: Step[] = [...P.chip('u', '74LS74', 10, 'Two D flip-flops. You’ll use the first.')];
  const p = (n: string) => P.pin('u', n);
  steps.push(
    P.tie(p('1CLR').hole, 'hi', (x) => `Wire **${x}** to the **red + rail** below: ${p('1CLR').label} clears Q when low, so keep it high.`, 'Like the mux’s enable, CLR and PRE are active low.'),
    P.tie(p('1PRE').hole, 'hi', (x) => `Wire **${x}** to the **red + rail** too: ${p('1PRE').label} would set Q when low.`, 'Tied high, they leave the clock in charge.'),
    P.link('d.OUT', p('1D').hole, (_, y) => `Wire **toggle D** to **${y}**, ${p('1D').label}.`, 'D is the value to store…'),
    P.link('k.OUT', p('1CLK').hole, (_, y) => `Wire the **CLOCK button** to **${y}**, ${p('1CLK').label}.`, '…and Q copies it at the moment the clock goes from low to high. Only then.', 'white'),
    ...P.led(30, p('1Q').hole, 'Q', 'Q shows the stored bit.'),
  );
  return {
    id: 'dff',
    n: 12,
    level: 3,
    title: 'D flip-flop: memory on a clock',
    blurb: 'A 74LS74 stores a bit on each clock edge',
    intro: [
      'A latch changes whenever its inputs say so. A **flip-flop** only listens at one instant: the **rising edge** of its clock, when it goes from 0 to 1.',
      'That is what lets a computer move in steps: every register loads on the same clock edge. Here the clock is a button you press.',
    ],
    start,
    steps,
    outputs: [{ name: 'Q', at: h('f', 30) }],
    sequential: true,
    cases: [
      { inputs: { d: true, k: false }, lit: [false] },
      { inputs: { d: true, k: true }, lit: [true] },
      { inputs: { d: true, k: false }, lit: [true] },
      { inputs: { d: false, k: false }, lit: [true] },
      { inputs: { d: false, k: true }, lit: [false] },
      { inputs: { d: false, k: false }, lit: [false] },
    ],
    nowTry: 'Remove the D wire and instead wire **1QN** (pin 6, not Q) back to **1D**. Now each press flips Q: it counts presses in ones and zeros, dividing the clock by two.',
  };
}

export const LESSONS: Lesson[] = [firstLight(), switches(), firstChip(), andOr(), nandOr(), parity(), halfAdder(), fullAdder(), fourBitAdder(), mux(), srLatch(), flipFlop()];

/** Planned lessons not built yet, shown greyed in the list. */
export const COMING = [
  'Divide by two',
  'Counting with a 161',
  'Decoder and LED bar',
  'Seven-segment display',
  'Register on a bus',
  'Adder and registers: an ALU',
  'RAM',
  'SAP-1: load a program',
];

// ------------------------------------------------------------------ progress

export const lessonById = (id: string) => LESSONS.find((l) => l.id === id);

function partMatches(p: PartInstance, t: Extract<Target, { kind: 'part' }>): 'yes' | 'backwards' | 'no' {
  if (p.type !== t.type) return 'no';
  const def = defs.get(t.type)!;
  if (def.package.kind === 'dip') return Object.entries(t.pins).every(([pin, at]) => p.pins[pin] === at) ? 'yes' : 'no';
  const [n1, n2] = Object.keys(t.pins);
  const s = (x: HoleId) => stripKey(x);
  if (s(p.pins[n1]) === s(t.pins[n1]) && s(p.pins[n2]) === s(t.pins[n2])) return 'yes';
  if (s(p.pins[n1]) === s(t.pins[n2]) && s(p.pins[n2]) === s(t.pins[n1])) return t.type === 'led' ? 'backwards' : 'yes';
  return 'no';
}

/** Is this step on the bench? An LED in the right holes but the wrong way round counts as 'backwards'. */
export function stepState(c: Circuit, step: Step): 'done' | 'backwards' | 'todo' {
  const t = step.target;
  if (t.kind === 'wire') {
    const a = stripKey(t.a);
    const b = stripKey(t.b);
    return c.wires.some((w) => {
      const x = stripKey(w.a);
      const y = stripKey(w.b);
      return (x === a && y === b) || (x === b && y === a);
    })
      ? 'done'
      : 'todo';
  }
  let back = false;
  for (const p of c.parts) {
    const m = partMatches(p, t);
    if (m === 'yes') return 'done';
    if (m === 'backwards') back = true;
  }
  return back ? 'backwards' : 'todo';
}

/** The holes to highlight for a step: where the legs or wire ends go. */
export const stepHoles = (step: Step): HoleId[] => (step.target.kind === 'wire' ? [step.target.a, step.target.b] : Object.values(step.target.pins));

/** A free hole in the same strip as `h`, or `h` itself if nothing better. */
function freeIn(h: HoleId, occ: Set<string>): HoleId | null {
  if (!occ.has(h)) return h;
  const p = parseHole(h);
  if (p.kind === 'free') return h; // a module jack takes any number of plugs
  if (p.kind === 'rail') {
    for (let d = 1; d < 50; d++) for (const q of [p.pos - d, p.pos + d]) if (q >= 1 && q <= 50 && !occ.has(railHole(p.board, p.rail, q))) return railHole(p.board, p.rail, q);
    return null;
  }
  const rows = 'abcde'.includes(p.row) ? 'abcde' : 'fghij';
  for (const r of rows) if (!occ.has(hole(p.board, r, p.col))) return hole(p.board, r, p.col);
  return null;
}

/** "Show me": the bench with this step done for you. Unchanged if the holes are taken. */
export function applyStep(c: Circuit, step: Step): Circuit {
  const occ = new Set<string>();
  for (const p of c.parts) for (const x of Object.values(p.pins)) occ.add(x);
  for (const w of c.wires) occ.add(w.a), occ.add(w.b);
  const t = step.target;
  if (t.kind === 'wire') {
    const a = freeIn(t.a, occ);
    if (!a) return c;
    occ.add(a);
    const b = freeIn(t.b, occ);
    if (!b) return c;
    const used = new Set(c.wires.map((w) => w.id));
    let n = 1;
    while (used.has(`w${n}`)) n++;
    return { ...c, wires: [...c.wires, { id: `w${n}`, a, b, color: t.color }] };
  }
  const def = defs.get(t.type)!;
  let pins: Record<string, HoleId>;
  if (def.package.kind === 'dip') {
    if (Object.values(t.pins).some((x) => occ.has(x))) return c;
    pins = t.pins;
  } else {
    // A backwards LED in the right strips is turned round rather than doubled.
    const back = c.parts.find((p) => partMatches(p, t) === 'backwards');
    if (back) return { ...c, parts: c.parts.map((p) => (p === back ? { ...p, pins: { A: p.pins.K, K: p.pins.A } } : p)) };
    pins = {};
    for (const [pin, x] of Object.entries(t.pins)) {
      const at = freeIn(x, occ);
      if (!at) return c;
      occ.add(at);
      pins[pin] = at;
    }
  }
  const prefix = def.package.kind === 'dip' ? (t.type.startsWith('dip') ? 'sw' : 'u') : t.type === 'led' ? 'd' : 'r';
  return { ...c, parts: [...c.parts, { id: nextId(prefix, c), type: t.type, pins, ...(t.props ? { props: { ...t.props } } : {}) }] };
}

export interface CaseResult {
  inputs: Record<string, boolean | boolean[]>;
  want: boolean[];
  got: boolean[];
  ok: boolean;
}

/** An output's LED: a lone LED whose anode is in that strip, or one segment of an LED bar. */
function outputReader(c: Circuit, at: HoleId): (sim: Simulator) => boolean {
  const key = stripKey(at);
  const led = c.parts.find((p) => p.type === 'led' && stripKey(p.pins.A) === key);
  if (led) return (sim) => sim.partState(led.id).lit === true;
  for (const p of c.parts) {
    if (p.type !== 'ledbar') continue;
    const pin = Object.keys(p.pins).find((n) => /^A\d+$/.test(n) && stripKey(p.pins[n]) === key);
    if (pin) return (sim) => ((sim.partState(p.id).lit as boolean[] | undefined) ?? [])[Number(pin.slice(1)) - 1] === true;
  }
  return () => false;
}

const propsFor = (type: string, v: boolean | boolean[]) => (Array.isArray(v) ? { on: v } : type === 'button' ? { pressed: v } : { on: v });

/**
 * Run the lesson's cases on a private simulator, leaving the bench alone.
 * `expand` turns the bench into what the simulator runs.
 */
export function runCheck(lesson: Lesson, c: Circuit, expand: (c: Circuit) => Circuit, registry: ConstructorParameters<typeof Simulator>[1], floating: FloatingPolicy = 'ttl'): CaseResult[] {
  const readers = lesson.outputs.map((o) => outputReader(c, o.at));
  const withInputs = (cs: Case) => ({
    ...c,
    parts: c.parts.map((p) => (p.id in cs.inputs ? { ...p, props: { ...(p.props ?? {}), ...propsFor(p.type, cs.inputs[p.id]) } } : p)),
  });
  const result = (cs: Case, sim: Simulator): CaseResult => {
    const got = readers.map((r) => r(sim));
    return { inputs: cs.inputs, want: cs.lit, got, ok: got.every((g, i) => g === cs.lit[i]) };
  };
  if (lesson.sequential) {
    const sim = new Simulator(expand(withInputs(lesson.cases[0])), registry, { floating });
    return lesson.cases.map((cs) => {
      const types = new Map(c.parts.map((p) => [p.id, p.type]));
      for (const [id, v] of Object.entries(cs.inputs)) sim.setProps(id, propsFor(types.get(id) ?? '', v));
      sim.advance(2000);
      return result(cs, sim);
    });
  }
  return lesson.cases.map((cs) => {
    const sim = new Simulator(expand(withInputs(cs)), registry, { floating });
    sim.advance(2000);
    return result(cs, sim);
  });
}

// ------------------------------------------------------------------ saved progress

const KEY = 'flatbread.lessons.v1';

export function loadDone(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { done?: string[] };
    return Array.isArray(v.done) ? v.done : [];
  } catch {
    return [];
  }
}

export function saveDone(done: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ done }));
  } catch {
    /* private mode: progress lasts this visit */
  }
}
