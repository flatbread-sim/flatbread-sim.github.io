import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { HoleId } from '../../board/breadboard';
import type { PartInstance } from '../../engine/circuit';
import { useFrame } from '../frame';
import { dipCandidate, moduleCandidate, movedCandidate, placeKind, twoLegCandidate, type Candidate } from '../placement';
import { addPart, addWire, occupancy, registry, sim, updatePart, useStore } from '../store';
import { BoardBase } from './BoardBase';
import { Smoke } from './Smoke';
import { stripKey } from '../../board/breadboard';
import { boardHoles, holeXY, JACKS, nearestHole, partPos, type Pt } from './geometry';
import { ACCENT, INK, viewFor } from './Parts';
import { seedOf, WIRE_PAINT, wirePath } from './wirePath';

const BOARD = 'b1';

/** One end of a placed wire, picked up to move it to another hole. */
type WireEnd = { wire: string; end: 'a' | 'b' };
/** Everything on the bench, with a margin: the charger and modules sit left of the board. */
const HOME = { x: -150, y: -20, w: 1130, h: 370 };
/** On a narrow screen, start zoomed on the left of the bench; drag to pan. */
const HOME_NARROW = { x: -145, y: -10, w: 470, h: 350 };
const home = () => (window.innerWidth < 820 ? HOME_NARROW : HOME);

type Drag =
  | { kind: 'maybe'; start: Pt; client: Pt; part: PartInstance | null; end: WireEnd | null }
  | { kind: 'wireEnd'; end: WireEnd }
  | { kind: 'pan'; client: Pt; view: typeof HOME }
  | { kind: 'move'; start: Pt; orig: PartInstance; cand: Candidate | null };

export function BoardView() {
  useFrame((s) => s.n);
  const circuit = useStore((s) => s.circuit);
  const tool = useStore((s) => s.tool);
  const selected = useStore((s) => s.selected);
  const wireFrom = useStore((s) => s.wireFrom);
  const wireStyle = useStore((s) => s.wireStyle);
  const wireColor = useStore((s) => s.wireColor);
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState(home);
  const [pointer, setPointer] = useState<Pt | null>(null);
  const [moveCand, setMoveCand] = useState<Candidate | null>(null);
  const drag = useRef<Drag | null>(null);
  const downPart = useRef<PartInstance | null>(null);
  const downEnd = useRef<WireEnd | null>(null);
  const [dragEnd, setDragEnd] = useState<WireEnd | null>(null);
  const [hoverWire, setHoverWire] = useState<string | null>(null);
  const hoverHole = useStore((s) => s.hoverHole);
  const touches = useRef(new Map<number, Pt>());
  const pinch = useRef<{ dist: number; view: typeof HOME; mid: Pt } | null>(null);

  const toSvg = useCallback((cx: number, cy: number): Pt => {
    const svg = svgRef.current!;
    const m = svg.getScreenCTM()!.inverse();
    const p = new DOMPoint(cx, cy).matrixTransform(m);
    return { x: p.x, y: p.y };
  }, []);

  /** Units per screen pixel at the current zoom. */
  const unitsPerPx = () => 1 / (svgRef.current?.getScreenCTM()?.a ?? 1);

  // Wheel and trackpad zoom, centred on the pointer.
  useEffect(() => {
    const svg = svgRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const at = toSvg(e.clientX, e.clientY);
      const k = Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      setView((v) => zoomAbout(v, at, k));
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [toSvg]);

  const jackAt = (pt: Pt): HoleId | null => {
    for (const p of circuit.parts) {
      const jacks = JACKS[p.type];
      if (!jacks) continue;
      const at = partPos(p);
      for (const [pin, j] of Object.entries(jacks)) if (Math.hypot(at.x + j.x - pt.x, at.y + j.y - pt.y) < 10) return `${p.id}.${pin}`;
    }
    return null;
  };
  const holeAt = (pt: Pt) => jackAt(pt) ?? nearestHole(BOARD, pt);

  // ------------------------------------------------------------ tapping

  const tap = (pt: Pt, part: PartInstance | null) => {
    const st = useStore.getState();
    if (tool.kind === 'select') {
      if (part?.type === 'charger') st.setProps(part.id, { plugged: part.props?.plugged === false });
      st.select(part ? { kind: 'part', id: part.id } : null);
      return;
    }
    const h = holeAt(pt);
    if (tool.kind === 'wire') {
      if (!h) return;
      if (!wireFrom) {
        if (isFree(h)) st.setWireFrom(h);
        return;
      }
      if (h === wireFrom) return st.setWireFrom(null);
      if (!isFree(h)) return;
      st.edit((c) => addWire(c, { a: wireFrom, b: h, color: wireColor }));
      st.setWireFrom(null);
      return;
    }
    // Placing a part from the palette.
    const def = registry.get(tool.type)!;
    const kind = placeKind(def);
    if (kind === 'module') {
      const cand = moduleCandidate(def, pt, circuit);
      st.edit((c) => addPart(c, cand.part));
      st.select({ kind: 'part', id: cand.part.id });
      st.setTool({ kind: 'select' });
    } else if (kind === 'dip') {
      const cand = dipCandidate(def, BOARD, pt, circuit, undefined, def.type.startsWith('dip') ? { on: Array(def.pins.length / 2).fill(false) } : undefined);
      if (!cand.ok) return;
      st.edit((c) => addPart(c, cand.part));
      st.select({ kind: 'part', id: cand.part.id });
    } else {
      if (!h || !isFree(h) || jackAt(pt)) return;
      if (!tool.first) return st.setTool({ ...tool, first: h });
      const cand = twoLegCandidate(def, tool.first, h, circuit);
      if (!cand.ok) return;
      st.edit((c) => addPart(c, cand.part));
      st.setTool({ kind: 'place', type: tool.type });
    }
  };

  const occ = useMemo(() => occupancy(circuit), [circuit]);

  // Net highlight: everything joined to the hole or wire under the pointer.
  const anchor = hoverWire ? (circuit.wires.find((w) => w.id === hoverWire)?.a ?? null) : hoverHole;
  // Which part leg sits in each hole, for the hover label.
  const legs = useMemo(() => {
    const m = new Map<HoleId, string>();
    for (const p of circuit.parts) {
      const def = registry.get(p.type);
      if (!def || p.type === 'charger') continue;
      def.pins.forEach((pin, i) => {
        const h = p.pins[pin.name];
        if (!h) return;
        const num = def.package.kind === 'dip' ? ` · pin ${i + 1}` : '';
        const name = pin.activeLow ? [...pin.name].map((c) => c + '\u0305').join('') : pin.name; // overbar for active-low
        m.set(h, `${p.id.toUpperCase()} ${name}${num}`);
      });
    }
    return m;
  }, [circuit]);
  const allHoles = useMemo(() => boardHoles(BOARD).map((h) => h.id), []);
  const lit = useMemo(() => {
    if (!anchor) return null;
    const net = sim.netOf(anchor);
    const same = (h: HoleId) => (net !== null ? sim.netOf(h) === net : stripKey(h) === stripKey(anchor));
    const jacks = circuit.parts.flatMap((p) => Object.keys(JACKS[p.type] ?? {}).map((pin) => `${p.id}.${pin}`));
    return { holes: [...allHoles, ...jacks].filter(same), wires: new Set(circuit.wires.filter((w) => same(w.a)).map((w) => w.id)) };
  }, [anchor, circuit, allHoles]);
  const isFree = (h: HoleId) => !occ.has(h) || !h.startsWith(`${BOARD}.`);

  // ------------------------------------------------------------ pointer

  const onPartDown = (_e: RPointerEvent, part: PartInstance) => {
    downPart.current = part;
  };

  const onDown = (e: RPointerEvent<SVGSVGElement>) => {
    const pt = toSvg(e.clientX, e.clientY);
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    svgRef.current!.setPointerCapture(e.pointerId);
    if (touches.current.size === 2) {
      const [a, b] = [...touches.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), view, mid: toSvg((a.x + b.x) / 2, (a.y + b.y) / 2) };
      drag.current = null;
      return;
    }
    drag.current = { kind: 'maybe', start: pt, client: { x: e.clientX, y: e.clientY }, part: downPart.current, end: downEnd.current };
    downPart.current = null;
    downEnd.current = null;
  };

  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    const pt = toSvg(e.clientX, e.clientY);
    setPointer(pt);
    useStore.getState().setHoverHole(holeAt(pt));
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && touches.current.size === 2) {
      const [a, b] = [...touches.current.values()];
      const k = pinch.current.dist / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      setView(zoomAbout(pinch.current.view, pinch.current.mid, k));
      return;
    }
    const d = drag.current;
    if (!d) return;
    if (d.kind === 'maybe') {
      if (Math.hypot(e.clientX - d.client.x, e.clientY - d.client.y) < 5) return;
      if (d.end && tool.kind === 'select') {
        useStore.getState().select({ kind: 'wire', id: d.end.wire });
        drag.current = { kind: 'wireEnd', end: d.end };
        setDragEnd(d.end);
        return;
      }
      if (d.part && tool.kind === 'select') {
        useStore.getState().select({ kind: 'part', id: d.part.id });
        drag.current = { kind: 'move', start: d.start, orig: d.part, cand: null };
      } else drag.current = { kind: 'pan', client: d.client, view };
    }
    const cur = drag.current!;
    if (cur.kind === 'wireEnd') return;
    if (cur.kind === 'pan') {
      const u = unitsPerPx();
      setView({ ...cur.view, x: cur.view.x - (e.clientX - cur.client.x) * u, y: cur.view.y - (e.clientY - cur.client.y) * u });
    } else if (cur.kind === 'move') {
      const def = registry.get(cur.orig.type)!;
      cur.cand = movedCandidate(def, cur.orig, { x: pt.x - cur.start.x, y: pt.y - cur.start.y }, circuit);
      setMoveCand(cur.cand);
    }
  };

  const onUp = (e: RPointerEvent<SVGSVGElement>) => {
    touches.current.delete(e.pointerId);
    if (touches.current.size < 2) pinch.current = null;
    const d = drag.current;
    drag.current = null;
    setMoveCand(null);
    setDragEnd(null);
    if (!d) return;
    if (d.kind === 'wireEnd') {
      const target = holeAt(toSvg(e.clientX, e.clientY));
      const w = circuit.wires.find((x) => x.id === d.end.wire);
      const other = w && (d.end.end === 'a' ? w.b : w.a);
      if (w && target && target !== other && target !== w[d.end.end] && isFree(target)) {
        useStore.getState().edit((c) => ({ ...c, wires: c.wires.map((x) => (x.id === w.id ? { ...x, [d.end.end]: target } : x)) }));
      }
      return;
    }
    if (d.kind === 'maybe') tap(d.start, d.end ? null : d.part);
    else if (d.kind === 'move' && d.cand?.ok) {
      const part = d.cand.part;
      useStore.getState().edit((c) => updatePart(c, part.id, () => part));
    }
  };

  const onAct = (part: PartInstance, act: string, arg?: unknown) => {
    const st = useStore.getState();
    if (act === 'flip' && part.type === 'toggle') st.setProps(part.id, { on: part.props?.on !== true });
    if (act === 'flip' && part.type.startsWith('dip')) {
      const on = [...((part.props?.on as boolean[]) ?? [])];
      on[arg as number] = !on[arg as number];
      st.setProps(part.id, { on });
    }
    if (act === 'press') st.setProps(part.id, { pressed: arg === true });
  };

  // Keyboard: Delete removes the selection, Escape drops the tool.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, select, textarea')) return;
      const st = useStore.getState();
      if (e.key === 'Escape') {
        st.setTool({ kind: 'select' });
        st.select(null);
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && st.selected) {
        const id = st.selected.id;
        st.edit((c) => ({ ...c, parts: c.parts.filter((p) => p.id !== id || p.type === 'charger'), wires: c.wires.filter((w) => w.id !== id) }));
        st.select(null);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ------------------------------------------------------------ drawing

  const where = (h: HoleId) => holeXY(h, circuit);
  const ghost = ghostFor();

  function ghostFor(): Candidate | null {
    if (tool.kind !== 'place' || !pointer) return null;
    const def = registry.get(tool.type)!;
    const kind = placeKind(def);
    if (kind === 'dip') return dipCandidate(def, BOARD, pointer, circuit, 'ghost', def.type.startsWith('dip') ? { on: [] } : undefined);
    if (kind === 'module') return moduleCandidate(def, pointer, circuit);
    if (tool.first) {
      const h = nearestHole(BOARD, pointer);
      if (h) return twoLegCandidate(def, tool.first, h, circuit);
    }
    return null;
  }

  const renderPart = (part: PartInstance, opts: { ghost?: boolean; bad?: boolean } = {}) => {
    const def = registry.get(part.type);
    const View = def && viewFor(def);
    if (!def || !View) return null;
    const live = !opts.ghost && circuit.parts.some((p) => p.id === part.id);
    return (
      <g key={opts.ghost ? `ghost-${part.id}` : part.id} opacity={opts.ghost ? 0.55 : 1} className={opts.bad ? 'fb-bad' : undefined} pointerEvents={opts.ghost ? 'none' : undefined}>
        <View
          part={part}
          def={def}
          selected={!opts.ghost && selected?.kind === 'part' && selected.id === part.id}
          value={(pin) => (live ? safePin(part.id, pin) : 'Z')}
          state={live ? safeState(part.id) : {}}
          onDown={onPartDown}
          onAct={onAct}
        />
      </g>
    );
  };

  const moving = moveCand?.part.id;
  const boardParts = circuit.parts.filter((p) => p.type !== 'charger' && p.id !== moving);
  const chargers = circuit.parts.filter((p) => p.type === 'charger' && p.id !== moving);
  const vb = `${view.x} ${view.y} ${view.w} ${view.h}`;
  const pending = wireFrom ? where(wireFrom) : tool.kind === 'place' && tool.first ? where(tool.first) : null;

  return (
    <svg
      ref={svgRef}
      className={`fb-canvas tool-${tool.kind}`}
      viewBox={vb}
      preserveAspectRatio="xMidYMid meet"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onPointerLeave={() => {
        setPointer(null);
        useStore.getState().setHoverHole(null);
      }}
      role="application"
      aria-label="Breadboard"
    >
      <BoardBase />
      {boardParts.filter((p) => placeKind(registry.get(p.type)!) !== 'module').map((p) => renderPart(p))}
      {boardParts.filter((p) => placeKind(registry.get(p.type)!) === 'module').map((p) => renderPart(p))}
      {chargers.map((p) => renderPart(p))}

      {lit && !drag.current && (
        <g className="fb-net" pointerEvents="none">
          {lit.holes.map((h) => {
            const p = where(h);
            return p ? <circle key={h} cx={p.x} cy={p.y} r="4.6" fill={ACCENT} fillOpacity="0.35" stroke={ACCENT} strokeWidth="1.4" /> : null;
          })}
        </g>
      )}
      <g className="fb-wires">
        {circuit.wires.map((w) => {
          const dragging = dragEnd?.wire === w.id && pointer ? dragEnd.end : null;
          const snap = dragging ? holeAt(pointer!) : null;
          const loose = dragging ? (snap && where(snap)) || pointer! : null;
          const a = dragging === 'a' ? loose : where(w.a);
          const b = dragging === 'b' ? loose : where(w.b);
          if (!a || !b) return null;
          const v = sim.holeValue(w.a);
          const [hi, lo] = WIRE_PAINT[w.color ?? 'yellow'] ?? WIRE_PAINT.yellow;
          const d = wirePath(wireStyle, a, b, seedOf(w.id));
          const sel = selected?.kind === 'wire' && selected.id === w.id;
          return (
            <g
              key={w.id}
              className="fb-wire"
              onPointerEnter={() => setHoverWire(w.id)}
              onPointerLeave={() => setHoverWire((cur) => (cur === w.id ? null : cur))}
              onPointerDown={(e) => {
                if (tool.kind !== 'select') return;
                e.stopPropagation();
                useStore.getState().select({ kind: 'wire', id: w.id });
              }}
            >
              <path d={d} fill="none" stroke="transparent" strokeWidth="14" />
              {(sel || lit?.wires.has(w.id)) && (
                <path d={d} fill="none" stroke={ACCENT} strokeWidth={sel ? 11 : 10} strokeLinecap="round" strokeLinejoin="round" strokeOpacity={sel ? 0.55 : 0.4} />
              )}
              <path d={d} fill="none" stroke={INK} strokeWidth="6.6" strokeLinecap="round" strokeLinejoin="round" />
              <path d={d} fill="none" stroke={v === '1' ? hi : lo} strokeWidth="4.3" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={v === 'X' ? '5 4' : undefined} opacity={v === 'Z' ? 0.7 : 1} />
              <circle cx={a.x} cy={a.y} r="2.6" fill={INK} />
              <circle cx={b.x} cy={b.y} r="2.6" fill={INK} />
              {tool.kind === 'select' &&
                (['a', 'b'] as const).map((end) => {
                  const p = end === 'a' ? a : b;
                  return (
                    <circle
                      key={end}
                      className="fb-wire-end"
                      cx={p.x}
                      cy={p.y}
                      r={sel || dragging === end ? 5 : 7}
                      fill={sel || dragging === end ? ACCENT : 'transparent'}
                      stroke={sel || dragging === end ? INK : 'none'}
                      strokeWidth="1.4"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        downEnd.current = { wire: w.id, end };
                        onDown(e as unknown as RPointerEvent<SVGSVGElement>);
                      }}
                    />
                  );
                })}
            </g>
          );
        })}
      </g>

      {moveCand && renderPart(moveCand.part, { ghost: false, bad: !moveCand.ok })}
      {ghost && renderPart(ghost.part, { ghost: true, bad: !ghost.ok })}
      {pending && pointer && (
        <g pointerEvents="none">
          <line x1={pending.x} y1={pending.y} x2={pointer.x} y2={pointer.y} stroke={ACCENT} strokeWidth="2.5" strokeDasharray="4 4" />
          <circle cx={pending.x} cy={pending.y} r="5" fill="none" stroke={ACCENT} strokeWidth="2" />
        </g>
      )}
      {lit && anchor && pointer && !drag.current && <NetBadge at={pointer} value={sim.holeValue(anchor)} count={lit.holes.length} leg={hoverWire ? undefined : legs.get(anchor)} />}
      {tool.kind !== 'select' && pointer && <HoleCursor at={holeAt(pointer)} where={where} free={isFree} />}
      <Smoke />
    </svg>
  );
}

const BADGE: Record<string, [string, string]> = { '1': ['HIGH', '#3DD68C'], '0': ['LOW', '#AAB1BB'], Z: ['FLOATING', '#A78BFA'], X: ['CONFLICT', '#FF8A7D'] };

/** A small label by the pointer: the hovered net's value. */
function NetBadge({ at, value, count, leg }: { at: Pt; value: string; count: number; leg?: string }) {
  const [label, color] = BADGE[value] ?? BADGE.Z;
  const lw = leg ? [...leg].filter((c) => c !== '\u0305').length * 5.6 + 10 : 0;
  const w = label.length * 6.2 + 16 + lw;
  return (
    <g transform={`translate(${at.x + 10} ${at.y - 24})`} pointerEvents="none" aria-hidden>
      <rect width={w} height="16" rx="4" fill="#1A1D22" stroke="#2C3138" />
      {leg && (
        <text x="8" y="11.5" fontSize="8.5" fontWeight="600" fill="#E6E8EB" className="fb-mono">
          {leg}
        </text>
      )}
      <text x={lw + (w - lw) / 2} y="11.5" textAnchor="middle" fontSize="9" fontWeight="700" fill={color} className="fb-mono">
        {label}
      </text>
      <title>{`${count} holes on this net`}</title>
    </g>
  );
}

function HoleCursor({ at, where, free }: { at: HoleId | null; where: (h: HoleId) => Pt | null; free: (h: HoleId) => boolean }) {
  const p = at && where(at);
  if (!p) return null;
  return <circle cx={p.x} cy={p.y} r="5.5" fill="none" stroke={free(at!) ? ACCENT : '#E5483B'} strokeWidth="2" pointerEvents="none" />;
}

function zoomAbout(v: typeof HOME, at: Pt, k: number): typeof HOME {
  const w = Math.min(HOME.w * 2.5, Math.max(120, v.w * k));
  const s = w / v.w;
  return { x: at.x - (at.x - v.x) * s, y: at.y - (at.y - v.y) * s, w, h: v.h * s };
}

const safePin = (id: string, pin: string) => {
  try {
    return sim.pinValue(id, pin);
  } catch {
    return 'Z' as const;
  }
};
const safeState = (id: string) => {
  try {
    return sim.partState(id);
  } catch {
    return {};
  }
};
