import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import type { Circuit, PartInstance } from '../engine/circuit';
import { useFrame } from './frame';
import { holeXY, partPos } from './board/geometry';
import { stepClock } from './Inspector';
import { sim, useStore } from './store';

/** The part that a tray control just changed, so the board can make it glow. */
export const useFlash = create<{ id: string | null; n: number; note: string | null }>(() => ({ id: null, n: 0, note: null }));
let noteTimer = 0;
/** A short message at the foot of the screen, gone after two seconds. */
export function notify(note: string) {
  useFlash.setState({ note });
  clearTimeout(noteTimer);
  noteTimer = window.setTimeout(() => useFlash.setState({ note: null }), 2000);
}

/** Pin an output to the tray, or take it off. */
export function togglePin(part: PartInstance) {
  const pinned = part.props?.pinned !== true;
  useStore.getState().setProps(part.id, { pinned });
  flash(part.id);
  notify(pinned ? `${nameOf(part)} pinned to the controls tray` : `${nameOf(part)} unpinned`);
}
let flashTimer = 0;
export function flash(id: string) {
  useFlash.setState((s) => ({ id, n: s.n + 1 }));
  clearTimeout(flashTimer);
  flashTimer = window.setTimeout(() => useFlash.setState({ id: null }), 600);
}

const INPUTS = new Set(['toggle', 'button', 'dip4', 'dip8', 'clock']);
export const PINNABLE = new Set(['led', 'ledbar', '7seg']);

/** Where a part sits on the bench, to order the tray left to right, then top to bottom. */
function at(p: PartInstance, c: Circuit) {
  if (p.props?.pos) return partPos(p);
  const first = Object.values(p.pins)[0];
  return (first && holeXY(first, c)) || { x: 0, y: 0 };
}

const byPlace = (c: Circuit) => (a: PartInstance, b: PartInstance) => {
  const p = at(a, c);
  const q = at(b, c);
  return Math.abs(p.x - q.x) > 20 ? p.x - q.x : p.y - q.y;
};

/** A control's name: its label, or a plain default. */
export function nameOf(p: PartInstance) {
  if (typeof p.props?.label === 'string' && p.props.label) return p.props.label;
  if (p.type === 'clock') return 'CLOCK';
  return p.id.toUpperCase();
}

export function trayParts(c: Circuit) {
  const inputs = c.parts.filter((p) => INPUTS.has(p.type)).sort(byPlace(c));
  const outputs = c.parts.filter((p) => PINNABLE.has(p.type) && p.props?.pinned === true).sort(byPlace(c));
  return { inputs, outputs };
}

/** Long-press: fires after half a second held still; a quick tap does the ordinary thing. */
function useLongPress(onLong: () => void) {
  const timer = useRef(0);
  const fired = useRef(false);
  return {
    fired,
    handlers: {
      onPointerDown: () => {
        fired.current = false;
        timer.current = window.setTimeout(() => {
          fired.current = true;
          onLong();
        }, 500);
      },
      onPointerUp: () => clearTimeout(timer.current),
      onPointerLeave: () => clearTimeout(timer.current),
      onPointerCancel: () => clearTimeout(timer.current),
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    },
  };
}

/** A control's name. Long-press (or double-click) it to rename. */
function Name({ part }: { part: PartInstance }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(nameOf(part));
  const long = useLongPress(() => setEditing(true));
  useEffect(() => setText(nameOf(part)), [part, editing]);
  const onDone = () => setEditing(false);
  if (!editing)
    return (
      <span className="fb-ctray-name" title="Long-press to rename" {...long.handlers} onDoubleClick={() => setEditing(true)}>
        {nameOf(part)}
      </span>
    );
  const save = () => {
    useStore.getState().setProps(part.id, { label: text.trim().slice(0, 16) });
    onDone();
  };
  return (
    <input
      className="fb-ctray-edit"
      autoFocus
      value={text}
      maxLength={16}
      aria-label="Control name"
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter') save();
        if (e.key === 'Escape') onDone();
      }}
    />
  );
}

function Control({ part }: { part: PartInstance }) {
  const st = useStore.getState();
  const set = (patch: Record<string, unknown>) => {
    st.setProps(part.id, patch);
    flash(part.id);
  };
  const on = part.props?.on === true;
  let body: React.JSX.Element;
  if (part.type === 'toggle')
    body = (
      <button className={`fb-ctray-toggle${on ? ' on' : ''}`} aria-pressed={on} onClick={() => set({ on: !on })}>
        <i />
      </button>
    );
  else if (part.type === 'button') {
    const down = part.props?.pressed === true;
    body = (
      <button
        className={`fb-ctray-push${down ? ' on' : ''}`}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          set({ pressed: true });
        }}
        onPointerUp={() => set({ pressed: false })}
        onPointerCancel={() => set({ pressed: false })}
        aria-label="Hold to press"
      >
        PUSH
      </button>
    );
  } else if (part.type === 'dip4' || part.type === 'dip8') {
    const n = part.type === 'dip8' ? 8 : 4;
    const bits = (part.props?.on as boolean[] | undefined) ?? [];
    body = (
      <div className="fb-ctray-dip">
        {Array.from({ length: n }, (_, i) => (
          <button
            key={i}
            className={bits[i] ? 'on' : ''}
            aria-label={`Switch ${i + 1}`}
            aria-pressed={!!bits[i]}
            onClick={() => {
              const next = Array.from({ length: n }, (_, k) => !!bits[k]);
              next[i] = !next[i];
              set({ on: next });
            }}
          >
            <i />
            <small>{i + 1}</small>
          </button>
        ))}
      </div>
    );
  } else {
    const running = part.props?.running !== false;
    const hz = Number(part.props?.hz ?? 1);
    body = (
      <div className="fb-ctray-clock">
        <button className={`fb-run${running ? ' on' : ''}`} aria-label={running ? 'Pause clock' : 'Run clock'} onClick={() => set({ running: !running })}>
          {running ? '❚❚' : '▶'}
        </button>
        <button className="fb-btn" disabled={running} onClick={() => (stepClock(part.id), flash(part.id))}>
          Step
        </button>
        <select className="fb-hz" aria-label="Clock speed" value={hz} onChange={(e) => set({ hz: Number(e.target.value) })}>
          {[0.5, 1, 2, 4, 8, 32, 128].map((h) => (
            <option key={h} value={h}>
              {h} Hz
            </option>
          ))}
        </select>
      </div>
    );
  }
  return (
    <div className="fb-ctray-item">
      <Name part={part} />
      {body}
    </div>
  );
}

/** A live copy of a pinned output. Long-press to unpin it. */
function Output({ part }: { part: PartInstance }) {
  useFrame((s) => s.n);
  const long = useLongPress(() => useStore.getState().setProps(part.id, { pinned: false }));
  let lit: boolean[] = [];
  try {
    const v = sim.partState(part.id).lit;
    lit = Array.isArray(v) ? (v as boolean[]) : [v === true];
  } catch {
    /* not in the simulation yet */
  }
  let body: React.JSX.Element;
  if (part.type === 'led') body = <i className={`fb-ctray-led c-${String(part.props?.color ?? 'red')}${lit[0] ? ' on' : ''}`} />;
  else if (part.type === 'ledbar')
    body = (
      <div className="fb-ctray-bar">
        {Array.from({ length: 10 }, (_, i) => (
          <i key={i} className={lit[i] ? 'on' : ''} />
        ))}
      </div>
    );
  else body = <Digit lit={lit} />;
  return (
    <div className="fb-ctray-item out" title="Long-press to unpin" {...long.handlers}>
      <span className="fb-ctray-name">{nameOf(part)}</span>
      {body}
    </div>
  );
}

/** A small 7-segment digit, segments A to G and the point. */
function Digit({ lit }: { lit: boolean[] }) {
  const seg = (i: number, d: string) => <path key={i} d={d} className={lit[i] ? 'on' : ''} />;
  return (
    <svg className="fb-ctray-digit" viewBox="0 0 26 40" aria-hidden>
      {seg(0, 'M6 3h14l-2 3H8z')}
      {seg(1, 'M21 4l2 2-1 12-2 1-1-2 1-10z')}
      {seg(2, 'M20 21l2 1-1 12-2 2-2-3 1-10z')}
      {seg(3, 'M5 37h14l-2-3H7z')}
      {seg(4, 'M4 21l2-1 1 2-1 10-2 3-2-2z')}
      {seg(5, 'M5 4l2-1 2 3-1 10-1 2-2-1z')}
      {seg(6, 'M7 19h12l1 1-1 1H7l-1-1z')}
      {seg(7, 'M23 35a1.6 1.6 0 1 0 .01 0z')}
    </svg>
  );
}

/** The phone's front panel: every input on the bench as a big control, then the outputs you pinned. */
export function ControlTray() {
  const circuit = useStore((s) => s.circuit);
  const { inputs, outputs } = trayParts(circuit);
  if (!inputs.length && !outputs.length) return null;
  return (
    <div className="fb-ctray" role="toolbar" aria-label="Controls">
      {inputs.map((p) => (
        <Control key={p.id} part={p} />
      ))}
      {outputs.length > 0 && inputs.length > 0 && <span className="fb-ctray-sep" aria-hidden />}
      {outputs.map((p) => (
        <Output key={p.id} part={p} />
      ))}
    </div>
  );
}
