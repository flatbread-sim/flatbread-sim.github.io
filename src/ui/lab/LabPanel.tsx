import { isBuiltin, libOf, lsDraft } from '../../lab/lsDesigns';
import { useState } from 'react';
import { chipLabel, customId, designProblems, isCustom, pinOrder, pinout, type ChipDesign, type LabEl } from '../../lab/model';
import { fixedInputs, GATE_KINDS, type GateKind } from '../../parts/gates';
import { Value } from '../Inspector';
import { newId, registry, useStore } from '../store';
import { deleteSelection } from './LabView';
import { blankChip, labValue, useLab } from './labStore';

/** The gate lab's side panel: the chip's name and pinout, the selected element, and your chip library. */
export function LabPanel() {
  const draft = useLab((s) => s.draft);
  const sel = useLab((s) => s.sel);
  const savedJson = useLab((s) => s.savedJson);
  useLab((s) => s.tick);
  const chips = useStore((s) => s.circuit.chips) ?? [];
  const [note, setNote] = useState<string | null>(null);
  const problems = designProblems(draft);
  const builtin = isBuiltin(draft.id);
  const isSaved = builtin || chips.some((c) => c.id === draft.id);
  const dirty = savedJson !== JSON.stringify(draft);
  const change = useLab.getState().change;

  const save = () => {
    if (problems.length) return;
    useStore.getState().saveChip(structuredClone(draft));
    useLab.getState().markSaved();
    setNote(isSaved ? 'Saved. Chips on the bench use the new version.' : 'Saved. Find it under Custom in the bench parts.');
  };

  const el = sel?.kind === 'el' ? draft.elements.find((e) => e.id === sel.id) : undefined;

  return (
    <div className="fb-inspector fb-labpanel">
      <input
        className="fb-name"
        value={draft.name}
        aria-label="Chip name"
        onChange={(e) => change((d) => ({ ...d, name: e.target.value }), false)}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      <p className="fb-dim">
        {builtin ? 'A ready-made block. Duplicate it to make your own version' : isSaved ? (dirty ? 'Unsaved changes' : 'Saved in your chip library') : 'Not saved yet'}. Inputs are powered and switchable here; on the board the chip needs +5 V on VCC and ground on GND like any other.
      </p>
      {draft.note && <p className="fb-lab-note">{draft.note}</p>}
      {problems.length > 0 && (
        <ul className="fb-warnings">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <div className="fb-actions">
        {!builtin && <button className="primary" disabled={!!problems.length || (isSaved && !dirty)} onClick={save}>
          {isSaved ? 'Save changes' : 'Save as chip'}
        </button>}
        {isSaved && (
          <button
            onClick={() => {
              const copy: ChipDesign = { ...structuredClone(draft), id: blankChip().id, name: `${draft.name} copy` };
              useLab.getState().open(copy, false);
              setNote(null);
            }}
          >
            Duplicate
          </button>
        )}
      </div>
      {note && <p className="fb-ok">{note}</p>}

      {el ? <Selected el={el} /> : sel?.kind === 'wire' ? <WireSel /> : null}

      <Pinout draft={draft} />
      <Library current={draft.id} onOpen={() => setNote(null)} />
    </div>
  );
}

function Selected({ el }: { el: LabEl }) {
  const change = useLab.getState().change;
  const draft = useLab((s) => s.draft);
  const set = (patch: Partial<LabEl>) => change((d) => ({ ...d, elements: d.elements.map((x) => (x.id === el.id ? ({ ...x, ...patch } as LabEl) : x)) }));
  return (
    <section className="fb-labsel">
      <h3 className="fb-label">Selected</h3>
      {el.kind === 'gate' && (
        <>
          <label className="fb-row">
            Gate
            <select value={el.gate} onChange={(e) => setGate(el, e.target.value as GateKind)}>
              {GATE_KINDS.map((g) => (
                <option key={g} value={g}>
                  {g === 'tri' ? 'Tri-state buffer' : g.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
          {!fixedInputs(el.gate) && (
            <div className="fb-row">
              Inputs
              <div className="fb-seg" role="radiogroup" aria-label="Inputs">
                {[2, 3, 4].map((n) => (
                  <button key={n} role="radio" aria-checked={el.n === n} className={el.n === n ? 'on' : ''} onClick={() => setGate(el, el.gate, n)}>
                    {n}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="fb-row">
            Output <Value v={labValue(draft, `${el.id}:Y`)} />
          </div>
        </>
      )}
      {(el.kind === 'in' || el.kind === 'out') && (
        <>
          <label className="fb-row">
            {el.kind === 'in' ? 'Input pin' : 'Output pin'}
            <input className="fb-field mono" value={el.name} maxLength={8} aria-label="Pin name" onChange={(e) => set({ name: e.target.value.toUpperCase().replace(/\s/g, '') })} />
          </label>
          <div className="fb-row">
            Value <Value v={labValue(draft, `${el.id}:P`)} />
          </div>
          {el.kind === 'in' && (
            <div className="fb-actions">
              <button onClick={() => useLab.getState().toggleInput(el.id)}>Flip</button>
            </div>
          )}
        </>
      )}
      {el.kind === 'block' && <BlockSel el={el} />}
      {el.kind === 'tie' && <p className="fb-dim">{el.level === '1' ? 'Tied to +5 V: always high.' : 'Tied to ground: always low.'}</p>}
      <div className="fb-actions">
        <button className="danger" onClick={deleteSelection}>
          Delete
        </button>
      </div>
    </section>
  );
}

function setGate(el: Extract<LabEl, { kind: 'gate' }>, gate: GateKind, n = el.n) {
  const count = fixedInputs(gate) ?? Math.max(2, n);
  const keep = ['A', 'B', 'C', 'D'].slice(0, count);
  useLab.getState().change((d) => ({
    ...d,
    elements: d.elements.map((x) => (x.id === el.id ? { ...el, gate, n: count } : x)),
    // Wires on inputs the gate no longer has come off.
    wires: d.wires.filter((w) => ![w.a, w.b].some((ep) => ep.startsWith(`${el.id}:`) && ep !== `${el.id}:Y` && !keep.includes(ep.slice(el.id.length + 1)))),
  }));
}

function BlockSel({ el }: { el: Extract<LabEl, { kind: 'block' }> }) {
  const def = registry.get(el.type);
  const chips = useStore((s) => s.circuit.chips) ?? [];
  if (!def) return <p className="fb-dim">Unknown chip {el.type}</p>;
  const inner = isCustom(el.type) ? libOf(chips).get(customId(el.type)) : undefined;
  const gates = isCustom(el.type) ? undefined : lsDraft(def, newId('c'));
  return (
    <>
      <p>
        <b className={isCustom(el.type) ? '' : 'mono'}>{chipLabel(def)}</b> <span className="fb-dim">{isCustom(el.type) ? '' : def.title}</span>
      </p>
      <p className="fb-dim">Its VCC and GND are wired to the lab's supply for you.</p>
      {inner && (
        <div className="fb-actions">
          <button onClick={() => useLab.getState().open(inner, true)}>Open {inner.name}</button>
        </div>
      )}
      {gates && (
        <div className="fb-actions">
          <button title="Open a copy of its gates as a new draft (undo comes back here)" onClick={() => useLab.getState().open(gates, false)}>
            Open as gates
          </button>
        </div>
      )}
    </>
  );
}

function WireSel() {
  return (
    <section className="fb-labsel">
      <h3 className="fb-label">Selected wire</h3>
      <div className="fb-actions">
        <button className="danger" onClick={deleteSelection}>
          Delete wire
        </button>
      </div>
    </section>
  );
}

/** The DIP pinout the chip will have on the board, with arrows to reorder pins. */
function Pinout({ draft }: { draft: ChipDesign }) {
  const pins = pinOrder(draft);
  if (!pins.length) return null;
  const p = pinout(draft);
  const move = (i: number, by: number) => {
    const ids = pins.map((x) => x.id);
    const j = i + by;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    useLab.getState().change((d) => ({ ...d, order: ids }));
  };
  const half = p.size / 2;
  const row = (n: number) => {
    const pin = p.pins[n - 1];
    const k = pins.findIndex((x) => x.name === pin.name && p.element[pin.name] === x.id);
    return (
      <li key={n} className={pin.dir === 'vcc' || pin.dir === 'gnd' || pin.name.startsWith('NC') ? 'dim' : ''}>
        <span className="mono num">{n}</span>
        <span className="mono name">{pin.name}</span>
        <span className="dim">{pin.dir === 'in' ? 'in' : pin.dir === 'out' ? 'out' : pin.dir === 'vcc' ? '+5 V' : pin.dir === 'gnd' ? 'ground' : 'not used'}</span>
        {k >= 0 && (
          <span className="fb-pinmove">
            <button className="fb-mini" aria-label={`Move ${pin.name} up`} disabled={k === 0} onClick={() => move(k, -1)}>
              ↑
            </button>
            <button className="fb-mini" aria-label={`Move ${pin.name} down`} disabled={k === pins.length - 1} onClick={() => move(k, 1)}>
              ↓
            </button>
          </span>
        )}
      </li>
    );
  };
  return (
    <section>
      <h3 className="fb-label">Pinout · {p.size}-pin DIP</h3>
      <ol className="fb-pinout">
        {Array.from({ length: half }, (_, i) => row(i + 1))}
        {Array.from({ length: half }, (_, i) => row(half + i + 1))}
      </ol>
    </section>
  );
}

function Library({ current, onOpen }: { current: string; onOpen: () => void }) {
  const chips = useStore((s) => s.circuit.chips) ?? [];
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <section>
      <h3 className="fb-label">Your chips</h3>
      {!chips.length && <p className="fb-dim">Chips you save show up here and in the bench parts list.</p>}
      <ul className="fb-chiplist">
        {chips.map((c) => (
          <li key={c.id} className={c.id === current ? 'on' : ''}>
            <span>{c.name}</span>
            <button
              className="fb-mini wide"
              disabled={c.id === current}
              onClick={() => {
                useLab.getState().open(c, true);
                onOpen();
              }}
            >
              Open
            </button>
            <button
              className="fb-mini"
              aria-label={`Delete ${c.name}`}
              title="Delete"
              onClick={() => setMsg(useStore.getState().deleteChip(c.id) ? null : `${c.name} is in use on the bench or inside another chip.`)}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      {msg && <p className="fb-dim">{msg}</p>}
      <div className="fb-actions">
        <button
          onClick={() => {
            useLab.getState().open(blankChip(), false);
            onOpen();
          }}
        >
          New chip
        </button>
      </div>
    </section>
  );
}
