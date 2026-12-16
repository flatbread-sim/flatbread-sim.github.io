import { useStore } from '../store';
import { LEVELS } from '../examples/templates';
import { GUIDE, type GuidePage } from './guide';
import { COMING, LESSONS, type Lesson } from './lessons';
import { Rich } from './LessonPanel';
import { useLesson } from './lessonStore';


function LessonPage({ lesson }: { lesson: Lesson }) {
  const done = useLesson((s) => s.done.includes(lesson.id));
  const active = useLesson((s) => s.active === lesson.id);
  return (
    <article className="fb-learn-page">
      <span className="fb-label">
        Lesson {lesson.n} · {LEVELS[lesson.level]}
        {done ? ' · ✓ done' : ''}
      </span>
      <h2>{lesson.title}</h2>
      {lesson.intro.map((p, i) => (
        <p key={i}>
          <Rich text={p} />
        </p>
      ))}
      <p>
        {lesson.steps.length} steps. Each one says exactly what to place or wire, the holes light up on the board, and the step ticks itself off when it’s done. Stuck? <b>Show me</b> does a step for you.
      </p>
      <div className="fb-learn-actions">
        <button className="fb-btn fb-btn-accent" onClick={() => useLesson.getState().start(lesson.id)}>
          {active ? 'Start again' : done ? 'Build it again' : 'Start the lesson'} →
        </button>
        {active && (
          <button className="fb-btn" onClick={() => useStore.getState().setMode('bench')}>
            Back to it
          </button>
        )}
      </div>
      <p className="fb-learn-note">Starting a lesson replaces the bench with a fresh board. Undo brings yours back.</p>
    </article>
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

/** The Learn pages: the getting-started guide and the build lessons. */
export function Learn({ phone = false }: { phone?: boolean }) {
  const at = useLesson((s) => s.page);
  const setAt = useLesson((s) => s.setPage);
  const done = useLesson((s) => s.done);
  const i = GUIDE.findIndex((p) => p.id === at);
  const lesson = LESSONS.find((l) => `lesson:${l.id}` === at);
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
      <ol className="fb-lessons">
        {LESSONS.map((l) => (
          <li key={l.id}>
            <button className={`lesson:${l.id}` === at ? 'on' : ''} onClick={() => setAt(`lesson:${l.id}`)}>
              {l.title}
              {done.includes(l.id) && <span className="fb-tick"> ✓</span>}
            </button>
          </li>
        ))}
        {COMING.map((t) => (
          <li key={t} className="soon">
            <span>{t}</span>
          </li>
        ))}
      </ol>
      {COMING.length > 0 && <p className="fb-learn-soon">Greyed lessons are on the way.</p>}
    </nav>
  );
  if (phone) {
    return (
      <div className="fb-learn phone">
        {i < 0 && !lesson ? (
          list
        ) : (
          <>
            <button className="fb-btn fb-learn-back" onClick={() => setAt(null)}>
              ← All pages
            </button>
            {lesson ? <LessonPage lesson={lesson} /> : <Page page={GUIDE[i]} next={GUIDE[i + 1]} onNext={() => setAt(GUIDE[i + 1].id)} />}
          </>
        )}
      </div>
    );
  }
  return (
    <div className="fb-learn">
      {list}
      <div className="fb-learn-body">
        {lesson ? <LessonPage lesson={lesson} /> : <Page page={GUIDE[Math.max(0, i)]} next={GUIDE[Math.max(0, i) + 1]} onNext={() => setAt(GUIDE[Math.max(0, i) + 1].id)} />}
      </div>
    </div>
  );
}
