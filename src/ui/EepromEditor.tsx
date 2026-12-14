import { useState } from 'react';
import type { Logic } from '../engine/logic';
import { EEPROM_SIZE, parseHex, toHex } from '../parts/chipsSap';
import { Section, num } from './ChipInside';
import { sim, useStore } from './store';

const PAGE = 128; // 16 rows of 8 bytes fit the inspector's width
const hex2 = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
const hex3 = (n: number) => n.toString(16).padStart(3, '0').toUpperCase();

/**
 * The 28C16's contents: a page of bytes you can edit one by one, the byte the
 * address pins point at highlighted, and a box to paste a whole hex dump.
 */
export function EepromEditor({ partId, v }: { partId: string; v: (p: string) => Logic }) {
  const data = useStore((s) => s.circuit.parts.find((p) => p.id === partId)?.props?.data ?? '');
  const state = sim.partState(partId);
  // An unpowered chip has not re-read its props yet, so show the props then.
  const mem = state.src === data && state.mem ? (state.mem as number[]) : parseHex(data);
  const addr = num(['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10'].map(v));
  const [page, setPage] = useState(() => (addr === null ? 0 : Math.floor(addr / PAGE)));
  const [editing, setEditing] = useState<number | null>(null);
  const [paste, setPaste] = useState<string | null>(null);
  const pages = EEPROM_SIZE / PAGE;

  const commit = (next: number[]) => useStore.getState().setProps(partId, { data: toHex(next) });
  const setByte = (a: number, text: string) => {
    const b = parseInt(text, 16);
    if (Number.isNaN(b) || b < 0 || b > 255) return;
    commit(mem.map((x, k) => (k === a ? b : x)));
  };
  const reading = v('CE') === '0' && v('OE') === '0' && v('WE') === '1';

  return (
    <Section>
      <div className="fb-ee-head">
        <button className="fb-mini" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(page - 1)}>
          ‹
        </button>
        <span className="mono">
          {hex3(page * PAGE)}–{hex3(page * PAGE + PAGE - 1)}
        </span>
        <button className="fb-mini" aria-label="Next page" disabled={page === pages - 1} onClick={() => setPage(page + 1)}>
          ›
        </button>
        {addr !== null && Math.floor(addr / PAGE) !== page && (
          <button className="fb-mini" onClick={() => setPage(Math.floor(addr / PAGE))}>
            Go to {hex3(addr)}
          </button>
        )}
      </div>
      <div className="fb-ee" role="grid" aria-label="EEPROM contents">
        {Array.from({ length: PAGE / 8 }, (_, r) => {
          const base = page * PAGE + r * 8;
          return (
            <div className="fb-ee-row" role="row" key={base}>
              <span className="fb-ee-addr">{hex3(base)}</span>
              {Array.from({ length: 8 }, (_, c) => {
                const a = base + c;
                const cls = `fb-ee-byte${a === addr ? (reading ? ' on' : ' at') : ''}${mem[a] === 0xff ? ' blank' : ''}`;
                return editing === a ? (
                  <input
                    key={a}
                    className="fb-ee-byte edit"
                    autoFocus
                    maxLength={2}
                    defaultValue={hex2(mem[a])}
                    onFocus={(e) => e.currentTarget.select()}
                    onBlur={(e) => {
                      setByte(a, e.currentTarget.value);
                      setEditing(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === 'Tab') {
                        e.preventDefault();
                        setByte(a, e.currentTarget.value);
                        setEditing(a + 1 < EEPROM_SIZE && e.key === 'Tab' ? a + 1 : null);
                      }
                      if (e.key === 'Escape') setEditing(null);
                    }}
                  />
                ) : (
                  <button key={a} role="gridcell" className={cls} title={`Address ${hex3(a)}`} onClick={() => setEditing(a)}>
                    {hex2(mem[a])}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
      <p className="fb-inside-line">
        {addr === null ? 'Address pins unknown.' : reading ? <>Reading <b className="mono">{hex3(addr)}</b> = <b className="mono">{hex2(mem[addr])}</b></> : <>Address <b className="mono">{hex3(addr)}</b> · outputs off (needs CE̅ and OE̅ low, WE̅ high)</>}
      </p>
      {paste === null ? (
        <div className="fb-actions">
          <button onClick={() => setPaste('')}>Paste hex…</button>
          <button onClick={() => commit(parseHex(''))}>Erase all</button>
        </div>
      ) : (
        <div className="fb-ee-paste">
          <textarea
            className="mono"
            rows={4}
            placeholder="Bytes from address 000, e.g. 1F 2E 3D …"
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
          />
          <div className="fb-actions">
            <button
              onClick={() => {
                commit(parseHex(paste));
                setPaste(null);
              }}
            >
              Load
            </button>
            <button onClick={() => setPaste(null)}>Cancel</button>
          </div>
        </div>
      )}
    </Section>
  );
}
