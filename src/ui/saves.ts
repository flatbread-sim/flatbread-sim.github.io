import { create } from 'zustand';
import type { Circuit } from '../engine/circuit';
import { packBench, unpackBench } from './share';

/**
 * Named saves: benches kept in this browser under a name, beside the one
 * autosave of whatever is on the bench now (which stays as it was). Each save
 * is stored packed small, in the same compact form a share link carries, so
 * even a SAP-1 takes about 9 KB. They stay on this device; a file or a link
 * moves a bench elsewhere.
 */

export interface SaveEntry {
  id: string;
  name: string;
  /** When it was last written, in ms since 1970. */
  savedAt: number;
  chips: number;
}

const INDEX_KEY = 'flatbread.saves.v1';
const CURRENT_KEY = 'flatbread.saves.current';
const dataKey = (id: string) => `flatbread.save.${id}`;

function readIndex(): SaveEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(INDEX_KEY) ?? '[]') as SaveEntry[];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function readCurrent(): string | null {
  try {
    return localStorage.getItem(CURRENT_KEY);
  } catch {
    return null;
  }
}

interface Saves {
  list: SaveEntry[];
  /** The save the bench came from, or was last saved to: plain Save writes back to it. */
  current: string | null;
  /** The My benches list is open. */
  open: boolean;
}

export const useSaves = create<Saves>(() => ({ list: readIndex(), current: readCurrent(), open: false }));

function commit(list: SaveEntry[], current = useSaves.getState().current) {
  localStorage.setItem(INDEX_KEY, JSON.stringify(list));
  if (current) localStorage.setItem(CURRENT_KEY, current);
  else localStorage.removeItem(CURRENT_KEY);
  useSaves.setState({ list, current });
}

/** A bench is no longer the one it was opened from: a template, file, link or Clear replaced it. */
export function forgetCurrent() {
  if (!useSaves.getState().current) return;
  try {
    commit(useSaves.getState().list, null);
  } catch {
    useSaves.setState({ current: null });
  }
}

const chipCount = (c: Circuit) => c.parts.filter((p) => Object.keys(p.pins).length >= 8).length;
const newSaveId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const FULL = 'This browser has no room left for saves. Delete one, or use Save to file instead.';

/**
 * Save a bench under a name. With `id` it overwrites that save, otherwise it
 * makes a new one. Returns the save's id. Throws a readable error if storage is full.
 */
export async function saveBench(c: Circuit, name: string, id?: string): Promise<string> {
  const packed = await packBench(c);
  const sid = id ?? newSaveId();
  const entry: SaveEntry = { id: sid, name: name.trim() || 'My bench', savedAt: Date.now(), chips: chipCount(c) };
  const list = useSaves.getState().list.filter((e) => e.id !== sid);
  try {
    localStorage.setItem(dataKey(sid), packed);
    commit([entry, ...list], sid);
  } catch {
    throw new Error(FULL);
  }
  return sid;
}

/** The bench in a save. Throws a readable error if it is missing or damaged. */
export async function readSave(id: string): Promise<Circuit> {
  const packed = localStorage.getItem(dataKey(id));
  if (!packed) throw new Error('That save is missing from this browser.');
  try {
    return await unpackBench(packed);
  } catch (e) {
    throw new Error(`That save didn't open: ${(e as Error).message}`);
  }
}

/** Mark a save as the bench's own, once it has been opened. */
export function markCurrent(id: string) {
  try {
    commit(useSaves.getState().list, id);
  } catch {
    useSaves.setState({ current: id });
  }
}

export function renameSave(id: string, name: string) {
  const n = name.trim();
  if (!n) return;
  commit(useSaves.getState().list.map((e) => (e.id === id ? { ...e, name: n } : e)));
}

/** Delete a save. Returns a function that puts it back, for an Undo. */
export function deleteSave(id: string): () => void {
  const { list, current } = useSaves.getState();
  const at = list.findIndex((e) => e.id === id);
  if (at < 0) return () => {};
  const entry = list[at];
  const packed = localStorage.getItem(dataKey(id));
  localStorage.removeItem(dataKey(id));
  commit(
    list.filter((e) => e.id !== id),
    current === id ? null : current,
  );
  return () => {
    if (packed === null) return;
    localStorage.setItem(dataKey(id), packed);
    const now = useSaves.getState().list.filter((e) => e.id !== id);
    commit([...now.slice(0, at), entry, ...now.slice(at)], useSaves.getState().current ?? (current === id ? id : null));
  };
}
