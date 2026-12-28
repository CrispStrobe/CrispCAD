// SPDX-License-Identifier: BSD-3-Clause
import {createHash} from 'node:crypto';
import {constants} from 'node:fs';
import {open, readdir, readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';

const CORPUS = fileURLToPath(new URL('../library/meshes/ldraw/', import.meta.url));
const QUICK_COUNT = 6;
const MAX_STL_BYTES = 16 * 1024 * 1024;
const MODES = ['conservative', 'standard', 'aggressive'];
const DEFECTS = ['missing-face', 'duplicate-face', 'flipped-face'];
const SLICE_SETTINGS = {layerHeightMm: 0.2, firstLayerHeightMm: 0.2, skirtLoops: 0, brimMm: 0};
const USAGE = 'node scripts/benchmark-mesh-repair.mjs [--dir PATH] [--quick] [--defects] [--slice] [--mode conservative|standard|aggressive] [--json PATH.json|-]';
const errorMessage = error => error instanceof Error ? error.message : String(error);

export function parseArguments(args) {
  const {values} = parseArgs({args, options: {
    dir: {type: 'string'},
    quick: {type: 'boolean'},
    defects: {type: 'boolean'},
    slice: {type: 'boolean'},
    mode: {type: 'string', default: 'standard'},
    json: {type: 'string'},
    help: {type: 'boolean', short: 'h'},
  }});
  if (values.dir === '') throw new Error('Supply a local STL directory.');
  if (!MODES.includes(values.mode)) throw new Error('Choose conservative, standard or aggressive repair.');
  if (values.json !== undefined && values.json !== '-' && !/\.json$/i.test(values.json)) {
    throw new Error('Choose a new .json report path or use - for stdout.');
  }
  return values;
}

async function corpusFiles(directory) {
  const entries = await readdir(directory, {withFileTypes: true});
  return entries.filter(entry => entry.isFile() && /\.stl$/i.test(entry.name)).map(entry => entry.name).sort();
}

async function readStlSnapshot(path) {
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > MAX_STL_BYTES) throw new Error('Expected a regular STL file of at most 16 MiB.');
    const buffer = Buffer.alloc(info.size + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const {bytesRead} = await handle.read(buffer, offset, buffer.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset !== info.size) throw new Error('File size changed during the benchmark read.');
    return buffer.subarray(0, offset);
  } finally {
    await handle.close();
  }
}

function bounds({positions, indices}) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const vertex of indices) {
    for (let axis = 0; axis < 3; axis++) {
      const point = positions[vertex * 3 + axis];
      min[axis] = Math.min(min[axis], point);
      max[axis] = Math.max(max[axis], point);
    }
  }
  return {min, max};
}

function drift(reference, output) {
  const minDeltaMm = output.boundsMm.min.map((value, axis) => value - reference.boundsMm.min[axis]);
  const maxDeltaMm = output.boundsMm.max.map((value, axis) => value - reference.boundsMm.max[axis]);
  const volumeDeltaMm3 = reference.volumeMm3 === null || output.volumeMm3 === null
    ? null : output.volumeMm3 - reference.volumeMm3;
  return {minDeltaMm, maxDeltaMm, maxBoundsDriftMm: Math.max(...[...minDeltaMm, ...maxDeltaMm].map(Math.abs)),
    volumeDeltaMm3, volumeDriftFraction: volumeDeltaMm3 === null ? null : volumeDeltaMm3 / reference.volumeMm3};
}

// The source's signed triangle sum may double count overlaps or fill a sealed void.
function sourceVolume(review) {
  return review.before.closed && !review.refused.length
    && !review.changes.some(change => ['merged-shells', 'resolved-self-crossing', 'turned-shell'].includes(change.kind))
    ? review.before.volumeMm3 : null;
}

function largestFace({positions, indices}) {
  let best = -1, largest = 0;
  for (let offset = 0; offset < indices.length; offset += 3) {
    const points = indices.slice(offset, offset + 3).map(vertex => positions.slice(vertex * 3, vertex * 3 + 3));
    const [a, b, c] = points;
    const [x, y, z] = b.map((coordinate, axis) => coordinate - a[axis]);
    const [u, v, w] = c.map((coordinate, axis) => coordinate - a[axis]);
    const twiceArea = Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u);
    if (twiceArea > largest) {
      largest = twiceArea;
      best = offset;
    }
  }
  return best;
}

function injectDefect(mesh, variant, offset) {
  const indices = [...mesh.indices];
  if (variant === 'missing-face') indices.splice(offset, 3);
  if (variant === 'duplicate-face') indices.push(...indices.slice(offset, offset + 3));
  if (variant === 'flipped-face') [indices[offset + 1], indices[offset + 2]] = [indices[offset + 2], indices[offset + 1]];
  return {positions: mesh.positions, indices};
}

function memorySnapshot() {
  const {rss, heapUsed, external} = process.memoryUsage();
  return {rss, heapUsed, external};
}

function bodyOf(mesh) {
  return {positions: new Float32Array(mesh.positions), indices: new Uint32Array(mesh.indices)};
}

function sliceResult(saved, stats, context) {
  const start = performance.now();
  try {
    const welded = context.weldMesh(saved);
    const body = {...bodyOf({positions: welded.vertices, indices: welded.triangles}), id: 'benchmark', name: 'Benchmark mesh',
      color: '#808080', volume: stats.volumeMm3, bounds: bounds(saved)};
    const sliced = context.kernel.sliceForPrint([body], SLICE_SETTINGS);
    return {status: sliced.stats.layers > 0 && sliced.stats.filamentMm > 0 ? 'generated' : 'empty',
      elapsedMs: performance.now() - start, layers: sliced.stats.layers, filamentMm: sliced.stats.filamentMm,
      fitsBed: sliced.stats.fitsBed, warnings: sliced.warnings};
  } catch (error) {
    if (error instanceof context.EmptyModelSliceError) {
      return {status: 'empty', elapsedMs: performance.now() - start, layers: error.layerCount,
        lineWidthMm: error.lineWidthMm, filamentMm: 0, warnings: [error.message]};
    }
    return {status: 'error', elapsedMs: performance.now() - start, error: errorMessage(error)};
  }
}

function runCase(input, caseInfo, context, cleanSource = input, cleanVolume) {
  const start = performance.now(), memoryBefore = memorySnapshot();
  const result = {...caseInfo, status: 'error', storedNormals: input.storedNormals ?? null,
    inputBoundsMm: bounds(input), slice: context.weldMesh ? {status: 'skipped'} : null};
  let stage = 'repair';
  try {
    const repairStarted = performance.now();
    const {positions, indices, ...review} = context.repairMesh(input.positions, input.indices, context.repairOptions);
    result.repairMs = performance.now() - repairStarted;
    Object.assign(result, review);
    const repaired = {positions, indices};
    const reference = {boundsMm: bounds(cleanSource), volumeMm3: cleanVolume ?? sourceVolume(review)};
    const repairedGeometry = {boundsMm: bounds(repaired), volumeMm3: review.solid && !review.refused.length ? review.after.volumeMm3 : null};
    result.geometry = {reference, repaired: {...repairedGeometry, drift: drift(reference, repairedGeometry)}, serialized: null};
    if (!review.solid || review.refused.length) {
      result.status = 'repair-refused';
      return result;
    }

    stage = 'stl-reinspection';
    const reinspectionStarted = performance.now();
    const bytes = context.exportSTL([bodyOf(repaired)]);
    const saved = context.readSTLForRepair(bytes);
    const check = context.repairMesh(saved.positions, saved.indices, context.repairOptions);
    const sameStlBytes = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      .equals(context.exportSTL([bodyOf(check)]));
    const normalsValid = !saved.storedNormals.opposed && !saved.storedNormals.missing;
    const idempotent = check.before.closed && check.changes.length === 0 && check.refused.length === 0 && normalsValid && sameStlBytes;
    const stlEdgeTouching = !check.before.closed && check.before.nonManifoldEdges > 0
      && check.solid && check.changes.length > 0 && check.changes.every(change => change.kind === 'touching-edge')
      && check.refused.length === 0 && normalsValid && sameStlBytes;
    result.reinspectionMs = performance.now() - reinspectionStarted;
    result.reinspection = {stats: check.before, storedNormals: saved.storedNormals, changes: check.changes,
      refused: check.refused, idempotent, sameStlBytes};
    result.status = idempotent ? 'success' : stlEdgeTouching ? 'stl-edge-touching' : 'stl-reinspection-failed';

    const output = {boundsMm: bounds(saved), volumeMm3: idempotent ? check.before.volumeMm3 : null};
    result.geometry.serialized = {...output, drift: drift(reference, output)};
    stage = 'surface-deviation';
    const deviationStarted = performance.now();
    result.geometry.serialized.surfaceDeviation = context.measureMeshDeviation(cleanSource, saved);
    result.deviationMs = performance.now() - deviationStarted;
    if (idempotent && context.weldMesh) result.slice = sliceResult(saved, check.before, context);
    return result;
  } catch (error) {
    result.status = 'error';
    result.error = {stage, message: errorMessage(error)};
    return result;
  } finally {
    result.elapsedMs = performance.now() - start;
    result.memoryBytes = {before: memoryBefore, after: memorySnapshot()};
  }
}

function summarize(cases) {
  const statuses = {}, sliceStatuses = {};
  const worst = {boundsDriftMm: null, absoluteVolumeDriftMm3: null, surfaceDeviationMm: null};
  for (const result of cases) {
    statuses[result.status] = (statuses[result.status] ?? 0) + 1;
    if (result.slice) sliceStatuses[result.slice.status] = (sliceStatuses[result.slice.status] ?? 0) + 1;
    const output = result.geometry?.serialized;
    const volumeDelta = output?.drift.volumeDeltaMm3;
    const values = {boundsDriftMm: output?.drift.maxBoundsDriftMm,
      absoluteVolumeDriftMm3: volumeDelta == null ? null : Math.abs(volumeDelta),
      surfaceDeviationMm: output?.surfaceDeviation?.maxMm};
    for (const [key, value] of Object.entries(values)) {
      if (value != null) worst[key] = Math.max(worst[key] ?? 0, value);
    }
  }
  const elapsed = cases.map(result => result.repairMs).filter(Number.isFinite).sort((a, b) => a - b);
  const nearestRank = fraction => elapsed.length ? elapsed[Math.ceil(fraction * elapsed.length) - 1] : null;
  return {cases: cases.length, statuses, sliceStatuses, worstSerialized: worst,
    repairMs: {p50: nearestRank(0.5), p95: nearestRank(0.95), max: nearestRank(1)}};
}

export async function runBenchmark(options = {}) {
  const start = performance.now();
  const directory = options.dir ? resolve(options.dir) : CORPUS;
  const available = await corpusFiles(directory);
  if (!available.length) throw new Error('No regular STL files found in the selected directory.');
  const availableCount = available.length;
  const files = options.quick && availableCount > QUICK_COUNT
    ? Array.from({length: QUICK_COUNT}, (_, i) => available[Math.floor(i * (availableCount - 1) / (QUICK_COUNT - 1))])
    : available;
  const geometry = await import('@brickwright/cad-geometry');
  const kernel = await geometry.createGeometryKernel({wasmBinary: await readFile(new URL(import.meta.resolve('manifold-3d/manifold.wasm')))});
  const weldMesh = options.slice ? (await import('../packages/geometry/dist/analysis/mesh-topology.js')).weldMesh : undefined;
  const mode = options.mode ?? 'standard', cases = [];
  const context = {...geometry, kernel, weldMesh, repairOptions: {mode, union: shells => kernel.unionShells(shells)}};
  let eligibleDefectFiles = 0;
  for (const file of files) {
    const loadStarted = performance.now();
    let input, sourceSha256;
    try {
      const bytes = await readStlSnapshot(join(directory, file));
      sourceSha256 = createHash('sha256').update(bytes).digest('hex');
      input = geometry.readSTLForRepair(bytes);
    } catch (error) {
      cases.push({file, variant: 'original', status: 'error', loadMs: performance.now() - loadStarted,
        error: {stage: 'read-stl', message: errorMessage(error)}, slice: options.slice ? {status: 'skipped'} : null});
      continue;
    }
    const original = runCase(input, {file, variant: 'original', sourceSha256, loadMs: performance.now() - loadStarted}, context);
    cases.push(original);
    if (!options.defects || original.status !== 'success' || original.changes.length !== 0) continue;
    const offset = largestFace(input);
    if (offset < 0) continue;
    eligibleDefectFiles++;
    for (const variant of DEFECTS) {
      cases.push(runCase(injectDefect(input, variant, offset), {file, variant, triangle: offset / 3},
        context, input, original.geometry.reference.volumeMm3));
    }
  }
  return {version: 1, units: 'mm', mode, elapsedMs: performance.now() - start,
    source: {type: options.dir ? 'local' : 'ldraw', availableFiles: availableCount, selectedFiles: files.length, quick: !!options.quick},
    synthetic: options.defects ? {eligibleFiles: eligibleDefectFiles} : null,
    slice: options.slice ? {engine: 'built-in-fdm', settings: SLICE_SETTINGS} : null,
    process: {node: process.version, platform: process.platform, arch: process.arch, peakRssKiB: process.resourceUsage().maxRSS},
    summary: summarize(cases),
    byVariant: Object.fromEntries(['original', ...(options.defects ? DEFECTS : [])]
      .map(variant => [variant, summarize(cases.filter(result => result.variant === variant))])),
    cases};
}

async function main(args) {
  const options = parseArguments(args);
  if (options.help) {
    console.log(USAGE);
    return;
  }
  const report = await runBenchmark(options);
  if (options.json) {
    const json = JSON.stringify(report, null, 2) + '\n';
    if (options.json === '-') {
      process.stdout.write(json);
      return;
    }
    await writeFile(options.json, json, {flag: 'wx'});
  }
  console.log(`Mesh repair benchmark: ${report.source.selectedFiles}/${report.source.availableFiles} files, ${report.summary.cases} cases, ${report.mode} mode.`);
  for (const [variant, summary] of Object.entries(report.byVariant)) {
    const outcomes = Object.entries(summary.statuses).map(([status, count]) => `${count} ${status}`).join(', ');
    console.log(`  ${variant}: ${outcomes || '0 cases'}`);
  }
  if (options.slice) {
    const slices = Object.entries(report.summary.sliceStatuses).map(([status, count]) => `${count} ${status}`);
    console.log(`Slicing: ${slices.join(', ')}.`);
  }
  const {repairMs} = report.summary;
  if (repairMs.p50 !== null) console.log(`Repair time: p50 ${repairMs.p50.toFixed(2)} ms, p95 ${repairMs.p95.toFixed(2)} ms.`);
  console.log(`Wall time: ${(report.elapsedMs / 1000).toFixed(2)} s. Process peak RSS: ${(report.process.peakRssKiB / 1024).toFixed(1)} MiB.`);
  if (options.json) console.log(`JSON report: ${options.json}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(errorMessage(error));
    process.exitCode = 1;
  }
}
