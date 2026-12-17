import type { Pt } from './geometry';

import type { WireBend } from '../../engine/circuit';

export type WireStyle = 'straight' | 'curved' | 'spaghetti';

const r1 = (v: number) => Math.round(v * 10) / 10;

/** A repeatable pseudo-random number in [0, 1) from two seeds. */
const rnd = (a: number, b: number) => {
  const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

/** A stable number from a wire's id, so its wiggles don't change between frames. */
export function seedOf(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return (Math.abs(h) % 9973) + 1;
}

/** A chip body on the bench, which wires go around rather than over. */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const inside = (p: Pt, rs: Rect[]) => rs.some((r) => p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1);

/** How many sample points of a path land on a chip. */
function hits(pts: Pt[], rs: Rect[]) {
  let n = 0;
  for (const p of pts) if (inside(p, rs)) n++;
  return n;
}

/** Points every few pixels along a polyline. */
function samplePoly(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 3));
    for (let k = 0; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  return out;
}

const sampleQuad = (a: Pt, c: Pt, b: Pt) => {
  const n = Math.max(24, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 3));
  return Array.from({ length: n + 1 }, (_, k) => quad(a, c, b, k / n));
};

/** The bow of a jumper: up for wires that run sideways, out to the side for vertical ones. */
function control(a: Pt, b: Pt, rs: Rect[] = []): Pt {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const base = len < 30 ? 0 : Math.min(60, len * 0.22);
  let nx = len ? -(b.y - a.y) / len : 0;
  let ny = len ? (b.x - a.x) / len : -1;
  if (ny > 0 || (ny === 0 && nx > 0)) {
    nx = -nx;
    ny = -ny;
  }
  const at = (bow: number) => ({ x: mid.x + nx * bow, y: mid.y + ny * bow });
  const first = at(base);
  if (!rs.length || !hits(sampleQuad(a, first, b), rs)) return first;
  // Arch further over the chip, or swing the other way, whichever clears it.
  let best = first;
  let bestHits = Infinity;
  // A long jumper crosses chips on a real board too: it only leans a little, never loops wide.
  const bows = len > 260 ? [base + 30, -base - 30, base + 60] : [base + 30, base + 60, -base - 30, base + 100, -base - 60, base + 150, -base - 100, base + 220, -base - 160];
  for (const bow of bows) {
    const c = at(bow);
    const h = hits(sampleQuad(a, c, b), rs);
    if (h === 0) return c;
    if (h < bestHits) {
      bestHits = h;
      best = c;
    }
  }
  return best;
}

/** A neat right-angled route that steers around chips. */
function straightRoute(a: Pt, b: Pt, seed: number, rs: Rect[], m = 7): Pt[] {
  const lane = r1(a.y + (b.y - a.y) * (0.3 + 0.4 * rnd(seed, 1)));
  const first: Pt[] = a.x === b.x || a.y === b.y ? [a, b] : [a, { x: a.x, y: lane }, { x: b.x, y: lane }, b];
  if (!rs.length || !hits(samplePoly(first), rs)) return first;
  const cands: Pt[][] = [];
  // Other lanes between and beyond the ends.
  const ys = [0.15, 0.5, 0.85, -0.25, 1.25].map((f) => r1(a.y + (b.y - a.y) * f));
  for (const r of rs) ys.push(r.y0 - m, r.y1 + m);
  for (const y of ys) cands.push([a, { x: a.x, y }, { x: b.x, y }, b]);
  // Across first, then along, then across.
  const xs = [0.5, 0.2, 0.8].map((f) => r1(a.x + (b.x - a.x) * f));
  for (const r of rs) xs.push(r.x0 - m, r.x1 + m);
  // Round the end of a whole row of chips, when they sit too close to pass between.
  if (rs.length) xs.push(Math.min(...rs.map((r) => r.x0)) - m, Math.max(...rs.map((r) => r.x1)) + m);
  for (const x of xs) cands.push([a, { x, y: a.y }, { x, y: b.y }, b]);
  // Out to a lane, round the side of the chip, back to the other end's lane.
  for (const r of rs)
    for (const x of [r.x0 - m, r.x1 + m])
      for (const [ya, yb] of [
        [r.y0 - m, r.y1 + m],
        [r.y1 + m, r.y0 - m],
      ])
        cands.push([a, { x: a.x, y: ya }, { x, y: ya }, { x, y: yb }, { x: b.x, y: yb }, b]);
  let best = first;
  let bestScore = Infinity;
  for (const c of cands) {
    const pts = samplePoly(c);
    const score = hits(pts, rs) * 1000 + pts.length;
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

const quad = (a: Pt, c: Pt, b: Pt, t: number): Pt => {
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
};

function spaghettiPoints(a: Pt, b: Pt, c: Pt, seed: number, calm: number): Pt[] {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const nx = -(b.y - a.y) / len;
  const ny = (b.x - a.x) / len;
  const n = Math.max(4, Math.round(len / 30));
  const amp = (6 + Math.min(20, len / 16)) * calm;
  const sag = (rnd(seed, 99) - 0.5) * Math.min(60, len / 4) * calm;
  const loopAt = len > 140 && calm > 0.5 ? 1 + Math.floor(rnd(seed, 7) * (n - 2)) : -1;
  const loop2 = len > 320 && calm > 0.5 ? 1 + Math.floor(rnd(seed, 13) * (n - 2)) : -1;
  const pts: Pt[] = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const q = quad(a, c, b, t);
    const off = k === 0 || k === n ? 0 : (rnd(seed, k) - 0.5) * 2 * amp + sag * Math.sin(Math.PI * t);
    pts.push({ x: q.x + nx * off, y: q.y + ny * off });
    if (k === loopAt || k === loop2) {
      const p = pts[pts.length - 1];
      const d = rnd(seed, k + 50) > 0.5 ? 1 : -1;
      const r = 7 + rnd(seed, k + 3) * 6;
      pts.push(
        { x: p.x + r, y: p.y - r * d },
        { x: p.x + 2 * r, y: p.y },
        { x: p.x + r * 0.6, y: p.y + r * d },
        { x: p.x - r * 0.2, y: p.y + r * 0.2 * d },
      );
    }
  }
  return pts;
}

/**
 * A polyline with its corners rounded off: each corner becomes a quadratic
 * through the corner point, `r` long on either side. Returns the path and
 * points along it, for checking it stays off the chips.
 */
function rounded(pts: Pt[], r: number): { d: string; along: Pt[] } {
  let d = `M${pts[0].x} ${pts[0].y}`;
  const along: Pt[] = [];
  let from = pts[0];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i];
    const prev = pts[i - 1];
    const next = pts[i + 1];
    const lin = Math.hypot(p.x - prev.x, p.y - prev.y) || 1;
    const lout = Math.hypot(next.x - p.x, next.y - p.y) || 1;
    const k = Math.min(r, lin / 2, lout / 2);
    const enter = { x: r1(p.x - ((p.x - prev.x) / lin) * k), y: r1(p.y - ((p.y - prev.y) / lin) * k) };
    const leave = { x: r1(p.x + ((next.x - p.x) / lout) * k), y: r1(p.y + ((next.y - p.y) / lout) * k) };
    d += ` L${enter.x} ${enter.y} Q${p.x} ${p.y} ${leave.x} ${leave.y}`;
    along.push(...samplePoly([from, enter]), ...sampleQuad(enter, p, leave));
    from = leave;
  }
  const end = pts[pts.length - 1];
  d += ` L${end.x} ${end.y}`;
  along.push(...samplePoly([from, end]));
  return { d, along };
}

/**
 * A curved jumper: one smooth bow when that clears the chips. When no bow
 * does, it follows a route round them with soft, rounded corners, the way a
 * real jumper gets bent around a chip.
 */
/** How much longer than the straight jump a detour round chips may be. */
const DETOUR_MAX = 3;

function curvedPath(a: Pt, b: Pt, c: Pt, seed: number, rs: Rect[]): string {
  const bow = `M${a.x} ${a.y} Q${r1(c.x)} ${r1(c.y)} ${b.x} ${b.y}`;
  if (!rs.length) return bow;
  const bowHits = hits(sampleQuad(a, c, b), rs);
  if (!bowHits) return bow;
  // Each jumper takes its own lane a few pixels out, so a bundle round a chip fans out instead of stacking.
  const route = straightRoute(a, b, seed, rs, 8 + Math.floor(rnd(seed, 5) * 5) * 2.5);
  if (hits(samplePoly(route), rs) >= bowHits) return bow;
  // A detour far longer than the jump itself (round the end of a whole row of chips) looks worse than hopping over.
  const direct = Math.hypot(b.x - a.x, b.y - a.y);
  let routeLen = 0;
  for (let i = 1; i < route.length; i++) routeLen += Math.hypot(route[i].x - route[i - 1].x, route[i].y - route[i - 1].y);
  if (routeLen > DETOUR_MAX * direct + 120) return bow;
  let best = bow;
  let bestHits = bowHits;
  for (const r of [80, 48, 28, 18, 12, 7, 3]) {
    const { d, along } = rounded(route, r);
    const h = hits(along, rs);
    if (h === 0) return d;
    if (h < bestHits) {
      bestHits = h;
      best = d;
    }
  }
  return best;
}

const cache = new Map<string, string>();

/** The midpoint of a wire's ends, which a bend is measured from. */
export const midOf = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * The corner points of a straight wire. A bend slides the middle run to
 * where it was dragged; a wire with no corner (one straight run) has nothing
 * to slide and ignores it.
 */
export function straightPoints(a: Pt, b: Pt, seed: number, rs: Rect[], bend?: WireBend): Pt[] {
  if (bend?.dir && a.x !== b.x && a.y !== b.y) {
    const m = midOf(a, b);
    if (bend.dir === 'h') {
      const y = r1(m.y + bend.y);
      return [a, { x: a.x, y }, { x: b.x, y }, b];
    }
    const x = r1(m.x + bend.x);
    return [a, { x, y: a.y }, { x, y: b.y }, b];
  }
  return straightRoute(a, b, seed, rs);
}

/** Chips near enough to a wire to matter. */
export function nearChips(style: WireStyle, a: Pt, b: Pt, chips: Rect[]) {
  const pad = Math.hypot(b.x - a.x, b.y - a.y) * 0.6 + (style === 'curved' ? 240 : 40);
  return chips.filter((r) => r.x1 > Math.min(a.x, b.x) - pad && r.x0 < Math.max(a.x, b.x) + pad && r.y1 > Math.min(a.y, b.y) - pad && r.y0 < Math.max(a.y, b.y) + pad);
}

/** A wire's path. `chips` are bodies to go around rather than over; a `bend` the user made wins over them. */
export function wirePath(style: WireStyle, a: Pt, b: Pt, seed: number, chips: Rect[] = [], bend?: WireBend): string {
  if (bend && !bend.dir && style === 'curved') {
    const m = midOf(a, b);
    return `M${a.x} ${a.y} Q${r1(m.x + bend.x)} ${r1(m.y + bend.y)} ${b.x} ${b.y}`;
  }
  if (bend?.dir && style === 'straight') {
    const pts = straightPoints(a, b, seed, [], bend);
    return `M${pts[0].x} ${pts[0].y}` + pts.slice(1).map((p) => ` L${p.x} ${p.y}`).join('');
  }
  // Only the chips near the wire matter.
  const pad = Math.hypot(b.x - a.x, b.y - a.y) * 0.6 + (style === 'curved' ? 240 : 40);
  const rs = chips.filter((r) => r.x1 > Math.min(a.x, b.x) - pad && r.x0 < Math.max(a.x, b.x) + pad && r.y1 > Math.min(a.y, b.y) - pad && r.y0 < Math.max(a.y, b.y) + pad);
  const key = `${style}|${a.x},${a.y}|${b.x},${b.y}|${seed}|${rs.map((r) => `${r.x0},${r.y0},${r.x1},${r.y1}`).join(';')}`;
  let d = cache.get(key);
  if (d === undefined) {
    d = buildPath(style, a, b, seed, rs);
    if (cache.size > 4000) cache.clear();
    cache.set(key, d);
  }
  return d;
}

function buildPath(style: WireStyle, a: Pt, b: Pt, seed: number, rs: Rect[]): string {
  if (style === 'straight') {
    // Bench-neat: out of the hole, along a lane, into the hole.
    const pts = straightRoute(a, b, seed, rs);
    return `M${pts[0].x} ${pts[0].y}` + pts.slice(1).map((p) => ` L${p.x} ${p.y}`).join('');
  }
  const c = control(a, b, rs);
  if (style === 'curved') return curvedPath(a, b, c, seed, rs);

  // Spaghetti: random wobble, a sag, and a loop or two on longer runs. Near a chip it calms down to stay off it.
  let pts: Pt[] = [];
  for (const calm of [1, 0.6, 0.3, 0]) {
    pts = spaghettiPoints(a, b, c, seed, calm);
    if (!rs.length || !hits(pts, rs)) break;
  }
  // Catmull-Rom through the points, as cubic Béziers.
  let d = `M${r1(pts[0].x)} ${r1(pts[0].y)}`;
  for (let j = 0; j < pts.length - 1; j++) {
    const p0 = pts[Math.max(0, j - 1)];
    const p1 = pts[j];
    const p2 = pts[j + 1];
    const p3 = pts[Math.min(pts.length - 1, j + 2)];
    d += ` C${r1(p1.x + (p2.x - p0.x) / 6)} ${r1(p1.y + (p2.y - p0.y) / 6)} ${r1(p2.x - (p3.x - p1.x) / 6)} ${r1(p2.y - (p3.y - p1.y) / 6)} ${r1(p2.x)} ${r1(p2.y)}`;
  }
  return d;
}

/** Bright when high, dull when low: the jumper colours from the design. */
export const WIRE_PAINT: Record<string, [high: string, low: string]> = {
  red: ['#E5483B', '#B5372D'],
  black: ['#3A3D44', '#3A3D44'],
  orange: ['#FF9F43', '#B9733A'],
  yellow: ['#FFD23F', '#B99A3A'],
  green: ['#3DD68C', '#2B8C5E'],
  blue: ['#4D9BFF', '#3462A8'],
  white: ['#FFFFFF', '#B9B6AE'],
};
