<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/flatbread-lockup-white.svg?v=2" />
    <img src="public/brand/flatbread-lockup-charcoal.svg?v=2" alt="flatbread" width="420" />
  </picture>
</p>

# Flatbread

A digital breadboard simulator for 74LS logic, in the browser. You build on
illustrated 830-point boards with real chip pinouts, jumper wires and a
duct-taped USB charger, and it is faithful enough to run a complete SAP-1
8-bit computer. It works on a desktop and on a phone.

**Try it:** <https://flatbread-sim.github.io>

![The SAP-1 computer running Fibonacci: bus and register LEDs flicker as it counts](docs/media/sap1.gif)

![The bench: a 4-bit bus with a 74LS245 and two 74LS173 registers](docs/screenshots/bench.png)

## Status

Flatbread is complete and in use; it is still young, so expect polish rather
than big changes.

- **Bench:** boards, parts, wiring, timing diagram, save, open and share.
- **Gate lab:** build chips from bare gates and use them on the bench.
- **Templates:** 15, from a single LED up to the SAP-1.
- **Learning:** a getting-started guide and 20 guided lessons.
- **Tests:** about 260 engine and app tests, plus browser tests on a desktop
  and a phone profile.

## Features

### The bench

- **Boards:** 830-point breadboards, as many as you like. Move, turn,
  duplicate or rename them. Holes join in strips exactly as on a real board
  (a–e and f–j per column, four long rails).
- **Rail strips:** eight long rails, labelled 0–7, each its own connection.
  Use one as a data bus between boards, the way the SAP-1 template does, or
  for extra power.
- **Parts:** 74LS00, 02, 04, 08, 32, 86, 74, 76, 107, 138, 157, 161, 173, 189,
  194, 245, 273 and 283, a 28C16 EEPROM with a hex editor, toggles, push
  buttons, 4- and 8-way DIP switches, a clock module (0.5 Hz to 128 Hz, or
  single step), resistors, LEDs, a 10-segment LED bar and a 7-segment display.
- **Real behaviour:** chips need power on VCC and GND, LEDs have polarity, and
  floating TTL inputs read high (or unknown, in strict mode). Two outputs
  fighting raise a warning; shorting the supply lets the magic smoke out.
- **Wiring:** three styles: straight, curved (routes around chips) and
  spaghetti. Wires follow parts when you move them, and hovering a strip
  highlights its whole net, tinted by logic level.
- **Seeing inside:** every chip's inspector shows its pins live. Chips built
  from gates show their gate-level logic running inside them; the 245, 189 and
  28C16 show a block diagram. *Open in gate lab* opens any gate-level chip as
  an editable copy.
- **Timing diagram:** probe any pin and watch it over time.
- **Phone:** a controls tray puts every switch, button and the clock in big
  controls along the bottom, with pinned live copies of LEDs and displays, so
  you can run a circuit without zooming. Benches start fitted to the screen,
  with Fit, + and − controls.
- **Files:** autosave in the browser, named saves (☰ › Save…, My benches),
  save to and open from a `.flatbread.json` file, or copy a share link that
  carries the whole bench in the URL (nothing is uploaded). The SAP-1's
  program panel copies a short link that carries just its 16 bytes.
- **Warnings on the board:** a red **!** on a chip whose output fights
  another, an amber **?** on one with a floating input. Tap it to see why.

### The gate lab

![The gate lab: a full adder from two half adders](docs/screenshots/gate-lab.png)

- **Building blocks:** NOT, AND, OR, NAND, NOR, XOR, XNOR (2 to 4 inputs), a
  tri-state buffer, tie-high and tie-low, a D flip-flop and a JK flip-flop.
- **Your own chips:** saved designs become DIP chips with a 74-style pinout
  you can reorder. On the bench they run as their real gates, never as a black
  box.
- **Starters:** eight classic designs to open and change: NAND does
  everything, XOR from four NANDs, full adder, 2-to-1 multiplexer, 2-to-4
  decoder, SR latch to D latch, majority vote and a 2-bit comparator.

### Learning

![Lessons](docs/screenshots/lessons.png)

- **Getting started:** ten short pages on the breadboard, power, wiring, the
  clock, timing and the gate lab.
- **20 guided lessons in five levels:** from lighting one LED to loading a
  program into the SAP-1. Each step says what to place, the target holes light
  up, the step ticks itself off, and *Show me* does it for you. A final check
  runs the circuit to prove it works.
- **SAP-1:** the template is the classic 8-bit breadboard computer (8 boards,
  38 chips, two microcode EEPROMs). Its *Program* panel has six ready-made
  programs, a 16-byte editor, and saving and opening of programs as plain text.

![The SAP-1 computer](docs/screenshots/sap1.png)

<p align="center"><img src="docs/screenshots/phone.png" alt="Flatbread on a phone, with the controls tray" width="300" /></p>

## Known simulation limits

Flatbread is a logic simulator, not a circuit simulator. These are the places
where it is simpler than a real bench:

- **Digital only:** every net is 0, 1, floating (Z) or unknown (X). There are
  no voltages or currents, so there is no fan-out limit, no LED brightness, and
  no burnt LED without a resistor. Resistors only pull up, pull down or sit in
  series with an LED.
- **One delay per part:** each chip uses one typical propagation delay from
  its datasheet for every output and both edges. Real chips have separate
  rise and fall times and a minimum to maximum spread.
- **Setup and hold are not checked:** a flip-flop takes whatever D is at the
  instant of the clock edge. A change at the same instant as the edge, which on
  a real chip could go either way or go metastable, has one fixed outcome here.
- **Gate-level chips have their own timing:** chips that run as gates use one
  delay per gate, so their outputs can skew differently from the datasheet.
  For example, a gate-level 74LS161 shows a passing count for about 10 ns when
  two bits change at once. A real chip skews too, by a few ns.
- **Known power-up state:** counters, registers and RAM start at 0 (or a RAM
  chip's preloaded program). Real chips start random.
- **Three chips are whole-chip models:** the 74LS245, 74LS189 and 28C16 behave
  exactly, but run as models, not gates.
- **Speed:** the simulator runs on the page's own thread. Very fast feedback
  loops are cut off at 100,000 events per step and reported as an oscillation
  instead of freezing the page. The clock runs up to 128 Hz, which runs the
  SAP-1 at full speed.
- **Storage:** saves stay in the browser they were made in; use a file or a
  link to move a bench. Share links hold the whole bench, compressed: the
  SAP-1 makes a link of about 9,000 characters.

## Develop

```sh
npm install
npm run dev        # local server
npm test           # engine and app tests (Vitest)
npm run e2e        # browser tests (Playwright): desktop and phone
npm run record     # remake docs/media/sap1.gif and .mp4 (needs ffmpeg)
npm run build      # typecheck + production build into dist/
```

How the code fits together: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

Pushes to `main` deploy to <https://flatbread-sim.github.io> through GitHub
Actions. In the repository settings, Pages → Source must be **GitHub Actions**.

## License

[PolyForm Noncommercial 1.0.0](LICENSE). Flatbread is free to use, copy and
change for personal, educational, research and other noncommercial purposes.
Commercial use needs permission from John Page.
