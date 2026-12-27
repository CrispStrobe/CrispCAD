// SPDX-License-Identifier: BSD-3-Clause
// Brickwright adapter over the ported kernelCAD mesh DFM checks. Screening
// only: the results are sampled, tessellation-bounded estimates, not a
// guarantee that a slicer or printer will succeed.
import { t } from '@brickwright/cad-core';
import type { BodyMesh } from '../kernel.js';
import { checkMeshTopology, weldMesh, type MeshTopologyCheck } from './mesh-topology.js';
import { checkMinWall, type WallViolationCluster } from './minWall.js';
import { prepareFdmMesh, rankOrientations, type FdmAxisLabel, type FdmOrientationResult, type OverhangStatus } from './fdmOrientation.js';
import { TriangleBvh } from './meshBvh.js';
import type { Vec3 } from './vec3.js';

export const PRINTABILITY_CHECK_VERSION = 1;

export interface PrintabilitySettings {
  nozzleMm: number;
  maxOverhangDeg: number;
  maxBridgeMm: number;
  minWallMm: number;
  bedSizeMm: { x: number; y: number; z: number };
}

export const DEFAULT_PRINTABILITY_SETTINGS: Readonly<PrintabilitySettings> = Object.freeze({
  nozzleMm: 0.4,
  maxOverhangDeg: 45,
  maxBridgeMm: 10,
  minWallMm: 0.8,
  bedSizeMm: Object.freeze({ x: 220, y: 220, z: 250 }),
});

export interface PrintOrientationSummary {
  label?: FdmAxisLabel;
  /** Build direction in the model frame; it is rotated to +Z for printing. */
  buildDirection: Vec3;
  /** Right-handed rotation about a world axis through the origin. */
  rotation: { axis: Vec3; deg: number };
  sizeMm: { x: number; y: number; z: number };
  fitsBed: boolean;
  unsupportedAreaMm2: number;
  /** Total steep regions; `overhangs` lists a few: unsupported regions first, then the largest
   * of the rest. `overhangsOmitted` counts what was left out. */
  overhangRegions: number;
  unsupportedRegions: number;
  overhangsOmitted: number;
  overhangs: { status: OverhangStatus; areaMm2: number; maxOverhangDeg: number; spanMm?: number; reachMm?: number; bboxMin: Vec3; bboxMax: Vec3 }[];
  bedContactMm2: number;
  bedContactLow: boolean;
  tipRisk: boolean;
}

export interface BodyPrintability {
  id: string;
  name: string;
  triangles: number;
  topology: MeshTopologyCheck;
  minWall: { thresholdMm: number; thinnestMm: number | null; violations: WallViolationCluster[]; truncated: boolean; sampleCount: number };
  /** All six axis-aligned build directions, best first. Absent for meshes that are not watertight. */
  orientations?: PrintOrientationSummary[];
  /** The current orientation (+Z build direction), for comparison with the best. */
  current?: PrintOrientationSummary;
}

export interface PrintabilityReport {
  version: typeof PRINTABILITY_CHECK_VERSION;
  settings: PrintabilitySettings;
  bodies: BodyPrintability[];
  /** Plain-language summary flags for the whole design. */
  issues: string[];
  disclaimer: string;
}

const MAX_TRIANGLES = 500_000;
const MAX_REPORTED_OVERHANGS = 10;
// A small unsupported pocket roof must never hide behind larger bridged regions (it did:
// a chassis with three unsupported nut pockets listed ten bridged regions only).
const OVERHANG_PRIORITY: Record<OverhangStatus, number> = { unsupported: 0, 'short-reach': 1, 'first-layer': 2, bridged: 3 };

function summarize(result: FdmOrientationResult, limit = MAX_REPORTED_OVERHANGS): PrintOrientationSummary {
  return {
    ...(result.label !== undefined ? { label: result.label } : {}),
    buildDirection: result.buildDirection,
    rotation: { axis: result.rotation.axis, deg: result.rotation.deg },
    sizeMm: result.sizeMm,
    fitsBed: result.fitsBed,
    unsupportedAreaMm2: result.unsupportedAreaMm2,
    overhangRegions: result.overhangs.length,
    unsupportedRegions: result.overhangs.filter(o => o.status === 'unsupported').length,
    overhangsOmitted: Math.max(0, result.overhangs.length - limit),
    overhangs: [...result.overhangs].sort((a, b) => OVERHANG_PRIORITY[a.status] - OVERHANG_PRIORITY[b.status] || b.areaMm2 - a.areaMm2).slice(0, limit).map(({ status, areaMm2, maxOverhangDeg, spanMm, reachMm, bboxMin, bboxMax }) => ({ status, areaMm2, maxOverhangDeg, ...(spanMm !== undefined ? { spanMm } : {}), ...(reachMm !== undefined && Number.isFinite(reachMm) ? { reachMm } : {}), bboxMin, bboxMax })),
    bedContactMm2: result.bedContact.areaMm2,
    bedContactLow: result.bedContactLow,
    tipRisk: result.tipRisk,
  };
}

function validSettings(input: Partial<PrintabilitySettings>): PrintabilitySettings {
  const s: PrintabilitySettings = { ...DEFAULT_PRINTABILITY_SETTINGS, ...input, bedSizeMm: { ...DEFAULT_PRINTABILITY_SETTINGS.bedSizeMm, ...input.bedSizeMm } };
  const positive = [s.nozzleMm, s.maxBridgeMm, s.minWallMm, s.bedSizeMm.x, s.bedSizeMm.y, s.bedSizeMm.z];
  if (positive.some(v => !Number.isFinite(v) || v <= 0 || v > 1e5) || !Number.isFinite(s.maxOverhangDeg) || s.maxOverhangDeg <= 0 || s.maxOverhangDeg >= 90)
    throw new RangeError(t('Printability settings must be finite positive millimetres and an overhang angle between 0 and 90 degrees'));
  return s;
}

/** Screen evaluated solid bodies for FDM printing: watertightness, sampled
 *  minimum wall thickness, overhangs/bridges and the six axis orientations. */
export function checkPrintability(bodies: readonly Pick<BodyMesh, 'id'|'name'|'positions'|'indices'|'reference'|'hole'>[], { allOverhangs, ...options }: Partial<PrintabilitySettings> & { /** List every steep region (up to 1000 per orientation) instead of the first ten. */ allOverhangs?: boolean } = {}): PrintabilityReport {
  const settings = validSettings(options);
  const solids = bodies.filter(b => !b.reference && !b.hole && b.indices.length > 0);
  const total = solids.reduce((n, b) => n + b.indices.length / 3, 0);
  if (total > MAX_TRIANGLES) throw new RangeError(t`Printability check is limited to ${MAX_TRIANGLES} triangles; the design has ${total}`);
  const issues: string[] = [];
  const reports = solids.map((body): BodyPrintability => {
    const mesh = weldMesh(body), topology = checkMeshTopology(mesh);
    const wall = checkMinWall(mesh, settings.minWallMm, { bvh: new TriangleBvh(mesh) });
    const report: BodyPrintability = {
      id: body.id, name: body.name, triangles: mesh.triangles.length / 3, topology,
      minWall: { thresholdMm: settings.minWallMm, thinnestMm: Number.isFinite(wall.thinnestMm) ? wall.thinnestMm : null, violations: wall.violations, truncated: wall.truncated, sampleCount: wall.sampleCount },
    };
    if (!topology.watertight) { issues.push(`${body.name}: mesh is not watertight (${topology.openEdges} open, ${topology.nonManifoldEdges} non-manifold edges)`); }
    else {
      const triCount = mesh.triangles.length / 3;
      const prep = prepareFdmMesh({ vertices: mesh.vertices, triangles: mesh.triangles, faceOfTri: Array.from({ length: triCount }, (_, i) => i), faceRefs: [] });
      const ranked = rankOrientations(prep, settings).map(result => summarize(result, allOverhangs ? 1000 : MAX_REPORTED_OVERHANGS));
      report.orientations = ranked;
      report.current = ranked.find(r => r.label === '+z');
      const best = ranked[0];
      if (!best.fitsBed) issues.push(`${body.name}: does not fit the ${settings.bedSizeMm.x}×${settings.bedSizeMm.y}×${settings.bedSizeMm.z} mm bed in any axis orientation`);
      else if (best.unsupportedAreaMm2 > 0) issues.push(`${body.name}: needs support in every axis orientation (best ${best.label}: ${best.unsupportedAreaMm2.toFixed(1)} mm² unsupported)`);
      if (report.current && best.label !== '+z' && report.current.unsupportedAreaMm2 > best.unsupportedAreaMm2) issues.push(`${body.name}: printing with ${best.label} up reduces unsupported area`);
    }
    if (wall.violations.length) issues.push(`${body.name}: walls thinner than ${settings.minWallMm} mm (thinnest ${wall.thinnestMm.toFixed(2)} mm)`);
    return report;
  });
  return { version: PRINTABILITY_CHECK_VERSION, settings, bodies: reports, issues, disclaimer: 'Sampled engineering screening of the tessellated mesh, not a guarantee of a successful print.' };
}
