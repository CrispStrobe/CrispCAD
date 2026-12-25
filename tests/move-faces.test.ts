// SPDX-License-Identifier: BSD-3-Clause
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { MOVE_FACES_DOCUMENT_VERSION, createCadSession, createCommandRunner, evaluateExactFeature, exactFeatureKey, parseDocument, parseExactFeatureCommand, serializeDocument, staleExactFeatures, wholeFeatureFaces } from '@brickwright/cad-core';
import type { ExactCommandHost, SolidNode, Vec3 } from '@brickwright/cad-core';
import type { ExactBackend } from '@brickwright/cad-exact';
import { createExactBackend, exactKernelIdentity, runExactRequest } from '@brickwright/cad-exact';

vi.setConfig({ testTimeout: 60_000 });
type Feature = Extract<SolidNode, { kind: 'exact-feature' }>;
const PLATE = 60 * 40 * 10, round = (r: number, h: number) => Math.PI * r * r * h;

describe('Moving holes, pockets and bosses (P48, document version 106)', () => {
  let backend: ExactBackend, host: ExactCommandHost;
  beforeAll(async () => { backend = await createExactBackend(); host = { run: async request => runExactRequest(backend, request) }; }, 60_000);

  const cylinder = (radius: number, height: number, position: Vec3) => ({ kind: 'cylinder' as const, radius, height, segments: 32, transform: { position, rotation: [0, 0, 0] as Vec3, scale: [1, 1, 1] as Vec3 } });
  const block = (size: Vec3, position: Vec3) => ({ kind: 'box' as const, size, transform: { position, rotation: [0, 0, 0] as Vec3, scale: [1, 1, 1] as Vec3 } });
  /** A plate 60 × 40 × 10 (z −5 … 5) with tools cut out of it or joined to it. */
  function plate(how: 'subtract' | 'union' | undefined, ...tools: (ReturnType<typeof cylinder> | ReturnType<typeof block>)[]) {
    const session = createCadSession(undefined, { kernels: [exactKernelIdentity] }), runner = createCommandRunner(session, { exact: host });
    const base = session.add({ kind: 'box', name: 'Plate', size: [60, 40, 10] }), made = tools.map(({ transform, ...shape }) => session.add(shape, { transform }));
    if (how) session.combine(how, [base, ...made]);
    return { session, runner, base, made, root: () => session.state.document.roots[0] };
  }
  type Part = ReturnType<typeof plate>;
  const doc = (part: Part) => part.session.state.document;
  const volume = (part: Part) => backend.measure(doc(part), [part.root()]).bodies[0].volume;
  const faces = (part: Part) => backend.faces(doc(part), [part.root()]).bodies[0].faces;
  const edges = (part: Part) => backend.edges(doc(part), [part.root()]).bodies[0].edges;
  const roundFace = (part: Part, radius: number) => { const face = faces(part).find(f => f.surface === 'cylinder' && Math.abs(f.radius! - radius) < 1e-6); if (!face) throw new Error(`no cylinder of radius ${radius}`); return face; };
  const move = (part: Part, name: string, options: string) => part.runner.runAsync(`move-faces ${part.root()} --face ${name} --whole ${options}`);
  const feature = (part: Part) => doc(part).nodes[part.root()] as Feature;

  it('moves a through hole along the plate: same volume, the axis where it belongs', async () => {
    const part = plate('subtract', cylinder(4, 30, [0, 0, 0]));
    const result = await move(part, roundFace(part, 4).name, '--by 12,5,0');
    expect(result.edited).toBe(true);
    expect(volume(part)).toBeCloseTo(PLATE - round(4, 10), 4);
    const axis = roundFace(part, 4).axis!;
    expect(axis.origin[0]).toBeCloseTo(12, 6); expect(axis.origin[1]).toBeCloseTo(5, 6);
    expect(doc(part).version).toBe(MOVE_FACES_DOCUMENT_VERSION);
    // The recorded command names the faces it found, so that a replay needs no search.
    expect(result.output).toContain('Move faces'); expect(feature(part).faces).toHaveLength(1);
  });
  it('moves two holes together into the plate and away from it without leaving a skin over either', async () => {
    const part = plate('subtract', cylinder(4, 30, [-15, 0, 0]), cylinder(3, 30, [15, 0, 0]));
    await part.runner.runAsync(`move-faces ${part.root()} --face ${roundFace(part, 4).name} --face ${roundFace(part, 3).name} --by 0,4,3`);
    expect(volume(part)).toBeCloseTo(PLATE - round(4, 10) - round(3, 10), 4);
    expect(faces(part)).toHaveLength(8);
  });
  it('makes a blind hole deeper and shallower by moving it with its floor', async () => {
    for (const [by, depth] of [[-2, 8], [2, 4]] as const) {
      const part = plate('subtract', cylinder(4, 20, [0, 0, 9]));
      expect(volume(part)).toBeCloseTo(PLATE - round(4, 6), 4);
      await move(part, roundFace(part, 4).name, `--by 0,0,${by}`);
      expect(feature(part).faces).toHaveLength(2);
      expect(volume(part)).toBeCloseTo(PLATE - round(4, depth), 4);
    }
  });
  it('moves both steps of a stepped hole from its wide face, the narrow part alone from the narrow one', async () => {
    const stepped = () => plate('subtract', cylinder(5, 20, [0, 0, 12]), cylinder(2, 30, [0, 0, 0])), before = PLATE - round(5, 3) - round(2, 7);
    const wide = stepped(); await move(wide, roundFace(wide, 5).name, '--by 10,0,0');
    expect(feature(wide).faces).toHaveLength(3); expect(volume(wide)).toBeCloseTo(before, 4);
    expect(roundFace(wide, 2).axis!.origin[0]).toBeCloseTo(10, 6);
    const narrow = stepped(); await move(narrow, roundFace(narrow, 2).name, '--by 1,0,0');
    expect(feature(narrow).faces).toHaveLength(1); expect(volume(narrow)).toBeCloseTo(before, 4);
    expect([roundFace(narrow, 5).axis!.origin[0], roundFace(narrow, 2).axis!.origin[0]].map(v => Math.round(v * 1e6) / 1e6)).toEqual([0, 1]);
  });
  it('tilts a through hole: a slanted cylinder through the plate', async () => {
    const part = plate('subtract', cylinder(4, 30, [0, 0, 0]));
    await move(part, roundFace(part, 4).name, '--turn 20 --about x');
    expect(volume(part)).toBeCloseTo(PLATE - round(4, 10) / Math.cos(20 * Math.PI / 180), 3);
    expect(Math.abs(roundFace(part, 4).axis!.direction[2])).toBeCloseTo(Math.cos(20 * Math.PI / 180), 6);
  });
  it('turns a pocket on the spot and about a given point', async () => {
    const pocket = () => plate('subtract', block([12, 8, 20], [0, 0, 11])), wall = (part: Part) => faces(part).find(f => f.surface === 'plane' && Math.abs(f.area - 12 * 4) < 1e-6)!;
    const spot = pocket(); await move(spot, wall(spot).name, '--turn 90');
    expect(feature(spot).faces).toHaveLength(5); expect(volume(spot)).toBeCloseTo(PLATE - 12 * 8 * 4, 5);
    expect(Math.abs(wall(spot).normal[0])).toBeCloseTo(1, 6);
    const about = pocket(); await move(about, wall(about).name, '--turn 180 --through 10,0,0');
    expect(volume(about)).toBeCloseTo(PLATE - 12 * 8 * 4, 5);
    expect(faces(about).filter(f => Math.abs(f.area - 8 * 4) < 1e-6).map(f => Math.round(f.point[0])).sort((a, b) => a - b)).toEqual([14, 26]);
  });
  it('raises, lowers and tilts a boss; it stays joined to the plate', async () => {
    const boss = () => plate('union', cylinder(4, 20, [0, 0, 10]));
    for (const [options, expected] of [['--by 5,0,3', 18], ['--by 0,0,-3', 12]] as const) {
      const part = boss(); await move(part, roundFace(part, 4).name, options);
      expect(volume(part)).toBeCloseTo(PLATE + round(4, expected), 4);
    }
    const tilted = boss(); await move(tilted, roundFace(tilted, 4).name, '--turn 20 --about x');
    expect(backend.measure(doc(tilted), [tilted.root()]).bodies).toHaveLength(1);
    expect(volume(tilted)).toBeGreaterThan(PLATE + round(4, 14)); expect(volume(tilted)).toBeLessThan(PLATE + round(4, 16));
  });
  it('moves a boss with a rounded foot along its face, and says why it cannot rise', async () => {
    const part = plate('union', cylinder(4, 20, [0, 0, 10]));
    const foot = edges(part).find(edge => edge.curve === 'circle' && Math.abs(edge.points[0][2] - 5) < 1e-6)!;
    await part.runner.runAsync(`fillet 1 ${part.root()} edges ${foot.number}`);
    const rounded = volume(part), name = roundFace(part, 4).name;
    await expect(move(part, name, '--by 0,0,3')).rejects.toThrow(/rounded foot or rim/);
    expect(volume(part)).toBeCloseTo(rounded, 6);
    await move(part, name, '--by 10,0,0');
    expect(feature(part).faces).toHaveLength(3); expect(volume(part)).toBeCloseTo(rounded, 4);
  });
  it('moves a cross hole along a round bar', async () => {
    const session = createCadSession(undefined, { kernels: [exactKernelIdentity] }), runner = createCommandRunner(session, { exact: host });
    const bar = session.add({ kind: 'cylinder', radius: 15, height: 60, segments: 64 }), drill = session.add({ kind: 'cylinder', radius: 3, height: 60, segments: 32 }, { transform: { position: [0, 0, 0], rotation: [90, 0, 0], scale: [1, 1, 1] } });
    session.combine('subtract', [bar, drill]);
    const part = { session, runner, base: bar, made: [drill], root: () => session.state.document.roots[0] }, before = volume(part);
    await move(part, roundFace(part, 3).name, '--by 0,0,12');
    expect(feature(part).faces).toHaveLength(1);
    expect(volume(part)).toBeCloseTo(before, 3); expect(roundFace(part, 3).axis!.origin[2]).toBeCloseTo(12, 6);
  });
  it('refuses what cannot be, with a reason, and leaves the model as it was', async () => {
    const part = plate('subtract', cylinder(4, 30, [0, 0, 0])), name = roundFace(part, 4).name, before = serializeDocument(doc(part));
    await expect(move(part, name, '--by 0,300,0')).rejects.toThrow(/no longer touches the body/);
    await expect(move(part, name, '--turn 88 --about x')).rejects.toThrow(/Turn it by less/);
    await expect(part.runner.runAsync(`move-faces ${part.root()} --face top --by 1,0,0`)).rejects.toThrow(/cannot be moved/);
    await expect(part.runner.runAsync(`move-faces ${part.root()} --face top --whole --by 1,0,0`)).rejects.toThrow(/by its name/);
    await expect(part.runner.runAsync(`move-faces ${part.root()} --face ${name}`)).rejects.toThrow(/Usage: move-faces/);
    await expect(part.runner.runAsync(`move-faces ${part.root()} --face ${name} --by 1,0,0 --about x`)).rejects.toThrow(/Usage: move-faces/);
    await expect(part.runner.runAsync(`move-faces ${part.root()} --face ${name} --by 1,2`)).rejects.toThrow(/X,Y,Z/);
    const slab = plate('subtract', block([10, 60, 6], [0, 0, 6]));
    // A groove from side to side that would go right through.
    const floor = faces(slab).find(f => f.surface === 'plane' && Math.abs(f.normal[2] - 1) < 1e-9 && Math.abs(f.point[2] - 3) < 1e-6)!, sides = faces(slab).filter(f => Math.abs(Math.abs(f.point[0]) - 5) < 1e-6 && Math.abs(f.normal[0]) > .9);
    await expect(slab.runner.runAsync(`move-faces ${slab.root()} ${[floor, ...sides].map(f => `--face ${f.name}`).join(' ')} --by 0,0,-9`)).rejects.toThrow(/pieces|no longer touches/);
    expect(serializeDocument(doc(part))).toBe(before);
  });
  it('keeps edges for later features: a bevel on the rim follows the moved hole', async () => {
    const part = plate('subtract', cylinder(4, 30, [0, 0, 0]));
    await move(part, roundFace(part, 4).name, '--by 12,0,0');
    const rim = edges(part).find(edge => edge.curve === 'circle' && edge.reference && Math.abs(edge.points[0][2] - 5) < 1e-6)!, moved = part.root();
    await part.runner.runAsync(`chamfer 1 ${moved} edges ${rim.number}`);
    const bevelled = volume(part);
    part.session.withKernel(exactKernelIdentity, () => part.session.editExactFeature(moved, { ...feature({ ...part, root: () => moved }), shift: [-12, 3, 0] } as never));
    expect(staleExactFeatures(doc(part))).toHaveLength(2);
    await part.runner.runAsync('recompute exact all');
    expect(staleExactFeatures(doc(part))).toHaveLength(0);
    expect(volume(part)).toBeCloseTo(bevelled, 4); expect(roundFace(part, 4).axis!.origin[0]).toBeCloseTo(-12, 6);
  });
  it('is one step of undo and of the history', async () => {
    const part = plate('subtract', cylinder(4, 30, [0, 0, 0])), before = serializeDocument(doc(part));
    await move(part, roundFace(part, 4).name, '--by 12,0,0');
    part.session.undo(); expect(serializeDocument(doc(part))).toBe(before);
    part.session.redo(); expect(roundFace(part, 4).axis!.origin[0]).toBeCloseTo(12, 6);
  });
  it('is saved from version 106 on and refused before', async () => {
    const part = plate('subtract', cylinder(4, 30, [0, 0, 0]));
    await move(part, roundFace(part, 4).name, '--by 1,2,0 --turn 10 --about x --through 0,0,5');
    const text = serializeDocument(doc(part)), again = parseDocument(text);
    expect(again.nodes[part.root()]).toEqual(doc(part).nodes[part.root()]);
    expect(feature(part)).toMatchObject({ operation: 'move-faces', size: 0, shift: [1, 2, 0], turn: { axis: [1, 0, 0], angle: 10, through: [0, 0, 5] } });
    expect(() => parseDocument(JSON.stringify({ ...JSON.parse(text), version: 105 }))).toThrow();
    // Its settings on another feature are refused as well.
    const other = JSON.parse(text); other.nodes[part.root()].operation = 'offset-faces'; other.nodes[part.root()].size = 1;
    expect(() => parseDocument(JSON.stringify(other))).toThrow();
  });
  it('checks its settings and reads formulas', () => {
    const base = { id: 'm', kind: 'exact-feature', featureVersion: 1, source: 's', operation: 'move-faces', size: 0, faces: [{ faceNormal: [0, 0, 2] }], shift: [1, 0, 0] } as unknown as Feature & { id: string };
    const parametric = { version: 1 as const, parameters: { gap: { expression: '7', unit: 'mm' as const }, lean: { expression: '7', unit: 'deg' as const } }, bindings: [] };
    expect(evaluateExactFeature({ ...base, shift: ['gap*2', 0, '-gap'], turn: { axis: [0, 0, 5], angle: 'lean' } } as never, { parametric })).toMatchObject({ shift: [14, 0, -7], turn: { axis: [0, 0, 1], angle: 7 } });
    // A turn by nothing is none; moving by nothing is allowed, as a formula can come to it.
    expect(evaluateExactFeature({ ...base, shift: [0, 0, 0], turn: { axis: [0, 0, 1], angle: 0 } } as never, {})).toEqual({ operation: 'move-faces', size: 0, faces: [{ faceNormal: [0, 0, 1] }], shift: [0, 0, 0] });
    for (const wrong of [{ faces: [] }, { shift: [1, 2] }, { shift: [1e5, 0, 0] }, { turn: { axis: [0, 0, 0], angle: 5 } }, { turn: { axis: [0, 0, 1], angle: 400 } }, { turn: { axis: [0, 0, 1], angle: 5, more: 1 } }, { turn: { axis: [0, 0, 1], angle: 5, through: [1] } }, { edges: 'all' }, { neutral: { faceNormal: [0, 0, 1] } }])
      expect(() => evaluateExactFeature({ ...base, ...wrong } as never, {}), JSON.stringify(wrong)).toThrow();
  });
  it('a formula that changes moves the hole', async () => {
    const part = plate('subtract', cylinder(4, 30, [0, 0, 0]));
    part.session.setParametric({ version: 1, parameters: { gap: { expression: '7', unit: 'mm' } }, bindings: [] });
    const name = roundFace(part, 4).name;
    part.session.withKernel(exactKernelIdentity, () => part.session.addExactFeatures([{ source: part.root(), settings: { operation: 'move-faces', size: 0, faces: [{ face: name }], shift: ['gap', 0, 0] } }]));
    await part.runner.runAsync('recompute exact all');
    expect(roundFace(part, 4).axis!.origin[0]).toBeCloseTo(7, 6);
    const key = exactFeatureKey(doc(part), part.root());
    part.session.setParametric({ version: 1, parameters: { gap: { expression: '9', unit: 'mm' } }, bindings: [] });
    expect(exactFeatureKey(doc(part), part.root())).not.toBe(key);
    await part.runner.runAsync('recompute exact all');
    expect(roundFace(part, 4).axis!.origin[0]).toBeCloseTo(9, 6);
  });
  it('a copy keeps its own faces and its display', async () => {
    const part = plate('subtract', cylinder(4, 30, [0, 0, 0]));
    await move(part, roundFace(part, 4).name, '--by 12,0,0');
    part.session.duplicate([part.root()]); const copy = doc(part).roots[1];
    expect(staleExactFeatures(doc(part))).toHaveLength(0);
    expect(backend.measure(doc(part), [copy]).bodies[0].volume).toBeCloseTo(PLATE - round(4, 10), 4);
  });
  it('writes a command that reads back the same', () => {
    const part = plate('subtract', cylinder(4, 30, [0, 0, 0])), name = roundFace(part, 4).name;
    const parsed = parseExactFeatureCommand(part.session, 'move-faces', `${part.root()} --face ${name} --by -1.5,0,2 --turn -15 --about 0,1,1 --through 1,2,3`);
    const again = parseExactFeatureCommand(part.session, 'move-faces', parsed.invocation.slice('move-faces '.length));
    expect(again).toEqual(parsed);
  });

  describe('all faces of a feature from one of them', () => {
    const grown = (part: Part, start: (list: ReturnType<typeof faces>) => number) => { const list = faces(part); return wholeFeatureFaces(list, edges(part), start(list)).length; };
    it('takes the walls and the floor of a pocket, not the plate', () => {
      const part = plate('subtract', block([12, 8, 20], [0, 0, 11])), list = faces(part);
      const own = list.flatMap((f, i) => Math.abs(f.point[0]) < 7 && Math.abs(f.point[1]) < 5 && f.point[2] < 5 - 1e-6 && f.point[2] > -5 + 1e-6 ? [i] : []);
      expect(own).toHaveLength(5);
      for (const start of own) expect(wholeFeatureFaces(list, edges(part), start)).toEqual(own);
    });
    it('keeps neighbouring holes apart', () => {
      const part = plate('subtract', cylinder(4, 30, [-15, 0, 0]), cylinder(3, 30, [15, 0, 0]));
      expect(grown(part, list => list.findIndex(f => f.radius === 4))).toBe(1);
    });
    it('gives only the tapped face where nothing sets a feature apart', () => {
      expect(grown(plate(undefined), () => 0)).toBe(1);
      expect(grown(plate('subtract', cylinder(4, 30, [0, 0, 0])), list => list.findIndex(f => f.surface === 'plane' && f.normal[2] > .9))).toBe(1);
      // A corner cut away has no rim of its own.
      expect(grown(plate('subtract', block([20, 20, 30], [30, 20, 0])), () => 0)).toBe(1);
    });
  });
});
