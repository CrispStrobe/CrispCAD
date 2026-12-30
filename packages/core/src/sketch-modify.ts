// SPDX-License-Identifier: BSD-3-Clause
// 2D sketch primitives (Slot, Regular Polygon) and modification tools
// (Corner Fillet, Corner Chamfer, Mirror, Linear Pattern, Circular Pattern) (PLAN.md P45d).
// Every operation produces standard SketchProfile outlines/regions with exact arc bulges
// so both Manifold and the exact B-rep kernel evaluate them natively with zero schema changes.
import { t } from './i18n.js';
import { newId } from './document.js';
import type { CadDocument } from './document.js';
import { featureValue } from './features.js';
import type { SketchProfile } from './features.js';
import type { SketchPoint } from './sketch-outline.js';
import { maxSketchRegionLoops } from './sketch-region.js';
import type { SketchLoop, SketchOutlineProfile } from './sketch-region.js';

const round6 = (v: number) => {
  const r = Math.round(v * 1e6) / 1e6;
  return Object.is(r, -0) ? 0 : r;
};

const pt = (x: number, y: number): SketchPoint => [round6(x), round6(y)];

function rotatePoint([x, y]: SketchPoint, [cx, cy]: SketchPoint, angleRad: number): SketchPoint {
  const c = Math.cos(angleRad), s = Math.sin(angleRad);
  const dx = x - cx, dy = y - cy;
  return pt(cx + dx * c - dy * s, cy + dx * s + dy * c);
}

/** Create an exact stadium slot outline (two straight sides + two analytical semicircle arcs). */
export function createSlotProfile(
  length: number,
  width: number,
  center: SketchPoint = [0, 0],
  angleDeg = 0,
): SketchOutlineProfile {
  if (!Number.isFinite(length) || !Number.isFinite(width) || width <= 0 || length <= width) {
    throw new Error(t('Slot length must be greater than its width, and both must be positive.'));
  }
  const r = width / 2;
  const halfStraight = (length - width) / 2;
  const rad = (angleDeg * Math.PI) / 180;
  // CCW stadium: bottom straight -> right semicircle (bulge +1) -> top straight -> left semicircle (bulge +1)
  const raw: SketchPoint[] = [
    [center[0] - halfStraight, center[1] - r],
    [center[0] + halfStraight, center[1] - r],
    [center[0] + halfStraight, center[1] + r],
    [center[0] - halfStraight, center[1] + r],
  ];
  const points = Math.abs(rad) > 1e-9 ? raw.map((p) => rotatePoint(p, center, rad)) : raw.map(([x, y]) => pt(x, y));
  return {
    kind: 'outline',
    id: newId(),
    points,
    bulges: [0, 1, 0, 1],
  };
}

/** Create a regular N-sided polygon outline (inscribed radius or flat-to-flat circumscribed apothem). */
export function createRegularPolygonProfile(
  sides: number,
  radius: number,
  center: SketchPoint = [0, 0],
  circumscribed = false,
  rotationDeg = 0,
): SketchOutlineProfile {
  const n = Math.round(sides);
  if (!Number.isInteger(n) || n < 3 || n > 64) {
    throw new Error(t('Regular polygon must have between 3 and 64 sides.'));
  }
  if (!Number.isFinite(radius) || radius <= 0) {
    throw new Error(t('Polygon radius must be positive.'));
  }
  const r = circumscribed ? radius / Math.cos(Math.PI / n) : radius;
  const baseAngle = (rotationDeg * Math.PI) / 180;
  const points: SketchPoint[] = [];
  for (let i = 0; i < n; i++) {
    const a = baseAngle + (2 * Math.PI * i) / n;
    points.push(pt(center[0] + r * Math.cos(a), center[1] + r * Math.sin(a)));
  }
  return { kind: 'outline', id: newId(), points };
}

/** Create a centered rounded rectangle outline with exact quarter-circle corner arcs (or clean degeneracies). */
export function createRoundedRectangleProfile(
  width: number,
  depth: number,
  radius: number,
  center: SketchPoint = [0, 0],
  angleDeg = 0,
): SketchOutlineProfile {
  if (!Number.isFinite(width) || !Number.isFinite(depth) || width <= 0 || depth <= 0) {
    throw new Error(t('Rectangle width and depth must be positive.'));
  }
  const hw = width / 2, hd = depth / 2, maxR = Math.min(hw, hd);
  if (!Number.isFinite(radius) || radius < 0 || radius > maxR + 1e-9) {
    throw new Error(t('Corner radius exceeds half the smallest side'));
  }
  const r = Math.min(radius, maxR);
  const rad = (angleDeg * Math.PI) / 180;
  const place = (raw: SketchPoint[]): SketchPoint[] =>
    Math.abs(rad) > 1e-9 ? raw.map((p) => rotatePoint(p, center, rad)) : raw.map(([x, y]) => pt(x, y));
  if (r <= 1e-9) {
    return {
      kind: 'outline',
      id: newId(),
      points: place([
        [center[0] - hw, center[1] - hd],
        [center[0] + hw, center[1] - hd],
        [center[0] + hw, center[1] + hd],
        [center[0] - hw, center[1] + hd],
      ]),
    };
  }
  const iw = hw - r, id = hd - r;
  if (iw <= 1e-9 && id <= 1e-9) {
    return {
      kind: 'outline',
      id: newId(),
      points: place([
        [center[0] - r, center[1]],
        [center[0] + r, center[1]],
      ]),
      bulges: [1, 1],
    };
  }
  if (id <= 1e-9) {
    return {
      kind: 'outline',
      id: newId(),
      points: place([
        [center[0] - iw, center[1] - r],
        [center[0] + iw, center[1] - r],
        [center[0] + iw, center[1] + r],
        [center[0] - iw, center[1] + r],
      ]),
      bulges: [0, 1, 0, 1],
    };
  }
  if (iw <= 1e-9) {
    return {
      kind: 'outline',
      id: newId(),
      points: place([
        [center[0] + r, center[1] - id],
        [center[0] + r, center[1] + id],
        [center[0] - r, center[1] + id],
        [center[0] - r, center[1] - id],
      ]),
      bulges: [0, 1, 0, 1],
    };
  }
  const q = Math.SQRT2 - 1;
  return {
    kind: 'outline',
    id: newId(),
    points: place([
      [center[0] - iw, center[1] - hd],
      [center[0] + iw, center[1] - hd],
      [center[0] + hw, center[1] - id],
      [center[0] + hw, center[1] + id],
      [center[0] + iw, center[1] + hd],
      [center[0] - iw, center[1] + hd],
      [center[0] - hw, center[1] + id],
      [center[0] - hw, center[1] - id],
    ]),
    bulges: [0, q, 0, q, 0, q, 0, q],
  };
}

/** Convert a rectangle or outline into an outline point/bulge array for corner editing. */
function profileToOutline(
  profile: SketchProfile,
  doc: Pick<CadDocument, 'parametric'>,
): { points: SketchPoint[]; bulges: number[] } {
  if (profile.kind === 'rectangle') {
    const w = featureValue(profile.width, doc), d = featureValue(profile.depth, doc);
    const hw = w / 2, hd = d / 2;
    return {
      points: [pt(-hw, -hd), pt(hw, -hd), pt(hw, hd), pt(-hw, hd)],
      bulges: [0, 0, 0, 0],
    };
  }
  if (profile.kind === 'outline') {
    const bulges = profile.bulges?.length === profile.points.length
      ? [...profile.bulges]
      : new Array<number>(profile.points.length).fill(0);
    return { points: profile.points.map(([x, y]) => [x, y]), bulges };
  }
  throw new Error(t('Corner fillet and chamfer apply to rectangle or outline profiles.'));
}

/** Round sharp straight-segment corners of a rectangle or outline with exact circular tangent arcs. */
export function filletSketchProfile(
  profile: SketchProfile,
  doc: Pick<CadDocument, 'parametric'>,
  radius: number,
  cornerIndices?: readonly number[],
): SketchOutlineProfile {
  if (!Number.isFinite(radius) || radius <= 0) {
    throw new Error(t('Corner fillet radius must be positive.'));
  }
  const { points, bulges } = profileToOutline(profile, doc);
  const n = points.length;
  const targets = cornerIndices ? new Set(cornerIndices) : null;
  const outPoints: SketchPoint[] = [];
  const outBulges: number[] = [];
  let filleted = 0;

  for (let i = 0; i < n; i++) {
    const prevIdx = (i - 1 + n) % n;
    const nextIdx = (i + 1) % n;
    const prev = points[prevIdx], curr = points[i], next = points[nextIdx];
    const inBulge = bulges[prevIdx] ?? 0;
    const outBulge = bulges[i] ?? 0;
    const want = (!targets || targets.has(i)) && Math.abs(inBulge) < 1e-9 && Math.abs(outBulge) < 1e-9;

    if (!want) {
      outPoints.push(curr);
      outBulges.push(outBulge);
      continue;
    }

    const v1x = prev[0] - curr[0], v1y = prev[1] - curr[1], l1 = Math.hypot(v1x, v1y);
    const v2x = next[0] - curr[0], v2y = next[1] - curr[1], l2 = Math.hypot(v2x, v2y);
    if (l1 < 1e-6 || l2 < 1e-6) {
      outPoints.push(curr);
      outBulges.push(outBulge);
      continue;
    }
    const u1x = v1x / l1, u1y = v1y / l1;
    const u2x = v2x / l2, u2y = v2y / l2;
    const dot = Math.max(-1, Math.min(1, u1x * u2x + u1y * u2y));
    const interiorAngle = Math.acos(dot);
    if (interiorAngle < 1e-3 || Math.PI - interiorAngle < 1e-3) {
      outPoints.push(curr);
      outBulges.push(outBulge);
      continue;
    }
    const halfAngle = interiorAngle / 2;
    const trim = radius / Math.tan(halfAngle);
    const maxTrim = Math.min(l1, l2) * 0.49;
    if (trim > maxTrim) {
      throw new Error(t('Fillet radius is too large for the adjacent sketch edges.'));
    }

    const p1 = pt(curr[0] + u1x * trim, curr[1] + u1y * trim);
    const p2 = pt(curr[0] + u2x * trim, curr[1] + u2y * trim);
    // Cross product of incoming direction (-u1) and outgoing direction (u2) gives turn sign (+1 left/CCW, -1 right/CW).
    const cross = (-u1x) * u2y - (-u1y) * u2x;
    const turnSign = cross >= 0 ? 1 : -1;
    const sweep = Math.PI - interiorAngle;
    const bulge = round6(turnSign * Math.tan(sweep / 4));

    outPoints.push(p1, p2);
    outBulges.push(bulge, 0);
    filleted++;
  }

  if (!filleted) {
    throw new Error(t('No sharp straight corners were found to fillet.'));
  }
  return { kind: 'outline', id: newId(), points: outPoints, bulges: outBulges };
}

/** Bevel sharp straight-segment corners of a rectangle or outline with symmetric chamfer legs. */
export function chamferSketchProfile(
  profile: SketchProfile,
  doc: Pick<CadDocument, 'parametric'>,
  distance: number,
  cornerIndices?: readonly number[],
): SketchOutlineProfile {
  if (!Number.isFinite(distance) || distance <= 0) {
    throw new Error(t('Corner chamfer distance must be positive.'));
  }
  const { points, bulges } = profileToOutline(profile, doc);
  const n = points.length;
  const targets = cornerIndices ? new Set(cornerIndices) : null;
  const outPoints: SketchPoint[] = [];
  const outBulges: number[] = [];
  let chamfered = 0;

  for (let i = 0; i < n; i++) {
    const prevIdx = (i - 1 + n) % n;
    const nextIdx = (i + 1) % n;
    const prev = points[prevIdx], curr = points[i], next = points[nextIdx];
    const inBulge = bulges[prevIdx] ?? 0;
    const outBulge = bulges[i] ?? 0;
    const want = (!targets || targets.has(i)) && Math.abs(inBulge) < 1e-9 && Math.abs(outBulge) < 1e-9;

    if (!want) {
      outPoints.push(curr);
      outBulges.push(outBulge);
      continue;
    }

    const v1x = prev[0] - curr[0], v1y = prev[1] - curr[1], l1 = Math.hypot(v1x, v1y);
    const v2x = next[0] - curr[0], v2y = next[1] - curr[1], l2 = Math.hypot(v2x, v2y);
    if (l1 < 1e-6 || l2 < 1e-6) {
      outPoints.push(curr);
      outBulges.push(outBulge);
      continue;
    }
    const maxDist = Math.min(l1, l2) * 0.49;
    if (distance > maxDist) {
      throw new Error(t('Chamfer distance is too large for the adjacent sketch edges.'));
    }
    const p1 = pt(curr[0] + (v1x / l1) * distance, curr[1] + (v1y / l1) * distance);
    const p2 = pt(curr[0] + (v2x / l2) * distance, curr[1] + (v2y / l2) * distance);
    outPoints.push(p1, p2);
    outBulges.push(0, 0);
    chamfered++;
  }

  if (!chamfered) {
    throw new Error(t('No sharp straight corners were found to chamfer.'));
  }
  const hasArcs = outBulges.some((b) => Math.abs(b) > 1e-9);
  return { kind: 'outline', id: newId(), points: outPoints, ...(hasArcs ? { bulges: outBulges } : {}) };
}

/** Convert any closed SketchProfile into an array of SketchLoops for mirror/pattern operations. */
function profileToLoops(profile: SketchProfile, doc: Pick<CadDocument, 'parametric'>): SketchLoop[] {
  if (profile.kind === 'rectangle') {
    const w = featureValue(profile.width, doc), d = featureValue(profile.depth, doc);
    const hw = w / 2, hd = d / 2;
    return [{ kind: 'outline', id: newId(), points: [pt(-hw, -hd), pt(hw, -hd), pt(hw, hd), pt(-hw, hd)] }];
  }
  if (profile.kind === 'circle') {
    const r = featureValue(profile.radius, doc);
    const c = profile.center ?? [0, 0];
    return [{ kind: 'circle', id: newId(), center: pt(c[0], c[1]), radius: r, segments: profile.segments }];
  }
  if (profile.kind === 'outline') {
    return [{
      kind: 'outline',
      id: newId(),
      points: profile.points.map(([x, y]) => pt(x, y)),
      ...(profile.bulges ? { bulges: [...profile.bulges] } : {}),
    }];
  }
  if (profile.kind === 'region') {
    return profile.loops.map((loop): SketchLoop =>
      loop.kind === 'circle'
        ? { kind: 'circle', id: newId(), center: pt(featureValue(loop.center[0], doc), featureValue(loop.center[1], doc)), radius: featureValue(loop.radius, doc), segments: loop.segments }
        : { kind: 'outline', id: newId(), points: loop.points.map(([x, y]) => pt(x, y)), ...(loop.bulges ? { bulges: [...loop.bulges] } : {}) },
    );
  }
  throw new Error(t('This tool requires a closed sketch profile (rectangle, circle, outline or region).'));
}

function mirrorLoop(loop: SketchLoop, axis: 'X' | 'Y', offset: number): SketchLoop {
  const mirrorPt = ([x, y]: SketchPoint): SketchPoint =>
    axis === 'X' ? pt(2 * offset - x, y) : pt(x, 2 * offset - y);
  if (loop.kind === 'circle') {
    return { ...loop, id: newId(), center: mirrorPt(loop.center as SketchPoint) };
  }
  // Mirroring reverses orientation; reversing the vertex order preserves CCW winding, and
  // segment i (from p[i] to p[i+1]) becomes reversed segment from p[i+1] to p[i] with the SAME bulge sign
  // because both mirror AND direction reversal flip the bulge sign (two flips cancel!).
  const n = loop.points.length;
  const mirroredPts = loop.points.map(mirrorPt).reverse();
  const oldBulges = loop.bulges;
  let newBulges: number[] | undefined;
  if (oldBulges?.length === n) {
    newBulges = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      // New edge i goes from mirroredPts[i] (= old[n-1-i]) to mirroredPts[(i+1)%n] (= old[(n-2-i+n)%n]).
      // That corresponds to old edge (n-2-i+n)%n reversed.
      const oldEdgeIdx = (n - 2 - i + n) % n;
      newBulges[i] = oldBulges[oldEdgeIdx] ?? 0;
    }
  }
  return {
    kind: 'outline',
    id: newId(),
    points: mirroredPts,
    ...(newBulges ? { bulges: newBulges } : {}),
  };
}

function translateLoop(loop: SketchLoop, dx: number, dy: number): SketchLoop {
  if (loop.kind === 'circle') {
    const [cx, cy] = loop.center as SketchPoint;
    return { ...loop, id: newId(), center: pt(cx + dx, cy + dy) };
  }
  return {
    kind: 'outline',
    id: newId(),
    points: loop.points.map(([x, y]: SketchPoint) => pt(x + dx, y + dy)),
    ...(loop.bulges ? { bulges: [...loop.bulges] } : {}),
  };
}

function rotateLoop(loop: SketchLoop, center: SketchPoint, angleRad: number): SketchLoop {
  if (loop.kind === 'circle') {
    return { ...loop, id: newId(), center: rotatePoint(loop.center as SketchPoint, center, angleRad) };
  }
  return {
    kind: 'outline',
    id: newId(),
    points: loop.points.map((p: SketchPoint) => rotatePoint(p, center, angleRad)),
    ...(loop.bulges ? { bulges: [...loop.bulges] } : {}),
  };
}

function loopsToProfile(loops: SketchLoop[]): SketchProfile {
  if (loops.length > maxSketchRegionLoops) {
    throw new Error(t`Sketch pattern exceeds the maximum of ${maxSketchRegionLoops} loops.`);
  }
  if (loops.length === 1) {
    const only = loops[0];
    if (only.kind === 'circle') {
      return { kind: 'circle', id: newId(), radius: only.radius, segments: only.segments, center: only.center as SketchPoint };
    }
    return { kind: 'outline', id: newId(), points: only.points, ...(only.bulges ? { bulges: only.bulges } : {}) };
  }
  return { kind: 'region', id: newId(), loops };
}

/** Mirror a closed sketch profile across X = offset (vertical line) or Y = offset (horizontal line). */
export function mirrorSketchProfile(
  profile: SketchProfile,
  doc: Pick<CadDocument, 'parametric'>,
  axis: 'X' | 'Y',
  offset = 0,
  keepOriginal = false,
): SketchProfile {
  if (!Number.isFinite(offset)) throw new Error(t('Mirror line offset must be a finite number.'));
  const base = profileToLoops(profile, doc);
  const mirrored = base.map((l) => mirrorLoop(l, axis, offset));
  return loopsToProfile(keepOriginal ? [...base, ...mirrored] : mirrored);
}

/** Repeat a closed sketch profile in a 2D linear array (countX × countY). */
export function patternSketchProfileLinear(
  profile: SketchProfile,
  doc: Pick<CadDocument, 'parametric'>,
  countX: number,
  spacingX: number,
  countY = 1,
  spacingY = 0,
): SketchProfile {
  const nx = Math.round(countX), ny = Math.round(countY);
  if (!Number.isInteger(nx) || nx < 1 || !Number.isInteger(ny) || ny < 1 || nx * ny < 2) {
    throw new Error(t('Linear sketch pattern requires at least 2 total copies.'));
  }
  if (!Number.isFinite(spacingX) || !Number.isFinite(spacingY)) {
    throw new Error(t('Pattern spacing must be finite.'));
  }
  const base = profileToLoops(profile, doc);
  const out: SketchLoop[] = [];
  for (let iy = 0; iy < ny; iy++) {
    for (let ix = 0; ix < nx; ix++) {
      const dx = ix * spacingX, dy = iy * spacingY;
      for (const loop of base) out.push(translateLoop(loop, dx, dy));
    }
  }
  return loopsToProfile(out);
}

/** Repeat a closed sketch profile in a 2D circular array around `center`. */
export function patternSketchProfileCircular(
  profile: SketchProfile,
  doc: Pick<CadDocument, 'parametric'>,
  count: number,
  center: SketchPoint = [0, 0],
  sweepDeg = 360,
): SketchProfile {
  const n = Math.round(count);
  if (!Number.isInteger(n) || n < 2) {
    throw new Error(t('Circular sketch pattern requires at least 2 copies.'));
  }
  if (!Number.isFinite(sweepDeg) || Math.abs(sweepDeg) < 1e-6) {
    throw new Error(t('Circular pattern sweep angle must be non-zero.'));
  }
  const base = profileToLoops(profile, doc);
  const stepRad = ((Math.abs(sweepDeg) === 360 ? sweepDeg / n : sweepDeg / (n - 1)) * Math.PI) / 180;
  const out: SketchLoop[] = [];
  for (let i = 0; i < n; i++) {
    const a = i * stepRad;
    for (const loop of base) out.push(rotateLoop(loop, center, a));
  }
  return loopsToProfile(out);
}
