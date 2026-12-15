import { Fragment, useState } from 'react';
import { useStore } from '../store';
import { GUIDE, type GuidePage } from './guide';

/** `**bold**` to <b>, nothing else. */
function Rich({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return (
    <>
      {parts.map((p, i) => (i % 2 ? <b key={i}>{p}</b> : <Fragment key={i}>{p}</Fragment>))}
    </>
  );
}

function Page({ page, next, onNext }: { page: GuidePage; next?: GuidePage; onNext: () => void }) {
  const st = useStore.getState();
  const go = () => {
    const t = page.tryIt!;
    if (t.template) st.loadTemplate(t.template);
    st.setMode(t.mode ?? 'bench');
  };
  return (
    <article className="fb-learn-page">
      <span className="fb-label">Getting started · {GUIDE.indexOf(page) + 1} of {GUIDE.length}</span>
      <h2>{page.title}</h2>
      {page.body.map((p, i) => (
        <p key={i}>
          <Rich text={p} />
        </p>
      ))}
      <div className="fb-learn-actions">
        {page.tryIt && (
          <button className="fb-btn fb-btn-accent" onClick={go}>
            {page.tryIt.label} →
          </button>
        )}
        {next && (
          <button className="fb-btn" onClick={onNext}>
            Next: {next.title}
          </button>
        )}
      </div>
      {page.tryIt?.template && <p className="fb-learn-note">Opening a template replaces the bench. Undo brings yours back.</p>}
    </article>
  );
}

/** The Learn tab: the getting-started guide now, lessons to follow. */
export function Learn({ phone = false }: { phone?: boolean }) {
  const [at, setAt] = useState<string | null>(phone ? null : GUIDE[0].id);
  const i = GUIDE.findIndex((p) => p.id === at);
  const list = (
    <nav className="fb-learn-nav" aria-label="Guide">
      <h3 className="fb-label">Getting started</h3>
      <ol>
        {GUIDE.map((p) => (
          <li key={p.id}>
            <button className={p.id === at ? 'on' : ''} onClick={() => setAt(p.id)}>
              {p.title}
            </button>
          </li>
        ))}
      </ol>
      <h3 className="fb-label">Lessons</h3>
      <p className="fb-learn-soon">Twenty build lessons, from one LED to programming the SAP-1, are on the way. Until then, the templates in ⚙ are a good place to explore.</p>
    </nav>
  );
  if (phone) {
    return (
      <div className="fb-learn phone">
        {i < 0 ? (
          list
        ) : (
          <>
            <button className="fb-btn fb-learn-back" onClick={() => setAt(null)}>
              ← All pages
            </button>
            <Page page={GUIDE[i]} next={GUIDE[i + 1]} onNext={() => setAt(GUIDE[i + 1].id)} />
          </>
        )}
      </div>
    );
  }
  return (
    <div className="fb-learn">
      {list}
      <div className="fb-learn-body">{i >= 0 && <Page page={GUIDE[i]} next={GUIDE[i + 1]} onNext={() => setAt(GUIDE[i + 1].id)} />}</div>
    </div>
  );
}
