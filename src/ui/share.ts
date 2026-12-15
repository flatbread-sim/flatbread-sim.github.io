import type { Circuit } from '../engine/circuit';

/**
 * Benches outside the browser: a .flatbread.json file to download and open
 * again, and a share link that carries the whole bench in the URL's #hash,
 * deflated and base64url-encoded, so nothing is uploaded anywhere.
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

/** The `#b=…` fragment for a bench. */
export async function shareHash(c: Circuit): Promise<string> {
  const packed = await pipe(new TextEncoder().encode(JSON.stringify(c)), new CompressionStream('deflate-raw'));
  return `#b=${toB64url(packed)}`;
}

/** The bench in a `#b=…` fragment, or null if the hash holds none. */
export async function benchFromHash(hash: string): Promise<Circuit | null> {
  const m = /^#b=([A-Za-z0-9_-]+)$/.exec(hash);
  if (!m) return null;
  const raw = await pipe(fromB64url(m[1]), new DecompressionStream('deflate-raw'));
  return parseBench(new TextDecoder().decode(raw));
}
