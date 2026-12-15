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
  /** Input tile id → on (toggles) or pressed (buttons). */
  inputs: Record<string, boolean>;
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

export const LESSONS: Lesson[] = [firstLight(), switches(), firstChip(), andOr(), nandOr(), parity()];

/** Planned lessons not built yet, shown greyed in the list. */
export const COMING = [
  'Half adder',
  'Full adder from gates',
  '4-bit adder (74LS283)',
  'Mux and decoder',
  'SR latch from NANDs',
  'D latch and flip-flop',
  'Divide by two',
  'Counting with a 161',
  'Seven-segment display',
  'Register on a bus',
  'Adder and registers: an ALU',
  'RAM',
  'Program counter and clock',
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
  inputs: Record<string, boolean>;
  want: boolean[];
  got: boolean[];
  ok: boolean;
}

/**
 * Run the lesson's cases on a private simulator, leaving the bench alone.
 * `expand` turns the bench into what the simulator runs.
 */
export function runCheck(lesson: Lesson, c: Circuit, expand: (c: Circuit) => Circuit, registry: ConstructorParameters<typeof Simulator>[1], floating: FloatingPolicy = 'ttl'): CaseResult[] {
  const leds = lesson.outputs.map((o) => c.parts.find((p) => p.type === 'led' && stripKey(p.pins.A) === stripKey(o.at))?.id);
  return lesson.cases.map((cs) => {
    const parts = c.parts.map((p) => {
      if (!(p.id in cs.inputs)) return p;
      const key = p.type === 'button' ? 'pressed' : 'on';
      return { ...p, props: { ...(p.props ?? {}), [key]: cs.inputs[p.id] } };
    });
    const sim = new Simulator(expand({ ...c, parts }), registry, { floating });
    sim.advance(2000);
    const got = leds.map((id) => (id ? sim.partState(id).lit === true : false));
    return { inputs: cs.inputs, want: cs.lit, got, ok: got.every((g, i) => g === cs.lit[i]) };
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
