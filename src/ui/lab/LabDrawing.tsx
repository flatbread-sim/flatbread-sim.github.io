import type { PointerEvent as RPointerEvent } from 'react';
import type { Logic } from '../../engine/logic';
import { chipLabel, type ChipDesign, type LabEl, type LabWire } from '../../lab/model';
import { registry } from '../store';
import { BLOCK_HEAD, BLOCK_W, elBox, elPorts, gateHeight, gateInputs, routeWires } from './geometry';

export const VALUE_STROKE: Record<Logic, string> = { '1': 'var(--hi)', '0': 'var(--lo)', Z: 'var(--fl)', X: 'var(--danger)' };

type Down<T> = (e: RPointerEvent, item: T) => void;

export interface DrawingProps {
  design: ChipDesign;
  valueOf: (ep: string) => Logic;
  sel?: { kind: 'el' | 'wire'; id: string } | null;
  wireFrom?: string | null;
  onElDown?: Down<LabEl>;
  onPortDown?: Down<string>;
  onWireDown?: Down<LabWire>;
}

const BODY = 'var(--labgate)';
const INKS = 'var(--labink)';

/** A gate symbol, ANSI style, in a 60-wide box: input leads, body from x+10 to x+50, output lead. */
function GateSymbol({ el, out }: { el: Extract<LabEl, { kind: 'gate' }>; out: Logic }) {
  const n = gateInputs(el);
  const h = gateHeight(n);
  const { x, y } = el;
  const bx = x + 10;
  const cy = y + h / 2;
  const bubble = (el.gate === 'not') || el.gate === 'nand' || el.gate === 'nor' || el.gate === 'xnor';
  const kind = el.gate === 'not' || el.gate === 'tri' ? 'not' : el.gate === 'and' || el.gate === 'nand' ? 'and' : el.gate === 'xor' || el.gate === 'xnor' ? 'xor' : 'or';
  const end = kind === 'not' ? bx + 30 : bx + 40;
  let body: string;
  if (kind === 'and') body = `M${bx} ${y}H${bx + 20}A20 ${h / 2} 0 0 1 ${bx + 20} ${y + h}H${bx}Z`;
  else if (kind === 'not') body = `M${bx} ${y - 6}L${bx + 30} ${cy}L${bx} ${y + h + 6}Z`;
  else {
    const o = kind === 'xor' ? 6 : 0;
    body = `M${bx + o} ${y}Q${bx + 28} ${y} ${bx + 40} ${cy}Q${bx + 28} ${y + h} ${bx + o} ${y + h}Q${bx + o + 10} ${cy} ${bx + o} ${y}Z`;
  }
  // Input leads reach the body's back, which curves on OR shapes.
  const back = (yy: number) => {
    if (kind === 'and' || kind === 'not') return bx;
    const t = (yy - y) / h; // 0..1 down the back curve
    const o = kind === 'xor' ? 6 : 0;
    return bx + o + 20 * t * (1 - t);
  };
  return (
    <g>
      {['A', 'B', 'C', 'D'].slice(0, n).map((p, i) => {
        const yy = y + 10 + 20 * i;
        return <line key={p} x1={x} y1={yy} x2={back(yy)} y2={yy} stroke={INKS} strokeWidth="1.6" />;
      })}
      <line x1={end + (bubble ? 7 : 0)} y1={cy} x2={x + 60} y2={cy} stroke={VALUE_STROKE[out]} strokeWidth="2.2" />
      <path d={body} fill={BODY} stroke={INKS} strokeWidth="1.8" strokeLinejoin="round" />
      {kind === 'xor' && <path d={`M${bx} ${y}Q${bx + 10} ${cy} ${bx} ${y + h}`} fill="none" stroke={INKS} strokeWidth="1.8" />}
      {bubble && <circle cx={end + 3.5} cy={cy} r="3.5" fill={BODY} stroke={INKS} strokeWidth="1.6" />}
      <text x={bx + (kind === 'not' ? 10 : kind === 'xor' ? 21 : 17)} y={cy + 3} textAnchor="middle" fontSize="7.5" fontWeight="700" fill="var(--labink)" opacity="0.55" className="fb-mono">
        {el.gate === 'not' ? '' : el.gate === 'tri' ? 'EN' : el.gate.toUpperCase()}
      </text>
    </g>
  );
}

function PinSymbol({ el, v }: { el: Extract<LabEl, { kind: 'in' | 'out' }>; v: Logic }) {
  const { x, y } = el;
  const isIn = el.kind === 'in';
  const bx = isIn ? x : x + 14;
  return (
    <g>
      <line x1={isIn ? x + 46 : x} y1={y + 10} x2={isIn ? x + 60 : x + 14} y2={y + 10} stroke={VALUE_STROKE[v]} strokeWidth="2.2" />
      <rect x={bx} y={y} width="46" height="20" rx={isIn ? 4 : 10} fill={v === '1' ? 'var(--hibg)' : BODY} stroke={v === '1' ? 'var(--hi)' : INKS} strokeWidth="1.6" />
      <circle cx={isIn ? bx + 37 : bx + 9} cy={y + 10} r="4" fill={v === '1' ? 'var(--hi)' : v === '0' ? 'var(--lo)' : v === 'Z' ? 'var(--fl)' : 'var(--danger)'} />
      <text x={isIn ? bx + 16 : bx + 29} y={y + 14} textAnchor="middle" fontSize="11" fontWeight="700" fill={v === '1' ? 'var(--text)' : 'var(--labink)'} className="fb-mono">
        {el.name.length > 5 ? `${el.name.slice(0, 4)}…` : el.name}
      </text>
    </g>
  );
}

function BlockSymbol({ el }: { el: Extract<LabEl, { kind: 'block' }> }) {
  const def = registry.get(el.type);
  const ports = elPorts(el, registry);
  const rows = Math.max(ports.filter((p) => p.side === 'l').length, ports.filter((p) => p.side === 'r').length, 1);
  const h = BLOCK_HEAD + rows * 20;
  const name = def ? chipLabel(def) : el.type;
  return (
    <g>
      <rect x={el.x + 10} y={el.y} width={BLOCK_W - 20} height={h} rx="5" fill="var(--labchip)" stroke={INKS} strokeWidth="1.8" />
      <text x={el.x + BLOCK_W / 2} y={el.y + 16} textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#F4F1EA" className="fb-mono">
        {name.length > 13 ? `${name.slice(0, 12)}…` : name}
      </text>
      {ports.map((p) => (
        <g key={p.name}>
          <line x1={p.x} y1={p.y} x2={p.side === 'l' ? p.x + 10 : p.x - 10} y2={p.y} stroke={INKS} strokeWidth="1.6" />
          <text
            x={p.side === 'l' ? p.x + 14 : p.x - 14}
            y={p.y + 3}
            textAnchor={p.side === 'l' ? 'start' : 'end'}
            fontSize="8"
            fill="#C9CED6"
            className="fb-mono"
            textDecoration={p.pin?.activeLow ? 'overline' : undefined}
          >
            {p.name}
          </text>
        </g>
      ))}
    </g>
  );
}

/** The whole schematic: wires under elements, ports on top. */
export function LabDrawing({ design, valueOf, sel, wireFrom, onElDown, onPortDown, onWireDown }: DrawingProps) {
  const els = new Map(design.elements.map((e) => [e.id, e]));
  const interactive = !!onElDown;
  const routes = routeWires(design.wires, els, registry);
  return (
    <g>
      {design.wires.map((w) => {
        const r = routes.get(w.id);
        if (!r) return null;
        const d = r.d;
        const v = valueOf(w.a);
        const on = sel?.kind === 'wire' && sel.id === w.id;
        return (
          <g key={w.id} className={interactive ? 'fb-lab-wire' : undefined} onPointerDown={onWireDown && ((e) => onWireDown(e, w))}>
            {interactive && <path d={d} fill="none" stroke="transparent" strokeWidth="12" />}
            {on && <path d={d} fill="none" stroke="var(--accent)" strokeWidth="6" opacity="0.45" strokeLinejoin="round" />}
            <path d={d} fill="none" stroke={VALUE_STROKE[v]} strokeWidth="2.2" strokeLinejoin="round" />
            {r.dots.map((p) => (
              <circle key={`${p.x},${p.y}`} cx={p.x} cy={p.y} r="3" fill={VALUE_STROKE[v]} />
            ))}
          </g>
        );
      })}
      {design.elements.map((el) => {
        const on = sel?.kind === 'el' && sel.id === el.id;
        return (
          <g key={el.id} data-el={el.id} className={interactive ? 'fb-lab-el' : undefined} onPointerDown={onElDown && ((e) => onElDown(e, el))}>
            {el.kind === 'gate' && <GateSymbol el={el} out={valueOf(`${el.id}:Y`)} />}
            {(el.kind === 'in' || el.kind === 'out') && <PinSymbol el={el} v={valueOf(`${el.id}:P`)} />}
            {el.kind === 'block' && <BlockSymbol el={el} />}
            {el.kind === 'tie' && <TieSymbol el={el} />}
            {on && <SelBox el={el} />}
          </g>
        );
      })}
      {design.elements.flatMap((el) =>
        elPorts(el, registry).map((p) => {
          const ep = `${el.id}:${p.name}`;
          const v = valueOf(ep);
          const from = wireFrom === ep;
          return (
            <g key={ep} data-ep={ep} className={interactive ? 'fb-lab-port' : undefined} onPointerDown={onPortDown && ((e) => onPortDown(e, ep))}>
              {interactive && <circle data-ep={ep} cx={p.x} cy={p.y} r="8" fill="transparent" />}
              <circle cx={p.x} cy={p.y} r={from ? 4.5 : 2.6} fill={from ? 'var(--accent)' : VALUE_STROKE[v]} stroke={from ? 'none' : 'var(--labbg)'} strokeWidth="1" pointerEvents="none" />
            </g>
          );
        }),
      )}
    </g>
  );
}

function SelBox({ el }: { el: LabEl }) {
  const b = elBox(el, registry);
  return <rect x={b.x - 6} y={b.y - 7} width={b.w + 12} height={b.h + 14} rx="7" fill="none" stroke="var(--accent)" strokeWidth="2" pointerEvents="none" />;
}

function TieSymbol({ el }: { el: Extract<LabEl, { kind: 'tie' }> }) {
  return (
    <g>
      <line x1={el.x + 22} y1={el.y + 10} x2={el.x + 40} y2={el.y + 10} stroke={VALUE_STROKE[el.level]} strokeWidth="2.2" />
      <rect x={el.x} y={el.y} width="22" height="20" rx="4" fill={BODY} stroke={INKS} strokeWidth="1.6" />
      <text x={el.x + 11} y={el.y + 14} textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--labink)" className="fb-mono">
        {el.level}
      </text>
    </g>
  );
}
