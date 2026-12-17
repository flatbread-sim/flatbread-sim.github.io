# How Flatbread is built

TypeScript, React 19 and Vite, with zustand for state. Everything runs in the
browser: there is no server.

```
 board/  ──►  engine/  ◄──  parts/
   │            ▲             ▲
   │            │             │
   └────────►  lab/  ─────────┘        (expands custom and gate-level chips)
                ▲
                │
               ui/   (React: bench, gate lab, lessons; one store drives the simulator)
```

The engine and the parts know nothing about React or the screen, so all of the
logic is tested in plain Node.

## Layers

| Folder | What lives there |
| --- | --- |
| `src/board/` | The breadboard itself: hole ids (`b1.e10`, rails `b1.T+12`, rail strip rails `rs1.R3.12`), which holes share a strip, and where a DIP chip's pins land. |
| `src/engine/` | Four-valued logic (`0 1 Z X`), the circuit data model, and the event-driven simulator. |
| `src/parts/` | Every part as a `PartDef`: pins, a typical delay, and an `evaluate` function from inputs (and state) to outputs. One file per family: basics, 74LS gates and counters, SAP-1 chips, displays, bare lab gates. |
| `src/lab/` | Custom chips: the design model, gate-level designs of the 74LS chips, starters, and `expandCircuit`, which turns chips into the gates inside them. |
| `src/ui/` | The app: store, bench view, gate lab, inspector, timing diagram, templates, lessons, files and sharing. |

## The circuit

A bench is plain JSON (`src/engine/circuit.ts`):

- **`boards`:** id, position and rotation, and kind (`board`, `rails` for a rail strip, or the older two-rail `strip`).
- **`parts`:** id, type, the hole each pin sits in, and props such as a
  switch's state or a clock's speed. Modules off the board have jacks named
  `<part>.<pin>`.
- **`wires`:** two hole ids and a colour.
- **`chips`:** the custom chip designs this bench uses.
- **`info`:** a template's title and description.

This one object is what autosave, `.flatbread.json` files and share links
store. A share link is the JSON deflated and base64url-encoded into the URL
hash, so it never reaches a server.

## The simulator

`src/engine/simulator.ts`, event-driven:

1. **Nets:** holes are joined into nets by breadboard strips and wires
   (union-find).
2. **Drivers:** every part pin that drives a net is a driver with a strength.
   The supply beats outputs, outputs beat pull resistors, and Z drives
   nothing. Two outputs disagreeing on a net give `X` and a conflict warning.
   An output fighting the supply is a short: magic smoke.
3. **Events:** a change on a net schedules an evaluation of every part reading
   it. A part's new outputs are scheduled after its `delayNs`. Delays are
   inertial: a newer change replaces a pending one, so pulses shorter than the
   delay vanish, as they do in the chip.
4. **Power:** a chip only evaluates while its VCC is 1 and its GND is 0.
   Losing power clears its state.
5. **Time:** `advance(ns)` runs the event queue forward. The UI calls it once
   per animation frame with the wall-clock time that passed (one real
   millisecond is one simulated millisecond). A budget of events per call stops
   a ringing circuit from freezing the page.

Floating inputs read `1` (TTL) or `X` (strict), set in settings.

## Chips as gates

`src/lab/expand.ts` runs before the simulator sees a bench:

- **Custom chips:** each one is replaced by its insides. The gates become real
  parts with ids like `u5/g1`, wired into the chip's holes, so the inside of a
  chip is part of the same net graph.
- **74LS chips with a gate-level design** (`src/lab/lsDesigns.ts`): each is
  swapped for a `gl:<type>` shell that keeps the pins and power, plus its
  gates. That is why the chip peek can show live values inside any chip.

The 74LS245, 74LS189 and 28C16 stay whole-chip models.

## The UI

- **`ui/store.ts`:** one zustand store holds the circuit, undo history,
  selection, tool, probes and preferences. Every edit goes through `edit()`,
  which records undo, saves to `localStorage` and hands the expanded circuit
  to the one shared `Simulator`. Removing things goes through `remove()` so
  every delete path drops the same wires and probes.
- **`ui/frame.ts`:** the animation loop. It advances the simulator, bumps a
  frame counter that live views subscribe to, and samples probes for the
  timing diagram.
- **`ui/board/`:** the bench as one SVG: boards, parts, wires (and their
  routing around chips), pan, zoom, pinch, drag and the hole cursor.
- **`ui/lab/`:** the gate lab: its own small store and simulator for the
  design being edited.
- **`ui/learn/`:** the guide, the lessons (each a list of steps with target
  holes and a final behaviour check) and the lesson panel.
- **`ui/examples/`:** templates and the SAP-1 build, written with a small kit
  that places chips and wires by name.

Phones get their own layout in `App.tsx`: a bottom toolbar, sheets for parts,
inspector and timing, and the controls tray.

## Tests

- **`tests/` (Vitest):** chips against their datasheets, the SAP-1 running
  programs both whole-chip and gate-level, every template and lesson, wire
  routing, sharing, and removal. `tests/timing.test.ts` drives circuits on an
  exact nanosecond timeline instead of settling after each change, so early,
  late or glitching outputs fail.
- **`e2e/` (Playwright):** the built app in a desktop window and a phone
  profile. It covers deletion, dialog focus, file import, share links,
  persistence, phone navigation and cancelled pointer gestures.

Run them with `npm test` and `npm run e2e`.
