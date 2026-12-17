import { useState } from 'react';
import type { PartDef } from '../parts/types';
import { registry, useStore } from './store';
import { chipLabel, customType } from '../lab/model';

// Grouped much as Logisim does, with Input/Output moved up under Wiring (John): Wiring, Input/Output, Gates, Plexers, Arithmetic, Memory.
const SECTIONS: Array<{ title: string; types: string[] }> = [
  { title: 'Wiring', types: ['charger', 'clock', 'resistor'] },
  { title: 'Input/Output', types: ['toggle', 'button', 'dip4', 'led', '7seg', 'ledbar'] },
  { title: 'Gates', types: ['74LS00', '74LS02', '74LS04', '74LS08', '74LS32', '74LS86', '74LS245'] },
  { title: 'Plexers', types: ['74LS138', '74LS157'] },
  { title: 'Arithmetic', types: ['74LS283'] },
  { title: 'Memory', types: ['74LS74', '74LS76', '74LS107', '74LS161', '74LS173', '74LS194', '74LS273', '74LS189', '28C16'] },
];

const HINT: Record<string, string> = {
  led: 'Tap the anode hole, then the cathode',
  resistor: 'Tap one end, then the other',
};

const FOLD_KEY = 'flatbread.palette.v1';
const loadFolded = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(FOLD_KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};

/** A section heading that folds its parts away. A search opens every section. */
function Head({ title, count, open, onToggle }: { title: string; count: number; open: boolean; onToggle: () => void }) {
  return (
    <h3>
      <button className="fb-pal-head" aria-expanded={open} onClick={onToggle}>
        <span className="fb-pal-caret" aria-hidden>
          {open ? '▾' : '▸'}
        </span>
        {title}
        <span className="fb-pal-count">{count}</span>
      </button>
    </h3>
  );
}

export function Palette({ onPicked }: { onPicked?: () => void }) {
  const [q, setQ] = useState('');
  const [folded, setFolded] = useState<string[]>(loadFolded);
  const toggle = (title: string) => {
    const next = folded.includes(title) ? folded.filter((t) => t !== title) : [...folded, title];
    setFolded(next);
    try {
      localStorage.setItem(FOLD_KEY, JSON.stringify(next));
    } catch {
      /* keep it for this visit */
    }
  };
  const isOpen = (title: string) => !!q || !folded.includes(title);
  const tool = useStore((s) => s.tool);
  const hasCharger = useStore((s) => s.circuit.parts.some((p) => p.type === 'charger'));
  const chips = useStore((s) => s.circuit.chips) ?? [];
  const sections = [...SECTIONS, { title: 'Custom', types: chips.map((c) => customType(c.id)).filter((t) => registry.has(t)) }];
  const match = (d: PartDef) => !q || `${d.type} ${d.title} ${d.description}`.toLowerCase().includes(q.toLowerCase());

  const item = (d: PartDef) => {
    const active = tool.kind === 'place' && tool.type === d.type;
    const disabled = d.type === 'charger' && hasCharger;
    return (
      <button
        key={d.type}
        className={`fb-pal-item${active ? ' active' : ''}`}
        disabled={disabled}
        title={disabled ? 'One charger per bench' : (HINT[d.type] ?? 'Tap the board to place')}
        onClick={() => {
          useStore.getState().setTool(active ? { kind: 'select' } : { kind: 'place', type: d.type });
          onPicked?.();
        }}
      >
        <PartIcon def={d} />
        <span className="fb-pal-text">
          <b className={d.package.kind === 'dip' && d.category !== 'input' && d.category !== 'output' && d.category !== 'custom' ? 'mono' : ''}>{d.package.kind === 'dip' && d.category !== 'input' && d.category !== 'output' ? chipLabel(d) : d.title}</b>
          <small>{d.package.kind === 'dip' && d.category !== 'input' && d.category !== 'output' && d.category !== 'custom' ? d.title : d.description}</small>
        </span>
      </button>
    );
  };

  return (
    <div className="fb-palette">
      <input className="fb-search" type="search" placeholder="Search 74LS, LED, clock…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search parts" />
      {sections.map((sec) => {
        const defs = sec.types.map((t) => registry.get(t)!).filter(match);
        if (sec.title === 'Custom' && !q)
          return (
            <section key={sec.title}>
              <Head title="Custom" count={defs.length} open={isOpen('Custom')} onToggle={() => toggle('Custom')} />
              {isOpen('Custom') && defs.map((d) => item(d))}
              {isOpen('Custom') && <button className="fb-pal-item fb-pal-lab" onClick={() => useStore.getState().setMode('lab')}>
                <span className="fb-pal-icon">+</span>
                <span className="fb-pal-text">
                  <b>{defs.length ? 'Build another chip' : 'Build your own chip'}</b>
                  <small>From bare gates, in the gate lab</small>
                </span>
              </button>}
            </section>
          );
        if (!defs.length) return null;
        return (
          <section key={sec.title}>
            <Head title={sec.title} count={defs.length} open={isOpen(sec.title)} onToggle={() => toggle(sec.title)} />
            {isOpen(sec.title) && defs.map((d) => item(d))}
          </section>
        );
      })}
    </div>
  );
}

function PartIcon({ def }: { def: PartDef }) {
  const t = def.type;
  let icon: React.JSX.Element;
  if (t === 'led')
    icon = (
      <svg width="18" height="18" viewBox="0 0 18 18">
        <circle cx="9" cy="9" r="8" fill="#FF5A4A" opacity="0.18" />
        <circle cx="9" cy="9" r="4.5" fill="#FF5A4A" />
        <circle cx="7.6" cy="7.4" r="1.3" fill="#fff" opacity="0.7" />
      </svg>
    );
  else if (t === 'resistor')
    icon = (
      <svg width="24" height="12" viewBox="0 0 24 12">
        <line x1="0" y1="6" x2="24" y2="6" stroke="#AEB3BA" strokeWidth="1.4" />
        <rect x="6" y="2" width="12" height="8" rx="4" fill="#EBCF98" />
        <rect x="9" y="2" width="1.6" height="8" fill="#FF8A1F" />
        <rect x="12" y="2" width="1.6" height="8" fill="#6E4122" />
      </svg>
    );
  else if (t === 'charger')
    icon = (
      <svg width="18" height="20" viewBox="0 0 18 20">
        <rect x="3" y="1" width="12" height="14" rx="3" fill="#F4F1EA" />
        <rect x="5" y="13" width="9" height="5" rx="1" fill="#F4E3A1" transform="rotate(-12 9 15)" />
      </svg>
    );
  else if (t === 'clock' || t === 'toggle' || t === 'button')
    icon = (
      <svg width="22" height="18" viewBox="0 0 22 18">
        <rect x="1" y="1" width="20" height="16" rx="3" fill={t === 'clock' ? 'var(--accent, #FFB703)' : t === 'toggle' ? '#2F6FD6' : '#3A3D44'} />
        {t === 'clock' && <path d="M4 12h3V6h4v6h4V6h3" fill="none" stroke="#211E1B" strokeWidth="1.4" />}
        {t === 'toggle' && <rect x="6" y="6" width="10" height="6" rx="3" fill="#F3F1EA" />}
        {t === 'button' && <circle cx="11" cy="9" r="4" fill="#E5483B" />}
      </svg>
    );
  else if (t.startsWith('dip'))
    icon = (
      <svg width="22" height="14" viewBox="0 0 22 14">
        <rect x="0.5" y="0.5" width="21" height="13" rx="2" fill="#E0533F" />
        <rect x="4" y="3" width="4" height="8" rx="1" fill="#7A2318" />
        <rect x="4.4" y="3.4" width="3.2" height="3.6" rx="0.8" fill="#fff" />
        <rect x="14" y="3" width="4" height="8" rx="1" fill="#7A2318" />
        <rect x="14.4" y="7" width="3.2" height="3.6" rx="0.8" fill="#fff" />
      </svg>
    );
  else
    icon = (
      <svg width="24" height="16" viewBox="0 0 24 16">
        {[2, 7, 12, 17].map((x) => (
          <g key={x}>
            <rect x={x} y="0.5" width="1.6" height="3" fill="#AEB3BA" />
            <rect x={x} y="12.5" width="1.6" height="3" fill="#AEB3BA" />
          </g>
        ))}
        <rect x="0.5" y="3" width="21" height="10" rx="1" fill="#2A2C31" stroke="#4A4D55" />
        <path d="M0.5 6.3a1.7 1.7 0 0 1 0 3.4" fill="#4A4D55" />
      </svg>
    );
  return <span className="fb-pal-icon">{icon}</span>;
}
