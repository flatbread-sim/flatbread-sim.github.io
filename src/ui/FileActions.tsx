import { useEffect, useRef, useState } from 'react';
import { benchFile, benchFromHash, fileName, parseBench, shareHash } from './share';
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

/** A bench in the address bar (#b=…) loads once on arrival; Undo brings back what was there. */
export function useSharedBench() {
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const hash = location.hash;
    if (!hash.startsWith('#b=')) return;
    benchFromHash(hash)
      .then((c) => c && useStore.getState().loadBench(c))
      .catch((e) => setError(`That share link didn't open: ${(e as Error).message}`))
      .finally(() => history.replaceState(null, '', location.pathname + location.search));
  }, []);
  return error;
}
