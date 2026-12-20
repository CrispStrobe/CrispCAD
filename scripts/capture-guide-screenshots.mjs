#!/usr/bin/env node
// SPDX-License-Identifier: BSD-3-Clause
// Deterministic, reproducible screenshot generator for docs/guide/.
// Builds each scene programmatically with the real CrispCAD core + exact kernel,
// serves the built standalone app (dist/), drives the live GUI via Playwright's
// shared Chromium binary, and writes crisp PNGs to docs/guide/images/.
//
// Usage:
//   npm run build
//   npm run docs:screenshots
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import {
  createCadSession,
  createCommandRunner,
  createDocument,
  identityTransform,
  serializeDocument,
} from '@brickwright/cad-core';
import { createGeometryKernel } from '@brickwright/cad-geometry';
import { createExactBackend, exactKernelIdentity, runExactRequest } from '@brickwright/cad-exact';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT_DIR = path.join(ROOT, 'docs', 'guide', 'images');
const STORAGE_KEY = 'brickwright-cad:standalone:v1';

if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('Missing dist/index.html. Run `npm run build` first.');
  process.exit(1);
}
fs.mkdirSync(OUT_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      let filePath = path.join(DIST, cleanUrl === '/' ? 'index.html' : cleanUrl);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(DIST, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function buildScenes() {
  const mesh = await createGeometryKernel();
  const exact = await createExactBackend({ mesh });
  const host = { run: async (req) => runExactRequest(exact, req) };
  const make = () => {
    const session = createCadSession(undefined, { kernels: [exactKernelIdentity] });
    const runner = createCommandRunner(session, { exact: host });
    return { session, run: async (line) => runner.runAsync(line) };
  };

  // 1. Workspace overview: single housing box selected -> shows docked Body Quick-Action Bar
  const s1 = make();
  s1.session.add({ kind: 'box', size: [40, 30, 20] }, { name: 'Housing', transform: { ...identityTransform(), position: [0, 0, 10] } });

  // 2. Rounded body: exact fillet 3 mm on all edges
  const s2 = make();
  s2.session.add({ kind: 'box', size: [40, 30, 20] }, { name: 'Housing', transform: { ...identityTransform(), position: [0, 0, 10] } });
  await s2.run('fillet 3 Housing');

  // 3. Bevel and hollow: shell open at top + chamfer top edges
  const s3 = make();
  s3.session.add({ kind: 'box', size: [44, 32, 20] }, { name: 'Enclosure', transform: { ...identityTransform(), position: [0, 0, 10] } });
  await s3.run('shell 2.5 Enclosure --open top');
  const shelled = s3.session.state.document.nodes[s3.session.state.document.roots[0]].name;
  await s3.run(`chamfer 1 "${shelled}" --face bottom`);

  // 4. Multi-body combine: two overlapping solids selected -> Union / Subtract / Intersect bar
  const s4 = make();
  s4.session.add({ kind: 'box', size: [36, 26, 16] }, { name: 'Base', transform: { ...identityTransform(), position: [-6, 0, 8] } });
  s4.session.add({ kind: 'cylinder', radius: 11, height: 24, segments: 32 }, { name: 'Boss', transform: { ...identityTransform(), position: [10, 0, 12] } });

  // 5. Pattern and mirror: circular pattern of 6 mounting lugs
  const s5 = make();
  s5.session.add({ kind: 'box', size: [10, 6, 8] }, { name: 'Lug', transform: { ...identityTransform(), position: [20, 0, 4] } });
  await s5.run('pattern Lug circular z 6 sweep 360');

  // 6. Coons & curve-network surface thickened into a printable shell
  const s6 = make();
  await s6.run(
    'surface network '
    + '--u-line "0,0,0 40,0,0" --u-arc "0,15,0 20,15,7 40,15,0" --u-line "0,30,0 40,30,0" '
    + '--v-line "0,0,0 0,30,0" --v-arc "20,0,0 20,15,7 20,30,0" --v-line "40,0,0 40,30,0" --name Canopy'
  );
  await s6.run('surface thicken 2 Canopy');

  // 7. Code mode: parametric hub in CAD Script
  const s7 = { session: createCadSession({ ...createDocument('Parametric Hub'), version: 4 }, { kernels: [exactKernelIdentity] }) };
  s7.session.add(
    {
      kind: 'code',
      program: {
        language: 'brickwright-cad-script',
        version: 1,
        parameters: {},
        source: [
          'param outerR: mm = 20;',
          'param boreR: mm = 7;',
          'param height: mm = 10;',
          'let hub = cylinder(outerR, height, 48);',
          'let flange = move([0, 0, -height / 2 + 2 mm], cylinder(outerR + 5 mm, 4 mm, 48));',
          'return subtract(union(hub, flange), cylinder(boreR, height + 6 mm, 32));',
        ].join('\n'),
      },
    },
    { name: 'Parametric Hub', transform: { ...identityTransform(), position: [0, 0, 5] } },
  );

  return [
    { file: '01-workspace-overview.png', doc: serializeDocument(s1.session.state.document), selectAll: true },
    { file: '02-rounded-body.png', doc: serializeDocument(s2.session.state.document), selectAll: true },
    { file: '03-bevel-and-hollow.png', doc: serializeDocument(s3.session.state.document), selectAll: true },
    { file: '04-multi-body-combine.png', doc: serializeDocument(s4.session.state.document), selectAll: true },
    { file: '05-pattern-and-mirror.png', doc: serializeDocument(s5.session.state.document), selectAll: true },
    { file: '06-coons-and-network-surfaces.png', doc: serializeDocument(s6.session.state.document), selectAll: true },
    { file: '07-code-mode.png', doc: serializeDocument(s7.session.state.document), selectAll: true, openCode: true },
    { file: '08-terminal-and-cli.png', doc: serializeDocument(s2.session.state.document), openTerminal: true },
  ];
}

async function main() {
  console.log('Building deterministic guide scenes with exact kernel…');
  const scenes = await buildScenes();
  const { server, url } = await startStaticServer();
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 2,
      serviceWorkers: 'block',
    });
    const page = await context.newPage();
    page.on('pageerror', (err) => console.error('[pageerror]', err.message));
    for (const scene of scenes) {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120_000 });
      await page.evaluate(([key, value]) => {
        localStorage.clear();
        localStorage.setItem(key, value);
      }, [STORAGE_KEY, scene.doc]);
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 120_000 });
      await page.waitForFunction(
        () => document.querySelector('#cad-root')?.getAttribute('data-state') === 'ready',
        undefined,
        { timeout: 120_000 },
      );
      // Select bodies via the Objects tree checkboxes (pierces Shadow DOM cleanly)
      if (scene.selectAll) {
        const boxes = page.locator('#cad-root .tree input[type="checkbox"]');
        const count = await boxes.count();
        for (let i = 0; i < count; i++) {
          await boxes.nth(i).click();
        }
      }
      // Frame the model cleanly via the Fit button
      const fitBtn = page.locator('#cad-root button[aria-label*="Fit" i], #cad-root button[title*="Fit" i]').first();
      if (await fitBtn.isVisible().catch(() => false)) await fitBtn.click();
      if (scene.openCode) {
        const editBtn = page.getByRole('button', { name: 'Edit code' });
        if (await editBtn.isVisible().catch(() => false)) await editBtn.click();
      }
      if (scene.openTerminal) {
        const termBtn = page.getByRole('button', { name: 'Terminal', exact: true }).last();
        if (await termBtn.isVisible().catch(() => false)) await termBtn.click();
      }
      await page.waitForTimeout(600);
      const outPath = path.join(OUT_DIR, scene.file);
      await page.screenshot({ path: outPath });
      const sizeKb = (fs.statSync(outPath).size / 1024).toFixed(1);
      console.log(`Captured ${scene.file} (${sizeKb} KB)`);
    }
    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
  console.log(`PASS: generated ${scenes.length} guide screenshots in docs/guide/images/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
