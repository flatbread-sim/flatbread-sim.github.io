<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/flatbread-lockup-white.svg" />
    <img src="public/brand/flatbread-lockup-charcoal.svg" alt="flatbread" width="420" />
  </picture>
</p>

# Flatbread

A digital breadboard simulator for 74LS logic that runs in the browser. You build
on an illustrated 830-point board with real pinouts and a duct-taped USB charger,
and it is accurate enough to build a SAP-1 8-bit computer.

**Status:** engine foundation. The simulation core and the first parts are in
place and tested. The illustrated board UI comes next. For now the site shows an
engine preview: a 74LS161 counting real clock pulses.

## What's here

| Path | What it is |
| --- | --- |
| `src/engine/logic.ts` | Four-valued logic: `0`, `1`, `X` (unknown or conflict), `Z` (floating) |
| `src/board/breadboard.ts` | Which holes share a strip: a–e and f–j per column, four full-length rails |
| `src/engine/simulator.ts` | Event-driven simulator: nets from strips + wires, strong/weak drivers, inertial delays, power checks, warnings |
| `src/parts/basic.ts` | Charger, toggle, push button, clock module, resistor, LED, DIP switches |
| `src/parts/chips74.ts` | 74LS00, 02, 04, 08, 32, 86, 161, 173, 245, 283 with their real pinouts and typical delays |
| `tests/` | Behaviour checked against the datasheets, including a counter → bus → register slice of a SAP-1 |

### Behaviour that follows the real bench

- A chip does nothing until VCC is high and GND is low. Unplug the charger and
  every chip goes dark and forgets its state.
- A floating input reads high, like real TTL, and is listed as a warning. A
  setting switches to strict mode, where it reads `X` instead.
- Two outputs fighting on one net read `X` and raise a bus-conflict warning.
  Pull-up and pull-down resistors never fight a real output.
- Outputs change after the datasheet's typical delay. Pulses shorter than the
  delay are swallowed, as they are in the chip.

## Develop

```sh
npm install
npm run dev        # local server
npm test           # engine tests
npm run build      # typecheck + production build into dist/
```

Pushes to `main` deploy to <https://flatbread-sim.github.io> through GitHub
Actions. In the repository settings, Pages → Source must be **GitHub Actions**.
