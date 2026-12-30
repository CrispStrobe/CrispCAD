// SPDX-License-Identifier: BSD-3-Clause
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  createCadSession,
  createRegularPolygonProfile,
  createRoundedRectangleProfile,
  createSlotProfile,
} from '@brickwright/cad-core';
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

describe('createRoundedRectangleProfile & sketch-modify shape helpers (P55)', () => {
  it('creates an exact 4-arc rounded rectangle extrusion with 4 true cylindrical faces', () => {
    const profile = createRoundedRectangleProfile(40, 24, 5);
    expect(profile.points).toHaveLength(8);
    expect(profile.bulges).toEqual([
      0,
      Math.SQRT2 - 1,
      0,
      Math.SQRT2 - 1,
      0,
      Math.SQRT2 - 1,
      0,
      Math.SQRT2 - 1,
    ]);

    const session = createCadSession();
    session.addSketchExtrusion(profile, { name: 'RoundedPlate', distance: 8 });
    const doc = session.state.document;

    const expectedVol = 8 * (40 * 24 - (4 - Math.PI) * 25);
    expect(exact.measure(doc).bodies[0].volume).toBeCloseTo(expectedVol, 2);
    expect(Math.abs(manifold.evaluate(doc).volume - expectedVol) / expectedVol).toBeLessThan(0.005);

    const cyls = exact.faces(doc, doc.roots).bodies[0].faces.filter(f => f.surface === 'cylinder');
    expect(cyls).toHaveLength(4);
    for (const cyl of cyls) expect(cyl.radius).toBeCloseTo(5, 5);
  });

  it('handles sharp, horizontal/vertical stadium, circle, and rotated degeneracies', () => {
    const sharp = createRoundedRectangleProfile(20, 10, 0);
    expect(sharp.points).toHaveLength(4);
    expect(sharp.bulges).toBeUndefined();

    const horizPill = createRoundedRectangleProfile(20, 10, 5);
    expect(horizPill.points).toHaveLength(4);
    expect(horizPill.bulges).toEqual([0, 1, 0, 1]);

    const vertPill = createRoundedRectangleProfile(10, 20, 5);
    expect(vertPill.points).toHaveLength(4);
    expect(vertPill.bulges).toEqual([0, 1, 0, 1]);

    const circle = createRoundedRectangleProfile(10, 10, 5);
    expect(circle.points).toHaveLength(2);
    expect(circle.bulges).toEqual([1, 1]);

    const rotated = createRoundedRectangleProfile(20, 10, 2, [0, 0], 90);
    const xs = rotated.points.map(p => p[0]);
    const ys = rotated.points.map(p => p[1]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(10, 5);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(20, 5);
  });

  it('rejects invalid dimensions and supports rotated slots and across-flats polygons', () => {
    expect(() => createRoundedRectangleProfile(0, 10, 2)).toThrow(/positive/);
    expect(() => createRoundedRectangleProfile(20, 10, 6)).toThrow(/Corner radius exceeds/);

    const slot = createSlotProfile(20, 8, [0, 0], 90);
    expect(slot.bulges).toEqual([0, 1, 0, 1]);
    const slotYs = slot.points.map(p => p[1]);
    expect(Math.max(...slotYs) - Math.min(...slotYs)).toBeCloseTo(12, 5);

    // 6-sided hex nut across flats 7 mm (apothem = 3.5 mm), rotated 30 deg -> flat top/bottom at y = +/-3.5 mm.
    const hex = createRegularPolygonProfile(6, 3.5, [0, 0], true, 30);
    expect(hex.points).toHaveLength(6);
    const hexXs = hex.points.map(p => p[0]);
    expect(Math.max(...hexXs) - Math.min(...hexXs)).toBeCloseTo(7, 5);
  });
});
