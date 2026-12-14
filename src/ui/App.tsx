import { useEffect, useMemo, useRef, useState } from 'react';
import type { Logic } from '../engine/logic';
import { Simulator, type FloatingPolicy } from '../engine/simulator';
import { createRegistry } from '../parts/registry';
import { counterDemo } from './demo';

const HISTORY = 48;
const SIGNALS = ['CLK', 'QA', 'QB', 'QC', 'QD'] as const;

/**
 * Engine preview: a 74LS161 counting real clock pulses, with LEDs and a
 * small timing trace. The illustrated board UI replaces this page next.
 */
export function App() {
  const sim = useMemo(() => new Simulator(counterDemo(), createRegistry()), []);
  const [, setFrame] = useState(0);
  const [hz, setHz] = useState(2);
  const [running, setRunning] = useState(true);
  const [plugged, setPlugged] = useState(true);
  const [floating, setFloating] = useState<FloatingPolicy>('ttl');
  const trace = useRef<Record<string, Logic[]>>(Object.fromEntries(SIGNALS.map((s) => [s, []])));
  const pulse = useRef(0);

  useEffect(() => {
    let last = performance.now();
    let sampleAt = 0;
    let raf = 0;
    const loop = (t: number) => {
      const dt = Math.min(t - last, 100);
      last = t;
      sim.advance(dt * 1e6); // real time: 1 ms of wall clock is 1,000,000 ns of circuit time
      sampleAt += dt;
      const every = Math.max(20, 1000 / hz / 4);
      if (sampleAt >= every) {
        sampleAt = 0;
        record();
      }
      setFrame((f) => f + 1);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [sim, hz]);

  function record() {
    for (const s of SIGNALS) {
      const row = trace.current[s];
      row.push(sim.pinValue('u1', s));
      if (row.length > HISTORY) row.shift();
    }
  }

  const set = (id: string, patch: Record<string, unknown>) => sim.setProps(id, patch);
  const value = ['QA', 'QB', 'QC', 'QD'].reduce((n, q, i) => (sim.pinValue('u1', q) === '1' ? n | (1 << i) : n), 0);
  const powered = sim.isPowered('u1');
  const warnings = sim.warnings();

  return (
    <main className="fb">
      <header className="fb-top">
        <div className="fb-brand">
          <span className="fb-mark" aria-hidden />
          Flatbread
        </div>
        <span className="fb-tag">engine preview</span>
      </header>

      <section className="fb-card">
        <h1>A 74LS161 counting real clock pulses</h1>
        <p className="fb-sub">
          Charger on the rails, clock module into CLK, an LED and resistor on each output. Every value here comes from the
          simulator: nets built from breadboard strips, 0/1/X/Z logic and datasheet delays. The illustrated board replaces
          this page next.
        </p>

        <div className="fb-leds" role="img" aria-label={`Count ${powered ? value : 'off'}`}>
          {[3, 2, 1, 0].map((i) => (
            <div key={i} className="fb-led">
              <svg viewBox="0 0 40 52" width="40" height="52" aria-hidden>
                <path d="M8 22a12 12 0 0 1 24 0v18H8z" className={sim.partState(`led${i}`).lit ? 'lit' : ''} />
                <rect x="5" y="40" width="30" height="5" rx="1.5" className="rim" />
              </svg>
              <span>Q{'ABCD'[i]}</span>
            </div>
          ))}
          <div className="fb-count">
            <b>{powered ? value.toString(2).padStart(4, '0') : '----'}</b>
            <span>{powered ? `= ${value}` : 'no power'}</span>
          </div>
        </div>

        <div className="fb-controls">
          <button
            className={plugged ? 'on' : ''}
            onClick={() => {
              set('psu', { plugged: !plugged });
              setPlugged(!plugged);
            }}
          >
            {plugged ? 'Unplug charger' : 'Plug in charger'}
          </button>
          <button
            onClick={() => {
              set('clk', { running: !running });
              setRunning(!running);
            }}
          >
            {running ? 'Pause clock' : 'Run clock'}
          </button>
          <button
            disabled={running}
            onClick={() => {
              set('clk', { pulse: ++pulse.current });
              record();
            }}
          >
            Step half-pulse
          </button>
          <label>
            Speed
            <select
              value={hz}
              onChange={(e) => {
                const v = Number(e.target.value);
                set('clk', { hz: v });
                setHz(v);
              }}
            >
              {[0.5, 1, 2, 4, 8].map((h) => (
                <option key={h} value={h}>
                  {h} Hz
                </option>
              ))}
            </select>
          </label>
          <label>
            Floating inputs
            <select
              value={floating}
              onChange={(e) => {
                const v = e.target.value as FloatingPolicy;
                sim.setFloatingPolicy(v);
                setFloating(v);
              }}
            >
              <option value="ttl">Read high (like real TTL)</option>
              <option value="strict">Strict (show X)</option>
            </select>
          </label>
        </div>

        <svg className="fb-trace" viewBox={`0 0 ${HISTORY * 10 + 40} ${SIGNALS.length * 26}`} aria-label="Timing trace">
          {SIGNALS.map((s, r) => {
            const y = r * 26 + 6;
            const pts = trace.current[s];
            let d = '';
            pts.forEach((v, k) => {
              const yy = v === '1' ? y : v === '0' ? y + 14 : y + 7;
              d += `${k === 0 ? 'M' : 'L'}${40 + k * 10} ${yy} L${50 + k * 10} ${yy} `;
            });
            return (
              <g key={s}>
                <text x="0" y={y + 12}>
                  {s}
                </text>
                <path d={d} className={s === 'CLK' ? 'clk' : ''} />
              </g>
            );
          })}
        </svg>

        <ul className="fb-warn">
          {warnings.length === 0 && <li className="ok">No warnings</li>}
          {warnings.map((w, k) => (
            <li key={k}>
              {w.kind === 'unpowered' && `${w.partId} has no power`}
              {w.kind === 'floating' && `${w.partId} pin ${w.pin} is floating`}
              {w.kind === 'conflict' && `Bus conflict on ${w.holes.length} holes`}
              {w.kind === 'oscillation' && 'The circuit is oscillating'}
            </li>
          ))}
        </ul>
      </section>
      <footer className="fb-foot">Digital only · 74LS series · runs in your browser</footer>
    </main>
  );
}
