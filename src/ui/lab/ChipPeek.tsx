import { endpointNode } from '../../lab/expand';
import { customId } from '../../lab/model';
import { libOf } from '../../lab/lsDesigns';
import { useFrame } from '../frame';
import { registry, sim, useStore } from '../store';
import { bounds, elBox } from './geometry';
import { LabDrawing } from './LabDrawing';
import { useLab } from './labStore';

/** A live look inside a custom chip on the bench: its schematic, coloured by the real signals. */
export function ChipPeek({ partId }: { partId: string }) {
  useFrame((s) => s.n);
  const part = useStore((s) => s.circuit.parts.find((p) => p.id === partId));
  const chips = useStore((s) => s.circuit.chips) ?? [];
  const d = part && libOf(chips).get(customId(part.type));
  if (!part || !d) return null;
  const b = bounds(d.elements.map((e) => elBox(e, registry)));
  const pad = 16;
  const valueOf = (ep: string) => {
    const node = endpointNode(d, ep, `${part.id}/`, (el) => part.pins[el.name] ?? `${part.id}:${el.name}`);
    return node ? sim.holeValue(node) : 'Z';
  };
  return (
    <section className="fb-peek">
      <h3 className="fb-label">Inside, live</h3>
      <svg viewBox={`${b.x - pad} ${b.y - pad} ${b.w + pad * 2} ${b.h + pad * 2}`} role="img" aria-label={`Inside ${d.name}`}>
        <LabDrawing design={d} valueOf={valueOf} />
      </svg>
      <div className="fb-actions">
        <button
          onClick={() => {
            useLab.getState().open(d, true);
            useStore.getState().setMode('lab');
          }}
        >
          Edit in the gate lab
        </button>
      </div>
    </section>
  );
}
