import { writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { danglingEnds, fresh, isPhone, loadTemplate, menu, saved } from './helpers';

test.beforeEach(async ({ page }) => fresh(page));

test.describe('deletion', () => {
  test('deleting a module takes the wires on its jacks with it, and undo brings both back', async ({ page }) => {
    const before = (await saved(page)) ?? (await page.reload(), await saved(page));
    // The starter saves on its first edit; make one so storage holds the bench.
    await page.locator('[data-part="clk"]').click();
    await page.keyboard.press('Delete');
    const after = (await saved(page))!;
    expect(after.parts.some((p) => p.id === 'clk')).toBe(false);
    expect(after.wires.some((w) => w.a.startsWith('clk.') || w.b.startsWith('clk.'))).toBe(false);
    expect(danglingEnds(after)).toEqual([]);
    await page.keyboard.press('Control+z');
    const back = (await saved(page))!;
    expect(back.parts.some((p) => p.id === 'clk')).toBe(true);
    expect(back.wires.some((w) => w.a === 'clk.OUT' || w.b === 'clk.OUT')).toBe(true);
    if (before) expect(back.wires.length).toBe(before.wires.length);
  });

  test('the Delete key and the inspector Remove button leave the same bench', async ({ page }) => {
    test.skip(isPhone(page), 'keyboard delete is a desktop path');
    await page.locator('[data-part="u1"]').click();
    await page.keyboard.press('Delete');
    const byKey = (await saved(page))!;
    await page.keyboard.press('Control+z');
    await page.locator('[data-part="u1"]').click();
    await page.locator('.fb-inspector').getByRole('button', { name: 'Remove' }).click();
    const byButton = (await saved(page))!;
    expect(byButton.parts.map((p) => p.id)).toEqual(byKey.parts.map((p) => p.id));
    expect(byButton.wires.map((w) => w.id)).toEqual(byKey.wires.map((w) => w.id));
    expect(danglingEnds(byButton)).toEqual([]);
  });

  test('the charger cannot be deleted', async ({ page }) => {
    test.skip(isPhone(page), 'keyboard delete is a desktop path');
    await page.locator('svg.fb-canvas').getByText('USB', { exact: true }).first().click();
    await page.keyboard.press('Delete');
    await page.locator('[data-part="u1"]').click(); // any edit, so the bench is saved
    const c = await saved(page);
    if (c) expect(c.parts.some((p) => p.type === 'charger')).toBe(true);
  });
});

test.describe('modal focus', () => {
  test('the templates dialog takes focus, keeps Tab inside, and gives focus back on Escape', async ({ page }) => {
    await menu(page, 'Templates…');
    const dialog = page.getByRole('dialog', { name: 'Templates' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press(i % 7 === 6 ? 'Shift+Tab' : 'Tab');
      expect(await dialog.evaluate((d) => d.contains(document.activeElement)), `after Tab ${i}`).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Menu' })).toBeFocused();
  });

  test('the settings menu closes on Escape and returns focus to its button', async ({ page }) => {
    test.skip(isPhone(page), 'settings live in a sheet on phones');
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Settings' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Settings' })).toBeFocused();
  });
});

test.describe('import', () => {
  test('a saved bench file opens back into the same bench', async ({ page }, info) => {
    await loadTemplate(page, 'Register and bus');
    await page.getByRole('button', { name: 'Menu' }).click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save to file' }).click()]);
    const path = info.outputPath('bench.flatbread.json');
    await download.saveAs(path);
    await loadTemplate(page, 'SAP-1 computer');
    expect((await saved(page))!.info?.title).toBe('SAP-1 computer');
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.locator('.fb-menu-actions input[type=file]').setInputFiles(path);
    await expect.poll(async () => (await saved(page))?.info?.title).toBe('Register and bus');
  });

  test('a broken file is refused with a message and leaves the bench alone', async ({ page }, info) => {
    await loadTemplate(page, 'Register and bus');
    const before = (await saved(page))!;
    const path = info.outputPath('broken.json');
    writeFileSync(path, '{"this": "is not a bench"');
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.locator('.fb-menu-actions input[type=file]').setInputFiles(path);
    await expect(page.locator('.fb-menu-note')).toBeVisible();
    expect((await saved(page))!.parts.length).toBe(before.parts.length);
  });
});

test.describe('sharing', () => {
  test('a share link opens the same bench in a fresh browser', async ({ page, browser, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await loadTemplate(page, 'Register and bus');
    const mine = (await saved(page))!;
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Copy share link' }).click();
    await expect(page.locator('.fb-menu-note')).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText().catch(() => location.href));
    expect(link).toContain('#f=');
    const other = await browser.newContext();
    const theirs = await other.newPage();
    await theirs.goto(link);
    await expect.poll(async () => (await saved(theirs))?.info?.title).toBe('Register and bus');
    const got = (await saved(theirs))!;
    expect(got.parts.map((p) => [p.id, p.type])).toEqual(mine.parts.map((p) => [p.id, p.type]));
    expect(got.wires.length).toBe(mine.wires.length);
    await expect(theirs).not.toHaveURL(/#f=/); // the link is tidied away once opened
    await other.close();
  });

  test('a SAP-1 program link opens the SAP-1 with that program in RAM', async ({ page }) => {
    await page.goto('/#sap1=1e2f3e00000000000000000000000000');
    await page.reload();
    await expect.poll(async () => (await saved(page))?.info?.title).toBe('SAP-1 computer');
    const c = (await saved(page))!;
    const ram = ['u7', 'u8'].map((id) => String(c.parts.find((p) => p.id === id)?.props?.preload ?? '')).join(' ');
    expect(ram).toMatch(/^123|^efe| 123| efe/); // the bytes' nibbles, split over the two 189s
    await expect(page).not.toHaveURL(/#sap1=/);
  });

  test('a damaged share link says so and opens nothing', async ({ page }) => {
    await page.goto('/#b=not-a-real-bench');
    await page.reload(); // a hash change alone does not reload the app
    await expect(page.getByText(/share link didn.t open/i)).toBeVisible();
  });
});

test.describe('named saves', () => {
  test('save under a name, clear, and open it again from My benches', async ({ page }) => {
    await loadTemplate(page, 'Register and bus');
    const mine = (await saved(page))!;
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Save…' }).click();
    await page.getByLabel('Name for this save').fill('Bus practice');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await menu(page, 'Clear the bench');
    expect((await saved(page))!.parts.length).toBe(1);
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: /My benches/ }).click();
    const dialog = page.getByRole('dialog', { name: 'My benches' });
    await dialog.getByText('Bus practice').click();
    await expect(dialog).toHaveCount(0);
    expect((await saved(page))!.parts.map((p) => p.id)).toEqual(mine.parts.map((p) => p.id));
    // Opened from a save, the menu now offers to save back over it.
    await page.getByRole('button', { name: 'Menu' }).click();
    await expect(page.getByRole('button', { name: /Save “Bus practice”/ })).toBeVisible();
  });

  test('deleting a save can be undone', async ({ page }) => {
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Save…' }).click();
    await page.getByLabel('Name for this save').fill('Keep me');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: /My benches/ }).click();
    const dialog = page.getByRole('dialog', { name: 'My benches' });
    await dialog.getByRole('button', { name: 'Delete Keep me' }).click();
    await expect(dialog.getByText('Nothing saved yet')).toBeVisible();
    await dialog.getByRole('button', { name: 'Undo' }).click();
    await expect(dialog.getByText('Keep me')).toBeVisible();
  });
});

test.describe('persistence', () => {
  test('the bench, theme and lab draft survive a reload', async ({ page }) => {
    await loadTemplate(page, 'Register and bus');
    await page.evaluate(() => localStorage.setItem('flatbread.prefs.v1', JSON.stringify({ ...JSON.parse(localStorage.getItem('flatbread.prefs.v1') ?? '{}'), theme: 'slate' })));
    await page.getByRole('tab', { name: /lab/i }).click();
    if (isPhone(page)) await page.locator('.fb-toolrow').getByRole('button', { name: 'Parts' }).click();
    await page.locator('.fb-pal-item', { hasText: 'Full adder' }).first().click();
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'slate');
    expect((await saved(page))!.info?.title).toBe('Register and bus');
    const lab = await page.evaluate(() => JSON.parse(localStorage.getItem('flatbread.lab.v1') ?? 'null'));
    expect(lab?.draft?.elements?.length).toBeGreaterThan(0);
  });

  test('a corrupt save falls back to the starter bench instead of a blank page', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('flatbread.circuit.v1', '{not json'));
    await page.reload();
    await expect(page.locator('[data-part="u1"]')).toBeVisible();
  });
});

test.describe('pointer cancellation', () => {
  test('a cancelled drag puts the part back and records nothing', async ({ page }) => {
    test.skip(isPhone(page), 'mouse drag; the phone uses the same handler');
    const chip = page.locator('[data-part="u1"]');
    await chip.click(); // drag needs a selected part
    const start = (await saved(page)) ?? null;
    const box = (await chip.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 40, { steps: 6 });
    await page.locator('svg.fb-canvas').dispatchEvent('pointercancel', { pointerId: 1, pointerType: 'mouse', bubbles: true });
    await page.mouse.up();
    const after = await saved(page);
    if (start) expect(after!.parts.find((p) => p.id === 'u1')!.pins).toEqual(start.parts.find((p) => p.id === 'u1')!.pins);
    else expect(after).toBeNull(); // no edit was made, so nothing was saved
    await expect(page.getByRole('button', { name: 'Undo' }).first()).toBeDisabled();
  });

  test('a cancelled drag in the gate lab puts the gate back', async ({ page }) => {
    test.skip(isPhone(page), 'mouse drag; the phone uses the same handler');
    await page.getByRole('tab', { name: /lab/i }).click();
    const gate = page.locator('.fb-lab [data-el="g1"]');
    const box = (await gate.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 140, box.y + 90, { steps: 6 });
    await page.locator('.fb-lab svg').first().dispatchEvent('pointercancel', { pointerId: 1, pointerType: 'mouse', bubbles: true });
    await page.mouse.up();
    expect(await gate.boundingBox()).toEqual(box);
    await expect(page.locator('.fb-lab').getByRole('button', { name: 'Undo' })).toBeDisabled();
  });
});

test.describe('phone navigation', () => {
  test.beforeEach(({ page }) => test.skip(!isPhone(page), 'phone only'));

  test('the toolbar opens each sheet, the tabs switch between them, and close puts the bench back', async ({ page }) => {
    for (const name of ['Parts', 'Inspect', 'Timing']) {
      await page.locator('.fb-toolrow, .fb-phone-tools, nav').getByRole('button', { name, exact: true }).first().click();
      await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
    }
    await page.getByRole('tab', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('tab', { name: 'Settings', exact: true })).toHaveAttribute('aria-selected', 'true');
    await page.locator('.fb-sheet-close').click();
    await expect(page.locator('.fb-sheet')).toHaveCount(0);
    await expect(page.locator('.fb-ctray')).toBeVisible();
  });

  test('the menu reaches lessons and the lab, and both come back to the bench', async ({ page }) => {
    await menu(page, 'Lessons');
    await expect(page.getByText('First light').first()).toBeVisible();
    await page.getByRole('tab', { name: 'Bench' }).click();
    await expect(page.locator('svg.fb-canvas')).toBeVisible();
    await page.getByRole('tab', { name: 'Lab' }).click();
    await expect(page.locator('.fb-lab')).toBeVisible();
    await page.getByRole('tab', { name: 'Bench' }).click();
    await expect(page.locator('[data-part="u1"]')).toBeVisible();
  });

  test('Fit, + and − change the view and Fit brings the whole circuit back', async ({ page }) => {
    const vb = () => page.locator('svg.fb-canvas').getAttribute('viewBox');
    const fitted = await vb();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    expect(await vb()).not.toBe(fitted);
    await page.getByRole('button', { name: 'Zoom out' }).click();
    await page.locator('.fb-zoom .fit').click();
    expect(await vb()).toBe(fitted);
  });
});

test.describe('wire bending', () => {
  /** The screen point halfway along a wire's drawn path. */
  const middle = (page: import('@playwright/test').Page, id: string) =>
    page.evaluate((id) => {
      const path = document.querySelector(`[data-wire="${id}"] path`) as SVGPathElement;
      const p = path.getPointAtLength(path.getTotalLength() / 2);
      const m = path.getScreenCTM()!;
      return { x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f, d: path.getAttribute('d') };
    }, id);

  test('a selected curved wire drags out of the way with its ends in place, and a double tap puts it back', async ({ page }) => {
    test.skip(isPhone(page), 'mouse drag; the phone uses the same code path');
    await fresh(page);
    await loadTemplate(page, 'Register and bus');
    const before = (await saved(page))!;
    // a longish wire between two board holes
    const w = before.wires.filter((x) => !x.a.includes('.OUT') && !x.b.includes('.OUT')).at(-1)!;
    const m = await middle(page, w.id);
    await page.mouse.click(m.x, m.y);
    await page.mouse.move(m.x, m.y);
    await page.mouse.down();
    await page.mouse.move(m.x + 20, m.y + 30, { steps: 4 });
    await page.mouse.move(m.x + 40, m.y + 60, { steps: 4 });
    await page.mouse.up();
    const after = (await saved(page))!.wires.find((x) => x.id === w.id) as { a: string; b: string; bend?: { x: number; y: number } };
    expect(after.a).toBe(w.a);
    expect(after.b).toBe(w.b);
    expect(after.bend).toBeTruthy();
    expect((await middle(page, w.id)).d).not.toBe(m.d);
    // double tap: back to the shape it had
    const m2 = await middle(page, w.id);
    await page.mouse.dblclick(m2.x, m2.y);
    await expect.poll(async () => ((await saved(page))!.wires.find((x) => x.id === w.id) as { bend?: unknown }).bend).toBeUndefined();
    expect((await middle(page, w.id)).d).toBe(m.d);
  });
});

test.describe('wire ends', () => {
  /** Where one end (or the middle) of a wire sits on the screen. */
  const endAt = (page: Page, id: string, end: 'a' | 'b' | 'mid') =>
    page.evaluate(([id, end]) => {
      const path = document.querySelector(`[data-wire="${id}"] path`) as SVGPathElement;
      const p = path.getPointAtLength(end === 'a' ? 0 : end === 'mid' ? path.getTotalLength() / 2 : path.getTotalLength());
      const m = path.getScreenCTM()!;
      return { x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f };
    }, [id, end] as const);

  /** Screen pixels per bench unit (holes are 14 units apart). */
  const scale = (page: Page) => page.evaluate(() => (document.querySelector('svg.fb-canvas') as SVGSVGElement).getScreenCTM()!.a);

  for (const kind of ['signal', 'power'] as const) {
    test(`a selected ${kind} wire's end can be picked up and moved to another hole`, async ({ page }) => {
      test.skip(isPhone(page), 'mouse drag; the phone uses the same code path');
      await fresh(page);
      await loadTemplate(page, 'Register and bus');
      const before = (await saved(page))!;
      const onRail = (h: string) => /\.[TB][+-]/.test(h);
      // A power wire runs from a rail to a board hole; a signal wire from hole to hole. Take one that
      // nothing else covers at its middle, so a click there selects it.
      const candidates = before.wires.filter((x) => /^b1\.[a-j]\d+$/.test(x.a) && (kind === 'power') === onRail(x.b));
      let w: (typeof candidates)[number] | undefined;
      for (const c of candidates) {
        const m = await endAt(page, c.id, 'mid');
        const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-wire]')?.getAttribute('data-wire'), [m.x, m.y]);
        if (top === c.id) {
          w = c;
          break;
        }
      }
      expect(w).toBeTruthy();
      const m = await endAt(page, w!.id, 'mid');
      await page.mouse.click(m.x, m.y);
      // Drag the end along its row to the nearest free hole.
      const used = new Set([...before.parts.flatMap((p) => Object.values(p.pins)), ...before.wires.flatMap((x) => [x.a, x.b])]);
      const [, row, col] = /^b1\.([a-j])(\d+)$/.exec(w!.a)!;
      const k = [2, -2, 3, -3, 4, -4, 5, -5].find((d) => +col + d >= 1 && +col + d <= 50 && !used.has(`b1.${row}${+col + d}`))!;
      const pitch = 14 * (await scale(page));
      const at = await endAt(page, w!.id, 'a');
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await page.mouse.move(at.x + (k * pitch) / 2, at.y, { steps: 3 });
      await page.mouse.move(at.x + k * pitch, at.y, { steps: 3 });
      await page.mouse.up();
      const after = (await saved(page))!.wires.find((x) => x.id === w!.id)!;
      expect(after).toMatchObject({ a: `b1.${row}${+col + k}`, b: w!.b });
    });
  }
});

test.describe('timing probes', () => {
  test('a new bench starts with its own probes, never the old bench’s', async ({ page }) => {
    await fresh(page);
    const labels = () => page.locator('.fb-trace-label').allTextContents();
    await loadTemplate(page, 'SAP-1');
    if (isPhone(page)) return; // the timing strip is a sheet on phones; the store logic is the same
    expect(await labels()).toEqual(['CLK', 'T0', 'T1', 'T2', 'HLT']);
    // A reload keeps the bench's own probes, not the starter bench's.
    await page.reload();
    await expect(page.locator('svg.fb-canvas')).toBeVisible();
    expect(await labels()).toEqual(['CLK', 'T0', 'T1', 'T2', 'HLT']);
    await expect(page.locator('.fb-trace-label').first()).toBeVisible();
    await menu(page, 'Clear the bench');
    expect(await labels()).toEqual([]);
    await loadTemplate(page, 'SAP-1');
    await loadTemplate(page, 'Blank bench');
    expect(await labels()).toEqual([]);
  });
});

test.describe('touch taps', () => {
  test.beforeEach(({ page }) => test.skip(!isPhone(page), 'phone only'));

  test('a tapped hole stays lit after the finger lifts, and a wire start stays ringed', async ({ page, context }) => {
    const cdp = await context.newCDPSession(page);
    const tap = async (x: number, y: number) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const lit = () => page.locator('.fb-net circle').count();
    const bb = (await page.locator('svg.fb-canvas').boundingBox())!;
    const x = bb.x + bb.width * 0.3;
    const y = bb.y + bb.height * 0.45;
    await tap(x, y);
    await expect.poll(lit).toBeGreaterThan(0);
    await page.waitForTimeout(300);
    expect(await lit()).toBeGreaterThan(0);
    await tap(x, y);
    await expect.poll(lit).toBe(0);
    await page.keyboard.press('w');
    await tap(x, y);
    await page.waitForTimeout(300);
    await expect(page.locator('[data-pending] circle')).toHaveCount(1);
    expect(await lit()).toBeGreaterThan(0);
  });
});
