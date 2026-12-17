import { memo } from 'react';
import { BOARD_H, BOARD_W, PITCH, RAILSTRIP_H, STRIP_H } from './geometry';

const INK = '#211E1B';
const COL_NUMBERS = [1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60];

/**
 * The illustrated breadboard: a flat ivory slab with an ink outline, the
 * centre channel, red and blue rail stripes, faint strip lines showing which
 * holes are joined, and row and column labels. Drawn once; never changes.
 */
export const BoardBase = memo(function BoardBase({ showStrips = true }: { showStrips?: boolean }) {
  return (
    <g className="fb-board" aria-hidden>
      <rect x="7" y="9" width={BOARD_W} height={BOARD_H} rx="14" fill="#000" fillOpacity="0.32" />
      <rect x="0" y="0" width={BOARD_W} height={BOARD_H} rx="14" fill="#F6EEDC" stroke={INK} strokeWidth="2" />
      <rect x="8" y="152" width="932" height="18" rx="4" fill="#E8DCC2" />
      <line x1="40" y1="12" x2="908" y2="12" stroke="#E5483B" strokeWidth="2.4" strokeLinecap="round" />
      <line x1="40" y1="54" x2="908" y2="54" stroke="#3D7BE0" strokeWidth="2.4" strokeLinecap="round" />
      <line x1="40" y1="268" x2="908" y2="268" stroke="#3D7BE0" strokeWidth="2.4" strokeLinecap="round" />
      <line x1="40" y1="310" x2="908" y2="310" stroke="#E5483B" strokeWidth="2.4" strokeLinecap="round" />
      {showStrips && (
        <g>
          <rect x="33" y="77" width="882" height="70" fill="url(#fbStrips)" />
          <rect x="33" y="175" width="882" height="70" fill="url(#fbStripsLower)" />
          <line x1="54" y1="26" x2="866" y2="26" stroke="#F2B9B2" strokeWidth="2" />
          <line x1="54" y1="40" x2="866" y2="40" stroke="#B3CBEF" strokeWidth="2" />
          <line x1="54" y1="282" x2="866" y2="282" stroke="#B3CBEF" strokeWidth="2" />
          <line x1="54" y1="296" x2="866" y2="296" stroke="#F2B9B2" strokeWidth="2" />
        </g>
      )}
      <rect x="47" y="19" width="840" height="28" fill="url(#fbRail)" />
      <rect x="47" y="275" width="840" height="28" fill="url(#fbRailB)" />
      <rect x="33" y="77" width="882" height="70" fill="url(#fbHoles)" />
      <rect x="33" y="175" width="882" height="70" fill="url(#fbHoles)" />
      <g fontSize="8.5" fontWeight="600" fill="#8C8070" textAnchor="middle" className="fb-mono">
        {[20, 928].map((x) => (
          <g key={x}>
            <text x={x} y="30" fill="#E5483B" fontSize="12">+</text>
            <text x={x} y="44" fill="#3D7BE0" fontSize="12">−</text>
            <text x={x} y="286" fill="#3D7BE0" fontSize="12">−</text>
            <text x={x} y="300" fill="#E5483B" fontSize="12">+</text>
            {'jihgfedcba'.split('').map((r, i) => (
              <text key={r} x={x} y={(i < 5 ? 87 : 115) + i * 14}>
                {r}
              </text>
            ))}
          </g>
        ))}
        {COL_NUMBERS.map((c) => (
          <g key={c}>
            <text x={40 + 14 * (c - 1)} y="70">{c}</text>
            <text x={40 + 14 * (c - 1)} y="258">{c}</text>
          </g>
        ))}
      </g>
    </g>
  );
});

/** Patterns shared by every board and strip. Drawn once per bench. */
export const BoardDefs = memo(function BoardDefs() {
  return (
    <g aria-hidden>
        <defs>
          <pattern id="fbHoles" x="33" y="77" width="14" height="14" patternUnits="userSpaceOnUse">
            <circle cx="7" cy="7" r="3" fill="#3A332C" />
          </pattern>
          <pattern id="fbStrips" x="33" y="77" width="14" height="70" patternUnits="userSpaceOnUse">
            <rect x="6" y="7" width="2" height="56" rx="1" fill="var(--strip, #A6D9BC)" />
          </pattern>
          {/* The lower half needs its own origin, or the 70-unit tile splits a strip between rows b and c. */}
          <pattern id="fbStripsLower" x="33" y="175" width="14" height="70" patternUnits="userSpaceOnUse">
            <rect x="6" y="7" width="2" height="56" rx="1" fill="var(--strip, #A6D9BC)" />
          </pattern>
          <pattern id="fbRail" x="47" y="19" width="84" height="14" patternUnits="userSpaceOnUse">
            {[7, 21, 35, 49, 63].map((cx) => (
              <circle key={cx} cx={cx} cy="7" r="3" fill="#3A332C" />
            ))}
          </pattern>
          <pattern id="fbRailB" x="47" y="275" width="84" height="14" patternUnits="userSpaceOnUse">
            {[7, 21, 35, 49, 63].map((cx) => (
              <circle key={cx} cx={cx} cy="7" r="3" fill="#3A332C" />
            ))}
          </pattern>
          <pattern id="fbRailS" x="47" y="14" width="84" height="14" patternUnits="userSpaceOnUse">
          {[7, 21, 35, 49, 63].map((cx) => (
            <circle key={cx} cx={cx} cy="7" r="3" fill="#3A332C" />
          ))}
        </pattern>
        <pattern id="fbLegs" x="33" y="0" width="14" height="10" patternUnits="userSpaceOnUse">
            <rect x="4.5" y="0.5" width="5" height="9" rx="1" fill="#CDD1D7" stroke={INK} strokeWidth="0.9" />
          </pattern>
        </defs>
    </g>
  );
});

/** A loose power strip: two rails on a narrow slab, for extra power or a hard bus. */
export const StripBase = memo(function StripBase({ showStrips = true }: { showStrips?: boolean }) {
  return (
    <g className="fb-board" aria-hidden>
      <rect x="7" y="7" width={BOARD_W} height={STRIP_H} rx="10" fill="#000" fillOpacity="0.32" />
      <rect x="0" y="0" width={BOARD_W} height={STRIP_H} rx="10" fill="#F6EEDC" stroke={INK} strokeWidth="2" />
      <line x1="40" y1="7" x2="908" y2="7" stroke="#E5483B" strokeWidth="2.4" strokeLinecap="round" />
      <line x1="40" y1="49" x2="908" y2="49" stroke="#3D7BE0" strokeWidth="2.4" strokeLinecap="round" />
      {showStrips && (
        <g>
          <line x1="54" y1="21" x2="866" y2="21" stroke="#F2B9B2" strokeWidth="2" />
          <line x1="54" y1="35" x2="866" y2="35" stroke="#B3CBEF" strokeWidth="2" />
        </g>
      )}
      <rect x="47" y="14" width="840" height="28" fill="url(#fbRailS)" />
      <g fontSize="12" fontWeight="600" textAnchor="middle" className="fb-mono">
        {[20, 928].map((x) => (
          <g key={x}>
            <text x={x} y="25" fill="#E5483B">+</text>
            <text x={x} y="39" fill="#3D7BE0">−</text>
          </g>
        ))}
      </g>
    </g>
  );
});

const BUS_ROWS = [0, 1, 2, 3, 4, 5, 6, 7];

/**
 * A rail strip: eight long rails, labelled 0–7 at both ends. Each rail is one
 * conductor, so it works as an 8-bit bus or as extra power.
 */
export const RailStripBase = memo(function RailStripBase({ showStrips = true }: { showStrips?: boolean }) {
  return (
    <g className="fb-board" aria-hidden>
      <rect x="7" y="7" width={BOARD_W} height={RAILSTRIP_H} rx="10" fill="#000" fillOpacity="0.32" />
      <rect x="0" y="0" width={BOARD_W} height={RAILSTRIP_H} rx="10" fill="#F6EEDC" stroke={INK} strokeWidth="2" />
      {showStrips && (
        <g stroke="#DCCDB0" strokeWidth="2">
          {BUS_ROWS.map((i) => (
            <line key={i} x1="54" y1={21 + PITCH * i} x2="866" y2={21 + PITCH * i} />
          ))}
        </g>
      )}
      <rect x="47" y="14" width="840" height={PITCH * 8} fill="url(#fbRailS)" />
      {/* Ground caps across both ends: one hole beside each rail, all joined. */}
      {[40, 880].map((x) => (
        <g key={x}>
          <line x1={x} y1="13" x2={x} y2={21 + PITCH * 7 + 8} stroke="#3D7BE0" strokeWidth="2.4" strokeLinecap="round" opacity="0.55" />
          {BUS_ROWS.map((i) => (
            <circle key={i} cx={x} cy={21 + PITCH * i} r="3" fill="#3A332C" />
          ))}
          <text x={x} y="10" fontSize="10" fontWeight="700" textAnchor="middle" fill="#3D7BE0" className="fb-mono">
            −
          </text>
        </g>
      ))}
      <g fontSize="11" fontWeight="600" textAnchor="middle" className="fb-mono" fill="#6B5F52">
        {[20, 928].map((x) =>
          BUS_ROWS.map((i) => (
            <text key={`${x}.${i}`} x={x} y={25 + PITCH * i}>
              {i}
            </text>
          )),
        )}
      </g>
    </g>
  );
});
