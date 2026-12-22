import { useEffect, useRef, useState } from 'react';
import { useFrame } from '../frame';
import { benchWarnings, useStore } from '../store';
import { holeXY, type Pt } from './geometry';

interface Puff {
  key: number;
  at: Pt;
}

/**
 * The magic smoke. When a part starts fighting a supply
 * rail (which would cook a real chip), a puff curls up off it, once per
 * edit, not for as long as the fight lasts. Zoomed far out (a phone showing the whole
 * bench), it keeps at least its normal on-screen size so it still reads.
 */
export function Smoke({ upp = 1 }: { upp?: number }) {
  const n = useFrame((s) => s.n);
  const parts = useStore((s) => s.circuit.parts);
  const circuit = useStore((s) => s.circuit);
  // Parts that have smoked since the last edit: a fight that comes and goes with a clock smokes once.
  const smoked = useRef(new Set<string>());
  useEffect(() => {
    smoked.current = new Set();
  }, [circuit]);
  const [puffs, setPuffs] = useState<Puff[]>([]);
  const seq = useRef(0);

  useEffect(() => {
    const now = new Set<string>();
    for (const w of benchWarnings()) {
      // Only supply shorts smoke. Two outputs fighting is survivable for a while, so it just warns.
      if (w.kind !== 'conflict' || !w.short) continue;
      const chips = w.parts.filter((id) => parts.find((p) => p.id === id)?.type !== 'charger');
      (chips.length ? chips : w.parts).forEach((id) => now.add(id)); // +5 V to ground: the charger itself smokes
    }
    const fresh = [...now].filter((id) => !smoked.current.has(id));
    fresh.forEach((id) => smoked.current.add(id));
    if (!fresh.length) return;
    const born: Puff[] = [];
    for (const id of fresh) {
      const part = parts.find((p) => p.id === id);
      if (!part) continue;
      const pts = Object.values(part.pins).map((h) => holeXY(h)).filter((p): p is Pt => !!p);
      if (!pts.length) continue;
      const at = { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
      born.push({ key: ++seq.current, at });
    }
    if (!born.length) return;
    setPuffs((p) => [...p, ...born]);
    const keys = new Set(born.map((b) => b.key));
    setTimeout(() => setPuffs((p) => p.filter((x) => !keys.has(x.key))), 2600);
  }, [n, parts]);

  return (
    <g className="fb-smoke" pointerEvents="none">
      {puffs.map((p) => (
        <g key={p.key} transform={`translate(${p.at.x} ${p.at.y}) scale(${Math.max(1, upp)})`}>
          {[0, 1, 2, 3, 4].map((i) => (
            <circle key={i} className="fb-puff" r={7 + i * 1.5} cx={(i % 2 ? 1 : -1) * (i + 1) * 2} cy="-6" style={{ animationDelay: `${i * 0.18}s` }} />
          ))}
          <circle className="fb-spark" r="3" />
        </g>
      ))}
    </g>
  );
}
