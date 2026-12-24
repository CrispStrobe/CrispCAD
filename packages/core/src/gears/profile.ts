// SPDX-License-Identifier: BSD-3-Clause
// Flattens the ported involute outlines into the polygon profiles used by
// CAD Script. Arcs in both outlines are centred on the gear axis.
import { internalSpurGearBoreOutline, spurGearFlankSamples, spurGearOutline, type SpurGearOutline, type SpurGearProfileOptions } from './spurGear.js';

export const SPUR_GEAR_MAX_TEETH = 200;
/** Chord angle used for tip and root arcs. */
const ARC_STEP_RAD = Math.PI / 90;

function flatten(outline: SpurGearOutline): [number, number][] {
  const points: [number, number][] = [outline.start];
  const push = (p: [number, number]) => {
    const last = points[points.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-9) points.push(p);
  };
  for (const segment of outline.segments) {
    if (segment.kind === 'spline') { segment.points.forEach(push); continue; }
    const from = points[points.length - 1], r = Math.hypot(segment.to[0], segment.to[1]);
    const a0 = Math.atan2(from[1], from[0]);
    let sweep = Math.atan2(segment.to[1], segment.to[0]) - a0;
    while (sweep <= 0) sweep += 2 * Math.PI;
    const steps = Math.max(1, Math.ceil(sweep / ARC_STEP_RAD));
    for (let i = 1; i < steps; i++) push([r * Math.cos(a0 + (sweep * i) / steps), r * Math.sin(a0 + (sweep * i) / steps)]);
    push(segment.to);
  }
  const first = points[0], last = points[points.length - 1];
  if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1e-9) points.pop();
  return points;
}

/** Closed CCW polygon of an external involute spur gear, tooth 0 on +X,
 *  centred on the origin. Throws SpurGearProfileError for invalid teeth. */
export function spurGearPolygon(options: SpurGearProfileOptions): [number, number][] {
  return flatten(spurGearOutline(options));
}

/** The same gear with its corners spaced evenly along each curve, not evenly in radius: enough of them in the root fillets, so that
 *  each flank, fillet, tip and root can be recognised as one curve (mesh-curves.ts). For new gears of the shape library. */
export function evenSpurGearPolygon(options: SpurGearProfileOptions): [number, number][] {
  const { radii, rs, ts, involuteStart } = spurGearFlankSamples(options, 300);
  const polar = (r: number, a: number): [number, number] => [r * Math.cos(a), r * Math.sin(a)];
  /** Radius and half-angle at `sides + 1` places as far apart along the curve between two samples. */
  const even = (first: number, last: number, sides: number): [number, number][] => {
    const way = [0];
    for (let i = first + 1; i <= last; i++) {
      const a = polar(rs[i - 1], ts[i - 1]), b = polar(rs[i], ts[i]);
      way.push(way[way.length - 1] + Math.hypot(a[0] - b[0], a[1] - b[1]));
    }
    return Array.from({ length: sides + 1 }, (_, j) => {
      const at = way[way.length - 1] * j / sides;
      let i = 1;
      while (i < way.length - 1 && way[i] < at) i++;
      const u = (at - way[i - 1]) / (way[i] - way[i - 1]), k = first + i;
      return [rs[k - 1] + u * (rs[k] - rs[k - 1]), ts[k - 1] + u * (ts[k] - ts[k - 1])];
    });
  };
  const flank = involuteStart > 0 && involuteStart < rs.length - 1
    ? [...even(0, involuteStart, 12), ...even(involuteStart, rs.length - 1, 10).slice(1)]
    : even(0, rs.length - 1, 22);
  const pitch = 2 * Math.PI / options.teeth, root = flank[0][1], tip = flank[flank.length - 1][1], arcSides = 4;
  const points: [number, number][] = [];
  for (let tooth = 0; tooth < options.teeth; tooth++) {
    const middle = tooth * pitch;
    for (const [r, a] of flank) points.push(polar(r, middle - a));
    for (let i = 1; i < arcSides; i++) points.push(polar(radii.tip, middle + tip * (2 * i / arcSides - 1)));
    for (const [r, a] of [...flank].reverse()) points.push(polar(r, middle + a));
    for (let i = 1; i < arcSides; i++) points.push(polar(radii.root, middle + root + (pitch - 2 * root) * i / arcSides));
  }
  return points;
}

/** Tooth-space cutter for an internal (ring) gear with the same rack:
 *  subtract it from a larger disc to make the ring. */
export function internalSpurGearPolygon(options: SpurGearProfileOptions): [number, number][] {
  return flatten(internalSpurGearBoreOutline(options));
}
