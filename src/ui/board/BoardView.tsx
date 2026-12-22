import { create } from 'zustand';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type RefObject } from 'react';
import { parseHole, type HoleId } from '../../board/breadboard';
import type { Board, Circuit, PartInstance, WireBend } from '../../engine/circuit';
import type { PartDef } from '../../parts/types';
import { gesture, useFrame } from '../frame';
import { MODULE_SIZE, dipCandidate, moduleCandidate, movedCandidate, placeKind, twoLegCandidate, type Candidate } from '../placement';
import { addPart, addWire, occupancy, registry, sim, updatePart, useStore } from '../store';
import { BoardBase, BoardDefs, RailStripBase, StripBase } from './BoardBase';
import { Smoke } from './Smoke';
import { Badges } from './Badges';
import { duplicateBoard } from '../duplicate';
import { useLesson, currentStep } from '../learn/lessonStore';
import { lessonById, stepHoles } from '../learn/lessons';
import { stripKey } from '../../board/breadboard';
import { boardAt, boardBounds, boardHoles, boardOf, boardTransform, holeXY, isRailStrip, isStrip, JACKS, localHoleXY, nearestHole, nearestHoleAnywhere, toBench, partPos, PITCH, setLayout, type Pt } from './geometry';
import { ACCENT, INK, VALUE_FILL, viewFor } from './Parts';
import { midOf, nearChips, seedOf, straightPoints, WIRE_PAINT, wirePath } from './wirePath';
import { chipBodies } from './chipRects';
import { PINNABLE, togglePin, useFlash } from '../ControlTray';


/** How far from a wire's end (in bench units) a press still grabs it. */
const WIRE_END_REACH = 9.5;
/** One end of a placed wire, picked up to move it to another hole. */
type WireEnd = { wire: string; end: 'a' | 'b' };
/** Everything on the bench, with a margin: the charger and modules sit left of the board. */
const HOME = { x: -150, y: -20, w: 1130, h: 370 };
/** Every screen starts with the whole circuit in view; zoom in from there. */
const home = () => fitBoards(useStore.getState().circuit.boards);

/** A view that shows every board and module, with room on the left for the charger. */
function fitBoards(boards: Board[]): typeof HOME {
  const parts = useStore.getState().circuit.parts.filter((p) => p.props?.pos);
  if (boards.length <= 1 && !(boards[0]?.x || boards[0]?.y || boards[0]?.rot) && !parts.some((p) => partPos(p).x < -140 || partPos(p).y > 330)) return HOME;
  setLayout(boards);
  const rs = [
    ...boards.map(boardBounds),
    ...parts.map((p) => {
      const at = partPos(p);
      const size = MODULE_SIZE[p.type] ?? { x: 50, y: 40 };
      return { x: at.x, y: at.y, w: size.x, h: size.y };
    }),
  ];
  const x0 = Math.min(Math.min(...boards.map(boardBounds).map((r) => r.x)) - 150, ...rs.map((r) => r.x - 20));
  const y0 = Math.min(...rs.map((r) => r.y)) - 40;
  const x1 = Math.max(...rs.map((r) => r.x + r.w)) + 30;
  const y1 = Math.max(...rs.map((r) => r.y + r.h)) + 30;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

type Drag =
  | { kind: 'maybe'; start: Pt; client: Pt; part: PartInstance | null; end: WireEnd | null; wire: string | null }
  | { kind: 'wireEnd'; end: WireEnd }
  | { kind: 'pan'; client: Pt; view: typeof HOME }
  | { kind: 'move'; start: Pt; orig: PartInstance; cand: Candidate | null }
  | { kind: 'board'; start: Pt; orig: Board }
  | { kind: 'bend'; wire: string; start: Pt; orig: WireBend };

/**
 * The chip the user just pressed into the holes: it settles with a little snap. Only the user's own
 * placing sets it, never a template, file, link, undo or "Show me".
 */
const useSeat = create<{ id: string | null; n: number }>(() => ({ id: null, n: 0 }));
const seat = (id: string) => useSeat.setState((s) => ({ id, n: s.n + 1 }));

export function BoardView() {
  useFrame((s) => s.n);
  const circuit = useStore((s) => s.circuit);
  const boards = circuit.boards.length ? circuit.boards : [{ id: 'b1' }];
  setLayout(boards);
  const tool = useStore((s) => s.tool);
  const selected = useStore((s) => s.selected);
  const wireFrom = useStore((s) => s.wireFrom);
  const wireStyle = useStore((s) => s.wireStyle);
  const wireColor = useStore((s) => s.wireColor);
  const svgRef = useRef<SVGSVGElement>(null);
  /** The layer underneath with everything that rarely changes: boards and power wiring. */
  const staticRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState(home);
  const [pointer, setPointer] = useState<Pt | null>(null);
  const [moveCand, setMoveCand] = useState<Candidate | null>(null);
  const drag = useRef<Drag | null>(null);
  const downPart = useRef<PartInstance | null>(null);
  const downEnd = useRef<WireEnd | null>(null);
  const downWire = useRef<string | null>(null);
  const downBoard = useRef<Board | null>(null);
  const [boardDrag, setBoardDrag] = useState<Board | null>(null);
  const [dragEnd, setDragEnd] = useState<WireEnd | null>(null);
  /** A hole tapped to keep its net lit after the finger lifts. */
  const pinnedHole = useStore((s) => s.pinnedHole);
  /** A wire's shape while it is being dragged out of the way. */
  const [bendDraft, setBendDraft] = useState<{ wire: string; bend: WireBend } | null>(null);
  /** The last tap on a wire, to spot a double tap (which puts its shape back). */
  const lastWireTap = useRef<{ id: string; t: number } | null>(null);
  const [hoverWire, setHoverWire] = useState<string | null>(null);
  const hoverHole = useStore((s) => s.hoverHole);
  const touches = useRef(new Map<number, Pt>());
  const pinch = useRef<{ dist: number; view: typeof HOME; mid: Pt } | null>(null);

  // Fit the bench when a board is added or removed, or a whole new bench is loaded.
  const boardKey = boards.map((b) => b.id).join(' ');
  const firstKey = useRef(boardKey);
  useEffect(() => {
    if (boardKey === firstKey.current) return;
    firstKey.current = boardKey;
    setView(fitBoards(boards));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardKey]);

  // A whole new bench (template, lesson, opened file, cleared bench) starts fitted too.
  const fitN = useStore((s) => s.fitN);
  const firstFit = useRef(fitN);
  useEffect(() => {
    if (fitN === firstFit.current) return;
    firstFit.current = fitN;
    setView(fitBoards(useStore.getState().circuit.boards));
  }, [fitN]);
  const zoomBy = (k: number) => setView((v) => zoomAbout(v, { x: v.x + v.w / 2, y: v.y + v.h / 2 }, k));

  const toSvg = useCallback((cx: number, cy: number): Pt => {
    const svg = svgRef.current!;
    const m = svg.getScreenCTM()!.inverse();
    const p = new DOMPoint(cx, cy).matrixTransform(m);
    return { x: p.x, y: p.y };
  }, []);

  /** Units per screen pixel at the current zoom. */
  // While a finger or mouse pans or pinches, the view changes on the SVG itself, not through React:
  // a big bench would otherwise redraw every part and wire on each pointer move. It is committed on release.
  // Better still, the drawing is not repainted either: the whole SVG slides and scales as one CSS layer,
  // and is drawn afresh at the new view only when the gesture ends.
  const liveView = useRef<typeof view | null>(null);
  const liveBase = useRef<{ a: number; d: number; e: number; f: number; view: typeof view } | null>(null);
  const showView = (v: typeof view) => {
    const svg = svgRef.current;
    if (!svg) return;
    if (!liveBase.current) {
      const m = svg.getScreenCTM();
      const r = svg.getBoundingClientRect();
      if (!m) return;
      liveBase.current = { a: m.a, d: m.d, e: m.e - r.left, f: m.f - r.top, view };
    }
    const b = liveBase.current;
    const k = b.view.w / v.w;
    // Keep the letterbox where it is: the new view's corner lands where the old one's did.
    const tx = b.a * b.view.x + b.e - k * b.a * v.x - k * b.e;
    const ty = b.d * b.view.y + b.f - k * b.d * v.y - k * b.f;
    gesture.active = true;
    for (const el of [svg, staticRef.current]) {
      if (!el) continue;
      el.style.transformOrigin = '0 0';
      el.style.transform = `translate(${tx}px, ${ty}px) scale(${k})`;
    }
    liveView.current = v;
  };
  const commitView = () => {
    const v = liveView.current;
    liveView.current = null;
    liveBase.current = null;
    gesture.active = false;
    if (svgRef.current) svgRef.current.style.transform = '';
    if (staticRef.current) staticRef.current.style.transform = '';
    if (v) setView(v);
  };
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
  const holeAt = (pt: Pt) => jackAt(pt) ?? nearestHoleAnywhere(pt);

  // ------------------------------------------------------------ tapping

  const tap = (pt: Pt, part: PartInstance | null) => {
    const st = useStore.getState();
    if (tool.kind === 'select') {
      if (part?.type === 'charger') st.setProps(part.id, { plugged: part.props?.plugged === false });
      st.select(part ? { kind: 'part', id: part.id } : null);
      // A tap on a hole keeps its net lit (on a phone there is no hover); tap it again, or the bare bench, to let go.
      const h = part ? null : holeAt(pt);
      st.setPinnedHole(h && h !== st.pinnedHole ? h : null);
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
      const b = boardAt(pt);
      if (!b || isStrip(b)) return; // chips go across a board's channel
      const cand = dipCandidate(def, b.id, pt, circuit, undefined, def.type.startsWith('dip') ? { on: Array(def.pins.length / 2).fill(false) } : undefined);
      if (!cand.ok) return;
      st.edit((c) => addPart(c, cand.part));
      st.select({ kind: 'part', id: cand.part.id });
      seat(cand.part.id);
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
  const netHighlight = useStore((s) => s.netHighlight);
  const anchor = !netHighlight ? null : hoverWire ? (circuit.wires.find((w) => w.id === hoverWire)?.a ?? null) : (hoverHole ?? wireFrom ?? pinnedHole);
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
  const layoutKey = JSON.stringify(boards);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const allHoles = useMemo(() => boards.flatMap((b) => boardHoles(b.id).map((h) => h.id)), [layoutKey]);
  const lit = useMemo(() => {
    if (!anchor) return null;
    const net = sim.netOf(anchor);
    const same = (h: HoleId) => (net !== null ? sim.netOf(h) === net : stripKey(h) === stripKey(anchor));
    const jacks = circuit.parts.flatMap((p) => Object.keys(JACKS[p.type] ?? {}).map((pin) => `${p.id}.${pin}`));
    return { holes: [...allHoles, ...jacks].filter(same), wires: new Set(circuit.wires.filter((w) => same(w.a)).map((w) => w.id)) };
  }, [anchor, circuit, allHoles]);
  const netColor = anchor ? (VALUE_FILL[sim.holeValue(anchor)] ?? ACCENT) : ACCENT;
  // Module jacks take any number of wires; board holes take one lead each.
  const isFree = (h: HoleId) => !occ.has(h) || parseHole(h).kind === 'free';

  // ------------------------------------------------------------ pointer

  const onPartDown = (_e: RPointerEvent, part: PartInstance) => {
    downPart.current = part;
  };

  /**
   * Where a bend drag on a wire starts from, or null if this wire cannot be
   * bent: spaghetti, or a straight wire that is one straight run (it has no
   * corner to slide, and we never add new ones).
   */
  const bendStart = (id: string, pt: Pt): WireBend | null => {
    const w = circuit.wires.find((x) => x.id === id);
    const a = w && where(w.a);
    const b = w && where(w.b);
    if (!w || !a || !b) return null;
    const m = midOf(a, b);
    if (wireStyle === 'curved') return w.bend && !w.bend.dir ? w.bend : { x: 2 * (pt.x - m.x), y: 2 * (pt.y - m.y) };
    if (wireStyle !== 'straight') return null;
    const pts = straightPoints(a, b, seedOf(w.id), nearChips('straight', a, b, chipRects), w.bend);
    // Only a run between two corners can slide; the runs into the holes stay where they are.
    let best: WireBend | null = null;
    let bestD = Infinity;
    for (let i = 1; i + 2 < pts.length; i++) {
      const p = pts[i];
      const q = pts[i + 1];
      const across = p.y === q.y;
      const t = across ? Math.max(Math.min(p.x, q.x), Math.min(Math.max(p.x, q.x), pt.x)) : Math.max(Math.min(p.y, q.y), Math.min(Math.max(p.y, q.y), pt.y));
      const dist = across ? Math.hypot(t - pt.x, p.y - pt.y) : Math.hypot(p.x - pt.x, t - pt.y);
      if (dist < bestD) {
        bestD = dist;
        best = across ? { x: 0, y: p.y - m.y, dir: 'h' } : { x: p.x - m.x, y: 0, dir: 'v' };
      }
    }
    return best;
  };

  const onDown = (e: RPointerEvent<SVGSVGElement>) => {
    const pt = toSvg(e.clientX, e.clientY);
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    svgRef.current!.setPointerCapture(e.pointerId);
    if (touches.current.size === 2) {
      const [a, b] = [...touches.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), view: liveView.current ?? view, mid: toSvg((a.x + b.x) / 2, (a.y + b.y) / 2) };
      drag.current = null;
      return;
    }
    if (downBoard.current) {
      drag.current = { kind: 'board', start: pt, orig: downBoard.current };
      downBoard.current = null;
      return;
    }
    // A press near a wire's end grabs that end, above whatever part or wire lies under it.
    const nearEnd = !downEnd.current && tool.kind === 'select' ? wireEndAt(pt) : null;
    if (nearEnd) {
      downEnd.current = nearEnd;
      downPart.current = null;
      downWire.current = null;
    }
    drag.current = { kind: 'maybe', start: pt, client: { x: e.clientX, y: e.clientY }, part: downPart.current, end: downEnd.current, wire: downWire.current };
    // Hold a wire still for a moment to select it, so the same press can then drag its end or bend it
    // (a quick drag that starts on an unselected wire still pans).
    const heldWire = downEnd.current?.wire ?? downWire.current;
    if (heldWire && tool.kind === 'select' && useStore.getState().selected?.id !== heldWire) {
      const mine = drag.current;
      window.setTimeout(() => {
        if (drag.current !== mine) return;
        useStore.getState().select({ kind: 'wire', id: heldWire });
        navigator.vibrate?.(10);
      }, 350);
    }
    // Hold an LED, LED bar or display still for half a second to pin it to the controls tray.
    const held = downPart.current;
    if (held && PINNABLE.has(held.type) && tool.kind === 'select') {
      const mine = drag.current;
      window.setTimeout(() => {
        if (drag.current !== mine) return;
        drag.current = null;
        togglePin(useStore.getState().circuit.parts.find((p) => p.id === held.id) ?? held);
      }, 550);
    }
    downPart.current = null;
    downEnd.current = null;
    downWire.current = null;
  };

  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    const pt = toSvg(e.clientX, e.clientY);
    if (e.pointerType === 'mouse' && !drag.current && svgRef.current) {
      const cursor = tool.kind === 'select' && wireEndAt(pt) ? 'move' : '';
      if (svgRef.current.style.cursor !== cursor) svgRef.current.style.cursor = cursor;
    }
    // Panning or pinching changes nothing on the bench, so it skips the hover work (and the redraw it costs).
    if (drag.current?.kind !== 'pan' && !pinch.current) {
      setPointer(pt);
      useStore.getState().setHoverHole(holeAt(pt));
    }
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && touches.current.size === 2) {
      const [a, b] = [...touches.current.values()];
      const k = pinch.current.dist / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      showView(zoomAbout(pinch.current.view, pinch.current.mid, k));
      return;
    }
    const d = drag.current;
    if (!d) return;
    if (d.kind === 'maybe') {
      if (Math.hypot(e.clientX - d.client.x, e.clientY - d.client.y) < 5) return;
      // Only what is already selected can be dragged; anything else pans the bench,
      // so a drag that starts on a part or wire never moves it by accident.
      const sel = useStore.getState().selected;
      if (d.end && tool.kind === 'select' && sel?.kind === 'wire' && sel.id === d.end.wire) {
        drag.current = { kind: 'wireEnd', end: d.end };
        setDragEnd(d.end);
        return;
      }
      // A selected wire dragged by its middle bends out of the way; its ends stay put.
      if (!d.end && d.wire && tool.kind === 'select' && sel?.kind === 'wire' && sel.id === d.wire) {
        const orig = bendStart(d.wire, d.start);
        if (orig) {
          drag.current = { kind: 'bend', wire: d.wire, start: d.start, orig };
          setBendDraft({ wire: d.wire, bend: orig });
          return;
        }
      }
      if (d.part && tool.kind === 'select' && sel?.kind === 'part' && sel.id === d.part.id) {
        drag.current = { kind: 'move', start: d.start, orig: d.part, cand: null };
      } else drag.current = { kind: 'pan', client: d.client, view };
    }
    const cur = drag.current!;
    if (cur.kind === 'wireEnd') return;
    if (cur.kind === 'bend') {
      const dx = pt.x - cur.start.x;
      const dy = pt.y - cur.start.y;
      const o = cur.orig;
      // A curve's middle moves half as far as its control point, so the control point moves twice the drag.
      const bend = o.dir === 'h' ? { ...o, y: o.y + dy } : o.dir === 'v' ? { ...o, x: o.x + dx } : { x: o.x + 2 * dx, y: o.y + 2 * dy };
      setBendDraft({ wire: cur.wire, bend });
      return;
    }
    if (cur.kind === 'board') {
      const snap = (v: number) => Math.round(v / PITCH) * PITCH;
      setBoardDrag({ ...cur.orig, x: (cur.orig.x ?? 0) + snap(pt.x - cur.start.x), y: (cur.orig.y ?? 0) + snap(pt.y - cur.start.y) });
      return;
    }
    if (cur.kind === 'pan') {
      const u = unitsPerPx();
      showView({ ...cur.view, x: cur.view.x - (e.clientX - cur.client.x) * u, y: cur.view.y - (e.clientY - cur.client.y) * u });
    } else if (cur.kind === 'move') {
      const def = registry.get(cur.orig.type)!;
      cur.cand = movedCandidate(def, cur.orig, { x: pt.x - cur.start.x, y: pt.y - cur.start.y }, circuit);
      setMoveCand(cur.cand);
    }
  };

  /** The browser took the pointer away (a scroll, a second finger, a system gesture): drop the drag, change nothing. */
  const onCancel = (e: RPointerEvent<SVGSVGElement>) => {
    commitView();
    touches.current.delete(e.pointerId);
    if (touches.current.size < 2) pinch.current = null;
    drag.current = null;
    setMoveCand(null);
    setDragEnd(null);
    setBoardDrag(null);
    setBendDraft(null);
  };

  const onUp = (e: RPointerEvent<SVGSVGElement>) => {
    commitView();
    touches.current.delete(e.pointerId);
    if (touches.current.size < 2) pinch.current = null;
    const d = drag.current;
    drag.current = null;
    setMoveCand(null);
    setDragEnd(null);
    const moved = boardDrag;
    setBoardDrag(null);
    const bent = bendDraft;
    setBendDraft(null);
    if (!d) return;
    if (d.kind === 'bend') {
      if (bent) {
        const bend = { ...bent.bend, x: Math.round(bent.bend.x), y: Math.round(bent.bend.y) };
        useStore.getState().edit((c) => ({ ...c, wires: c.wires.map((x) => (x.id === bent.wire ? { ...x, bend } : x)) }));
      }
      return;
    }
    if (d.kind === 'board') {
      if (moved && (moved.x !== d.orig.x || moved.y !== d.orig.y)) {
        useStore.getState().edit((c) => ({ ...c, boards: c.boards.map((b) => (b.id === moved.id ? { ...b, x: moved.x, y: moved.y } : b)) }));
      }
      return;
    }
    if (d.kind === 'wireEnd') {
      const target = holeAt(toSvg(e.clientX, e.clientY));
      const w = circuit.wires.find((x) => x.id === d.end.wire);
      const other = w && (d.end.end === 'a' ? w.b : w.a);
      if (w && target && target !== other && target !== w[d.end.end] && isFree(target)) {
        useStore.getState().edit((c) => ({ ...c, wires: c.wires.map((x) => (x.id === w.id ? { ...x, [d.end.end]: target } : x)) }));
      }
      return;
    }
    if (d.kind === 'maybe') {
      const wire = d.end?.wire ?? d.wire;
      if (wire && tool.kind === 'select') {
        // A double tap on a wire puts back the shape it had before any bend.
        const now = performance.now();
        const last = lastWireTap.current;
        lastWireTap.current = { id: wire, t: now };
        if (last?.id === wire && now - last.t < 400 && circuit.wires.find((x) => x.id === wire)?.bend) {
          useStore.getState().edit((c) => ({ ...c, wires: c.wires.map((x) => (x.id === wire ? { ...x, bend: undefined } : x)) }));
          lastWireTap.current = null;
        }
        useStore.getState().select({ kind: 'wire', id: wire });
      }
      else tap(d.start, d.part);
    }
    else if (d.kind === 'move' && d.cand?.ok) {
      const part = d.cand.part;
      const follow = useStore.getState().wiresFollow;
      useStore.getState().edit((c) => {
        const next = updatePart(c, part.id, () => part);
        return follow ? carryWires(next, d.orig, part) : next;
      });
      if (registry.get(part.type)?.package.kind === 'dip') seat(part.id);
      if (follow) {
        // Timing probes on the moved strips follow too.
        const st = useStore.getState();
        const shifted = st.probes.map((pr) => ({ ...pr, hole: shiftHole(pr.hole, stripShifts(d.orig, part)) ?? pr.hole }));
        useStore.setState({ probes: shifted });
      }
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
      // S and W switch tools: plain keys, no modifiers.
      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        const k = e.key.toLowerCase();
        if (k === 's') return st.setTool({ kind: 'select' });
        if (k === 'w') return st.setTool({ kind: 'wire' });
      }
      if (e.key === 'Escape') {
        st.setTool({ kind: 'select' });
        st.select(null);
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && st.selected) {
        st.remove(st.selected);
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
  // The lesson's next step: its holes pulse on the board.
  const lessonId = useLesson((s) => s.active);
  const lesson = lessonId ? lessonById(lessonId) : undefined;
  useLesson((s) => s.reached);
  const flashId = useFlash((s) => s.id);
  const flashN = useFlash((s) => s.n);
  const flashBox = (() => {
    const p = flashId ? circuit.parts.find((x) => x.id === flashId) : undefined;
    if (!p) return null;
    if (p.props?.pos) {
      const at = partPos(p);
      const size = MODULE_SIZE[p.type] ?? { x: 50, y: 40 };
      return { x: at.x - 6, y: at.y - 6, w: size.x + 12, h: size.y + 12 };
    }
    const pts = Object.values(p.pins).map((x) => where(x)).filter((q): q is Pt => !!q);
    if (!pts.length) return null;
    const xs = pts.map((q) => q.x);
    const ys = pts.map((q) => q.y);
    return { x: Math.min(...xs) - 12, y: Math.min(...ys) - 12, w: Math.max(...xs) - Math.min(...xs) + 24, h: Math.max(...ys) - Math.min(...ys) + 24 };
  })();
  const stepAt = lesson ? currentStep(lesson, circuit) : 0;
  const targets = lesson && stepAt < lesson.steps.length ? stepHoles(lesson.steps[stepAt], circuit) : [];
  const ghost = ghostFor();

  function ghostFor(): Candidate | null {
    if (tool.kind !== 'place' || !pointer) return null;
    const def = registry.get(tool.type)!;
    const kind = placeKind(def);
    if (kind === 'dip') {
      const b = boardAt(pointer);
      return b && !isStrip(b) ? dipCandidate(def, b.id, pointer, circuit, 'ghost', def.type.startsWith('dip') ? { on: [] } : undefined) : null;
    }
    if (kind === 'module') return moduleCandidate(def, pointer, circuit);
    if (tool.first) {
      const h = nearestHoleAnywhere(pointer);
      if (h) return twoLegCandidate(def, tool.first, h, circuit);
    }
    return null;
  }

  const seated = useSeat();
  // Stable part handlers, so a part whose pins and state did not change skips re-rendering.
  const partHandlers = useRef({ onPartDown, onAct });
  partHandlers.current = { onPartDown, onAct };
  const stableHandlers = useMemo(
    () => ({
      down: (e: RPointerEvent, part: PartInstance) => partHandlers.current.onPartDown(e, part),
      act: (part: PartInstance, act: string, arg?: unknown) => partHandlers.current.onAct(part, act, arg),
    }),
    [],
  );
  const renderPart = (part: PartInstance, opts: { ghost?: boolean; bad?: boolean } = {}) => {
    const def = registry.get(part.type);
    const View = def && viewFor(def);
    if (!def || !View) return null;
    const live = !opts.ghost && circuit.parts.some((p) => p.id === part.id);
    // DIP parts are drawn in their board's own frame, so they turn with it.
    const first = Object.values(part.pins)[0];
    const onBoard = def.package.kind === 'dip' && first ? boardOf(first.slice(0, first.indexOf('.'))) : null;
    let levels = '';
    if (live) for (const pin of def.pins) levels += safePin(part.id, pin.name);
    return (
      <g key={opts.ghost ? `ghost-${part.id}` : part.id} transform={onBoard ? boardTransform(onBoard) : undefined} opacity={opts.ghost ? 0.55 : 1} className={opts.bad ? 'fb-bad' : undefined} data-part={opts.ghost ? undefined : part.id} pointerEvents={opts.ghost ? 'none' : undefined}>
        <g key={seated.id === part.id && !opts.ghost ? `seat${seated.n}` : 'still'} className={seated.id === part.id && !opts.ghost ? 'fb-seat' : undefined}>
        <PartSlot
          View={View}
          part={part}
          def={def}
          selected={!opts.ghost && selected?.kind === 'part' && selected.id === part.id}
          live={live}
          levels={levels}
          state={live ? safeState(part.id) : EMPTY_STATE}
          on={stableHandlers}
        />
        </g>
      </g>
    );
  };

  const moving = moveCand?.part.id;
  const boardParts = circuit.parts.filter((p) => p.type !== 'charger' && p.id !== moving);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const chipRects = useMemo(() => chipBodies(circuit.parts, (t) => registry.get(t)), [circuit.parts, layoutKey]);
  // Every wire's shape, worked out once per bench change, not once per frame.
  const wireGeo = useMemo(() => {
    const m = new Map<string, { a: Pt; b: Pt; d: string }>();
    for (const w of circuit.wires) {
      const a = where(w.a);
      const b = where(w.b);
      if (a && b) m.set(w.id, { a, b, d: wirePath(wireStyle, a, b, seedOf(w.id), chipRects, w.bend) });
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [circuit, wireStyle, chipRects, layoutKey]);
  /** The wire end within a fingertip of a point (the nearest; the later wire on a tie), or null. */
  function wireEndAt(pt: Pt): WireEnd | null {
    let best: WireEnd | null = null;
    let bestD = WIRE_END_REACH;
    for (const w of circuit.wires) {
      const g = wireGeo.get(w.id);
      if (!g) continue;
      for (const end of ['a', 'b'] as const) {
        const q = g[end];
        const dist = Math.hypot(q.x - pt.x, q.y - pt.y);
        if (dist <= bestD) {
          bestD = dist;
          best = { wire: w.id, end };
        }
      }
    }
    return best;
  }
  // Handlers for the wires, stable across renders so unchanged wires skip re-rendering.
  const live = useRef({ tool, onDown, setHoverWire });
  live.current = { tool, onDown, setHoverWire };
  const wireHandlers = useMemo<WireHandlers>(
    () => ({
      enter: (id) => live.current.setHoverWire(id),
      leave: (id) => live.current.setHoverWire((cur) => (cur === id ? null : cur)),
      down: (e, id) => {
        if (live.current.tool.kind !== 'select') return;
        e.stopPropagation();
        downWire.current = id;
        live.current.onDown(e as unknown as RPointerEvent<SVGSVGElement>);
      },
      endDown: (e, id, end) => {
        e.stopPropagation();
        downEnd.current = { wire: id, end };
        live.current.onDown(e as unknown as RPointerEvent<SVGSVGElement>);
      },
    }),
    [],
  );
  const chargers = circuit.parts.filter((p) => p.type === 'charger' && p.id !== moving);
  // Wires on the charger's nets (power and ground) hardly ever change, so they are drawn once on the
  // layer underneath with the boards, and the browser only repaints the live wiring on top.
  const powerNets = useMemo(() => {
    const nets = new Set<number>();
    for (const p of circuit.parts) {
      if (p.type !== 'charger') continue;
      for (const h of Object.values(p.pins)) {
        const n = sim.netOf(h);
        if (n !== null) nets.add(n);
      }
    }
    return nets;
  }, [circuit]);
  // Power wires that are selected, lit or being dragged are drawn on top for now.
  const liftKey = `${selected?.kind === 'wire' ? selected.id : ''}|${anchor ?? ''}|${dragEnd?.wire ?? ''}|${bendDraft?.wire ?? ''}`;
  const powerWires = useMemo(
    () =>
      circuit.wires.filter((w) => {
        const n = sim.netOf(w.a);
        if (n === null || !powerNets.has(n)) return false;
        return !((selected?.kind === 'wire' && selected.id === w.id) || lit?.wires.has(w.id) || dragEnd?.wire === w.id || bendDraft?.wire === w.id);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [circuit.wires, powerNets, liftKey, lit],
  );
  const onStatic = useMemo(() => new Set(powerWires), [powerWires]);
  let powerLevels = '';
  for (const w of powerWires) powerLevels += sim.holeValue(w.a);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const shownBoards = useMemo(() => boards.map((b) => (boardDrag?.id === b.id ? boardDrag : b)), [layoutKey, boardDrag]);
  const vb = `${view.x} ${view.y} ${view.w} ${view.h}`;
  const pending = wireFrom ? where(wireFrom) : tool.kind === 'place' && tool.first ? where(tool.first) : null;

  return (
    <>
    <StaticLayer svgRef={staticRef} viewBox={vb} boards={shownBoards} dragged={boardDrag?.id ?? null} wires={powerWires} levels={powerLevels} geo={wireGeo} />
    <svg
      ref={svgRef}
      className={`fb-canvas tool-${tool.kind}`}
      viewBox={vb}
      preserveAspectRatio="xMidYMid meet"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onCancel}
      onPointerLeave={() => {
        setPointer(null);
        useStore.getState().setHoverHole(null);
      }}
      role="application"
      aria-label="Breadboard"
    >
      {boards.map((b0) => {
        const b = boardDrag?.id === b0.id ? boardDrag : b0;
        return (
          <g key={b.id} transform={boardTransform(b)}>
            {tool.kind === 'select' && (
              <BoardHandle
                board={b}
                many={boards.length > 1 && !circuit.parts.some((p) => p.type === 'charger' && Object.values(p.pins).some((h) => h.startsWith(`${b.id}.`)))}
                selected={selected?.kind === 'board' && selected.id === b.id}
                onGrab={() => {
                  downBoard.current = b0;
                  useStore.getState().select({ kind: 'board', id: b.id });
                }}
              />
            )}
          </g>
        );
      })}
      {boardParts.filter((p) => placeKind(registry.get(p.type)!) !== 'module').map((p) => renderPart(p))}
      {boardParts.filter((p) => placeKind(registry.get(p.type)!) === 'module').map((p) => renderPart(p))}
      {chargers.map((p) => renderPart(p))}

      {lit && !drag.current && (
        <g className="fb-net" pointerEvents="none">
          {lit.holes.map((h) => {
            const p = where(h);
            // Tinted by the net's level, like the status key: high, low, floating, conflict.
            return p ? <circle key={h} cx={p.x} cy={p.y} r="4.6" fill={netColor} fillOpacity="0.4" stroke={netColor} strokeWidth="1.6" /> : null;
          })}
        </g>
      )}
      <g className="fb-wires">
        {circuit.wires.map((w) => {
          const dragging = dragEnd?.wire === w.id && pointer ? dragEnd.end : null;
          const bent = bendDraft?.wire === w.id;
          let g = wireGeo.get(w.id);
          if (dragging || bent) {
            // The one wire being dragged is worked out afresh; every other wire's shape is cached.
            const snap = dragging ? holeAt(pointer!) : null;
            const loose = dragging ? (snap && where(snap)) || pointer! : null;
            const a = dragging === 'a' ? loose : where(w.a);
            const b = dragging === 'b' ? loose : where(w.b);
            g = a && b ? { a, b, d: wirePath(wireStyle, a, b, seedOf(w.id), chipRects, bent ? bendDraft!.bend : w.bend) } : undefined;
          }
          if (!g) return null;
          if (!dragging && !bent && onStatic.has(w)) {
            // Drawn on the layer underneath; only its invisible touch targets live here.
            return <WireView key={w.id} id={w.id} d={g.d} ax={g.a.x} ay={g.a.y} bx={g.b.x} by={g.b.y} v="" paint="" glow={null} sel={false} ends={tool.kind === 'select'} dragging={null} on={wireHandlers} layer="hit" />;
          }
          const [hi, lo] = WIRE_PAINT[w.color ?? 'yellow'] ?? WIRE_PAINT.yellow;
          const sel = selected?.kind === 'wire' && selected.id === w.id;
          const v = sim.holeValue(w.a);
          return (
            <WireView
              key={w.id}
              id={w.id}
              d={g.d}
              ax={g.a.x}
              ay={g.a.y}
              bx={g.b.x}
              by={g.b.y}
              v={v}
              paint={v === '1' ? hi : lo}
              glow={sel ? ACCENT : lit?.wires.has(w.id) ? netColor : null}
              sel={sel}
              ends={tool.kind === 'select'}
              dragging={dragging}
              on={wireHandlers}
            />
          );
        })}
      </g>

      {flashBox && <rect key={flashN} className="fb-flash" x={flashBox.x} y={flashBox.y} width={flashBox.w} height={flashBox.h} rx="8" pointerEvents="none" />}
      {targets.length > 0 && (
        <g className="fb-target" pointerEvents="none">
          {targets.map((h) => {
            const p = where(h);
            return p ? <circle key={h} cx={p.x} cy={p.y} r="6.5" /> : null;
          })}
        </g>
      )}
      {moveCand && renderPart(moveCand.part, { ghost: false, bad: !moveCand.ok })}
      {ghost && renderPart(ghost.part, { ghost: true, bad: !ghost.ok })}
      {pending && (
        // The start hole stays ringed with no pointer over the board (a finger lifts, and touch has no hover);
        // the dotted line follows a mouse, or a finger while it is down.
        <g pointerEvents="none" data-pending="">
          {pointer && <line x1={pending.x} y1={pending.y} x2={pointer.x} y2={pointer.y} stroke={ACCENT} strokeWidth="2.5" strokeDasharray="4 4" />}
          <circle cx={pending.x} cy={pending.y} r="5" fill="none" stroke={ACCENT} strokeWidth="2" />
        </g>
      )}
      {lit && anchor && pointer && !drag.current && !hoverWire && legs.get(anchor) && <LegBadge at={pointer} leg={legs.get(anchor)!} />}
      {tool.kind !== 'select' && pointer && <HoleCursor at={holeAt(pointer)} where={where} free={isFree} />}
      <Badges upp={benchUnitsPerPx(svgRef.current, view)} />
      <Smoke upp={benchUnitsPerPx(svgRef.current, view)} />
    </svg>
    <div className="fb-zoom" role="group" aria-label="Zoom">
      <button aria-label="Zoom out" title="Zoom out" onClick={() => zoomBy(1.4)}>
        −
      </button>
      <button className="fit" title="Fit the whole circuit on screen" onClick={() => setView(fitBoards(boards))}>
        Fit
      </button>
      <button aria-label="Zoom in" title="Zoom in" onClick={() => zoomBy(1 / 1.4)}>
        +
      </button>
    </div>
    </>
  );
}

/** The tab on a board's corner: drag it to move the board, or tap its buttons to turn, duplicate or remove it. */
function BoardHandle({ board, many, selected, onGrab }: { board: Board; many: boolean; selected: boolean; onGrab: () => void }) {
  const st = useStore.getState();
  const name = board.name ?? (isRailStrip(board) ? 'Rail strip' : isStrip(board) ? 'Power strip' : 'Board');
  const w = Math.max(110, 34 + name.length * 6.1);
  const stop = (e: RPointerEvent) => e.stopPropagation();
  return (
    <g className="fb-board-tab" transform="translate(16 -22)">
      <g
        className="fb-grab"
        onPointerDown={(e) => {
          onGrab();
          void e;
        }}
      >
        <rect width={w} height="24" rx="6" fill={selected ? ACCENT : '#2A2E35'} stroke={INK} strokeWidth="1.4" />
        <text x="10" y="16" fontSize="10" fontWeight="700" fill={selected ? INK : '#C9CED6'} className="fb-mono">
          ⠿ {name}
        </text>
      </g>
      <g className="fb-act" onPointerDown={stop} onClick={() => st.edit((c) => ({ ...c, boards: c.boards.map((b) => (b.id === board.id ? { ...b, rot: ((b.rot ?? 0) + 90) % 360 } : b)) }))}>
        <rect x={w + 4} width="24" height="24" rx="6" fill="#2A2E35" stroke={INK} strokeWidth="1.4" />
        <text x={w + 16} y="17" textAnchor="middle" fontSize="13" fill="#C9CED6">↻</text>
        <title>Turn 90°</title>
      </g>
      <g
        className="fb-act"
        onPointerDown={stop}
        onClick={() =>
          st.edit((c) => {
            setLayout(c.boards);
            const bottom = Math.max(...c.boards.map((b) => { const r = boardBounds(b); return r.y + r.h; }));
            return duplicateBoard(c, board.id, { x: board.x ?? 0, y: Math.ceil((bottom + 42) / 14) * 14 });
          })
        }
      >
        <rect x={w + 32} width="24" height="24" rx="6" fill="#2A2E35" stroke={INK} strokeWidth="1.4" />
        <text x={w + 44} y="17" textAnchor="middle" fontSize="12" fill="#C9CED6">⧉</text>
        <title>Duplicate this {isStrip(board) ? 'strip' : 'board'} with everything on it</title>
      </g>
      {many && (
        <g className="fb-act" onPointerDown={stop} onClick={() => st.remove({ kind: 'board', id: board.id })}>
          <rect x={w + 60} width="24" height="24" rx="6" fill="#2A2E35" stroke={INK} strokeWidth="1.4" />
          <text x={w + 72} y="17" textAnchor="middle" fontSize="13" fill="#FF8A7D">×</text>
          <title>Remove this {isStrip(board) ? 'strip' : 'board'} and everything on it</title>
        </g>
      )}
    </g>
  );
}

/**
 * After a part moves, wire ends plugged into the strips its legs left move by
 * the same step, so the wiring comes along. Rails are shared by everything,
 * so ends on a rail stay put, and an end that would land on a taken hole stays.
 */
type Shifts = Map<string, { board: Board; dx: number; dy: number }>;

function stripShifts(before: PartInstance, after: PartInstance): Shifts {
  const shift: Shifts = new Map();
  for (const [pin, h] of Object.entries(before.pins)) {
    const ph = parseHole(h);
    const to = after.pins[pin];
    if (ph.kind !== 'terminal' || !to || to === h) continue;
    const a = localHoleXY(h);
    const b = localHoleXY(to);
    if (!a || !b) continue;
    shift.set(stripKey(h), { board: boardOf(ph.board), dx: b.x - a.x, dy: b.y - a.y });
  }
  return shift;
}

/** Where a hole in a moved strip ends up, or null if its strip did not move. */
function shiftHole(h: HoleId, shift: Shifts): HoleId | null {
  const s = shift.get(stripKey(h));
  const at = s && localHoleXY(h);
  if (!s || !at) return null;
  return nearestHole(s.board.id, toBench(s.board, { x: at.x + s.dx, y: at.y + s.dy }), 4);
}

function carryWires(c: Circuit, before: PartInstance, after: PartInstance): Circuit {
  const shift = stripShifts(before, after);
  if (!shift.size) return c;
  const occ = occupancy(c);
  const wires = c.wires.map((w) => {
    const move = (h: HoleId): HoleId => {
      const n = shiftHole(h, shift);
      if (!n || (occ.has(n) && occ.get(n) !== w.id)) return h;
      occ.delete(h);
      occ.set(n, w.id);
      return n;
    };
    const a = move(w.a);
    const b = move(w.b);
    return a === w.a && b === w.b ? w : { ...w, a, b };
  });
  return { ...c, wires };
}

export { removeBoard } from '../remove';

export { boardBounds };

/** A small label by the pointer naming the chip leg in the hovered hole. The net's level is its colour. */
function LegBadge({ at, leg }: { at: Pt; leg: string }) {
  const w = [...leg].filter((c) => c !== '\u0305').length * 5.6 + 14;
  return (
    <g transform={`translate(${at.x + 10} ${at.y - 24})`} pointerEvents="none" aria-hidden>
      <rect width={w} height="16" rx="4" fill="#1A1D22" stroke="#2C3138" />
      <text x="7" y="11.5" fontSize="8.5" fontWeight="600" fill="#E6E8EB" className="fb-mono">
        {leg}
      </text>
    </g>
  );
}

function HoleCursor({ at, where, free }: { at: HoleId | null; where: (h: HoleId) => Pt | null; free: (h: HoleId) => boolean }) {
  const p = at && where(at);
  if (!p) return null;
  return <circle cx={p.x} cy={p.y} r="5.5" fill="none" stroke={free(at!) ? ACCENT : '#E5483B'} strokeWidth="2" pointerEvents="none" />;
}

/** Bench units per screen pixel at a view (the SVG letterboxes, so the larger ratio wins). */
function benchUnitsPerPx(svg: SVGSVGElement | null, v: typeof HOME) {
  const w = svg?.clientWidth || 0;
  const h = svg?.clientHeight || 0;
  return w && h ? Math.max(v.w / w, v.h / h) : 1;
}

function zoomAbout(v: typeof HOME, at: Pt, k: number): typeof HOME {
  const w = Math.min(HOME.w * 4, Math.max(120, v.w * k));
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

/** The bodies of chips and other DIP parts in bench coordinates, for wires to go around. */

interface WireHandlers {
  enter(id: string): void;
  leave(id: string): void;
  down(e: RPointerEvent, id: string): void;
  endDown(e: RPointerEvent, id: string, end: 'a' | 'b'): void;
}

/** One jumper. Memoised: on a big bench only the wires whose level or selection changed redraw. */
const WireView = memo(function WireView(p: {
  id: string;
  d: string;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  v: string;
  paint: string;
  glow: string | null;
  sel: boolean;
  ends: boolean;
  dragging: 'a' | 'b' | null;
  on: WireHandlers;
  /** 'hit' draws only the touch targets: the wire itself is on the static layer underneath. */
  layer?: 'all' | 'hit';
}) {
  const { id, d, on } = p;
  return (
    <g data-wire={id} className="fb-wire" onPointerEnter={() => on.enter(id)} onPointerLeave={() => on.leave(id)} onPointerDown={(e) => on.down(e, id)}>
      <path d={d} fill="none" stroke="transparent" strokeWidth="14" />
      {p.layer !== 'hit' && <WireArt d={d} ax={p.ax} ay={p.ay} bx={p.bx} by={p.by} v={p.v} paint={p.paint} glow={p.glow} sel={p.sel} />}
      {p.ends &&
        (['a', 'b'] as const).map((end) => {
          const x = end === 'a' ? p.ax : p.bx;
          const y = end === 'a' ? p.ay : p.by;
          // The finger-sized target round each end is found by wireEndAt, not drawn: thousands of
          // invisible circles still cost the browser paint time on every redraw.
          if (!p.sel && p.dragging !== end) return null;
          return (
            <g key={end} className="fb-wire-end" onPointerDown={(e) => on.endDown(e, id, end)}>
              <circle cx={x} cy={y} r="5" fill={ACCENT} stroke={INK} strokeWidth="1.4" />
            </g>
          );
        })}
    </g>
  );
});

/** What a jumper looks like: its outline, its colour (bright when high), and the two ends in their holes. */
function WireArt(p: { d: string; ax: number; ay: number; bx: number; by: number; v: string; paint: string; glow: string | null; sel: boolean }) {
  const { d } = p;
  return (
    <>
      {p.glow && <path d={d} fill="none" stroke={p.glow} strokeWidth={p.sel ? 11 : 10} strokeLinecap="round" strokeLinejoin="round" strokeOpacity={p.sel ? 0.55 : 0.4} />}
      <path d={d} fill="none" stroke={INK} strokeWidth="6.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} fill="none" stroke={p.paint} strokeWidth="4.3" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={p.v === 'X' ? '5 4' : undefined} opacity={p.v === 'Z' ? 0.7 : 1} />
      <circle cx={p.ax} cy={p.ay} r="2.6" fill={INK} />
      <circle cx={p.bx} cy={p.by} r="2.6" fill={INK} />
    </>
  );
}

/**
 * The layer under the live drawing: boards, strips and power wiring, which hardly ever change.
 * It is its own SVG (and its own compositor layer), so the browser does not repaint it when a
 * signal wire or an LED changes on top; it redraws only when a board moves or the power changes.
 */
const StaticLayer = memo(function StaticLayer(p: {
  svgRef: RefObject<SVGSVGElement | null>;
  viewBox: string;
  boards: Board[];
  dragged: string | null;
  wires: Circuit['wires'];
  /** The level of each wire, in order: the layer redraws when one changes. */
  levels: string;
  geo: Map<string, { a: Pt; b: Pt; d: string }>;
}) {
  return (
    <svg ref={p.svgRef} className="fb-canvas-static" viewBox={p.viewBox} preserveAspectRatio="xMidYMid meet" aria-hidden>
      <BoardDefs />
      {p.boards.map((b) => (
        <g key={b.id} transform={boardTransform(b)} opacity={p.dragged === b.id ? 0.85 : 1}>
          {isRailStrip(b) ? <RailStripBase /> : isStrip(b) ? <StripBase /> : <BoardBase />}
        </g>
      ))}
      <g className="fb-wires-static">
        {p.wires.map((w, i) => {
          const g = p.geo.get(w.id);
          if (!g) return null;
          const v = p.levels[i] ?? 'Z';
          const [hi, lo] = WIRE_PAINT[w.color ?? 'yellow'] ?? WIRE_PAINT.yellow;
          return (
            <g key={w.id}>
              <WireArt d={g.d} ax={g.a.x} ay={g.a.y} bx={g.b.x} by={g.b.y} v={v} paint={v === '1' ? hi : lo} glow={null} sel={false} />
            </g>
          );
        })}
      </g>
    </svg>
  );
});

const EMPTY_STATE: Record<string, unknown> = {};

/**
 * One part, memoised: it re-renders only when the levels on its pins, its state, its props or its
 * selection change. On a big bench most chips sit still between redraws.
 */
const PartSlot = memo(
  function PartSlot(p: {
    View: NonNullable<ReturnType<typeof viewFor>>;
    part: PartInstance;
    def: PartDef;
    selected: boolean;
    live: boolean;
    levels: string;
    state: Record<string, unknown>;
    on: { down: (e: RPointerEvent, part: PartInstance) => void; act: (part: PartInstance, act: string, arg?: unknown) => void };
  }) {
    const { View, part, live } = p;
    return <View part={part} def={p.def} selected={p.selected} value={(pin) => (live ? safePin(part.id, pin) : 'Z')} state={p.state} onDown={p.on.down} onAct={p.on.act} />;
  },
  (a, b) => a.View === b.View && a.part === b.part && a.def === b.def && a.selected === b.selected && a.live === b.live && a.levels === b.levels && a.state === b.state && a.on === b.on,
);
