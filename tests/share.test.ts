import { describe, expect, it } from 'vitest';
import { benchFile, benchFromHash, compactBench, expandBench, fileName, parseBench, shareHash } from '../src/ui/share';
import { SAP1_PROGRAMS, sap1Circuit, sap1FromHash, sap1Hash } from '../src/ui/examples/sap1';
import { TEMPLATES } from '../src/ui/examples/templates';
import { OLD_LINK, OLD_LINK_BENCH } from './fixtures/oldLink';

describe('saving and sharing benches', () => {
  it('round-trips a bench through a file', () => {
    const c = sap1Circuit();
    expect(parseBench(benchFile(c))).toEqual(c);
    expect(fileName(c)).toBe('sap-1-computer.flatbread.json');
    expect(() => parseBench('{"hello":1}')).toThrow(/not a Flatbread bench/);
  });

  it('round-trips the whole SAP-1 through a share link of modest length', async () => {
    const c = sap1Circuit();
    const hash = await shareHash(c);
    expect(hash.startsWith('#f=')).toBe(true);
    expect(hash.length).toBeLessThan(10_000);
    expect(await benchFromHash(hash)).toEqual(c);
    expect(await benchFromHash('#nothing')).toBeNull();
  });

  it('round-trips every template exactly through the compact form', () => {
    for (const t of TEMPLATES) {
      const c = t.build();
      expect(expandBench(JSON.parse(JSON.stringify(compactBench(c)))), t.id).toEqual(c);
    }
  });

  it('keeps chips that sit off the usual pattern, odd wire ids and bends', () => {
    const c = sap1Circuit();
    const odd = {
      ...c,
      parts: c.parts.map((p, i) => (i === 40 ? { ...p, pins: { ...p.pins, [Object.keys(p.pins)[0]]: 'b1.a1' } } : p)),
      wires: c.wires.map((w, i) => (i === 3 ? { ...w, id: 'wzz9', bend: { x: 4, y: -7, dir: 'h' as const } } : w)),
    };
    expect(expandBench(compactBench(odd))).toEqual(odd);
  });

  it('still opens links made before the compact form', async () => {
    expect(OLD_LINK.startsWith('#b=')).toBe(true);
    expect(await benchFromHash(OLD_LINK)).toEqual(OLD_LINK_BENCH);
  });

  it('carries a SAP-1 program in a few dozen characters', () => {
    const bytes = SAP1_PROGRAMS.fibonacci.bytes;
    const hash = sap1Hash(bytes);
    expect(hash.length).toBe(38);
    expect(sap1FromHash(hash)).toEqual(bytes);
    expect(sap1FromHash('#sap1=12')).toBeNull();
  });

  it('says so when a link comes from a newer version', () => {
    expect(() => expandBench([99, [], [], [], {}])).toThrow(/newer Flatbread/);
  });
});
