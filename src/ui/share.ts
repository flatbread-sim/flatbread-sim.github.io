import { parseHole } from '../board/breadboard';
import { dipHoles } from '../board/place';
import type { Circuit, PartInstance, Wire } from '../engine/circuit';
import { createRegistry } from '../parts/registry';

/**
 * Benches outside the browser: a .flatbread.json file to download and open
 * again, and a share link that carries the whole bench in the URL's #hash,
 * deflated and base64url-encoded, so nothing is uploaded anywhere.
 *
 * Links come in two forms. `#b=` (the first) deflates the bench's plain JSON;
 * it still opens, and always will. `#f=` (now written) deflates a compact
 * form of it first: records as short arrays, a chip as the hole of its pin 1
 * rather than every pin, and wire ids left out where they just count up.
 * About half the length. The compact form starts with its version number, so
 * a later change needs no new prefix.
 */

export const FILE_KIND = 'flatbread-bench';
export const FILE_VERSION = 1;

export function benchFile(c: Circuit): string {
  return JSON.stringify({ kind: FILE_KIND, version: FILE_VERSION, circuit: c });
}

/** A bench from a file's text: our own wrapper, or a bare circuit. Throws with a readable message. */
export function parseBench(text: string): Circuit {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('That file is not a Flatbread bench (it is not JSON).');
  }
  const obj = data as { kind?: string; circuit?: unknown };
  const c = (obj.kind === FILE_KIND ? obj.circuit : data) as Circuit;
  if (!c || !Array.isArray(c.parts) || !Array.isArray(c.wires) || !Array.isArray(c.boards)) {
    throw new Error('That file is not a Flatbread bench.');
  }
  return c;
}

export function fileName(c: Circuit): string {
  const base = (c.info?.title ?? 'bench').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'bench';
  return `${base}.flatbread.json`;
}

const toB64url = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
};

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

const COMPACT_VERSION = 2;
let builtIns: ReturnType<typeof createRegistry> | null = null;
/** Only the built-in parts are shortened: a custom chip's pinout lives in the bench itself. */
const builtIn = (type: string) => (builtIns ??= createRegistry()).get(type);

type CompactPart = [id: string, type: string, pins: Record<string, string> | string, props?: PartInstance['props']];
type CompactWire = [a: string, b: string, color?: string | 0, bend?: Wire['bend'] | 0, id?: string];

/** A chip's pins, as `<pin 1's hole>/<row of the far pins>`, if they sit exactly where placing it would put them. */
function dipAnchor(p: PartInstance): string | null {
  const def = builtIn(p.type);
  if (!def || def.package.kind !== 'dip') return null;
  const first = p.pins[def.pins[0].name];
  const last = p.pins[def.pins[def.pins.length - 1].name];
  const a = first ? parseHole(first) : null;
  const z = last ? parseHole(last) : null;
  if (a?.kind !== 'terminal' || z?.kind !== 'terminal') return null;
  const want = dipHoles(def, a.board, a.col, [a.row, z.row]);
  const same = Object.keys(want).length === Object.keys(p.pins).length && Object.entries(want).every(([k, h]) => p.pins[k] === h);
  return same ? `${first}/${z.row}` : null;
}

function undipAnchor(type: string, anchor: string): Record<string, string> {
  const def = builtIn(type);
  const m = /^(.+)\/([a-j])$/.exec(anchor);
  const a = m ? parseHole(m[1]) : null;
  if (!def || !m || a?.kind !== 'terminal') throw new Error('That link is damaged.');
  return dipHoles(def, a.board, a.col, [a.row, m[2]]);
}

/** The compact form of a bench, for links and saves. */
export function compactBench(c: Circuit): unknown[] {
  const parts: CompactPart[] = c.parts.map((p) => {
    const rec: CompactPart = [p.id, p.type, dipAnchor(p) ?? p.pins];
    if (p.props !== undefined) rec.push(p.props);
    return rec;
  });
  const wires: CompactWire[] = c.wires.map((w, i) => {
    const rec: CompactWire = [w.a, w.b, w.color ?? 0, w.bend ?? 0];
    if (w.id !== `w${i + 1}`) rec.push(w.id);
    while (rec.length > 2 && rec[rec.length - 1] === 0) rec.pop(); // trailing defaults
    return rec;
  });
  // Whatever else a bench holds comes along as it is.
  const { boards, parts: _p, wires: _w, ...rest } = c;
  return [COMPACT_VERSION, boards, parts, wires, rest];
}

/** A bench from its compact form. Throws with a readable message. */
export function expandBench(data: unknown): Circuit {
  if (!Array.isArray(data) || data[0] !== COMPACT_VERSION) throw new Error('That link was made by a newer Flatbread. Reload the page and try again.');
  const [, boards, parts, wires, rest] = data as [number, Circuit['boards'], CompactPart[], CompactWire[], Record<string, unknown>];
  const c: Circuit = {
    ...rest,
    boards,
    parts: parts.map(([id, type, pins, props]) => {
      const p: PartInstance = { id, type, pins: typeof pins === 'string' ? undipAnchor(type, pins) : pins };
      if (props !== undefined) p.props = props;
      return p;
    }),
    wires: wires.map(([a, b, color, bend, id], i) => {
      const w: Wire = { id: id ?? `w${i + 1}`, a, b };
      if (color) w.color = color;
      if (bend) w.bend = bend;
      return w;
    }),
  };
  return parseBench(JSON.stringify(c));
}

const deflate = async (text: string) => toB64url(await pipe(new TextEncoder().encode(text), new CompressionStream('deflate-raw')));
const inflate = async (b64: string) => new TextDecoder().decode(await pipe(fromB64url(b64), new DecompressionStream('deflate-raw')));

/** The bench packed small, as text: what a link carries after `#f=`, and what a named save keeps. */
export const packBench = (c: Circuit) => deflate(JSON.stringify(compactBench(c)));
export const unpackBench = async (packed: string) => expandBench(JSON.parse(await inflate(packed)));

/** The `#f=…` fragment for a bench. */
export async function shareHash(c: Circuit): Promise<string> {
  return `#f=${await packBench(c)}`;
}

/** The bench in a `#f=…` or older `#b=…` fragment, or null if the hash holds none. */
export async function benchFromHash(hash: string): Promise<Circuit | null> {
  const m = /^#([bf])=([A-Za-z0-9_-]+)$/.exec(hash);
  if (!m) return null;
  return m[1] === 'f' ? unpackBench(m[2]) : parseBench(await inflate(m[2]));
}

/** Is this hash one of ours, a bench or a SAP-1 program? */
export const isShareHash = (hash: string) => /^#(b|f|sap1)=/.test(hash);
