import { useEffect } from 'react';
import { create } from 'zustand';
import type { Logic } from '../engine/logic';
import { sim, useStore } from './store';

/** Bumped once per animation frame so views re-read the simulator. */
export const useFrame = create<{ n: number }>(() => ({ n: 0 }));

export const TRACE_SAMPLES = 240;
/** Probe history, newest last, sampled every frame. Kept outside React state. */
export const traces = new Map<string, Logic[]>();
/** Columns a change takes up while the clock is paused. */
const PAUSED_STEP = 6;

/** Run the simulator in real time: one millisecond on the wall clock is one millisecond on the bench. */
export function useSimLoop() {
  useEffect(() => {
    let last = performance.now();
    let raf = 0;
    const loop = (t: number) => {
      const dt = Math.min(t - last, 100);
      last = t;
      sim.advance(dt * 1e6);
      const { probes, circuit } = useStore.getState();
      // With every clock paused the traces stand still for inspection, and
      // only move on when something changes (a Step, a switch): each change
      // gets a few columns so a short pulse stays readable.
      const clocks = circuit.parts.filter((p) => p.type === 'clock');
      const paused = clocks.length > 0 && clocks.every((p) => p.props?.running === false);
      const now = probes.map(({ hole }) => sim.holeValue(hole));
      const changed = probes.some(({ hole }, i) => traces.get(hole)?.at(-1) !== now[i]);
      const columns = !paused ? 1 : changed ? PAUSED_STEP : 0;
      probes.forEach(({ hole }, i) => {
        let row = traces.get(hole);
        if (!row) traces.set(hole, (row = []));
        for (let k = 0; k < columns; k++) row.push(now[i]);
        if (row.length > TRACE_SAMPLES) row.splice(0, row.length - TRACE_SAMPLES);
      });
      useFrame.setState((s) => ({ n: s.n + 1 }));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
}
