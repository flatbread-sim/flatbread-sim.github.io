import { describe, expect, it } from 'vitest';
import { benchFile, benchFromHash, fileName, parseBench, shareHash } from '../src/ui/share';
import { sap1Circuit } from '../src/ui/examples/sap1';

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
    expect(hash.length).toBeLessThan(40_000);
    expect(await benchFromHash(hash)).toEqual(c);
    expect(await benchFromHash('#nothing')).toBeNull();
  });
});
