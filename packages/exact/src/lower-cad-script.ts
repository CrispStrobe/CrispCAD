// SPDX-License-Identifier: BSD-3-Clause
// Lowers compiled CAD Script (`compileCode(...).shape`, a CodeShape tree from
// @brickwright/cad-core) to an ExactKernel. Semantics follow the Manifold evaluator in
// packages/geometry/src/kernel.ts, with one deliberate difference: `segments` arguments are
// faceting hints, and circles, cylinders, cones, spheres and revolutions are built exactly.
//
// Anything without an exact construction is an ExactKernelError('unsupported'); nothing falls
// back to Manifold or to a mesh.
import { chamferEdges } from './edge-bevel.js';
import { codeShapeOperation, compileCode, shortHash, CadCodeError, smoothLoftCurves, smoothLoftVolume, sketchBulgeMidpoint, sweepLayout, turnsFreely, arcCircle, type ProfileArcs, type SweepDefinition, type CodeProgram, type CodeShape, type CodeProfile } from '@brickwright/cad-core';
import { textProfileOutlines, type TextOutline } from '@brickwright/cad-geometry';
import { exactCoil, exactThread } from './helix.js';
import { exactRib } from './rib.js';
import { nameExtruded, nameHull, nameLoft, nameNumbered, namePolyhedron, nameRevolved, nameRoundedBox, polygonSource, profileSource, shapeOperands, type ScriptNames } from './face-names.js';
import { convexHull, ExactKernelError, isConvexPolyhedron, type ExactKernel, type ExactProfile, type ExactSolid, type PathSegment, type Vec2, type Vec3 } from '@crispcad/exact-kernel';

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
function lowerProfile(k: ExactKernel, p: CodeProfile): ExactProfile | null {
  switch (p.kind) {
    case 'empty': return null;
    case 'polygon': return p.arcs ? arcProfile(k, p.arcs) : k.profile.polygon(p.contours as Vec2[][]);
    case 'circle': circular('circle2d', p.segments); return k.profile.circle(p.radius);
    case 'rectangle': return k.profile.rectangle(p.size[0], p.size[1], p.center);
    case 'move': { const c = lowerProfile(k, p.profile); return c && k.profile.translate(c, p.vector); }
    case 'rotate': { const c = lowerProfile(k, p.profile); return c && k.profile.rotate(c, p.angle); }
    case 'scale': { const c = lowerProfile(k, p.profile); return c && k.profile.scale(c, p.vector); }
    case 'affine': {
      const c = lowerProfile(k, p.profile);
      if (!c) return null;
      const [m0, m1, m2, m3, m4, m5] = p.matrix, n0 = Math.hypot(m0, m3), n1 = Math.hypot(m1, m4);
      if (!(n0 > 1e-12 && n1 > 1e-12)) invalid('2D affine matrix is singular.');
      if (Math.abs(m0 * m1 + m3 * m4) > 1e-9 * n0 * n1) unsupported('2D affine transforms with shear have no exact lowering here.');
      const det = m0 * m4 - m1 * m3;
      return k.profile.translate(k.profile.rotate(k.profile.scale(c, [n0, det < 0 ? -n1 : n1]), Math.atan2(m3, m0) * 180 / Math.PI), [m2, m5]);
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
    case 'minkowski': return unsupported('minkowski2d has no exact lowering (planar Minkowski sums of curved profiles are not exposed by this kernel adapter).');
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
interface HullLeaves { points: Vec3[]; spheres: { centre: Vec3; radius: number }[] }
/** Vertices of a polygonal profile (no arcs), for hulls of extrusions. */
function profilePoints(p: CodeProfile): [number, number][] {
  switch (p.kind) {
    case 'polygon': if (p.arcs) unsupported('hull of an extruded outline with arcs has no exact lowering (only straight-edged profiles).'); return p.contours.flat() as [number, number][];
    case 'rectangle': { const [w, h] = p.size, x0 = p.center ? -w / 2 : 0, y0 = p.center ? -h / 2 : 0; return [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]]; }
    case 'move': return profilePoints(p.profile).map(([x, y]) => [x + p.vector[0], y + p.vector[1]]);
    case 'scale': return profilePoints(p.profile).map(([x, y]) => [x * p.vector[0], y * p.vector[1]]);
    case 'rotate': { const a = p.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return profilePoints(p.profile).map(([x, y]) => [c * x - s * y, s * x + c * y]); }
    case 'affine': { const m = p.matrix; return profilePoints(p.profile).map(([x, y]) => [m[0] * x + m[1] * y + m[2], m[3] * x + m[4] * y + m[5]]); }
    case 'union': case 'hull': return p.profiles.flatMap(profilePoints);
    case 'empty': return [];
    default: return unsupported(`hull of an extruded '${p.kind}' profile has no exact lowering (only straight-edged profiles).`);
  }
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
      return;
    }
    case 'polyhedron': for (const p of shape.points) out.points.push(apply(m, p)); return;
    case 'extrude': for (const [x, y] of shape.points) for (const z of [0, shape.height]) out.points.push(apply(m, [x, y, z])); return;
    case 'profile-extrude': {
      if (shape.twist !== 0) unsupported('hull of a twisted extrusion has no exact lowering.');
      for (const [x, y] of profilePoints(shape.profile)) {
        out.points.push(apply(m, [x, y, 0]));
        out.points.push(apply(m, [x * shape.scaleTop[0], y * shape.scaleTop[1], shape.height]));
      }
      return;
    }
    case 'sphere': {
      circular('sphere', shape.segments);
      const cols = [0, 1, 2].map(c => Math.hypot(m[c], m[4 + c], m[8 + c]));
      if (Math.max(...cols) - Math.min(...cols) > 1e-12 * Math.max(...cols)) unsupported('hull of a non-uniformly scaled sphere (an ellipsoid) has no exact lowering.');
      out.spheres.push({ centre: apply(m, [0, 0, 0]), radius: shape.radius * cols[0] });
      return;
    }
    default: unsupported(`hull of '${shape.kind}' has no exact lowering (supported: polyhedral solids, or equal spheres at the corners of a box).`);
  }
}
function lowerHull(k: ExactKernel, shapes: readonly CodeShape[], prefix?: string): ExactSolid | null {
  const leaves: HullLeaves = { points: [], spheres: [] };
  for (const s of shapes) collectHull(s, IDENTITY, leaves);
  if (leaves.points.length && leaves.spheres.length) unsupported('hull mixing spheres and polyhedral solids has no exact lowering.');
  if (leaves.points.length) { const hull = convexHull(leaves.points), solid = k.polyhedron(hull.points, hull.faces); return prefix === undefined ? solid : nameHull(k, solid, leaves.points, prefix); }
  if (!leaves.spheres.length) return null;
  const r = leaves.spheres[0].radius;
  if (leaves.spheres.some(s => Math.abs(s.radius - r) > 1e-12 * r)) unsupported('hull of spheres with different radii has no exact lowering.');
  const centres = leaves.spheres.map(s => s.centre);
  const min = [0, 1, 2].map(i => Math.min(...centres.map(c => c[i]))), max = [0, 1, 2].map(i => Math.max(...centres.map(c => c[i])));
  const size = max.map((v, i) => v - min[i]), eps = 1e-9 * Math.max(1, ...size);
  if (size.every(s => s <= eps)) return k.translate(prefix === undefined ? k.sphere(r) : nameNumbered(k, k.sphere(r), prefix), min as unknown as Vec3);
  // hull(equal spheres) = Minkowski(hull(centres), ball). With the centres spanning an
  // axis-aligned box that is the box grown by r with every edge filleted at r: exact.
  const corner = (i: number) => [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]];
  const boxCorners = [0, 1, 2, 3, 4, 5, 6, 7].every(i => centres.some(c => c.every((v, j) => Math.abs(v - corner(i)[j]) <= eps)));
  if (!boxCorners || size.some(s => s <= eps)) unsupported('hull of spheres is lowered exactly only when the centres span an axis-aligned box (an all-edge fillet).');
  const grown = k.box(size.map(s => s + 2 * r) as unknown as Vec3);
  const round = k.fillet(grown, r, 'all');
  return k.translate(prefix === undefined ? round : nameRoundedBox(k, round, prefix), min.map((v, i) => v + size[i] / 2) as unknown as Vec3);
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
      if (shape.twist !== 0) unsupported('Twisted extrusions (extrudeProfile twist) have no exact lowering yet (would need a helical sweep).');
      if (shape.scaleTop[0] !== 1 || shape.scaleTop[1] !== 1) unsupported('Tapered extrusions (extrudeProfile top scale) have no exact lowering yet (would need a ruled loft).');
      const profile = lowerProfile(k, shape.profile);
      const solid = profile && k.extrude(profile, shape.height);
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
        return outer && holes.length ? k.subtract(outer, ...holes) : outer;
      }
      const profile = lowerProfile(k, shape.profile);
      return profile && sweepProfile(k, profile, shape.sweep, turnsFreely(shape.profile), solid => prefix === undefined ? solid : nameExtruded(k, solid, profileSource(shape.profile, extent), prefix));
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
    case 'hull': return lowerHull(k, shape.shapes, prefix);
    case 'minkowski': return unsupported('minkowski has no exact lowering (a general Minkowski sum is not a B-rep operation of this adapter; use fillet/offset intent instead).');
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
/** A path with corners that leaves its plane, which the kernel does not mitre: each part between two corners is swept on its own,
 * a little longer than it is, cut at the mitre planes, and joined to the next. */
/** Whether a script sweeps along a path of many pieces: it takes long to build and is kept between requests. */
export const hasLongSweep = (shape: CodeShape): boolean => { const seen = (value: unknown): boolean => !!value && typeof value === 'object' && ((value as { kind?: string }).kind === 'sweep' && ((value as { sweep?: SweepDefinition }).sweep?.path.segments.length ?? 0) > LONG_SWEEP || (Array.isArray(value) ? value : Object.values(value)).some(seen)); return seen(shape); };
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
function corneredSweep(k: ExactKernel, profile: ExactProfile, sweep: SweepDefinition, round: boolean): ExactSolid {
  const layout = sweepLayout(sweep), { runs, closed } = layout, { segments } = sweep.path;
  // A ring is cut open at a corner, so that every part runs from corner to corner.
  if (closed && !layout.cornerAtStart) return corneredSweep(k, profile, { ...sweep, path: { start: runs[1].at, segments: [...segments.slice(runs[1].segment), ...segments.slice(0, runs[1].segment)] } }, round);
  const box = k.profile.bounds(profile), reach = Math.hypot(Math.max(Math.abs(box.min[0]), Math.abs(box.max[0])), Math.max(Math.abs(box.min[1]), Math.abs(box.max[1])));
  const mitre = (i: number) => {
    // Corners join straight lines, so the path's direction on either side is that of the line.
    const at = runs[i].at, last = runs[i].segment || segments.length, before = segments[last - 1], from = last > 1 ? segments[last - 2].to : sweep.path.start, into = unit3(minus(before.to, from)), out = runs[i].along;
    const cos = Math.max(-1, Math.min(1, dot3(into, out))), normal = unit3([into[0] + out[0], into[1] + out[1], into[2] + out[2]]);
    return { into, normal, offset: dot3(normal, at), extra: reach * Math.sqrt((1 - cos) / (1 + cos)) * 1.01 + .01 };
  };
  const parts = runs.map((run, i): ExactSolid => {
    const begin = i || closed ? mitre(i) : undefined, end = i + 1 < runs.length || closed ? mitre((i + 1) % runs.length) : undefined, { u, v, along } = run, origin = begin ? onwards(run.at, along, -begin.extra) : run.at;
    const own = (p: Vec3): Vec3 => { const d = minus(p, origin); return [dot3(u, d), dot3(v, d), dot3(along, d)]; };
    const path = segments.slice(run.segment, runs[i + 1]?.segment).map((s, j, all): RunSegment => {
      const to = own(end && j === all.length - 1 ? onwards(s.to, end.into, end.extra) : s.to);
      return s.kind === 'arc' ? { kind: 'arc' as const, via: own(s.via), to } : { kind: 'line' as const, to };
    });
    let solid = rigid(k, sweepRun(k, profile, path, round), [u[0], v[0], along[0], origin[0], u[1], v[1], along[1], origin[1], u[2], v[2], along[2], origin[2]]);
    if (begin) solid = k.splitByPlane(solid, begin.normal, begin.offset)[0];
    if (end) solid = k.splitByPlane(solid, end.normal, end.offset)[1];
    return solid;
  });
  const whole = k.union(parts[0], ...parts.slice(1)), sum = parts.reduce((n, part) => n + k.volume(part), 0);
  // The parts only touch: anything else is a path that runs into itself, or a cut that took a piece from elsewhere.
  if (k.solidCount(whole) !== 1 || Math.abs(k.volume(whole) - sum) > 1e-6 * sum) throw new ExactKernelError('kernel-failure', 'The parts of the sweep between its corners overlap or do not meet.');
  return whole;
}
/** CAD Script `sweep`: true surfaces along lines and arcs (planes, cylinders and tori where the profile makes them). The path is
 * turned so that it starts upwards from the origin with the profile lying in XY, which is how the kernel takes a profile
 * without turning it by a rule of its own; the finished solid goes back to its place. `named` sees it before that. */
function sweepProfile(k: ExactKernel, profile: ExactProfile, sweep: SweepDefinition, round: boolean, named: (solid: ExactSolid) => ExactSolid): ExactSolid {
  const layout = sweepLayout(sweep);
  if (layout.runs.length > 1 && !inOnePlane(sweep)) return corneredSweep(k, profile, sweep, round);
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
