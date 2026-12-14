// SPDX-License-Identifier: BSD-3-Clause
// kernelCAD operations added to the converter on 2026-12-14, against values worked out by hand. Signs and
// angles follow kernelCAD's own lowering (replicad's 2D pen; pattern angle = angleDeg / count).
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createCadSession, importKernelCAD, kernelCADFragment, stripKcadTypes } from '@brickwright/cad-core';
import { createGeometryKernel, inspectBodies, type GeometryKernel } from '@brickwright/cad-geometry';

let kernel: GeometryKernel;
beforeAll(async () => { kernel = await createGeometryKernel({ wasmBinary: readFileSync('node_modules/manifold-3d/manifold.wasm') }); });
const build = (source: string) => { const [b] = kernel.evaluate(kernelCADFragment(importKernelCAD(source, {}, { ownWork: true }), 'x')).bodies, [i] = inspectBodies([b]); expect(i.topology.watertight).toBe(true); return { v: b.volume, min: b.bounds.min, max: b.bounds.max }; };
/** Curves are drawn as chords, which stay within this share of the true area. */
const near = (value: number, wanted: number, share = 0.004) => expect(Math.abs(value / wanted - 1), `${value} for ${wanted}`).toBeLessThan(share);

describe('path segments', () => {
  // Along the bottom edge from (0,0) to (10,0), then closed over (10,10), (0,10).
  const over = (segment: string) => build(`return path().moveTo(0, 0).${segment}.lineTo(10, 10).lineTo(0, 10).close().extrude(1);`);
  const cap = (h: number, c = 10) => { const r = (c * c / 4 + h * h) / (2 * h), a = 2 * Math.atan(2 * h / c) * 2; return r * r * (a - Math.sin(a)) / 2; };
  it('bends arcs to the side kernelCAD does', () => {
    const left = over('sagittaArc(10, 0, 2)'); near(left.v, 100 - cap(2)); expect(left.min[1]).toBeCloseTo(0, 6);
    const right = over('sagittaArc(10, 0, -2)'); near(right.v, 100 + cap(2)); expect(right.min[1]).toBeCloseTo(-2, 2);
    const bulge = over('bulgeArc(10, 0, 1)'); near(bulge.v, 100 + Math.PI * 25 / 2); expect(bulge.min[1]).toBeCloseTo(-5, 2);
    near(over('radiusArc(10, 0, 13)').v, 100 - cap(1)); near(over('radiusArc(10, 0, -13)').v, 100 + cap(1));
    expect(() => over('radiusArc(10, 0, 4)')).toThrow(/smaller than half/);
  });
  it('continues tangents through lines and arcs', () => {
    // A half circle from the end of an edge, then the straight way back: a stadium half.
    near(build('return path().moveTo(0, 0).lineTo(10, 0).tangentArc(10, 6).lineTo(0, 6).close().extrude(1);').v, 60 + Math.PI * 9 / 2);
    // Two quarter arcs in a row make the same half circle.
    near(build('return path().moveTo(0, 0).lineTo(10, 0).tangentArc(13, 3).tangentArc(10, 6).lineTo(0, 6).close().extrude(1);').v, 60 + Math.PI * 9 / 2);
  });
  it('draws Bézier curves, ellipses and slots', () => {
    near(over('quadraticTo([5, -6], [10, 0])').v, 100 + 2 / 3 * 10 * 3); // parabola: two thirds of its box
    near(over('bezierTo([0, -4], [10, -4], [10, 0])').v, 100 + 3 / 5 * 4 * 10);
    near(build('return path().ellipse(1, 2, 8, 3, { rotationDeg: 90 }).extrude(2);').v, 2 * Math.PI * 24);
    expect(build('return path().ellipse(1, 2, 8, 3, { rotationDeg: 90 }).extrude(2);').max[1]).toBeCloseTo(10, 6);
    near(build('return path().moveTo(20, 0).ellipseArc(0, 10, 20, 10).lineTo(0, 0).close().extrude(1);').v, Math.PI * 200 / 4);
    for (const o of ['length: 30', 'centerDistance: 20']) { const s = build(`return path().slot(0, 0, { width: 10, ${o} }).extrude(1);`); near(s.v, 200 + Math.PI * 25); expect(s.max[0]).toBeCloseTo(15, 6); }
  });
});

describe('sketches', () => {
  const square = 'path().moveTo(0, 0).lineTo(10, 0).lineTo(10, 10).lineTo(0, 10).close()';
  it('moves, turns, scales and reflects', () => {
    expect(build(`return ${square}.translate(5, 1).rotate(90).extrude(1);`)).toMatchObject({ min: [-11, 5, 0], max: [-1, 15, 1] });
    expect(build(`return ${square}.scale(2, [10, 10]).extrude(1);`)).toMatchObject({ min: [-10, -10, 0], max: [10, 10, 1] });
    expect(build(`return ${square}.reflect({ axis: 'y', offset: 20 }).extrude(1);`)).toMatchObject({ min: [30, 0, 0], max: [40, 10, 1] });
    expect(build(`return ${square}.reflect('x').extrude(1);`).min[1]).toBeCloseTo(-10, 9);
  });
  it('offsets and combines', () => {
    near(build(`return (await ${square}.offset(2)).extrude(1);`).v, 100 + 80 + Math.PI * 4); near(build(`return (await ${square}.offset(2, { corners: 'sharp' })).extrude(1);`).v, 196, 1e-9);
    near(build(`return (await ${square}.offset(-2)).extrude(1);`).v, 36, 1e-9);
    near(build(`return (await ${square}.subtract(path().circle(5, 5, 3))).extrude(2);`).v, 200 - 18 * Math.PI);
    near(build(`return (await ${square}.intersect(${square}.translate(4, 4))).translate(1, 0).extrude(1);`).v, 36, 1e-9);
  });
  it('extrudes with a taper, a twist and about the middle, and revolves about the middle', () => {
    const top = 10 - 2 * 10 * Math.tan(3 * Math.PI / 180); near(build(`return ${square}.extrude(10, { taperDeg: 3 });`).v, 10 / 3 * (100 + top * top + 10 * top), 1e-6);
    const r = 5 + 4 * Math.tan(10 * Math.PI / 180); near(build('return path().circle(0, 0, 5).extrude(4, { taperDeg: -10 });').v, Math.PI * 4 / 3 * (25 + r * r + 5 * r));
    expect(() => build(`return ${square}.extrude(100, { taperDeg: 5 });`)).toThrow(/closes the profile/);
    expect(build(`return ${square}.extrude(8, { symmetric: true });`)).toMatchObject({ min: [0, 0, -4], max: [10, 10, 4] });
    near(build('return extrudeRect(10, 4, 20, { twistAngle: 90 });').v, 800, 0.01);
    const elbow = build('return path().moveTo(20, 0).lineTo(30, 0).lineTo(30, 5).lineTo(20, 5).close().revolve({ angleDeg: 90, symmetric: true });'); near(elbow.v, Math.PI * 500 / 4 * 5); expect(elbow.min[1]).toBeCloseTo(-elbow.max[1], 6);
  });
  it('writes text', () => {
    const text = build("return sketch.text('HI', { size: 10, align: 'center', position: [40, 15] }).extrude(1.5);");
    expect((text.min[0] + text.max[0]) / 2).toBeCloseTo(40, 0); expect(text.min[1]).toBeCloseTo(15, 1); expect(text.max[1] - text.min[1]).toBeGreaterThan(8); expect(text.max[2]).toBeCloseTo(1.5, 9);
  });
});

describe('solids', () => {
  it('repeats in rows, grids and circles', () => {
    expect(build('return box(2, 2, 2).patternLinear({ count: 4, direction: [1, 0, 0], spacing: 5 });')).toMatchObject({ v: 32, max: [17, 2, 2] });
    expect(build('return box(2, 2, 2).patternGrid({ x: { count: 3, direction: [1, 0, 0], spacing: 4 }, y: { count: 2, direction: [0, 1, 0], spacing: 6 } });')).toMatchObject({ v: 48, max: [10, 8, 2] });
    const ring = build("return box(2, 2, 2, true).translate(20, 0, 0).patternCircular({ count: 4, axis: 'Z' });"); near(ring.v, 32, 1e-6); expect(ring.min[1]).toBeCloseTo(-21, 6);
    const half = build("return box(2, 2, 2, true).translate(20, 0, 0).patternCircular({ count: 2, axis: 'Z', angleDeg: 180 });"); near(half.v, 16, 1e-6); expect(half.max[1]).toBeCloseTo(21, 6); expect(half.min[0]).toBeCloseTo(-1, 6);
    expect(build("return box(2, 2, 2).patternCircular({ count: 2, axis: 'Z', pivot: [10, 1, 0] });").max[0]).toBeCloseTo(20, 6);
  });
  it('reflects, splits and places', () => {
    expect(build("return box(2, 3, 4).reflect({ plane: 'yz', offset: 10 });")).toMatchObject({ v: 24, min: [18, 0, 0], max: [20, 3, 4] });
    const pair = build('return box(2, 3, 4).mirror({ origin: [5, 0, 0], normal: [2, 0, 0] });'); near(pair.v, 48, 1e-9); expect(pair.max[0]).toBeCloseTo(10, 9);
    near(build('return box(10, 10, 10).splitByPlane([0, 0, 2], 6)[0];').v, 700, 1e-6); near(build('return box(10, 10, 10).splitByPlane([0, 0, 2], 6)[1];').v, 300, 1e-6);
    near(build('return box(10, 10, 10).splitByPlane([1, 1, 0], 10)[0];').v, 500, 1e-5);
    near(build("return box(4, 4, 4).split(box(4, 4, 4).translate(1, 0, 0), { keep: 'b_only' });").v, 16, 1e-9);
    expect(build('return (await box(4, 6, 8).translate(9, 9, 9).seatOnFloor());')).toMatchObject({ min: [-2, -3, 0], max: [2, 3, 8] });
    expect(build('return (await box(4, 6, 8).recenter({ z: false })).translate(20, 0, 0);')).toMatchObject({ min: [18, -3, 0], max: [22, 3, 8] });
  });
  it('joins a bent rib to its base, and takes ParamRef arithmetic', () => {
    near(build('return rib(box(40, 30, 10), [[5, 15], [35, 15]], { thickness: 2, height: 20, startZ: 9.9 });').v, 12000 + 60 * 19.9, 1e-6);
    near(build('return rib(box(40, 30, 1), [[5, 5], [35, 5], [35, 25]], { thickness: 2, height: 3, startZ: 1 });').v, 1200 + 3 * 100, 1e-6);
    expect(build("const w = param('w', 6); return union(box(w.add(4).min(8), w.clamp(0, 5), w.subtract(9).abs()), box(1, 1, 1));").v).toBeCloseTo(8 * 5 * 3, 9);
  });
});

it('names repeated solids when a script would not fit, with the same result', () => {
  const pegs = (n: number) => `const peg = cylinder(8, 2).union(cylinder(2, 3)).subtract(box(1, 1, 20, true));\nlet plate = box(400, 400, 2);\nfor (let i = 0; i < ${n}; i++) plate = plate.union(peg.translate(10 + 8 * (i % 45), 10 + 8 * Math.floor(i / 45), 1));\nreturn plate;`;
  const few = importKernelCAD(pegs(5), {}, { ownWork: true }).parts[0].program.source, many = importKernelCAD(pegs(200), {}, { ownWork: true }).parts[0].program.source;
  expect(few).toMatch(/^return /); expect(many).toMatch(/^let part1 = /); expect(many.length).toBeLessThan(32768);
  const one = build(pegs(5)).v - 800 * 400, all = build(pegs(200)).v - 800 * 400; near(all, one * 40, 1e-4);
});

it('builds the UNO case from its kernelCAD scripts as from its CAD Scripts', () => {
  for (const name of ['base', 'lid']) {
    const read = (ext: string) => readFileSync(`examples/uno-r3-lego-case/${name}.${ext}`, 'utf8');
    const session = createCadSession(); session.addCode({ version: 1, language: 'brickwright-cad-script', source: read('cadcode'), parameters: {} });
    const own = kernel.evaluate(session.state.document).bodies[0], other = build(stripKcadTypes(read('kcad.ts')));
    near(other.v, own.volume, 0.001); for (let i = 0; i < 3; i++) { expect(other.min[i]).toBeCloseTo(own.bounds.min[i], 3); expect(other.max[i]).toBeCloseTo(own.bounds.max[i], 3); }
  }
}, 60_000);
