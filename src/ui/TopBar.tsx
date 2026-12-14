import { useState } from 'react';
import { stepClock } from './Inspector';
import { useStore, WIRE_COLORS, type WireStyle } from './store';

export function Logo() {
  return (
    <svg width="28" height="28" viewBox="0 0 30 30" aria-hidden>
      <rect x="2" y="4" width="26" height="22" rx="7" fill="#F6EEDC" stroke="#211E1B" strokeWidth="1.6" />
      <line x1="4" y1="15" x2="26" y2="15" stroke="#E8DCC2" strokeWidth="3" />
      {[9, 15, 21].map((x) => (
        <g key={x}>
          <circle cx={x} cy="10" r="1.8" fill={x === 21 ? '#FFB703' : '#3A332C'} />
          <circle cx={x} cy="20" r="1.8" fill="#3A332C" />
        </g>
      ))}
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
      <button className="fb-btn" disabled={running} onClick={() => stepClock(clock.id)}>
        Step
      </button>
      {!compact && (
        <div className="fb-seg" role="group" aria-label="Clock speed">
          {[0.5, 1, 2, 4, 8].map((h) => (
            <button key={h} className={hz === h ? 'on' : ''} onClick={() => st.setProps(clock.id, { hz: h })}>
              {h}
            </button>
          ))}
          <span className="fb-seg-unit">Hz</span>
        </div>
      )}
    </div>
  );
}

export function PowerPill() {
  const charger = useStore((s) => s.circuit.parts.find((p) => p.type === 'charger'));
  if (!charger) return null;
  const on = charger.props?.plugged !== false;
  return (
    <button className="fb-pill" aria-pressed={on} onClick={() => useStore.getState().setProps(charger.id, { plugged: !on })} title="Plug or unplug the charger">
      <span className="dot" style={{ background: on ? '#FFB703' : '#5C6370' }} />
      {on ? '5 V on' : 'Unplugged'}
    </button>
  );
}

export function ToolSwitch() {
  const tool = useStore((s) => s.tool);
  const st = useStore.getState();
  return (
    <div className="fb-group">
      <div className="fb-seg" role="group" aria-label="Tool">
        <button className={tool.kind === 'select' ? 'on' : ''} onClick={() => st.setTool({ kind: 'select' })}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden>
            <path d="M3 2l9 5.2-4 1.1-1.6 3.9z" />
          </svg>
          Select
        </button>
        <button className={tool.kind === 'wire' ? 'on' : ''} onClick={() => st.setTool({ kind: 'wire' })}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
            <path d="M3 12C3 5 13 11 13 4" />
          </svg>
          Wire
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

/** Settings that are set once and left alone live behind a gear, not on the bar. */
export function SettingsMenu() {
  const [open, setOpen] = useState(false);
  return (
    <div className="fb-menu-wrap">
      <button className={`fb-btn icon${open ? ' on' : ''}`} aria-label="Settings" aria-expanded={open} onClick={() => setOpen(!open)}>
        ⚙
      </button>
      {open && (
        <div className="fb-menu" role="dialog" aria-label="Settings">
          <FloatingSetting />
          <button className="fb-btn" onClick={() => { useStore.getState().reset(); setOpen(false); }}>
            Start over with the example
          </button>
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
