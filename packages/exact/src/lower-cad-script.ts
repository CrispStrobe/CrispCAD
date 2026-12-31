// SPDX-License-Identifier: BSD-3-Clause
// Lowers compiled CAD Script (`compileCode(...).shape`, a CodeShape tree from
// @brickwright/cad-core) to an ExactKernel. Semantics follow the Manifold evaluator in
// packages/geometry/src/kernel.ts, with one deliberate difference: `segments` arguments are
// faceting hints, and circles, cylinders, cones, spheres and revolutions are built exactly.
//
// Anything without an exact construction is an ExactKernelError('unsupported'); nothing falls
// back to Manifold or to a mesh.
import { chamferEdges } from './edge-bevel.js';
import { markRough, ROUGH_VOLUME } from './cross-check.js';
import { codeShapeOperation, compileCode, shortHash, CadCodeError, smoothLoftCurves, smoothLoftVolume, sketchBulgeMidpoint, sweepCutBox, sweepLayout, turnsFreely, arcCircle, type ProfileArcs, type SweepCut, type SweepDefinition, type CodeProgram, type CodeShape, type CodeProfile } from '@brickwright/cad-core';
import { textProfileOutlines, type TextOutline } from '@brickwright/cad-geometry';
import { exactCoil, exactThread } from './helix.js';
import { exactRib } from './rib.js';
import { nameExtruded, nameHull, nameLoft, nameNumbered, namePolyhedron, nameRevolved, nameRoundedBox, polygonSource, profileSource, shapeOperands, type ScriptNames } from './face-names.js';
import { convexHull, ExactKernelError, isConvexPolyhedron, type ExactKernel, type ExactProfile, type ExactSheet, type ExactSolid, type PathSegment, type Vec2, type Vec3 } from '@crispcad/exact-kernel';

/** Below this many segments a circle is ambiguous (e.g. `cylinder(r, h, 6)` as a hexagonal
 * prism), so it is refused instead of being silently rounded. */
export const MIN_EXACT_SEGMENTS = 16;
/** Polyhedra are stitched face by face; above this many faces the stitch gets slow. The exact
 * kernel's own tests stitch 2,044 faces (about 3 s); the largest catalog polyhedra (12-gon lathes,
 * shedded insulators, fuselage lofts: up to 578 faces) build in about 1 s. Tessellated
 * constructors (ellipsoid, elliptic frustum, rounded cylinder) are polyhedra here too: exact
 * as polyhedra, not as the smooth surfaces they approximate. */
export const MAX_POLYHEDRON_FACES = 2048;

const unsupported = (message: string): never => { throw new ExactKernelError('unsupported', message); };
const invalid = (message: string): never => { throw new ExactKernelError('invalid-input', message); };

function circular(what: string, segments: number): void {
  if (segments < MIN_EXACT_SEGMENTS) unsupported(`${what} with ${segments} segments is ambiguous for an exact kernel (a polygon or a circle?); use ${MIN_EXACT_SEGMENTS}+ segments for a true circle, or polygon2d/polyhedron for a polygonal shape.`);
}

// ---- 3x4 affine matrices, row-major [r00 r01 r02 t0; r10 r11 r12 t1; r20 r21 r22 t2] ----
type M34 = number[];
const IDENTITY: M34 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const mul = (a: M34, b: M34): M34 => {
  const out: number[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out.push(a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0));
  return out;
};
const apply = (m: M34, p: Vec3): Vec3 => [0, 1, 2].map(r => m[r * 4] * p[0] + m[r * 4 + 1] * p[1] + m[r * 4 + 2] * p[2] + m[r * 4 + 3]) as unknown as Vec3;
const translation = (v: Vec3): M34 => [1, 0, 0, v[0], 0, 1, 0, v[1], 0, 0, 1, v[2]];
const scaling = (v: Vec3): M34 => [v[0], 0, 0, 0, 0, v[1], 0, 0, 0, 0, v[2], 0];
function axisRotation(axis: Vec3, degrees: number): M34 {
  const len = Math.hypot(...axis);
  if (!(len > 0)) invalid('Rotation axis must be non-zero.');
  const [x, y, z] = axis.map(v => v / len), a = degrees * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), t = 1 - c;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, 0, t * x * y + s * z, t * y * y + c, t * y * z - s * x, 0, t * x * z - s * y, t * y * z + s * x, t * z * z + c, 0];
}
/** Manifold/CAD Script Euler rotation: about X, then Y, then Z (world axes). */
const eulerRotation = (v: Vec3): M34 => mul(axisRotation([0, 0, 1], v[2]), mul(axisRotation([0, 1, 0], v[1]), axisRotation([1, 0, 0], v[0])));
function reflection(normal: Vec3): M34 {
  const len = Math.hypot(...normal);
  if (!(len > 0)) invalid('Mirror normal must be non-zero.');
  const [x, y, z] = normal.map(v => v / len);
  return [1 - 2 * x * x, -2 * x * y, -2 * x * z, 0, -2 * x * y, 1 - 2 * y * y, -2 * y * z, 0, -2 * x * z, -2 * y * z, 1 - 2 * z * z, 0];
}
/** Axis-angle of a proper rotation matrix (3x3 part of `m`). */
function axisAngle(m: M34): { axis: Vec3; degrees: number } | null {
  const [r00, r01, r02, , r10, r11, r12, , r20, r21, r22] = m;
  const cos = Math.max(-1, Math.min(1, (r00 + r11 + r22 - 1) / 2)), angle = Math.acos(cos);
  if (angle < 1e-15) return null;
  let axis: Vec3 = [r21 - r12, r02 - r20, r10 - r01];
  if (Math.hypot(...axis) < 1e-9) {
    // Half turn: the axis is the column of R + I with the largest norm.
    const cols: Vec3[] = [[r00 + 1, r10, r20], [r01, r11 + 1, r21], [r02, r12, r22 + 1]];
    axis = cols.reduce((best, c) => (Math.hypot(...c) > Math.hypot(...best) ? c : best));
  }
  return { axis, degrees: angle * 180 / Math.PI };
}
/** Split an affine matrix with mutually orthogonal columns into scale, rotation, translation. */
function decomposeAffine(m: M34): { scale: Vec3; rotation: M34; translate: Vec3 } {
  const cols = [0, 1, 2].map(c => [m[c], m[4 + c], m[8 + c]] as Vec3);
  const norms = cols.map(c => Math.hypot(...c));
  if (norms.some(n => !(n > 1e-12))) invalid('Affine matrix is singular.');
  for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) {
    const d = cols[i][0] * cols[j][0] + cols[i][1] * cols[j][1] + cols[i][2] * cols[j][2];
    if (Math.abs(d) > 1e-9 * norms[i] * norms[j]) unsupported('Affine transforms with shear (non-orthogonal columns) have no exact B-rep lowering here.');
  }
  const det = cols[0][0] * (cols[1][1] * cols[2][2] - cols[1][2] * cols[2][1]) - cols[1][0] * (cols[0][1] * cols[2][2] - cols[0][2] * cols[2][1]) + cols[2][0] * (cols[0][1] * cols[1][2] - cols[0][2] * cols[1][1]);
  const scale: Vec3 = [norms[0], norms[1], det < 0 ? -norms[2] : norms[2]];
  const rotation: M34 = [0, 1, 2].flatMap(r => [m[r * 4] / scale[0], m[r * 4 + 1] / scale[1], m[r * 4 + 2] / scale[2], 0]);
  return { scale, rotation, translate: [m[3], m[7], m[11]] };
}
/** OpenSCAD-style resize factors (as in packages/geometry): 0 keeps an axis unless auto. */
function resizeFactors(target: readonly number[], auto: readonly boolean[] | undefined, min: readonly number[], max: readonly number[]): number[] {
  const specified = target.map((value, i) => {
    if (!value) return 0;
    const extent = max[i] - min[i];
    if (extent < 1e-12) invalid('Cannot resize a degenerate shape.');
    return value / extent;
  });
  const uniform = Math.max(...specified) || 1;
  return specified.map((s, i) => (target[i] ? s : auto?.[i] ? uniform : 1));
}

// ---- profiles ----
function arcProfile(k: ExactKernel, { points, bulges }: ProfileArcs): ExactProfile {
  return k.profile.path(points[0], points.map((a, i) => {
    const to = points[(i + 1) % points.length];
    return bulges[i] ? { kind: 'arc' as const, via: sketchBulgeMidpoint(a, to, bulges[i]) as Vec2, to } : { kind: 'line' as const, to };
  }));
}
/** One closed outline of a letter: a line or one true Bézier curve per piece of the font's outline. */
function letterOutline(k: ExactKernel, outline: TextOutline): ExactProfile {
  let at = outline.start;
  const segments: PathSegment[] = [];
  for (const { to, controls } of outline.pieces) {
    if (Math.hypot(to[0] - at[0], to[1] - at[1]) < 1e-9 && !controls.length) continue;
    // Control points on the chord make a line; as a curve it would only cost time.
    const bent = controls.some(c => Math.abs((to[0] - at[0]) * (c[1] - at[1]) - (to[1] - at[1]) * (c[0] - at[0])) > 1e-9 * Math.max(1, Math.hypot(to[0] - at[0], to[1] - at[1])));
    if (bent) { const degree = controls.length + 1; segments.push({ kind: 'nurbs', degree, points: [at, ...controls, to], knots: [...Array(degree + 1).fill(0), ...Array(degree + 1).fill(1)] }); }
    else segments.push({ kind: 'line', to });
    at = to;
  }
  return k.profile.path(outline.start, segments);
}
const inside = ([x, y]: Vec2, loop: readonly Vec2[]) => loop.reduce((odd, [ax, ay], i) => { const [bx, by] = loop[(i + 1) % loop.length]; return ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax ? !odd : odd; }, false);
/** Lettering from the bundled outlines, the same ones the mesh kernel draws, with their curves kept as curves. */
function textProfile(k: ExactKernel, p: Extract<CodeProfile, { kind: 'text' }>): ExactProfile | null {
  const letters = textProfileOutlines(p).map(outlines => {
    // Even-odd: an outline inside an odd number of others is a hole, inside an even number an island.
    const nested = outlines.map(outline => ({ outline, depth: outlines.filter(other => other !== outline && inside(outline.start, other.points)).length })).sort((a, b) => a.depth - b.depth);
    let letter: ExactProfile | undefined;
    for (const { outline, depth } of nested) { const region = letterOutline(k, outline); letter = !letter ? region : depth % 2 ? k.profile.subtract(letter, region) : k.profile.union(letter, region); }
    return letter!;
  });
  return letters.length ? k.profile.union(letters[0], ...letters.slice(1)) : null;
}
/** Re-orient a reflected 2D profile (det < 0) back to +Z normal so extrude/sweep/revolve match Manifold. */
function orientProfileUp(k: ExactKernel, c: ExactProfile): ExactProfile {
  const b = k.profile.bounds(c);
  const dx = b.max[0] - b.min[0], dy = b.max[1] - b.min[1], pad = Math.max(1, dx, dy);
  const frame = k.profile.translate(
    k.profile.rectangle(dx + 2 * pad, dy + 2 * pad, true),
    [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2],
  );
  return k.profile.intersect(frame, c);
}
/** If `p` is a circular disk (possibly translated, rotated, or uniformly scaled), return its radius and center. */
function profileDisk(p: CodeProfile): { radius: number; center: Vec2 } | undefined {
  switch (p.kind) {
    case 'circle':
      circular('circle2d', p.segments);
      return { radius: p.radius, center: [0, 0] };
    case 'move': {
      const inner = profileDisk(p.profile);
      return inner && { radius: inner.radius, center: [inner.center[0] + p.vector[0], inner.center[1] + p.vector[1]] };
    }
    case 'rotate': {
      const inner = profileDisk(p.profile);
      if (!inner) return undefined;
      const a = p.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
      return { radius: inner.radius, center: [c * inner.center[0] - s * inner.center[1], s * inner.center[0] + c * inner.center[1]] };
    }
    case 'scale': {
      const [sx, sy] = p.vector;
      if (Math.abs(Math.abs(sx) - Math.abs(sy)) > 1e-9 * Math.max(1, Math.abs(sx), Math.abs(sy))) return undefined;
      const inner = profileDisk(p.profile);
      return inner && { radius: inner.radius * Math.abs(sx), center: [inner.center[0] * sx, inner.center[1] * sy] };
    }
    case 'affine': {
      const [m0, m1, m2, m3, m4, m5] = p.matrix, n0 = Math.hypot(m0, m3), n1 = Math.hypot(m1, m4);
      if (Math.abs(m0 * m1 + m3 * m4) > 1e-9 * n0 * n1 || Math.abs(n0 - n1) > 1e-9 * Math.max(1, n0, n1)) return undefined;
      const inner = profileDisk(p.profile);
      return inner && {
        radius: inner.radius * n0,
        center: [m0 * inner.center[0] + m1 * inner.center[1] + m2, m3 * inner.center[0] + m4 * inner.center[1] + m5],
      };
    }
    default: return undefined;
  }
}
/** If `p` is an axis-aligned rectangle (possibly moved, scaled, or turned by a multiple of 90 deg), return its size and center. */
function axisRect(p: CodeProfile): { size: Vec2; center: Vec2 } | undefined {
  switch (p.kind) {
    case 'rectangle': return { size: [p.size[0], p.size[1]], center: p.center ? [0, 0] : [p.size[0] / 2, p.size[1] / 2] };
    case 'move': {
      const inner = axisRect(p.profile);
      return inner && { size: inner.size, center: [inner.center[0] + p.vector[0], inner.center[1] + p.vector[1]] };
    }
    case 'scale': {
      const inner = axisRect(p.profile);
      return inner && {
        size: [inner.size[0] * Math.abs(p.vector[0]), inner.size[1] * Math.abs(p.vector[1])],
        center: [inner.center[0] * p.vector[0], inner.center[1] * p.vector[1]],
      };
    }
    case 'rotate': {
      const turns = Math.round(p.angle / 90);
      if (Math.abs(p.angle - turns * 90) > 1e-9) return undefined;
      const inner = axisRect(p.profile);
      if (!inner) return undefined;
      const a = turns * Math.PI / 2, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a));
      return {
        size: Math.abs(turns) % 2 === 1 ? [inner.size[1], inner.size[0]] : inner.size,
        center: [c * inner.center[0] - s * inner.center[1], s * inner.center[0] + c * inner.center[1]],
      };
    }
    default: return undefined;
  }
}
function lowerProfile(k: ExactKernel, p: CodeProfile): ExactProfile | null {
  switch (p.kind) {
    case 'empty': return null;
    case 'polygon': return p.arcs ? arcProfile(k, p.arcs) : k.profile.polygon(p.contours as Vec2[][]);
    case 'circle': circular('circle2d', p.segments); return k.profile.circle(p.radius);
    case 'rectangle': return k.profile.rectangle(p.size[0], p.size[1], p.center);
    case 'move': { const c = lowerProfile(k, p.profile); return c && k.profile.translate(c, p.vector); }
    case 'rotate': { const c = lowerProfile(k, p.profile); return c && k.profile.rotate(c, p.angle); }
    case 'scale': {
      const c = lowerProfile(k, p.profile);
      if (!c) return null;
      const out = k.profile.scale(c, p.vector);
      return p.vector[0] * p.vector[1] < 0 ? orientProfileUp(k, out) : out;
    }
    case 'affine': {
      const c = lowerProfile(k, p.profile);
      if (!c) return null;
      const [m0, m1, m2, m3, m4, m5] = p.matrix, n0 = Math.hypot(m0, m3), n1 = Math.hypot(m1, m4);
      if (!(n0 > 1e-12 && n1 > 1e-12)) invalid('2D affine matrix is singular.');
      if (Math.abs(m0 * m1 + m3 * m4) > 1e-9 * n0 * n1) unsupported('2D affine transforms with shear have no exact lowering here.');
      const det = m0 * m4 - m1 * m3;
      const out = k.profile.translate(k.profile.rotate(k.profile.scale(c, [n0, det < 0 ? -n1 : n1]), Math.atan2(m3, m0) * 180 / Math.PI), [m2, m5]);
      return det < 0 ? orientProfileUp(k, out) : out;
    }
    case 'resize': {
      const c = lowerProfile(k, p.profile);
      if (!c) return null;
      const b = k.profile.bounds(c), f = resizeFactors(p.size, p.auto, b.min, b.max);
      return k.profile.scale(c, [f[0], f[1]]);
    }
    case 'offset': {
      if (p.round) circular('offset2d', p.segments);
      const c = lowerProfile(k, p.profile);
      return c && k.profile.offset(c, p.distance, p.round);
    }
    case 'text': return textProfile(k, p);
    case 'minkowski': {
      const flat: CodeProfile[] = [];
      const pushMinkowski = (c: CodeProfile) => {
        if (c.kind === 'minkowski') c.profiles.forEach(pushMinkowski);
        else flat.push(c);
      };
      p.profiles.forEach(pushMinkowski);
      if (!flat.length || flat.some(c => c.kind === 'empty')) return null;
      let diskRadius = 0, tx = 0, ty = 0;
      const others: CodeProfile[] = [];
      for (const child of flat) {
        const disk = profileDisk(child);
        if (disk) { diskRadius += disk.radius; tx += disk.center[0]; ty += disk.center[1]; }
        else others.push(child);
      }
      if (!others.length) {
        if (!(diskRadius > 0)) return null;
        const c = k.profile.circle(diskRadius);
        return tx || ty ? k.profile.translate(c, [tx, ty]) : c;
      }
      if (others.length === 1) {
        const base = lowerProfile(k, others[0]);
        if (!base) return null;
        const grown = diskRadius > 0 ? k.profile.offset(base, diskRadius, true) : base;
        return tx || ty ? k.profile.translate(grown, [tx, ty]) : grown;
      }
      const rects = others.map(axisRect);
      if (rects.every((r): r is NonNullable<typeof r> => !!r)) {
        const w = rects.reduce((s, r) => s + r.size[0], 0);
        const d = rects.reduce((s, r) => s + r.size[1], 0);
        const cx = rects.reduce((s, r) => s + r.center[0], tx);
        const cy = rects.reduce((s, r) => s + r.center[1], ty);
        if (!(w > 0 && d > 0)) return null;
        const rect = k.profile.rectangle(w, d, true);
        const grown = diskRadius > 0 ? k.profile.offset(rect, diskRadius, true) : rect;
        return cx || cy ? k.profile.translate(grown, [cx, cy]) : grown;
      }
      const loops = others.map(singleStraightLoop);
      if (loops.every((l): l is [number, number][] => !!l && isConvexCCW(l))) {
        let acc = convexHull2d(loops[0]);
        for (let i = 1; i < loops.length; i++) {
          const next = convexHull2d(loops[i]);
          if (acc.length * next.length > 4096) {
            return unsupported('minkowski2d has no exact lowering (convex polygon pair budget exceeded).');
          }
          const sums: [number, number][] = [];
          for (const a of acc) for (const b of next) sums.push([a[0] + b[0], a[1] + b[1]]);
          acc = convexHull2d(sums);
        }
        if (acc.length < 3) return null;
        const poly = k.profile.polygon([acc]);
        const grown = diskRadius > 0 ? k.profile.offset(poly, diskRadius, true) : poly;
        return tx || ty ? k.profile.translate(grown, [tx, ty]) : grown;
      }
      return unsupported('minkowski2d has no exact lowering (planar Minkowski sums of curved or non-convex profiles are not exposed by this kernel adapter).');
    }
    case 'union': case 'subtract': case 'intersect': case 'hull': {
      const children = p.profiles.map(c => lowerProfile(k, c));
      const present = children.filter((c): c is ExactProfile => c !== null);
      if (p.kind === 'union') return present.length ? k.profile.union(present[0], ...present.slice(1)) : null;
      if (p.kind === 'hull') return present.length ? k.profile.hull(...present) : null;
      if (p.kind === 'intersect') return children.some(c => c === null) || !present.length ? null : k.profile.intersect(present[0], ...present.slice(1));
      if (!children[0]) return null;
      const cutters = children.slice(1).filter((c): c is ExactProfile => c !== null);
      return cutters.length ? k.profile.subtract(children[0], ...cutters) : children[0];
    }
    default: return unsupported(`Profile '${(p as { kind: string }).kind}' has no exact lowering.`);
  }
}

// ---- hull ----
type SlabLeaf =
  | { kind: 'cylinder'; m: M34; radius: number; height: number; segments: number }
  | { kind: 'box'; m: M34; size: Vec3 }
  | { kind: 'profile'; m: M34; height: number; profile: CodeProfile };
interface HullLeaves {
  points: Vec3[];
  spheres: { centre: Vec3; radius: number }[];
  slabs: SlabLeaf[];
  hasCurvedPrism: boolean;
  hasNonSlab: boolean;
}
/** Vertices of a polygonal profile (no arcs), or null when the profile is curved. */
function straightProfilePoints(p: CodeProfile): [number, number][] | null {
  switch (p.kind) {
    case 'polygon': return p.arcs ? null : (p.contours.flat() as [number, number][]);
    case 'rectangle': { const [w, h] = p.size, x0 = p.center ? -w / 2 : 0, y0 = p.center ? -h / 2 : 0; return [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]]; }
    case 'move': { const pts = straightProfilePoints(p.profile); return pts && pts.map(([x, y]) => [x + p.vector[0], y + p.vector[1]]); }
    case 'scale': { const pts = straightProfilePoints(p.profile); return pts && pts.map(([x, y]) => [x * p.vector[0], y * p.vector[1]]); }
    case 'rotate': { const pts = straightProfilePoints(p.profile); if (!pts) return null; const a = p.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return pts.map(([x, y]) => [c * x - s * y, s * x + c * y]); }
    case 'affine': { const pts = straightProfilePoints(p.profile); if (!pts) return null; const m = p.matrix; return pts.map(([x, y]) => [m[0] * x + m[1] * y + m[2], m[3] * x + m[4] * y + m[5]]); }
    case 'union': case 'hull': {
      const out: [number, number][] = [];
      for (const child of p.profiles) { const pts = straightProfilePoints(child); if (!pts) return null; out.push(...pts); }
      return out;
    }
    case 'empty': return [];
    default: return null;
  }
}
function canonicalAxis(v: Vec3): Vec3 | null {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (!(len > 1e-12)) return null;
  const u: Vec3 = [v[0] / len, v[1] / len, v[2] / len];
  if (Math.abs(u[2]) > 1 - 1e-9) return [0, 0, 1];
  for (let i = 0; i < 3; i++) if (Math.abs(u[i]) > 1e-9) return u[i] < 0 ? [-u[0], -u[1], -u[2]] : u;
  return u;
}
function slabBasis(axis: Vec3): { u: Vec3; v: Vec3 } {
  if (Math.abs(axis[2]) > 1 - 1e-9) return axis[2] >= 0 ? { u: [1, 0, 0], v: [0, 1, 0] } : { u: [1, 0, 0], v: [0, -1, 0] };
  const ref: Vec3 = Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const u = unit3(cross3(ref, axis));
  return { u, v: cross3(axis, u) };
}
function projectSlabLeaf(leaf: SlabLeaf, axis: Vec3, u: Vec3, v: Vec3): { zMin: number; zMax: number; profile: CodeProfile } | null {
  const m = leaf.m;
  const cols: Vec3[] = [[m[0], m[4], m[8]], [m[1], m[5], m[9]], [m[2], m[6], m[10]]];
  const lens = cols.map(c => Math.hypot(c[0], c[1], c[2]));
  if (lens.some(l => !(l > 1e-12))) return null;
  if (leaf.kind === 'cylinder') {
    if (Math.abs(dot3(cols[2], axis)) < (1 - 1e-7) * lens[2]) return null;
    if (Math.abs(dot3(cols[0], axis)) > 1e-7 * lens[0] || Math.abs(dot3(cols[1], axis)) > 1e-7 * lens[1]) return null;
    if (Math.abs(dot3(cols[0], cols[1])) > 1e-7 * lens[0] * lens[1]) return null;
    if (Math.abs(lens[0] - lens[1]) > 1e-7 * Math.max(lens[0], lens[1])) return null;
    const center = apply(m, [0, 0, 0]), wc = dot3(center, axis), hh = lens[2] * leaf.height / 2;
    const cx = dot3(center, u), cy = dot3(center, v);
    const circle: CodeProfile = { kind: 'circle', radius: leaf.radius * lens[0], segments: leaf.segments };
    return { zMin: wc - hh, zMax: wc + hh, profile: cx || cy ? { kind: 'move', vector: [cx, cy], profile: circle } : circle };
  }
  if (leaf.kind === 'box') {
    const kIdx = cols.findIndex((c, i) => Math.abs(dot3(c, axis)) > (1 - 1e-7) * lens[i]);
    if (kIdx < 0) return null;
    const [a, b] = [0, 1, 2].filter(i => i !== kIdx);
    if (Math.abs(dot3(cols[a], axis)) > 1e-7 * lens[a] || Math.abs(dot3(cols[b], axis)) > 1e-7 * lens[b]) return null;
    const center = apply(m, [0, 0, 0]), wc = dot3(center, axis), hh = lens[kIdx] * leaf.size[kIdx] / 2;
    const cx = dot3(center, u), cy = dot3(center, v);
    const da: Vec2 = [dot3(cols[a], u) * leaf.size[a] / 2, dot3(cols[a], v) * leaf.size[a] / 2];
    const db: Vec2 = [dot3(cols[b], u) * leaf.size[b] / 2, dot3(cols[b], v) * leaf.size[b] / 2];
    const cross2 = da[0] * db[1] - da[1] * db[0];
    if (Math.abs(cross2) <= 1e-12) return null;
    const s = cross2 < 0 ? -1 : 1;
    const corners: [number, number][] = [
      [cx - da[0] - s * db[0], cy - da[1] - s * db[1]],
      [cx + da[0] - s * db[0], cy + da[1] - s * db[1]],
      [cx + da[0] + s * db[0], cy + da[1] + s * db[1]],
      [cx - da[0] + s * db[0], cy - da[1] + s * db[1]],
    ];
    return { zMin: wc - hh, zMax: wc + hh, profile: { kind: 'polygon', contours: [corners] } };
  }
  // leaf.kind === 'profile'
  if (Math.abs(dot3(cols[2], axis)) < (1 - 1e-7) * lens[2]) return null;
  if (Math.abs(dot3(cols[0], axis)) > 1e-7 * lens[0] || Math.abs(dot3(cols[1], axis)) > 1e-7 * lens[1]) return null;
  if (Math.abs(dot3(cols[0], cols[1])) > 1e-7 * lens[0] * lens[1]) return null;
  const p0 = apply(m, [0, 0, 0]), p1 = apply(m, [0, 0, leaf.height]);
  const w0 = dot3(p0, axis), w1 = dot3(p1, axis);
  const m2d = [dot3(cols[0], u), dot3(cols[1], u), dot3(p0, u), dot3(cols[0], v), dot3(cols[1], v), dot3(p0, v)];
  return { zMin: Math.min(w0, w1), zMax: Math.max(w0, w1), profile: { kind: 'affine', matrix: m2d, profile: leaf.profile } };
}
function collectHull(shape: CodeShape, m: M34, out: HullLeaves): void {
  const linear = (next: M34, child: CodeShape) => collectHull(child, mul(m, next), out);
  switch (shape.kind) {
    case 'empty': return;
    case 'union': case 'hull': for (const s of shape.shapes) collectHull(s, m, out); return;
    case 'move': return linear(translation(shape.vector), shape.shape);
    case 'rotate': return linear(eulerRotation(shape.vector), shape.shape);
    case 'scale': return linear(scaling(shape.vector), shape.shape);
    case 'mirror': return linear(reflection(shape.vector), shape.shape);
    case 'axisRotate': return linear(axisRotation(shape.vector, shape.angle), shape.shape);
    case 'affine': return linear(shape.matrix.slice(0, 12), shape.shape);
    case 'repeat': for (let i = 0; i < shape.count; i++) linear(translation(shape.step.map(v => v * i) as unknown as Vec3), shape.shape); return;
    case 'box': {
      const [x, y, z] = shape.size.map(v => v / 2);
      for (const sx of [-x, x]) for (const sy of [-y, y]) for (const sz of [-z, z]) out.points.push(apply(m, [sx, sy, sz]));
      out.slabs.push({ kind: 'box', m, size: shape.size });
      return;
    }
    case 'cylinder': {
      circular('cylinder', shape.segments);
      out.hasCurvedPrism = true;
      out.slabs.push({ kind: 'cylinder', m, radius: shape.radius, height: shape.height, segments: shape.segments });
      return;
    }
    case 'polyhedron':
      out.hasNonSlab = true;
      for (const p of shape.points) out.points.push(apply(m, p));
      return;
    case 'extrude':
      for (const [x, y] of shape.points) for (const z of [0, shape.height]) out.points.push(apply(m, [x, y, z]));
      out.slabs.push({ kind: 'profile', m, height: shape.height, profile: { kind: 'polygon', contours: [shape.points] } });
      return;
    case 'profile-extrude': {
      if (shape.twist !== 0) unsupported('hull of a twisted extrusion has no exact lowering.');
      const untapered = shape.scaleTop[0] === 1 && shape.scaleTop[1] === 1;
      const straight = straightProfilePoints(shape.profile);
      if (straight) {
        for (const [x, y] of straight) {
          out.points.push(apply(m, [x, y, 0]));
          out.points.push(apply(m, [x * shape.scaleTop[0], y * shape.scaleTop[1], shape.height]));
        }
        if (untapered) out.slabs.push({ kind: 'profile', m, height: shape.height, profile: shape.profile });
        else out.hasNonSlab = true;
        return;
      }
      if (!untapered) unsupported('hull of a tapered curved extrusion has no exact lowering.');
      out.hasCurvedPrism = true;
      out.slabs.push({ kind: 'profile', m, height: shape.height, profile: shape.profile });
      return;
    }
    case 'sphere': {
      circular('sphere', shape.segments);
      const cols = [0, 1, 2].map(c => Math.hypot(m[c], m[4 + c], m[8 + c]));
      if (Math.max(...cols) - Math.min(...cols) > 1e-12 * Math.max(...cols)) unsupported('hull of a non-uniformly scaled sphere (an ellipsoid) has no exact lowering.');
      out.spheres.push({ centre: apply(m, [0, 0, 0]), radius: shape.radius * cols[0] });
      return;
    }
    default: unsupported(`hull of '${shape.kind}' has no exact lowering (supported: polyhedral solids, co-planar parallel cylinders/prisms, or equal spheres at the corners of a box).`);
  }
}
function lowerHull(k: ExactKernel, shapes: readonly CodeShape[], extent: (p: CodeProfile) => { min: readonly number[]; max: readonly number[] } | undefined, prefix?: string): ExactSolid | null {
  const leaves: HullLeaves = { points: [], spheres: [], slabs: [], hasCurvedPrism: false, hasNonSlab: false };
  for (const s of shapes) collectHull(s, IDENTITY, leaves);
  if (leaves.hasCurvedPrism) {
    if (leaves.spheres.length || leaves.hasNonSlab || !leaves.slabs.length) {
      unsupported('hull mixing curved prisms with spheres or non-planar solids has no exact lowering.');
    }
    const seed = leaves.slabs.find(s => s.kind !== 'box')!;
    const axis = canonicalAxis([seed.m[2], seed.m[6], seed.m[10]]);
    if (!axis) return invalid('Hull prism has singular transform.');
    const { u, v } = slabBasis(axis);
    const projected = leaves.slabs.map(leaf => projectSlabLeaf(leaf, axis, u, v));
    if (projected.some(p => !p)) {
      unsupported('hull of cylinders or curved prisms is lowered exactly only when all prisms share a parallel axis without shear.');
    }
    const valid = projected as NonNullable<(typeof projected)[number]>[];
    const zMin = valid[0].zMin, zMax = valid[0].zMax, height = zMax - zMin;
    if (!(height > 1e-9)) return null;
    const eps = 1e-6 * Math.max(1, height, Math.abs(zMin), Math.abs(zMax));
    if (valid.some(p => Math.abs(p.zMin - zMin) > eps || Math.abs(p.zMax - zMax) > eps)) {
      unsupported('hull of cylinders or curved prisms is lowered exactly only when all prisms share the same start and end planes.');
    }
    const profiles = valid.map(p => p.profile);
    const hullProfile: CodeProfile = profiles.length === 1 ? profiles[0] : { kind: 'hull', profiles };
    const exactProfile = lowerProfile(k, hullProfile);
    if (!exactProfile) return null;
    const solid = k.extrude(exactProfile, height);
    const named = prefix === undefined ? solid : nameExtruded(k, solid, profileSource(hullProfile, extent), prefix);
    const origin: Vec3 = [axis[0] * zMin, axis[1] * zMin, axis[2] * zMin];
    return rigid(k, named, [u[0], v[0], axis[0], origin[0], u[1], v[1], axis[1], origin[1], u[2], v[2], axis[2], origin[2]]);
  }
  if (leaves.points.length && leaves.spheres.length) unsupported('hull mixing spheres and polyhedral solids has no exact lowering.');
  if (leaves.points.length) { const hull = convexHull(leaves.points), solid = k.polyhedron(hull.points, hull.faces); return prefix === undefined ? solid : nameHull(k, solid, leaves.points, prefix); }
  if (!leaves.spheres.length) return null;
  // Drop any sphere strictly contained inside another sphere.
  const active = leaves.spheres.filter((s, i) => !leaves.spheres.some((o, j) => {
    if (i === j) return false;
    const d = Math.hypot(s.centre[0] - o.centre[0], s.centre[1] - o.centre[1], s.centre[2] - o.centre[2]);
    const tol = 1e-9 * Math.max(1, s.radius, o.radius, d);
    return d + s.radius <= o.radius + tol && (o.radius > s.radius + tol || j < i);
  }));
  if (active.length === 1) {
    const [only] = active;
    return k.translate(prefix === undefined ? k.sphere(only.radius) : nameNumbered(k, k.sphere(only.radius), prefix), only.centre);
  }
  const capsuleOf = (a: { centre: Vec3; radius: number }, b: { centre: Vec3; radius: number }): ExactSolid => {
    const diff = minus(b.centre, a.centre), d = Math.hypot(diff[0], diff[1], diff[2]);
    const w: Vec3 = [diff[0] / d, diff[1] / d, diff[2] / d], { u, v } = slabBasis(w);
    const sinA = Math.max(-1, Math.min(1, (a.radius - b.radius) / d));
    const cosA = Math.sqrt(Math.max(0, 1 - sinA * sinA)), alpha = Math.asin(sinA);
    const p0: Vec2 = [0, -a.radius], t1: Vec2 = [a.radius * cosA, a.radius * sinA];
    const a1 = (-Math.PI / 2 + alpha) / 2, v1: Vec2 = [a.radius * Math.cos(a1), a.radius * Math.sin(a1)];
    const t2: Vec2 = [b.radius * cosA, d + b.radius * sinA], p3: Vec2 = [0, d + b.radius];
    const a2 = (alpha + Math.PI / 2) / 2, v2: Vec2 = [b.radius * Math.cos(a2), d + b.radius * Math.sin(a2)];
    const meridian = k.profile.path(p0, [
      { kind: 'arc', via: v1, to: t1 },
      { kind: 'line', to: t2 },
      { kind: 'arc', via: v2, to: p3 },
      { kind: 'line', to: p0 },
    ]);
    const solid = k.revolve(meridian, 360);
    const named = prefix === undefined ? solid : nameNumbered(k, solid, prefix);
    return rigid(k, named, [u[0], v[0], w[0], a.centre[0], u[1], v[1], w[1], a.centre[1], u[2], v[2], w[2], a.centre[2]]);
  };
  if (active.length === 2) return capsuleOf(active[0], active[1]);
  const r = active[0].radius;
  if (active.some(s => Math.abs(s.radius - r) > 1e-12 * r)) unsupported('hull of three or more spheres with different radii has no exact lowering.');
  // Collinear equal-radius spheres reduce to the capsule between the two extreme centres.
  const centres = active.map(s => s.centre);
  const min = [0, 1, 2].map(i => Math.min(...centres.map(c => c[i]))), max = [0, 1, 2].map(i => Math.max(...centres.map(c => c[i])));
  const size = max.map((v, i) => v - min[i]), eps = 1e-9 * Math.max(1, ...size);
  if (size.every(s => s <= eps)) return k.translate(prefix === undefined ? k.sphere(r) : nameNumbered(k, k.sphere(r), prefix), min as unknown as Vec3);
  const far = active.reduce((best, s) => {
    const d = Math.hypot(...minus(s.centre, active[0].centre));
    return d > best.d ? { s, d } : best;
  }, { s: active[1], d: Math.hypot(...minus(active[1].centre, active[0].centre)) });
  if (far.d > eps) {
    const dir = unit3(minus(far.s.centre, active[0].centre));
    const collinear = active.every(s => Math.hypot(...cross3(minus(s.centre, active[0].centre), dir)) <= eps * 10);
    if (collinear) {
      const sorted = [...active].sort((p, q) => dot3(p.centre, dir) - dot3(q.centre, dir));
      return capsuleOf(sorted[0], sorted[sorted.length - 1]);
    }
  }
  // hull(equal spheres) = Minkowski(hull(centres), ball). With the centres spanning an
  // axis-aligned or arbitrarily oriented box, that is the box grown by r with every edge filleted at r: exact.
  const corner = (i: number) => [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]];
  const axisBox = !size.some(s => s <= eps) && [0, 1, 2, 3, 4, 5, 6, 7].every(i => centres.some(c => c.every((v, j) => Math.abs(v - corner(i)[j]) <= eps)));
  if (axisBox) {
    const grown = k.box(size.map(s => s + 2 * r) as unknown as Vec3);
    const round = k.fillet(grown, r, 'all');
    return k.translate(prefix === undefined ? round : nameRoundedBox(k, round, prefix), min.map((v, i) => v + size[i] / 2) as unknown as Vec3);
  }
  const unique: Vec3[] = [];
  for (const c of centres) if (!unique.some(u => Math.hypot(...minus(c, u)) <= eps * 10)) unique.push(c);
  if (unique.length >= 8) {
    let ch: ReturnType<typeof convexHull> | undefined;
    try { ch = convexHull(unique); } catch { ch = undefined; }
    if (ch && ch.points.length === 8) {
      const p0 = ch.points[0], others = ch.points.slice(1);
      for (let i = 0; i < 7; i++) {
        const e1 = minus(others[i], p0), l1 = Math.hypot(...e1);
        if (!(l1 > eps)) continue;
        for (let j = i + 1; j < 7; j++) {
          const e2 = minus(others[j], p0), l2 = Math.hypot(...e2);
          if (!(l2 > eps) || Math.abs(dot3(e1, e2)) > 1e-6 * l1 * l2) continue;
          for (let l = j + 1; l < 7; l++) {
            const e3 = minus(others[l], p0), l3 = Math.hypot(...e3);
            if (!(l3 > eps) || Math.abs(dot3(e1, e3)) > 1e-6 * l1 * l3 || Math.abs(dot3(e2, e3)) > 1e-6 * l2 * l3) continue;
            const tol = 1e-6 * Math.max(1, l1, l2, l3);
            const ok = [0, 1, 2, 3, 4, 5, 6, 7].every(mask => {
              const target: Vec3 = [
                p0[0] + (mask & 1 ? e1[0] : 0) + (mask & 2 ? e2[0] : 0) + (mask & 4 ? e3[0] : 0),
                p0[1] + (mask & 1 ? e1[1] : 0) + (mask & 2 ? e2[1] : 0) + (mask & 4 ? e3[1] : 0),
                p0[2] + (mask & 1 ? e1[2] : 0) + (mask & 2 ? e2[2] : 0) + (mask & 4 ? e3[2] : 0),
              ];
              return ch!.points.some(q => Math.hypot(...minus(q, target)) <= tol);
            });
            if (ok) {
              const u1 = unit3(e1), u2 = unit3(e2);
              let u3 = unit3(e3);
              if (dot3(cross3(u1, u2), u3) < 0) u3 = [-u3[0], -u3[1], -u3[2]];
              const mid: Vec3 = [p0[0] + (e1[0] + e2[0] + e3[0]) / 2, p0[1] + (e1[1] + e2[1] + e3[1]) / 2, p0[2] + (e1[2] + e2[2] + e3[2]) / 2];
              const grown = k.box([l1 + 2 * r, l2 + 2 * r, l3 + 2 * r]);
              const round = k.fillet(grown, r, 'all');
              const named = prefix === undefined ? round : nameRoundedBox(k, round, prefix);
              return rigid(k, named, [u1[0], u2[0], u3[0], mid[0], u1[1], u2[1], u3[1], mid[1], u1[2], u2[2], u3[2], mid[2]]);
            }
          }
        }
      }
    }
  }
  return unsupported('hull of spheres is lowered exactly only for two spheres, collinear equal spheres, or equal spheres at the corners of a box.');
}

// ---- 3D minkowski ----
type MinkowskiAtom =
  | { kind: 'sphere'; center: Vec3; radius: number }
  | { kind: 'box'; center: Vec3; axes: [Vec3, Vec3, Vec3]; size: Vec3; slab: SlabLeaf; vertices: Vec3[] }
  | { kind: 'cylinder'; center: Vec3; axis: Vec3; radius: number; height: number; segments: number; slab: SlabLeaf }
  | { kind: 'prism'; slab: SlabLeaf; vertices?: Vec3[] }
  | { kind: 'convex-poly'; vertices: Vec3[] };

function classifyMinkowski(shape: CodeShape, m: M34): MinkowskiAtom | null | undefined {
  const linear = (next: M34, child: CodeShape) => classifyMinkowski(child, mul(m, next));
  switch (shape.kind) {
    case 'empty': return null;
    case 'move': return linear(translation(shape.vector), shape.shape);
    case 'rotate': return linear(eulerRotation(shape.vector), shape.shape);
    case 'scale': return linear(scaling(shape.vector), shape.shape);
    case 'mirror': return linear(reflection(shape.vector), shape.shape);
    case 'axisRotate': return linear(axisRotation(shape.vector, shape.angle), shape.shape);
    case 'affine': return linear(shape.matrix.slice(0, 12), shape.shape);
    case 'sphere': {
      circular('sphere', shape.segments);
      const cols = [0, 1, 2].map(c => [m[c], m[4 + c], m[8 + c]] as Vec3);
      const lens = cols.map(c => Math.hypot(...c));
      if (lens.some(l => !(l > 1e-12))) return undefined;
      if (Math.max(...lens) - Math.min(...lens) > 1e-7 * Math.max(...lens)) return undefined;
      for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) if (Math.abs(dot3(cols[i], cols[j])) > 1e-7 * lens[i] * lens[j]) return undefined;
      return { kind: 'sphere', center: apply(m, [0, 0, 0]), radius: shape.radius * lens[0] };
    }
    case 'box': {
      const cols = [0, 1, 2].map(c => [m[c], m[4 + c], m[8 + c]] as Vec3);
      const lens = cols.map(c => Math.hypot(...c));
      if (lens.some(l => !(l > 1e-12))) return undefined;
      const [hx, hy, hz] = shape.size.map(v => v / 2);
      const vertices: Vec3[] = [];
      for (const sx of [-hx, hx]) for (const sy of [-hy, hy]) for (const sz of [-hz, hz]) vertices.push(apply(m, [sx, sy, sz]));
      const ortho = [[0, 1], [0, 2], [1, 2]].every(([i, j]) => Math.abs(dot3(cols[i], cols[j])) <= 1e-7 * lens[i] * lens[j]);
      if (!ortho) return { kind: 'convex-poly', vertices };
      return {
        kind: 'box',
        center: apply(m, [0, 0, 0]),
        axes: [unit3(cols[0]), unit3(cols[1]), unit3(cols[2])],
        size: [shape.size[0] * lens[0], shape.size[1] * lens[1], shape.size[2] * lens[2]],
        slab: { kind: 'box', m, size: shape.size },
        vertices,
      };
    }
    case 'cylinder': {
      circular('cylinder', shape.segments);
      const cols = [0, 1, 2].map(c => [m[c], m[4 + c], m[8 + c]] as Vec3);
      const lens = cols.map(c => Math.hypot(...c));
      if (lens.some(l => !(l > 1e-12))) return undefined;
      if (Math.abs(lens[0] - lens[1]) > 1e-7 * Math.max(lens[0], lens[1])) return undefined;
      for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) if (Math.abs(dot3(cols[i], cols[j])) > 1e-7 * lens[i] * lens[j]) return undefined;
      const axis = canonicalAxis(cols[2]);
      if (!axis) return undefined;
      return {
        kind: 'cylinder',
        center: apply(m, [0, 0, 0]),
        axis,
        radius: shape.radius * lens[0],
        height: shape.height * lens[2],
        segments: shape.segments,
        slab: { kind: 'cylinder', m, radius: shape.radius, height: shape.height, segments: shape.segments },
      };
    }
    case 'extrude': {
      const profile: CodeProfile = { kind: 'polygon', contours: [shape.points] };
      const loop = singleStraightLoop(profile);
      const vertices = loop && isConvexCCW(loop)
        ? [...loop.map(([x, y]) => apply(m, [x, y, 0])), ...loop.map(([x, y]) => apply(m, [x, y, shape.height]))]
        : undefined;
      return { kind: 'prism', slab: { kind: 'profile', m, height: shape.height, profile }, vertices };
    }
    case 'profile-extrude': {
      if (shape.twist !== 0) return undefined;
      const untapered = shape.scaleTop[0] === 1 && shape.scaleTop[1] === 1;
      const loop = singleStraightLoop(shape.profile);
      const convexLoop = loop && isConvexCCW(loop) ? loop : null;
      if (untapered) {
        const vertices = convexLoop
          ? [...convexLoop.map(([x, y]) => apply(m, [x, y, 0])), ...convexLoop.map(([x, y]) => apply(m, [x, y, shape.height]))]
          : undefined;
        return { kind: 'prism', slab: { kind: 'profile', m, height: shape.height, profile: shape.profile }, vertices };
      }
      if (convexLoop && shape.scaleTop[0] >= 0 && shape.scaleTop[1] >= 0) {
        const vertices = [
          ...convexLoop.map(([x, y]) => apply(m, [x, y, 0])),
          ...convexLoop.map(([x, y]) => apply(m, [x * shape.scaleTop[0], y * shape.scaleTop[1], shape.height])),
        ];
        return { kind: 'convex-poly', vertices };
      }
      return undefined;
    }
    case 'polyhedron': {
      if (shape.smooth || shape.ruled || !isConvexPolyhedron(shape.points, shape.faces)) return undefined;
      return { kind: 'convex-poly', vertices: shape.points.map(p => apply(m, p)) };
    }
    default: return undefined;
  }
}

function lowerMinkowski(
  k: ExactKernel,
  shapes: readonly CodeShape[],
  extent: (p: CodeProfile) => { min: readonly number[]; max: readonly number[] } | undefined,
  prefix?: string,
  lowerOne?: (s: CodeShape) => ExactSolid | null,
): ExactSolid | null {
  const flat: CodeShape[] = [];
  const push = (s: CodeShape) => {
    if (s.kind === 'minkowski') s.shapes.forEach(push);
    else flat.push(s);
  };
  shapes.forEach(push);
  if (!flat.length) return null;
  if (flat.length === 1 && lowerOne) return lowerOne(flat[0]);
  const atoms: MinkowskiAtom[] = [];
  for (const s of flat) {
    const atom = classifyMinkowski(s, IDENTITY);
    if (atom === null) return null;
    if (!atom) return unsupported('minkowski has no exact lowering (a general Minkowski sum is not a B-rep operation of this adapter; use fillet/offset intent instead).');
    atoms.push(atom);
  }
  const spheres = atoms.filter((a): a is Extract<MinkowskiAtom, { kind: 'sphere' }> => a.kind === 'sphere');
  const boxes = atoms.filter((a): a is Extract<MinkowskiAtom, { kind: 'box' }> => a.kind === 'box');
  const cylinders = atoms.filter((a): a is Extract<MinkowskiAtom, { kind: 'cylinder' }> => a.kind === 'cylinder');
  const prisms = atoms.filter((a): a is Extract<MinkowskiAtom, { kind: 'prism' }> => a.kind === 'prism');
  const polys = atoms.filter((a): a is Extract<MinkowskiAtom, { kind: 'convex-poly' }> => a.kind === 'convex-poly');
  const sphereR = spheres.reduce((sum, s) => sum + s.radius, 0);
  const sphereC: Vec3 = [
    spheres.reduce((sum, s) => sum + s.center[0], 0),
    spheres.reduce((sum, s) => sum + s.center[1], 0),
    spheres.reduce((sum, s) => sum + s.center[2], 0),
  ];

  // 1. Spheres only -> single sphere of summed radius at summed centre.
  if (!boxes.length && !cylinders.length && !prisms.length && !polys.length) {
    if (!(sphereR > 0)) return null;
    const s = k.sphere(sphereR);
    return k.translate(prefix === undefined ? s : nameNumbered(k, s, prefix), sphereC);
  }

  // 2. Same-orientation boxes + optional spheres -> box or all-edge filleted rounded box.
  if (boxes.length && !cylinders.length && !prisms.length && !polys.length) {
    const e0 = boxes[0].axes[0], e1 = boxes[0].axes[1];
    let e2 = boxes[0].axes[2];
    if (dot3(cross3(e0, e1), e2) < 0) e2 = [-e2[0], -e2[1], -e2[2]];
    const frame: [Vec3, Vec3, Vec3] = [e0, e1, e2];
    const totalSize: [number, number, number] = [0, 0, 0];
    let aligned = true;
    for (const b of boxes) {
      const used = [false, false, false];
      for (let j = 0; j < 3; j++) {
        const idx = frame.findIndex((f, kIdx) => !used[kIdx] && Math.abs(dot3(b.axes[j], f)) > 1 - 1e-7);
        if (idx < 0) { aligned = false; break; }
        used[idx] = true;
        totalSize[idx] += b.size[j];
      }
      if (!aligned) break;
    }
    if (aligned) {
      const center: Vec3 = [
        boxes.reduce((sum, b) => sum + b.center[0], sphereC[0]),
        boxes.reduce((sum, b) => sum + b.center[1], sphereC[1]),
        boxes.reduce((sum, b) => sum + b.center[2], sphereC[2]),
      ];
      const solid = sphereR > 0
        ? k.fillet(k.box([totalSize[0] + 2 * sphereR, totalSize[1] + 2 * sphereR, totalSize[2] + 2 * sphereR]), sphereR, 'all')
        : k.box(totalSize);
      const named = prefix === undefined ? solid : (sphereR > 0 ? nameRoundedBox(k, solid, prefix) : nameNumbered(k, solid, prefix));
      return rigid(k, named, [e0[0], e1[0], e2[0], center[0], e0[1], e1[1], e2[1], center[1], e0[2], e1[2], e2[2], center[2]]);
    }
  }

  // 3. Parallel cylinders + optional spheres -> cylinder or revolved rounded-edge cylinder.
  if (cylinders.length && !boxes.length && !prisms.length && !polys.length) {
    const w = cylinders[0].axis;
    if (cylinders.every(c => Math.abs(dot3(c.axis, w)) > 1 - 1e-7)) {
      const R = cylinders.reduce((sum, c) => sum + c.radius, 0);
      const H = cylinders.reduce((sum, c) => sum + c.height, 0);
      const center: Vec3 = [
        cylinders.reduce((sum, c) => sum + c.center[0], sphereC[0]),
        cylinders.reduce((sum, c) => sum + c.center[1], sphereC[1]),
        cylinders.reduce((sum, c) => sum + c.center[2], sphereC[2]),
      ];
      const { u, v } = slabBasis(w);
      let solid: ExactSolid;
      if (sphereR > 0) {
        const r = sphereR, h = H / 2, s45 = Math.SQRT1_2;
        const p0: Vec2 = [0, -h - r];
        const meridian = k.profile.path(p0, [
          { kind: 'line', to: [R, -h - r] },
          { kind: 'arc', via: [R + r * s45, -h - r * s45], to: [R + r, -h] },
          { kind: 'line', to: [R + r, h] },
          { kind: 'arc', via: [R + r * s45, h + r * s45], to: [R, h + r] },
          { kind: 'line', to: [0, h + r] },
          { kind: 'line', to: p0 },
        ]);
        solid = k.revolve(meridian, 360);
      } else {
        solid = k.cylinder(R, H);
      }
      const named = prefix === undefined ? solid : nameNumbered(k, solid, prefix);
      return rigid(k, named, [u[0], v[0], w[0], center[0], u[1], v[1], w[1], center[1], u[2], v[2], w[2], center[2]]);
    }
  }

  // 4. Parallel-axis slabs (boxes, cylinders, prisms) without spheres -> extrude(minkowski2d(P_i), sum heights).
  if (!spheres.length && !polys.length && (cylinders.length || prisms.length)) {
    const slabs: SlabLeaf[] = [...boxes.map(b => b.slab), ...cylinders.map(c => c.slab), ...prisms.map(p => p.slab)];
    const seed = cylinders[0]?.slab ?? prisms[0].slab;
    const axis = canonicalAxis([seed.m[2], seed.m[6], seed.m[10]]);
    if (axis) {
      const { u, v } = slabBasis(axis);
      const projected = slabs.map(slab => projectSlabLeaf(slab, axis, u, v));
      if (projected.every((p): p is NonNullable<typeof p> => !!p)) {
        const zMin = projected.reduce((sum, p) => sum + p.zMin, 0);
        const zMax = projected.reduce((sum, p) => sum + p.zMax, 0);
        const height = zMax - zMin;
        if (!(height > 1e-9)) return null;
        const minkProfile: CodeProfile = { kind: 'minkowski', profiles: projected.map(p => p.profile) };
        let exactProfile: ExactProfile | null;
        try {
          exactProfile = lowerProfile(k, minkProfile);
        } catch (error) {
          if (error instanceof ExactKernelError && error.code === 'unsupported') {
            return unsupported('minkowski has no exact lowering (planar Minkowski sum of its cross-sections is not supported).');
          }
          throw error;
        }
        if (!exactProfile) return null;
        const solid = k.extrude(exactProfile, height);
        const named = prefix === undefined ? solid : nameExtruded(k, solid, profileSource(minkProfile, extent), prefix);
        const origin: Vec3 = [axis[0] * zMin, axis[1] * zMin, axis[2] * zMin];
        return rigid(k, named, [u[0], v[0], axis[0], origin[0], u[1], v[1], axis[1], origin[1], u[2], v[2], axis[2], origin[2]]);
      }
    }
  }

  // 5. Pure convex polyhedra (including arbitrarily rotated boxes) -> 3D convex hull of pairwise vertex sums.
  if (!spheres.length && !cylinders.length) {
    const vertSets: Vec3[][] = [];
    let allConvex = true;
    for (const a of atoms) {
      if ((a.kind === 'box' || a.kind === 'convex-poly' || a.kind === 'prism') && a.vertices?.length) vertSets.push(a.vertices);
      else { allConvex = false; break; }
    }
    if (allConvex && vertSets.length >= 2) {
      let acc = convexHull(vertSets[0]).points;
      for (let i = 1; i < vertSets.length; i++) {
        const next = convexHull(vertSets[i]).points;
        if (acc.length * next.length > 4096) {
          return unsupported('minkowski has no exact lowering (convex polyhedron vertex pair budget exceeded).');
        }
        const sums: Vec3[] = [];
        for (const a of acc) for (const b of next) sums.push([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
        acc = convexHull(sums).points;
      }
      const hull = convexHull(acc);
      if (hull.faces.length > MAX_POLYHEDRON_FACES) {
        return unsupported(`minkowski has no exact lowering (polyhedron exceeds ${MAX_POLYHEDRON_FACES} faces).`);
      }
      const solid = k.polyhedron(hull.points, hull.faces);
      return prefix === undefined ? solid : nameHull(k, solid, hull.points, prefix);
    }
  }

  return unsupported('minkowski has no exact lowering (a general Minkowski sum is not a B-rep operation of this adapter; use fillet/offset intent instead).');
}

/** Single simple CCW straight-edged polygon contour (no holes, no arcs), or null. */
function singleStraightLoop(p: CodeProfile): [number, number][] | null {
  const ensureCCW = (pts: [number, number][]): [number, number][] | null => {
    if (pts.length < 3) return null;
    let area2 = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      area2 += a[0] * b[1] - b[0] * a[1];
    }
    if (Math.abs(area2) <= 1e-12) return null;
    return area2 < 0 ? [...pts].reverse() : pts;
  };
  switch (p.kind) {
    case 'rectangle': {
      const [w, h] = p.size, x0 = p.center ? -w / 2 : 0, y0 = p.center ? -h / 2 : 0;
      return [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]];
    }
    case 'polygon':
      return p.arcs || p.contours.length !== 1 ? null : ensureCCW(p.contours[0].map(q => [q[0], q[1]]));
    case 'move': {
      const pts = singleStraightLoop(p.profile);
      return pts && pts.map(([x, y]) => [x + p.vector[0], y + p.vector[1]]);
    }
    case 'rotate': {
      const pts = singleStraightLoop(p.profile);
      if (!pts) return null;
      const a = p.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
      return pts.map(([x, y]) => [c * x - s * y, s * x + c * y]);
    }
    case 'scale': {
      const pts = singleStraightLoop(p.profile);
      return pts && ensureCCW(pts.map(([x, y]) => [x * p.vector[0], y * p.vector[1]]));
    }
    case 'affine': {
      const pts = singleStraightLoop(p.profile);
      if (!pts) return null;
      const m = p.matrix;
      return ensureCCW(pts.map(([x, y]) => [m[0] * x + m[1] * y + m[2], m[3] * x + m[4] * y + m[5]]));
    }
    default: return null;
  }
}
function isConvexCCW(pts: readonly [number, number][]): boolean {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], c = pts[(i + 2) % n];
    if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < -1e-9) return false;
  }
  return true;
}
/** 2D CCW convex hull (Andrew's monotone chain) removing strictly collinear points. */
function convexHull2d(pts: readonly [number, number][]): [number, number][] {
  const sorted = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: readonly [number, number], a: readonly [number, number], b: readonly [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const scale = sorted.reduce((m, [x, y]) => Math.max(m, Math.abs(x), Math.abs(y)), 1);
  const eps = 1e-10 * scale * scale;
  const lower: [number, number][] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= eps) lower.pop();
    lower.push([p[0], p[1]]);
  }
  const upper: [number, number][] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= eps) upper.pop();
    upper.push([p[0], p[1]]);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

/** Exact lowering of `extrudeProfile` including straight, tapered (`scaleTop`), and twisted (`twist`) forms. */
function lowerProfileExtrude(k: ExactKernel, shape: Extract<CodeShape, { kind: 'profile-extrude' }>): ExactSolid | null {
  const [sx, sy] = shape.scaleTop;
  const tapered = sx !== 1 || sy !== 1;
  const twisted = shape.twist !== 0;
  if (!tapered && !twisted) {
    const profile = lowerProfile(k, shape.profile);
    return profile && k.extrude(profile, shape.height);
  }
  const uniform = Math.abs(sx - sy) <= 1e-12 * Math.max(1, Math.abs(sx), Math.abs(sy));
  const rail = { start: [0, 0, 0] as Vec3, segments: [{ kind: 'line' as const, to: [0, 0, shape.height] as Vec3 }] };
  if (twisted) {
    if (!uniform || !(sx > 0)) {
      unsupported('Twisted extrusions with non-uniform or zero top scale have no exact lowering yet.');
    }
    const sweepOne = (p: CodeProfile): ExactSolid | null => {
      const profile = lowerProfile(k, p);
      if (!profile) return null;
      return k.sweep(profile, rail, { anchor: 'origin', twist: shape.twist, ...(sx !== 1 ? { scale: [1, sx] as const } : {}) });
    };
    if (shape.profile.kind === 'subtract') {
      try { return sweepOne(shape.profile); } catch (error) {
        if (!(error instanceof ExactKernelError)) throw error;
        const [outer, ...inner] = shape.profile.profiles.map(sweepOne);
        const holes = inner.filter((s): s is ExactSolid => !!s);
        return !outer ? null : holes.length ? k.subtract(outer, ...holes) : outer;
      }
    }
    return sweepOne(shape.profile);
  }
  if (sx === 0 && sy === 0) {
    const disk = profileDisk(shape.profile);
    if (disk && Math.hypot(disk.center[0], disk.center[1]) < 1e-9) {
      return k.translate(k.cone(disk.radius, 0, shape.height), [0, 0, shape.height / 2]);
    }
    const loop = singleStraightLoop(shape.profile);
    if (loop) {
      const n = loop.length;
      const pts: Vec3[] = [...loop.map(([x, y]): Vec3 => [x, y, 0]), [0, 0, shape.height]];
      const faces: number[][] = [
        Array.from({ length: n }, (_, i) => n - 1 - i),
        ...Array.from({ length: n }, (_, i) => [i, (i + 1) % n, n]),
      ];
      return k.polyhedron(pts, faces);
    }
    unsupported('Tapered extrusions to a sharp point (scale 0) have exact lowering for centered circles and simple polygons.');
  }
  if (!(sx > 0 && sy > 0)) {
    const loop = singleStraightLoop(shape.profile);
    if (loop && isConvexCCW(loop) && (sx > 0 || sy > 0)) {
      const pts: Vec3[] = [
        ...loop.map(([x, y]): Vec3 => [x, y, 0]),
        ...loop.map(([x, y]): Vec3 => [x * sx, y * sy, shape.height]),
      ];
      const hull = convexHull(pts);
      return k.polyhedron(hull.points, hull.faces);
    }
    unsupported('Tapered extrusions with a zero axis scale have exact lowering for simple convex polygons.');
  }
  if (uniform) {
    const disk = profileDisk(shape.profile);
    if (disk && Math.hypot(disk.center[0], disk.center[1]) < 1e-9) {
      return k.translate(k.cone(disk.radius, disk.radius * sx, shape.height), [0, 0, shape.height / 2]);
    }
    const sweepOne = (p: CodeProfile): ExactSolid | null => {
      const profile = lowerProfile(k, p);
      if (!profile) return null;
      return k.sweep(profile, rail, { anchor: 'origin', scale: [1, sx] as const });
    };
    if (shape.profile.kind === 'subtract') {
      try { return sweepOne(shape.profile); } catch (error) {
        if (!(error instanceof ExactKernelError)) throw error;
        const [outer, ...inner] = shape.profile.profiles.map(sweepOne);
        const holes = inner.filter((s): s is ExactSolid => !!s);
        return !outer ? null : holes.length ? k.subtract(outer, ...holes) : outer;
      }
    }
    return sweepOne(shape.profile);
  }
  // Non-uniform positive taper (sx > 0, sy > 0, sx !== sy): ruled loft from Z=0 to scaled profile at Z=height.
  const loftOne = (p: CodeProfile): ExactSolid | null => {
    if (p.kind === 'subtract') {
      const [outer, ...inner] = p.profiles.map(loftOne);
      const holes = inner.filter((s): s is ExactSolid => !!s);
      return !outer ? null : holes.length ? k.subtract(outer, ...holes) : outer;
    }
    if (p.kind === 'union') {
      const parts = p.profiles.map(loftOne).filter((s): s is ExactSolid => !!s);
      return parts.length ? k.union(parts[0], ...parts.slice(1)) : null;
    }
    const base = lowerProfile(k, p);
    if (!base) return null;
    return k.loft([
      { profile: base, at: [0, 0, 0] },
      { profile: k.profile.scale(base, [sx, sy]), at: [0, 0, shape.height] },
    ], { ruled: true });
  };
  return loftOne(shape.profile);
}

/** Revolve an XY profile (X radial, Y height) about world Z with the Manifold evaluator's
 * conventions: a wholly non-positive profile is reflected, and negative sweeps turn clockwise. */
export function revolveProfile(k: ExactKernel, profile: ExactProfile, degrees: number): ExactSolid {
  const b = k.profile.bounds(profile), negative = b.max[0] <= 0;
  if (b.min[0] < -1e-8 && !negative) invalid('Revolved profiles must stay on one side of the radial axis.');
  const angle = Math.abs(degrees);
  if (angle > 360) invalid('Revolution angle exceeds 360 degrees.');
  let solid = k.revolve(negative ? k.profile.scale(profile, [-1, 1]) : profile, degrees);
  if (negative && angle !== 360) solid = k.rotate(solid, [0, 0, 1], 180);
  return solid;
}

// ---- solids ----
function rigid(k: ExactKernel, s: ExactSolid, m: M34): ExactSolid {
  const { scale, rotation, translate } = decomposeAffine(m);
  let out = scale.every(v => Math.abs(v - 1) < 1e-15) ? s : k.scale(s, scale);
  const rot = axisAngle(rotation);
  if (rot) out = k.rotate(out, rot.axis, rot.degrees);
  return translate.some(v => v !== 0) ? k.translate(out, translate) : out;
}

/** Where in the script's shape tree a shape is, for naming: operand numbers, and the calls by their offsets (the
 * origins of document version 58). */
interface NamingPlace { names: ScriptNames; at: string; calls: string }
/** With `naming`, every face is named after the script call that made it and its part of it (face-names.ts). */
export function lowerCodeShape(k: ExactKernel, shape: CodeShape, naming?: ScriptNames | NamingPlace): ExactSolid | null {
  const place: NamingPlace | undefined = naming && ('names' in naming ? naming : { names: naming, at: '', calls: '' });
  const calls = place && `${place.calls}>${codeShapeOperation(shape) ?? ''}`, under = (i: number): NamingPlace | undefined => place && { names: place.names, at: `${place.at}/${i}`, calls: calls! };
  const child = (s: CodeShape, at = under(0)) => lowerCodeShape(k, s, at);
  const prefix = place && shapeOperands(shape).length === 0 ? place.names.prefix(place.at) : undefined;
  // Names the faces of a primitive that always has the same ones after the call that made it.
  const made = (solid: ExactSolid) => {
    if (prefix === undefined) return solid;
    const { faces } = k.topology(solid), operation = shortHash(calls!);
    for (const face of faces) place!.names.origins.set(`${prefix}${face.index}.${faces.length}`, `${operation}.${face.index}/${faces.length}`);
    return nameNumbered(k, solid, prefix);
  };
  const extent = (p: CodeProfile) => { const lowered = lowerProfile(k, p); return lowered ? k.profile.bounds(lowered) : undefined; };
  switch (shape.kind) {
    case 'empty': return null;
    case 'box': return made(k.box(shape.size));
    case 'cylinder': circular('cylinder', shape.segments); return made(k.cylinder(shape.radius, shape.height));
    case 'frustum': circular('frustum', shape.segments); return made(k.cone(shape.bottom, shape.top, shape.height));
    case 'sphere': circular('sphere', shape.segments); return made(k.sphere(shape.radius));
    case 'extrude': { const solid = k.extrude(k.profile.polygon([shape.points]), shape.height); return prefix === undefined ? solid : nameExtruded(k, solid, polygonSource(shape.points), prefix); }
    case 'profile-extrude': {
      const solid = lowerProfileExtrude(k, shape);
      return solid && prefix !== undefined ? nameExtruded(k, solid, profileSource(shape.profile, extent), prefix) : solid;
    }
    case 'revolve': {
      circular('revolve', shape.segments);
      if (shape.angle === 0) return null;
      const profile = lowerProfile(k, shape.profile);
      const solid = profile && revolveProfile(k, profile, shape.angle);
      return solid && prefix !== undefined ? nameRevolved(k, solid, profileSource(shape.profile, extent), k.profile.bounds(profile!).max[0] <= 0, prefix) : solid;
    }
    case 'sweep': {
      // Round a ring, a hole in the profile is a space with no way out, which the kernel does not sweep: outside and inside go round by themselves.
      if (shape.profile.kind === 'subtract' && sweepLayout(shape.sweep).closed) {
        const [outer, ...inner] = shape.profile.profiles.map(p => lowerCodeShape(k, { ...shape, profile: p }));
        const holes = inner.filter((s): s is ExactSolid => !!s);
        if (!outer || !holes.length) return outer;
        try { return k.subtract(outer, ...holes); } catch (error) {
          // Which side of a ring the inner one lies on the kernel reads off one point, sometimes wrongly. Begun at another corner the ring is the same.
          const { segments } = shape.sweep.path, { breaks, runs } = sweepLayout(shape.sweep);
          if (!(error instanceof ExactKernelError) || !breaks.length || !turnsFreely(shape.profile)) throw error;
          for (const { at, segment } of runs.slice(1)) {
            const sweep = { ...shape.sweep, path: { start: at, segments: [...segments.slice(segment), ...segments.slice(0, segment)] } };
            try { return k.subtract(outer, ...shape.profile.profiles.slice(1).map(p => lowerCodeShape(k, { ...shape, sweep, profile: p })).filter((s): s is ExactSolid => !!s)); } catch (again) { if (!(again instanceof ExactKernelError)) throw again; }
          }
          throw error;
        }
      }
      const profile = lowerProfile(k, shape.profile);
      return profile && sweepProfile(k, profile, shape.sweep, turnsFreely(shape.profile) ? shape.profile : undefined, solid => prefix === undefined ? solid : nameExtruded(k, solid, profileSource(shape.profile, extent), prefix));
    }
    case 'rib': { const s = child(shape.shape); return s && exactRib(k, s, shape.rib, one => lowerCodeShape(k, one)); }
    case 'thread': return made(exactThread(k, shape.thread));
    case 'coil': { const profile = lowerProfile(k, shape.profile); return profile && made(exactCoil(k, profile, shape.coil)); }
    case 'polyhedron': {
      if (shape.smooth) { const solid = smoothLoft(k, shape.smooth, shape.closest); return prefix === undefined ? solid : nameLoft(k, solid, shape.closest ?? shape.smooth, prefix); }
      if (shape.ruled) { const solid = ruledLoft(k, shape.closest ?? shape.ruled, shape.points, shape.faces, shape.closest ? 'closest' : 'authored'); return prefix === undefined ? solid : nameLoft(k, solid, shape.closest ?? shape.ruled, prefix); }
      const named = (solid: ExactSolid) => prefix === undefined ? solid : namePolyhedron(k, solid, shape.points, shape.faces, prefix);
      if (shape.faces.length > MAX_POLYHEDRON_FACES) unsupported(`A polyhedron of ${shape.faces.length} faces exceeds the exact faceted-solid budget (${MAX_POLYHEDRON_FACES} faces).`);
      if (isConvexPolyhedron(shape.points, shape.faces)) { const hull = convexHull(shape.points); return named(k.polyhedron(hull.points, hull.faces)); }
      return named(k.polyhedron(shape.points, shape.faces));
    }
    case 'union': case 'subtract': case 'intersect': {
      // a - (b ∪ c) = a - b - c: one n-ary cut is faster in SMLib than fusing the cutters first.
      type Operand = [shape: CodeShape, at: NamingPlace | undefined];
      const flatten = ([s, at]: Operand): Operand[] => (s.kind === 'union' ? s.shapes.flatMap((inner, i) => flatten([inner, at && { names: at.names, at: `${at.at}/${i}`, calls: `${at.calls}>${codeShapeOperation(s) ?? ''}` }])) : [[s, at]]);
      const direct = shape.shapes.map((s, i): Operand => [s, under(i)]);
      const operands = shape.kind === 'subtract' ? [direct[0], ...direct.slice(1).flatMap(flatten)] : direct;
      const parts = operands.map(([s, at]) => child(s, at));
      const present = parts.filter((p): p is ExactSolid => p !== null);
      if (shape.kind === 'union') return present.length ? k.union(present[0], ...present.slice(1)) : null;
      if (shape.kind === 'intersect') return parts.some(p => p === null) || !present.length ? null : k.intersect(present[0], ...present.slice(1));
      if (!parts[0]) return null;
      const cutters = parts.slice(1).filter((p): p is ExactSolid => p !== null);
      return cutters.length ? k.subtract(parts[0], ...cutters) : parts[0];
    }
    case 'hull': return lowerHull(k, shape.shapes, extent, prefix);
    case 'minkowski': return lowerMinkowski(k, shape.shapes, extent, prefix, s => child(s));
    case 'move': { const s = child(shape.shape); return s && k.translate(s, shape.vector); }
    case 'rotate': {
      const s = child(shape.shape);
      if (!s) return null;
      let out = s;
      for (const [axis, angle] of [[[1, 0, 0], shape.vector[0]], [[0, 1, 0], shape.vector[1]], [[0, 0, 1], shape.vector[2]]] as [Vec3, number][]) if (angle) out = k.rotate(out, axis, angle);
      return out;
    }
    case 'scale': { const s = child(shape.shape); return s && k.scale(s, shape.vector); }
    case 'mirror': { const s = child(shape.shape); return s && k.mirror(s, shape.vector); }
    case 'axisRotate': { const s = child(shape.shape); return s && (shape.angle ? k.rotate(s, shape.vector, shape.angle) : s); }
    case 'affine': { const s = child(shape.shape); return s && rigid(k, s, shape.matrix.slice(0, 12)); }
    case 'resize': {
      const s = child(shape.shape);
      if (!s) return null;
      const b = k.bbox(s);
      return k.scale(s, resizeFactors(shape.vector, shape.auto, b.min, b.max) as unknown as Vec3);
    }
    case 'repeat': {
      const s = shape.count >= 1 ? child(shape.shape) : null;
      if (!s) return null;
      // Each copy is an operation of its own: the faces are numbered before the copy is made.
      const names = place && k.topology(s).faces.map(face => face.name);
      if (place) for (const name of names!) { const origin = name && place.names.origins.get(name); if (origin) for (let i = 0; i < shape.count; i++) place.names.origins.set(`${name}~${i}`, `${origin}~${i}`); }
      const numbered = (i: number) => names ? k.nameFaces(s, names.map(name => name && `${name}~${i}`)) : s;
      const copies = Array.from({ length: shape.count }, (_, i) => (i === 0 ? numbered(i) : k.translate(numbered(i), shape.step.map(v => v * i) as unknown as Vec3)));
      return copies.length > 1 ? k.union(copies[0], ...copies.slice(1)) : copies[0];
    }
    case 'fillet':
    case 'chamfer':
    case 'shell': {
      const s = child(shape.shape);
      if (!s) return null;
      const normals: Record<'top' | 'bottom' | 'front' | 'back' | 'left' | 'right', Vec3> = {
        top: [0, 0, 1], bottom: [0, 0, -1], front: [0, -1, 0], back: [0, 1, 0], right: [1, 0, 0], left: [-1, 0, 0],
      };
      const faceSel = shape.face ? { faceNormal: normals[shape.face], outermost: true as const } : undefined;
      const edgeSel = shape.edgeIndices?.length ? { edgeIndices: shape.edgeIndices } : faceSel ?? 'all';
      if (shape.kind === 'fillet') return k.fillet(s, shape.endSize !== undefined ? { start: shape.size, end: shape.endSize } : shape.size, edgeSel);
      if (shape.kind === 'chamfer') return chamferEdges(k, s, shape.size, edgeSel);
      return k.shell(s, shape.size, faceSel ? [faceSel] : []);
    }
    default: return unsupported(`CAD Script '${(shape as { kind: string }).kind}' has no exact lowering.`);
  }
}

/** Signed volume of a closed, outward-oriented polygon mesh (fans from each face's first vertex). */
export function polyhedronVolume(points: readonly Vec3[], faces: readonly (readonly number[])[]): number {
  let six = 0;
  for (const face of faces) for (let i = 1; i + 1 < face.length; i++) {
    const a = points[face[0]], b = points[face[i]], c = points[face[i + 1]];
    six += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  return six / 6;
}

/** A revision-2 CAD Script loft with twisted sides: SMLib's ruled loft through the sections, so
 * each side is the true ruled (bilinear) surface that the mesh facets. Vertex i of a section is
 * joined to vertex i of the next; the result must have the facets' volume (a fan around each
 * twisted quad's centre has exactly the ruled volume), otherwise the kernel did not keep that
 * correspondence and the solid is refused. Revision-1 lofts never get here: they stay polyhedra.
 * With `{pairing: "closest"}` the sections are the authored ones and the kernel re-starts them
 * itself (`pairing: 'closest'`), by the rule the mesh applied (closestLoftOrders). */
function ruledLoft(k: ExactKernel, sections: readonly (readonly Vec3[])[], points: readonly Vec3[], faces: readonly (readonly number[])[], pairing: 'authored' | 'closest' = 'authored'): ExactSolid {
  const solid = k.loft(sections.map(ring => ({ profile: k.profile.polygon([ring.map(p => [p[0], p[1]] as Vec2)]), at: [0, 0, ring[0][2]] as Vec3 })), pairing === 'closest' ? { ruled: true, pairing } : { ruled: true });
  const expected = polyhedronVolume(points, faces), actual = k.volume(solid);
  if (!(Math.abs(actual - expected) <= 1e-7 * Math.abs(expected))) {
    solid.dispose();
    throw new ExactKernelError('kernel-failure', `The ruled loft's volume ${actual} differs from its faceted volume ${expected}; the kernel did not keep the vertex correspondence.`);
  }
  return solid;
}

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], onwards = (a: Vec3, d: Vec3, s: number): Vec3 => [a[0] + d[0] * s, a[1] + d[1] * s, a[2] + d[2] * s];
const cross3 = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit3 = (a: Vec3): Vec3 => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
function inOnePlane(sweep: SweepDefinition): boolean {
  const { path: { start, segments } } = sweep, points = [start, ...segments.flatMap(s => s.kind === 'arc' ? [s.via, s.to] : [s.to])], reach = Math.max(1, ...points.flat().map(Math.abs));
  let normal: Vec3 | undefined;
  for (let i = 2; i < points.length && !normal; i++) {
    const [a, b] = [minus(points[i - 1], points[i - 2]), minus(points[i], points[i - 1])], n: Vec3 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    if (Math.hypot(...n) > 1e-6 * Math.hypot(...a) * Math.hypot(...b)) normal = unit3(n);
  }
  return !normal || points.every(p => Math.abs(dot3(minus(p, start), normal)) <= 1e-6 * reach);
}
/** Whether a script sweeps along a path of many pieces, or with corners at arcs: it takes long to build and is kept between requests. */
export const hasLongSweep = (shape: CodeShape): boolean => { const seen = (value: unknown): boolean => !!value && typeof value === 'object' && ((value as { kind?: string }).kind === 'sweep' && ((value as { sweep?: SweepDefinition }).sweep?.path.segments.length ?? 0) > LONG_SWEEP || (value as { kind?: string }).kind === 'sweep' && sweepLayout((value as { sweep: SweepDefinition }).sweep).breaks.length > 0 || (Array.isArray(value) ? value : Object.values(value)).some(seen)); return seen(shape); };
/** More lines and arcs than this the kernel lays into one surface. It rounds the ends of such a surface slowly, and wrongly
 * when it is long, and turns the profile a little about the path (0.2° over 40 arcs). */
const LONG_SWEEP = 6;
/**
 * A profile in XY along a path without corners that starts upwards at the origin. Of a long one the first and last two pieces
 * are swept by themselves and sewn on, so that rounding, bevelling and hollowing at its ends has small faces to work with.
 * A profile that is not round goes in short pieces all the way, each starting in its exact direction.
 */
type RunSegment = { kind: 'line'; to: Vec3 } | { kind: 'arc'; via: Vec3; to: Vec3 };
interface RailFrame { at: Vec3; u: Vec3; v: Vec3; w: Vec3 }
/** `p` turned about a unit vector. */
const spin = (p: Vec3, axis: Vec3, angle: number): Vec3 => { const c = Math.cos(angle), n = Math.sin(angle), q = cross3(axis, p), d = dot3(axis, p) * (1 - c); return [p[0] * c + q[0] * n + axis[0] * d, p[1] * c + q[1] * n + axis[1] * d, p[2] * c + q[2] * n + axis[2] * d]; };
/** Where the profile stands at the start of each segment of a path that starts upwards at the origin: it is carried along without turning about the path, as the kernel does it. */
function framesAlong(segments: readonly RunSegment[]): RailFrame[] {
  let at: Vec3 = [0, 0, 0], u: Vec3 = [1, 0, 0], v: Vec3 = [0, 1, 0], w: Vec3 = [0, 0, 1];
  return segments.map(s => {
    const frame = { at, u, v, w }, arc = s.kind === 'arc' ? arcCircle([...at], { via: [...s.via], to: [...s.to] }) : undefined;
    if (arc) { const axis = unit3(cross3(arc.x, arc.y)); u = spin(u, axis, arc.angle); v = spin(v, axis, arc.angle); w = spin(w, axis, arc.angle); }
    at = s.to; return frame;
  });
}
/** Segments of a path swept by themselves from a frame, turning by `twist` degrees on the way. */
function sweepFrom(k: ExactKernel, profile: ExactProfile, segments: readonly RunSegment[], { at: o, u, v, w }: RailFrame, twist = 0): ExactSolid {
  const own = (p: Vec3): Vec3 => { const d = minus(p, o); return [dot3(u, d), dot3(v, d), dot3(w, d)]; };
  return rigid(k, k.sweep(profile, { start: [0, 0, 0], segments: segments.map(s => s.kind === 'arc' ? { kind: 'arc' as const, via: own(s.via), to: own(s.to) } : { kind: 'line' as const, to: own(s.to) }) }, { anchor: 'origin', ...(twist ? { twist } : {}) }), [u[0], v[0], w[0], o[0], u[1], v[1], w[1], o[1], u[2], v[2], w[2], o[2]]);
}
/** The faces of a piece without the flat ones where it goes on into the next. */
const openAt = (k: ExactKernel, part: ExactSolid, span: number, ends: readonly RailFrame[]) => k.sheet.facesOf(part, k.topology(part).faces.flatMap((face, j) => face.surface === 'plane' && ends.some(f => Math.abs(dot3(face.normal as unknown as Vec3, f.w)) > 1 - 1e-7 && Math.abs(dot3(minus(face.point as unknown as Vec3, f.at), f.w)) < 1e-6 && Math.hypot(...minus(face.point as unknown as Vec3, f.at)) <= span) ? [] : [j]));
const reachOf = (k: ExactKernel, profile: ExactProfile) => { const box = k.profile.bounds(profile); return 2 * Math.hypot(...[0, 1].map(i => Math.max(Math.abs(box.min[i]), Math.abs(box.max[i])))) + 1e-6; };
/** A ring that leaves its plane, for a profile that is not round: it would come back turned by `closing`. Short pieces, each turned a
 * little on its way as the stations of the layout are, are sewn together; so their edges meet all round. */
function closedSweep(k: ExactKernel, profile: ExactProfile, segments: readonly RunSegment[], closing: number): ExactSolid {
  const frames = framesAlong(segments), count = segments.length, done = [0];
  segments.forEach((s, i) => { const arc = s.kind === 'arc' ? arcCircle([...frames[i].at], { via: [...s.via], to: [...s.to] }) : undefined; done.push(done[i] + (arc ? arc.angle * Math.hypot(...arc.x) : Math.hypot(...minus(s.to, frames[i].at)))); });
  const parts = Math.max(2, Math.ceil(count / (LONG_SWEEP - 1))), cuts = Array.from({ length: parts + 1 }, (_, i) => Math.round(count * i / parts)), turn = (i: number) => -closing * done[i] / done[count], span = reachOf(k, profile);
  const sewn = k.sheet.stitch(cuts.slice(1).map((to, i) => {
    const f = frames[cuts[i]], start = { ...f, u: spin(f.u, f.w, turn(cuts[i])), v: spin(f.v, f.w, turn(cuts[i])) };
    return openAt(k, sweepFrom(k, profile, segments.slice(cuts[i], to), start, (turn(to) - turn(cuts[i])) * 180 / Math.PI), span, [f, frames[to % count]]);
  }));
  if (sewn.kind !== 'solid' || k.solidCount(sewn.solid) !== 1) throw new ExactKernelError('kernel-failure', 'The pieces of the closed sweep do not fit together.');
  return sewn.solid;
}
function sweepRun(k: ExactKernel, profile: ExactProfile, segments: readonly RunSegment[], round: boolean): ExactSolid {
  const count = segments.length, whole = () => k.sweep(profile, { start: [0, 0, 0], segments: [...segments] }, { anchor: 'origin' });
  if (count <= LONG_SWEEP || Math.hypot(...segments[count - 1].to) < 1e-6) return whole();
  const frames = framesAlong(segments);
  try {
    const span = reachOf(k, profile), parts = round ? 1 : Math.ceil((count - 4) / (LONG_SWEEP - 1)), cuts = [0, 2, ...Array.from({ length: parts - 1 }, (_, i) => 2 + Math.round((count - 4) * (i + 1) / parts)), count - 2, count];
    // The flat faces where two pieces meet are left out.
    const pieces = cuts.slice(1).map((to, i) => openAt(k, sweepFrom(k, profile, segments.slice(cuts[i], to), frames[cuts[i]]), span, [...(i ? [frames[cuts[i]]] : []), ...(to < count ? [frames[to]] : [])]));
    const sewn = k.sheet.stitch(pieces);
    if (sewn.kind === 'solid' && k.solidCount(sewn.solid) === 1) return sewn.solid;
  } catch (error) { if (!(error instanceof ExactKernelError)) throw error; }
  return whole();
}
/** The directions of these axes across a profile and their opposites, with their mirror images at each other as long as those are few. */
function bendAngles(axes: readonly number[]): number[] {
  const found: number[] = [], turn = 2 * Math.PI, add = (a: number) => { const at = ((a % turn) + turn) % turn; if (!found.some(f => { const d = Math.abs(f - at); return Math.min(d, turn - d) < 1e-6; })) found.push(at); };
  for (const a of axes) { add(a); add(a + Math.PI); }
  const plain = [...found];
  for (let i = 0; i < found.length && found.length <= 16; i++) for (const a of plain) add(2 * a + Math.PI - found[i]);
  return (found.length <= 16 ? found : plain).sort((a, b) => a - b);
}
/** Circles about the path, each made of arcs between the directions `angles` (radians, ascending, opposite ones too). */
function partedCircles(k: ExactKernel, shape: CodeProfile, angles: readonly number[]): ExactProfile {
  if (shape.kind === 'circle') { const p = (a: number): Vec2 => [shape.radius * Math.cos(a), shape.radius * Math.sin(a)]; return k.profile.path(p(angles[0]), angles.map((a, i) => { const to = angles[(i + 1) % angles.length]; return { kind: 'arc' as const, via: p((a + (to > a ? to : to + 2 * Math.PI)) / 2), to: p(to) }; })); }
  const [first, ...rest] = (shape as { profiles: CodeProfile[] }).profiles.map(p => partedCircles(k, p, angles));
  return !rest.length ? first : shape.kind === 'union' ? k.profile.union(first, ...rest) : shape.kind === 'intersect' ? k.profile.intersect(first, ...rest) : k.profile.subtract(first, ...rest);
}
/**
 * Parts of a round sweep that meet at mitre planes, sewn along the outlines of their cut ends; `corners[i]` is where part i begins.
 * On the outside of a corner the two outlines are the same half ellipse. On the inside they part where one side is bent and the
 * other is not, and the crescent between them is a flat face. The kernel's union does not manage such ends: they touch along
 * curves that leave each other tangentially. Undefined where the pieces do not fit.
 */
function sewCorners(k: ExactKernel, parts: readonly ExactSolid[], corners: readonly ({ at: Vec3; normal: Vec3; bend: Vec3; wide: number } | undefined)[]): ExactSolid | undefined {
  try {
    // The parts without the flat ends where they meet: of the faces in the mitre plane, the one at the corner.
    const topologies = parts.map(part => k.topology(part)), without = parts.map(() => new Set<number>()), previous = (i: number) => (i || parts.length) - 1;
    for (const [i, corner] of corners.entries()) if (corner) for (const one of [previous(i), i]) {
      const { at, normal } = corner, away = (f: { point: Vec3 }) => Math.hypot(...minus(f.point, at));
      const ends = topologies[one].faces.filter(f => f.surface === 'plane' && Math.abs(dot3(f.normal, normal)) > 1 - 1e-7 && Math.abs(dot3(minus(f.point, at), normal)) < 1e-4).sort((a, b) => away(a) - away(b));
      if (!ends.length) return undefined;
      without[one].add(ends[0].index);
    }
    const open = parts.map((part, i) => k.sheet.facesOf(part, topologies[i].faces.flatMap(f => without[i].has(f.index) ? [] : [f.index]))), flat: ExactSheet[] = [];
    type Edge = ReturnType<ExactKernel['topology']>['edges'][number];
    const apart = (p: Vec3, q: Vec3) => Math.hypot(...minus(p, q)), first = (e: Edge) => e.points[0], last = (e: Edge) => e.points[e.points.length - 1], middle = (e: Edge) => e.points[e.points.length >> 1];
    const along = (e: Edge, o: Edge) => apart(first(e), first(o)) + apart(last(e), last(o)), against = (e: Edge, o: Edge) => apart(first(e), last(o)) + apart(last(e), first(o));
    // A part between two corners is asked for its edges at both.
    const edges = new Map<ExactSheet, readonly Edge[]>(), edgesOf = (sheet: ExactSheet) => { let known = edges.get(sheet); if (!known) edges.set(sheet, known = k.sheet.topology(sheet).edges); return known; };
    for (const [i, corner] of corners.entries()) {
      if (!corner) continue;
      const { at, normal, bend, wide } = corner, before = open[previous(i)], after = open[i];
      const outlines = (sheet: ExactSheet) => edgesOf(sheet).filter(e => e.faces.length === 1 && e.points.every(p => Math.abs(dot3(minus(p, at), normal)) < 1e-4 && apart(p, at) < wide));
      /** The same edge the other way round: mirrored at the plane of the bend a pipe is often the same. */
      const reversed = (sheet: ExactSheet, e: Edge): { body: ExactSheet; edgeIndices: number[] } | undefined => {
        const body = k.sheet.mirror(sheet, bend, at), back = outlines(body).find(o => against(e, o) < 1e-4 && apart(middle(e), middle(o)) < .1 * e.length && Math.abs(e.length - o.length) < 1e-5 * e.length);
        return back && { body, edgeIndices: [back.index] };
      };
      const a = outlines(before), b = new Set(outlines(after));
      if (!a.length || !b.size) return undefined;
      if (a.length !== b.size) {
        // The same outline in one piece on one side and in several on the other: the sewing divides it.
        const long = [a, [...b]].map(edges => edges.reduce((sum, e) => sum + e.length, 0));
        if (Math.abs(long[0] - long[1]) > 1e-5 * long[0]) return undefined;
        continue;
      }
      for (const one of a) {
        const far = (o: Edge) => apart(middle(one), middle(o)) + Math.min(along(one, o), against(one, o)), other = [...b].reduce((best, o) => far(o) < far(best) ? o : best);
        b.delete(other);
        if (Math.min(along(one, other), against(one, other)) < 1e-4 && Math.abs(one.length - other.length) <= 1e-5 * one.length) continue;
        // On the inside of the corner the outlines part: the crescent between them is ruled, between edges that run the same way.
        const own = { body: before, edgeIndices: [one.index] }, its = { body: after, edgeIndices: [other.index] };
        if (along(one, other) < against(one, other)) { flat.push(k.sheet.ruled(own, its)); continue; }
        const back = reversed(after, other), front = back ? undefined : reversed(before, one);
        if (!back && !front) return undefined;
        flat.push(k.sheet.ruled(front ?? own, back ?? its));
      }
    }
    const sewn = k.sheet.stitch([...open, ...flat]);
    return sewn.kind === 'solid' ? sewn.solid : undefined;
  } catch (error) { if (error instanceof ExactKernelError) return undefined; throw error; }
}
/** A path with corners that leaves its plane, or with one at an arc, which the kernel does not mitre: each part between two corners
 * is swept on its own, a little longer than it is, cut at the mitre planes, and joined to the next. */
function corneredSweep(k: ExactKernel, profile: ExactProfile, sweep: SweepDefinition, circles: CodeProfile | undefined): ExactSolid {
  const layout = sweepLayout(sweep), { closed } = layout, { segments } = sweep.path, atArc = layout.breaks.length > 0;
  // A ring is cut open at a corner, so that every part runs from corner to corner; the last one runs on past the ring's start.
  const runs: { segment: number; at: Vec3; u: Vec3; v: Vec3; along: Vec3; smooth?: boolean }[] = closed && !layout.cornerAtStart ? layout.runs.slice(1) : [...layout.runs], count = segments.length;
  if (closed && atArc && runs.length === 1) {
    // A ring with one corner: a part would meet itself, so there are two, which go on smoothly into each other halfway.
    const [only] = runs, order = [...segments.slice(only.segment), ...segments.slice(0, only.segment)], half = order.length >> 1, into = (a: Vec3): Vec3 => [dot3(only.u, a), dot3(only.v, a), dot3(only.along, a)], back = (a: Vec3) => onwards(onwards(onwards([0, 0, 0], only.u, a[0]), only.v, a[1]), only.along, a[2]);
    const own = (p: Vec3) => into(minus(p, only.at)), frame = framesAlong(order.map((s): RunSegment => s.kind === 'arc' ? { kind: 'arc', via: own(s.via), to: own(s.to) } : { kind: 'line', to: own(s.to) }))[half];
    const second = { segment: (only.segment + half) % count, at: order[half - 1].to, u: back(frame.u), v: back(frame.v), along: back(frame.w), smooth: true };
    if (second.segment > only.segment) runs.push(second); else runs.unshift(second);
  }
  const box = k.profile.bounds(profile), reach = Math.hypot(Math.max(Math.abs(box.min[0]), Math.abs(box.max[0])), Math.max(Math.abs(box.min[1]), Math.abs(box.max[1])));
  const outline = (u: Vec3, v: Vec3) => [box.min[0], box.max[0]].flatMap(x => [box.min[1], box.max[1]].map((y): Vec3 => onwards(onwards([0, 0, 0], u, x), v, y)));
  const mitre = (i: number) => {
    const { at, u, v, along: out } = runs[i], last = runs[i].segment || count, before = segments[last - 1], from = last > 1 ? segments[last - 2].to : sweep.path.start;
    const arc = before.kind === 'arc' ? arcCircle(from, before) : undefined, into = arc ? unit3(cross3(cross3(arc.x, arc.y), minus(before.to, arc.centre))) : unit3(minus(before.to, from));
    const cos = Math.max(-1, Math.min(1, dot3(into, out))), normal = unit3([into[0] + out[0], into[1] + out[1], into[2] + out[2]]), axis = unit3(cross3(into, out)), back = -Math.acos(cos);
    const cut = (side: 'begin' | 'end'): SweepCut & { size: ReturnType<typeof sweepCutBox> } => {
      const c = side === 'end' ? { at, along: into, normal } : { at, along: onwards([0, 0, 0], out, -1), normal: onwards([0, 0, 0], normal, -1) };
      if (runs[i].smooth) return { ...c, size: { extra: reach, x: [...u], y: [...cross3(c.normal, u)], wide: 1.5 * reach, high: 1.5 * reach, deep: 1.5 * reach } };
      return { ...c, size: sweepCutBox(c, side === 'end' ? outline(spin(u, axis, back), spin(v, axis, back)) : outline(u, v)) };
    };
    return { into, normal, offset: dot3(normal, at), extra: reach * Math.sqrt((1 - cos) / (1 + cos)) * 1.01 + .01, cut };
  };
  /** What runs on past a corner at an arc, and no more: the path may cross the same plane again elsewhere. */
  const beyond = ({ at, normal, size: { x, y, wide, high, deep } }: ReturnType<ReturnType<typeof mitre>['cut']>) => {
    const o = onwards(at, normal, deep / 2);
    return rigid(k, k.box([2 * wide, 2 * high, deep]), [x[0], y[0], normal[0], o[0], x[1], y[1], normal[1], o[1], x[2], y[2], normal[2], o[2]]);
  };
  // A round profile is made of arcs that meet where the axes of the bends cross it, the same ones all the way, so that the parts can be sewn.
  const bends = atArc && circles && !layout.closing ? runs.map((run, i) => i || closed ? run.smooth ? run.u : unit3(cross3(mitre(i).into, run.along)) : undefined) : [], angles = bends.length ? bendAngles(bends.flatMap((bend, i) => bend && !runs[i].smooth ? [Math.atan2(dot3(bend, runs[i].v), dot3(bend, runs[i].u))] : [])) : undefined;
  const parts = runs.map((run, i): ExactSolid => {
    const begin = i || closed ? mitre(i) : undefined, end = i + 1 < runs.length || closed ? mitre((i + 1) % runs.length) : undefined, { u, v, along } = run;
    const own = [...segments.slice(run.segment, runs[i + 1]?.segment), ...(i === runs.length - 1 ? segments.slice(0, runs[0].segment) : [])], first = own[0], final = own[own.length - 1];
    const cuts = atArc ? [begin?.cut('begin'), end?.cut('end')] : [], before = cuts[0]?.size.extra ?? begin?.extra ?? 0, after = cuts[1]?.size.extra ?? end?.extra ?? 0;
    const origin = before ? onwards(run.at, along, -before) : run.at, local = (p: Vec3): Vec3 => { const d = minus(p, origin); return [dot3(u, d), dot3(v, d), dot3(along, d)]; };
    const path = own.map((s): RunSegment => {
      const to = local(end && s === final && s.kind === 'line' ? onwards(s.to, end.into, after) : s.to);
      return s.kind === 'arc' ? { kind: 'arc' as const, via: local(s.via), to } : { kind: 'line' as const, to };
    });
    // Two lines in one go, where a ring starts midway, are one: the kernel would join their faces, and the halves of a round profile with them.
    for (let j = path.length - 1; j > 0; j--) { const [a, b] = [path[j - 1], path[j]], from = path[j - 2]?.to ?? [0, 0, 0]; if (a.kind === 'line' && b.kind === 'line' && dot3(unit3(minus(a.to, from)), unit3(minus(b.to, a.to))) > 1 - 1e-9) path.splice(j - 1, 1); }
    // An arc runs on straight past its corner.
    if (begin && first.kind === 'arc') path.unshift({ kind: 'line', to: local(run.at) });
    if (end && final.kind === 'arc') path.push({ kind: 'line', to: local(onwards(final.to, end.into, after)) });
    let solid = rigid(k, sweepRun(k, angles ? partedCircles(k, circles!, angles) : profile, path, !!circles), [u[0], v[0], along[0], origin[0], u[1], v[1], along[1], origin[1], u[2], v[2], along[2], origin[2]]);
    if (atArc) { const tools = cuts.flatMap(c => c ? [beyond(c)] : []); return markRough(tools.length ? k.subtract(solid, ...tools) : solid); }
    if (begin) solid = k.splitByPlane(solid, begin.normal, begin.offset)[0];
    if (end) solid = k.splitByPlane(solid, end.normal, end.offset)[1];
    return solid;
  });
  // The volume of a part whose cut end is no ellipse is right to about 0.05 % only.
  const sum = parts.reduce((n, part) => n + k.volume(part), 0), near = (atArc ? ROUGH_VOLUME : 1e-6) * sum, sewn = angles && sewCorners(k, parts, runs.map((run, i) => i || closed ? { at: run.at, normal: mitre(i).normal, bend: bends[i]!, wide: 1.2 * Math.hypot(mitre(i).extra, reach) } : undefined));
  if (sewn && k.solidCount(sewn) === 1 && Math.abs(k.volume(sewn) - sum) <= near) return sewn;
  const whole = k.union(parts[0], ...parts.slice(1));
  // The parts only touch: anything else is a path that runs into itself, or a cut that took a piece from elsewhere.
  if (k.solidCount(whole) !== 1 || Math.abs(k.volume(whole) - sum) > near) throw new ExactKernelError('kernel-failure', 'The parts of the sweep between its corners overlap or do not meet.');
  return whole;
}
/** CAD Script `sweep`: true surfaces along lines and arcs (planes, cylinders and tori where the profile makes them). The path is
 * turned so that it starts upwards from the origin with the profile lying in XY, which is how the kernel takes a profile
 * without turning it by a rule of its own; the finished solid goes back to its place. `named` sees it before that. */
function sweepProfile(k: ExactKernel, profile: ExactProfile, sweep: SweepDefinition, circles: CodeProfile | undefined, named: (solid: ExactSolid) => ExactSolid): ExactSolid {
  const layout = sweepLayout(sweep), round = !!circles;
  if (layout.breaks.length || layout.runs.length > 1 && !inOnePlane(sweep)) return corneredSweep(k, profile, sweep, circles);
  const { origin, u, v, along } = layout, own = (p: Vec3): Vec3 => {
    const d = [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]], on = (a: Vec3) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
    return [on(u), on(v), on(along)];
  };
  const rail = { start: [0, 0, 0] as Vec3, segments: sweep.path.segments.map(s => s.kind === 'arc' ? { kind: 'arc' as const, via: own(s.via), to: own(s.to) } : { kind: 'line' as const, to: own(s.to) }) };
  const solid = layout.closing && !round ? closedSweep(k, profile, rail.segments, layout.closing) : layout.runs.length === 1 && !sweep.twist && sweep.scale === 1 ? sweepRun(k, profile, rail.segments, round) : k.sweep(profile, rail, { anchor: 'origin', ...(sweep.twist ? { twist: sweep.twist } : {}), ...(sweep.scale !== 1 ? { scale: [1, sweep.scale] as const } : {}) });
  return rigid(k, named(solid), [u[0], v[0], along[0], origin[0], u[1], v[1], along[1], origin[1], u[2], v[2], along[2], origin[2]]);
}

/** CAD Script `smoothLoft` through three or more sections: SMLib's smooth loft through the
 * sections in authored order, the surface that `smoothLoftCurves` describes and the mesh samples
 * (cubic interpolation, chord-length section parameters; docs/CODE-MODE.md#smooth-lofts). Its
 * volume must equal that surface's exact volume, otherwise the kernel built another surface and
 * the solid is refused. With `{pairing: "closest"}`, `sections` are the re-started ones the mesh
 * samples and `closest` the authored ones, which the kernel re-starts itself (`pairing: 'closest'`). */
function smoothLoft(k: ExactKernel, sections: NonNullable<Extract<CodeShape, { kind: 'polyhedron' }>['smooth']>, closest?: readonly (readonly Vec3[])[]): ExactSolid {
  const solid = k.loft((closest ?? sections).map(ring => ({ profile: k.profile.polygon([ring.map(p => [p[0], p[1]] as Vec2)]), at: [0, 0, ring[0][2]] as Vec3 })), closest ? { ruled: false, pairing: 'closest' } : { ruled: false });
  const expected = smoothLoftVolume(smoothLoftCurves(sections)), actual = k.volume(solid);
  if (!(Math.abs(actual - expected) <= 1e-7 * Math.abs(expected))) {
    solid.dispose();
    throw new ExactKernelError('kernel-failure', `The smooth loft's volume ${actual} differs from the volume ${expected} of the surface CAD Script defines; the kernel built another surface.`);
  }
  return solid;
}

/** Compile CAD Script and lower it to one exact solid (possibly of several components).
 * Intermediate kernel objects are freed; the caller owns (and disposes) the result. */
export function evaluateCadScript(k: ExactKernel, program: CodeProgram): ExactSolid {
  let shape: CodeShape;
  try {
    shape = compileCode(program).shape;
  } catch (error) {
    if (error instanceof CadCodeError) throw new ExactKernelError('invalid-input', `CAD Script: ${error.message}`, { cause: error });
    throw error;
  }
  const result = k.scope(() => lowerCodeShape(k, shape));
  if (!result) throw new ExactKernelError('invalid-input', 'The program produces no solid.');
  if (!(k.volume(result) > 0)) { result.dispose(); throw new ExactKernelError('kernel-failure', 'The exact result has no positive volume.'); }
  return result;
}

export const cadScript = (source: string): CodeProgram => ({ version: 1, language: 'brickwright-cad-script', source, parameters: {} });
