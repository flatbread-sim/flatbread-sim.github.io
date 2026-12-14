import { endpointNode } from '../../lab/expand';
import { lsDesign } from '../../lab/lsDesigns';
import { useFrame } from '../frame';
import { registry, sim, useStore } from '../store';
import { bounds, elBox } from './geometry';
import { LabDrawing } from './LabDrawing';

/**
 * The datasheet gates inside a 74LS chip, coloured live. The chip on the
 * board runs as these very gates, so every inner wire shows its real value.
 */
export function LsPeek({ partId, type }: { partId: string; type: string }) {
  useFrame((s) => s.n);
  const part = useStore((s) => s.circuit.parts.find((p) => p.id === partId));
  const d = lsDesign(registry.get(type));
  if (!d || !part) return null;
  const powered = sim.isPowered(partId);
  const valueOf = (ep: string) => {
    const node = endpointNode(d, ep, `${partId}/`, (el) => part.pins[el.name] ?? `${partId}:${el.name}`);
    return node ? sim.holeValue(node) : 'Z';
  };
  const b = bounds(d.elements.map((e) => elBox(e, registry)));
  const pad = 14;
  return (
    <details className="fb-gatepeek">
      <summary>Gate-level logic</summary>
      {d.note && <p className="fb-dim">{d.note}</p>}
      {!powered && <p className="fb-dim">No power, so nothing inside is switching.</p>}
      <svg viewBox={`${b.x - pad} ${b.y - pad} ${b.w + pad * 2} ${b.h + pad * 2}`} role="img" aria-label={`Gates inside the ${type}`}>
        <LabDrawing design={d} valueOf={valueOf} />
      </svg>
    </details>
  );
}
