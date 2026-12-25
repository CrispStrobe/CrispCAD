// SPDX-License-Identifier: BSD-3-Clause
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { REPLACE_FACE_DOCUMENT_VERSION, createCadSession, createCommandRunner, evaluateExactFeature, parseDocument, parseExactFeatureCommand, serializeDocument, staleExactFeatures } from '@brickwright/cad-core';
import type { ExactCommandHost, SolidNode, Vec3 } from '@brickwright/cad-core';
import type { ExactBackend } from '@brickwright/cad-exact';
import { createExactBackend, exactKernelIdentity, runExactRequest } from '@brickwright/cad-exact';

vi.setConfig({ testTimeout: 60_000 });
type Feature = Extract<SolidNode, { kind: 'exact-feature' }>;
type Shape = [size: Vec3, position: Vec3];
const slope = (degrees: number): Vec3 => [Math.sin(degrees * Math.PI / 180), 0, Math.cos(degrees * Math.PI / 180)];

describe('Replacing a flat face (P49, document version 107)', () => {
  let backend: ExactBackend, host: ExactCommandHost;
  beforeAll(async () => { backend = await createExactBackend(); host = { run: async request => runExactRequest(backend, request) }; }, 60_000);
  /** A plate 60 × 40 × 10 standing on z = 0, with blocks joined to it or cut out. */
  function plate(how?: 'union' | 'subtract', ...shapes: Shape[]) {
    const session = createCadSession(undefined, { kernels: [exactKernelIdentity] }), runner = createCommandRunner(session, { exact: host });
    const add = ([size, position]: Shape) => session.add({ kind: 'box', size }, { transform: { position, rotation: [0, 0, 0], scale: [1, 1, 1] } });
    const base = add([[60, 40, 10], [0, 0, 5]]), others = shapes.map(add);
    if (how) session.combine(how, [base, ...others]);
    const root = () => session.state.document.roots[0], doc = () => session.state.document;
    const faces = () => backend.faces(doc(), [root()]).bodies[0].faces;
    /** The flat face that looks along an axis at that height. */
    const face = (axis: 0 | 1 | 2, sign: 1 | -1, at: number) => { const found = faces().find(f => f.surface === 'plane' && f.normal[axis] * sign > .999 && Math.abs(f.point[axis] - at) < 1e-6); if (!found) throw new Error(`no face at ${at}`); return found.name; };
    return { session, runner, root, doc, faces, face, volume: () => backend.measure(doc(), [root()]).bodies[0].volume };
  }
  const free = (part: ReturnType<typeof plate>, face: string, origin: Vec3, normal: Vec3, size = 0) =>
    part.session.withKernel(exactKernelIdentity, () => part.session.addExactFeatures([{ source: part.root(), settings: { operation: 'replace-faces', size, faces: [{ face }], neutral: { origin, normal } } }]));

  it('lays the plate level with a block beside it, and beyond it', async () => {
    for (const [beyond, volume] of [['', 2400 * 18], [' --beyond 2', 2400 * 18 + 2300 * 2], [' --beyond -3', 2300 * 15 + 100 * 18]] as const) {
      const part = plate('union', [[10, 10, 8], [-20, 0, 14]]);
      const result = await part.runner.runAsync(`replace-face ${part.root()} --face ${part.face(2, 1, 10)} --to ${part.face(2, 1, 18)}${beyond}`);
      expect(result.edited).toBe(true); expect(result.output).toContain('Replace face');
      expect(part.volume()).toBeCloseTo(volume, 4); expect(part.doc().version).toBe(REPLACE_FACE_DOCUMENT_VERSION);
    }
  });
  it('refuses to lower a block until nothing is left of it, and a plane that stands upright', async () => {
    const part = plate('union', [[10, 10, 8], [-20, 0, 14]]), before = serializeDocument(part.doc());
    await expect(part.runner.runAsync(`replace-face ${part.root()} --face ${part.face(2, 1, 18)} --to ${part.face(2, 1, 10)}`)).rejects.toThrow(/swallow/);
    await expect(part.runner.runAsync(`replace-face ${part.root()} --face ${part.face(2, 1, 18)} --to right`)).rejects.toThrow(/too steeply/);
    expect(serializeDocument(part.doc())).toBe(before);
  });
  it('takes on a slanted plane; what else reaches past it stays', async () => {
    const around = plate('union', [[10, 10, 8], [-20, 0, 14]]);
    const name = around.face(2, 1, 10); free(around, name, [0, 0, 12], slope(4)); await around.runner.runAsync('recompute exact all');
    // The plane is at z = 12 − x·tan 4°: over the block's footprint nothing is added below its top.
    const tan = Math.tan(4 * Math.PI / 180), plane = 2400 * 12, over = 100 * (18 - (12 + 20 * tan));
    expect(around.volume()).toBeCloseTo(plane + over, 4);
    const slanted = around.faces().find(f => f.name === name)!; expect(slanted.normal[0]).toBeCloseTo(slope(4)[0], 9);
  });
  it('slants through the middle: grows on one side, shrinks on the other', async () => {
    const part = plate(); free(part, part.face(2, 1, 10), [0, 0, 10], slope(10)); await part.runner.runAsync('recompute exact all');
    expect(part.volume()).toBeCloseTo(24000, 5); expect(part.faces()).toHaveLength(6);
    const other = plate(); // The plane's own direction does not matter.
    free(other, other.face(2, 1, 10), [0, 0, 10], slope(10).map(v => -v) as Vec3); await other.runner.runAsync('recompute exact all');
    expect(other.volume()).toBeCloseTo(24000, 5);
  });
  it('takes both halves of a face that a slot cut in two', async () => {
    const part = plate('subtract', [[10, 60, 6], [0, 0, 10]]), top = part.face(2, 1, 10);
    free(part, top, [0, 0, 14], [0, 0, 1]); await part.runner.runAsync('recompute exact all');
    expect(part.volume()).toBeCloseTo(24000 - 10 * 40 * 3 + 50 * 40 * 4, 4);
  });
  it('follows the other face when that moves, and a bevel on top follows as well', async () => {
    const part = plate('union', [[10, 10, 8], [-20, 0, 14]]), block = part.doc().nodes[part.root()] as Extract<SolidNode, { kind: 'boolean' }>;
    await part.runner.runAsync(`replace-face ${part.root()} --face ${part.face(0, 1, 30)} --to ${part.face(0, 1, -15)} --beyond 50`);
    expect(part.volume()).toBeCloseTo(65 * 400 + 800, 4);
    const edge = backend.edges(part.doc(), [part.root()]).bodies[0].edges.find(e => e.reference && e.points.every(p => Math.abs(p[0] - 35) < 1e-6 && Math.abs(p[2] - 10) < 1e-6))!;
    await part.runner.runAsync(`chamfer 1 ${part.root()} edges ${edge.number}`);
    const child = block.inputs[1], node = part.doc().nodes[child];
    part.session.transform([{ id: child, transform: { ...node.transform, position: [-10, 0, 14] } }]);
    expect(staleExactFeatures(part.doc())).toHaveLength(2);
    await part.runner.runAsync('recompute exact all');
    expect(part.volume()).toBeCloseTo(75 * 400 + 800 - 20, 4);
  });
  it('grows past a neighbour that a slanted plane swallows in part', async () => {
    const part = plate('union', [[10, 10, 8], [-20, 0, 14]]), tan = Math.tan(20 * Math.PI / 180), name = part.face(2, 1, 10);
    // At the block the plane is at z = 14 + 20·tan 20° ± 5·tan 20° (19.5 … 23.1), over its top at 18; at the other end it goes into the plate.
    free(part, name, [0, 0, 14], slope(20)); await part.runner.runAsync('recompute exact all');
    // The block is not part of the face: it stays as high as it was, at the bottom of a recess.
    expect(part.volume()).toBeCloseTo(2400 * 14 - 100 * (14 + 20 * tan - 18), 3);
    expect(part.faces().filter(f => Math.abs(f.normal[0] - slope(20)[0]) < 1e-9).length).toBeGreaterThan(0);
  });
  it('grows past a neighbour with a hole in the face, and refuses it where the sides lean', async () => {
    const part = plate('union', [[10, 10, 8], [-20, 0, 14]]), drill = part.session.add({ kind: 'cylinder', radius: 4, height: 60, segments: 32 }, { transform: { position: [10, 0, 5], rotation: [0, 0, 0], scale: [1, 1, 1] } });
    part.session.combine('subtract', [part.root(), drill]);
    await part.runner.runAsync(`replace-face ${part.root()} --face ${part.face(2, 1, 10)} --to ${part.face(2, 1, 18)}`);
    expect(part.volume()).toBeCloseTo((2400 - Math.PI * 16) * 18, 4);
    const leaning = plate('union', [[10, 10, 8], [-20, 0, 14]]);
    await leaning.runner.runAsync(`draft 5 ${leaning.root()} --face ${leaning.face(0, 1, 30)} --keep bottom`);
    await expect(leaning.runner.runAsync(`replace-face ${leaning.root()} --face ${leaning.face(2, 1, 10)} --to ${leaning.face(2, 1, 18)}`)).rejects.toThrow(/cannot grow that far/);
  });
  it('is saved from version 107 on, reads formulas and refuses wrong settings', async () => {
    const part = plate(); await part.runner.runAsync(`replace-face ${part.root()} --face top --to bottom --beyond 20`);
    const text = serializeDocument(part.doc()); expect(parseDocument(text).nodes[part.root()]).toEqual(part.doc().nodes[part.root()]);
    expect(() => parseDocument(JSON.stringify({ ...JSON.parse(text), version: 106 }))).toThrow();
    const base = { ...(part.doc().nodes[part.root()] as Feature), id: 'r' };
    expect(evaluateExactFeature({ ...base, size: 'gap*2' }, { parametric: { version: 1, parameters: { gap: { expression: '7', unit: 'mm' } }, bindings: [] } }).size).toBe(14);
    for (const wrong of [{ faces: [] }, { faces: [{ faceNormal: [0, 0, 1] }, { faceNormal: [1, 0, 0] }] }, { neutral: undefined }, { neutral: { origin: [0, 0, 0], normal: [0, 0, 0] } }, { size: 1e5 }, { edges: 'all' }, { shift: [1, 0, 0] }])
      expect(() => evaluateExactFeature({ ...base, ...wrong } as never, {}), JSON.stringify(wrong)).toThrow();
  });
  it('writes a command that reads back the same, and asks for both faces', () => {
    const part = plate(), parsed = parseExactFeatureCommand(part.session, 'replace-face', `${part.root()} --face top --to ${part.face(0, 1, 30)} --beyond -1.5`);
    expect(parseExactFeatureCommand(part.session, 'replace-face', parsed.invocation.slice('replace-face '.length))).toEqual(parsed);
    for (const wrong of ['--face top', '--to top', '--face top --face left --to right']) expect(() => parseExactFeatureCommand(part.session, 'replace-face', `${part.root()} ${wrong}`)).toThrow(/Usage: replace-face/);
  });
});
