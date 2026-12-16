import { Fragment, useEffect, useState } from 'react';
import { registry, simCircuit, useStore } from '../store';
import { applyStep, LESSONS, lessonById, runCheck, stepState, type CaseResult } from './lessons';
import { currentStep, useLesson } from './lessonStore';

/** `**bold**` to <b>, nothing else. */
export function Rich({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return <>{parts.map((p, i) => (i % 2 ? <b key={i}>{p}</b> : <Fragment key={i}>{p}</Fragment>))}</>;
}

/** A toggle as 1 or 0; a DIP switch as its number in binary, switch 1 on the right. */
const bitsOf = (v: boolean | boolean[]) => (Array.isArray(v) ? [...v].reverse().map((x) => (x ? 1 : 0)).join('') : v ? 1 : 0);

/** The lesson beside the bench: steps that tick themselves off, then a check that it works. */
export function LessonPanel() {
  const id = useLesson((s) => s.active);
  const done = useLesson((s) => s.done);
  const reached = useLesson((s) => s.reached);
  const circuit = useStore((s) => s.circuit);
  const floating = useStore((s) => s.floating);
  const [results, setResults] = useState<CaseResult[] | null>(null);
  const lesson = id ? lessonById(id) : undefined;
  // A change on the bench makes an old result stale.
  useEffect(() => setResults(null), [circuit, id]);
  if (!lesson) return null;
  const at = currentStep(lesson, circuit);
  const all = at === lesson.steps.length;
  const passed = results?.every((r) => r.ok) ?? false;
  const next = LESSONS[LESSONS.indexOf(lesson) + 1];
  const st = useLesson.getState();

  const check = () => {
    const r = runCheck(lesson, circuit, simCircuit, registry, floating);
    setResults(r);
    if (r.every((x) => x.ok)) st.markDone(lesson.id);
  };
  const showMe = () => {
    const step = lesson.steps[at];
    if (!step) return;
    const t = step.target;
    const st = useStore.getState();
    if (t.kind === 'props') st.setProps(t.part, t.props);
    else if (t.kind === 'press') {
      st.setProps(t.part, { pressed: true });
      setTimeout(() => useStore.getState().setProps(t.part, { pressed: false }), 200);
    } else if (t.kind !== 'watch') st.edit((c) => applyStep(c, step));
  };
  const inputs = Object.keys(lesson.cases[0]?.inputs ?? {});

  return (
    <div className="fb-lesson">
      <div className="fb-lesson-head">
        <span className="fb-label">
          Lesson {lesson.n} · {Math.min(at, lesson.steps.length)} of {lesson.steps.length} steps{done.includes(lesson.id) ? ' · ✓ done' : ''}
        </span>
        <button className="fb-btn fb-lesson-leave" onClick={() => st.leave()} title="Close the lesson; your bench stays as it is">
          Leave
        </button>
      </div>
      <h2>{lesson.title}</h2>
      {lesson.intro.map((p, i) => (
        <p key={i} className="fb-lesson-intro">
          <Rich text={p} />
        </p>
      ))}
      <ol className="fb-steps">
        {lesson.steps.map((s, i) => {
          const state = lesson.tour ? (i < reached ? 'done' : 'todo') : stepState(circuit, s);
          const cur = i === at;
          return (
            <li key={i} className={`${state === 'done' ? 'done' : ''}${cur ? ' cur' : ''}`}>
              <span className="fb-step-mark" aria-hidden>
                {state === 'done' ? '✓' : i + 1}
              </span>
              <div>
                <Rich text={s.text} />
                {cur && state === 'backwards' && <p className="fb-step-warn">That LED is in backwards: select it and press Flip.</p>}
                {cur && <p className="fb-step-why">{s.why}</p>}
                {cur && s.target.kind !== 'watch' && (
                  <button className="fb-btn fb-step-show" onClick={showMe}>
                    Show me
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {all && lesson.tour && (
        <div className="fb-lesson-check">
          <div className="fb-lesson-done">
            <p>
              <b>It works.</b> You programmed a computer with switches.
            </p>
            <p className="fb-label">Now try (optional)</p>
            <p>
              <Rich text={lesson.nowTry} />
            </p>
          </div>
        </div>
      )}
      {all && !lesson.tour && (
        <div className="fb-lesson-check">
          <p>
            <b>Every part is in.</b> Flick the inputs and watch, or let Flatbread try every case.
          </p>
          <button className="fb-btn fb-btn-accent" onClick={check}>
            Check it works
          </button>
          {results && (
            <table className="fb-cases">
              <thead>
                <tr>
                  {inputs.map((k) => (
                    <th key={k}>{k.replace(/^sw/, '').toUpperCase()}</th>
                  ))}
                  {lesson.outputs.map((o) => (
                    <th key={o.name}>{o.name}</th>
                  ))}
                  <th />
                </tr>
              </thead>
              <tbody>
                {results.map((r, i) => (
                  <tr key={i} className={r.ok ? '' : 'bad'}>
                    {inputs.map((k) => (
                      <td key={k}>{bitsOf(r.inputs[k])}</td>
                    ))}
                    {r.got.map((g, j) => (
                      <td key={j}>{g ? 'lit' : 'off'}</td>
                    ))}
                    <td>{r.ok ? '✓' : `✗ want ${r.want.map((w) => (w ? 'lit' : 'off')).join(', ')}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {results && !passed && <p className="fb-step-warn">Not quite. Hover the wires on a wrong row’s path to follow the signal, or undo back a step.</p>}
          {passed && (
            <div className="fb-lesson-done">
              <p>
                <b>It works.</b>
              </p>
              <p className="fb-label">Now try (optional)</p>
              <p>
                <Rich text={lesson.nowTry} />
              </p>
              {next && (
                <button className="fb-btn fb-btn-accent" onClick={() => st.start(next.id)}>
                  Next: {next.title} →
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
