import { WORD_D, WORD_H, WORD_W } from './brandWord';
import { useSharedBench } from './FileActions';
import { ControlTray, useFlash } from './ControlTray';
import { LessonPanel } from './learn/LessonPanel';
import { currentStep, useLesson } from './learn/lessonStore';
import { lessonById } from './learn/lessons';
import { Gallery } from './Gallery';
import { MyBenches } from './MyBenches';
import { Learn } from './learn/Learn';
import { useEffect, useState } from 'react';
import { BoardView } from './board/BoardView';
import { useSimLoop } from './frame';
import { Inspector } from './Inspector';
import { Palette } from './Palette';
import { useStore } from './store';
import { Timing } from './Timing';
import { LabPalette } from './lab/LabPalette';
import { LabPanel } from './lab/LabPanel';
import { LabView } from './lab/LabView';
import { useLab } from './lab/labStore';
import { FloatingSetting, Logo, MainMenu, ModeSwitch, RunControls, SettingsMenu, BenchAdd, ThemeSetting, WiresFollowSetting, NetHighlightSetting, BoardWarningsSetting, ToolSwitch, UndoRedo, WireColorTray, WireStyleSwitch } from './TopBar';

function useNarrow() {
  const q = '(max-width: 820px)';
  const [narrow, setNarrow] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setNarrow(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return narrow;
}

export function App() {
  useSimLoop();
  const shareError = useSharedBench();
  const narrow = useNarrow();
  return (
    <>
      {narrow ? <PhoneLayout /> : <DesktopLayout />}
      <Gallery />
      <MyBenches />
      <Note />
      {shareError && (
        <div className="fb-toast" role="alert">
          {shareError}
        </div>
      )}
    </>
  );
}

function Note() {
  const note = useFlash((s) => s.note);
  return note ? (
    <div className="fb-toast" role="status">
      {note}
    </div>
  ) : null;
}

/** The word half of the horizontal lockup: text ink height is 0.523 of the gate's (John's proportions). */
function Wordmark({ height = 17 }: { height?: number }) {
  return (
    <svg className="fb-wordmark" width={(height * WORD_W) / WORD_H} height={height} viewBox={`0 0 ${WORD_W} ${WORD_H}`} fill="currentColor" role="img" aria-label="flatbread">
      <path d={WORD_D} />
    </svg>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="fb-brand">
      <MainMenu />
      <Logo />
      {!compact && <Wordmark />}
    </div>
  );
}

function DesktopLayout() {
  const mode = useStore((s) => s.mode);
  const lessonOn = useLesson((s) => s.active !== null);
  if (mode === 'learn')
    return (
      <div className="fb-app">
        <header className="fb-top">
          <Brand />
          <ModeSwitch />
          <div className="fb-top-right">
            <SettingsMenu />
          </div>
        </header>
        <Learn />
      </div>
    );
  if (mode === 'lab')
    return (
      <div className="fb-app">
        <header className="fb-top">
          <Brand />
          <ModeSwitch />
          <span className="fb-dim fb-lab-tag">Build chips from bare gates, then place them on the bench</span>
          <div className="fb-top-right">
            <SettingsMenu />
          </div>
        </header>
        <div className="fb-main">
          <aside className="fb-side left" aria-label="Lab parts">
            <LabPalette />
          </aside>
          <main className="fb-work">
            <LabView />
          </main>
          <aside className="fb-side right" aria-label="Chip">
            <LabPanel />
          </aside>
        </div>
      </div>
    );
  return (
    <div className="fb-app">
      <header className="fb-top">
        <Brand />
        <ModeSwitch />
        <ToolSwitch />
        <RunControls />
        <div className="fb-group">
          <span className="fb-label">Wires</span>
          <WireStyleSwitch />
        </div>
        <div className="fb-top-right">
          <UndoRedo />
          <SettingsMenu />
        </div>
      </header>
      <div className="fb-main">
        <aside className="fb-side left" aria-label="Parts">
          <Palette />
        </aside>
        <main className="fb-work">
          <section className="fb-bench" aria-label="Bench">
            <BoardView />
            <WireColorTray />
            <BenchAdd />
            <Legend />
          </section>
          <section className="fb-analyser" aria-label="Timing">
            <h3 className="fb-label">Timing</h3>
            <Timing />
          </section>
        </main>
        <aside className="fb-side right" aria-label={lessonOn ? 'Lesson and inspector' : 'Inspector'}>
          {lessonOn && <LessonPanel />}
          <Inspector />
        </aside>
      </div>
    </div>
  );
}

function Legend() {
  return (
    <div className="fb-legend" aria-hidden>
      <span>
        <i style={{ background: 'var(--hi)' }} />
        High
      </span>
      <span>
        <i style={{ background: '#5C6370' }} />
        Low
      </span>
      <span>
        <i style={{ background: '#A78BFA' }} />
        Floating
      </span>
    </div>
  );
}

type Sheet = 'lesson' | 'parts' | 'inspect' | 'timing' | 'settings';

/** On a phone the current lesson step rides along the top of the bench. */
function LessonStrip({ onOpen }: { onOpen: () => void }) {
  const id = useLesson((s) => s.active);
  const reached = useLesson((s) => s.reached);
  const circuit = useStore((s) => s.circuit);
  const l = id ? lessonById(id) : undefined;
  if (!l) return null;
  const at = currentStep(l, circuit);
  void reached;
  const text = at < l.steps.length ? l.steps[at].text.replace(/\*\*/g, '') : 'Every part is in. Check it works.';
  return (
    <button className="fb-lesson-strip" onClick={onOpen}>
      <span className="fb-label">
        {l.title} · {Math.min(at + 1, l.steps.length)}/{l.steps.length}
      </span>
      <span>{text}</span>
    </button>
  );
}

type LabSheet = 'parts' | 'chip';

function PhoneLab() {
  const [sheet, setSheet] = useState<LabSheet | null>(null);
  const tool = useLab((s) => s.tool);
  const toggle = (s: LabSheet) => setSheet((cur) => (cur === s ? null : s));
  return (
    <div className="fb-app phone">
      <header className="fb-top">
        <Brand compact />
        <ModeSwitch compact />
      </header>
      <section className="fb-bench fb-labwrap" aria-label="Gate lab">
        <LabView />
        {tool.kind === 'place' && (
          <div className="fb-toast">
            Tap the canvas to place it.
            <button onClick={() => useLab.getState().setTool({ kind: 'select' })}>Done</button>
          </div>
        )}
      </section>
      {sheet && (
        <div className="fb-sheet">
          <div className="fb-sheet-tabs" role="tablist">
            {(['parts', 'chip'] as LabSheet[]).map((s) => (
              <button key={s} role="tab" aria-selected={sheet === s} className={sheet === s ? 'on' : ''} onClick={() => setSheet(s)}>
                {s === 'parts' ? 'Parts' : 'Chip'}
              </button>
            ))}
            <button className="fb-sheet-close" aria-label="Close" onClick={() => setSheet(null)}>
              ×
            </button>
          </div>
          <div className="fb-sheet-body">
            {sheet === 'parts' && <LabPalette onPicked={() => setSheet(null)} />}
            {sheet === 'chip' && <LabPanel />}
          </div>
        </div>
      )}
      <nav className="fb-toolrow" aria-label="Lab tools">
        <button className={`fb-btn${sheet === 'parts' ? ' on' : ''}`} onClick={() => toggle('parts')}>
          Parts
        </button>
        <button className={`fb-btn${sheet === 'chip' ? ' on' : ''}`} onClick={() => toggle('chip')}>
          Chip &amp; pins
        </button>
      </nav>
    </div>
  );
}

function PhoneLayout() {
  const mode = useStore((s) => s.mode);
  if (mode === 'learn')
    return (
      <div className="fb-app phone">
        <header className="fb-top">
          <Brand compact />
          <ModeSwitch compact />
        </header>
        <Learn phone />
      </div>
    );
  return mode === 'lab' ? <PhoneLab /> : <PhoneBench />;
}

function PhoneBench() {
  const lessonOn = useLesson((s) => s.active !== null);
  const trayOn = useStore((s) => s.tray);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const selected = useStore((s) => s.selected);
  const tool = useStore((s) => s.tool);
  const st = useStore.getState();
  const toggle = (s: Sheet) => setSheet((cur) => (cur === s ? null : s));
  return (
    <div className="fb-app phone">
      <header className="fb-top">
        <Brand compact />
        <ModeSwitch compact />
        <div className="fb-top-right">
          <RunControls compact />
        </div>
      </header>
      <section className="fb-bench" aria-label="Bench">
        <BoardView />
        <WireColorTray />
        <BenchAdd />
        {lessonOn && sheet !== 'lesson' && <LessonStrip onOpen={() => setSheet('lesson')} />}
        {tool.kind === 'place' && (
          <div className="fb-toast">
            Placing <b>{tool.type}</b>. Tap the board.
            <button onClick={() => st.setTool({ kind: 'select' })}>Done</button>
          </div>
        )}
      </section>
      {trayOn && !sheet && <ControlTray />}
      {sheet && (
        <div className="fb-sheet">
          <div className="fb-sheet-tabs" role="tablist">
            {((lessonOn ? ['lesson'] : []).concat(['parts', 'inspect', 'timing', 'settings']) as Sheet[]).map((s) => (
              <button key={s} role="tab" aria-selected={sheet === s} className={sheet === s ? 'on' : ''} onClick={() => setSheet(s)}>
                {s[0].toUpperCase() + s.slice(1)}
              </button>
            ))}
            <button className="fb-sheet-close" aria-label="Close" onClick={() => setSheet(null)}>
              ×
            </button>
          </div>
          <div className="fb-sheet-body">
            {sheet === 'lesson' && <LessonPanel />}
            {sheet === 'parts' && <Palette onPicked={() => setSheet(null)} />}
            {sheet === 'inspect' && <Inspector />}
            {sheet === 'timing' && <Timing />}
            {sheet === 'settings' && (
              <div className="fb-settings">
                <span className="fb-label">Wires</span>
                <WireStyleSwitch />
                <ThemeSetting />
                <FloatingSetting />
                <WiresFollowSetting />
                <NetHighlightSetting />
                <BoardWarningsSetting />
                <button className="fb-btn" onClick={() => st.powerCycle()}>
                  Reset (power-cycle the chips)
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      <nav className="fb-toolrow" aria-label="Tools">
        <ToolSwitch />
        <button className={`fb-btn${sheet === 'parts' ? ' on' : ''}`} onClick={() => toggle('parts')}>
          Parts
        </button>
        <button className={`fb-btn${sheet === 'inspect' ? ' on' : ''}${selected ? ' dot' : ''}`} onClick={() => toggle('inspect')}>
          Inspect
        </button>
        <button className={`fb-btn${sheet === 'timing' ? ' on' : ''}`} onClick={() => toggle('timing')}>
          Timing
        </button>
        <button className={`fb-btn icon${trayOn ? ' on' : ''}`} aria-label={trayOn ? 'Hide the controls tray' : 'Show the controls tray'} aria-pressed={trayOn} onClick={() => st.setPref('tray', !trayOn)}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
            <rect x="1.5" y="9" width="13" height="5" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="5" cy="11.5" r="1.2" fill="currentColor" />
            <circle cx="11" cy="11.5" r="1.2" fill="currentColor" />
          </svg>
        </button>
        <button className={`fb-btn icon${sheet === 'settings' ? ' on' : ''}`} aria-label="Settings" onClick={() => toggle('settings')}>
          ⚙
        </button>
        <UndoRedo />
      </nav>
    </div>
  );
}
