import { useEffect } from 'react';
import { create } from 'zustand';
import type { Logic } from '../engine/logic';
import { sim, useStore } from './store';

/** Bumped once per animation frame so views re-read the simulator. */
export const useFrame = create<{ n: number }>(() => ({ n: 0 }));

export const TRACE_SAMPLES = 240;
/** Probe history, newest last, sampled every frame. Kept outside React state. */
export const traces = new Map<string, Logic[]>();

/** Run the simulator in real time: one millisecond on the wall clock is one millisecond on the bench. */
export function useSimLoop() {
  useEffect(() => {
    let last = performance.now();
    let raf = 0;
    const loop = (t: number) => {
      const dt = Math.min(t - last, 100);
      last = t;
      sim.advance(dt * 1e6);
      for (const { hole } of useStore.getState().probes) {
        let row = traces.get(hole);
        if (!row) traces.set(hole, (row = []));
        row.push(sim.holeValue(hole));
        if (row.length > TRACE_SAMPLES) row.shift();
      }
      useFrame.setState((s) => ({ n: s.n + 1 }));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
}
