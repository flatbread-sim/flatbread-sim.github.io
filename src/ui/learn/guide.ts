/**
 * The getting-started guide: short pages, one idea each. "Try it" opens the
 * bench (optionally with a template) or the gate lab, so every page ends with
 * your hands on the thing it described.
 */
export interface GuidePage {
  id: string;
  title: string;
  /** Paragraphs. `**bold**` is the only markup. */
  body: string[];
  tryIt?: { label: string; template?: string; mode?: 'bench' | 'lab' };
}

export const GUIDE: GuidePage[] = [
  {
    id: 'board',
    title: 'The breadboard',
    body: [
      'A breadboard joins things without solder. Under the holes run metal **strips**. In the middle area, each column of five holes (a to e, and f to j) is one strip: anything plugged into the same five holes is connected.',
      'The groove down the middle, the **channel**, separates the two halves. A chip straddles it so each of its legs lands in its own strip, with four free holes beside it for wires.',
      'The long rows along the top and bottom edges are the **rails**: red + for +5 V, blue − for ground. Each rail is one long strip. Hover any hole to see everything joined to it.',
    ],
    tryIt: { label: 'Open a blank board', template: 'blank' },
  },
  {
    id: 'power',
    title: 'Power',
    body: [
      'Everything runs from the **duct-taped charger**: a USB wall block with its cable spliced and taped onto two leads. Red goes to a + rail, black to a − rail.',
      'Tap the charger to unplug it. Every chip goes dark and forgets what it held, exactly like a real bench. Plug it back in and they wake up from scratch. **Reset** in the top bar does the same in one click.',
      'A chip only works when its VCC pin is at +5 V and its GND pin is at ground. If you forget, the panel on the right tells you which chip has no power.',
    ],
    tryIt: { label: 'Try the LED and switch', template: 'led' },
  },
  {
    id: 'parts',
    title: 'Placing parts',
    body: [
      'Pick a part in the list on the left, then click the board to drop it. Chips snap across the channel; LEDs and resistors land with one leg in each strip you click. Tap a part to select it, and the panel on the right shows what it is and lets you change it.',
      'Every part gets a number (U1, U2 for chips, D1 for LEDs, R1 for resistors), always the lowest one free. Select a part and press Delete to remove it.',
      'LEDs have a direction: current flows from the anode (long leg) to the cathode. **Flip** in the panel turns one round.',
    ],
    tryIt: { label: 'Open a blank board', template: 'blank' },
  },
  {
    id: 'wiring',
    title: 'Wiring',
    body: [
      'Switch to **Wire** in the top bar (or press W), then click one hole and another to run a jumper between them. Pick the colour from the tray on the bench before you start. Colours do nothing electrically; they keep you sane.',
      'Three wire styles are in the top bar: Straight, Curved, and Spaghetti for the authentic mess. Drag either end of a selected wire to move it.',
      'With "wires follow parts" on in settings, moving a chip drags the wires plugged in beside its legs along with it.',
    ],
    tryIt: { label: 'Open a blank board', template: 'blank' },
  },
  {
    id: 'moving',
    title: 'Moving around',
    body: [
      'Drag empty space to pan. Pinch, or scroll, to zoom. Only things that are already selected can be dragged, so you never move a chip by accident while panning.',
      'Add more boards with **+ Board**, or eight long rails with **+ Rail strip**: each rail, 0 to 7, is one connection, handy as a data bus between boards or for extra power. Drag a board by its tab to move it; the buttons on the tab turn it, duplicate it with everything on it, or remove it.',
      'Undo and redo are in the top right, and Ctrl+Z works too.',
    ],
    tryIt: { label: 'Open the 4-bit counter', template: 'counter' },
  },
  {
    id: 'clock',
    title: 'The clock',
    body: [
      'The **clock module** makes a square wave, the heartbeat of anything that counts or remembers. Wire its jack to a chip\'s CLK pin.',
      'The top bar runs and pauses the clock and sets its speed. Paused, **Step** sends exactly one pulse, which is the best way to see what a circuit does on each edge.',
    ],
    tryIt: { label: 'Open Divide by two', template: 'div2' },
  },
  {
    id: 'inside',
    title: 'Seeing inside',
    body: [
      'Select a chip to see its pinout, live pin values and its insides. Most 74LS chips run as real gates, drawn from their datasheet logic diagrams, and the panel shows those gates with live values. Memories show a block diagram instead.',
      'Hover a hole or wire to light up everything joined to it, coloured by its level: green high, grey low, purple floating. A **floating** input is connected to nothing. TTL reads it as high but it is a bug waiting to happen, so it is flagged.',
    ],
    tryIt: { label: 'Open the gate tester', template: 'gates' },
  },
  {
    id: 'timing',
    title: 'Timing',
    body: [
      'The strip under the bench is a logic analyser. Select a wire or chip pin and choose **Add to timing** to watch it as a trace over time.',
      'Templates come with useful probes already added. Pause the clock and step it to watch edges ripple through the traces.',
    ],
    tryIt: { label: 'Open the clock divider chain', template: 'chain' },
  },
  {
    id: 'lab',
    title: 'The gate lab',
    body: [
      'The **Gate lab** tab is a separate canvas with bare gates: NOT, AND, OR, NAND, NOR, XOR. Build something, name its pins, and save it as a chip. It appears in the parts list and plugs into a breadboard like any 74LS chip.',
      'A custom chip is never a black box. Its gates run for real on the bench, and selecting it shows them working inside.',
    ],
    tryIt: { label: 'Open the gate lab', mode: 'lab' },
  },
  {
    id: 'saving',
    title: 'Saving and sharing',
    body: [
      'Your bench saves itself in this browser as you work. In the **☰ menu** you can save it to a file, open a file, or copy a **share link**.',
      'A share link carries the whole bench inside the link itself, compressed. Nothing is uploaded anywhere: whoever opens it gets an exact copy.',
    ],
  },
];
