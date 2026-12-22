import { useLesson } from './learn/lessonStore';
import { FileActions } from './FileActions';
import { boardBounds, setLayout } from './board/geometry';
import { useEffect, useRef, useState } from 'react';
import { stepClock } from './Inspector';
import { useStore, WIRE_COLORS, type WireStyle } from './store';

export function Logo({ size = 28 }: { size?: number }) {
  // The emblem: an XOR gate in silhouette, output up, inputs down (John's favourite gate, and his tattoo).
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="currentColor" stroke="currentColor" className="fb-logo" aria-hidden>
      <rect x="14.6" y="1" width="2.8" height="7" rx="1.4" stroke="none" />
      <path d="M5.2 20 C5.6 13.5 9.5 9 16 4.8 C22.5 9 26.4 13.5 26.8 20 C20.5 16.6 11.5 16.6 5.2 20 Z" stroke="none" />
      <path d="M5.4 24 C11.5 20.6 20.5 20.6 26.6 24" fill="none" strokeWidth="3" strokeLinecap="round" />
      <rect x="10.4" y="22.2" width="3" height="8.6" rx="1.4" stroke="none" />
      <rect x="18.6" y="22.2" width="3" height="8.6" rx="1.4" stroke="none" />
    </svg>
  );
}

/** Clock controls act on the first clock module on the bench. */
export function useClock() {
  const clock = useStore((s) => s.circuit.parts.find((p) => p.type === 'clock'));
  return clock;
}

export function RunControls({ compact = false }: { compact?: boolean }) {
  const clock = useClock();
  const st = useStore.getState();
  if (!clock) return null;
  const running = clock.props?.running !== false;
  const hz = Number(clock.props?.hz ?? 1);
  return (
    <div className="fb-group">
      <button className={`fb-run${running ? ' on' : ''}`} onClick={() => st.setProps(clock.id, { running: !running })} aria-label={running ? 'Pause clock' : 'Run clock'}>
        {running ? (
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
            <rect x="2" y="1.5" width="3" height="9" rx="1" fill="currentColor" />
            <rect x="7" y="1.5" width="3" height="9" rx="1" fill="currentColor" />
          </svg>
        ) : (
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
            <path d="M3 1.5l7 4.5-7 4.5z" fill="currentColor" />
          </svg>
        )}
        {!compact && <span>{running ? 'Pause' : 'Run'}</span>}
      </button>
      <button className="fb-btn" disabled={running} onClick={() => stepClock(clock.id)} aria-label="Step" title="Step one clock cycle">
        {compact ? (
          <svg width="14" height="12" viewBox="0 0 14 12" aria-hidden>
            <path d="M2 1.5l7 4.5-7 4.5z" fill="currentColor" />
            <rect x="10" y="1.5" width="2.4" height="9" rx="1" fill="currentColor" />
          </svg>
        ) : (
          'Step'
        )}
      </button>
      {!compact && (
        <button className="fb-btn" title="Power-cycle: every chip back to its power-up state; wiring stays" onClick={() => st.powerCycle()}>
          Reset
        </button>
      )}
      {(
        <select className={`fb-hz${compact ? ' compact' : ''}`} aria-label="Clock speed" value={HZ.includes(hz) ? hz : ''} onChange={(e) => st.setProps(clock.id, { hz: Number(e.target.value) })}>
          {!HZ.includes(hz) && <option value="">{hz} Hz</option>}
          {HZ.map((h) => (
            <option key={h} value={h}>
              {h} Hz
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

const HZ = [0.5, 1, 2, 4, 8, 32, 128];

/** Bench or gate lab. */
export function ModeSwitch({ compact = false }: { compact?: boolean }) {
  const mode = useStore((s) => s.mode);
  const st = useStore.getState();
  return (
    <div className="fb-seg fb-mode" role="tablist" aria-label="Workspace">
      <button role="tab" aria-selected={mode === 'bench'} className={mode === 'bench' ? 'on' : ''} onClick={() => st.setMode('bench')}>
        Bench
      </button>
      <button role="tab" aria-selected={mode === 'lab'} className={mode === 'lab' ? 'on' : ''} onClick={() => st.setMode('lab')}>
        {compact ? 'Lab' : 'Gate lab'}
      </button>
    </div>
  );
}

export function ToolSwitch() {
  const tool = useStore((s) => s.tool);
  const st = useStore.getState();
  return (
    <div className="fb-group">
      <div className="fb-seg" role="group" aria-label="Tool">
        <button className={tool.kind === 'select' ? 'on' : ''} title="Select (S)" aria-label="Select" onClick={() => st.setTool({ kind: 'select' })}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden>
            <path d="M3 2l9 5.2-4 1.1-1.6 3.9z" />
          </svg>
          <span className="fb-tooltext">Select</span>
        </button>
        <button className={tool.kind === 'wire' ? 'on' : ''} title="Wire (W)" aria-label="Wire" onClick={() => st.setTool({ kind: 'wire' })}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
            <path d="M3 12C3 5 13 11 13 4" />
          </svg>
          <span className="fb-tooltext">Wire</span>
        </button>
      </div>
    </div>
  );
}

export function WireStyleSwitch() {
  const style = useStore((s) => s.wireStyle);
  return (
    <div className="fb-seg" role="group" aria-label="Wire style">
      {(['straight', 'curved', 'spaghetti'] as WireStyle[]).map((w) => (
        <button key={w} className={style === w ? 'on' : ''} onClick={() => useStore.getState().setPref('wireStyle', w)}>
          {w[0].toUpperCase() + w.slice(1)}
        </button>
      ))}
    </div>
  );
}

export function FloatingSetting() {
  const floating = useStore((s) => s.floating);
  return (
    <label className="fb-setting">
      Floating inputs
      <select value={floating} onChange={(e) => useStore.getState().setPref('floating', e.target.value as 'ttl' | 'strict')}>
        <option value="ttl">Read high (real TTL)</option>
        <option value="strict">Strict (show X)</option>
      </select>
    </label>
  );
}

export function ThemeSetting() {
  const theme = useStore((s) => s.theme);
  return (
    <div className="fb-setting">
      Theme
      <div className="fb-seg" role="radiogroup" aria-label="Theme">
        {(
          [
            ['night', 'Night'],
            ['day', 'Day'],
            ['slate', 'Slate'],
          ] as const
        ).map(([v, label]) => (
          <button key={v} role="radio" aria-checked={theme === v} className={theme === v ? 'on' : ''} onClick={() => useStore.getState().setPref('theme', v)}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function NetHighlightSetting() {
  const on = useStore((s) => s.netHighlight);
  return (
    <label className="fb-setting">
      Light up nets on hover
      <input type="checkbox" checked={on} onChange={(e) => useStore.getState().setPref('netHighlight', e.target.checked)} />
    </label>
  );
}

export function BoardWarningsSetting() {
  const on = useStore((s) => s.boardWarnings);
  return (
    <label className="fb-setting">
      Show warnings on the board
      <input type="checkbox" checked={on} onChange={(e) => useStore.getState().setPref('boardWarnings', e.target.checked)} />
    </label>
  );
}

export function WiresFollowSetting() {
  const on = useStore((s) => s.wiresFollow);
  return (
    <label className="fb-setting">
      Wires follow moved parts
      <input type="checkbox" checked={on} onChange={(e) => useStore.getState().setPref('wiresFollow', e.target.checked)} />
    </label>
  );
}

/** A drop-down that closes on a click or tap anywhere else, on focus moving out, or on Escape. */
function usePopover() {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      wrap.current?.querySelector<HTMLElement>('button')?.focus(); // back to the button that opened it
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('focusin', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('focusin', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return { open, setOpen, wrap };
}

/** Settings that are set once and left alone live behind a gear, not on the bar. */
export function SettingsMenu() {
  const { open, setOpen, wrap } = usePopover();
  return (
    <div className="fb-menu-wrap" ref={wrap}>
      <button className={`fb-btn icon${open ? ' on' : ''}`} aria-label="Settings" aria-expanded={open} onClick={() => setOpen(!open)}>
        ⚙
      </button>
      {open && (
        <div className="fb-menu" role="dialog" aria-label="Settings">
          <ThemeSetting />
          <FloatingSetting />
          <WiresFollowSetting />
          <NetHighlightSetting />
          <BoardWarningsSetting />
        </div>
      )}
    </div>
  );
}

/** The ☰ menu: things you open (templates, the guide, lessons) and this bench's file actions. */
export function MainMenu() {
  const { open, setOpen, wrap } = usePopover();
  const mode = useStore((s) => s.mode);
  const st = useStore.getState();
  const learn = (page: string) => {
    useLesson.getState().setPage(page);
    st.setMode('learn');
    setOpen(false);
  };
  const close = () => setOpen(false);
  return (
    <div className="fb-menu-wrap" ref={wrap}>
      <button className={`fb-btn icon fb-burger${open || mode === 'learn' ? ' on' : ''}`} aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
          <path d="M2 4h12M2 8h12M2 12h12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <div className="fb-menu left fb-main-menu" role="menu" aria-label="Menu">
          <button className="fb-menu-item" role="menuitem" onClick={() => { st.setGallery(true); close(); }}>
            <span>Templates…</span>
            <small>Ready-made benches, from one LED to the SAP-1</small>
          </button>
          <button className="fb-menu-item" role="menuitem" onClick={() => learn('board')}>
            <span>Getting started</span>
            <small>How the board, parts and tools work</small>
          </button>
          <button className="fb-menu-item" role="menuitem" onClick={() => learn(`lesson:${useLesson.getState().active ?? 'light'}`)}>
            <span>Lessons</span>
            <small>Guided builds, step by step</small>
          </button>
          {mode !== 'bench' && (
            <button className="fb-menu-item" role="menuitem" onClick={() => { st.setMode('bench'); close(); }}>
              <span>Back to the bench</span>
            </button>
          )}
          <hr />
          <FileActions onDone={close} />
          <div className="fb-menu-actions">
            <button className="fb-btn" onClick={() => { st.clear(); close(); }}>
              Clear the bench
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function UndoRedo() {
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const st = useStore.getState();
  return (
    <div className="fb-group">
      <button className="fb-btn icon" disabled={!canUndo} onClick={st.undo} aria-label="Undo" title="Undo (Ctrl+Z)">
        ↶
      </button>
      <button className="fb-btn icon" disabled={!canRedo} onClick={st.redo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)">
        ↷
      </button>
    </div>
  );
}

/** Shown on the bench while the Wire tool is on: the colour for the next jumper. */
export function WireColorTray() {
  const tool = useStore((s) => s.tool);
  const wireColor = useStore((s) => s.wireColor);
  if (tool.kind !== 'wire') return null;
  return (
    <div className="fb-tray" role="radiogroup" aria-label="New wire colour">
      {WIRE_COLORS.map((c) => (
        <button key={c} role="radio" aria-checked={wireColor === c} aria-label={c} className={`fb-swatch c-${c}${wireColor === c ? ' on' : ''}`} onClick={() => useStore.getState().setPref('wireColor', c)} />
      ))}
    </div>
  );
}

/** Bench buttons: another breadboard, or a rail strip (eight long rails, for a bus or power). */
export function BenchAdd() {
  const tool = useStore((s) => s.tool);
  if (tool.kind === 'wire') return null;
  const add = (kind: 'board' | 'rails') =>
    useStore.getState().edit((c) => {
      const boards = c.boards.length ? c.boards : [{ id: 'b1' }];
      const prefix = kind === 'rails' ? 'rs' : 'b';
      let n = 1;
      while (boards.some((b) => b.id === `${prefix}${n}`)) n++;
      setLayout(boards);
      const bottom = Math.max(...boards.map((b) => { const r = boardBounds(b); return r.y + r.h; }));
      const id = `${prefix}${n}`;
      const name = kind === 'rails' ? `Rail strip ${n}` : `Board ${n}`;
      return { ...c, boards: [...boards, { id, name, kind, x: 0, y: Math.ceil((bottom + 42) / 14) * 14, rot: 0 }] };
    });
  return (
    <div className="fb-benchadd">
      <button onClick={() => add('board')}>+ Board</button>
      <button onClick={() => add('rails')}>+ Rail strip</button>
    </div>
  );
}
