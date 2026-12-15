import { useEffect, useMemo } from 'react';
import { parseHole } from '../board/breadboard';
import type { Circuit } from '../engine/circuit';
import { BOARD_H, BOARD_W, JACKS, localHoleXY, partPos, type Pt } from './board/geometry';
import { WIRE_PAINT } from './board/wirePath';
import { LEVELS, TEMPLATES, type Template } from './examples/templates';
import { useStore } from './store';

/** Where a hole is on the bench, for the thumbnails (boards are never turned in templates). */
function at(c: Circuit, h: string): Pt | null {
  const p = parseHole(h);
  if (p.kind === 'free') {
    const dot = h.lastIndexOf('.');
    const part = c.parts.find((q) => q.id === h.slice(0, dot));
    const jack = part && JACKS[part.type]?.[h.slice(dot + 1)];
    if (!part || !jack) return null;
    const pos = partPos(part);
    return { x: pos.x + jack.x, y: pos.y + jack.y };
  }
  const b = c.boards.find((q) => q.id === p.board);
  const l = localHoleXY(h);
  return b && l ? { x: (b.x ?? 0) + l.x, y: (b.y ?? 0) + l.y } : null;
}

/** A small drawing of a template: boards, chips, LEDs and wires, no detail. */
function Thumb({ c }: { c: Circuit }) {
  const pts: Pt[] = [];
  const boards = c.boards.map((b) => ({ x: b.x ?? 0, y: b.y ?? 0 }));
  for (const b of boards) pts.push(b, { x: b.x + BOARD_W, y: b.y + BOARD_H });
  for (const p of c.parts) if (p.props?.pos) pts.push(partPos(p), { x: partPos(p).x + 60, y: partPos(p).y + 50 });
  const x0 = Math.min(...pts.map((p) => p.x)) - 10;
  const y0 = Math.min(...pts.map((p) => p.y)) - 10;
  const x1 = Math.max(...pts.map((p) => p.x)) + 10;
  const y1 = Math.max(...pts.map((p) => p.y)) + 10;
  const chips = c.parts
    .filter((p) => Object.keys(p.pins).length >= 8 && !p.props?.pos)
    .map((p) => {
      const ps = Object.values(p.pins).map((h) => at(c, h)).filter((q): q is Pt => !!q);
      const xs = ps.map((q) => q.x);
      const ys = ps.map((q) => q.y);
      return { id: p.id, x: Math.min(...xs) - 5, y: Math.min(...ys) + 4, w: Math.max(...xs) - Math.min(...xs) + 10, h: Math.max(...ys) - Math.min(...ys) - 8 };
    });
  return (
    <svg viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`} className="fb-thumb" aria-hidden>
      {boards.map((b, i) => (
        <rect key={i} x={b.x} y={b.y} width={BOARD_W} height={BOARD_H} rx="14" fill="#F1EADB" stroke="#15181C" strokeWidth="5" />
      ))}
      {c.wires.map((w) => {
        const a = at(c, w.a);
        const b = at(c, w.b);
        if (!a || !b) return null;
        return <line key={w.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={(WIRE_PAINT[w.color ?? 'red'] ?? WIRE_PAINT.red)[0]} strokeWidth="5" strokeLinecap="round" />;
      })}
      {chips.map((r) => (
        <rect key={r.id} x={r.x} y={r.y} width={r.w} height={Math.max(r.h, 24)} rx="4" fill="#24272C" />
      ))}
      {c.parts
        .filter((p) => p.props?.pos)
        .map((p) => {
          const q = partPos(p);
          const fill = p.type === 'charger' ? '#F3F1EA' : p.type === 'clock' ? '#F2B233' : p.type === 'toggle' ? '#2F6FD6' : '#3A3D44';
          return <rect key={p.id} x={q.x} y={q.y} width="52" height="44" rx="8" fill={fill} stroke="#15181C" strokeWidth="4" />;
        })}
    </svg>
  );
}

function Card({ t, onPick }: { t: Template; onPick: () => void }) {
  const c = useMemo(() => t.build(), [t]);
  return (
    <button className="fb-tcard" onClick={onPick}>
      <Thumb c={c} />
      <span className="fb-tcard-title">{t.title}</span>
      <span className="fb-tcard-blurb">{t.blurb}</span>
      {t.chips && <span className="fb-tcard-chips fb-mono">{t.chips}</span>}
    </button>
  );
}

/** The Templates panel: every template by level. Loading one replaces the bench; Undo brings it back. */
export function Gallery() {
  const open = useStore((s) => s.gallery);
  const st = useStore.getState();
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && st.setGallery(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open, st]);
  if (!open) return null;
  return (
    <div className="fb-gallery-wrap" onPointerDown={(e) => e.target === e.currentTarget && st.setGallery(false)}>
      <div className="fb-gallery" role="dialog" aria-label="Templates">
        <header>
          <h2>Templates</h2>
          <span>Loading one replaces the bench. Undo brings yours back.</span>
          <button className="fb-btn" onClick={() => st.setGallery(false)} aria-label="Close">
            ×
          </button>
        </header>
        <div className="fb-gallery-body">
          {LEVELS.map((name, level) => {
            const ts = TEMPLATES.filter((t) => t.level === level);
            if (!ts.length) return null;
            return (
              <section key={level}>
                <h3>{level === 0 ? name : `Level ${level} · ${name}`}</h3>
                <div className="fb-tgrid">
                  {ts.map((t) => (
                    <Card key={t.id} t={t} onPick={() => { st.loadTemplate(t.id); st.setGallery(false); }} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
