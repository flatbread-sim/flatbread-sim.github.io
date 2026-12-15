import type { PointerEvent as RPointerEvent } from 'react';
import type { PartInstance } from '../../engine/circuit';
import type { Logic } from '../../engine/logic';
import type { PartDef } from '../../parts/types';
import { holeXY, localHoleXY, partPos, type Pt } from './geometry';
import { chipLabel } from '../../lab/model';

export const INK = '#211E1B';
export const ACCENT = 'var(--accent, #FFB703)';
export const VALUE_FILL: Record<Logic, string> = { '1': 'var(--hi, #3DD68C)', '0': '#5C6370', Z: '#A78BFA', X: '#E5483B' };

export interface PartViewProps {
  part: PartInstance;
  def: PartDef;
  selected: boolean;
  /** Live value on each pin's net. */
  value: (pin: string) => Logic;
  state: Record<string, unknown>;
  onDown: (e: RPointerEvent, part: PartInstance) => void;
  /** Interact with the part itself: flip a switch, unplug the charger. */
  onAct: (part: PartInstance, act: string, arg?: unknown) => void;
}

const xy = (h: string) => holeXY(h)!;
/** DIP parts are drawn inside their board's transform, so they use board-local positions. */
const lxy = (h: string) => localHoleXY(h) ?? { x: 0, y: 0 };

// ---------------------------------------------------------------- DIP chips

/** One metal leg per pin, each sitting in its own hole: rows f (top) and e (bottom). */
function DipLegs({ part }: { part: PartInstance }) {
  return (
    <g>
      {Object.values(part.pins).map((h) => {
        const p = lxy(h);
        return <rect key={h} x={p.x - 2.5} y={p.y - 5} width="5" height="10" rx="1.2" fill="#CDD1D7" stroke={INK} strokeWidth="0.9" />;
      })}
    </g>
  );
}

/** A chip's printed label, cut to fit its body. */
function chipText(def: PartDef, w: number) {
  const t = chipLabel(def);
  const max = Math.max(3, Math.floor((w - 12) / (def.category === 'custom' ? 5.2 : 6.4)));
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export function ChipView({ part, def, selected, value, onDown }: PartViewProps) {
  const n = def.package.kind === 'dip' ? def.package.pins : 0;
  const half = n / 2;
  const p1 = lxy(part.pins[def.pins[0].name]);
  const pn = lxy(part.pins[def.pins[half - 1].name]);
  const x0 = p1.x - 10;
  const w = pn.x - p1.x + 20;
  return (
    <g className="fb-part" onPointerDown={(e) => onDown(e, part)}>
      <DipLegs part={part} />
      <rect x={x0} y="144" width={w} height="34" rx="4" fill="#2A2C31" stroke={INK} strokeWidth="1.6" />
      <path d={`M${x0 + 0.8} 155.5a5.5 5.5 0 0 1 0 11z`} fill="#4A4D55" />
      <circle cx={x0 + 7} cy="172" r="1.6" fill="#4A4D55" />
      <text x={x0 + w / 2} y="165.5" textAnchor="middle" fontSize={def.category === 'custom' ? 8 : half > 7 ? 10 : 9} fontWeight="700" fill="#F4F1EA" className="fb-mono">
        {chipText(def, w)}
      </text>
      {selected &&
        def.pins.map((pin, i) => {
          const h = lxy(part.pins[pin.name]);
          const top = i >= half;
          return <rect key={pin.name} x={h.x - 2.5} y={top ? 135 : 177} width="5" height="10" rx="1.2" fill={VALUE_FILL[value(pin.name)]} stroke={INK} strokeWidth="0.9" />;
        })}
      {selected && <rect x={x0 - 5} y="139" width={w + 10} height="44" rx="7" fill="none" stroke={ACCENT} strokeWidth="2.2" />}
    </g>
  );
}

// -------------------------------------------------------------- DIP switch

export function DipSwitchView({ part, def, selected, onDown, onAct }: PartViewProps) {
  const n = def.pins.length / 2;
  const p1 = lxy(part.pins['1']);
  const x0 = p1.x - 10;
  const w = (n - 1) * 14 + 20;
  const on = (part.props?.on as boolean[] | undefined) ?? [];
  return (
    <g className="fb-part" onPointerDown={(e) => onDown(e, part)}>
      <DipLegs part={part} />
      <rect x={x0} y="144" width={w} height="34" rx="4" fill="#E0533F" stroke={INK} strokeWidth="1.6" />
      <text x={x0 + 4} y="151" fontSize="5" fontWeight="700" fill="#FFF3E6">ON</text>
      {Array.from({ length: n }, (_, i) => {
        const x = p1.x + i * 14;
        return (
          <g
            key={i}
            className="fb-act"
            onPointerDown={(e) => {
              e.stopPropagation();
              onAct(part, 'flip', i);
            }}
          >
            <rect x={x - 4.5} y="152" width="9" height="22" rx="2" fill="#7A2318" stroke={INK} strokeWidth="1" />
            <rect x={x - 3.5} y={on[i] ? 153 : 163} width="7" height="10" rx="1.6" fill="#fff" stroke={INK} strokeWidth="1" />
          </g>
        );
      })}
      {selected && <rect x={x0 - 5} y="139" width={w + 10} height="44" rx="7" fill="none" stroke={ACCENT} strokeWidth="2.2" />}
    </g>
  );
}


// -------------------------------------------------------------- displays

/** Segment shapes for a digit drawn in a 30 × 50 box, slanted slightly like the real thing. */
const SEG_PATHS: Record<string, string> = {
  A: 'M7 3 h16 l-2 4 h-12 z',
  B: 'M24 4 l2 3 -1.4 17 -3 2 -1.6 -3 1.3 -15 z',
  C: 'M24.3 27 l1.7 3 -1.4 16 -3 2 -1.6 -3 1.3 -15 z',
  D: 'M3 47 h16 l2 3 h-18 z',
  E: 'M3.7 27 l1.7 3 -1.3 15 -3 3 -1.1 -3 1.4 -16 z',
  F: 'M5.7 4 l1.7 3 -1.3 15 -3 3 -1.1 -3 1.4 -16 z',
  G: 'M6 24.5 h15 l2 1.5 -2 1.5 h-15 l-2 -1.5 z',
};

export function SevenSegView({ part, def, selected, state, onDown }: PartViewProps) {
  const p1 = lxy(part.pins[def.pins[0].name]);
  const x0 = p1.x - 10;
  const w = 4 * 14 + 20;
  // The display can straddle the channel at 0.3" (rows e/f) or 0.6" (e.g. c/g) spacing.
  const ys = def.pins.map((pin) => lxy(part.pins[pin.name]).y);
  const topY = Math.min(...ys);
  const botY = Math.max(...ys);
  const midY = (topY + botY) / 2;
  const bodyY = topY + 4;
  const bodyH = botY - topY - 8;
  const sc = Math.min((bodyH - 3) / 50, (w - 24) / 32);
  const lit = (state.lit as boolean[] | undefined) ?? [];
  const on = (s: string) => lit[['A', 'B', 'C', 'D', 'E', 'F', 'G', 'DP'].indexOf(s)];
  return (
    <g className="fb-part" onPointerDown={(e) => onDown(e, part)}>
      <DipLegs part={part} />
      {/* The body spans its two pin rows so every leg shows, each named on the board beside it. */}
      <rect x={x0} y={bodyY} width={w} height={bodyH} rx="4" fill="#26282D" stroke={INK} strokeWidth="1.6" />
      <g transform={`translate(${x0 + w / 2 - 16 * sc} ${midY - 25 * sc}) scale(${sc}) skewX(-6)`}>
        {Object.entries(SEG_PATHS).map(([k, d]) => (
          <path key={k} d={d} fill={on(k) ? '#FF4A3A' : '#3A2E2E'} style={on(k) ? { filter: 'drop-shadow(0 0 2px #FF4A3A)' } : undefined} />
        ))}
        <circle cx="29" cy="48" r="2.2" fill={on('DP') ? '#FF4A3A' : '#3A2E2E'} />
      </g>
      {def.pins.map((pin) => {
        const h = lxy(part.pins[pin.name]);
        const top = h.y < midY;
        const label = pin.name === 'COM2' ? 'COM' : pin.name;
        const wd = label.length * 4.6 + 4;
        return (
          <g key={pin.name} pointerEvents="none">
            <rect x={h.x - wd / 2} y={top ? h.y - 14 : h.y + 7} width={wd} height="8.5" rx="2" fill="#26282D" opacity="0.9" />
            <text x={h.x} y={top ? h.y - 7.4 : h.y + 13.6} textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#F4F1EA" className="fb-mono">
              {label}
            </text>
          </g>
        );
      })}
      {selected && <rect x={x0 - 5} y={topY - 18} width={w + 10} height={botY - topY + 36} rx="7" fill="none" stroke={ACCENT} strokeWidth="2.2" />}
    </g>
  );
}

export function LedBarView({ part, selected, state, onDown }: PartViewProps) {
  const p1 = lxy(part.pins.A1);
  const x0 = p1.x - 10;
  const w = 9 * 14 + 20;
  const lit = (state.lit as boolean[] | undefined) ?? [];
  return (
    <g className="fb-part" onPointerDown={(e) => onDown(e, part)}>
      <DipLegs part={part} />
      <rect x={x0} y="140" width={w} height="42" rx="3" fill="#26282D" stroke={INK} strokeWidth="1.6" />
      {Array.from({ length: 10 }, (_, i) => (
        <rect key={i} x={p1.x + i * 14 - 3.5} y="146" width="7" height="30" rx="1" fill={lit[i] ? '#FF4A3A' : '#3A2E2E'} style={lit[i] ? { filter: 'drop-shadow(0 0 2px #FF4A3A)' } : undefined} />
      ))}
      {selected && <rect x={x0 - 5} y="135" width={w + 10} height="52" rx="7" fill="none" stroke={ACCENT} strokeWidth="2.2" />}
    </g>
  );
}

// -------------------------------------------------------- two-leg parts

const LED_TINT: Record<string, [on: string, off: string]> = {
  red: ['#FF5A4A', '#6E2A24'],
  green: ['#3DE08F', '#1F5A3A'],
  yellow: ['#FFD23F', '#6B5A1E'],
  blue: ['#4D9BFF', '#22406B'],
  white: ['#FFFFFF', '#77736A'],
};

export function LedView({ part, selected, state, onDown }: PartViewProps) {
  const a = xy(part.pins.A);
  const k = xy(part.pins.K);
  const m = { x: (a.x + k.x) / 2, y: (a.y + k.y) / 2 };
  const [onC, offC] = LED_TINT[(part.props?.color as string) ?? 'red'] ?? LED_TINT.red;
  const lit = state.lit === true;
  return (
    <g className="fb-part" onPointerDown={(e) => onDown(e, part)}>
      {/* Straight legs; the lens has a flat on the cathode side, like a real LED. */}
      <line x1={a.x} y1={a.y} x2={m.x} y2={m.y} stroke={INK} strokeWidth="1.6" />
      <line x1={k.x} y1={k.y} x2={m.x} y2={m.y} stroke={INK} strokeWidth="1.6" />
      <circle cx={a.x} cy={a.y} r="1.8" fill={INK} />
      <circle cx={k.x} cy={k.y} r="1.8" fill={INK} />
      {lit && <circle cx={m.x} cy={m.y} r="14" fill={onC} fillOpacity="0.3" />}
      <g transform={`translate(${m.x} ${m.y}) rotate(${(Math.atan2(k.y - a.y, k.x - a.x) * 180) / Math.PI})`}>
        <path d="M 4.6 -4.6 A 6.5 6.5 0 1 0 4.6 4.6 Z" fill={lit ? onC : offC} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
      </g>
      <circle cx={m.x - 2} cy={m.y - 2.2} r="1.6" fill="#fff" fillOpacity={lit ? 0.85 : 0.25} />
      {selected && <circle cx={m.x} cy={m.y} r="10" fill="none" stroke={ACCENT} strokeWidth="2" />}
    </g>
  );
}

export function ResistorView({ part, selected, onDown }: PartViewProps) {
  const a = xy(part.pins['1']);
  const b = xy(part.pins['2']);
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI - 90;
  return (
    <g className="fb-part" onPointerDown={(e) => onDown(e, part)}>
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={INK} strokeWidth="1.6" />
      <circle cx={a.x} cy={a.y} r="1.8" fill={INK} />
      <circle cx={b.x} cy={b.y} r="1.8" fill={INK} />
      <g transform={`rotate(${angle} ${m.x} ${m.y})`}>
        <rect x={m.x - 4} y={m.y - 11} width="8" height="22" rx="4" fill="#EBCF98" stroke={INK} strokeWidth="1.2" />
        <rect x={m.x - 3} y={m.y - 8} width="6" height="2.4" fill="#FF8A1F" />
        <rect x={m.x - 3} y={m.y - 4} width="6" height="2.4" fill="#FF8A1F" />
        <rect x={m.x - 3} y={m.y} width="6" height="2.4" fill="#6E4122" />
        <rect x={m.x - 3} y={m.y + 5.5} width="6" height="2.4" fill="#D9A92A" />
      </g>
      {selected && <circle cx={m.x} cy={m.y} r="15" fill="none" stroke={ACCENT} strokeWidth="2" />}
    </g>
  );
}

// ------------------------------------------------------------- modules

/** The duct-taped USB charger. Tap the brick to unplug it; the leads fall out. */
export function ChargerView({ part, selected, onDown }: PartViewProps) {
  const at = partPos(part);
  const plugged = part.props?.plugged !== false;
  const tx = at.x + 128;
  const ty = at.y - 4;
  // Leads leave the taped splice and end in the + and − holes (or droop when unplugged).
  const tape: Pt = { x: tx - 24, y: ty + 186 };
  const red = xy(part.pins['+']);
  const black = xy(part.pins['-']);
  const lead = (from: Pt, to: Pt, droop: Pt) =>
    plugged
      ? `M${from.x} ${from.y} C${from.x + 24} ${from.y - 36} ${to.x - 30} ${to.y + 60} ${to.x} ${to.y}`
      : `M${from.x} ${from.y} C${from.x + 20} ${from.y + 10} ${droop.x - 6} ${droop.y - 22} ${droop.x} ${droop.y}`;
  const redEnd = plugged ? red : { x: tx + 16, y: ty + 236 };
  const blackEnd = plugged ? black : { x: tx - 4, y: ty + 254 };
  const T = (x: number, y: number) => `${tx + x} ${ty + y}`;
  return (
    <g className="fb-part">
      <g className="fb-act" onPointerDown={(e) => onDown(e, part)}>
        <path d={`M${T(-97, 92)} C${T(-102, 150)} ${T(-82, 186)} ${T(-52, 196)}`} fill="none" stroke={INK} strokeWidth="10" strokeLinecap="round" />
        <path d={`M${T(-97, 92)} C${T(-102, 150)} ${T(-82, 186)} ${T(-52, 196)}`} fill="none" stroke="#F4F1EA" strokeWidth="7" strokeLinecap="round" />
        <rect x={tx - 112} y={ty + 4} width="8" height="18" rx="1.5" fill="#CDD1D7" stroke={INK} strokeWidth="1.3" />
        <rect x={tx - 90} y={ty + 4} width="8" height="18" rx="1.5" fill="#CDD1D7" stroke={INK} strokeWidth="1.3" />
        <rect x={tx - 128} y={ty + 18} width="62" height="76" rx="13" fill="#F4F1EA" stroke={INK} strokeWidth="1.8" />
        <rect x={tx - 120} y={ty + 28} width="46" height="50" rx="8" fill="#E8E2D4" />
        <circle cx={tx - 97} cy={ty + 40} r="3.4" fill={plugged ? ACCENT : '#8C8577'} stroke={INK} strokeWidth="1" />
        <text x={tx - 97} y={ty + 58} textAnchor="middle" fontSize="7" fontWeight="600" fill="#6B655B" className="fb-mono">5V ⎓ 2.1A</text>
        <text x={tx - 97} y={ty + 68} textAnchor="middle" fontSize="6.5" fontWeight="600" fill="#8C8577" className="fb-mono">USB</text>
        <g transform={`rotate(-16 ${tx - 100} ${ty + 132})`}>
          <rect x={tx - 122} y={ty + 121} width="44" height="22" rx="3" fill="#F4E3A1" stroke={INK} strokeWidth="1.4" />
          <text x={tx - 100} y={ty + 137.5} textAnchor="middle" fontFamily="Caveat, 'Comic Sans MS', cursive" fontSize="17" fontWeight="700" fill={INK}>+5V</text>
        </g>
      </g>
      <path d={lead(tape, redEnd, redEnd)} fill="none" stroke={INK} strokeWidth="6.6" strokeLinecap="round" />
      <path d={lead(tape, redEnd, redEnd)} fill="none" stroke="#E5483B" strokeWidth="4.4" strokeLinecap="round" />
      <path d={lead({ x: tape.x + 2, y: tape.y + 12 }, blackEnd, blackEnd)} fill="none" stroke={INK} strokeWidth="6.6" strokeLinecap="round" />
      <path d={lead({ x: tape.x + 2, y: tape.y + 12 }, blackEnd, blackEnd)} fill="none" stroke="#3A3D44" strokeWidth="4.4" strokeLinecap="round" />
      <rect x={redEnd.x - 3} y={redEnd.y - 5} width="6" height="10" rx="1.5" fill="#CDD1D7" stroke={INK} strokeWidth="1.1" />
      <rect x={blackEnd.x - 3} y={blackEnd.y - 5} width="6" height="10" rx="1.5" fill="#CDD1D7" stroke={INK} strokeWidth="1.1" />
      <g transform={plugged ? `rotate(-18 ${tx - 39} ${ty + 194})` : `rotate(-48 ${tx - 39} ${ty + 194}) translate(-6 10)`}>
        <rect x={tx - 60} y={ty + 183} width="42" height="22" rx="5" fill="#9DA3AB" stroke={INK} strokeWidth="1.6" />
        <path d={`M${T(-50, 184)} L${T(-52, 204)} M${T(-39, 184)} L${T(-41, 204)} M${T(-28, 184)} L${T(-30, 204)}`} stroke="#C2C7CE" strokeWidth="2" />
      </g>
      {selected && <rect x={tx - 134} y={ty + 12} width="74" height="88" rx="16" fill="none" stroke={ACCENT} strokeWidth="2.2" />}
    </g>
  );
}

/** The clock module: a yellow board with a square-wave badge, speed and an output jack. */
export function ClockView({ part, selected, value, onDown }: PartViewProps) {
  const at = partPos(part);
  const high = value('OUT') === '1';
  const hz = Number(part.props?.hz ?? 1);
  const running = part.props?.running !== false;
  return (
    <g className="fb-part" transform={`translate(${at.x} ${at.y})`} onPointerDown={(e) => onDown(e, part)}>
      <rect x="0" y="0" width="60" height="58" rx="9" fill={ACCENT} stroke={INK} strokeWidth="1.8" />
      <text x="30" y="16" textAnchor="middle" fontSize="8" fontWeight="700" fill={INK} className="fb-mono">CLOCK</text>
      <path d="M11 38 h8 v-11 h10 v11 h10 v-11 h10" fill="none" stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="49" cy="14" r="3.2" fill={high ? '#fff' : '#8A6A1A'} stroke={INK} strokeWidth="1" />
      <text x="30" y="52" textAnchor="middle" fontSize="7.5" fontWeight="600" fill={INK} className="fb-mono">
        {running ? `${hz} Hz` : 'paused'}
      </text>
      <Jack x={60} y={30} />
      {selected && <rect x="-5" y="-5" width="70" height="68" rx="12" fill="none" stroke={ACCENT} strokeWidth="2.2" />}
    </g>
  );
}

/** A slide-switch tile: tap the lever to flip it. */
export function ToggleView({ part, selected, onDown, onAct }: PartViewProps) {
  const at = partPos(part);
  const on = part.props?.on === true;
  return (
    <g className="fb-part" transform={`translate(${at.x} ${at.y})`} onPointerDown={(e) => onDown(e, part)}>
      <rect x="0" y="0" width="52" height="44" rx="8" fill="#2F6FD6" stroke={INK} strokeWidth="1.6" />
      <g
        className="fb-act"
        onPointerDown={(e) => {
          e.stopPropagation();
          onAct(part, 'flip');
        }}
      >
        <rect x="10" y="9" width="26" height="14" rx="7" fill="#10204A" stroke={INK} strokeWidth="1.2" />
        <circle cx={on ? 29 : 17} cy="16" r="6" fill="#F3F1EA" stroke={INK} strokeWidth="1.2" />
      </g>
      <text x="23" y="36" textAnchor="middle" fontSize="7" fontWeight="700" fill="#EAF1FF" className="fb-mono">{on ? 'HIGH' : 'LOW'}</text>
      <Jack x={52} y={22} />
      {typeof part.props?.label === 'string' && (
        <text x="26" y="-6" textAnchor="middle" fontSize="9" fontWeight="700" className="fb-mono fb-tile-label">{part.props.label as string}</text>
      )}
      {selected && <rect x="-5" y="-5" width="62" height="54" rx="11" fill="none" stroke={ACCENT} strokeWidth="2.2" />}
    </g>
  );
}

/** A push-button tile: high only while held. */
export function ButtonView({ part, selected, onDown, onAct }: PartViewProps) {
  const at = partPos(part);
  const pressed = part.props?.pressed === true;
  return (
    <g className="fb-part" transform={`translate(${at.x} ${at.y})`} onPointerDown={(e) => onDown(e, part)}>
      <rect x="0" y="0" width="52" height="44" rx="8" fill="#3A3D44" stroke={INK} strokeWidth="1.6" />
      <g
        className="fb-act"
        onPointerDown={(e) => {
          e.stopPropagation();
          (e.target as Element).setPointerCapture?.(e.pointerId);
          onAct(part, 'press', true);
        }}
        onPointerUp={() => onAct(part, 'press', false)}
        onPointerCancel={() => onAct(part, 'press', false)}
      >
        <circle cx="23" cy="19" r="11" fill="#1F2124" stroke={INK} strokeWidth="1.2" />
        <circle cx="23" cy={pressed ? 20 : 18} r="8" fill={pressed ? '#B5372D' : '#E5483B'} stroke={INK} strokeWidth="1.2" />
      </g>
      <text x="23" y="40" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#D0D3D8" className="fb-mono">PUSH</text>
      <Jack x={52} y={22} />
      {typeof part.props?.label === 'string' && (
        <text x="26" y="-6" textAnchor="middle" fontSize="9" fontWeight="700" className="fb-mono fb-tile-label">{part.props.label as string}</text>
      )}
      {selected && <rect x="-5" y="-5" width="62" height="54" rx="11" fill="none" stroke={ACCENT} strokeWidth="2.2" />}
    </g>
  );
}

/** A module's output socket, where a jumper plugs in. */
function Jack({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x - 6} y={y - 7} width="12" height="14" rx="3" fill="#1F2124" stroke={INK} strokeWidth="1.4" />
      <circle cx={x} cy={y} r="2.6" fill="#0B0C0E" />
    </g>
  );
}

export const PART_VIEWS: Record<string, (p: PartViewProps) => React.JSX.Element> = {
  charger: ChargerView,
  clock: ClockView,
  toggle: ToggleView,
  button: ButtonView,
  led: LedView,
  resistor: ResistorView,
  dip4: DipSwitchView,
  dip8: DipSwitchView,
  '7seg': SevenSegView,
  ledbar: LedBarView,
};

export const viewFor = (def: PartDef) => PART_VIEWS[def.type] ?? (def.package.kind === 'dip' ? ChipView : null);
