// SPDX-License-Identifier: BSD-3-Clause
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { codeExampleProgram, createCadSession } from '@brickwright/cad-core';
import { createExactBackend } from '@brickwright/cad-exact';
import type { ExactBackend } from '@brickwright/cad-exact';
import { createGeometryKernel } from '@brickwright/cad-geometry';
import type { GeometryKernel } from '@brickwright/cad-geometry';

vi.setConfig({ testTimeout: 120_000 });

let exact: ExactBackend;
let manifold: GeometryKernel;

beforeAll(async () => {
  manifold = await createGeometryKernel({ wasmBinary: readFileSync('node_modules/manifold-3d/manifold.wasm') });
  exact = await createExactBackend({}, manifold);
}, 120_000);

function evalBoth(source: string) {
  const session = createCadSession();
  try {
    session.addCode({ version: 2, language: 'brickwright-cad-script', parameters: {}, source }, 'Part');
    const doc = session.state.document;
    const ex = exact.measure(doc).bodies[0];
    const mf = manifold.evaluate(doc).bodies[0];
    const faces = exact.faces(doc, doc.roots).bodies[0].faces;
    return { doc, exact: ex, mesh: mf, faces };
  } finally {
    session.dispose();
  }
}

function expectBoundsClose(
  a: { min: readonly number[]; max: readonly number[] },
  b: { min: readonly number[]; max: readonly number[] },
  tol = 0.2,
) {
  for (let i = 0; i < 3; i++) {
    expect(Math.abs(a.min[i] - b.min[i])).toBeLessThan(tol);
    expect(Math.abs(a.max[i] - b.max[i])).toBeLessThan(tol);
  }
}

describe('Exact B-rep CAD Script lowering: disk minkowski2d, tapered/twisted extrudeProfile, and slab prism hull', () => {
  it('lowers minkowski2d with disk and axis-aligned rectangle operands to exact B-rep with true cylindrical corners', () => {
    // 20x12 rectangle + r=3 disk -> 26x18 rounded rectangle with r=3 corners
    const rounded = evalBoth('return extrudeProfile(8, minkowski2d(rectangle2d(20, 12, true), circle2d(3, 64)));');
    const expectedVol = 8 * (26 * 18 - (4 - Math.PI) * 9);
    expect(rounded.exact.volume).toBeCloseTo(expectedVol, 3);
    expect(Math.abs(rounded.mesh.volume - expectedVol) / expectedVol).toBeLessThan(0.004);
    expectBoundsClose(rounded.exact.bounds, rounded.mesh.bounds, 0.05);
    const cyls = rounded.faces.filter(f => f.surface === 'cylinder');
    expect(cyls).toHaveLength(4);
    for (const c of cyls) expect(c.radius).toBeCloseTo(3, 5);
    // Stable offset/corner face naming
    expect(rounded.faces.every(f => !!f.name)).toBe(true);

    // Reversed argument order + translated disk shifts bounds cleanly
    const shifted = evalBoth('return extrudeProfile(5, minkowski2d(move2d(4, -3, circle2d(2, 64)), rectangle2d(10, 6, true)));');
    const shiftedVol = 5 * (14 * 10 - (4 - Math.PI) * 4);
    expect(shifted.exact.volume).toBeCloseTo(shiftedVol, 3);
    expect(shifted.exact.bounds.min[0]).toBeCloseTo(-3, 4);
    expect(shifted.exact.bounds.max[0]).toBeCloseTo(11, 4);
    expect(shifted.exact.bounds.min[1]).toBeCloseTo(-8, 4);
    expect(shifted.exact.bounds.max[1]).toBeCloseTo(2, 4);

    // Two disks -> single circle of summed radius
    const twoDisks = evalBoth('return extrudeProfile(6, minkowski2d(circle2d(3, 64), circle2d(2, 64)));');
    expect(twoDisks.exact.volume).toBeCloseTo(6 * Math.PI * 25, 3);
    expect(twoDisks.faces.filter(f => f.surface === 'cylinder')).toHaveLength(1);

    // Two axis-aligned rectangles -> exact summed rectangle
    const twoRects = evalBoth('return extrudeProfile(4, minkowski2d(rectangle2d(10, 6, true), rectangle2d(4, 2, true)));');
    expect(twoRects.exact.volume).toBeCloseTo(4 * 14 * 8, 4);

    // Concave L-shape + disk: outer corners rounded, reflex inner corner sharp (matches Manifold)
    const lShape = evalBoth(
      'return extrudeProfile(5, minkowski2d(union2d(rectangle2d(16, 6, false), rectangle2d(6, 16, false)), circle2d(2, 64)));',
    );
    expect(Math.abs(lShape.exact.volume - lShape.mesh.volume) / lShape.exact.volume).toBeLessThan(0.005);
    expectBoundsClose(lShape.exact.bounds, lShape.mesh.bounds, 0.05);

    // Profile with hole + disk: outer grows by +r, hole shrinks by -r
    const holed = evalBoth(
      'return extrudeProfile(5, minkowski2d(subtract2d(rectangle2d(24, 24, true), rectangle2d(10, 10, true)), circle2d(2, 64)));',
    );
    const holedExpected = 5 * ((28 * 28 - (4 - Math.PI) * 4) - 6 * 6);
    expect(holed.exact.volume).toBeCloseTo(holedExpected, 2);
    expect(Math.abs(holed.exact.volume - holed.mesh.volume) / holed.exact.volume).toBeLessThan(0.005);

    // Two convex polygons -> exact 2D Minkowski sum via convexHull2d
    const twoPolys = evalBoth(
      'return extrudeProfile(4, minkowski2d(polygon2d([[0,0],[8,0],[4,6]]), polygon2d([[0,0],[4,1],[1,4]])));',
    );
    expect(Math.abs(twoPolys.exact.volume - twoPolys.mesh.volume) / twoPolys.exact.volume).toBeLessThan(1e-6);
    expectBoundsClose(twoPolys.exact.bounds, twoPolys.mesh.bounds, 0.01);

    // Convex polygon + rotated rectangle + disk -> exact rounded Minkowski sum
    const polyRectDisk = evalBoth(
      'return extrudeProfile(5, minkowski2d(regularPolygon2d(6, 10), rotate2d(30, rectangle2d(6, 2, true)), circle2d(2, 48)));',
    );
    expect(Math.abs(polyRectDisk.exact.volume - polyRectDisk.mesh.volume) / polyRectDisk.exact.volume).toBeLessThan(0.005);
    expectBoundsClose(polyRectDisk.exact.bounds, polyRectDisk.mesh.bounds, 0.05);

    // Curved + non-disk curved Minkowski sum still refuses cleanly
    const session = createCadSession();
    session.addCode({
      version: 2,
      language: 'brickwright-cad-script',
      parameters: {},
      source: 'return extrudeProfile(4, minkowski2d(slot2d(12, 4, 32), slot2d(8, 4, 32)));',
    }, 'General');
    expect(() => exact.measure(session.state.document)).toThrow(/minkowski2d has no exact lowering/);
    session.dispose();
  });

  it('lowers tapered and twisted extrudeProfile to exact B-rep matching Manifold on centered, off-center, curved, and holed profiles', () => {
    // Uniform taper of centered rectangle: V = h/3 * A * (1 + s + s^2)
    const rectTaper = evalBoth('return extrudeProfile(15, rectangle2d(20, 10, true), 0, 1, 0.5);');
    expect(rectTaper.exact.volume).toBeCloseTo(15 / 3 * 200 * (1 + 0.5 + 0.25), 3);
    expectBoundsClose(rectTaper.exact.bounds, rectTaper.mesh.bounds, 0.05);

    // Uniform taper of circle -> true cone frustum
    const circTaper = evalBoth('return extrudeProfile(12, circle2d(6, 64), 0, 1, 0.5);');
    expect(circTaper.exact.volume).toBeCloseTo(12 / 3 * Math.PI * (36 + 18 + 9), 3);
    expect(circTaper.faces.some(f => f.surface === 'cone')).toBe(true);

    // Uniform taper of roundedRectangle2d (curved arcs!)
    const rrArea = 20 * 12 - (4 - Math.PI) * 9;
    const rrTaper = evalBoth('return extrudeProfile(10, roundedRectangle2d(20, 12, 3, 64), 0, 1, 0.7);');
    expect(rrTaper.exact.volume).toBeCloseTo(10 / 3 * rrArea * (1 + 0.7 + 0.49), 2);
    expect(Math.abs(rrTaper.exact.volume - rrTaper.mesh.volume) / rrTaper.exact.volume).toBeLessThan(0.005);

    // Uniform taper of OFF-CENTER profile (must scale about origin, matching Manifold!)
    const offCenter = evalBoth('return extrudeProfile(16, move2d(8, 3, rectangle2d(6, 4, true)), 0, 1, 0.5);');
    expect(offCenter.exact.volume).toBeCloseTo(16 / 3 * 24 * (1 + 0.5 + 0.25), 3);
    expectBoundsClose(offCenter.exact.bounds, offCenter.mesh.bounds, 0.05);

    // Uniform taper of holed profile (subtract2d)
    const holedTaper = evalBoth('return extrudeProfile(14, subtract2d(rectangle2d(20, 20, true), circle2d(4, 64)), 0, 1, 0.6);');
    const holedArea = 400 - Math.PI * 16;
    expect(holedTaper.exact.volume).toBeCloseTo(14 / 3 * holedArea * (1 + 0.6 + 0.36), 2);
    expect(Math.abs(holedTaper.exact.volume - holedTaper.mesh.volume) / holedTaper.exact.volume).toBeLessThan(0.005);

    // Non-uniform taper (sx != sy) on centered rectangle, off-center rectangle, and holed profile
    // For affine scaling by [1 + (sx-1)t, 1 + (sy-1)t], integral_0^1 (1 + a t)(1 + b t) dt = 1 + (a+b)/2 + ab/3
    const nonUnifVol = (area: number, h: number, sx: number, sy: number) => {
      const a = sx - 1, b = sy - 1;
      return h * area * (1 + (a + b) / 2 + (a * b) / 3);
    };
    const nuRect = evalBoth('return extrudeProfile(15, rectangle2d(20, 10, true), 0, 1, 0.5, 0.8);');
    expect(nuRect.exact.volume).toBeCloseTo(nonUnifVol(200, 15, 0.5, 0.8), 3);
    expectBoundsClose(nuRect.exact.bounds, nuRect.mesh.bounds, 0.05);

    const nuOff = evalBoth('return extrudeProfile(12, move2d(5, -2, rectangle2d(8, 6, true)), 0, 1, 0.6, 1.2);');
    expect(nuOff.exact.volume).toBeCloseTo(nonUnifVol(48, 12, 0.6, 1.2), 3);
    expectBoundsClose(nuOff.exact.bounds, nuOff.mesh.bounds, 0.05);

    const nuHole = evalBoth('return extrudeProfile(10, subtract2d(rectangle2d(20, 20, true), circle2d(4, 64)), 0, 1, 0.6, 0.8);');
    expect(nuHole.exact.volume).toBeCloseTo(nonUnifVol(400 - Math.PI * 16, 10, 0.6, 0.8), 2);
    expect(Math.abs(nuHole.exact.volume - nuHole.mesh.volume) / nuHole.exact.volume).toBeLessThan(0.005);

    // Point apex taper (scale 0) of centered circle -> exact cone
    const cone = evalBoth('return extrudeProfile(15, circle2d(6, 64), 0, 1, 0, 0);');
    expect(cone.exact.volume).toBeCloseTo(Math.PI * 36 * 15 / 3, 3);
    expect(cone.faces.some(f => f.surface === 'cone')).toBe(true);

    // Twisted extrusion of off-center rectangle -> verifies twist direction and volume vs Manifold
    const twisted = evalBoth('return extrudeProfile(40, move2d(6, 1, rectangle2d(4, 2, true)), 60, 24);');
    expect(twisted.exact.volume / 320).toBeCloseTo(1, 3);
    expectBoundsClose(twisted.exact.bounds, twisted.mesh.bounds, 0.15);

    // Twisted + uniformly tapered extrusion
    const twistTaper = evalBoth('return extrudeProfile(30, rectangle2d(10, 6, true), 45, 24, 0.6, 0.6);');
    expect(twistTaper.exact.volume / (30 / 3 * 60 * (1 + 0.6 + 0.36))).toBeCloseTo(1, 3);
    expectBoundsClose(twistTaper.exact.bounds, twistTaper.mesh.bounds, 0.15);
  });

  it('lowers co-planar-slab hulls of cylinders, boxes, and curved extrusions to exact B-rep with true cylindrical faces', () => {
    // 2 equal cylinders -> exact obround link
    const link = evalBoth('return hull(cylinder(5, 10, 64), move([20, 0, 0], cylinder(5, 10, 64)));');
    const linkVol = 10 * (20 * 10 + Math.PI * 25);
    expect(link.exact.volume).toBeCloseTo(linkVol, 3);
    expect(Math.abs(link.mesh.volume - linkVol) / linkVol).toBeLessThan(0.005);
    const linkCyls = link.faces.filter(f => f.surface === 'cylinder');
    expect(linkCyls).toHaveLength(2);
    for (const c of linkCyls) expect(c.radius).toBeCloseTo(5, 5);

    // 2 UNEQUAL cylinders -> exact tapered arm with true external tangent planes
    const arm = evalBoth('return hull(cylinder(8, 10, 64), move([24, 0, 0], cylinder(4, 10, 64)));');
    // Analytical area of convex hull of circles r1=8, r2=4 at distance d=24:
    // alpha = acos((r1-r2)/d), tangent len L = sqrt(d^2 - (r1-r2)^2)
    // Area = L*(r1+r2) + (pi - alpha)*r1^2 + alpha*r2^2
    const d = 24, r1 = 8, r2 = 4, alpha = Math.acos((r1 - r2) / d), L = Math.sqrt(d * d - (r1 - r2) ** 2);
    const armVol = 10 * (L * (r1 + r2) + (Math.PI - alpha) * r1 * r1 + alpha * r2 * r2);
    expect(arm.exact.volume).toBeCloseTo(armVol, 2);
    expect(Math.abs(arm.mesh.volume - armVol) / armVol).toBeLessThan(0.005);
    const armCyls = arm.faces.filter(f => f.surface === 'cylinder').map(f => f.radius!).sort((a, b) => a - b);
    expect(armCyls).toHaveLength(2);
    expect(armCyls[0]).toBeCloseTo(4, 4);
    expect(armCyls[1]).toBeCloseTo(8, 4);

    // 4-corner OpenSCAD rounded plate
    const plate = evalBoth(`
      return hull(
        move([-12, -8, 0], cylinder(3, 6, 64)),
        move([ 12, -8, 0], cylinder(3, 6, 64)),
        move([ 12,  8, 0], cylinder(3, 6, 64)),
        move([-12,  8, 0], cylinder(3, 6, 64))
      );
    `);
    const plateVol = 6 * (30 * 22 - (4 - Math.PI) * 9);
    expect(plate.exact.volume).toBeCloseTo(plateVol, 2);
    expect(plate.faces.filter(f => f.surface === 'cylinder')).toHaveLength(4);

    // Mixed box + cylinder sharing the same Z slab (tab-to-boss bracket)
    const tabBoss = evalBoth('return hull(box(12, 12, 8), move([20, 0, 0], cylinder(5, 8, 64)));');
    expect(Math.abs(tabBoss.exact.volume - tabBoss.mesh.volume) / tabBoss.exact.volume).toBeLessThan(0.005);
    expectBoundsClose(tabBoss.exact.bounds, tabBoss.mesh.bounds, 0.05);
    expect(tabBoss.faces.filter(f => f.surface === 'cylinder')).toHaveLength(1);

    // Rotated off-Z slab (along X axis)
    const alongX = evalBoth(
      'return hull(rotate([0, 90, 0], cylinder(5, 10, 64)), move([0, 20, 0], rotate([0, 90, 0], cylinder(5, 10, 64))));',
    );
    expect(alongX.exact.volume).toBeCloseTo(linkVol, 3);
    expectBoundsClose(alongX.exact.bounds, alongX.mesh.bounds, 0.05);
    expect(alongX.faces.filter(f => f.surface === 'cylinder')).toHaveLength(2);

    // Curved profile extrusion (slot2d) + cylinder on same Z slab [0, 8]
    const slotBoss = evalBoth(
      'return hull(extrudeProfile(8, slot2d(16, 6, 64)), move([0, 14, 4], cylinder(4, 8, 64)));',
    );
    expect(Math.abs(slotBoss.exact.volume - slotBoss.mesh.volume) / slotBoss.exact.volume).toBeLessThan(0.005);
    expectBoundsClose(slotBoss.exact.bounds, slotBoss.mesh.bounds, 0.05);

    // STEP export round-trip on unequal-cylinder hull preserves exact volume
    const step = exact.exportStep(arm.doc);
    expect(step.step).toMatch(/^ISO-10303-21;/);
    exact.kernel.scope(() => {
      const back = exact.kernel.importStep(step.step);
      expect(exact.kernel.volume(back)).toBeCloseTo(armVol, 2);
      return 0;
    });

    // Cylinders of different heights still refuse cleanly
    const bad = createCadSession();
    bad.addCode({
      version: 2,
      language: 'brickwright-cad-script',
      parameters: {},
      source: 'return hull(cylinder(5, 10, 48), move([20, 0, 0], cylinder(5, 14, 48)));',
    }, 'Uneven');
    expect(() => exact.measure(bad.state.document)).toThrow(/same start and end planes/);
    bad.dispose();

    // Pure polyhedral hull of differing heights continues to work via 3D convex hull
    const polyHull = evalBoth('return hull(box(10, 10, 4), move([0, 0, 10], box(4, 4, 2)));');
    expect(Math.abs(polyHull.exact.volume - polyHull.mesh.volume) / polyHull.exact.volume).toBeLessThan(1e-6);
  });

  it('lowers 2-sphere capsules (equal and unequal radii), contained spheres, and collinear equal spheres to exact B-rep', () => {
    // Equal-radius capsule along oblique 3D diagonal
    const dDiag = Math.hypot(12, 16, 20);
    const diag = evalBoth('return hull(sphere(5, 64), move([12, 16, 20], sphere(5, 64)));');
    const diagVol = (4 / 3) * Math.PI * 125 + Math.PI * 25 * dDiag;
    expect(diag.exact.volume).toBeCloseTo(diagVol, 2);
    expectBoundsClose(diag.exact.bounds, diag.mesh.bounds, 0.1);
    expect(diag.faces.filter(f => f.surface === 'sphere')).toHaveLength(2);
    expect(diag.faces.filter(f => f.surface === 'cylinder')).toHaveLength(1);

    // Equal-radius capsule along -Z (exercises right-handed slabBasis for -Z)
    const negZ = evalBoth('return hull(sphere(4, 64), move([0, 0, -20], sphere(4, 64)));');
    expect(negZ.exact.volume).toBeCloseTo((4 / 3) * Math.PI * 64 + Math.PI * 16 * 20, 2);
    expectBoundsClose(negZ.exact.bounds, negZ.mesh.bounds, 0.1);

    // Unequal-radius conical capsule (r1 = 8, r2 = 4, d = 25 along +Y)
    const r1 = 8, r2 = 4, d = 25;
    const sinA = (r1 - r2) / d, cosA = Math.sqrt(1 - sinA * sinA);
    const v1 = Math.PI * r1 ** 3 * (2 / 3 + sinA - (sinA ** 3) / 3);
    const vc = (Math.PI / 3) * d * (cosA ** 4) * (r1 * r1 + r1 * r2 + r2 * r2);
    const v2 = Math.PI * r2 ** 3 * (2 / 3 - sinA + (sinA ** 3) / 3);
    const coneCap = evalBoth('return hull(sphere(8, 64), move([0, 25, 0], sphere(4, 64)));');
    expect(coneCap.exact.volume).toBeCloseTo(v1 + vc + v2, 2);
    expectBoundsClose(coneCap.exact.bounds, coneCap.mesh.bounds, 0.15);
    expect(coneCap.faces.filter(f => f.surface === 'sphere')).toHaveLength(2);
    expect(coneCap.faces.filter(f => f.surface === 'cone')).toHaveLength(1);

    // STEP export round-trip of conical capsule
    const step = exact.exportStep(coneCap.doc);
    exact.kernel.scope(() => {
      const back = exact.kernel.importStep(step.step);
      expect(exact.kernel.volume(back)).toBeCloseTo(v1 + vc + v2, 2);
      return 0;
    });

    // Contained sphere collapses cleanly to the outer sphere
    const contained = evalBoth('return hull(sphere(10, 64), move([3, 0, 0], sphere(4, 64)));');
    expect(contained.exact.volume).toBeCloseTo((4 / 3) * Math.PI * 1000, 2);

    // Collinear equal spheres reduce to the extreme-endpoint capsule
    const collinear = evalBoth('return hull(sphere(4, 64), move([10, 0, 0], sphere(4, 64)), move([24, 0, 0], sphere(4, 64)));');
    expect(collinear.exact.volume).toBeCloseTo((4 / 3) * Math.PI * 64 + Math.PI * 16 * 24, 2);
  });

  it('lowers polygonal pyramids, convex wedges, negative-X revolutions, and all new mechanical examples to exact B-rep', () => {
    // Centered rectangular pyramid (scaleTop = [0, 0])
    const pyr = evalBoth('return extrudeProfile(15, rectangle2d(20, 10, true), 0, 1, 0, 0);');
    expect(pyr.exact.volume).toBeCloseTo(1000, 3);
    expectBoundsClose(pyr.exact.bounds, pyr.mesh.bounds, 0.01);

    // Off-center oblique pyramid
    const oblPyr = evalBoth('return extrudeProfile(12, move2d(6, 4, rectangle2d(8, 6, true)), 0, 1, 0, 0);');
    expect(oblPyr.exact.volume).toBeCloseTo(192, 3);
    expectBoundsClose(oblPyr.exact.bounds, oblPyr.mesh.bounds, 0.01);

    // Hexagonal pyramid
    const hexPyr = evalBoth('return extrudeProfile(18, regularPolygon2d(6, 10), 0, 1, 0, 0);');
    expect(hexPyr.exact.volume).toBeCloseTo((18 * (Math.sqrt(3) / 2) * 100) / 3, 3);

    // Concave L-shaped pyramid
    const lPyr = evalBoth('return extrudeProfile(12, polygon2d([[0,0],[12,0],[12,4],[4,4],[4,12],[0,12]]), 0, 1, 0, 0);');
    expect(lPyr.exact.volume).toBeCloseTo(320, 3);
    expectBoundsClose(lPyr.exact.bounds, lPyr.mesh.bounds, 0.01);

    // Roof prism (scaleTop = [1, 0]) and hipped-roof wedge (scaleTop = [0.5, 0])
    const roof = evalBoth('return extrudeProfile(10, rectangle2d(20, 10, true), 0, 1, 1, 0);');
    expect(roof.exact.volume).toBeCloseTo(1000, 3);
    expectBoundsClose(roof.exact.bounds, roof.mesh.bounds, 0.01);

    const hipped = evalBoth('return extrudeProfile(10, rectangle2d(20, 10, true), 0, 1, 0.5, 0);');
    expect(hipped.exact.volume).toBeCloseTo((2000 * 5) / 12, 3);
    expectBoundsClose(hipped.exact.bounds, hipped.mesh.bounds, 0.01);

    // Y-ridge wedge (scaleTop = [0, 0.75])
    const yWedge = evalBoth('return extrudeProfile(12, rectangle2d(10, 16, true), 0, 1, 0, 0.75);');
    expect(yWedge.exact.volume).toBeCloseTo(12 * 160 * (1 - 1.25 / 2 + 0.25 / 3), 3);
    expectBoundsClose(yWedge.exact.bounds, yWedge.mesh.bounds, 0.01);

    // Negative-X full and partial revolution (revolveProfile orientation check)
    const negRevFull = evalBoth('return revolve(move2d(-10, 0, rectangle2d(4, 10, true)), 360, 64);');
    expect(negRevFull.exact.volume).toBeCloseTo(2 * Math.PI * 10 * 40, 2);
    expectBoundsClose(negRevFull.exact.bounds, negRevFull.mesh.bounds, 0.05);

    const negRevHalf = evalBoth('return revolve(move2d(-10, 0, rectangle2d(4, 10, true)), 180, 64);');
    expect(negRevHalf.exact.volume).toBeCloseTo(Math.PI * 10 * 40, 2);
    expectBoundsClose(negRevHalf.exact.bounds, negRevHalf.mesh.bounds, 0.05);

    // All 4 new mechanical code examples build cleanly on both Exact B-rep and Manifold
    for (const id of ['slotted-plate', 'bolt-flange', 'symmetric-bracket', 'horizontal-bore-block']) {
      const res = evalBoth(codeExampleProgram(id).source);
      expect(res.exact.volume, id).toBeGreaterThan(0);
      expect(Math.abs(res.exact.volume - res.mesh.volume) / res.exact.volume, id).toBeLessThan(0.01);
    }
  });

  it('lowers 3D minkowski (box+sphere, cylinder+sphere, prism+cylinder, spheres, rotated boxes) and oriented 8-sphere box hull to exact B-rep', () => {
    // 1. Classic OpenSCAD rounded box: minkowski(box(12, 8, 6), sphere(2, 32))
    const rBox = evalBoth('return minkowski(move([3, -2, 1], box(12, 8, 6)), sphere(2, 32));');
    const rBoxVol = 12 * 8 * 6 + 2 * 2 * (12 * 8 + 12 * 6 + 8 * 6) + Math.PI * 4 * (12 + 8 + 6) + (4 / 3) * Math.PI * 8;
    expect(rBox.exact.volume).toBeCloseTo(rBoxVol, 2);
    expectBoundsClose(rBox.exact.bounds, rBox.mesh.bounds, 0.08);
    expect(rBox.faces.filter(f => f.surface === 'plane')).toHaveLength(6);
    expect(rBox.faces.filter(f => f.surface === 'cylinder')).toHaveLength(12);
    expect(rBox.faces.filter(f => f.surface === 'sphere')).toHaveLength(8);

    // 2. Cylinder + sphere -> exact revolved rounded-edge cylinder (2 planes, 1 cylinder, 2 tori)
    const R = 6, H = 10, r = 2;
    const rCyl = evalBoth('return minkowski(rotate([0, 90, 0], cylinder(6, 10, 48)), move([0, 0, 4], sphere(2, 32)));');
    const rCylVol = Math.PI * (R + r) ** 2 * H + 2 * Math.PI * R * R * r + Math.PI * Math.PI * R * r * r + (4 / 3) * Math.PI * r ** 3;
    expect(rCyl.exact.volume).toBeCloseTo(rCylVol, 2);
    expectBoundsClose(rCyl.exact.bounds, rCyl.mesh.bounds, 0.08);
    expect(rCyl.faces.filter(f => f.surface === 'plane')).toHaveLength(2);
    expect(rCyl.faces.filter(f => f.surface === 'cylinder')).toHaveLength(1);
    expect(rCyl.faces.filter(f => f.surface === 'torus')).toHaveLength(2);

    // STEP round-trip on rounded-edge cylinder preserves exact volume
    const step = exact.exportStep(rCyl.doc);
    exact.kernel.scope(() => {
      const back = exact.kernel.importStep(step.step);
      expect(exact.kernel.volume(back)).toBeCloseTo(rCylVol, 2);
      return 0;
    });

    // 3. Parallel prism + cylinder (classic flat-top rounded extrusion, including concave L-shape)
    const rPlate = evalBoth('return minkowski(extrudeProfile(8, rectangle2d(20, 12, true)), cylinder(3, 4, 48));');
    expect(rPlate.exact.volume).toBeCloseTo(12 * (26 * 18 - (4 - Math.PI) * 9), 2);
    expect(rPlate.exact.bounds.min[2]).toBeCloseTo(-2, 4);
    expect(rPlate.exact.bounds.max[2]).toBeCloseTo(10, 4);
    expect(rPlate.faces.filter(f => f.surface === 'cylinder')).toHaveLength(4);

    const rL = evalBoth(
      'return minkowski(extrudeProfile(6, union2d(rectangle2d(14, 5, false), rectangle2d(5, 14, false))), cylinder(2, 2, 48));',
    );
    expect(Math.abs(rL.exact.volume - rL.mesh.volume) / rL.exact.volume).toBeLessThan(0.005);
    expectBoundsClose(rL.exact.bounds, rL.mesh.bounds, 0.05);

    // 4. Two spheres -> single sphere of summed radius
    const twoSph = evalBoth('return minkowski(move([2, 0, 0], sphere(3, 32)), move([0, 4, 0], sphere(2, 32)));');
    expect(twoSph.exact.volume).toBeCloseTo((4 / 3) * Math.PI * 125, 2);
    expectBoundsClose(twoSph.exact.bounds, twoSph.mesh.bounds, 0.08);

    // 5. Two aligned boxes & two rotated boxes (exact convex polyhedron sum)
    const twoBoxes = evalBoth('return minkowski(box(6, 4, 2), box(4, 2, 3));');
    expect(twoBoxes.exact.volume).toBeCloseTo(10 * 6 * 5, 4);

    const rotBoxes = evalBoth('return minkowski(box(10, 6, 4), rotate([0, 0, 45], box(4, 4, 2)));');
    expect(Math.abs(rotBoxes.exact.volume - rotBoxes.mesh.volume) / rotBoxes.exact.volume).toBeLessThan(1e-6);
    expectBoundsClose(rotBoxes.exact.bounds, rotBoxes.mesh.bounds, 0.01);

    // 6. Oriented (30°-rotated) 8-sphere box hull lowers to exact rounded box
    const orientHull = evalBoth(`
      return hull(
        rotate([15, 25, 35], union(
          move([-6, -4, -3], sphere(2, 32)), move([ 6, -4, -3], sphere(2, 32)),
          move([-6,  4, -3], sphere(2, 32)), move([ 6,  4, -3], sphere(2, 32)),
          move([-6, -4,  3], sphere(2, 32)), move([ 6, -4,  3], sphere(2, 32)),
          move([-6,  4,  3], sphere(2, 32)), move([ 6,  4,  3], sphere(2, 32))
        ))
      );
    `);
    expect(orientHull.exact.volume).toBeCloseTo(rBoxVol, 2);
    expectBoundsClose(orientHull.exact.bounds, orientHull.mesh.bounds, 0.08);
    expect(orientHull.faces.filter(f => f.surface === 'cylinder')).toHaveLength(12);
    expect(orientHull.faces.filter(f => f.surface === 'sphere')).toHaveLength(8);
  });
});
