import { beforeAll, describe, expect, it } from 'vitest';
import { sap1Circuit } from '../src/ui/examples/sap1';
import { starterCircuit } from '../src/ui/starter';

// Saves live in localStorage; tests run without a browser, so give them a plain one.
const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
};

let saves: typeof import('../src/ui/saves');
beforeAll(async () => {
  saves = await import('../src/ui/saves');
});

describe('named saves', () => {
  it('saves, lists newest first, and reopens a bench exactly', async () => {
    const a = await saves.saveBench(starterCircuit(), 'Counter');
    const b = await saves.saveBench(sap1Circuit(), '  SAP-1 with fib ');
    const { list, current } = saves.useSaves.getState();
    expect(list.map((e) => e.name)).toEqual(['SAP-1 with fib', 'Counter']);
    expect(current).toBe(b);
    expect(list[0].chips).toBeGreaterThan(30);
    expect(await saves.readSave(a)).toEqual(starterCircuit());
    expect(await saves.readSave(b)).toEqual(sap1Circuit());
    expect(store.get(`flatbread.save.${b}`)!.length).toBeLessThan(10_000); // packed, not plain JSON
  });

  it('overwrites in place, renames, and forgets which save is on the bench', async () => {
    const id = await saves.saveBench(starterCircuit(), 'Mine');
    const before = saves.useSaves.getState().list.length;
    await saves.saveBench(sap1Circuit(), 'Mine', id);
    expect(saves.useSaves.getState().list.length).toBe(before);
    expect(await saves.readSave(id)).toEqual(sap1Circuit());
    saves.renameSave(id, 'Renamed');
    expect(saves.useSaves.getState().list.find((e) => e.id === id)!.name).toBe('Renamed');
    saves.forgetCurrent();
    expect(saves.useSaves.getState().current).toBeNull();
  });

  it('deletes, and Undo puts the save back where it was', async () => {
    const ids = saves.useSaves.getState().list.map((e) => e.id);
    const undo = saves.deleteSave(ids[1]);
    expect(saves.useSaves.getState().list.map((e) => e.id)).toEqual(ids.filter((x) => x !== ids[1]));
    await expect(saves.readSave(ids[1])).rejects.toThrow(/missing/);
    undo();
    expect(saves.useSaves.getState().list.map((e) => e.id)).toEqual(ids);
    expect(await saves.readSave(ids[1])).toBeTruthy();
  });

  it('says so when storage is full', async () => {
    const real = globalThis.localStorage.setItem;
    globalThis.localStorage.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    await expect(saves.saveBench(starterCircuit(), 'Too much')).rejects.toThrow(/no room left/);
    globalThis.localStorage.setItem = real;
  });
});
