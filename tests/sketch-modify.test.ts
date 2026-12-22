// SPDX-License-Identifier: BSD-3-Clause
import { describe, expect, it } from 'vitest';
import {
  chamferSketchProfile,
  createDocument,
  createRegularPolygonProfile,
  createSlotProfile,
  evaluateSketch,
  filletSketchProfile,
  mirrorSketchProfile,
  patternSketchProfileCircular,
  patternSketchProfileLinear,
} from '@brickwright/cad-core';
import type { PlanarSketch, SketchProfile } from '@brickwright/cad-core';

function polygonArea(pts: readonly [number, number][]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

function evalProfile(profile: SketchProfile) {
  const doc = createDocument('Sketch test');
  const sketch: PlanarSketch = { version: 1, id: 'sk_1', name: 'Test', plane: 'XY', profile };
  return evaluateSketch(sketch, doc);
}

describe('2D Sketch Primitives & Modification Tools (P45d)', () => {
  it('creates an exact arc-ended stadium slot with expected area', () => {
    const slot = createSlotProfile(40, 10);
    expect(slot.kind).toBe('outline');
    expect(slot.bulges).toEqual([0, 1, 0, 1]);
    const ev = evalProfile(slot);
    // Exact area = straight (30 * 10) + circle (pi * 5^2) ≈ 378.54 mm²
    const expected = 30 * 10 + Math.PI * 25;
    expect(polygonArea(ev.contour)).toBeCloseTo(expected, 0);
  });

  it('creates inscribed and circumscribed regular polygons', () => {
    const hexIn = createRegularPolygonProfile(6, 10, [0, 0], false);
    expect(hexIn.points).toHaveLength(6);
    const evIn = evalProfile(hexIn);
    // Area of regular hexagon with circumradius 10 = (3*sqrt(3)/2)*100 ≈ 259.81
    expect(polygonArea(evIn.contour)).toBeCloseTo((3 * Math.sqrt(3) / 2) * 100, 2);

    const hexOut = createRegularPolygonProfile(6, 10, [0, 0], true);
    const evOut = evalProfile(hexOut);
    // Flat-to-flat apothem = 10 -> circumradius = 10/cos(30°)
    const rOut = 10 / Math.cos(Math.PI / 6);
    expect(polygonArea(evOut.contour)).toBeCloseTo((3 * Math.sqrt(3) / 2) * rOut * rOut, 2);
  });

  it('fillets and chamfers corners of a rectangle with exact tangent arcs / bevels', () => {
    const doc = createDocument('Corner test');
    const rect: SketchProfile = { kind: 'rectangle', id: 'r1', width: 40, depth: 20 };

    const filleted = filletSketchProfile(rect, doc, 4);
    expect(filleted.kind).toBe('outline');
    expect(filleted.points).toHaveLength(8);
    expect(filleted.bulges!.filter((b) => Math.abs(b) > 0.1)).toHaveLength(4);
    const evFillet = evalProfile(filleted);
    // Exact area = 40*20 - (4 - pi)*4^2 ≈ 786.265
    expect(polygonArea(evFillet.contour)).toBeCloseTo(800 - (4 - Math.PI) * 16, 0);

    const chamfered = chamferSketchProfile(rect, doc, 3);
    expect(chamfered.kind).toBe('outline');
    expect(chamfered.points).toHaveLength(8);
    const evChamfer = evalProfile(chamfered);
    // Exact area = 40*20 - 4*(0.5*3*3) = 800 - 18 = 782
    expect(polygonArea(evChamfer.contour)).toBeCloseTo(782, 3);
  });

  it('mirrors a profile (single and keepOriginal region) preserving exact orientation', () => {
    const doc = createDocument('Mirror test');
    const offCenter: SketchProfile = { kind: 'circle', id: 'c1', radius: 4, segments: 24, center: [15, 0] };

    const flipped = mirrorSketchProfile(offCenter, doc, 'X', 0, false);
    expect(flipped.kind).toBe('circle');
    if (flipped.kind === 'circle') {
      expect(flipped.center).toEqual([-15, 0]);
    }

    const both = mirrorSketchProfile(offCenter, doc, 'X', 0, true);
    expect(both.kind).toBe('region');
    if (both.kind === 'region') {
      expect(both.loops).toHaveLength(2);
    }
  });

  it('patterns a profile into linear and circular 2D regions', () => {
    const doc = createDocument('Pattern test');
    const hole: SketchProfile = { kind: 'circle', id: 'c2', radius: 3, segments: 24, center: [20, 0] };

    const lin = patternSketchProfileLinear(hole, doc, 3, 15, 2, 12);
    expect(lin.kind).toBe('region');
    if (lin.kind === 'region') {
      expect(lin.loops).toHaveLength(6);
    }

    const circ = patternSketchProfileCircular(hole, doc, 6, [0, 0], 360);
    expect(circ.kind).toBe('region');
    if (circ.kind === 'region') {
      expect(circ.loops).toHaveLength(6);
      // 4th copy (index 3) is at 180° -> [-20, 0]
      const fourth = circ.loops[3];
      expect(fourth.kind).toBe('circle');
      if (fourth.kind === 'circle') {
        expect(fourth.center[0]).toBeCloseTo(-20, 4);
        expect(fourth.center[1]).toBeCloseTo(0, 4);
      }
    }
  });
});
