// SPDX-License-Identifier: BSD-3-Clause
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';
import { createCadSession, createDocument, serializeDocument } from '@brickwright/cad-core';
import { reveal } from './panels.js';

test('a WebGL startup failure preserves a valid autosave and Retry opens it', async ({ page, hasTouch }) => {
  test.setTimeout(150_000);
  const title = 'Saved workshop';
  const bodyName = 'Saved fixture';
  const session = createCadSession(createDocument(title));
  session.add({ kind: 'box', size: [23, 17, 8] }, { name: bodyName });
  const storageKey = 'brickwright-cad:standalone:v1';
  const raw = serializeDocument(session.state.document) + '\n';

  await page.addInitScript(({ storageKey, raw }) => {
    const seeded = 'cad-startup-recovery-test-seeded';
    if (window !== window.top || sessionStorage.getItem(seeded)) return;
    sessionStorage.setItem(seeded, 'true');
    localStorage.setItem(storageKey, raw);
    // Retry reloads this page. Keep the original autosave and allow WebGL on that load.
    const getContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value(this: HTMLCanvasElement, type: string, ...args: unknown[]) {
        return type === 'webgl2' ? null : Reflect.apply(getContext, this, [type, ...args]);
      },
    });
  }, { storageKey, raw });

  const press = (control: Locator) => hasTouch ? control.tap() : control.click();
  const saved = () => page.evaluate(key => localStorage.getItem(key), storageKey);
  const root = page.locator('#cad-root');

  await page.goto('/');
  await expect(root).toHaveAttribute('data-state', 'recovery');
  await expect(root.getByRole('heading', { name: 'The 3D editor could not start', exact: true })).toBeVisible();
  const backup = root.getByRole('button', { name: 'Download saved data', exact: true });
  const retry = root.getByRole('button', { name: 'Retry', exact: true });
  await expect(backup).toBeVisible();
  await expect(retry).toBeVisible();
  await expect(root.getByRole('button', { name: 'Start fresh', exact: true, includeHidden: true })).toHaveCount(0);
  expect(await saved()).toBe(raw);

  const [download] = await Promise.all([page.waitForEvent('download'), press(backup)]);
  expect(download.suggestedFilename()).toBe('brickwright-cad-recovery.json');
  expect(await readFile(await download.path())).toEqual(Buffer.from(raw, 'utf8'));
  expect(await saved()).toBe(raw);

  await press(retry);
  await expect(root).toHaveAttribute('data-state', 'ready', { timeout: 90_000 });
  await expect(root.getByTestId('cad-canvas')).toBeVisible();
  const body = root.getByTestId('object-name').filter({ hasText: bodyName });
  await reveal(page, body, 'Objects');
  await expect(body).toHaveText(bodyName);
  expect(JSON.parse((await saved())!)).toEqual(JSON.parse(raw));
});
