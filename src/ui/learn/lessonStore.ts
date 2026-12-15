import { create } from 'zustand';
import { traces } from '../frame';
import { useStore } from '../store';
import { lessonById, loadDone, saveDone, stepState, type Lesson } from './lessons';
import type { Circuit } from '../../engine/circuit';

interface LessonStore {
  /** The lesson being built on the bench, if any. */
  active: string | null;
  /** Lessons whose check has passed. */
  done: string[];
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
  page: 'board',
  setPage: (page) => set({ page }),
  start(id) {
    const l = lessonById(id);
    if (!l) return;
    const st = useStore.getState();
    const built = l.start();
    st.edit((c) => ({ ...built, chips: c.chips }));
    st.select(null);
    traces.clear();
    useStore.setState({ probes: [] });
    st.setMode('bench');
    set({ active: id });
  },
  leave: () => set({ active: null }),
  markDone(id) {
    if (get().done.includes(id)) return;
    const done = [...get().done, id];
    saveDone(done);
    set({ done });
  },
}));

/** Index of the first step the bench doesn't have yet, or steps.length when all are there. */
export function currentStep(l: Lesson, c: Circuit): number {
  const i = l.steps.findIndex((s) => stepState(c, s) !== 'done');
  return i < 0 ? l.steps.length : i;
}
