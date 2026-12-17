import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { LabEl, LabWire } from '../../lab/model';
import { registry } from '../store';
import { bounds, elBox, endpointXY, snap } from './geometry';
import { LabDrawing } from './LabDrawing';
import { blankChip, labValue, nextElId, nextPinName, removeEl, useLab, type LabTemplate } from './labStore';

interface View {
  tx: number;
  ty: number;
  k: number;
}

type Gesture =
  | { kind: 'pan'; sx: number; sy: number; tx: number; ty: number }
  | { kind: 'drag'; el: LabEl; sx: number; sy: number; moved: boolean }
  | { kind: 'wire'; from: string; sx: number; sy: number; moved: boolean }
  | { kind: 'pinch'; d0: number; k0: number; cx: number; cy: number; tx: number; ty: number };

/** Add a wire between two ports, unless it is already there. */
export function connect(a: string, b: string) {
  if (a === b) return;
  useLab.getState().change((d) => {
    if (d.wires.some((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a))) return d;
    return { ...d, wires: [...d.wires, { id: nextElId(d, 'w'), a, b }] };
  });
}

export function makeEl(what: LabTemplate, x: number, y: number): (d: import('../../lab/model').ChipDesign) => import('../../lab/model').ChipDesign {
  return (d) => {
    let el: LabEl;
    if (what.kind === 'gate') el = { id: nextElId(d, 'g'), kind: 'gate', gate: what.gate, n: what.n, x, y };
    else if (what.kind === 'tie') el = { id: nextElId(d, 't'), kind: 'tie', level: what.level, x, y };
    else if (what.kind === 'block') el = { id: nextElId(d, 'k'), kind: 'block', type: what.type, x, y };
    else el = { id: nextElId(d, what.kind === 'in' ? 'i' : 'o'), kind: what.kind, name: nextPinName(d, what.kind), x, y };
    useLab.getState().select({ kind: 'el', id: el.id });
    return { ...d, elements: [...d.elements, el] };
  };
}

export function deleteSelection() {
  const { sel, change, select } = useLab.getState();
  if (!sel) return;
  if (sel.kind === 'el') change((d) => removeEl(d, sel.id));
  else change((d) => ({ ...d, wires: d.wires.filter((w) => w.id !== sel.id) }));
  select(null);
}

export function LabView() {
  const draft = useLab((s) => s.draft);
  const tool = useLab((s) => s.tool);
  const sel = useLab((s) => s.sel);
  const wireFrom = useLab((s) => s.wireFrom);
  useLab((s) => s.tick);
  const svg = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<View>({ tx: 40, ty: 40, k: 1.4 });
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  const fit = useCallback(() => {
    const el = svg.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const b = bounds(useLab.getState().draft.elements.map((e) => elBox(e, registry)));
    const pad = 40;
    const k = Math.max(0.5, Math.min(2, (r.width - pad * 2) / Math.max(b.w, 200), (r.height - pad * 2 - 40) / Math.max(b.h, 150)));
    setView({ k, tx: r.width / 2 - (b.x + b.w / 2) * k, ty: (r.height + 30) / 2 - (b.y + b.h / 2) * k });
  }, []);

  useEffect(() => {
    fit();
    const st = useLab.getState();
    return useLab.subscribe((s) => {
      if (s.draft.id !== st.draft.id) requestAnimationFrame(fit);
    });
  }, [fit]);

  // Keyboard: Delete, Escape, S / W, undo and redo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable]')) return;
      const st = useLab.getState();
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        st.redo();
      } else if (mod || e.altKey) return;
      else if (e.key === 'Delete' || e.key === 'Backspace') deleteSelection();
      else if (e.key === 'Escape') {
        st.setWireFrom(null);
        st.setTool({ kind: 'select' });
        st.select(null);
      } else if (e.key === 's' || e.key === 'S') st.setTool({ kind: 'select' });
      else if (e.key === 'w' || e.key === 'W') st.setTool({ kind: 'wire' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const world = (e: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left - view.tx) / view.k, y: (e.clientY - r.top - view.ty) / view.k };
  };

  const capture = (e: RPointerEvent) => {
    try {
      svg.current?.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic pointer */
    }
  };

  const onBgDown = (e: RPointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const st = useLab.getState();
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const r = svg.current!.getBoundingClientRect();
      gesture.current = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), k0: view.k, cx: (a.x + b.x) / 2 - r.left, cy: (a.y + b.y) / 2 - r.top, tx: view.tx, ty: view.ty };
      capture(e);
      return;
    }
    if (st.tool.kind === 'place') {
      const p = world(e);
      const what = st.tool.what;
      const w = what.kind === 'block' ? 110 : 60;
      st.change(makeEl(what, snap(p.x - w / 2), snap(p.y - 10)));
      if (!e.shiftKey) st.setTool({ kind: 'select' });
      return;
    }
    st.setWireFrom(null);
    st.select(null);
    gesture.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, tx: view.tx, ty: view.ty };
    capture(e);
  };

  const onElDown = (e: RPointerEvent, el: LabEl) => {
    const st = useLab.getState();
    if (st.tool.kind === 'place') return; // falls through to the background: place on top
    e.stopPropagation();
    st.select({ kind: 'el', id: el.id });
    gesture.current = { kind: 'drag', el, sx: e.clientX, sy: e.clientY, moved: false };
    capture(e);
  };

  const onPortDown = (e: RPointerEvent, ep: string) => {
    const st = useLab.getState();
    if (st.tool.kind === 'place') return;
    e.stopPropagation();
    if (st.wireFrom && st.wireFrom !== ep) {
      connect(st.wireFrom, ep);
      st.setWireFrom(null);
      return;
    }
    st.setWireFrom(st.wireFrom === ep ? null : ep);
    setCursor(world(e));
    gesture.current = { kind: 'wire', from: ep, sx: e.clientX, sy: e.clientY, moved: false };
    capture(e);
  };

  const onWireDown = (e: RPointerEvent, w: LabWire) => {
    if (useLab.getState().tool.kind === 'place') return;
    e.stopPropagation();
    useLab.getState().select({ kind: 'wire', id: w.id });
  };

  const onMove = (e: RPointerEvent) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (useLab.getState().wireFrom) setCursor(world(e));
    if (!g) return;
    if (g.kind === 'pan') setView((v) => ({ ...v, tx: g.tx + e.clientX - g.sx, ty: g.ty + e.clientY - g.sy }));
    else if (g.kind === 'pinch') {
      if (pointers.current.size < 2) return;
      const [a, b] = [...pointers.current.values()];
      const k = Math.max(0.4, Math.min(3, (g.k0 * Math.hypot(a.x - b.x, a.y - b.y)) / g.d0));
      setView({ k, tx: g.cx - ((g.cx - g.tx) / g.k0) * k, ty: g.cy - ((g.cy - g.ty) / g.k0) * k });
    } else if (g.kind === 'drag') {
      const dx = snap((e.clientX - g.sx) / view.k);
      const dy = snap((e.clientY - g.sy) / view.k);
      if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 5) return;
      const st = useLab.getState();
      if (!g.moved) st.checkpoint();
      g.moved = true;
      st.change((d) => ({ ...d, elements: d.elements.map((x) => (x.id === g.el.id ? { ...x, x: g.el.x + dx, y: g.el.y + dy } : x)) }), false);
    } else if (g.kind === 'wire' && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) > 6) g.moved = true;
  };

  const onUp = (e: RPointerEvent) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    const st = useLab.getState();
    if (g.kind === 'drag' && !g.moved && g.el.kind === 'in') st.toggleInput(g.el.id);
    if (g.kind === 'wire' && g.moved) {
      const hit = (document.elementFromPoint(e.clientX, e.clientY) as Element | null)?.closest('[data-ep]')?.getAttribute('data-ep');
      if (hit && hit !== g.from) connect(g.from, hit);
      st.setWireFrom(null);
    }
  };

  /** The browser took the pointer away: put a dragged element back and leave everything else as it was. */
  const onCancel = (e: RPointerEvent) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    const st = useLab.getState();
    if (g.kind === 'drag' && g.moved) {
      st.undo(); // back to the checkpoint taken when the drag began
      useLab.setState({ future: [] });
    }
    if (g.kind === 'wire') st.setWireFrom(null);
  };

  const onWheel = (e: React.WheelEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const cx = e.clientX - r.left;
    const cy = e.clientY - r.top;
    setView((v) => {
      const k = Math.max(0.4, Math.min(3, v.k * Math.exp(-e.deltaY * 0.0015)));
      return { k, tx: cx - ((cx - v.tx) / v.k) * k, ty: cy - ((cy - v.ty) / v.k) * k };
    });
  };

  const zoom = (f: number) =>
    setView((v) => {
      const r = svg.current!.getBoundingClientRect();
      const cx = r.width / 2;
      const cy = r.height / 2;
      const k = Math.max(0.4, Math.min(3, v.k * f));
      return { k, tx: cx - ((cx - v.tx) / v.k) * k, ty: cy - ((cy - v.ty) / v.k) * k };
    });

  const els = new Map(draft.elements.map((e) => [e.id, e]));
  const from = wireFrom ? endpointXY(els, wireFrom, registry) : null;
  const hint =
    tool.kind === 'place'
      ? 'Tap the canvas to place it (hold Shift to place more)'
      : wireFrom
        ? 'Now tap the port to connect it to'
        : draft.elements.length
          ? 'Drag from a port to wire it. Tap an input pin to flip it.'
          : 'Start with an input pin, a gate and an output pin from the left.';

  return (
    <div className="fb-lab">
      <svg
        ref={svg}
        className={`fb-lab-svg${tool.kind === 'place' ? ' placing' : ''}${tool.kind === 'wire' ? ' wiring' : ''}`}
        onPointerDown={onBgDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onCancel}
        onWheel={onWheel}
        role="application"
        aria-label="Gate lab canvas"
      >
        <defs>
          <pattern id="labgrid" width={20 * view.k} height={20 * view.k} patternUnits="userSpaceOnUse" x={view.tx} y={view.ty}>
            <circle cx={1} cy={1} r="1" fill="var(--benchdot)" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#labgrid)" />
        <g transform={`translate(${view.tx} ${view.ty}) scale(${view.k})`}>
          <LabDrawing design={draft} valueOf={(ep) => labValue(draft, ep)} sel={sel} wireFrom={wireFrom} onElDown={onElDown} onPortDown={onPortDown} onWireDown={onWireDown} />
          {from && cursor && <line x1={from.x} y1={from.y} x2={cursor.x} y2={cursor.y} stroke="var(--accent)" strokeWidth="2" strokeDasharray="5 4" pointerEvents="none" />}
        </g>
      </svg>
      <div className="fb-lab-tools">
        <div className="fb-seg" role="group" aria-label="Lab tool">
          <button className={tool.kind !== 'wire' ? 'on' : ''} title="Select (S)" onClick={() => useLab.getState().setTool({ kind: 'select' })}>
            Select
          </button>
          <button className={tool.kind === 'wire' ? 'on' : ''} title="Wire (W)" onClick={() => useLab.getState().setTool({ kind: 'wire' })}>
            Wire
          </button>
        </div>
        <LabUndo />
        <div className="fb-seg" role="group" aria-label="Zoom">
          <button title="Zoom out" aria-label="Zoom out" onClick={() => zoom(1 / 1.25)}>
            −
          </button>
          <button title="Fit to the drawing" onClick={fit}>
            Fit
          </button>
          <button title="Zoom in" aria-label="Zoom in" onClick={() => zoom(1.25)}>
            +
          </button>
        </div>
      </div>
      <p className="fb-lab-hint">{hint}</p>
    </div>
  );
}

export function LabUndo() {
  const empty = useLab((s) => s.draft.elements.length === 0);
  const canUndo = useLab((s) => s.past.length > 0);
  const canRedo = useLab((s) => s.future.length > 0);
  return (
    <div className="fb-seg" role="group" aria-label="Undo">
      <button disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo" onClick={() => useLab.getState().undo()}>
        ↶
      </button>
      <button disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo" onClick={() => useLab.getState().redo()}>
        ↷
      </button>
      <button disabled={empty} title="Clear the lab (undo brings it back)" onClick={() => useLab.getState().open(blankChip(), false)}>
        Clear
      </button>
    </div>
  );
}
