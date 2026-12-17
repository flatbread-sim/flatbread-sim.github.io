import { useTraceFrame, traces, TRACE_SAMPLES } from './frame';
import { useStore } from './store';

/** The logic analyser: one row per probe, newest sample on the right. */
export function Timing() {
  useTraceFrame((s) => s.n);
  const probes = useStore((s) => s.probes);
  const W = TRACE_SAMPLES * 3;
  if (!probes.length)
    return <p className="fb-dim fb-timing-empty">Pick a wire or a chip pin and choose “Add to timing” to watch it here.</p>;
  return (
    <div className="fb-timing">
      {probes.map((p) => {
        const row = traces.get(p.hole) ?? [];
        const off = TRACE_SAMPLES - row.length;
        let d = '';
        let x = '';
        row.forEach((v, k) => {
          const px = (off + k) * 3;
          const y = v === '1' ? 3 : v === '0' ? 19 : 11;
          d += `${k === 0 ? 'M' : 'L'}${px} ${y} L${px + 3} ${y} `;
          if (v === 'X' || v === 'Z') x += `M${px} 11 L${px + 3} 11 `;
        });
        const now = row[row.length - 1] ?? 'Z';
        return (
          <div key={p.hole} className="fb-trace-row">
            <span className="mono fb-trace-label" title={p.hole}>
              {p.label}
            </span>
            <svg viewBox={`0 0 ${W} 22`} preserveAspectRatio="none" aria-label={`${p.label} trace`}>
              <path d={d} className={now === '1' ? 'hi' : ''} />
              {x && <path d={x} className="und" />}
            </svg>
            <span className={`fb-val v${now}`}>{now === 'Z' ? 'F' : now}</span>
            <button className="fb-mini" aria-label={`Remove ${p.label}`} onClick={() => useStore.getState().removeProbe(p.hole)}>
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
