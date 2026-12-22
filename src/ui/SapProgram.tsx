import { useEffect, useRef, useState } from 'react';
import { notify } from './ControlTray';
import { SAP1_OPS, SAP1_PROGRAMS, sap1FromText, sap1Hash, sap1Program, sap1ToText, withSap1Program } from './examples/sap1';
import { useStore } from './store';

const OPCODES = Object.entries(SAP1_OPS).map(([k, v]) => ({ code: Number(k), ...v }));
const same = (a: number[], b: number[]) => a.every((x, i) => x === b[i]);

/**
 * The SAP-1's program: pick a ready-made one or edit the 16 bytes of RAM,
 * then load it into the two 74LS189s and power-cycle so it runs from address 0.
 */
export function SapProgram({ loaded }: { loaded: number[] }) {
  const [bytes, setBytes] = useState(loaded);
  useEffect(() => setBytes(loaded), [loaded.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = !same(bytes, loaded);
  const known = Object.entries(SAP1_PROGRAMS).find(([, p]) => same(p.bytes, bytes))?.[0] ?? '';

  const run = (b: number[]) => {
    const st = useStore.getState();
    st.edit((c) => withSap1Program(c, b));
    st.powerCycle();
    const clock = st.circuit.parts.find((p) => p.type === 'clock');
    if (clock && clock.props?.running === false) st.setProps(clock.id, { running: true });
  };
  const file = useRef<HTMLInputElement>(null);
  const save = () => {
    const title = SAP1_PROGRAMS[known]?.title ?? 'My program';
    const url = URL.createObjectURL(new Blob([sap1ToText(bytes, title)], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `sap1-${known || 'my-program'}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const open = async (f: File | undefined) => {
    if (!f) return;
    try {
      const b = sap1FromText(await f.text());
      setBytes(b);
      run(b);
      notify(`Loaded ${f.name}`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'That file is not a SAP-1 program.');
    }
    if (file.current) file.current.value = '';
  };
  const copyLink = async () => {
    const link = `${location.origin}${location.pathname}${sap1Hash(bytes)}`;
    try {
      await navigator.clipboard.writeText(link);
      notify('Link copied. It opens the SAP-1 running this program.');
    } catch {
      history.replaceState(null, '', sap1Hash(bytes));
      notify('Could not reach the clipboard. The link is in the address bar now; copy it from there.');
    }
  };
  const setByte = (i: number, v: number) => setBytes(bytes.map((x, j) => (j === i ? Math.max(0, Math.min(255, v | 0)) : x)));

  return (
    <section className="fb-sap">
      <h3 className="fb-label">Program</h3>
      <div className="fb-sap-pick">
        <select
          className="fb-field"
          aria-label="Ready-made programs"
          value={known}
          onChange={(e) => {
            const p = SAP1_PROGRAMS[e.target.value];
            if (!p) return;
            setBytes(p.bytes);
            run(p.bytes);
          }}
        >
          {!known && <option value="">Your program</option>}
          {Object.entries(SAP1_PROGRAMS).map(([k, p]) => (
            <option key={k} value={k}>
              {p.title}
            </option>
          ))}
        </select>
        <button className={dirty ? 'fb-btn-accent' : ''} onClick={() => run(bytes)} title="Write these bytes into RAM and restart the computer from address 0">
          {dirty ? 'Load and run' : 'Restart'}
        </button>
      </div>
      <div className="fb-sap-files">
        <button onClick={save} title="Download these 16 bytes as a text file you can edit anywhere">
          Save to file…
        </button>
        <button onClick={() => file.current?.click()} title="Open a .sap1.txt program and run it">
          Open file…
        </button>
        <button onClick={copyLink} title="Copy a short link that opens the SAP-1 with this program loaded">
          Copy link
        </button>
        <input ref={file} type="file" accept=".txt,.sap1,text/plain" hidden onChange={(e) => open(e.target.files?.[0])} />
      </div>
      <table className="fb-sap-ram">
        <thead>
          <tr>
            <th>Addr</th>
            <th>Instruction</th>
            <th>Value</th>
          </tr>
        </thead>
        <tbody>
          {bytes.map((b, i) => {
            const op = SAP1_OPS[b >> 4];
            return (
              <tr key={i} className={b === 0 ? 'zero' : ''}>
                <td className="mono">{i.toString(16).toUpperCase()}</td>
                <td>
                  <select aria-label={`Instruction at ${i}`} value={op ? b >> 4 : ''} onChange={(e) => setByte(i, (Number(e.target.value) << 4) | (b & 15))}>
                    {!op && <option value="">?</option>}
                    {OPCODES.map((o) => (
                      <option key={o.code} value={o.code}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                  {op?.arg && (
                    <input aria-label={`Operand at ${i}`} type="number" min={0} max={15} value={b & 15} onChange={(e) => setByte(i, (b & 0xf0) | (Number(e.target.value) & 15))} />
                  )}
                </td>
                <td>
                  <input aria-label={`Byte at ${i}`} type="number" min={0} max={255} value={b} onChange={(e) => setByte(i, Number(e.target.value))} />
                  <span className="mono fb-dim">{b.toString(16).toUpperCase().padStart(2, '0')}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="fb-dim">
        Each byte is an instruction (high hex digit) and an address or number (low digit), or plain data. The same byte can be both: the computer only knows which by where it reads it.
      </p>
    </section>
  );
}

/** The program section, on a SAP-1 bench only. */
export function SapProgramPanel() {
  const circuit = useStore((s) => s.circuit);
  const loaded = sap1Program(circuit);
  return loaded ? <SapProgram loaded={loaded} /> : null;
}
