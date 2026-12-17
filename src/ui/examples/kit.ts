import { BUS_RAILS, hole, parseHole, RAIL_POSITIONS, railHole, stripKey, type HoleId, type Rail } from '../../board/breadboard';
import { placeDip } from '../../board/place';
import type { Board, Circuit, PartInstance, Wire } from '../../engine/circuit';
import { allParts } from '../../parts/registry';
import { railNearFree } from '../starter';
import { BOARD_W, colX, PITCH, railX, RAILSTRIP_H, ROW_Y } from '../board/geometry';

// -------------------------------------------------------------------- builder

const defs = new Map(allParts.map((d) => [d.type, d]));

type Net = { color: string; ends: HoleId[] };

export class Kit {
  boards: Board[] = [];
  parts: PartInstance[] = [];
  wires: Wire[] = [];
  private used = new Set<string>();
  private cursor = new Map<string, number>();
  private nets = new Map<string, Net>();
  private n = 0;

  board(id: string, name: string, x: number, y: number) {
    this.boards.push({ id, name, x, y });
    this.cursor.set(id, 2);
    // Top and bottom rails joined at the right-hand end, as on any real board.
    this.raw(this.rail(id, 'T+', 63), this.rail(id, 'B+', 63), 'red');
    this.raw(this.rail(id, 'T-', 62), this.rail(id, 'B-', 62), 'black');
    return id;
  }

  /**
   * A rail strip standing on end (turned 90°), its top-left corner at bench
   * (x, y): rail 7 on the left, rail 0 on the right, position 1 at the top.
   */
  railStrip(id: string, name: string, x: number, y: number) {
    const turn = (BOARD_W - RAILSTRIP_H) / 2; // a quarter turn about the centre moves the corner by this much
    this.boards.push({ id, name, kind: 'rails', x: x - turn, y: y + turn, rot: 90 });
    return id;
  }

  /** Where a hole of an upright rail strip sits on the bench (before the small grid nudge). */
  private stripAt(id: string, bit: number, pos: number) {
    const b = this.boards.find((q) => q.id === id)!;
    const dx = railX(pos) - BOARD_W / 2;
    const dy = 21 + PITCH * bit - RAILSTRIP_H / 2;
    return { x: -dy + BOARD_W / 2 + (b.x ?? 0), y: dx + RAILSTRIP_H / 2 + (b.y ?? 0) };
  }

  /** Join two upright rail strips end to end: all eight rails, bottom of `upper` to top of `lower`. */
  joinStrips(upper: string, lower: string, color: string) {
    for (const r of BUS_RAILS) {
      const a = railHole(upper, r, RAIL_POSITIONS);
      const b = railHole(lower, r, 1);
      this.claim(a, b);
      this.raw(a, b, color);
    }
  }

  private bused = new Set<string>();
  private busNets = new Map<string, { bit: number; strips: string[]; color: string }>();

  /** From now on, pins added to signal `name` are wired straight to rail `bit` of these strips. */
  busNet(name: string, bit: number, strips: string[], color: string) {
    this.busNets.set(name, { bit, strips, color });
  }

  /**
   * Wire a pin to rail `bit` of the nearest upright rail strip, at the free
   * hole most nearly level with it, as on a real bus. A strip already wired
   * to that rail needs no second jumper.
   */
  toBus(end: HoleId, bit: number, strips: string[], color: string) {
    const key = `${bit}:${stripKey(end)}`;
    if (this.bused.has(key)) return;
    this.bused.add(key);
    const at = this.at(end);
    let best: HoleId | null = null;
    let bestD = Infinity;
    for (const s of strips) {
      for (let p = 1; p <= RAIL_POSITIONS; p++) {
        const h = railHole(s, BUS_RAILS[bit], p);
        if (this.used.has(h)) continue;
        const q = this.stripAt(s, bit, p);
        const d = Math.abs(q.y - at.y) * 4 + Math.abs(q.x - at.x);
        if (d < bestD) {
          bestD = d;
          best = h;
        }
      }
    }
    if (!best) throw new Error(`Rail ${bit} is full`);
    this.used.add(best);
    this.raw(this.tap(end), best, color);
  }

  /** Power one board's rails from another's. */
  feed(from: string, to: string) {
    this.raw(this.rail(from, 'T+', 1), this.rail(to, 'T+', 1), 'red');
    this.raw(this.rail(from, 'T-', 1), this.rail(to, 'T-', 1), 'black');
  }

  rail(board: string, r: Rail, col: number) {
    return railNearFree(board, r, col, this.used);
  }

  claim(...hs: HoleId[]) {
    for (const h of hs) this.used.add(h);
  }

  raw(a: HoleId, b: HoleId, color: string) {
    this.wires.push({ id: `w${++this.n}`, a, b, color });
  }

  /** A free hole in the same strip as `h`, nearest the chip first. */
  tap(h: HoleId): HoleId {
    const p = parseHole(h);
    if (p.kind !== 'terminal') return h;
    const rows = 'abcde'.includes(p.row) ? ['e', 'd', 'c', 'b', 'a'] : ['f', 'g', 'h', 'i', 'j'];
    for (const r of rows) {
      const c = hole(p.board, r, p.col);
      if (!this.used.has(c)) {
        this.used.add(c);
        return c;
      }
    }
    throw new Error(`No free hole left in the strip of ${h}`);
  }

  chip(id: string, type: string, board: string, props?: Record<string, unknown>): Record<string, HoleId> {
    const def = defs.get(type)!;
    const half = def.package.kind === 'dip' ? def.package.pins / 2 : 0;
    const col = this.cursor.get(board)!;
    if (col + half - 1 > 63) throw new Error(`${board} is full at ${id}`);
    this.cursor.set(board, col + half + 1);
    const part = placeDip(id, def, board, col, props);
    this.parts.push(part);
    for (const h of Object.values(part.pins)) this.used.add(h);
    if (part.pins.VCC) this.hi(part.pins.VCC);
    if (part.pins.GND) this.lo(part.pins.GND);
    return part.pins;
  }

  /** The duct-taped charger plugged into a board's top rails. */
  charger(board: string) {
    const plus = railHole(board, 'T+', 1);
    const minus = railHole(board, 'T-', 1);
    this.parts.push({ id: 'psu', type: 'charger', pins: { '+': plus, '-': minus }, props: { plugged: true, pos: { x: -128, y: 4 } } });
    this.claim(plus, minus);
  }

  /** An LED straddling the channel at the next free column, with its resistor to ground. Returns its anode. */
  led(id: string, board: string, net: string, color = 'red', wire = 'green') {
    const col = this.cursor.get(board)!;
    this.cursor.set(board, col + 2);
    const a = hole(board, 'f', col);
    const k = hole(board, 'e', col);
    this.claim(a, k);
    this.parts.push({ id, type: 'led', pins: { A: a, K: k }, props: { color } });
    this.parts.push({ id: `r${id.replace(/\D+/, '')}`, type: 'resistor', pins: { '1': this.tap(k), '2': this.rail(board, 'B-', col) } });
    this.on(net, wire, a);
    return a;
  }

  /**
   * A DIP switch whose switch i drives net i: one side of every switch to +5 V,
   * the other side pulled down by a resistor and joined to its net. Off reads 0.
   */
  switches(id: string, board: string, nets: string[], color = 'orange', first = 1) {
    const n = nets.length;
    const pins = this.chip(id, n > 4 ? 'dip8' : 'dip4', board, { on: new Array(n > 4 ? 8 : 4).fill(false) });
    const size = n > 4 ? 8 : 4;
    nets.forEach((net, i) => {
      this.hi(pins[String(i + 1)]);
      const out = pins[String(2 * size - i)];
      this.pull(`r${first + i}`, out);
      this.on(net, color, out);
    });
  }

  /** Tie unused chip inputs low so nothing floats. */
  unused(pins: Record<string, HoleId>, ...names: string[]) {
    for (const n of names) this.lo(pins[n]);
  }

  /** A switch or button tile left of the boards, with a name printed on it. */
  input(id: string, type: 'toggle' | 'button', label: string, row: number, props: Record<string, unknown> = {}) {
    return this.module(id, type, { x: -150, y: 190 + row * 62 }, { ...props, label });
  }

  /** Move a board's next free column on to `col` (never back). */
  jump(board: string, col: number) {
    if (col < this.cursor.get(board)!) throw new Error(`${board} is already past column ${col}`);
    this.cursor.set(board, col);
  }

  skip(board: string, cols: number) {
    this.cursor.set(board, this.cursor.get(board)! + cols);
  }

  private top = (h: HoleId) => {
    const p = parseHole(h);
    return p.kind === 'terminal' && 'fghij'.includes(p.row);
  };

  /** Tie a pin to +5 V or ground on the nearest rail of its own half. */
  hi(h: HoleId) {
    const p = parseHole(h) as { board: string; col: number };
    this.raw(this.tap(h), this.rail(p.board, this.top(h) ? 'T+' : 'B+', p.col), 'red');
  }

  lo(h: HoleId) {
    const p = parseHole(h) as { board: string; col: number };
    this.raw(this.tap(h), this.rail(p.board, this.top(h) ? 'T-' : 'B-', p.col), 'black');
  }

  /** A pull-down (or pull-up) resistor from a pin's strip to a rail. */
  pull(id: string, h: HoleId, up = false) {
    const p = parseHole(h) as { board: string; col: number };
    const rail: Rail = this.top(h) ? (up ? 'T+' : 'T-') : up ? 'B+' : 'B-';
    this.parts.push({ id, type: 'resistor', pins: { '1': this.tap(h), '2': this.rail(p.board, rail, p.col) } });
  }

  module(id: string, type: string, pos: { x: number; y: number }, props: Record<string, unknown> = {}) {
    this.parts.push({ id, type, pins: { OUT: `${id}.OUT` }, props: { ...props, pos } });
    return `${id}.OUT`;
  }

  /**
   * A 10-LED bar showing named signals, most significant on the left. An
   * active-high signal drives an anode (cathode to ground); an active-low one
   * sinks a cathode (anode to +5 V), so a lit LED always means "asserted".
   */
  bar(id: string, board: string, leds: Array<string | null>) {
    const pins = this.chip(id, 'ledbar', board);
    leds.forEach((name, i) => {
      if (!name) return;
      const [net, low] = name.startsWith('~') ? [name.slice(1), true] : [name, false];
      const a = pins[`A${i + 1}`];
      const k = pins[`K${i + 1}`];
      if (low) {
        this.hi(a);
        this.on(net, 'blue', k);
      } else {
        this.on(net, 'green', a);
        this.lo(k);
      }
    });
  }

  /** Add pins to a named signal. Every pin on it gets joined, in board order, when the build is done. */
  on(name: string, color: string, ...ends: HoleId[]) {
    const bus = this.busNets.get(name);
    if (bus) {
      for (const h of ends) this.toBus(h, bus.bit, bus.strips, bus.color);
      return;
    }
    const net = this.nets.get(name) ?? { color, ends: [] };
    net.ends.push(...ends);
    this.nets.set(name, net);
  }

  /** Where a hole sits on the bench, near enough to order a net's jumpers by length. */
  private at(h: HoleId): { x: number; y: number } {
    const p = parseHole(h);
    if (p.kind !== 'terminal') {
      const m = this.parts.find((q) => h.startsWith(`${q.id}.`));
      const pos = (m?.props?.pos as { x: number; y: number } | undefined) ?? { x: -150, y: 0 };
      return { x: pos.x + 50, y: pos.y + 20 };
    }
    const b = this.boards.find((q) => q.id === p.board)!;
    return { x: (b.x ?? 0) + colX(p.col), y: (b.y ?? 0) + ROW_Y[p.row] };
  }

  /** The shortest chain through a net's pins, tried from every starting pin, nearest neighbour first. */
  private chain(ends: HoleId[]): HoleId[] {
    const pts = ends.map((h) => this.at(h));
    const d = (a: number, b: number) => Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y);
    let best: number[] = [];
    let bestLen = Infinity;
    for (let s = 0; s < ends.length; s++) {
      const path = [s];
      const left = new Set(ends.map((_, i) => i).filter((i) => i !== s));
      let len = 0;
      while (left.size) {
        const cur = path[path.length - 1];
        let next = -1;
        for (const i of left) if (next < 0 || d(cur, i) < d(cur, next)) next = i;
        len += d(cur, next);
        path.push(next);
        left.delete(next);
      }
      if (len < bestLen) {
        bestLen = len;
        best = path;
      }
    }
    return best.map((i) => ends[i]);
  }

  done(info?: Circuit['info']): Circuit {
    for (const net of this.nets.values()) {
      const ends = this.chain([...new Set(net.ends)]);
      // Two pins already in one strip need no jumper between them.
      for (let i = 1; i < ends.length; i++) {
        if (stripKey(ends[i]) === stripKey(ends[i - 1])) continue;
        this.raw(this.tap(ends[i - 1]), this.tap(ends[i]), net.color);
      }
    }
    return { boards: this.boards, parts: this.parts, wires: this.wires, ...(info ? { info } : {}) };
  }
}

