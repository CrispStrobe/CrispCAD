// SPDX-License-Identifier: BSD-3-Clause
// Clean-room FDM G-code slicer (PLAN.md P42) built on Manifold's Apache-2.0 CrossSection
// (slice, Clipper2 offset, boolean) with zero additional runtime dependencies.
import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import { t } from '@brickwright/cad-core';
import type { BodyMesh } from '../kernel.js';

export class EmptyModelSliceError extends Error {
  constructor(readonly layerCount: number, readonly lineWidthMm: number) {
    super(t`No model toolpaths at ${lineWidthMm} mm line width. Reorient the part or check its wall thickness.`);
    this.name = 'EmptyModelSliceError';
  }
}

export type FdmSlicerEngine = 'builtin' | 'kiri';
export type FdmInfillPattern = 'grid' | 'rectilinear' | 'lines' | 'gyroid' | 'hex' | 'cubic';
export type FdmGcodeFlavor = 'marlin' | 'klipper' | 'bambu';
export type KiriPrinterProfileId =
  | 'generic-marlin'
  | 'generic-klipper'
  | 'bambu-a1'
  | 'bambu-p1s'
  | 'prusa-mk3s'
  | 'prusa-mini'
  | 'creality-ender3';

export interface FdmSliceSettings {
  readonly engine?: FdmSlicerEngine;
  readonly printerProfile?: KiriPrinterProfileId;
  readonly supports?: boolean;
  readonly supportDensityPercent?: number;
  readonly layerHeightMm: number;
  readonly firstLayerHeightMm: number;
  readonly lineWidthMm: number;
  readonly filamentDiameterMm: number;
  readonly walls: number;
  readonly topLayers: number;
  readonly bottomLayers: number;
  readonly infillPercent: number;
  readonly infillPattern: FdmInfillPattern;
  readonly skirtLoops: number;
  readonly brimMm: number;
  readonly nozzleTempC: number;
  readonly bedTempC: number;
  readonly printSpeedMmS: number;
  readonly firstLayerSpeedMmS: number;
  readonly travelSpeedMmS: number;
  readonly retractMm: number;
  readonly retractSpeedMmS: number;
  readonly zHopMm: number;
  readonly bedSizeMm: readonly [number, number, number];
  readonly centerOnBed: boolean;
  readonly flavor: FdmGcodeFlavor;
  readonly densityGcm3: number;
}

export const DEFAULT_FDM_SLICE_SETTINGS: Readonly<FdmSliceSettings> = Object.freeze({
  layerHeightMm: 0.2,
  firstLayerHeightMm: 0.2,
  lineWidthMm: 0.42,
  filamentDiameterMm: 1.75,
  walls: 2,
  topLayers: 4,
  bottomLayers: 3,
  infillPercent: 15,
  infillPattern: 'grid',
  skirtLoops: 1,
  brimMm: 0,
  nozzleTempC: 210,
  bedTempC: 60,
  printSpeedMmS: 60,
  firstLayerSpeedMmS: 25,
  travelSpeedMmS: 150,
  retractMm: 0.8,
  retractSpeedMmS: 35,
  zHopMm: 0.2,
  bedSizeMm: [220, 220, 250] as const,
  centerOnBed: true,
  flavor: 'marlin',
  densityGcm3: 1.24,
});

/** Role tag per preview segment: 0=outer wall, 1=inner wall, 2=skin, 3=infill, 4=skirt/brim. */
export const SLICER_ROLE_OUTER_WALL = 0;
export const SLICER_ROLE_INNER_WALL = 1;
export const SLICER_ROLE_SKIN = 2;
export const SLICER_ROLE_INFILL = 3;
export const SLICER_ROLE_SKIRT = 4;

export interface SlicerLayerPreview {
  readonly index: number;
  readonly zMm: number;
  /** World-space line segments [x0, y0, z, x1, y1, z, ...] aligned with the model in the viewport. */
  readonly segments: Float32Array;
  /** One role tag per segment (SLICER_ROLE_*). */
  readonly roles: Uint8Array;
}

export interface FdmSliceStats {
  readonly layers: number;
  readonly filamentMm: number;
  readonly filamentGrams: number;
  readonly estimatedSeconds: number;
  readonly boundsMm: { readonly min: readonly [number, number, number]; readonly max: readonly [number, number, number] };
  readonly fitsBed: boolean;
}

export interface FdmSliceResult {
  readonly gcode: string;
  /** The same G-code as the .gcode.3mf a Bambu Lab printer lists and prints; only from the presets for one. */
  readonly bambuPackage?: Uint8Array;
  readonly settings: FdmSliceSettings;
  readonly stats: FdmSliceStats;
  readonly layers: readonly SlicerLayerPreview[];
  readonly warnings: readonly string[];
}

type Pt2 = [number, number];
type Seg2 = [number, number, number, number];

const MAX_LAYERS = 2000;

function clamp(v: number, lo: number, hi: number): number {
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo;
}

export function normalizeFdmSettings(input: Partial<FdmSliceSettings> = {}): FdmSliceSettings {
  const d = DEFAULT_FDM_SLICE_SETTINGS;
  const bed = input.bedSizeMm ?? d.bedSizeMm;
  const pattern: FdmInfillPattern = input.infillPattern === 'rectilinear' || input.infillPattern === 'lines' ? input.infillPattern : 'grid';
  const flavor: FdmGcodeFlavor = input.flavor === 'klipper' || input.flavor === 'bambu' ? input.flavor : 'marlin';
  return {
    layerHeightMm: clamp(input.layerHeightMm ?? d.layerHeightMm, 0.06, 0.6),
    firstLayerHeightMm: clamp(input.firstLayerHeightMm ?? d.firstLayerHeightMm, 0.08, 0.6),
    lineWidthMm: clamp(input.lineWidthMm ?? d.lineWidthMm, 0.2, 1.2),
    filamentDiameterMm: clamp(input.filamentDiameterMm ?? d.filamentDiameterMm, 1.0, 3.5),
    walls: Math.round(clamp(input.walls ?? d.walls, 1, 8)),
    topLayers: Math.round(clamp(input.topLayers ?? d.topLayers, 0, 20)),
    bottomLayers: Math.round(clamp(input.bottomLayers ?? d.bottomLayers, 0, 20)),
    infillPercent: clamp(input.infillPercent ?? d.infillPercent, 0, 100),
    infillPattern: pattern,
    skirtLoops: Math.round(clamp(input.skirtLoops ?? d.skirtLoops, 0, 5)),
    brimMm: clamp(input.brimMm ?? d.brimMm, 0, 15),
    nozzleTempC: Math.round(clamp(input.nozzleTempC ?? d.nozzleTempC, 150, 320)),
    bedTempC: Math.round(clamp(input.bedTempC ?? d.bedTempC, 0, 120)),
    printSpeedMmS: clamp(input.printSpeedMmS ?? d.printSpeedMmS, 10, 300),
    firstLayerSpeedMmS: clamp(input.firstLayerSpeedMmS ?? d.firstLayerSpeedMmS, 5, 100),
    travelSpeedMmS: clamp(input.travelSpeedMmS ?? d.travelSpeedMmS, 20, 500),
    retractMm: clamp(input.retractMm ?? d.retractMm, 0, 10),
    retractSpeedMmS: clamp(input.retractSpeedMmS ?? d.retractSpeedMmS, 5, 100),
    zHopMm: clamp(input.zHopMm ?? d.zHopMm, 0, 5),
    bedSizeMm: [clamp(bed[0], 50, 1000), clamp(bed[1], 50, 1000), clamp(bed[2], 50, 1000)],
    centerOnBed: input.centerOnBed ?? d.centerOnBed,
    flavor,
    densityGcm3: clamp(input.densityGcm3 ?? d.densityGcm3, 0.5, 5.0),
  };
}

/**
 * Generates clipped hatch segments inside a set of 2D polygons (outer CCW + hole CW)
 * at a given angle (radians) and line spacing (mm), using exact odd-even scanline clipping.
 */
function hatchPolygons(polygons: readonly (readonly Pt2[])[], angleRad: number, spacingMm: number): Seg2[] {
  if (!polygons.length || spacingMm <= 0) return [];
  const cos = Math.cos(-angleRad);
  const sin = Math.sin(-angleRad);
  const cosInv = Math.cos(angleRad);
  const sinInv = Math.sin(angleRad);

  let minY = Infinity;
  let maxY = -Infinity;
  const rotPolys: Pt2[][] = [];
  for (const poly of polygons) {
    if (poly.length < 3) continue;
    const rp: Pt2[] = new Array(poly.length);
    for (let i = 0; i < poly.length; i++) {
      const [x, y] = poly[i];
      const rx = x * cos - y * sin;
      const ry = x * sin + y * cos;
      rp[i] = [rx, ry];
      if (ry < minY) minY = ry;
      if (ry > maxY) maxY = ry;
    }
    rotPolys.push(rp);
  }
  if (!rotPolys.length || !Number.isFinite(minY)) return [];

  const segments: Seg2[] = [];
  const startY = Math.floor(minY / spacingMm) * spacingMm + spacingMm * 0.5;
  let flip = false;
  for (let y = startY; y <= maxY; y += spacingMm) {
    const xs: number[] = [];
    for (const poly of rotPolys) {
      const n = poly.length;
      for (let i = 0; i < n; i++) {
        const [ax, ay] = poly[i];
        const [bx, by] = poly[(i + 1) % n];
        if ((ay <= y && by > y) || (by <= y && ay > y)) {
          const t = (y - ay) / (by - ay);
          xs.push(ax + t * (bx - ax));
        }
      }
    }
    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);
    const row: Seg2[] = [];
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const x0 = xs[k];
      const x1 = xs[k + 1];
      if (x1 - x0 < 0.05) continue;
      const wx0 = x0 * cosInv - y * sinInv;
      const wy0 = x0 * sinInv + y * cosInv;
      const wx1 = x1 * cosInv - y * sinInv;
      const wy1 = x1 * sinInv + y * cosInv;
      row.push(flip ? [wx1, wy1, wx0, wy0] : [wx0, wy0, wx1, wy1]);
    }
    if (flip) row.reverse();
    for (const s of row) segments.push(s);
    flip = !flip;
  }
  return segments;
}

/** Reorders closed loops greedily by nearest start point to minimize travel moves. */
function orderLoops(loops: readonly (readonly Pt2[])[], startX: number, startY: number): Pt2[][] {
  const remaining = loops.filter(l => l.length >= 3).map(l => l.map(p => [p[0], p[1]] as Pt2));
  const ordered: Pt2[][] = [];
  let cx = startX;
  let cy = startY;
  while (remaining.length) {
    let bestLoop = 0;
    let bestVert = 0;
    let bestD2 = Infinity;
    for (let li = 0; li < remaining.length; li++) {
      const loop = remaining[li];
      for (let vi = 0; vi < loop.length; vi++) {
        const dx = loop[vi][0] - cx;
        const dy = loop[vi][1] - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestLoop = li;
          bestVert = vi;
        }
      }
    }
    const chosen = remaining.splice(bestLoop, 1)[0];
    const rotated = bestVert === 0 ? chosen : [...chosen.slice(bestVert), ...chosen.slice(0, bestVert)];
    ordered.push(rotated);
    cx = rotated[0][0];
    cy = rotated[0][1];
  }
  return ordered;
}

function fmt(n: number, digits = 3): string {
  const s = n.toFixed(digits);
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}

function startGcode(s: FdmSliceSettings): string[] {
  const lines = [
    `; Generated by CrispCAD FDM Slicer (BSD-3-Clause)`,
    `; Flavor: ${s.flavor}`,
    `; Layer height: ${fmt(s.layerHeightMm, 2)} mm, Line width: ${fmt(s.lineWidthMm, 2)} mm, Walls: ${s.walls}, Infill: ${fmt(s.infillPercent, 0)}% (${s.infillPattern})`,
    `G90 ; absolute positioning`,
    `M83 ; relative extrusion`,
    `G21 ; millimetres`,
  ];
  if (s.bedTempC > 0) lines.push(`M140 S${s.bedTempC} ; set bed temp`);
  lines.push(`M104 S${s.nozzleTempC} ; set nozzle temp`);
  lines.push(`G28 ; home all axes`);
  if (s.bedTempC > 0) lines.push(`M190 S${s.bedTempC} ; wait for bed temp`);
  lines.push(`M109 S${s.nozzleTempC} ; wait for nozzle temp`);
  lines.push(`G92 E0 ; reset extruder`);
  lines.push(`G1 Z${fmt(Math.max(2, s.firstLayerHeightMm + s.zHopMm), 3)} F${Math.round(s.travelSpeedMmS * 60)}`);
  return lines;
}

function endGcode(s: FdmSliceSettings, maxZ: number): string[] {
  const parkZ = Math.min(s.bedSizeMm[2], maxZ + 10);
  return [
    `; End G-code`,
    ...(s.retractMm > 0 ? [`G1 E-${fmt(s.retractMm, 3)} F${Math.round(s.retractSpeedMmS * 60)}`] : []),
    `G0 Z${fmt(parkZ, 3)} F${Math.round(s.travelSpeedMmS * 60)}`,
    `G0 X0 Y${fmt(Math.min(s.bedSizeMm[1] - 5, Math.max(0, s.bedSizeMm[1] * 0.9)), 1)} F${Math.round(s.travelSpeedMmS * 60)}`,
    `M104 S0 ; nozzle off`,
    `M140 S0 ; bed off`,
    `M107 ; fan off`,
    `M84 ; motors off`,
  ];
}

/**
 * Slices printable solid bodies into standard relative-E FDM G-code plus per-layer 3D preview geometry.
 */
export function sliceBodiesForFdm(
  module: ManifoldToplevel,
  bodies: readonly BodyMesh[],
  inputSettings: Partial<FdmSliceSettings> = {},
): FdmSliceResult {
  const settings = normalizeFdmSettings(inputSettings);
  const printable = bodies.filter(b => !b.reference && !b.hole && !b.sheet && b.indices.length >= 3);
  if (!printable.length) {
    throw new Error('No printable solid bodies in the model.');
  }

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const b of printable) {
    minX = Math.min(minX, b.bounds.min[0]);
    minY = Math.min(minY, b.bounds.min[1]);
    minZ = Math.min(minZ, b.bounds.min[2]);
    maxX = Math.max(maxX, b.bounds.max[0]);
    maxY = Math.max(maxY, b.bounds.max[1]);
    maxZ = Math.max(maxZ, b.bounds.max[2]);
  }
  const sizeX = maxX - minX;
  const sizeY = maxY - minY;
  const sizeZ = maxZ - minZ;
  if (!(sizeZ > 0)) throw new Error('Model has zero height.');

  const shiftX = settings.centerOnBed ? settings.bedSizeMm[0] / 2 - (minX + maxX) / 2 : -minX;
  const shiftY = settings.centerOnBed ? settings.bedSizeMm[1] / 2 - (minY + maxY) / 2 : -minY;
  const shiftZ = -minZ;

  const warnings: string[] = [];
  const fitsBed = sizeX <= settings.bedSizeMm[0] + 1e-4 && sizeY <= settings.bedSizeMm[1] + 1e-4 && sizeZ <= settings.bedSizeMm[2] + 1e-4;
  if (!fitsBed) {
    warnings.push(`Model (${fmt(sizeX, 1)} × ${fmt(sizeY, 1)} × ${fmt(sizeZ, 1)} mm) exceeds bed (${settings.bedSizeMm.join(' × ')} mm).`);
  }

  const layerCount = Math.max(1, 1 + Math.ceil(Math.max(0, sizeZ - settings.firstLayerHeightMm) / settings.layerHeightMm));
  if (layerCount > MAX_LAYERS) {
    throw new Error(`Model requires ${layerCount} layers (maximum ${MAX_LAYERS}). Increase layer height.`);
  }

  const manifolds: Manifold[] = [];
  const layerSections: CrossSection[] = [];
  try {
    for (const b of printable) {
      const m = new module.Manifold(new module.Mesh({ numProp: 3, vertProperties: b.positions, triVerts: b.indices }));
      const moved = m.translate([shiftX, shiftY, shiftZ]);
      m.delete();
      manifolds.push(moved);
    }

    const zPrints: number[] = [];
    const layerHeights: number[] = [];
    for (let i = 0; i < layerCount; i++) {
      const lh = i === 0 ? settings.firstLayerHeightMm : settings.layerHeightMm;
      const zBottom = i === 0 ? 0 : settings.firstLayerHeightMm + (i - 1) * settings.layerHeightMm;
      const zSample = Math.min(sizeZ - 1e-4, zBottom + lh * 0.5);
      const zPrint = zBottom + lh;
      zPrints.push(zPrint);
      layerHeights.push(lh);

      let combined: CrossSection | null = null;
      for (const m of manifolds) {
        const cs = m.slice(zSample);
        if (cs.isEmpty()) {
          cs.delete();
          continue;
        }
        if (!combined) {
          combined = cs;
        } else {
          const next: CrossSection = combined.add(cs);
          combined.delete();
          cs.delete();
          combined = next;
        }
      }
      layerSections.push(combined ?? new module.CrossSection([]));
    }

    const filamentArea = Math.PI * (settings.filamentDiameterMm / 2) ** 2;
    const gcodeLines: string[] = startGcode(settings);
    const previewLayers: SlicerLayerPreview[] = [];

    let curX = 0;
    let curY = 0;
    let curZ = Math.max(2, settings.firstLayerHeightMm + settings.zHopMm);
    let retracted = false;
    let totalFilamentMm = 0;
    let hasModelExtrusion = false;
    let totalSeconds = 90; // Warmup + homing baseline

    const travelF = Math.round(settings.travelSpeedMmS * 60);
    const retractF = Math.round(settings.retractSpeedMmS * 60);

    for (let i = 0; i < layerCount; i++) {
      const cs = layerSections[i];
      if (cs.isEmpty()) continue;
      const zPrint = zPrints[i];
      const lh = layerHeights[i];
      const speedMmS = i === 0 ? settings.firstLayerSpeedMmS : settings.printSpeedMmS;
      const printF = Math.round(speedMmS * 60);
      const ePerMm = (settings.lineWidthMm * lh) / filamentArea;

      gcodeLines.push(`;LAYER:${i}`);
      if (i === 1) gcodeLines.push('M106 S255 ; fan on after first layer');
      gcodeLines.push(`G0 Z${fmt(zPrint, 3)} F${travelF}`);
      curZ = zPrint;

      const segCoords: number[] = [];
      const segRoles: number[] = [];

      const travelTo = (x: number, y: number) => {
        const dist = Math.hypot(x - curX, y - curY);
        if (dist < 1e-4) return;
        const doRetract = settings.retractMm > 0 && dist > 2.0 && !retracted;
        if (doRetract) {
          gcodeLines.push(`G1 E-${fmt(settings.retractMm, 3)} F${retractF}`);
          retracted = true;
          totalSeconds += settings.retractMm / settings.retractSpeedMmS;
          if (settings.zHopMm > 0) {
            gcodeLines.push(`G0 Z${fmt(curZ + settings.zHopMm, 3)} F${travelF}`);
          }
        }
        gcodeLines.push(`G0 X${fmt(x, 3)} Y${fmt(y, 3)} F${travelF}`);
        totalSeconds += dist / settings.travelSpeedMmS;
        if (doRetract) {
          if (settings.zHopMm > 0) {
            gcodeLines.push(`G0 Z${fmt(curZ, 3)} F${travelF}`);
          }
          gcodeLines.push(`G1 E${fmt(settings.retractMm, 3)} F${retractF}`);
          retracted = false;
          totalSeconds += settings.retractMm / settings.retractSpeedMmS;
        }
        curX = x;
        curY = y;
      };

      const extrudeTo = (x: number, y: number, role: number) => {
        const dist = Math.hypot(x - curX, y - curY);
        if (dist < 1e-4) return;
        const e = dist * ePerMm;
        gcodeLines.push(`G1 X${fmt(x, 3)} Y${fmt(y, 3)} E${fmt(e, 5)} F${printF}`);
        totalFilamentMm += e;
        // A skirt or brim alone cannot make a printable job. E is written with five decimals.
        if (role !== SLICER_ROLE_SKIRT && e >= 0.000005) hasModelExtrusion = true;
        totalSeconds += dist / speedMmS;
        segCoords.push(curX - shiftX, curY - shiftY, zPrint - shiftZ, x - shiftX, y - shiftY, zPrint - shiftZ);
        segRoles.push(role);
        curX = x;
        curY = y;
      };

      const emitLoops = (loops: readonly (readonly Pt2[])[], typeTag: string, role: number) => {
        const ordered = orderLoops(loops, curX, curY);
        if (!ordered.length) return;
        gcodeLines.push(`;TYPE:${typeTag}`);
        for (const loop of ordered) {
          travelTo(loop[0][0], loop[0][1]);
          for (let k = 1; k < loop.length; k++) extrudeTo(loop[k][0], loop[k][1], role);
          extrudeTo(loop[0][0], loop[0][1], role);
        }
      };

      const emitSegments = (segs: readonly Seg2[], typeTag: string, role: number) => {
        if (!segs.length) return;
        gcodeLines.push(`;TYPE:${typeTag}`);
        for (const [x0, y0, x1, y1] of segs) {
          travelTo(x0, y0);
          extrudeTo(x1, y1, role);
        }
      };

      // 1. Skirt or Brim on layer 0
      if (i === 0) {
        if (settings.brimMm > 0) {
          const brimLoops = Math.max(1, Math.round(settings.brimMm / settings.lineWidthMm));
          for (let b = brimLoops - 1; b >= 0; b--) {
            const brimCs = cs.offset((b + 0.5) * settings.lineWidthMm, 'Miter');
            if (!brimCs.isEmpty()) emitLoops(brimCs.toPolygons() as Pt2[][], 'BRIM', SLICER_ROLE_SKIRT);
            brimCs.delete();
          }
        } else if (settings.skirtLoops > 0) {
          const hull = cs.hull();
          for (let sk = 0; sk < settings.skirtLoops; sk++) {
            const skirtCs = hull.offset(3.0 + sk * settings.lineWidthMm, 'Round');
            if (!skirtCs.isEmpty()) emitLoops(skirtCs.toPolygons() as Pt2[][], 'SKIRT', SLICER_ROLE_SKIRT);
            skirtCs.delete();
          }
          hull.delete();
        }
      }

      // 2. Walls (inner first, outer last for cleaner surface finish)
      const wallPolys: Pt2[][][] = [];
      for (let w = 0; w < settings.walls; w++) {
        const wCs = cs.offset(-(w + 0.5) * settings.lineWidthMm, 'Miter');
        const polys = wCs.isEmpty() ? [] : (wCs.toPolygons() as Pt2[][]);
        wCs.delete();
        wallPolys.push(polys);
      }
      for (let w = settings.walls - 1; w >= 1; w--) {
        if (wallPolys[w].length) emitLoops(wallPolys[w], 'WALL-INNER', SLICER_ROLE_INNER_WALL);
      }
      if (wallPolys[0]?.length) {
        emitLoops(wallPolys[0], 'WALL-OUTER', SLICER_ROLE_OUTER_WALL);
      }

      // 3. Solid skins (top/bottom) and sparse infill inside the walls
      const inner = cs.offset(-(settings.walls - 0.15) * settings.lineWidthMm, 'Miter');
      if (!inner.isEmpty()) {
        const skinAngle = (i % 2 === 0 ? 45 : -45) * (Math.PI / 180);
        const allSolid = i < settings.bottomLayers || i >= layerCount - settings.topLayers || settings.infillPercent >= 100;
        if (allSolid) {
          emitSegments(hatchPolygons(inner.toPolygons() as Pt2[][], skinAngle, settings.lineWidthMm), 'SKIN', SLICER_ROLE_SKIN);
        } else {
          // Compute interior core that is covered by both bottomLayers below and topLayers above
          let core: CrossSection | null = null;
          let emptyCore = false;
          for (let k = i - settings.bottomLayers; k <= i + settings.topLayers; k++) {
            if (k === i) continue;
            if (k < 0 || k >= layerCount || layerSections[k].isEmpty()) {
              emptyCore = true;
              break;
            }
            const next: CrossSection = core ? core.intersect(layerSections[k]) : inner.intersect(layerSections[k]);
            core?.delete();
            core = next;
            if (next.isEmpty()) {
              emptyCore = true;
              break;
            }
          }
          if (emptyCore || !core) {
            core?.delete();
            emitSegments(hatchPolygons(inner.toPolygons() as Pt2[][], skinAngle, settings.lineWidthMm), 'SKIN', SLICER_ROLE_SKIN);
          } else {
            const skinRegion = inner.subtract(core);
            if (!skinRegion.isEmpty()) {
              emitSegments(hatchPolygons(skinRegion.toPolygons() as Pt2[][], skinAngle, settings.lineWidthMm), 'SKIN', SLICER_ROLE_SKIN);
            }
            skinRegion.delete();

            if (settings.infillPercent > 0) {
              const infillPolys = core.toPolygons() as Pt2[][];
              const density = settings.infillPercent / 100;
              const segs: Seg2[] = [];
              if (settings.infillPattern === 'grid') {
                const spacing = (2 * settings.lineWidthMm) / density;
                segs.push(...hatchPolygons(infillPolys, Math.PI / 4, spacing));
                segs.push(...hatchPolygons(infillPolys, -Math.PI / 4, spacing));
              } else if (settings.infillPattern === 'rectilinear') {
                const spacing = settings.lineWidthMm / density;
                segs.push(...hatchPolygons(infillPolys, skinAngle, spacing));
              } else {
                const spacing = settings.lineWidthMm / density;
                segs.push(...hatchPolygons(infillPolys, Math.PI / 4, spacing));
              }
              emitSegments(segs, 'INFILL', SLICER_ROLE_INFILL);
            }
            core.delete();
          }
        }
      }
      inner.delete();

      previewLayers.push({
        index: i,
        zMm: zPrint - shiftZ,
        segments: new Float32Array(segCoords),
        roles: new Uint8Array(segRoles),
      });
    }

    if (!hasModelExtrusion) throw new EmptyModelSliceError(previewLayers.length, settings.lineWidthMm);
    gcodeLines.push(...endGcode(settings, sizeZ));
    const filamentVolCm3 = (totalFilamentMm * filamentArea) / 1000;
    const filamentGrams = filamentVolCm3 * settings.densityGcm3;

    return {
      gcode: gcodeLines.join('\n') + '\n',
      settings,
      stats: {
        layers: previewLayers.length,
        filamentMm: totalFilamentMm,
        filamentGrams,
        estimatedSeconds: Math.round(totalSeconds),
        boundsMm: {
          min: [minX + shiftX, minY + shiftY, 0],
          max: [maxX + shiftX, maxY + shiftY, sizeZ],
        },
        fitsBed,
      },
      layers: previewLayers,
      warnings,
    };
  } finally {
    for (const cs of layerSections) cs.delete();
    for (const m of manifolds) m.delete();
  }
}
