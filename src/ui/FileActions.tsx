import { useEffect, useRef, useState } from 'react';
import { sap1FromHash, withSap1Program } from './examples/sap1';
import { benchFile, benchFromHash, fileName, isShareHash, parseBench, shareHash } from './share';
import { notify } from './ControlTray';
import { saveBench, useSaves } from './saves';
import { useStore } from './store';

/** Save the bench to a file, open one, or copy a link that carries it. */
export function FileActions({ onDone }: { onDone?: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<string | null>(null);

  const save = () => {
    const c = useStore.getState().circuit;
    const url = URL.createObjectURL(new Blob([benchFile(c)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName(c);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onDone?.();
  };

  const open = async (file: File | undefined) => {
    if (!file) return;
    try {
      useStore.getState().loadBench(parseBench(await file.text()));
      onDone?.();
    } catch (e) {
      setNote((e as Error).message);
    }
  };

  const saves = useSaves((s) => s.list);
  const current = useSaves((s) => s.current);
  const mine = saves.find((e) => e.id === current);
  const [naming, setNaming] = useState<string | null>(null);
  const keep = async (name: string, id?: string) => {
    try {
      await saveBench(useStore.getState().circuit, name, id);
      notify(`Saved "${(name.trim() || "My bench").slice(0, 40)}"`);
      setNaming(null);
      onDone?.();
    } catch (e) {
      setNote((e as Error).message);
    }
  };
  const startNaming = () => setNaming(useStore.getState().circuit.info?.title ?? 'My bench');

  const share = async () => {
    const hash = await shareHash(useStore.getState().circuit);
    const link = `${location.origin}${location.pathname}${hash}`;
    try {
      await navigator.clipboard.writeText(link);
      setNote('Link copied. Anyone who opens it gets a copy of this bench.');
    } catch {
      setNote('Could not reach the clipboard. The link is in the address bar now; copy it from there.');
      history.replaceState(null, '', hash);
    }
  };

  return (
    <>
      <div className="fb-menu-label">This bench</div>
      <div className="fb-menu-actions">
        {mine ? (
          <button className="fb-btn" onClick={() => keep(mine.name, mine.id)} title={`Save over "${mine.name}" in this browser`}>
            Save “{mine.name.length > 18 ? `${mine.name.slice(0, 17)}…` : mine.name}”
          </button>
        ) : (
          <button className="fb-btn" onClick={startNaming}>
            Save…
          </button>
        )}
        {mine && (
          <button className="fb-btn" onClick={startNaming}>
            Save as…
          </button>
        )}
        <button
          className="fb-btn"
          onClick={() => {
            useSaves.setState({ open: true });
            onDone?.();
          }}
        >
          My benches{saves.length ? ` (${saves.length})` : ''}…
        </button>
      </div>
      {naming !== null && (
        <form
          className="fb-savename"
          onSubmit={(e) => {
            e.preventDefault();
            keep(naming);
          }}
        >
          <input className="fb-field" aria-label="Name for this save" value={naming} autoFocus maxLength={60} onChange={(e) => setNaming(e.target.value)} onFocus={(e) => e.target.select()} />
          <button className="fb-btn fb-btn-accent" type="submit">
            Save
          </button>
          <button className="fb-btn" type="button" onClick={() => setNaming(null)}>
            Cancel
          </button>
        </form>
      )}
      <div className="fb-menu-actions">
        <button className="fb-btn" onClick={save}>
          Save to file
        </button>
        <button className="fb-btn" onClick={() => input.current?.click()}>
          Open file…
        </button>
        <button className="fb-btn" onClick={share}>
          Copy share link
        </button>
        <input ref={input} type="file" accept=".json,application/json" hidden onChange={(e) => open(e.target.files?.[0])} />
      </div>
      {note && <p className="fb-menu-note">{note}</p>}
    </>
  );
}

/**
 * A bench in the address bar (#f=… or the older #b=…) loads once on arrival, and so does a SAP-1
 * program (#sap1=…, the stock SAP-1 with those bytes in RAM). Undo brings back what was there.
 */
export function useSharedBench() {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const hash = location.hash;
    if (!isShareHash(hash)) return;
    const program = sap1FromHash(hash);
    if (hash.startsWith('#sap1=')) {
      if (program) {
        const st = useStore.getState();
        st.loadTemplate('sap1');
        st.edit((c) => withSap1Program(c, program));
        st.powerCycle();
      } else setError("That SAP-1 link didn't open: it should carry 16 bytes.");
      history.replaceState(null, '', location.pathname + location.search);
      return;
    }
    benchFromHash(hash)
      .then((c) => c && useStore.getState().loadBench(c))
      .catch((e) => setError(`That share link didn't open: ${(e as Error).message}`))
      .finally(() => history.replaceState(null, '', location.pathname + location.search));
  }, []);
  return error;
}
