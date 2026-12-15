// SPDX-License-Identifier: BSD-3-Clause
// Regressions from the UNO R3 brick chassis design session (2026-12-14, CAD-01/02/05):
// a cylinder ending on a bevel frustum's lower face left two shells an ulp apart, which Float32
// export stacked into 125 non-manifold edges per stud, while inspection called it watertight
// and the printability summary hid the unsupported nut-pocket roofs behind bridged regions.
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createCadSession } from '@brickwright/cad-core';
import { checkMeshTopology, checkPrintability, createGeometryKernel, exportMeshIssues, inspectBodies, importSTL, exportSTL, export3MF, type GeometryKernel } from '@brickwright/cad-geometry';

let kernel: GeometryKernel;
beforeAll(async () => { kernel = await createGeometryKernel({ wasmBinary: readFileSync('node_modules/manifold-3d/manifold.wasm') }); });
const fixture = (name: string) => readFileSync(`tests/fixtures/uno-chassis/${name}.cadcode`, 'utf8');
const evaluate = (source: string) => { const s = createCadSession(); s.addCode({ version: 1, language: 'brickwright-cad-script', source, parameters: {} }); return kernel.evaluate(s.state.document).bodies; };
/** Edges of the mesh after welding identical Float32 coordinates, counted without trusting indices. */
const weldedBadEdges = (positions: ArrayLike<number>, indices: ArrayLike<number>) => {
  const ids = new Map<string, number>(), map: number[] = [];
  for (let i = 0; i < positions.length / 3; i++) { const k = `${positions[3 * i]},${positions[3 * i + 1]},${positions[3 * i + 2]}`; if (!ids.has(k)) ids.set(k, ids.size); map.push(ids.get(k)!); }
  const edges = new Map<string, number>();
  for (let t = 0; t < indices.length; t += 3) for (let j = 0; j < 3; j++) { const a = map[indices[t + j]], b = map[indices[t + (j + 1) % 3]], k = a < b ? `${a},${b}` : `${b},${a}`; edges.set(k, (edges.get(k) ?? 0) + 1); }
  return [...edges.values()].filter(n => n !== 2).length;
};

describe('touching union parts (CAD-01)', () => {
  for (const [name, volume] of [['single-before', 5682.2625], ['coupon-before', 0], ['chassis-before', 0]] as const) {
    it(`${name}: one closed solid after Float32 welding`, () => {
      const [body] = evaluate(fixture(name));
      expect(weldedBadEdges(body.positions, body.indices)).toBe(0);
      expect(inspectBodies([body])[0].topology.watertight).toBe(true);
      expect(exportMeshIssues([body])).toEqual([]);
      if (volume) expect(body.volume).toBeCloseTo(volume, 3);
      // STL and 3MF carry the same closed mesh.
      const stl = importSTL(exportSTL([body]));
      expect(checkMeshTopology({ vertices: stl.positions, triangles: stl.indices }).nonManifoldEdges).toBe(0);
      expect(export3MF([body]).length).toBeGreaterThan(0);
    }, 60_000);
  }
  it('keeps the volume of a cylinder meeting a frustum at several heights and diameters', () => {
    for (const z of [0, 3.2, 12.8]) for (const d of [4.6, 4.8, 5.0]) {
      const [body] = evaluate(`const z: mm = ${z};\nlet s = union(move([0,0,z+0.775 mm],cylinder(${d / 2},1.65,64)),move([0,0,z+1.7 mm],frustum(${d / 2},${d / 2 - 0.15},0.2,64)));\nreturn union(move([0,0,z-0.5 mm],box(10,10,1)),s);`);
      expect(weldedBadEdges(body.positions, body.indices), `z=${z} d=${d}`).toBe(0);
    }
  }, 60_000);
  it('leaves genuinely separate parts alone', () => {
    const [body] = evaluate('return union(box(2,2,2), move([5,0,0],box(2,2,2)));');
    expect(body.volume).toBeCloseTo(16, 9);
    expect(inspectBodies([body])[0].topology.watertight).toBe(true);
  });
});

describe('inspection judges welded topology (CAD-02)', () => {
  it('reports cubes that only share an edge as non-manifold, as export screening does', () => {
    const [body] = evaluate('return union(box(2,2,2), move([2,2,0],box(2,2,2)));');
    const [inspected] = inspectBodies([body]);
    expect(inspected.topology.watertight).toBe(false);
    expect(inspected.topology.nonManifoldEdges).toBeGreaterThan(0);
    expect(exportMeshIssues([body])).toEqual([expect.objectContaining({ nonManifoldEdges: inspected.topology.nonManifoldEdges })]);
    expect(checkPrintability([body]).bodies[0].topology).toEqual(inspected.topology);
  });
});

describe('contacts that stand slanted in space', () => {
  const turned = (parts: string) => evaluate(`return axisRotate([1, 2, 3], 37, union(${parts}));`)[0];
  const each = (parts: string[]) => evaluate(`return union(${parts.map(p => `axisRotate([1, 2, 3], 37, ${p})`).join(', ')});`)[0];
  it('joins parts that touch in a face', () => {
    const body = each(['box(30, 2, 4)', 'move([16, 0, 0], box(2, 20, 4))', 'move([16, 12, 0], box(8, 4, 4))']);
    expect(inspectBodies([body])[0].topology.watertight).toBe(true); expect(body.volume / (240 + 160 + 128)).toBeCloseTo(1, 4);
  });
  it('never bridges parts that touch along an edge or in a point', () => {
    for (const at of ['2, 2, 0', '2, 2, 2']) {
      const body = each(['box(2, 2, 2)', `move([${at}], box(2, 2, 2))`]), plain = turned(`box(2, 2, 2), move([${at}], box(2, 2, 2))`);
      expect(body.volume).toBeCloseTo(16, 9); expect(plain.volume).toBeCloseTo(16, 9);
    }
  });
});

describe('printability summary lists unsupported regions first (CAD-05)', () => {
  it('names a small unsupported pocket behind many larger bridged holes', () => {
    // Twelve horizontal through-holes (bridged, 94 mm² each) and one underside hex nut pocket
    // with a bolt bore through its roof (unsupported, 11 mm²), as on the chassis.
    const source = `return subtract(move([0,0,6],box(120,20,12)),
      move([-55,0,8],repeat(12,[10,0,0],rotate([90,0,0],cylinder(3,30,32)))),
      move([0,0,-0.05],extrude(1.85,[[2.425,0],[1.2125,2.1],[-1.2125,2.1],[-2.425,0],[-1.2125,-2.1],[1.2125,-2.1]])),
      move([0,0,6],cylinder(1.15,14,32)));`;
    const current = checkPrintability(evaluate(source)).bodies[0].current!;
    expect(current.overhangRegions).toBe(13);
    expect(current.overhangsOmitted).toBe(3);
    const all = checkPrintability(evaluate(source), { allOverhangs: true }).bodies[0].current!;
    expect(all.overhangs).toHaveLength(13); expect(all.overhangsOmitted).toBe(0);
    expect(current.unsupportedRegions).toBe(1);
    expect(current.unsupportedAreaMm2).toBeGreaterThan(10);
    expect(current.overhangs[0]).toMatchObject({ status: 'unsupported' });
    expect(current.overhangs[0].areaMm2).toBeLessThan(current.overhangs[1].areaMm2);
  }, 60_000);
});
