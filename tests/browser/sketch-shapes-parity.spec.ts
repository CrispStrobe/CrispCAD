// SPDX-License-Identifier: BSD-3-Clause
// P55 interactive 2D sketcher parity: Rounded rectangle flyout tool and Polygon across-flats mode
// (both on a plane and on a 3D face), verified by mouse on `chromium` and by finger on `ipad`.
import { expect, test } from '@playwright/test';
import type { Page, TestInfo } from '@playwright/test';
import { addBlock, modelling, openModel, ready } from './modelling-helpers.js';

test.use({ actionTimeout: 12_000 });

const tools = (page: Page) => page.getByRole('toolbar', { name: 'Sketch', exact: true });
const field = (page: Page, name: string | RegExp) => page.locator('.sketch-live').getByRole('textbox', { name });
const panelOf = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const sketchOf = async (page: Page) =>
  JSON.parse((await page.locator('[data-sketch]').getAttribute('data-sketch')) ?? '{}') as {
    tool: string;
    curves: number;
    areas: number;
    open: number;
  };
const at = async (page: Page, x: number, y: number): Promise<[number, number]> => {
  const box = (await page.getByTestId('cad-canvas').boundingBox())!;
  return [box.x + x, box.y + y];
};
const room = async (page: Page, m: ReturnType<typeof modelling>) => {
  if (m.touch) for (const name of ['Objects', 'Properties']) await m.press(page.getByRole('button', { name, exact: true }));
};

test('rounded rectangle flyout draws an 8-curve filleted profile and extrudes to an exact solid', async ({ page }, info) => {
  test.setTimeout(240_000);
  await openModel(page, () => {});
  const m = modelling(page, info);
  await room(page, m);
  await m.press(page.getByRole('button', { name: 'Sketch', exact: true }));
  await expect(tools(page)).toBeVisible();

  // First press selects Rectangle; second press opens its flyout with Rounded rectangle.
  const rectBtn = tools(page).getByRole('button', { name: 'Rectangle (R)', exact: true });
  await m.press(rectBtn);
  await m.press(rectBtn);
  const roundedBtn = page.locator('.sketch-flyout').getByRole('button', { name: 'Rounded rectangle', exact: true });
  await expect(roundedBtn).toBeVisible();
  if (m.touch) {
    const box = (await roundedBtn.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  await m.press(roundedBtn);

  // Corner radius field is immediately visible before the first tap.
  await expect(field(page, /Corner radius/)).toBeVisible();
  const c = await m.centre();
  await m.tapAt({ x: c.x - 70, y: c.y + 45 });
  if (!m.touch) {
    await page.mouse.move(...(await at(page, c.x + 70, c.y - 45)));
    await field(page, /Width/).fill('24');
    await field(page, /Height/).fill('16');
    await field(page, /Corner radius/).fill('3');
    await field(page, /Corner radius/).press('Enter');
  } else {
    await m.tapAt({ x: c.x + 70, y: c.y - 45 });
  }
  await expect.poll(async () => await sketchOf(page)).toMatchObject({ curves: 8, areas: 1, open: 0 });

  await m.press(tools(page).getByRole('button', { name: 'Extrude (Enter)', exact: true }));
  const panel = panelOf(page, 'Extrude');
  await expect(panel).toHaveAttribute('data-phase', 'exact', { timeout: 90_000 });
  await m.press(panel.getByRole('button', { name: 'Apply' }));
  await expect(panel).toBeHidden({ timeout: 90_000 });
  await ready(page);
  const vol = await m.volume('Extrusion');
  if (!m.touch) {
    // 24 x 16 with r = 3, default extrusion depth 5 mm -> 5 * (384 - (4 - pi)*9)
    expect(vol).toBeCloseTo(5 * (24 * 16 - (4 - Math.PI) * 9), 2);
  } else {
    expect(vol).toBeGreaterThan(50);
  }
});

test('polygon across-flats mode cuts an exact hex nut pocket on a box face', async ({ page }, info) => {
  test.setTimeout(300_000);
  await openModel(page, session => {
    addBlock(session, [40, 30, 20]);
  });
  const m = modelling(page, info);
  await room(page, m);
  await m.tapAt(await m.centre());
  await m.goInside();
  const here = m.bar.getByRole('button', { name: 'Sketch here' });
  if (!(await here.isVisible())) {
    const top = (await m.faces()).sort((a, b) => a.y - b.y)[0];
    await m.tapAt(top);
  }
  await expect(here).toBeVisible({ timeout: 60_000 });
  await m.press(here);
  await expect(tools(page)).toBeVisible();

  await m.press(tools(page).getByRole('button', { name: 'Polygon', exact: true }));
  const flatToggle = page.locator('.sketch-live').getByRole('button', { name: 'Measure across flats', exact: true });
  await expect(flatToggle).toBeVisible();
  if (m.touch) {
    const box = (await flatToggle.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  await m.press(flatToggle);
  await expect(flatToggle).toHaveAttribute('aria-pressed', 'true');

  const c = await m.centre();
  await m.tapAt({ x: c.x, y: c.y });
  if (!m.touch) {
    await page.mouse.move(...(await at(page, c.x + 40, c.y)));
    const flatInput = field(page, /Across flats/);
    await expect(flatInput).toBeVisible();
    await flatInput.fill('7');
    await flatInput.press('Enter');
  } else {
    await m.tapAt({ x: c.x + 40, y: c.y });
  }
  await expect.poll(async () => await sketchOf(page)).toMatchObject({ curves: 7, areas: 1, open: 0 });

  await m.press(tools(page).getByRole('button', { name: 'Extrude or cut (Enter)', exact: true }));
  const panel = panelOf(page, 'Extrude or cut');
  await expect(panel).toHaveAttribute('data-phase', 'exact', { timeout: 90_000 });
  await m.canvas.focus();
  await page.keyboard.type('4');
  await page.keyboard.press('Enter');
  await expect(panel).toHaveAttribute('data-phase', 'exact', { timeout: 90_000 });
  await m.press(panel.getByRole('button', { name: 'Apply' }));
  await expect(panel).toBeHidden({ timeout: 90_000 });
  await ready(page);

  const cut = 24000 - (await m.volume('Cut in Block'));
  if (!m.touch) {
    // 7 mm across-flats hexagon cut 4 mm deep -> 4 * (sqrt(3)/2) * 49 = 169.74 mm³
    expect(cut).toBeCloseTo(4 * (Math.sqrt(3) / 2) * 49, 1);
  } else {
    expect(cut).toBeGreaterThan(5);
  }
});

test('slot from its middle flyout draws a symmetric 7-curve slot and extrudes to an exact solid', async ({ page }, info) => {
  test.setTimeout(240_000);
  await openModel(page, () => {});
  const m = modelling(page, info);
  await room(page, m);
  await m.press(page.getByRole('button', { name: 'Sketch', exact: true }));
  await expect(tools(page)).toBeVisible();

  // First press selects Slot; second press opens its flyout with Slot from its middle.
  const slotBtn = tools(page).getByRole('button', { name: 'Slot', exact: true });
  await m.press(slotBtn);
  await m.press(slotBtn);
  const centerSlotBtn = page.locator('.sketch-flyout').getByRole('button', { name: 'Slot from its middle', exact: true });
  await expect(centerSlotBtn).toBeVisible();
  if (m.touch) {
    const box = (await centerSlotBtn.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  await m.press(centerSlotBtn);

  const c = await m.centre();
  await m.tapAt({ x: c.x, y: c.y });
  const lengthInput = field(page, /Length/);
  await expect(lengthInput).toBeVisible();
  if (m.touch) {
    const box = (await lengthInput.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
  }

  if (!m.touch) {
    await page.mouse.move(...(await at(page, c.x + 60, c.y)));
    await lengthInput.fill('16');
    await lengthInput.press('Enter');
    const widthInput = field(page, /Width/);
    await expect(widthInput).toBeVisible();
    await page.mouse.move(...(await at(page, c.x, c.y - 30)));
    await widthInput.fill('6');
    await widthInput.press('Enter');
  } else {
    await m.tapAt({ x: c.x + 60, y: c.y });
    await expect(field(page, /Width/)).toBeVisible();
    await m.tapAt({ x: c.x, y: c.y - 30 });
  }
  await expect.poll(async () => await sketchOf(page)).toMatchObject({ curves: 7, areas: 1, open: 0 });

  await m.press(tools(page).getByRole('button', { name: 'Extrude (Enter)', exact: true }));
  const panel = panelOf(page, 'Extrude');
  await expect(panel).toHaveAttribute('data-phase', 'exact', { timeout: 90_000 });
  if (!m.touch) {
    await m.canvas.focus();
    await page.keyboard.type('5');
    await page.keyboard.press('Enter');
    await expect(panel).toHaveAttribute('data-phase', 'exact', { timeout: 90_000 });
  }
  await m.press(panel.getByRole('button', { name: 'Apply' }));
  await expect(panel).toBeHidden({ timeout: 90_000 });
  await ready(page);
  const vol = await m.volume('Extrusion');
  if (!m.touch) {
    // Center-to-center length 16 mm, width 6 mm (r = 3), extrusion depth 5 mm -> 5 * (16 * 6 + pi * 9)
    expect(vol).toBeCloseTo(5 * (16 * 6 + Math.PI * 9), 2);
  } else {
    expect(vol).toBeGreaterThan(50);
  }
});
