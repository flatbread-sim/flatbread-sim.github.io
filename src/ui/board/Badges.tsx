import type { PointerEvent as RPointerEvent } from 'react';
import { useFrame } from '../frame';
import { benchWarnings, registry, useStore } from '../store';
import { badgeMarks } from './badgeMarks';

/**
 * Warnings drawn on the board itself, beside the parts they are about:
 * a red "!" on a chip whose output is fighting another (with a ring on each
 * fighting pin), and a quiet amber "?" on a powered chip with a floating
 * input (its pins are ringed once the chip is selected, so a half-built
 * lesson step isn't covered in rings). Tapping a badge selects the chip,
 * and the inspector says what is wrong in words.
 */
export function Badges({ upp }: { upp: number }) {
  useFrame((s) => s.n);
  const on = useStore((s) => s.boardWarnings);
  const circuit = useStore((s) => s.circuit);
  const selected = useStore((s) => s.selected);
  if (!on) return null;

  const marks = badgeMarks(benchWarnings(), circuit, selected?.kind === 'part' ? selected.id : null, (t) => registry.get(t));
  if (!marks.length) return null;
  // Badges keep a readable size however far the bench is zoomed out, and a finger-sized target.
  const r = Math.max(6, 7 * upp);
  const hit = Math.max(r, 16 * upp);
  const pick = (e: RPointerEvent, part: string) => {
    e.stopPropagation();
    useStore.getState().select({ kind: 'part', id: part });
  };

  return (
    <g className="fb-badges">
      {marks.flatMap((m) =>
        m.rings.map((g) => <circle key={`${m.kind}:${g.key}`} className={`fb-badge-ring ${m.kind}`} cx={g.at.x} cy={g.at.y} r={6.5} pointerEvents="none" />),
      )}
      {marks.map((m) => (
        <g key={`${m.kind}:${m.part}`} className={`fb-badge ${m.kind}`} transform={`translate(${m.at.x} ${m.at.y})`} onPointerDown={(e) => pick(e, m.part)}>
          <title>{m.kind === 'fight' ? `${m.part.toUpperCase()}: an output is fighting another` : `${m.part.toUpperCase()}: an input is floating`}</title>
          <circle r={hit} fill="transparent" />
          <circle r={r} className="fb-badge-dot" />
          <text y={r * 0.38} fontSize={r * 1.25} textAnchor="middle">
            {m.kind === 'fight' ? '!' : '?'}
          </text>
        </g>
      ))}
    </g>
  );
}
