// SPDX-License-Identifier: BSD-3-Clause
// Lazy wrapper around the vendored MIT Kiri:Moto 4.7.0 headless FDM slicing engine
// (PLAN.md P42). Loaded dynamically only when the user selects the Kiri:Moto engine.
import {
  normalizeFdmSettings,
  SLICER_ROLE_INFILL,
  SLICER_ROLE_INNER_WALL,
  SLICER_ROLE_OUTER_WALL,
  SLICER_ROLE_SKIN,
  SLICER_ROLE_SKIRT,
} from '@brickwright/cad-geometry';
import type {
  BodyMesh,
  FdmInfillPattern,
  FdmSliceResult,
  FdmSliceSettings,
  KiriPrinterProfileId,
  SlicerLayerPreview,
} from '@brickwright/cad-geometry';
import type { KiriPrint, KiriWidget } from '../vendor/kiri-fdm-engine.mjs';

export interface KiriProfileEntry {
  readonly id: KiriPrinterProfileId;
  readonly label: string;
}

export const KIRI_PRINTER_PROFILES: readonly KiriProfileEntry[] = [
  { id: 'generic-marlin', label: 'Generic Marlin' },
  { id: 'generic-klipper', label: 'Generic Klipper' },
  { id: 'bambu-a1', label: 'Bambu Lab A1' },
  { id: 'bambu-p1s', label: 'Bambu Lab P1S / X1' },
  { id: 'prusa-mk3s', label: 'Prusa i3 MK3S+' },
  { id: 'prusa-mini', label: 'Prusa MINI' },
  { id: 'creality-ender3', label: 'Creality Ender 3' },
];

type KiriEngineModule = typeof import('../vendor/kiri-fdm-engine.mjs');
type KiriProfileMap = Record<string, { label: string; device: Record<string, unknown> }>;

let enginePromise: Promise<{ engine: KiriEngineModule; profiles: KiriProfileMap }> | undefined;

async function loadKiriEngine(): Promise<{ engine: KiriEngineModule; profiles: KiriProfileMap }> {
  if (!enginePromise) {
    enginePromise = (async () => {
      if (typeof (globalThis as Record<string, unknown>).self === 'undefined') {
        (globalThis as Record<string, unknown>).self = globalThis;
      }
      const [engine, profilesMod] = await Promise.all([
        import('../vendor/kiri-fdm-engine.mjs'),
        import('../vendor/kiri-fdm-profiles.json', { with: { type: 'json' } }),
      ]);
      const profiles = (profilesMod.default ?? profilesMod) as unknown as KiriProfileMap;
      return { engine, profiles };
    })();
  }
  return enginePromise;
}

function mapInfillType(pattern: FdmInfillPattern): string {
  switch (pattern) {
    case 'gyroid': return 'gyroid';
    case 'hex': return 'hex';
    case 'cubic': return 'cubic';
    case 'rectilinear': return 'linear';
    case 'lines': return 'linear';
    case 'grid':
    default: return 'grid';
  }
}

function roleFromKiriType(type: string | undefined): number {
  if (!type) return SLICER_ROLE_OUTER_WALL;
  const lower = type.toLowerCase();
  if (lower.includes('infill') || lower.includes('sparse') || lower.includes('support')) return SLICER_ROLE_INFILL;
  if (lower.includes('solid') || lower.includes('top') || lower.includes('bottom') || lower.includes('skin')) return SLICER_ROLE_SKIN;
  if (lower.includes('inner')) return SLICER_ROLE_INNER_WALL;
  if (lower.includes('brim') || lower.includes('skirt') || lower.includes('raft')) return SLICER_ROLE_SKIRT;
  return SLICER_ROLE_OUTER_WALL;
}

export async function sliceBodiesWithKiri(
  bodies: readonly BodyMesh[],
  rawSettings: Partial<FdmSliceSettings> = {},
): Promise<FdmSliceResult> {
  const settings = normalizeFdmSettings(rawSettings);
  const { engine, profiles } = await loadKiriEngine();
  const { FDM, newWidget, conf, POLY } = engine;

  // Merge all solid body triangles in Z-up Kiri coordinates: (x, y, z)_cad -> (x, -z, y)_kiri.
  let totalTris = 0;
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;

  for (const body of bodies) {
    const pos = body.positions;
    const idx = body.indices;
    if (!pos.length || !idx.length) continue;
    totalTris += Math.floor(idx.length / 3);
    for (let i = 0; i < pos.length; i += 3) {
      const kx = pos[i];
      const ky = -pos[i + 2];
      const kz = pos[i + 1];
      if (kx < minX) minX = kx;
      if (kx > maxX) maxX = kx;
      if (ky < minY) minY = ky;
      if (ky > maxY) maxY = ky;
      if (kz < minZ) minZ = kz;
      if (kz > maxZ) maxZ = kz;
    }
  }

  if (totalTris === 0 || !Number.isFinite(minX)) {
    throw new Error('Build a solid before slicing');
  }

  const sizeX = maxX - minX;
  const sizeY = maxY - minY;
  const sizeZ = maxZ - minZ;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  const verts = new Float32Array(totalTris * 9);
  let out = 0;
  for (const body of bodies) {
    const pos = body.positions;
    const idx = body.indices;
    for (let i = 0; i + 2 < idx.length; i += 3) {
      for (let v = 0; v < 3; v++) {
        const vi = idx[i + v] * 3;
        verts[out++] = pos[vi] - cx;
        verts[out++] = -pos[vi + 2] - cy;
        verts[out++] = pos[vi + 1] - minZ;
      }
    }
  }

  const profileId = rawSettings.printerProfile ?? (
    settings.flavor === 'bambu' ? 'bambu-a1'
      : settings.flavor === 'klipper' ? 'generic-klipper'
        : 'generic-marlin'
  );
  const chosenProfile = profiles[profileId] ?? profiles['generic-marlin'];
  const device = Object.assign(
    structuredClone(conf.defaults.fdm.d),
    chosenProfile?.device ? structuredClone(chosenProfile.device) : {},
  ) as Record<string, unknown>;

  const bedW = Number(device.bedWidth ?? settings.bedSizeMm[0]);
  const bedD = Number(device.bedDepth ?? settings.bedSizeMm[1]);
  const bedH = Number(device.maxHeight ?? settings.bedSizeMm[2]);

  const processCfg = Object.assign(structuredClone(conf.defaults.fdm.p), {
    sliceHeight: settings.layerHeightMm,
    firstSliceHeight: settings.firstLayerHeightMm,
    sliceLineWidth: settings.lineWidthMm,
    sliceShells: settings.walls,
    sliceTopLayers: settings.topLayers,
    sliceBottomLayers: settings.bottomLayers,
    sliceFillSparse: settings.infillPercent / 100,
    sliceFillType: mapInfillType(settings.infillPattern),
    sliceSupportEnable: Boolean(rawSettings.supports),
    sliceSupportDensity: Math.max(0.05, Math.min(0.5, (rawSettings.supportDensityPercent ?? 15) / 100)),
    firstLayerBrim: settings.brimMm > 0 ? Math.max(1, Math.round(settings.brimMm / settings.lineWidthMm)) : 0,
    outputTemp: settings.nozzleTempC,
    outputBedTemp: settings.bedTempC,
    firstLayerNozzleTemp: settings.nozzleTempC,
    firstLayerBedTemp: settings.bedTempC,
    outputFeedrate: settings.printSpeedMmS,
    firstLayerRate: settings.firstLayerSpeedMmS,
    outputSeekrate: settings.travelSpeedMmS,
    outputRetractDist: settings.retractMm,
    outputRetractSpeed: settings.retractSpeedMmS,
    zHopDistance: settings.zHopMm,
  });

  const kiriSettings = {
    mode: 'FDM',
    controller: { threaded: false },
    render: false,
    filter: { FDM: chosenProfile?.label ?? 'Generic' },
    device,
    process: processCfg,
  };

  const widget: KiriWidget = newWidget('cad-1');
  widget.loadVertices(verts);
  widget.settings = kiriSettings;

  const host = globalThis as unknown as {
    self: Record<string, unknown>;
    kiri_worker?: Record<string, unknown>;
  };
  const prevWorker = host.self.kiri_worker;
  const workerState = {
    current: { print: null as KiriPrint | null, mode: 'FDM' },
    setPrint(p: KiriPrint) {
      this.current.print = p;
      return p;
    },
    minions: {
      running: false,
      concurrent: 0,
      setPoints() {},
      broadcast() {},
      subtract({ a, b, outA, outB, z, area, wasm }: { a: unknown; b: unknown; outA: unknown; outB: unknown; z: number; area: number; wasm?: boolean }) {
        POLY.subtract(a, b, outA, outB, z, area, { wasm });
        return Promise.resolve();
      },
      union(polys: unknown, minarea: number) {
        return Promise.resolve(POLY.union(polys, minarea, true));
      },
      fill(polys: unknown, angle: number, spacing: number, output: unknown[] | undefined, minLen?: number, maxLen?: number) {
        const res = POLY.fillArea(polys, angle, spacing, [], minLen, maxLen);
        if (output) output.push(...res);
        return Promise.resolve(res);
      },
    },
    cache: { 'cad-1': widget },
  };
  host.self.kiri_worker = workerState;

  try {
    await new Promise<void>((resolve, reject) => {
      FDM.slice(kiriSettings, widget, () => {}, (err?: unknown) => (err ? reject(err) : resolve()));
    });
    if (FDM.slicePost) {
      FDM.slicePost(kiriSettings, () => {});
    }
    await FDM.prepare([widget], kiriSettings, () => {});
    const print = workerState.current.print;
    if (!print) throw new Error('Kiri:Moto produced no print output');

    const chunks: string[] = [];
    await FDM.export(print, (line?: string) => {
      if (line !== undefined) chunks.push(line);
    });
    const gcode = chunks.join('\n') + '\n';

    // Convert Kiri:Moto print.output layers back into CrispCAD Y-up world preview segments.
    const layers: SlicerLayerPreview[] = [];
    const output = print.output ?? [];
    for (let i = 0; i < output.length; i++) {
      const layer = output[i];
      const segs: number[] = [];
      const roles: number[] = [];
      let prevX = 0, prevY = 0, prevZ = 0;
      let hasPrev = false;
      for (let j = 0; j < layer.length; j++) {
        const pt = layer[j];
        const p = pt.point;
        if (!p) continue;
        // Kiri (kx, ky, kz) -> CrispCAD world (kx + cx, kz + minZ, -(ky + cy))
        const wx = p.x + cx;
        const wy = p.z + minZ;
        const wz = -(p.y + cy);
        if (hasPrev && pt.emit > 0) {
          segs.push(prevX, prevY, prevZ, wx, wy, wz);
          roles.push(roleFromKiriType(pt.type));
        }
        prevX = wx;
        prevY = wy;
        prevZ = wz;
        hasPrev = true;
      }
      const zMm = Number(layer.z ?? layer.slice?.z ?? (i + 1) * settings.layerHeightMm);
      layers.push({
        index: i,
        zMm,
        segments: new Float32Array(segs),
        roles: new Uint8Array(roles),
      });
    }

    // Kiri:Moto's print.distance is total extruded filament length in mm.
    const filamentArea = Math.PI * (settings.filamentDiameterMm / 2) ** 2;
    const filamentMm = Number(print.distance || 0);
    const extrudedVolMm3 = filamentMm * filamentArea;
    const filamentGrams = (extrudedVolMm3 / 1000) * settings.densityGcm3;

    const fitsBed = sizeX <= bedW + 0.01 && sizeY <= bedD + 0.01 && sizeZ <= bedH + 0.01;
    const warnings: string[] = [];
    if (!fitsBed) {
      warnings.push(
        `Model (${sizeX.toFixed(1)} × ${sizeY.toFixed(1)} × ${sizeZ.toFixed(1)} mm) exceeds bed (${bedW} × ${bedD} × ${bedH} mm).`,
      );
    }

    return {
      gcode,
      layers,
      warnings,
      settings,
      stats: {
        layers: layers.length,
        filamentMm,
        filamentGrams,
        estimatedSeconds: Math.max(1, Math.round(Number(print.time || 0))),
        boundsMm: { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] },
        fitsBed,
      },
    };
  } finally {
    host.self.kiri_worker = prevWorker;
  }
}
