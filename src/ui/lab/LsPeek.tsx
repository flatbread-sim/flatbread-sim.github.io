import { useRef } from 'react';
import { Simulator } from '../../engine/simulator';
import { endpointNode, labCircuit, labPinNode, LAB_PREFIX } from '../../lab/expand';
import { lsDesign, type LsDesign } from '../../lab/lsDesigns';
import { useFrame } from '../frame';
import { registry, sim } from '../store';
import { bounds, elBox } from './geometry';
import { LabDrawing } from './LabDrawing';

/**
 * The datasheet gates inside a 74LS chip, coloured live. The chip on the
 * board is simulated as a whole; this drawing runs the same gates beside it,
 * fed with the chip's real input values, so every inner wire shows its value.
 */
export function LsPeek({ partId, type }: { partId: string; type: string }) {
  useFrame((s) => s.n);
  const d = lsDesign(registry.get(type));
  const shadow = useRef<{ sim: Simulator; key: string; d: LsDesign } | null>(null);
  if (!d) return null;
  const powered = sim.isPowered(partId);
  const ins = d.elements.filter((e) => e.kind === 'in');
  const inputs = Object.fromEntries(ins.map((e) => [e.id, sim.pinValue(partId, e.kind === 'in' ? e.name : '') !== '0']));
  const key = JSON.stringify(inputs);
  if (!shadow.current || shadow.current.d !== d) {
    const s = new Simulator(labCircuit(d, inputs, registry, new Map()), registry);
    s.advance(1e5);
    shadow.current = { sim: s, key, d };
  } else if (shadow.current.key !== key) {
    for (const e of ins) shadow.current.sim.setProps(`lab~in~${e.id}`, { on: inputs[e.id] });
    shadow.current.sim.advance(1e5);
    shadow.current.key = key;
  }
  const s = shadow.current.sim;
  const valueOf = (ep: string) => {
    if (!powered) return 'Z' as const;
    const node = endpointNode(d, ep, LAB_PREFIX, (el) => labPinNode(el.id));
    return node ? s.holeValue(node) : 'Z';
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
