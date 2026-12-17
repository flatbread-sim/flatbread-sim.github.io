import { create } from 'zustand';
import { traces } from '../frame';
import { sim, useStore, withDefaultPins } from '../store';
import { lessonById, loadDone, saveDone, stepState, tourStepMet, type Lesson } from './lessons';
import type { Circuit } from '../../engine/circuit';

interface LessonStore {
  /** The lesson being built on the bench, if any. */
  active: string | null;
  /** Lessons whose check has passed. */
  done: string[];
  /** On a tour, how many steps are done: they tick in order. */
  reached: number;
  /** Which Learn page is open: a guide page id, 'lessons', or null (the phone's list). */
  page: string | null;
  setPage(page: string | null): void;
  start(id: string): void;
  leave(): void;
  markDone(id: string): void;
}

export const useLesson = create<LessonStore>((set, get) => ({
  active: null,
  done: loadDone(),
  reached: 0,
  page: 'board',
  setPage: (page) => set({ page }),
  start(id) {
    const l = lessonById(id);
    if (!l) return;
    const st = useStore.getState();
    const built = withDefaultPins(l.start());
    st.edit((c) => ({ ...built, chips: c.chips }));
    st.select(null);
    traces.clear();
    useStore.setState((s) => ({ probes: [], fitN: s.fitN + 1 }));
    st.setMode('bench');
    set({ active: id, reached: 0 });
    advanceTour();
  },
  leave: () => set({ active: null }),
  markDone(id) {
    if (get().done.includes(id)) return;
    const done = [...get().done, id];
    saveDone(done);
    set({ done });
  },
}));

/** Tick off every tour step whose condition holds now, in order. */
export function advanceTour() {
  const { active, reached } = useLesson.getState();
  const l = active ? lessonById(active) : undefined;
  if (!l?.tour) return;
  const c = useStore.getState().circuit;
  const pin = (part: string, name: string) => {
    try {
      return sim.pinValue(part, name);
    } catch {
      return 'Z';
    }
  };
  let r = reached;
  while (r < l.steps.length && tourStepMet(c, l.steps[r], pin)) r++;
  if (r !== reached) {
    useLesson.setState({ reached: r });
    if (r === l.steps.length) useLesson.getState().markDone(l.id);
  }
}

// A tour follows the bench as it changes, and keeps an eye on the simulation for steps you watch happen.
useStore.subscribe(advanceTour);
setInterval(advanceTour, 250);

/** Index of the first step the bench doesn't have yet, or steps.length when all are there. */
export function currentStep(l: Lesson, c: Circuit): number {
  if (l.tour) return useLesson.getState().reached;
  const i = l.steps.findIndex((s) => stepState(c, s) !== 'done');
  return i < 0 ? l.steps.length : i;
}
