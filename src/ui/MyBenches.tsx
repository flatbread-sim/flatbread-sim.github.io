import { useState } from 'react';
import { deleteSave, markCurrent, readSave, renameSave, useSaves, type SaveEntry } from './saves';
import { useStore } from './store';
import { useModal } from './useModal';

const when = (t: number) => {
  const d = new Date(t);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay ? `today ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
};

/** The benches saved by name in this browser: open, rename or delete one. */
export function MyBenches() {
  const open = useSaves((s) => s.open);
  const list = useSaves((s) => s.list);
  const current = useSaves((s) => s.current);
  const close = () => useSaves.setState({ open: false });
  const box = useModal<HTMLDivElement>(open, close);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [gone, setGone] = useState<{ name: string; undo: () => void } | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!open) return null;

  const pick = async (e: SaveEntry) => {
    try {
      useStore.getState().loadBench(await readSave(e.id));
      markCurrent(e.id);
      close();
    } catch (err) {
      setError((err as Error).message);
    }
  };
  const remove = (e: SaveEntry) => {
    const undo = deleteSave(e.id);
    setGone({ name: e.name, undo });
  };

  return (
    <div className="fb-gallery-wrap" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="fb-gallery fb-saves" role="dialog" aria-modal="true" aria-label="My benches" ref={box} tabIndex={-1}>
        <header>
          <h2>My benches</h2>
          <span>Saved in this browser only. Use a file or a share link to move one.</span>
          <button className="fb-btn" onClick={close} aria-label="Close">
            ×
          </button>
        </header>
        <div className="fb-gallery-body">
          {gone && (
            <p className="fb-saves-note" role="status">
              Deleted “{gone.name}”.{' '}
              <button
                className="fb-linkbtn"
                onClick={() => {
                  gone.undo();
                  setGone(null);
                }}
              >
                Undo
              </button>
            </p>
          )}
          {error && <p className="fb-saves-note bad">{error}</p>}
          {!list.length && <p className="fb-saves-empty">Nothing saved yet. Use Save… in the ☰ menu to keep the bench under a name.</p>}
          <ul className="fb-saves-list">
            {list.map((e) => (
              <li key={e.id} className={e.id === current ? 'on' : undefined}>
                {renaming?.id === e.id ? (
                  <form
                    className="fb-savename"
                    onSubmit={(ev) => {
                      ev.preventDefault();
                      renameSave(e.id, renaming.name);
                      setRenaming(null);
                    }}
                  >
                    <input className="fb-field" aria-label="New name" value={renaming.name} autoFocus maxLength={60} onChange={(ev) => setRenaming({ id: e.id, name: ev.target.value })} onFocus={(ev) => ev.target.select()} />
                    <button className="fb-btn fb-btn-accent" type="submit">
                      Rename
                    </button>
                    <button className="fb-btn" type="button" onClick={() => setRenaming(null)}>
                      Cancel
                    </button>
                  </form>
                ) : (
                  <>
                    <button className="fb-saves-open" onClick={() => pick(e)} title="Open this bench (Undo brings back the one there now)">
                      <span className="fb-saves-name">{e.name}</span>
                      <small>
                        {e.chips} {e.chips === 1 ? 'chip' : 'chips'} · saved {when(e.savedAt)}
                        {e.id === current ? ' · on the bench' : ''}
                      </small>
                    </button>
                    <button className="fb-btn" onClick={() => setRenaming({ id: e.id, name: e.name })}>
                      Rename
                    </button>
                    <button className="fb-btn" onClick={() => remove(e)} aria-label={`Delete ${e.name}`}>
                      Delete
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
