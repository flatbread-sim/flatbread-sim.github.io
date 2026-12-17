import type { HoleId } from '../board/breadboard';
import type { Logic } from '../engine/logic';
import type { Warning } from '../engine/simulator';
import { dipHoles } from '../board/place';
import { ChipInside } from './ChipInside';
import { hasLsDesign, lsDraft } from '../lab/lsDesigns';
import { SapProgramPanel } from './SapProgram';
import { useLab } from './lab/labStore';
import { useFrame } from './frame';
import { nameOf, PINNABLE, togglePin } from './ControlTray';
import { benchWarnings, newId, registry, sim, useStore, WIRE_COLORS } from './store';

const VALUE_LABEL: Record<Logic, string> = { '1': 'HIGH', '0': 'LOW', Z: 'FLOAT', X: 'X' };

export function Value({ v }: { v: Logic }) {
  return <span className={`fb-val v${v}`}>{VALUE_LABEL[v]}</span>;
}

const pinNumberOf = (i: number) => i + 1;

function Choice({ label, options, value, onPick }: { label: string; options: Array<[string, string]>; value: string; onPick: (v: string) => void }) {
  return (
    <div className="fb-row">
      {label}
      <div className="fb-seg" role="radiogroup" aria-label={label}>
        {options.map(([v, text]) => (
          <button key={v} role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => value !== v && onPick(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Inspector() {
  useFrame((s) => s.n);
  const selected = useStore((s) => s.selected);
  const circuit = useStore((s) => s.circuit);
  const st = useStore.getState();

  const del = (id: string) => {
    st.remove({ kind: circuit.wires.some((w) => w.id === id) ? 'wire' : 'part', id });
  };

  let body: React.JSX.Element;
  if (selected?.kind === 'wire') {
    const w = circuit.wires.find((x) => x.id === selected.id);
    if (!w) body = <Empty />;
    else
      body = (
        <>
          <h2>Jumper wire</h2>
          <p className="fb-dim mono">
            {shortHole(w.a)} → {shortHole(w.b)}
          </p>
          <p className="fb-dim">Drag either end to move it to another hole. Drag the middle to move it out of the way (curved, or a straight wire with corners); double-tap it to put it back.</p>
          <div className="fb-row">
            Net value <Value v={sim.holeValue(w.a)} />
          </div>
          <div className="fb-swatches" role="radiogroup" aria-label="Wire colour">
            {WIRE_COLORS.map((c) => (
              <button
                key={c}
                role="radio"
                aria-checked={w.color === c}
                aria-label={c}
                className={`fb-swatch c-${c}${w.color === c ? ' on' : ''}`}
                onClick={() => st.edit((cc) => ({ ...cc, wires: cc.wires.map((x) => (x.id === w.id ? { ...x, color: c } : x)) }))}
              />
            ))}
          </div>
          <div className="fb-actions">
            <button onClick={() => st.addProbe(w.a, shortHole(w.a))}>Add to timing</button>
            {w.bend && <button onClick={() => st.edit((cc) => ({ ...cc, wires: cc.wires.map((x) => (x.id === w.id ? { ...x, bend: undefined } : x)) }))}>Reset shape</button>}
            <button className="danger" onClick={() => del(w.id)}>
              Remove wire
            </button>
          </div>
        </>
      );
  } else if (selected?.kind === 'board') {
    const b = circuit.boards.find((x) => x.id === selected.id);
    if (!b) body = <Empty />;
    else {
      const strip = b.kind === 'strip';
      const count = circuit.parts.filter((p) => p.type !== 'charger' && Object.values(p.pins).some((h) => h.startsWith(`${b.id}.`))).length;
      const turn = () => st.edit((c) => ({ ...c, boards: c.boards.map((x) => (x.id === b.id ? { ...x, rot: ((x.rot ?? 0) + 90) % 360 } : x)) }));
      body = (
        <>
          <input
            key={b.id}
            className="fb-name"
            aria-label="Board name"
            maxLength={28}
            defaultValue={b.name ?? (b.kind === 'rails' ? 'Rail strip' : strip ? 'Power strip' : 'Board')}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            onBlur={(e) => {
              const name = e.currentTarget.value.trim();
              if (name && name !== b.name) st.edit((c) => ({ ...c, boards: c.boards.map((x) => (x.id === b.id ? { ...x, name } : x)) }));
            }}
          />
          <p className="fb-dim">
            {b.kind === 'rails'
              ? 'Eight long rails, 0 to 7, each its own connection, for a data bus between boards or extra power. Beyond each end of every rail is a two-hole tab of its own: put an LED from the rail into the tab and a resistor from the tab to ground, and the LED shows that bit.'
              : strip
                ? 'Two long rails. Use it for extra power, or turn it on its side as a hard bus.'
                : 'An 830-point breadboard.'}{' '}
            Drag the tab to move it; everything plugged in comes along.
          </p>
          <div className="fb-row">
            Parts on it <b className="mono">{count}</b>
          </div>
          <div className="fb-actions">
            <button onClick={turn}>Turn 90°</button>
            {circuit.boards.length > 1 && (
              <button
                className="danger"
                onClick={() => {
                  st.remove({ kind: 'board', id: b.id });
                  st.select(null);
                }}
              >
                Remove
              </button>
            )}
          </div>
        </>
      );
    }
  } else if (selected?.kind === 'part') {
    const part = circuit.parts.find((p) => p.id === selected.id);
    const def = part && registry.get(part.type);
    if (!part || !def) body = <Empty />;
    else {
      const supplied = def.pins.some((p) => p.dir === 'vcc');
      body = (
        <>
          <h2 className={def.package.kind === 'dip' && def.category !== 'input' && def.category !== 'output' && def.category !== 'custom' ? 'mono' : ''}>{def.package.kind === 'dip' && def.category !== 'input' && def.category !== 'output' && def.category !== 'custom' ? def.type : def.title}</h2>
          <p className="fb-dim">{def.package.kind === 'dip' && def.category !== 'input' && def.category !== 'output' && def.category !== 'custom' ? `${def.title}. ${def.description}` : def.description}</p>
          {supplied && (
            <div className="fb-row">
              Power {sim.isPowered(part.id) ? <span className="fb-val v1">ON</span> : <span className="fb-val vX">NO POWER</span>}
            </div>
          )}
          {part.type === 'clock' && <ClockControls id={part.id} props={part.props ?? {}} />}
          {['toggle', 'button', 'dip4', 'dip8', 'clock', 'led', 'ledbar', '7seg'].includes(part.type) && (
            <label className="fb-labelrow">
              Label
              <input
                className="fb-field"
                key={part.id}
                defaultValue={typeof part.props?.label === 'string' ? part.props.label : ''}
                placeholder={nameOf(part)}
                maxLength={16}
                onBlur={(e) => st.setProps(part.id, { label: e.target.value.trim() })}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              />
            </label>
          )}
          {PINNABLE.has(part.type) && (
            <div className="fb-actions">
              <button onClick={() => togglePin(part)} title="Show a live copy in the phone's controls tray">
                {part.props?.pinned === true ? 'Unpin from tray' : 'Pin to controls tray'}
              </button>
            </div>
          )}
          {part.type === 'led' && (
            <>
              <div className="fb-row">
                Lit <Value v={sim.partState(part.id).lit ? '1' : '0'} />
              </div>
              <div className="fb-swatches" aria-label="LED colour">
                {['red', 'green', 'yellow', 'blue', 'white'].map((c) => (
                  <button key={c} aria-label={c} className={`fb-swatch c-${c}${part.props?.color === c ? ' on' : ''}`} onClick={() => st.setProps(part.id, { color: c })} />
                ))}
              </div>
              <div className="fb-actions">
                <button
                  title="Swap the anode and cathode legs"
                  onClick={() => st.edit((c) => ({ ...c, parts: c.parts.map((p) => (p.id === part.id ? { ...p, pins: { A: p.pins.K, K: p.pins.A } } : p)) }))}
                >
                  Flip LED
                </button>
              </div>
            </>
          )}
          {(part.type === 'dip4' || part.type === 'dip8') && (
            <Choice
              label="Switches"
              options={[['dip4', '4'], ['dip8', '8']]}
              value={part.type}
              onPick={(type) => {
                const nd = registry.get(type)!;
                const m = /^(.+)\.e(\d+)$/.exec(part.pins['1']);
                if (!m || Number(m[2]) + (type === 'dip8' ? 7 : 3) > 63) return; // no room at the board's edge
                st.edit((c) => ({ ...c, parts: c.parts.map((p) => (p.id === part.id ? { ...p, type, props: { on: [] }, pins: dipHoles(nd, m[1], Number(m[2])) } : p)) }));
                st.select({ kind: 'part', id: part.id });
              }}
            />
          )}
          {part.type === '7seg' && (
            <Choice
              label="Common pin"
              options={[['cathode', 'Cathode (to GND)'], ['anode', 'Anode (to +5 V)']]}
              value={part.props?.common === 'anode' ? 'anode' : 'cathode'}
              onPick={(common) => st.setProps(part.id, { common })}
            />
          )}
          {def.package.kind === 'dip' && (
            <ChipInside partId={part.id} type={part.type} pinNumber={(pin) => def.pins.findIndex((p) => p.name === pin) + 1} />
          )}
          {(def.package.kind === 'dip' || def.pins.length > 1) && part.type !== 'charger' && (
            <table className="fb-pins">
              <tbody>
                {def.pins.map((pin, i) => {
                  const h = part.pins[pin.name] as HoleId;
                  return (
                    <tr key={pin.name}>
                      <td className="mono dim">{def.package.kind === 'dip' ? pinNumberOf(i) : ''}</td>
                      <td className={`mono${pin.activeLow ? ' bar' : ''}`}>{pin.name}</td>
                      <td className="dim">{pin.dir === 'vcc' || pin.dir === 'gnd' ? 'supply' : pin.dir}</td>
                      <td>
                        <Value v={sim.pinValue(part.id, pin.name)} />
                      </td>
                      <td>
                        <button className="fb-mini" title="Add to timing" onClick={() => st.addProbe(h, `${part.id}.${pin.name}`)}>
                          ∿
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {def.pins.length === 1 && (
            <div className="fb-row">
              Output <Value v={sim.pinValue(part.id, def.pins[0].name)} />
              <button className="fb-mini" title="Add to timing" onClick={() => st.addProbe(part.pins[def.pins[0].name], part.id)}>
                ∿
              </button>
            </div>
          )}
          {part.type === 'charger' ? (
            <div className="fb-actions">
              <button onClick={() => st.setProps(part.id, { plugged: part.props?.plugged === false })}>{part.props?.plugged === false ? 'Plug in' : 'Unplug'}</button>
            </div>
          ) : (
            <div className="fb-actions">
              {hasLsDesign(part.type) && (
                <button
                  title="Look at this chip's gates in the gate lab. The chip on the board stays as it is"
                  onClick={() => {
                    const d = lsDraft(registry.get(part.type), newId('c'));
                    if (!d) return;
                    useLab.getState().open(d, false);
                    st.setMode('lab');
                  }}
                >
                  Open in gate lab
                </button>
              )}
              {hasLsDesign(part.type) && (
                <button
                  title="Swap this chip for an editable copy built from its gates, then open it in the gate lab"
                  onClick={() => {
                    const d = st.copyChip(part.id);
                    if (!d) return;
                    useLab.getState().open(d, true);
                    st.setMode('lab');
                  }}
                >
                  Make a custom copy
                </button>
              )}
              <button className="danger" onClick={() => del(part.id)}>
                Remove
              </button>
            </div>
          )}
        </>
      );
    }
  } else body = <Empty />;

  return (
    <div className="fb-inspector">
      {body}
      <Warnings list={benchWarnings()} />
    </div>
  );
}

function Empty() {
  const tool = useStore((s) => s.tool);
  const circuit = useStore((s) => s.circuit);
  return (
    <>
      <h2>{circuit.info?.title ?? 'Bench'}</h2>
      {circuit.info?.description.split('\n\n').map((para, i) => (
        <p key={i} className="fb-info">
          {para}
        </p>
      ))}
      <SapProgramPanel />
      <p className="fb-dim">
        {tool.kind === 'wire'
          ? 'Tap a hole, then another, to run a jumper. Tap the first hole again to cancel.'
          : tool.kind === 'place'
            ? 'Tap the board to place the part. Press Esc or pick Select when you are done.'
            : 'Tap a part or wire to select it, then drag it to move it. Dragging anything not selected pans the bench; pinch or scroll to zoom.'}
      </p>
      <div className="fb-row">
        Parts <b className="mono">{circuit.parts.length}</b>
      </div>
      <div className="fb-row">
        Wires <b className="mono">{circuit.wires.length}</b>
      </div>
    </>
  );
}

function ClockControls({ id, props }: { id: string; props: Record<string, unknown> }) {
  const st = useStore.getState();
  const running = props.running !== false;
  return (
    <>
      <div className="fb-seg" role="group" aria-label="Clock speed">
        {[0.5, 1, 2, 4, 8, 32, 128].map((hz) => (
          <button key={hz} className={Number(props.hz ?? 1) === hz ? 'on' : ''} onClick={() => st.setProps(id, { hz })}>
            {hz} Hz
          </button>
        ))}
      </div>
      <div className="fb-actions">
        <button onClick={() => st.setProps(id, { running: !running })}>{running ? 'Pause' : 'Run'}</button>
        <button disabled={running} onClick={() => stepClock(id)}>
          Step
        </button>
      </div>
    </>
  );
}

/** One full pulse: up now, down a moment later. */
export function stepClock(id: string) {
  const st = useStore.getState();
  const part = st.circuit.parts.find((p) => p.id === id);
  if (!part) return;
  const n = Number(part.props?.pulse ?? 0);
  st.setProps(id, { pulse: n + 1 });
  setTimeout(() => st.setProps(id, { pulse: n + 2 }), 120);
}

function Warnings({ list }: { list: Warning[] }) {
  if (!list.length) return <p className="fb-ok">No warnings</p>;
  return (
    <ul className="fb-warnings">
      {list.slice(0, 12).map((w, i) => (
        <li key={i}>
          {w.kind === 'unpowered' && `${w.partId.toUpperCase()} has no power: check VCC and GND`}
          {w.kind === 'floating' && `${w.partId.toUpperCase()} pin ${w.pin} is floating`}
          {w.kind === 'conflict' &&
            (w.short ? `Short: an output is wired straight to a supply rail at ${shortHole(w.holes[0])}` : `Bus conflict: two outputs fight at ${shortHole(w.holes[0])}`)}
          {w.kind === 'oscillation' && 'The circuit is oscillating'}
        </li>
      ))}
      {list.length > 12 && <li>…and {list.length - 12} more</li>}
    </ul>
  );
}

export const shortHole = (h: HoleId) => h.replace(/^b1\./, '');
