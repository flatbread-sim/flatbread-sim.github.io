import { BlockPeek } from './BlockPeek';
import type { Logic } from '../engine/logic';
import { EepromEditor } from './EepromEditor';
import { registry, sim } from './store';
import { ChipPeek } from './lab/ChipPeek';
import { isCustom } from '../lab/model';
import { hasLsDesign, lsDesign } from '../lab/lsDesigns';
import { LsPeek } from './lab/LsPeek';

/**
 * "Inside the chip": a live peek at what a selected chip is doing. Gate
 * chips show each gate wired to its pins; counters and registers show the
 * bits they hold; the bus transceiver shows which way it is passing data.
 */

type GateKind = 'and' | 'nand' | 'or' | 'nor' | 'xor' | 'not';
const quad = (k: GateKind): Array<[string[], string, GateKind]> => [1, 2, 3, 4].map((n) => [[`${n}A`, `${n}B`], `${n}Y`, k]);

const GATES: Record<string, Array<[string[], string, GateKind]>> = {
  '74LS00': quad('nand'),
  '74LS02': quad('nor'),
  '74LS08': quad('and'),
  '74LS32': quad('or'),
  '74LS86': quad('xor'),
  '74LS04': [1, 2, 3, 4, 5, 6].map((n) => [[`${n}A`], `${n}Y`, 'not']),
};

const COLOR: Record<Logic, string> = { '1': 'var(--hi)', '0': '#6B727C', Z: 'var(--fl)', X: 'var(--danger)' };
const INK = '#E6E8EB';

export function ChipInside(props: { partId: string; type: string; pinNumber: (pin: string) => number }) {
  return (
    <>
      <Summary {...props} />
      {hasLsDesign(props.type) && <LsPeek partId={props.partId} type={props.type} />}
      <BlockPeek partId={props.partId} type={props.type} />
    </>
  );
}

function Summary({ partId, type, pinNumber }: { partId: string; type: string; pinNumber: (pin: string) => number }) {
  const v = (pin: string) => sim.pinValue(partId, pin);
  if (isCustom(type)) return <ChipPeek partId={partId} />;
  const gates = GATES[type];
  if (gates) return <Gates gates={gates} v={v} num={pinNumber} />;
  if (type === '74LS161') return <Counter partId={partId} v={v} />;
  if (type === '74LS173') return <Register partId={partId} v={v} />;
  if (type === '74LS245') return <Transceiver v={v} />;
  if (type === '74LS283') return <Adder v={v} />;
  if (type === '74LS74') return <FlipFlops partId={partId} v={v} kind="d" />;
  if (type === '74LS76' || type === '74LS107') return <FlipFlops partId={partId} v={v} kind="jk" />;
  if (type === '74LS273') return <Octal partId={partId} v={v} />;
  if (type === '74LS138') return <Decoder v={v} />;
  if (type === '74LS157') return <Mux v={v} />;
  if (type === '74LS189') return <Ram partId={partId} v={v} />;
  if (type === '28C16') return <EepromEditor partId={partId} v={v} />;
  return null;
}

export function Section({ children }: { children: React.ReactNode }) {
  return (
    <div className="fb-inside">
      <h3 className="fb-label">Inside the chip</h3>
      {children}
    </div>
  );
}

// ------------------------------------------------------------------ gates

function GateSymbol({ kind, x, y, out }: { kind: GateKind; x: number; y: number; out: Logic }) {
  const stroke = COLOR[out];
  const bubble = kind === 'nand' || kind === 'nor' || kind === 'not';
  const body =
    kind === 'and' || kind === 'nand'
      ? 'M0 0 H14 A13 13 0 0 1 14 26 H0 Z'
      : kind === 'not'
        ? 'M0 1 L22 13 L0 25 Z'
        : 'M0 0 Q16 0 28 13 Q16 26 0 26 Q7 13 0 0 Z';
  const tip = kind === 'and' || kind === 'nand' ? 27 : kind === 'not' ? 22 : 28;
  return (
    <g transform={`translate(${x} ${y})`}>
      {kind === 'xor' && <path d="M-5 0 Q2 13 -5 26" fill="none" stroke={INK} strokeWidth="1.4" />}
      <path d={body} fill="#1E2227" stroke={INK} strokeWidth="1.4" strokeLinejoin="round" />
      {bubble && <circle cx={tip + 3.5} cy="13" r="3.2" fill="#1E2227" stroke={INK} strokeWidth="1.4" />}
      <line x1={tip + (bubble ? 7 : 0)} y1="13" x2="62" y2="13" stroke={stroke} strokeWidth="2" />
    </g>
  );
}

function Gates({ gates, v, num }: { gates: Array<[string[], string, GateKind]>; v: (p: string) => Logic; num: (p: string) => number }) {
  const row = 40;
  const W = 250;
  return (
    <Section>
      <svg viewBox={`0 0 ${W} ${gates.length * row + 6}`} className="fb-inside-svg" role="img" aria-label="Gates inside the chip, with live values">
        {gates.map(([ins, out, kind], g) => {
          const y = g * row + 8;
          const gx = 92;
          return (
            <g key={out} className="fb-mono" fontSize="9.5">
              {ins.map((pin, k) => {
                const py = ins.length === 1 ? y + 13 : y + 5 + k * 16;
                return (
                  <g key={pin}>
                    <text x="0" y={py + 3.5} fill="#9AA1AB">{num(pin)}</text>
                    <text x="18" y={py + 3.5} fill={INK}>{pin}</text>
                    <line x1="44" y1={py} x2={gx} y2={py} stroke={COLOR[v(pin)]} strokeWidth="2" />
                    <circle cx="44" cy={py} r="2.2" fill={COLOR[v(pin)]} />
                  </g>
                );
              })}
              <GateSymbol kind={kind} x={gx} y={y} out={v(out)} />
              <circle cx={gx + 62} cy={y + 13} r="2.2" fill={COLOR[v(out)]} />
              <text x={gx + 70} y={y + 16.5} fill={INK}>{out}</text>
              <text x={gx + 92} y={y + 16.5} fill="#9AA1AB">{num(out)}</text>
              <text x={W - 2} y={y + 16.5} textAnchor="end" fill={COLOR[v(out)]} fontWeight="700">{v(out)}</text>
            </g>
          );
        })}
      </svg>
    </Section>
  );
}

// ------------------------------------------------------- stored values

export function Bits({ bits, labels }: { bits: Logic[]; labels: string[] }) {
  return (
    <div className="fb-bits">
      {bits.map((b, i) => (
        <div key={i} className={`fb-bit v${b}`}>
          <b>{b === 'Z' ? '–' : b}</b>
          <span>{labels[i]}</span>
        </div>
      ))}
    </div>
  );
}

export const num = (bits: Logic[]) => (bits.every((b) => b === '0' || b === '1') ? bits.reduce((n, b, i) => n | (b === '1' ? 1 << i : 0), 0) : null);

/**
 * The bits a register holds. Chips that run as gates keep them in their
 * flip-flop blocks; whole-chip models keep them in their state.
 */
function held(partId: string, type: string): Logic[] | null {
  const d = lsDesign(registry.get(type));
  if (!d || !sim.isPowered(partId)) return null;
  const blocks = d.elements.filter((e) => e.kind === 'block');
  try {
    return blocks.map((e) => sim.holeValue(`${partId}/${e.id}:Q`));
  } catch {
    return null;
  }
}

const heldNumber = (partId: string, type: string, fallback: unknown): number | null => {
  const bits = held(partId, type);
  return bits ? num(bits) : ((fallback as number | undefined) ?? null);
};

function Counter({ partId, v }: { partId: string; v: (p: string) => Logic }) {
  const q = heldNumber(partId, '74LS161', sim.partState(partId).q);
  const bits: Logic[] = q === null ? ['X', 'X', 'X', 'X'] : [3, 2, 1, 0].map((i) => (((q >> i) & 1) === 1 ? '1' : '0'));
  const mode =
    v('CLR') === '0' ? 'Clearing (CLR low)' : v('LOAD') === '0' ? 'Will load D C B A on the next rising clock' : v('ENP') === '1' && v('ENT') === '1' ? 'Counting up on each rising clock' : 'Holding (ENP or ENT low)';
  return (
    <Section>
      <Bits bits={bits} labels={['QD', 'QC', 'QB', 'QA']} />
      <p className="fb-inside-line">
        Count <b className="mono">{q === null ? '?' : q}</b> · {mode}
      </p>
      {v('RCO') === '1' && <p className="fb-inside-line">Ripple carry out is high: the count is 15.</p>}
    </Section>
  );
}

function Register({ partId, v }: { partId: string; v: (p: string) => Logic }) {
  const q = heldNumber(partId, '74LS173', sim.partState(partId).q);
  const bits: Logic[] = q === null ? ['X', 'X', 'X', 'X'] : [3, 2, 1, 0].map((i) => (((q >> i) & 1) === 1 ? '1' : '0'));
  const shown = v('M') === '0' && v('N') === '0';
  const loading = v('G1') === '0' && v('G2') === '0';
  return (
    <Section>
      <Bits bits={bits} labels={['4Q', '3Q', '2Q', '1Q']} />
      <p className="fb-inside-line">
        Holds <b className="mono">{q === null ? '?' : q}</b> · {v('CLR') === '1' ? 'Clearing (CLR high)' : loading ? 'Will load on the next rising clock' : 'Not loading (G1 or G2 high)'}
      </p>
      <p className="fb-inside-line">{shown ? 'Outputs are driving the pins.' : 'Outputs are off (high impedance): M or N is high.'}</p>
    </Section>
  );
}

function Transceiver({ v }: { v: (p: string) => Logic }) {
  const on = v('OE') === '0';
  const aToB = v('DIR') === '1';
  const A = [8, 7, 6, 5, 4, 3, 2, 1].map((i) => v(`A${i}`));
  const B = [8, 7, 6, 5, 4, 3, 2, 1].map((i) => v(`B${i}`));
  return (
    <Section>
      <div className="fb-xcvr">
        <div>
          <span className="fb-label">A side</span>
          <Bits bits={A} labels={['A8', 'A7', 'A6', 'A5', 'A4', 'A3', 'A2', 'A1']} />
        </div>
        <div className={`fb-arrow${on ? '' : ' off'}`}>{on ? (aToB ? '↓ A drives B' : '↑ B drives A') : 'Off: both sides released'}</div>
        <div>
          <span className="fb-label">B side</span>
          <Bits bits={B} labels={['B8', 'B7', 'B6', 'B5', 'B4', 'B3', 'B2', 'B1']} />
        </div>
      </div>
    </Section>
  );
}

function Adder({ v }: { v: (p: string) => Logic }) {
  const a = num(['A1', 'A2', 'A3', 'A4'].map(v));
  const b = num(['B1', 'B2', 'B3', 'B4'].map(v));
  const c = num([v('C0')]);
  const s = num(['S1', 'S2', 'S3', 'S4', 'C4'].map(v));
  const show = (n: number | null) => (n === null ? '?' : String(n));
  return (
    <Section>
      <p className="fb-sum mono">
        {show(a)} + {show(b)} + {show(c)} = <b>{show(s)}</b>
      </p>
      <Bits bits={['C4', 'S4', 'S3', 'S2', 'S1'].map(v)} labels={['C4', 'S4', 'S3', 'S2', 'S1']} />
    </Section>
  );
}

// ------------------------------------------------------- flip-flops

function FlipFlops({ partId, v, kind }: { partId: string; v: (p: string) => Logic; kind: 'd' | 'jk' }) {
  const s = sim.partState(partId);
  const row = (n: '1' | '2') => {
    const q = (s[`q${n}`] as Logic | undefined) ?? v(`${n}Q`);
    const pre = v(`${n}PRE`);
    const clr = v(`${n}CLR`);
    let mode: string;
    if (pre === '0' && clr === '0') mode = 'Preset and clear both low: Q and Q̅ forced high';
    else if (pre === '0') mode = 'Preset low: forced to 1';
    else if (clr === '0') mode = 'Clear low: forced to 0';
    else if (kind === 'd') mode = `Takes D (${v(`${n}D`)}) on the next rising clock`;
    else {
      const j = v(`${n}J`);
      const k = v(`${n}K`);
      const what = j === '1' && k === '1' ? 'toggle' : j === '1' ? 'set to 1' : k === '1' ? 'reset to 0' : j === '0' && k === '0' ? 'hold' : 'unknown';
      mode = `Will ${what} on the next falling clock`;
    }
    return (
      <div className="fb-ff" key={n}>
        <Bits bits={[q]} labels={[`${n}Q`]} />
        <span className="fb-inside-line">{mode}</span>
      </div>
    );
  };
  return <Section>{[row('1'), row('2')]}</Section>;
}

function Octal({ partId, v }: { partId: string; v: (p: string) => Logic }) {
  const q = [...((held(partId, '74LS273') ?? (sim.partState(partId).q as Logic[] | undefined)) ?? Array<Logic>(8).fill('Z'))].reverse();
  const n = num([...q].reverse());
  return (
    <Section>
      <Bits bits={q} labels={['Q8', 'Q7', 'Q6', 'Q5', 'Q4', 'Q3', 'Q2', 'Q1']} />
      <p className="fb-inside-line">
        Holds <b className="mono">{n === null ? '?' : `${n} (0x${n.toString(16).padStart(2, '0').toUpperCase()})`}</b> ·{' '}
        {v('CLR') === '0' ? 'Clearing (CLR low)' : 'Loads D1–D8 on each rising clock'}
      </p>
    </Section>
  );
}

function Decoder({ v }: { v: (p: string) => Logic }) {
  const en = v('G1') === '1' && v('G2A') === '0' && v('G2B') === '0';
  const sel = num(['A', 'B', 'C'].map(v));
  const Y = [7, 6, 5, 4, 3, 2, 1, 0];
  return (
    <Section>
      <Bits bits={Y.map((k) => v(`Y${k}`))} labels={Y.map((k) => `Y${k}`)} />
      <p className="fb-inside-line">
        {!en ? 'Disabled: every output high (needs G1 high, G2A and G2B low).' : sel === null ? 'Select inputs unknown.' : (
          <>
            C B A = <b className="mono">{sel}</b>, so <b className="mono">Y{sel}</b> is pulled low.
          </>
        )}
      </p>
    </Section>
  );
}

function Mux({ v }: { v: (p: string) => Logic }) {
  const side = v('G') === '1' ? null : v('SEL') === '0' ? 'A' : v('SEL') === '1' ? 'B' : '?';
  return (
    <Section>
      <Bits bits={['4Y', '3Y', '2Y', '1Y'].map(v)} labels={['4Y', '3Y', '2Y', '1Y']} />
      <p className="fb-inside-line">
        {side === null ? 'Strobe G̅ high: every Y held low.' : (
          <>
            Passing the <b>{side}</b> inputs to Y (SEL {side === 'A' ? 'low' : side === 'B' ? 'high' : 'unknown'}).
          </>
        )}
      </p>
    </Section>
  );
}

function Ram({ partId, v }: { partId: string; v: (p: string) => Logic }) {
  const mem = sim.partState(partId).mem as Array<number | null>;
  const addr = num(['A0', 'A1', 'A2', 'A3'].map(v));
  const cs = v('CS') === '0';
  const we = v('WE') === '0';
  return (
    <Section>
      <div className="fb-mem">
        {mem.map((w, a) => (
          <div key={a} className={`fb-word${a === addr ? (cs && we ? ' write' : ' on') : ''}`}>
            <span>{a.toString(16).toUpperCase()}</span>
            <b>{w === null ? '????' : w.toString(2).padStart(4, '0')}</b>
          </div>
        ))}
      </div>
      <p className="fb-inside-line">
        {!cs ? 'Not selected (CS̅ high): outputs off.' : we ? `Writing D4–D1 into word ${addr ?? '?'}.` : `Reading word ${addr ?? '?'}; the outputs show it inverted.`}
      </p>
    </Section>
  );
}
