// SPDX-License-Identifier: BSD-3-Clause
// P43a–P43e browser coverage: Diagnose DOF, Mass & inertia override, Collision proxy,
// Spring & actuator, Ignore jointed collisions, and Joint telemetry sparkline on chromium + ipad.
import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';
import { createCadSession, defaultPartPhysics, serializeDocument } from '@brickwright/cad-core';

const STORAGE = 'brickwright-cad:standalone:v1';

function seedMechanism() {
  const s = createCadSession();
  const base = s.add({ kind: 'box', size: [30, 30, 10] }, { name: 'Base' });
  s.update(base, { physics: { ...defaultPartPhysics(), motion: 'static' } });
  const arm = s.add(
    { kind: 'box', size: [40, 10, 10] },
    { name: 'Arm', transform: { position: [20, 0, 12], rotation: [0, 0, 0], scale: [1, 1, 1] } },
  );
  s.addJoint('hinge', base, arm, [0, 0, 12], [0, 0, 1]);
  return serializeDocument(s.state.document);
}

test('MBD workflow (P43a–P43e): Diagnose DOF, mass override, collision proxy, spring/actuator, and joint telemetry', async ({ page }, info) => {
  test.setTimeout(120_000);
  const touch = !!info.project.use.hasTouch;
  const press = async (target: Locator) => (touch ? target.tap() : target.click());

  await page.addInitScript(
    ([key, value]) => {
      if (!sessionStorage.getItem('seeded-mbd')) {
        localStorage.setItem(key, value);
        sessionStorage.setItem('seeded-mbd', '1');
      }
    },
    [STORAGE, seedMechanism()] as const,
  );
  await page.goto('/');
  const root = page.locator('#cad-root');
  await expect(root).toHaveAttribute('data-state', 'ready', { timeout: 120_000 });

  // P43a: Open Assembly panel via Command palette -> Mechanism tab -> Diagnose DOF (>= 44 px).
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  const cmdPaletteBtn = page.getByRole('button', { name: 'Command palette', exact: true });
  if (await cmdPaletteBtn.isVisible()) {
    await press(cmdPaletteBtn);
  } else {
    await press(page.getByLabel('More tools', { exact: true }));
    await press(cmdPaletteBtn);
  }
  await palette.getByRole('combobox', { name: 'Search CAD commands' }).fill('groups');
  await press(palette.getByRole('option', { name: 'Assembly', exact: true }));
  const assemblyDialog = page.getByRole('dialog', { name: 'Assembly' });
  await expect(assemblyDialog).toBeVisible();
  await press(assemblyDialog.getByRole('tab', { name: 'Mechanism' }));
  const diagBtn = assemblyDialog.getByRole('button', { name: 'Diagnose DOF', exact: true });
  await expect(diagBtn).toBeVisible();
  const diagBox = await diagBtn.boundingBox();
  expect(diagBox!.height).toBeGreaterThanOrEqual(44);
  await press(diagBtn);
  await expect(assemblyDialog).toContainText(/DOF/i);
  await press(assemblyDialog.getByRole('button', { name: 'Close', exact: true }));
  await expect(assemblyDialog).toBeHidden();

  // P43b & P43d: Select Arm -> Physics material -> Collision proxy + Mass & inertia override.
  const openInspector = page.getByRole('button', { name: 'Inspector', exact: true });
  if (await openInspector.isVisible()) await press(openInspector);
  await press(page.getByRole('button', { name: /Arm/ }).first());
  const physicsSummary = page.locator('details.physics-settings > summary');
  await expect(physicsSummary).toBeVisible();
  await press(physicsSummary);

  const proxySelect = page.getByLabel('Collision proxy', { exact: true });
  await expect(proxySelect).toBeVisible();
  await proxySelect.selectOption('box');

  // Re-open Physics material after session.update re-renders the inspector.
  await press(page.locator('details.physics-settings > summary'));
  await expect(page.getByLabel('Collision proxy', { exact: true })).toHaveValue('box');
  const massSummary = page.locator('details.mass-override-settings > summary');
  await press(massSummary);
  await page.getByLabel('Mass override (kg)', { exact: true }).fill('0.5');
  const applyMassBtn = page.getByRole('button', { name: 'Apply mass override', exact: true });
  expect((await applyMassBtn.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await press(applyMassBtn);

  await press(page.locator('details.physics-settings > summary'));
  const resetMassBtn = page.getByRole('button', { name: 'Reset to geometry', exact: true });
  await expect(resetMassBtn).toBeEnabled();
  expect((await resetMassBtn.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await press(resetMassBtn);
  await press(page.locator('details.physics-settings > summary'));
  await press(page.locator('details.mass-override-settings > summary'));
  await expect(page.getByRole('button', { name: 'Reset to geometry', exact: true })).toBeDisabled();

  // P43c, P43d & P43e: Open Simulate -> World settings, Spring & actuator, Joint telemetry.
  const simButton = page.getByRole('button', { name: 'Simulate', exact: true });
  if (await simButton.isVisible()) {
    await press(simButton);
  } else {
    await press(page.getByLabel('More tools', { exact: true }));
    await press(page.getByRole('button', { name: 'Simulate', exact: true }));
  }
  const simPanel = page.locator('section.simulation-panel');
  await expect(simPanel).toBeVisible();

  await press(simPanel.locator('summary', { hasText: 'World settings' }));
  const ignoreJointed = simPanel.getByLabel('Ignore collisions between jointed bodies');
  await expect(ignoreJointed).toBeVisible();
  const excludePairBtn = simPanel.getByRole('button', { name: 'Exclude selected pair from collision', exact: true });
  expect((await excludePairBtn.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await press(simPanel.locator('summary', { hasText: 'Connectors' }));
  await press(simPanel.locator('summary', { hasText: 'Spring & actuator' }));
  await simPanel.getByLabel('Stiffness (N·m/rad)', { exact: true }).fill('0.05');
  await simPanel.getByLabel('Damping (N·m·s/rad)', { exact: true }).fill('0.008');
  await simPanel.getByLabel('Rest angle (degrees)', { exact: true }).fill('45');
  const applySpringBtn = simPanel.getByRole('button', { name: 'Apply spring', exact: true });
  expect((await applySpringBtn.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await press(applySpringBtn);

  // P43e: Joint telemetry SVG and Export joint CSV button (>= 44 px).
  await press(simPanel.locator('summary', { hasText: 'Joint telemetry' }));
  await expect(simPanel.getByRole('img', { name: 'Joint telemetry' })).toBeVisible();
  const exportJointCsv = simPanel.getByRole('button', { name: 'Export joint CSV', exact: true });
  expect((await exportJointCsv.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await press(simPanel.getByRole('button', { name: 'Close simulation', exact: true }));
  await expect(simPanel).toBeHidden();
});
