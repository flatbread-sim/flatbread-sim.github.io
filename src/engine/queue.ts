/**
 * A min-heap of timed events. Events at the same time come out in the order
 * they were pushed, so the simulation is deterministic.
 */
export class EventQueue<T> {
  private heap: Array<{ time: number; seq: number; item: T }> = [];
  private seq = 0;

  get empty() {
    return this.heap.length === 0;
  }

  get size() {
    return this.heap.length;
  }

  clear() {
    this.heap = [];
  }

  peekTime(): number | undefined {
    return this.heap[0]?.time;
  }

  push(time: number, item: T) {
    const node = { time, seq: this.seq++, item };
    const h = this.heap;
    h.push(node);
    let i = h.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.less(h[i], h[parent])) break;
      [h[i], h[parent]] = [h[parent], h[i]];
      i = parent;
    }
  }

  pop(): { time: number; item: T } | undefined {
    const h = this.heap;
    if (h.length === 0) return undefined;
    const top = h[0];
    const last = h.pop()!;
    if (h.length > 0) {
      h[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < h.length && this.less(h[l], h[m])) m = l;
        if (r < h.length && this.less(h[r], h[m])) m = r;
        if (m === i) break;
        [h[i], h[m]] = [h[m], h[i]];
        i = m;
      }
    }
    return { time: top.time, item: top.item };
  }

  private less(a: { time: number; seq: number }, b: { time: number; seq: number }) {
    return a.time < b.time || (a.time === b.time && a.seq < b.seq);
  }
}
