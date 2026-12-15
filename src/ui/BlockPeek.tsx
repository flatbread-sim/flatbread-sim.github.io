import type { Logic } from '../engine/logic';
import { useFrame } from './frame';
import { sim } from './store';

/**
 * Block diagrams for the chips that are not built from a handful of gates
 * (the bus transceiver, the RAM and the EEPROM), drawn after their
 * datasheets and coloured live from the chip on the bench.
 */

const C: Record<Logic, string> = { '1': 'var(--hi)', '0': '#6B727C', Z: 'var(--fl)', X: 'var(--danger)' };
const INK = 'var(--text)';
const DIM = 'var(--dim)';
const BOX = 'var(--panel)';
const FONT = { fontSize: 9, className: 'fb-mono' } as const;

const known = (bits: Logic[]) => bits.every((b) => b === '0' || b === '1');
const toNum = (bits: Logic[]) => (known(bits) ? bits.reduce((n, b, i) => n | (b === '1' ? 1 << i : 0), 0) : null);
const hex = (n: number | null, w: number) => (n === null ? '?'.repeat(w) : n.toString(16).toUpperCase().padStart(w, '0'));

export function BlockPeek({ partId, type }: { partId: string; type: string }) {
  useFrame((s) => s.n);
  const v = (pin: string) => sim.pinValue(partId, pin);
  const body = type === '74LS245' ? <Xcvr v={v} /> : type === '74LS189' ? <Ram partId={partId} v={v} /> : type === '28C16' ? <Eeprom partId={partId} v={v} /> : null;
  if (!body) return null;
  return (
    <details className="fb-gatepeek" open>
      <summary>Block diagram</summary>
      {!sim.isPowered(partId) && <p className="fb-dim">No power, so nothing inside is switching.</p>}
      {body}
    </details>
  );
}

/** A buffer triangle pointing right (dir 1) or left (dir -1), with an optional output bubble and enable line from above. */
function Buffer({ x, y, dir, on, out, bubble = false }: { x: number; y: number; dir: 1 | -1; on: boolean; out: Logic; bubble?: boolean }) {
  const w = 14;
  const d = dir === 1 ? `M${x} ${y - 6} L${x + w} ${y} L${x} ${y + 6} Z` : `M${x} ${y - 6} L${x - w} ${y} L${x} ${y + 6} Z`;
  const tip = x + dir * w;
  return (
    <g opacity={on ? 1 : 0.35}>
      <path d={d} fill={BOX} stroke={on ? C[out] : DIM} strokeWidth="1.4" strokeLinejoin="round" />
      {bubble && <circle cx={tip + dir * 2.6} cy={y} r="2.4" fill={BOX} stroke={on ? C[out] : DIM} strokeWidth="1.3" />}
    </g>
  );
}

function Pin({ x, y, name, value, anchor = 'start' }: { x: number; y: number; name: string; value: Logic; anchor?: 'start' | 'end' }) {
  return (
    <g {...FONT}>
      <text x={x} y={y + 3} textAnchor={anchor} fill={INK}>
        {name}
      </text>
      <text x={anchor === 'start' ? x + 26 : x - 26} y={y + 3} textAnchor={anchor} fill={C[value]} fontWeight="700">
        {value}
      </text>
    </g>
  );
}

// --------------------------------------------------------------- 74LS245

function Xcvr({ v }: { v: (p: string) => Logic }) {
  const oe = v('OE');
  const dir = v('DIR');
  const ab: Logic = oe === '0' ? dir : oe === '1' ? '0' : 'X';
  const ba: Logic = oe === '0' ? (dir === '1' ? '0' : dir === '0' ? '1' : 'X') : oe === '1' ? '0' : 'X';
  const W = 260;
  const top = 62;
  const lane = 22;
  const xa = 104;
  const xb = 156;
  return (
    <svg viewBox={`0 0 ${W} ${top + 8 * lane + 8}`} role="img" aria-label="74LS245 block diagram, live">
      {/* Enable logic: A→B = OE̅ low and DIR high; B→A = OE̅ low and DIR low. */}
      <Pin x={8} y={14} name="OE̅" value={oe} />
      <Pin x={8} y={32} name="DIR" value={dir} />
      <line x1="58" y1="14" x2="80" y2="14" stroke={C[oe]} strokeWidth="1.6" />
      <line x1="58" y1="32" x2="80" y2="32" stroke={C[dir]} strokeWidth="1.6" />
      <rect x="80" y="4" width="100" height="38" rx="5" fill={BOX} stroke={INK} strokeWidth="1.2" />
      <text x="130" y="19" textAnchor="middle" fill={INK} {...FONT}>direction</text>
      <text x="130" y="31" textAnchor="middle" fill={DIM} {...FONT}>and enable</text>
      <line x1="180" y1="16" x2="200" y2="16" stroke={C[ab]} strokeWidth="1.6" />
      <line x1="180" y1="30" x2="200" y2="30" stroke={C[ba]} strokeWidth="1.6" />
      <text x="204" y="19" fill={C[ab]} {...FONT} fontWeight="700">A→B</text>
      <text x="204" y="33" fill={C[ba]} {...FONT} fontWeight="700">B→A</text>
      {/* The two enable rails run down past every lane. */}
      <line x1={xa + 7} y1="46" x2={xa + 7} y2={top + 8 * lane - 10} stroke={C[ab]} strokeWidth="1.2" strokeDasharray="2 2" />
      <line x1={xb - 7} y1="46" x2={xb - 7} y2={top + 8 * lane - 10} stroke={C[ba]} strokeWidth="1.2" strokeDasharray="2 2" />
      {[1, 2, 3, 4, 5, 6, 7, 8].map((n, i) => {
        const y = top + i * lane;
        const a = v(`A${n}`);
        const b = v(`B${n}`);
        return (
          <g key={n}>
            <Pin x={8} y={y} name={`A${n}`} value={a} />
            <Pin x={W - 8} y={y} name={`B${n}`} value={b} anchor="end" />
            <line x1="58" y1={y} x2="88" y2={y} stroke={C[a]} strokeWidth="1.6" />
            <line x1="88" y1={y - 5} x2="88" y2={y + 5} stroke={C[a]} strokeWidth="1.6" />
            <line x1="172" y1={y} x2={W - 58} y2={y} stroke={C[b]} strokeWidth="1.6" />
            <line x1="172" y1={y - 5} x2="172" y2={y + 5} stroke={C[b]} strokeWidth="1.6" />
            <line x1="88" y1={y - 5} x2={xa} y2={y - 5} stroke={C[a]} strokeWidth="1.4" />
            <Buffer x={xa} y={y - 5} dir={1} on={ab === '1'} out={a} />
            <line x1={xa + 14} y1={y - 5} x2="172" y2={y - 5} stroke={ab === '1' ? C[a] : DIM} strokeWidth="1.4" />
            <line x1="172" y1={y + 5} x2={xb} y2={y + 5} stroke={C[b]} strokeWidth="1.4" />
            <Buffer x={xb} y={y + 5} dir={-1} on={ba === '1'} out={b} />
            <line x1={xb - 14} y1={y + 5} x2="88" y2={y + 5} stroke={ba === '1' ? C[b] : DIM} strokeWidth="1.4" />
          </g>
        );
      })}
    </svg>
  );
}

// --------------------------------------------------------------- 74LS189

function Ram({ partId, v }: { partId: string; v: (p: string) => Logic }) {
  const mem = (sim.partState(partId).mem as Array<number | null> | undefined) ?? [];
  const addrBits = ['A0', 'A1', 'A2', 'A3'].map(v);
  const addr = toNum(addrBits);
  const cs = v('CS');
  const we = v('WE');
  const write = cs === '0' && we === '0';
  const read = cs === '0' && we === '1';
  const W = 260;
  const row = 9;
  const ax = 96;
  const ay = 52;
  return (
    <svg viewBox={`0 0 ${W} ${ay + 16 * row + 62}`} role="img" aria-label="74LS189 block diagram, live">
      {/* Data in, across the top into the array. */}
      {[1, 2, 3, 4].map((n, i) => {
        const x = ax + 26 + i * 20;
        const d = v(`D${n}`);
        return (
          <g key={n}>
            <text x={x} y="10" textAnchor="middle" fill={INK} {...FONT}>
              D{n}
            </text>
            <text x={x} y="21" textAnchor="middle" fill={C[d]} {...FONT} fontWeight="700">
              {d}
            </text>
            <line x1={x} y1="25" x2={x} y2={ay - 2} stroke={write ? C[d] : DIM} strokeWidth="1.4" />
          </g>
        );
      })}
      {/* Control. */}
      <Pin x={8} y={12} name="CS̅" value={cs} />
      <Pin x={8} y={28} name="WE̅" value={we} />
      <text x={W - 8} y="14" textAnchor="end" fill={write ? 'var(--accent)' : read ? 'var(--hi)' : DIM} {...FONT} fontWeight="700">
        {write ? 'WRITE' : read ? 'READ' : cs === '1' ? 'OFF' : '?'}
      </text>
      {/* Address in, through the decoder, to one row. */}
      {addrBits
        .map((b, i) => ({ b, i }))
        .reverse()
        .map(({ b, i }, k) => (
          <g key={i}>
            <Pin x={8} y={ay + 18 + k * 16} name={`A${i}`} value={b} />
            <line x1="56" y1={ay + 18 + k * 16} x2="64" y2={ay + 18 + k * 16} stroke={C[b]} strokeWidth="1.4" />
          </g>
        ))}
      <rect x="64" y={ay} width="24" height={16 * row} rx="4" fill={BOX} stroke={INK} strokeWidth="1.2" />
      <text x="76" y={ay + 8 * row} textAnchor="middle" fill={DIM} {...FONT} transform={`rotate(-90 76 ${ay + 8 * row})`}>
        1 of 16
      </text>
      {/* The array: sixteen 4-bit words, the addressed one lit. */}
      <rect x={ax} y={ay} width="96" height={16 * row} rx="3" fill={BOX} stroke={INK} strokeWidth="1.2" />
      {Array.from({ length: 16 }, (_, a) => {
        const y = ay + a * row;
        const w = mem[a];
        const on = a === addr;
        return (
          <g key={a} {...FONT} fontSize={7.5}>
            {on && <rect x={ax + 1} y={y + 0.5} width="94" height={row - 1} fill={write ? 'var(--accent)' : 'var(--hi)'} opacity="0.25" />}
            <line x1="88" y1={y + row / 2} x2={ax} y2={y + row / 2} stroke={on ? C['1'] : 'transparent'} strokeWidth="1.2" />
            <text x={ax + 4} y={y + 7} fill={DIM}>
              {a.toString(16).toUpperCase()}
            </text>
            {[0, 1, 2, 3].map((bit) => (
              <text key={bit} x={ax + 26 + bit * 20} y={y + 7} textAnchor="middle" fill={w == null ? C.X : (w >> bit) & 1 ? C['1'] : INK}>
                {w == null ? '?' : (w >> bit) & 1}
              </text>
            ))}
          </g>
        );
      })}
      {/* Inverting three-state outputs, on only while reading. */}
      {[1, 2, 3, 4].map((n, i) => {
        const x = ax + 26 + i * 20;
        const q = v(`Q${n}`);
        const y0 = ay + 16 * row;
        return (
          <g key={n}>
            <line x1={x} y1={y0} x2={x} y2={y0 + 8} stroke={read ? INK : DIM} strokeWidth="1.2" />
            <g transform={`translate(${x} ${y0 + 8}) rotate(90)`}>
              <Buffer x={0} y={0} dir={1} on={read} out={q} bubble />
            </g>
            <line x1={x} y1={y0 + 27} x2={x} y2={y0 + 34} stroke={C[q]} strokeWidth="1.4" />
            <text x={x} y={y0 + 44} textAnchor="middle" fill={INK} {...FONT}>
              Q̅{n}
            </text>
            <text x={x} y={y0 + 55} textAnchor="middle" fill={C[q]} {...FONT} fontWeight="700">
              {q === 'Z' ? 'off' : q}
            </text>
          </g>
        );
      })}
      <text x={W - 8} y={ay + 16 * row + 26} textAnchor="end" fill={DIM} {...FONT}>
        word {addr === null ? '?' : hex(addr, 1)}
      </text>
    </svg>
  );
}

// ----------------------------------------------------------------- 28C16

function Eeprom({ partId, v }: { partId: string; v: (p: string) => Logic }) {
  const ce = v('CE');
  const oe = v('OE');
  const we = v('WE');
  const aBits = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10'].map(v);
  const addr = toNum(aBits);
  const mem = sim.partState(partId).mem as number[] | undefined;
  const byte = addr === null || !mem ? null : mem[addr];
  const reading = ce === '0' && oe === '0' && we === '1';
  const writing = ce === '0' && oe === '1' && we === '0';
  const mode = ce === '1' ? 'STANDBY' : reading ? 'READ' : writing ? 'WRITE' : 'OUTPUTS OFF';
  const io = [7, 6, 5, 4, 3, 2, 1, 0].map((n) => v(`IO${n}`));
  const W = 260;
  return (
    <svg viewBox={`0 0 ${W} 232`} role="img" aria-label="28C16 block diagram, live">
      {/* Address bus in from the left: row decoder (A4–A10) and column decoder (A0–A3). */}
      <text x="8" y="12" fill={DIM} {...FONT}>
        address
      </text>
      {aBits
        .map((b, i) => ({ b, i }))
        .reverse()
        .map(({ b, i }, k) => (
          <g key={i} {...FONT} fontSize={7.5}>
            <text x="8" y={26 + k * 11} fill={INK}>
              A{i}
            </text>
            <text x="30" y={26 + k * 11} fill={C[b]} fontWeight="700">
              {b}
            </text>
            <line x1="40" y1={23 + k * 11} x2="52" y2={23 + k * 11} stroke={C[b]} strokeWidth="1.2" />
          </g>
        ))}
      <rect x="52" y="16" width="30" height="74" rx="4" fill={BOX} stroke={INK} strokeWidth="1.2" />
      <text x="67" y="53" textAnchor="middle" fill={DIM} {...FONT} transform="rotate(-90 67 53)">
        row dec.
      </text>
      <rect x="52" y="94" width="30" height="44" rx="4" fill={BOX} stroke={INK} strokeWidth="1.2" />
      <text x="67" y="116" textAnchor="middle" fill={DIM} {...FONT} transform="rotate(-90 67 116)">
        col dec.
      </text>
      {/* The cell array, with the addressed byte. */}
      <rect x="92" y="16" width="112" height="122" rx="4" fill={BOX} stroke={INK} strokeWidth="1.2" />
      <text x="148" y="34" textAnchor="middle" fill={DIM} {...FONT}>
        2048 × 8 cells
      </text>
      <text x="148" y="66" textAnchor="middle" fill={INK} {...FONT} fontSize={11}>
        [{hex(addr, 3)}]
      </text>
      <text x="148" y="94" textAnchor="middle" fill={reading ? 'var(--hi)' : INK} {...FONT} fontSize={20} fontWeight="700">
        {byte == null ? '??' : hex(byte, 2)}
      </text>
      <text x="148" y="114" textAnchor="middle" fill={DIM} {...FONT}>
        {byte == null ? '' : byte.toString(2).padStart(8, '0')}
      </text>
      {/* Control logic. */}
      <rect x="212" y="16" width="40" height="74" rx="4" fill={BOX} stroke={INK} strokeWidth="1.2" />
      {(
        [
          ['CE̅', ce],
          ['OE̅', oe],
          ['WE̅', we],
        ] as const
      ).map(([n, val], k) => (
        <g key={n} {...FONT} fontSize={8}>
          <text x="216" y={32 + k * 20} fill={INK}>
            {n}
          </text>
          <text x="248" y={32 + k * 20} textAnchor="end" fill={C[val]} fontWeight="700">
            {val}
          </text>
        </g>
      ))}
      <text x="232" y="104" textAnchor="middle" fill={writing ? 'var(--accent)' : reading ? 'var(--hi)' : DIM} {...FONT} fontSize={8} fontWeight="700">
        {mode}
      </text>
      {/* Output buffers, then the I/O pins. */}
      {io.map((b, k) => {
        const x = 106 + k * 12.5;
        const n = 7 - k;
        return (
          <g key={n}>
            <line x1={x} y1="138" x2={x} y2="150" stroke={reading ? INK : DIM} strokeWidth="1.1" />
            <g transform={`translate(${x} 150) rotate(90)`}>
              <Buffer x={0} y={0} dir={1} on={reading} out={b} />
            </g>
            <line x1={x} y1="164" x2={x} y2="176" stroke={C[b]} strokeWidth="1.3" />
            <text x={x} y="190" textAnchor="middle" fill={INK} {...FONT} fontSize={7.5}>
              {n}
            </text>
            <text x={x} y="202" textAnchor="middle" fill={C[b]} {...FONT} fontSize={8} fontWeight="700">
              {b === 'Z' ? '–' : b}
            </text>
          </g>
        );
      })}
      <text x="96" y="190" textAnchor="end" fill={DIM} {...FONT} fontSize={7.5}>
        IO
      </text>
      <text x="8" y="224" fill={DIM} {...FONT} fontSize={7.5}>
        {writing ? 'A rising WE̅ stores the IO byte at this address.' : reading ? 'Driving the addressed byte onto IO7–IO0.' : 'IO pins released (high impedance).'}
      </text>
    </svg>
  );
}
