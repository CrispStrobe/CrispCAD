// SPDX-License-Identifier: BSD-3-Clause
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { HOLE_TABLE_DOCUMENT_VERSION, createCadSession, createCommandRunner, drawingHoleTables, findHoles, holeSize, labelHoles, parseDocument, serializeDocument } from '@brickwright/cad-core';
import type { ExactCommandHost, Hole, Primitive, Vec3 } from '@brickwright/cad-core';
import type { ExactBackend } from '@brickwright/cad-exact';
import { createExactBackend, runExactRequest } from '@brickwright/cad-exact';
// @ts-expect-error The MCP host is plain JavaScript.
import { createCodeHost } from '../apps/mcp/host.mjs';

vi.setConfig({ testTimeout: 90_000 });
type Tool = [shape: Primitive, position: Vec3, rotation?: Vec3];
const drill = (radius: number, height: number): Primitive => ({ kind: 'cylinder', radius, height, segments: 32 } as Primitive), box = (size: Vec3): Primitive => ({ kind: 'box', size } as Primitive);

describe('Hole table (P49, document version 108)', () => {
  let backend: ExactBackend, host: ExactCommandHost; const cleanups: (() => unknown)[] = [];
  beforeAll(async () => { backend = await createExactBackend(); host = { run: async request => runExactRequest(backend, request) }; }, 60_000);
  afterEach(async () => { for (const done of cleanups.splice(0)) await done(); });
  /** Base (its middle at z = 5) with tools cut out or joined. */
  function part(base: Primitive, how: 'subtract' | 'union', ...tools: Tool[]) {
    const session = createCadSession(), add = ([shape, position, rotation = [0, 0, 0]]: Tool) => session.add(shape, { transform: { position, rotation, scale: [1, 1, 1] } });
    session.combine(how, [add([base, [0, 0, 5]]), ...tools.map(add)]); return session;
  }
  const holes = (session: ReturnType<typeof part>): Hole[] => { const doc = session.state.document, bodies = [doc.roots[0]]; return findHoles(backend.faces(doc, bodies).bodies[0].faces, backend.edges(doc, bodies).bodies[0].edges); };
  const plate = box([60, 40, 10]);

  it('tells through holes from blind ones, with the place where they open', () => {
    const found = holes(part(plate, 'subtract', [drill(4, 30), [-15, 5, 5]], [drill(3, 20), [15, 0, 14]], [drill(2, 20), [0, -10, -4]]));
    expect(found).toHaveLength(3);
    expect(found).toContainEqual({ at: [-15, 5, 10], into: [0, 0, -1], diameter: 8 });
    expect(found).toContainEqual({ at: [15, 0, 10], into: [0, 0, -1], diameter: 6, depth: 6 });
    // Drilled from below.
    expect(found).toContainEqual({ at: [0, -10, 0], into: [0, 0, 1], diameter: 4, depth: 6 });
  });
  it('reads a counterbore as one hole, from its wide side', () => {
    expect(holes(part(plate, 'subtract', [drill(2, 30), [0, 0, 5]], [drill(5, 20), [0, 0, 17]]))).toEqual([{ at: [0, 0, 10], into: [0, 0, -1], diameter: 4, bore: { diameter: 10, depth: 3 } }]);
    expect(holes(part(plate, 'subtract', [drill(2, 30), [0, 0, 5]], [drill(5, 20), [0, 0, -7]]))).toEqual([{ at: [0, 0, 0], into: [0, 0, 1], diameter: 4, bore: { diameter: 10, depth: 3 } }]);
  });
  it('leaves out what is not a hole: bosses, rounded corners, slots and closed cavities', () => {
    expect(holes(part(plate, 'union', [drill(4, 20), [0, 0, 10]]))).toEqual([]);
    expect(holes(part(plate, 'subtract', [drill(5, 30), [30, 20, 5]]))).toEqual([]);
    expect(holes(part(plate, 'subtract', [drill(4, 30), [-5, 0, 5]], [box([10, 8, 30]), [0, 0, 5]], [drill(4, 30), [5, 0, 5]]))).toEqual([]);
    expect(holes(part(plate, 'subtract', [drill(4, 4), [0, 0, 5]]))).toEqual([]);
  });
  it('finds a tube, a cross hole in a rod and both holes of a fork', () => {
    expect(holes(part(drill(10, 20), 'subtract', [drill(6, 40), [0, 0, 5]]))).toEqual([{ at: [0, 0, 15], into: [0, 0, -1], diameter: 12 }]);
    const cross = holes(part(drill(10, 40), 'subtract', [drill(3, 60), [0, 0, 5], [90, 0, 0]]));
    expect(cross).toHaveLength(1); expect(cross[0].diameter).toBe(6); expect(cross[0].depth).toBeUndefined(); expect(Math.abs(cross[0].into[1])).toBe(1);
    const fork = holes(part(box([40, 20, 40]), 'subtract', [box([20, 30, 40]), [0, 0, 15]], [drill(3, 60), [0, 0, 15], [0, 90, 0]]));
    expect(fork.map(hole => [hole.diameter, hole.depth])).toEqual([[6, undefined], [6, undefined]]);
  });
  it('reads the standard countersunk and counterbored holes as one hole each', async () => {
    const session = createCadSession(), runner = createCommandRunner(session, { exact: host }), plateId = session.add(plate, { name: 'Plate', transform: { position: [0, 0, 5], rotation: [0, 0, 0], scale: [1, 1, 1] } });
    await runner.runAsync(`hole countersink M4 through 10 at -15,0,10 in ${plateId}`); await runner.runAsync(`hole counterbore M4 through 10 at 15,0,10 in ${session.state.document.roots[0]}`);
    const found = holes(session).sort((a, b) => a.at[0] - b.at[0]);
    expect(found).toHaveLength(2); for (const hole of found) { expect(hole.into).toEqual([0, 0, -1]); expect(hole.depth).toBeUndefined(); expect(hole.at[2]).toBeCloseTo(10, 6); expect(hole.diameter).toBeCloseTo(4.5, 6); }
    expect(found[0].sink!.angle).toBeCloseTo(90, 4); expect(found[0].sink!.diameter).toBeGreaterThan(8); expect(found[0].bore).toBeUndefined();
    expect(found[1].bore!.diameter).toBeCloseTo(8, 6); expect(found[1].sink).toBeUndefined();
  });
  it('measures a drilled hole without its tip', () => {
    const ring = (z: number) => Array.from({ length: 13 }, (_, i): Vec3 => [2 * Math.cos(i * Math.PI / 6), 2 * Math.sin(i * Math.PI / 6), z]), axis = { origin: [0, 0, 0] as Vec3, direction: [0, 0, 1] as Vec3 }, s = Math.sin(59 * Math.PI / 180), c = Math.cos(59 * Math.PI / 180);
    const face = (name: string, surface: string, point: Vec3, normal: Vec3, more = {}) => ({ name, surface, area: 1, point, normal, ...more }), edge = (z: number, ...names: string[]) => ({ number: 1, curve: 'circle', length: 1, points: ring(z), reference: { faces: names } });
    const found = findHoles([face('top', 'plane', [9, 0, 10], [0, 0, 1]), face('wall', 'cylinder', [2, 0, 7], [-1, 0, 0], { radius: 2, axis }), face('tip', 'cone', [1, 0, 4 - c / s], [-c, 0, s], { axis })] as never, [edge(10, 'top', 'wall'), edge(4, 'wall', 'tip')] as never);
    expect(found).toEqual([{ at: [0, 0, 10], into: [0, 0, -1], diameter: 4, depth: 6 }]);
  });
  it('gives equal holes one letter and goes on with the letters in the next body', () => {
    const one = (x: number, diameter: number): Hole => ({ at: [x, 0, 0], into: [0, 0, 1], diameter });
    const first = labelHoles([one(5, 3), one(1, 6), one(2, 3)]);
    expect(first.rows.map(row => [row.label, row.at[0]])).toEqual([['A1', 2], ['A2', 5], ['B1', 1]]);
    expect(labelHoles([one(0, 1)], first.next).rows[0].label).toBe('C1');
    expect(labelHoles([one(0, 1)], 26).rows[0].label).toBe('AA1');
    expect(holeSize({ ...one(0, 5.25), depth: 12, bore: { diameter: 9, depth: 3 }, sink: { diameter: 10, angle: 90 } })).toBe('Ø5.25 · 12 deep · counterbore Ø9 × 3 · countersink Ø10 × 90°');
  });
  it('follows the bodies of the model, without helpers', async () => {
    const session = part(plate, 'subtract', [drill(4, 30), [0, 0, 5]]); session.add(box([5, 5, 5]), { transform: { position: [80, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } });
    const tables = await drawingHoleTables(session.state.document, host);
    expect(tables.map(table => table.holes.map(hole => hole.label))).toEqual([['A1']]);
  });
  it('is saved from version 108 on, on assembly sheets only', () => {
    const session = part(plate, 'subtract', [drill(4, 30), [0, 0, 5]]);
    session.saveDrawingSheet({ title: 'Holes', source: { kind: 'assembly' }, scale: '1:1', hiddenLines: true, holeTable: true });
    expect(session.state.document.version).toBe(HOLE_TABLE_DOCUMENT_VERSION);
    const text = serializeDocument(session.state.document); expect(parseDocument(text).drawings).toEqual(session.state.document.drawings);
    expect(() => parseDocument(JSON.stringify({ ...JSON.parse(text), version: 107 }))).toThrow();
    const wrong = JSON.parse(text); wrong.drawings[0].holeTable = false; expect(() => parseDocument(JSON.stringify(wrong))).toThrow();
  });
  it('puts the table and the labels on the sheet, by MCP', async () => {
    const mcp = await createCodeHost(); cleanups.push(() => mcp.dispose()); let { revision } = await mcp.call('cad_get_model');
    const act = async (name: string, args: object) => { const done = await mcp.call(name, { ...args, expectedRevision: revision }); revision = (await mcp.call('cad_get_model')).revision; return done; };
    await act('cad_run_commands', { commands: 'box 60,40,10 0,0,0\nhole clearance M4 through 10 at 10,5,5 in "Box"' });
    await act('cad_drawing_sheet', { action: 'new', source: 'assembly', id: 'holes', title: 'Plate', holeTable: true });
    const pdf = await mcp.call('cad_drawing', { format: 'pdf', sheet: 'Plate' }), raw = Buffer.from(pdf.base64, 'base64').toString('latin1');
    const texts = [...raw.matchAll(/<([0-9a-f]+)> Tj/g)].map(m => Buffer.from(m[1], 'hex').toString('latin1'));
    expect(pdf.pages).toBe(2); expect(texts.filter(text => text === 'A1')).toHaveLength(2);
    expect(texts.join('\n')).toContain('Hole table'); expect(texts.join('\n')).toMatch(/Ø4\.\d+ · through/);
  });
});
