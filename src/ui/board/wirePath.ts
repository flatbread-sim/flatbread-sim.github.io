import type { Pt } from './geometry';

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

/** The bow of a jumper: up for wires that run sideways, out to the side for vertical ones. */
function control(a: Pt, b: Pt): Pt {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  if (len < 30) return mid;
  const bow = Math.min(60, len * 0.22);
  let nx = -(b.y - a.y) / len;
  let ny = (b.x - a.x) / len;
  if (ny > 0 || (ny === 0 && nx > 0)) {
    nx = -nx;
    ny = -ny;
  }
  return { x: mid.x + nx * bow, y: mid.y + ny * bow };
}

const quad = (a: Pt, c: Pt, b: Pt, t: number): Pt => {
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
};

export function wirePath(style: WireStyle, a: Pt, b: Pt, seed: number): string {
  if (style === 'straight') {
    if (a.x === b.x || a.y === b.y) return `M${a.x} ${a.y} L${b.x} ${b.y}`;
    // Bench-neat: out of the hole, along a lane, into the hole.
    const lane = r1(a.y + (b.y - a.y) * (0.3 + 0.4 * rnd(seed, 1)));
    return `M${a.x} ${a.y} V${lane} H${b.x} V${b.y}`;
  }
  const c = control(a, b);
  if (style === 'curved') return `M${a.x} ${a.y} Q${r1(c.x)} ${r1(c.y)} ${b.x} ${b.y}`;

  // Spaghetti: random wobble, a sag, and a loop or two on longer runs.
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const nx = -(b.y - a.y) / len;
  const ny = (b.x - a.x) / len;
  const n = Math.max(4, Math.round(len / 30));
  const amp = 6 + Math.min(20, len / 16);
  const sag = (rnd(seed, 99) - 0.5) * Math.min(60, len / 4);
  const loopAt = len > 140 ? 1 + Math.floor(rnd(seed, 7) * (n - 2)) : -1;
  const loop2 = len > 320 ? 1 + Math.floor(rnd(seed, 13) * (n - 2)) : -1;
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
