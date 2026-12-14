// SPDX-License-Identifier: BSD-3-Clause
import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { createCadSession } from '@brickwright/cad-core';
import { createGeometryKernel, type BodyMesh, type GeometryKernel } from '@brickwright/cad-geometry';

let kernel: GeometryKernel;
beforeAll(async () => { kernel = await createGeometryKernel({ wasmBinary: readFileSync('node_modules/manifold-3d/manifold.wasm') }); });
const box = (id: string, x: number, reference: boolean): BodyMesh => {
  const session = createCadSession(); session.addCode({ version: 1, language: 'brickwright-cad-script', source: `return move([${x},0,0],box(10,10,10));`, parameters: {} });
  return { ...kernel.evaluate(session.state.document).bodies[0], id, name: id, reference };
};

it('checks reference parts against solids only when asked, and never against each other', () => {
  const bodies = [box('case', 0, false), box('pin', 8, true), box('brick', 9, true)];
  expect(kernel.interference(bodies).interfering).toEqual([]);
  const hits = kernel.interference(bodies, { includeReferences: true });
  expect(hits.interfering.map(p => [p.a, p.b, Math.round(p.volumeMm3)])).toEqual([['case', 'pin', 200], ['case', 'brick', 100]]);
  expect(hits).not.toHaveProperty('skippedReferences');
});

it('names an open reference surface instead of ignoring or failing on it', () => {
  const open = box('sheet', 8, true);
  const hits = kernel.interference([box('case', 0, false), { ...open, indices: open.indices.slice(3) }, box('pin', 8, true)], { includeReferences: true });
  expect(hits.skippedReferences).toEqual(['sheet']);
  expect(hits.interfering.map(p => p.b)).toEqual(['pin']);
});
