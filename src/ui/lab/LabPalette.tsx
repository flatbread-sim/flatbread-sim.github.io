import { useState } from 'react';
import { customType, uses, type ChipDesign } from '../../lab/model';
import { BUILTINS, libOf } from '../../lab/lsDesigns';
import { fixedInputs, GATE_KINDS, type GateKind } from '../../parts/gates';
import { STARTERS, starterDesign } from '../../lab/starters';
import { newId, registry, useStore } from '../store';
import { useLab, type LabTemplate } from './labStore';

const LS_CHIPS = ['74LS00', '74LS02', '74LS04', '74LS08', '74LS32', '74LS86', '74LS74', '74LS76', '74LS107', '74LS138', '74LS157', '74LS161', '74LS173', '74LS194', '74LS245', '74LS273', '74LS283', '74LS189', '28C16'];

const same = (a: LabTemplate, b: LabTemplate) => JSON.stringify(a) === JSON.stringify(b);

/** Chips the current design may contain: any saved chip that does not (even deep down) contain this one. */
export function usableChips(chips: ChipDesign[], draftId: string) {
  const lib = libOf(chips);
  return chips.filter((c) => c.id !== draftId && !uses(c, lib).has(draftId));
}

export function LabPalette({ onPicked }: { onPicked?: () => void }) {
  const [q, setQ] = useState('');
  const tool = useLab((s) => s.tool);
  const draftId = useLab((s) => s.draft.id);
  const chips = useStore((s) => s.circuit.chips) ?? [];
  const match = (text: string) => !q || text.toLowerCase().includes(q.toLowerCase());

  const item = (what: LabTemplate, icon: React.ReactNode, title: string, small: string, mono = false) => {
    if (!match(`${title} ${small}`)) return null;
    const active = tool.kind === 'place' && same(tool.what, what);
    return (
      <button
        key={title}
        className={`fb-pal-item${active ? ' active' : ''}`}
        title="Tap the canvas to place"
        onClick={() => {
          useLab.getState().setTool(active ? { kind: 'select' } : { kind: 'place', what });
          onPicked?.();
        }}
      >
        <span className="fb-pal-icon">{icon}</span>
        <span className="fb-pal-text">
          <b className={mono ? 'mono' : ''}>{title}</b>
          <small>{small}</small>
        </span>
      </button>
    );
  };

  const section = (title: string, items: React.ReactNode[]) => {
    const shown = items.filter(Boolean);
    if (!shown.length) return null;
    return (
      <section key={title}>
        <h3>
          {title} <span>{shown.length}</span>
        </h3>
        {shown}
      </section>
    );
  };

  const mine = usableChips(chips, draftId);
  return (
    <div className="fb-palette">
      <input className="fb-search" type="search" placeholder="Search gates, chips…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search lab parts" />
      {section(
        'Starters',
        STARTERS.filter((st) => match(`${st.name} ${st.hint}`)).map((st) => (
          <button
            key={st.key}
            className="fb-pal-item"
            title="Open as a new draft (undo brings yours back)"
            onClick={() => {
              useLab.getState().open(starterDesign(st, newId('c')), false);
              onPicked?.();
            }}
          >
            <span className="fb-pal-icon">
              <StarterIcon />
            </span>
            <span className="fb-pal-text">
              <b>{st.name}</b>
              <small>{st.hint}</small>
            </span>
          </button>
        )),
      )}
      {section('Pins', [
        item({ kind: 'in' }, <PinIcon kind="in" />, 'Input pin', 'A pin into your chip. Tap it to flip it'),
        item({ kind: 'out' }, <PinIcon kind="out" />, 'Output pin', 'A pin out of your chip'),
      ])}
      {section(
        'Gates',
        GATE_KINDS.map((g) => item({ kind: 'gate', gate: g, n: fixedInputs(g) ?? 2 }, <GateIcon gate={g} />, g === 'tri' ? 'Tri-state buffer' : `${g.toUpperCase()} gate`, GATE_HINT[g])),
      )}
      {section('Ties', [
        item({ kind: 'tie', level: '1' }, <TieIcon level="1" />, 'Tie high', 'A wire held at +5 V'),
        item({ kind: 'tie', level: '0' }, <TieIcon level="0" />, 'Tie low', 'A wire held at ground'),
      ])}
      {section(
        'Building blocks',
        BUILTINS.map((c) => item({ kind: 'block', type: customType(c.id) }, <ChipIcon />, c.name, c.id === 'dff' ? 'Six NANDs, rising edge, preset and clear' : 'Falling edge, from a D flip-flop')),
      )}
      {section(
        'My chips',
        mine.map((c) => item({ kind: 'block', type: customType(c.id) }, <ChipIcon />, c.name, `${c.elements.filter((e) => e.kind === 'in' || e.kind === 'out').length} pins, your design`)),
      )}
      {section(
        '74LS chips',
        LS_CHIPS.map((t) => {
          const d = registry.get(t);
          return d ? item({ kind: 'block', type: t }, <ChipIcon />, t, d.title, true) : null;
        }),
      )}
    </div>
  );
}

const GATE_HINT: Record<GateKind, string> = {
  not: 'Flips its input',
  and: 'High when all inputs are high',
  or: 'High when any input is high',
  nand: 'AND, then NOT. Builds anything',
  nor: 'OR, then NOT. Builds anything too',
  xor: 'High when an odd number are high',
  xnor: 'High when an even number are high',
  tri: 'Passes A while B is high, else lets go',
};

function StarterIcon() {
  return (
    <svg width="26" height="18" viewBox="0 0 26 18" aria-hidden>
      <path d="M1 5h6M1 13h6M19 9h6" stroke="var(--labink)" strokeWidth="1.3" />
      <path d="M7 2h6a7 7 0 0 1 0 14H7z" fill="var(--labgate)" stroke="var(--labink)" strokeWidth="1.2" />
      <circle cx="21" cy="9" r="2.2" fill="var(--hi)" />
    </svg>
  );
}

function PinIcon({ kind }: { kind: 'in' | 'out' }) {
  return (
    <svg width="26" height="14" viewBox="0 0 26 14">
      <rect x={kind === 'in' ? 1 : 7} y="1" width="18" height="12" rx={kind === 'in' ? 2.5 : 6} fill="var(--labgate)" stroke="var(--labink)" strokeWidth="1.2" />
      <circle cx={kind === 'in' ? 14 : 12} cy="7" r="2.6" fill="var(--hi)" />
      <line x1={kind === 'in' ? 19 : 0} y1="7" x2={kind === 'in' ? 26 : 7} y2="7" stroke="var(--labink)" strokeWidth="1.4" />
    </svg>
  );
}

export function GateIcon({ gate }: { gate: GateKind }) {
  const kind = gate === 'not' || gate === 'tri' ? 'not' : gate === 'and' || gate === 'nand' ? 'and' : gate === 'xor' || gate === 'xnor' ? 'xor' : 'or';
  const bubble = gate === 'not' || gate === 'nand' || gate === 'nor' || gate === 'xnor';
  let d: string;
  if (kind === 'and') d = 'M5 2H12A6 6 0 0 1 12 14H5Z';
  else if (kind === 'not') d = 'M6 2L17 8L6 14Z';
  else {
    const o = kind === 'xor' ? 3 : 0;
    d = `M${4 + o} 2Q14 2 19 8Q14 14 ${4 + o} 14Q${8 + o} 8 ${4 + o} 2Z`;
  }
  const end = kind === 'not' ? 17 : kind === 'and' ? 18 : 19;
  return (
    <svg width="28" height="16" viewBox="0 0 28 16">
      <line x1={end} y1="8" x2="27" y2="8" stroke="var(--labink)" strokeWidth="1.3" />
      <path d={d} fill="var(--labgate)" stroke="var(--labink)" strokeWidth="1.3" strokeLinejoin="round" />
      {kind === 'xor' && <path d="M3 2Q7 8 3 14" fill="none" stroke="var(--labink)" strokeWidth="1.3" />}
      {bubble && <circle cx={end + 2.2} cy="8" r="2" fill="var(--labgate)" stroke="var(--labink)" strokeWidth="1.2" />}
    </svg>
  );
}

function ChipIcon() {
  return (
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
}

function TieIcon({ level }: { level: '0' | '1' }) {
  return (
    <svg width="26" height="16" viewBox="0 0 26 16">
      <rect x="1" y="2" width="14" height="12" rx="2.5" fill="var(--labgate)" stroke="var(--labink)" strokeWidth="1.2" />
      <text x="8" y="11.5" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--labink)">{level}</text>
      <line x1="15" y1="8" x2="26" y2="8" stroke={level === '1' ? 'var(--hi)' : 'var(--lo)'} strokeWidth="1.6" />
    </svg>
  );
}
