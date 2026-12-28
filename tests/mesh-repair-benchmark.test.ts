// SPDX-License-Identifier: BSD-3-Clause
import {execFile} from 'node:child_process';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {promisify} from 'node:util';
import {expect, it} from 'vitest';
import {asciiSTL, cube} from './mesh-repair-fixtures.js';

const benchmark = (...args: string[]) => promisify(execFile)(
  process.execPath, [resolve('scripts/benchmark-mesh-repair.mjs'), ...args],
);

it('separates clean STL, injected defects, edge contacts and malformed files in the same run', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'repair-benchmark-'));
  try {
    await writeFile(join(folder, 'invalid.STL'), 'invalid');
    await writeFile(join(folder, 'edge-contact.stl'), asciiSTL([...cube(), ...cube(10, [10, 10, 0])]));
    await writeFile(join(folder, 'cube.stl'), asciiSTL(cube(10, [1, 2, -3])));
    await writeFile(join(folder, 'ignored.txt'), 'ignored');
    const {stdout} = await benchmark('--dir', folder, '--defects', '--slice', '--json', '-');
    const report = JSON.parse(stdout);
    const [original, missing, duplicate, flipped, touching, invalid] = report.cases;
    expect(report.source).toMatchObject({type: 'local', availableFiles: 3, selectedFiles: 3});
    expect(report.summary.statuses).toEqual({success: 4, 'stl-edge-touching': 1, error: 1});
    expect(report.synthetic).toEqual({eligibleFiles: 1});
    expect(report.summary.sliceStatuses).toEqual({generated: 4, skipped: 2});
    expect(report.process.peakRssKiB).toBeGreaterThan(0);
    expect(original).toMatchObject({file: 'cube.stl', variant: 'original', status: 'success',
      storedNormals: {missing: 12}, changes: [],
      geometry: {
        reference: {boundsMm: {min: [1, 2, -3], max: [11, 12, 7]}, volumeMm3: 1000},
        serialized: {drift: {maxBoundsDriftMm: 0, volumeDeltaMm3: 0},
          surfaceDeviation: {maxMm: 0, originalToRepaired: {samples: 84}, repairedToOriginal: {samples: 84}}},
      },
      reinspection: {idempotent: true, sameStlBytes: true, storedNormals: {missing: 0, opposed: 0}},
      slice: {status: 'generated', fitsBed: true, layers: 50},
    });
    expect(missing).toMatchObject({variant: 'missing-face', triangle: 0, before: {openEdges: 3},
      after: {openEdges: 0}, geometry: {reference: {volumeMm3: 1000}}, changes: [{kind: 'closed-opening'}]});
    expect(missing.geometry.serialized.drift.volumeDeltaMm3).toBeCloseTo(0);
    expect(missing.geometry.serialized.surfaceDeviation.maxMm).toBeCloseTo(0);
    expect(duplicate).toMatchObject({variant: 'duplicate-face', triangle: 0, before: {duplicateFaces: 2},
      after: {duplicateFaces: 0}, changes: [{kind: 'duplicate'}]});
    expect(flipped).toMatchObject({variant: 'flipped-face', triangle: 0, before: {flippedEdges: 3},
      after: {flippedEdges: 0}, changes: [{kind: 'turned-triangles'}]});
    expect(touching).toMatchObject({file: 'edge-contact.stl', status: 'stl-edge-touching', solid: true,
      geometry: {reference: {volumeMm3: null}, repaired: {volumeMm3: 2000}, serialized: {volumeMm3: null}},
      reinspection: {stats: {nonManifoldEdges: 1}, changes: [{kind: 'touching-edge'}],
        refused: [], idempotent: false, sameStlBytes: true},
      slice: {status: 'skipped'},
    });
    expect(invalid).toMatchObject({file: 'invalid.STL', status: 'error', error: {stage: 'read-stl'}});
  } finally { await rm(folder, {recursive: true, force: true}); }
});

it('takes a stable quick subset and publishes a new JSON file', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'repair-benchmark-quick-'));
  try {
    const mesh = asciiSTL(cube());
    for (const name of [7, 4, 2, 1, 0, 3, 5, 6]) await writeFile(join(folder, `${name}.stl`), mesh);
    await mkdir(join(folder, 'directory.stl'));
    const output = join(folder, 'report.json');
    const {stdout} = await benchmark('--dir', folder, '--quick', '--json', output);
    expect(stdout).toContain('6/8 files');
    const bytes = await readFile(output, 'utf8');
    const report = JSON.parse(bytes);
    expect(report.cases.map((row: {file: string}) => row.file)).toEqual(['0.stl', '1.stl', '2.stl', '4.stl', '5.stl', '7.stl']);
    expect(report.summary.statuses).toEqual({success: 6});
    await expect(benchmark('--dir', folder, '--quick', '--json', output)).rejects.toMatchObject({code: 1});
    expect(await readFile(output, 'utf8')).toBe(bytes);
  } finally { await rm(folder, {recursive: true, force: true}); }
});

it('separates a successful repair from a slice with no model extrusion', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'repair-thin-'));
  try {
    await writeFile(join(folder, 'sheet.stl'), asciiSTL(cube().map((n, i) => i % 3 === 1 ? n * 0.04 : n)));
    const {stdout} = await benchmark('--dir', folder, '--slice', '--json', '-');
    const report = JSON.parse(stdout);
    expect(report.summary.sliceStatuses).toEqual({empty: 1});
    expect(report.cases[0]).toMatchObject({status: 'success',
      slice: {status: 'empty', filamentMm: 0, lineWidthMm: 0.42, warnings: [expect.stringContaining('No model toolpaths')]}});
  } finally { await rm(folder, {recursive: true, force: true}); }
});
