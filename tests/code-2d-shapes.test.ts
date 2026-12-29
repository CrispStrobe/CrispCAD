// SPDX-License-Identifier: BSD-3-Clause
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  CAD_SCRIPT_2D_SHAPES_DOCUMENT_VERSION,
  CAD_SCRIPT_REVISION,
  compileCode,
  createCadSession,
  parseDocument,
  serializeDocument,
} from '@brickwright/cad-core';
import type { CadDocument, CodeProgram, ExactDrawingData } from '@brickwright/cad-core';
import { createGeometryKernel } from '@brickwright/cad-geometry';
import type { GeometryKernel } from '@brickwright/cad-geometry';
import { createExactBackend, EXACT_LIMITS_TABLET, runExactRequest } from '@brickwright/cad-exact';
import type { ExactBackend } from '@brickwright/cad-exact';
import { projectExactAssembly } from '../packages/editor/src/exact-drawing-projection.js';

vi.setConfig({ testTimeout: 120_000 });

let exact: ExactBackend;
let manifold: GeometryKernel;

beforeAll(async () => {
  [exact, manifold] = await Promise.all([
    createExactBackend(),
    createGeometryKernel({ wasmBinary: readFileSync('node_modules/manifold-3d/manifold.wasm') }),
  ]);
}, 120_000);

const programOf = (source: string): CodeProgram => ({
  version: CAD_SCRIPT_REVISION,
  language: 'brickwright-cad-script',
  parameters: {},
  source,
});

const buildDoc = (source: string): CadDocument => {
  const session = createCadSession();
  session.addCode(programOf(source), 'Test shape');
  return session.state.document;
};

const drawingOf = (doc: CadDocument): ExactDrawingData => {
  const res = runExactRequest(exact, { operation: 'drawing', document: doc, bodies: [] }, 0, {
    limits: EXACT_LIMITS_TABLET,
  });
  if (res.operation !== 'drawing') throw new Error('unexpected exact drawing response');
  return { bodies: res.bodies, failures: res.failures };
};

describe('CAD Script 2D shape primitives (v121)', () => {
  it('builds slot2d with true cylindrical end faces in exact B-rep and handles degeneracies', () => {
    const doc = buildDoc('return extrudeProfile(10, slot2d(20, 8, 64));');
    const expectedVol = 10 * (12 * 8 + Math.PI * 16);

    const mesh = manifold.evaluate(doc).bodies[0];
    expect(Math.abs(mesh.volume - expectedVol) / expectedVol).toBeLessThan(0.0015);
    expect(exact.measure(doc).bodies[0].volume).toBeCloseTo(expectedVol, 3);
    expect(mesh.bounds.min[0]).toBeCloseTo(-10, 4);
    expect(mesh.bounds.max[0]).toBeCloseTo(10, 4);
    expect(mesh.bounds.min[1]).toBeCloseTo(-4, 4);
    expect(mesh.bounds.max[1]).toBeCloseTo(4, 4);

    const exactFaces = exact.faces(doc, doc.roots).bodies[0].faces;
    const cylinders = exactFaces.filter(f => f.surface === 'cylinder');
    expect(cylinders).toHaveLength(2);
    for (const cyl of cylinders) expect(cyl.radius).toBeCloseTo(4, 6);

    // Degeneracy: length === width produces a circle.
    const circleDoc = buildDoc('return extrudeProfile(5, slot2d(10, 10, 64));');
    const expectedCircleVol = 5 * Math.PI * 25;
    expect(Math.abs(manifold.evaluate(circleDoc).volume - expectedCircleVol) / expectedCircleVol).toBeLessThan(0.002);
    expect(exact.measure(circleDoc).bodies[0].volume).toBeCloseTo(expectedCircleVol, 3);
    const circleCyls = exact.faces(circleDoc, circleDoc.roots).bodies[0].faces.filter(f => f.surface === 'cylinder');
    expect(circleCyls).toHaveLength(1);
    expect(circleCyls[0].radius).toBeCloseTo(5, 6);

    // Zero size degrades cleanly to empty profile.
    const emptyDoc = buildDoc('return union(box(4, 4, 4), extrudeProfile(5, slot2d(10, 0)));');
    expect(manifold.evaluate(emptyDoc).volume).toBeCloseTo(64, 4);
  });

  it('builds roundedRectangle2d with 4 exact cylindrical corners and handles degeneracies', () => {
    const doc = buildDoc('return extrudeProfile(6, roundedRectangle2d(40, 24, 5, 64));');
    const expectedVol = 6 * (40 * 24 - (4 - Math.PI) * 25);

    const mesh = manifold.evaluate(doc).bodies[0];
    expect(Math.abs(mesh.volume - expectedVol) / expectedVol).toBeLessThan(0.0015);
    expect(exact.measure(doc).bodies[0].volume).toBeCloseTo(expectedVol, 3);
    expect(mesh.bounds.min[0]).toBeCloseTo(-20, 4);
    expect(mesh.bounds.max[0]).toBeCloseTo(20, 4);
    expect(mesh.bounds.min[1]).toBeCloseTo(-12, 4);
    expect(mesh.bounds.max[1]).toBeCloseTo(12, 4);

    const exactFaces = exact.faces(doc, doc.roots).bodies[0].faces;
    const cylinders = exactFaces.filter(f => f.surface === 'cylinder');
    expect(cylinders).toHaveLength(4);
    for (const cyl of cylinders) expect(cyl.radius).toBeCloseTo(5, 6);

    // radius = 0 -> sharp rectangle.
    const sharpDoc = buildDoc('return extrudeProfile(4, roundedRectangle2d(20, 10, 0));');
    expect(manifold.evaluate(sharpDoc).volume).toBeCloseTo(800, 4);

    // 2 * radius === depth -> horizontal stadium (2 cylindrical faces).
    const pillVol = 4 * (10 * 10 + Math.PI * 25);
    const horizPill = buildDoc('return extrudeProfile(4, roundedRectangle2d(20, 10, 5, 64));');
    expect(Math.abs(manifold.evaluate(horizPill).volume - pillVol) / pillVol).toBeLessThan(0.0015);
    expect(exact.measure(horizPill).bodies[0].volume).toBeCloseTo(pillVol, 3);
    expect(exact.faces(horizPill, horizPill.roots).bodies[0].faces.filter(f => f.surface === 'cylinder')).toHaveLength(2);

    // 2 * radius === width -> vertical stadium (2 cylindrical faces).
    const vertPill = buildDoc('return extrudeProfile(4, roundedRectangle2d(10, 20, 5, 64));');
    expect(Math.abs(manifold.evaluate(vertPill).volume - pillVol) / pillVol).toBeLessThan(0.0015);
    expect(exact.measure(vertPill).bodies[0].volume).toBeCloseTo(pillVol, 3);
    expect(exact.faces(vertPill, vertPill.roots).bodies[0].faces.filter(f => f.surface === 'cylinder')).toHaveLength(2);

    // width === depth === 2 * radius -> circle (1 cylindrical face).
    const circlePillVol = 4 * Math.PI * 25;
    const circlePill = buildDoc('return extrudeProfile(4, roundedRectangle2d(10, 10, 5, 64));');
    expect(Math.abs(manifold.evaluate(circlePill).volume - circlePillVol) / circlePillVol).toBeLessThan(0.002);
    expect(exact.measure(circlePill).bodies[0].volume).toBeCloseTo(circlePillVol, 3);
    expect(exact.faces(circlePill, circlePill.roots).bodies[0].faces.filter(f => f.surface === 'cylinder')).toHaveLength(1);
  });

  it('builds regularPolygon2d in across-flats (default) and across-corners modes', () => {
    // M4 hex nut pocket: 7 mm across flats, flat top/bottom edges at y = +/-3.5 mm.
    const hexDoc = buildDoc('return extrudeProfile(5, regularPolygon2d(6, 7));');
    const expectedHexVol = 5 * (Math.sqrt(3) / 2) * 49;
    const hexBody = manifold.evaluate(hexDoc).bodies[0];
    expect(hexBody.volume).toBeCloseTo(expectedHexVol, 2);
    expect(hexBody.bounds.min[1]).toBeCloseTo(-3.5, 4);
    expect(hexBody.bounds.max[1]).toBeCloseTo(3.5, 4);
    expect(hexBody.bounds.max[0]).toBeCloseTo(7 / Math.sqrt(3), 4);
    const hexFaces = exact.faces(hexDoc, hexDoc.roots).bodies[0].faces;
    expect(hexFaces.filter(f => f.surface === 'plane')).toHaveLength(8);

    // Across-corners mode: circumscribed diameter 10 mm -> radius 5 mm.
    const acDoc = buildDoc('return extrudeProfile(5, regularPolygon2d(6, 10, 1));');
    const acBody = manifold.evaluate(acDoc).bodies[0];
    expect(acBody.volume).toBeCloseTo(5 * ((3 * Math.sqrt(3)) / 2) * 25, 2);
    expect(acBody.bounds.max[0]).toBeCloseTo(5, 4);

    // Odd-sided regular triangle (sides = 3, acrossFlats = 10 -> inradius 5 -> area = 3*sqrt(3)*25).
    const triDoc = buildDoc('return extrudeProfile(4, regularPolygon2d(3, 10));');
    expect(manifold.evaluate(triDoc).volume).toBeCloseTo(4 * 3 * Math.sqrt(3) * 25, 1);
  });

  it('preserves exact circular arcs in 2D technical drawing projections', () => {
    const doc = buildDoc(
      'let plate = roundedRectangle2d(40, 24, 5);\n' +
        'let holes = union2d(move2d(-10, 0, slot2d(10, 4)), move2d(10, 0, regularPolygon2d(6, 7)));\n' +
        'return extrudeProfile(8, subtract2d(plate, holes));',
    );
    const projection = projectExactAssembly(manifold.evaluate(doc), drawingOf(doc));
    // View 0 is the Top view (looking down -Z), which shows all 4 corner arcs (R=5) and 2 slot end arcs (R=2).
    const topArcs = projection.lines[0].arcs.filter(a => !a.hidden);
    const r5Arcs = topArcs.filter(a => Math.abs(a.radius - 5) < 1e-4);
    const r2Arcs = topArcs.filter(a => Math.abs(a.radius - 2) < 1e-4);
    expect(r5Arcs.length).toBeGreaterThanOrEqual(4);
    expect(r2Arcs.length).toBeGreaterThanOrEqual(2);
  });

  it('gates v121 documents and refuses downgrade to v120', () => {
    expect(compileCode(programOf('return extrudeProfile(4, rectangle2d(10, 10));')).usesShapes2d).toBe(false);
    for (const call of ['slot2d(12, 4)', 'roundedRectangle2d(20, 10, 2)', 'regularPolygon2d(6, 8)']) {
      const source = `return extrudeProfile(4, ${call});`;
      expect(compileCode(programOf(source)).usesShapes2d).toBe(true);
      const session = createCadSession();
      session.addCode(programOf(source), 'Shape');
      expect(session.state.document.version).toBe(CAD_SCRIPT_2D_SHAPES_DOCUMENT_VERSION);
      expect(session.state.document.version).toBe(121);
      const roundTripped = parseDocument(serializeDocument(session.state.document));
      expect(roundTripped.version).toBe(121);

      const downgraded = JSON.parse(serializeDocument(session.state.document));
      downgraded.version = 120;
      expect(() => parseDocument(JSON.stringify(downgraded))).toThrow(/document version 121/);
    }
  });

  it('rejects invalid dimensions and argument domains explicitly', () => {
    expect(() => compileCode(programOf('return extrudeProfile(4, slot2d(4, 8));'))).toThrow(
      /Slot length must be at least its width/,
    );
    expect(() => compileCode(programOf('return extrudeProfile(4, roundedRectangle2d(20, 10, 6));'))).toThrow(
      /Corner radius exceeds half the smallest side/,
    );
    expect(() => compileCode(programOf('return extrudeProfile(4, regularPolygon2d(2, 10));'))).toThrow();
    expect(() => compileCode(programOf('return extrudeProfile(4, regularPolygon2d(65, 10));'))).toThrow();
    expect(() => compileCode(programOf('return extrudeProfile(4, regularPolygon2d(6, 10, 2));'))).toThrow();
  });
});
