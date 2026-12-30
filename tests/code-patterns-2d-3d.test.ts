// SPDX-License-Identifier: BSD-3-Clause
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  CAD_SCRIPT_PATTERNS_DOCUMENT_VERSION,
  CAD_SCRIPT_REVISION,
  compileCode,
  createCadSession,
  exportJSCAD,
  exportOpenSCAD,
  parseDocument,
  scriptNumbersOfBody,
  serializeDocument,
} from '@brickwright/cad-core';
import type { CadDocument, CodeProgram } from '@brickwright/cad-core';
import { createGeometryKernel } from '@brickwright/cad-geometry';
import type { GeometryKernel } from '@brickwright/cad-geometry';
import { createExactBackend } from '@brickwright/cad-exact';
import type { ExactBackend } from '@brickwright/cad-exact';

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
  session.addCode(programOf(source), 'Pattern test');
  return session.state.document;
};

describe('CAD Script pattern & symmetry combinators (v122)', () => {
  it('evaluates 3D polarRepeat for full turns, partial sweeps, and non-Z axes on Manifold and Exact B-rep', () => {
    const fullDoc = buildDoc('return polarRepeat(6, [0, 0, 1], move([18, 0, 0], cylinder(2, 10, 48)));');
    const expectedFull = 6 * Math.PI * 4 * 10;
    const meshFull = manifold.evaluate(fullDoc).bodies[0];
    expect(Math.abs(meshFull.volume - expectedFull) / expectedFull).toBeLessThan(0.005);
    expect(exact.measure(fullDoc).bodies[0].volume).toBeCloseTo(expectedFull, 3);
    const fullCyls = exact.faces(fullDoc, fullDoc.roots).bodies[0].faces.filter(f => f.surface === 'cylinder');
    expect(fullCyls).toHaveLength(6);
    for (const c of fullCyls) expect(c.radius).toBeCloseTo(2, 6);

    // Partial 180-degree sweep distributes 4 copies inclusively at 0, 60, 120, 180 deg.
    const partialDoc = buildDoc('return polarRepeat(4, [0, 0, 1], move([18, 0, 0], box(4, 4, 6)), 180);');
    const partialBody = manifold.evaluate(partialDoc).bodies[0];
    expect(partialBody.volume).toBeCloseTo(4 * 96, 2);
    expect(exact.measure(partialDoc).bodies[0].volume).toBeCloseTo(384, 3);
    expect(partialBody.bounds.min[1]).toBeCloseTo(-2, 4);
    expect(partialBody.bounds.max[1]).toBeGreaterThan(17);

    // Non-Z axis (+X).
    const axisXDoc = buildDoc('return polarRepeat(4, [1, 0, 0], move([0, 10, 0], box(4, 4, 4)));');
    expect(exact.measure(axisXDoc).bodies[0].volume).toBeCloseTo(256, 3);
    expect(manifold.evaluate(axisXDoc).volume).toBeCloseTo(256, 2);

    // count = 1 passes child through directly.
    const singleDoc = buildDoc('return polarRepeat(1, [0, 0, 1], box(4, 5, 6));');
    expect(manifold.evaluate(singleDoc).volume).toBeCloseTo(120, 3);
  });

  it('evaluates 2D polarRepeat2d and preserves true analytical circular/slot faces in exact B-rep', () => {
    const flangeDoc = buildDoc(
      'let ring = subtract2d(circle2d(24, 64), polarRepeat2d(6, move2d(16, 0, circle2d(2.5, 48))));\n' +
        'return extrudeProfile(6, ring);',
    );
    const expectedVol = 6 * (Math.PI * 24 * 24 - 6 * Math.PI * 6.25);
    expect(exact.measure(flangeDoc).bodies[0].volume).toBeCloseTo(expectedVol, 2);
    expect(Math.abs(manifold.evaluate(flangeDoc).volume - expectedVol) / expectedVol).toBeLessThan(0.005);
    const cyls = exact.faces(flangeDoc, flangeDoc.roots).bodies[0].faces.filter(f => f.surface === 'cylinder');
    expect(cyls).toHaveLength(7);

    // Partial arc of 3 slots across 180 degrees -> 6 true cylindrical end faces of radius 1.5.
    const slotsDoc = buildDoc('return extrudeProfile(4, polarRepeat2d(3, move2d(14, 0, slot2d(8, 3, 48)), 180));');
    const slotCyls = exact.faces(slotsDoc, slotsDoc.roots).bodies[0].faces.filter(f => f.surface === 'cylinder');
    expect(slotCyls).toHaveLength(6);
    for (const c of slotCyls) expect(c.radius).toBeCloseTo(1.5, 6);
  });

  it('evaluates 2D repeat2d for linear vent arrays and nested 2D grids', () => {
    const ventDoc = buildDoc(
      'let plate = roundedRectangle2d(50, 30, 4, 64);\n' +
        'let vents = move2d(0, -9, repeat2d(4, 0, 6, slot2d(24, 3, 48)));\n' +
        'return extrudeProfile(4, subtract2d(plate, vents));',
    );
    const expectedVol = 4 * (50 * 30 - (4 - Math.PI) * 16 - 4 * (21 * 3 + Math.PI * 2.25));
    expect(exact.measure(ventDoc).bodies[0].volume).toBeCloseTo(expectedVol, 2);
    expect(Math.abs(manifold.evaluate(ventDoc).volume - expectedVol) / expectedVol).toBeLessThan(0.002);
    const cyls = exact.faces(ventDoc, ventDoc.roots).bodies[0].faces.filter(f => f.surface === 'cylinder');
    // 4 outer corners (R=4) + 8 slot end caps (R=1.5) = 12 cylindrical faces.
    expect(cyls).toHaveLength(12);

    // Nested 3x2 hole grid -> 6 cylindrical faces.
    const gridDoc = buildDoc('return extrudeProfile(5, repeat2d(3, 10, 0, repeat2d(2, 0, 10, circle2d(2, 48))));');
    expect(exact.measure(gridDoc).bodies[0].volume).toBeCloseTo(5 * 6 * Math.PI * 4, 2);
    expect(exact.faces(gridDoc, gridDoc.roots).bodies[0].faces.filter(f => f.surface === 'cylinder')).toHaveLength(6);
  });

  it('evaluates 2D mirror2d cleanly across cardinal and diagonal axes on Manifold and Exact B-rep', () => {
    const symDoc = buildDoc(
      'let half = union2d(move2d(12, 4, slot2d(10, 4, 48)), move2d(12, -4, rectangle2d(8, 4, true)));\n' +
        'return extrudeProfile(5, union2d(half, mirror2d(1, 0, half)));',
    );
    const expectedVol = 2 * 5 * (6 * 4 + Math.PI * 4 + 32);
    const mesh = manifold.evaluate(symDoc).bodies[0];
    expect(Math.abs(mesh.volume - expectedVol) / expectedVol).toBeLessThan(0.003);
    expect(mesh.bounds.min[0]).toBeCloseTo(-17, 4);
    expect(mesh.bounds.max[0]).toBeCloseTo(17, 4);
    expect(exact.measure(symDoc).bodies[0].volume).toBeCloseTo(expectedVol, 2);
    const cyls = exact.faces(symDoc, symDoc.roots).bodies[0].faces.filter(f => f.surface === 'cylinder');
    expect(cyls).toHaveLength(4);
    for (const c of cyls) expect(c.radius).toBeCloseTo(2, 6);

    // Diagonal reflection across y = -x (normal [1, 1]): maps (10, 0) to (0, -10).
    const diagDoc = buildDoc('return extrudeProfile(4, mirror2d(1, 1, move2d(10, 0, rectangle2d(4, 2, true))));');
    const diagBody = manifold.evaluate(diagDoc).bodies[0];
    expect(diagBody.volume).toBeCloseTo(32, 3);
    expect(exact.measure(diagDoc).bodies[0].volume).toBeCloseTo(32, 3);
    expect(diagBody.bounds.min[0]).toBeCloseTo(-1, 4);
    expect(diagBody.bounds.max[0]).toBeCloseTo(1, 4);
    expect(diagBody.bounds.min[1]).toBeCloseTo(-12, 4);
    expect(diagBody.bounds.max[1]).toBeCloseTo(-8, 4);
  });

  it('exposes direct-edit script numbers and exports OpenSCAD/JSCAD snapshots cleanly', () => {
    const source =
      'let p = union2d(repeat2d(3, 8, 0, circle2d(1.5)), polarRepeat2d(4, move2d(12, 0, circle2d(2)), 180));\n' +
      'return union(extrudeProfile(4, mirror2d(0, 1, p)), polarRepeat(3, [0, 0, 1], move([20, 0, 2], box(3, 3, 4)), 120));';
    const session = createCadSession();
    const id = session.addCode(programOf(source), 'Patterned');
    const nums = scriptNumbersOfBody(session.state.document, id);
    expect(nums.filter(n => n.label === 'Count').map(n => n.value)).toEqual([3, 4, 3]);
    expect(nums.filter(n => n.label === 'Sweep angle').map(n => n.value)).toEqual([180, 120]);
    expect(nums.find(n => n.label === 'Spacing X')?.value).toBe(8);
    expect(nums.find(n => n.label === 'Spacing Y')?.value).toBe(0);

    const scad = exportOpenSCAD(programOf(source));
    const jscad = exportJSCAD(programOf(source));
    expect(scad).toContain('multmatrix(');
    expect(scad).toContain('rotate(a=');
    expect(jscad).toContain('transform(');
    expect(jscad).toContain('rotateZ(');
  });

  it('gates v122 documents, refuses downgrade to v121, and rejects invalid arguments', () => {
    expect(compileCode(programOf('return box(10, 10, 10);')).usesPatterns).toBe(false);
    const cases = [
      'return polarRepeat(4, [0, 0, 1], move([10, 0, 0], box(2, 2, 2)));',
      'return extrudeProfile(4, polarRepeat2d(4, move2d(10, 0, circle2d(2))));',
      'return extrudeProfile(4, repeat2d(3, 6, 0, circle2d(2)));',
      'return extrudeProfile(4, mirror2d(1, 0, move2d(5, 0, rectangle2d(4, 4, true))));',
    ];
    for (const source of cases) {
      expect(compileCode(programOf(source)).usesPatterns).toBe(true);
      const session = createCadSession();
      session.addCode(programOf(source), 'Pattern');
      expect(session.state.document.version).toBe(CAD_SCRIPT_PATTERNS_DOCUMENT_VERSION);
      expect(session.state.document.version).toBe(122);
      expect(parseDocument(serializeDocument(session.state.document)).version).toBe(122);

      const downgraded = JSON.parse(serializeDocument(session.state.document));
      downgraded.version = 121;
      expect(() => parseDocument(JSON.stringify(downgraded))).toThrow(/document version 122/);
    }

    expect(() => compileCode(programOf('return polarRepeat(4, [0, 0, 0], box(2, 2, 2));'))).toThrow(/nonzero/);
    expect(() => compileCode(programOf('return polarRepeat(4, [0, 0, 1], box(2, 2, 2), 0);'))).toThrow(/nonzero/);
    expect(() => compileCode(programOf('return extrudeProfile(4, polarRepeat2d(4, circle2d(2), 0));'))).toThrow(/nonzero/);
    expect(() => compileCode(programOf('return extrudeProfile(4, mirror2d(0, 0, circle2d(2)));'))).toThrow(/nonzero/);
    expect(() => compileCode(programOf('return extrudeProfile(4, repeat2d(0, 5, 0, circle2d(2)));'))).toThrow();
  });
});
