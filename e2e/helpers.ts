import { expect, type Page } from '@playwright/test';

export interface SavedCircuit {
  boards: Array<{ id: string }>;
  parts: Array<{ id: string; type: string; pins: Record<string, string>; props?: Record<string, unknown> }>;
  wires: Array<{ id: string; a: string; b: string }>;
  info?: { title: string };
}

/** The bench as the app saved it to this browser. */
export const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('flatbread.circuit.v1') ?? 'null')) as Promise<SavedCircuit | null>;

export const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1000) < 820;

/** Open the ☰ menu and pick an item. */
export async function menu(page: Page, item: string) {
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByText(item, { exact: true }).click();
}

export async function loadTemplate(page: Page, title: string) {
  await menu(page, 'Templates…');
  await page.locator('.fb-tcard', { hasText: title }).first().click();
  await expect(page.locator('.fb-gallery')).toHaveCount(0);
}

/** Every wire end is a board hole or a jack of a part that is still there. */
export function danglingEnds(c: SavedCircuit) {
  const owners = new Set([...c.boards.map((b) => b.id), ...c.parts.map((p) => p.id)]);
  return c.wires.flatMap((w) => [w.a, w.b]).filter((h) => !owners.has(h.slice(0, h.indexOf('.'))));
}

/** Fresh start: empty storage before the app loads. */
export async function fresh(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator('svg.fb-canvas')).toBeVisible();
}
