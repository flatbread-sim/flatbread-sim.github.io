import { useEffect } from 'react';
import { create } from 'zustand';
import type { Logic } from '../engine/logic';
import { sim, useStore } from './store';

/** Bumped on each animation frame in which the simulator changed, so views re-read it. */
export const useFrame = create<{ n: number }>(() => ({ n: 0 }));
/** Bumped on each frame the timing traces moved. */
export const useTraceFrame = create<{ n: number }>(() => ({ n: 0 }));

export const TRACE_SAMPLES = 240;
/** Probe history, newest last, sampled every frame. Kept outside React state. */
export const traces = new Map<string, Logic[]>();
/** Columns a change takes up while the clock is paused. */
const PAUSED_STEP = 6;

/** Run the simulator in real time: one millisecond on the wall clock is one millisecond on the bench. */
/** Set while a finger pans or pinches the bench: redraws wait, so the gesture stays smooth. */
export const gesture = { active: false };

export function useSimLoop() {
  useEffect(() => {
    let last = performance.now();
    let seen = -1;
    // How long a redraw takes on this device (render and paint), smoothed. A slow phone with a big
    // bench redraws less often, so taps and switches still get a look in between.
    let cost = 0;
    let drewAt = -1;
    let lastDraw = 0;
    let raf = 0;
    const loop = (t: number) => {
      if (drewAt >= 0) {
        cost = cost * 0.8 + (t - drewAt) * 0.2;
        drewAt = -1;
      }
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
      if (columns && probes.length) useTraceFrame.setState((s) => ({ n: s.n + 1 }));
      // A bench that stood still (paused, nothing switching) is not redrawn at all.
      const gap = Math.min(250, Math.max(0, 2 * cost - 20));
      if (sim.version !== seen && !gesture.active && t - lastDraw >= gap) {
        seen = sim.version;
        lastDraw = t;
        drewAt = t;
        useFrame.setState((s) => ({ n: s.n + 1 }));
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
}
