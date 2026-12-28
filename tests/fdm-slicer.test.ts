// SPDX-License-Identifier: BSD-3-Clause
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  createCadSession,
  defaultCodeProgram,
  normalizePrinterUrl,
  sanitizeGcodeFilename,
  uploadGcodeToLanPrinter,
} from '@brickwright/cad-core';
import { createGeometryKernel, EmptyModelSliceError } from '@brickwright/cad-geometry';
import { KIRI_PRINTER_PROFILES, sliceBodiesWithKiri } from '../packages/editor/src/kiri-slicer.js';
import type { GeometryKernel } from '@brickwright/cad-geometry';

let kernel: GeometryKernel;

beforeAll(async () => {
  kernel = await createGeometryKernel({ wasmBinary: readFileSync('node_modules/manifold-3d/manifold.wasm') });
});

describe('Built-in clean-room FDM slicer (PLAN.md P42)', () => {
  it('rejects empty, skirt-only and brim-only jobs for a thin upright plate', () => {
    const s = createCadSession();
    s.add({ kind: 'box', size: [10, 0.4, 4] }, { name: 'Thin sheet' });
    const {bodies} = kernel.evaluate(s.state.document);
    for (const settings of [{skirtLoops: 0}, {skirtLoops: 1}, {brimMm: 1}]) {
      expect(() => kernel.sliceForPrint(bodies, settings)).toThrow(EmptyModelSliceError);
    }
    const flat = createCadSession();
    flat.add({ kind: 'box', size: [10, 4, 0.4] }, { name: 'Sheet laid flat' });
    expect(kernel.sliceForPrint(kernel.evaluate(flat.state.document).bodies, {skirtLoops: 0}).stats.filamentMm).toBeGreaterThan(0);
  });

  it('slices a solid box into standard relative-E G-code with walls, skins, infill, skirt and layer previews', () => {
    const s = createCadSession();
    s.add({ kind: 'box', size: [20, 20, 10] }, { name: 'Cube' });
    const evalResult = kernel.evaluate(s.state.document);
    const sliced = kernel.sliceForPrint(evalResult.bodies, {
      layerHeightMm: 0.2,
      firstLayerHeightMm: 0.2,
      walls: 2,
      topLayers: 3,
      bottomLayers: 3,
      infillPercent: 20,
      infillPattern: 'grid',
      skirtLoops: 1,
      bedSizeMm: [220, 220, 250],
      centerOnBed: true,
      flavor: 'marlin',
    });

    expect(sliced.stats.layers).toBe(50);
    expect(sliced.stats.fitsBed).toBe(true);
    expect(sliced.warnings).toEqual([]);
    expect(sliced.stats.filamentMm).toBeGreaterThan(200);
    expect(sliced.stats.filamentGrams).toBeGreaterThan(0.5);
    expect(sliced.stats.filamentGrams).toBeLessThan(8);
    expect(sliced.stats.estimatedSeconds).toBeGreaterThan(90);

    expect(sliced.gcode).toContain('M83 ; relative extrusion');
    expect(sliced.gcode).toContain(';LAYER:0');
    expect(sliced.gcode).toContain(';LAYER:49');
    expect(sliced.gcode).toContain(';TYPE:SKIRT');
    expect(sliced.gcode).toContain(';TYPE:WALL-OUTER');
    expect(sliced.gcode).toContain(';TYPE:WALL-INNER');
    expect(sliced.gcode).toContain(';TYPE:SKIN');
    expect(sliced.gcode).toContain(';TYPE:INFILL');
    expect(sliced.gcode).toContain('M104 S0 ; nozzle off');

    expect(sliced.layers).toHaveLength(50);
    for (let i = 0; i < sliced.layers.length; i++) {
      expect(sliced.layers[i].segments.length).toBeGreaterThan(0);
      expect(sliced.layers[i].segments.length % 6).toBe(0);
      expect(sliced.layers[i].roles.length).toBe(sliced.layers[i].segments.length / 6);
      if (i > 0) expect(sliced.layers[i].zMm).toBeGreaterThan(sliced.layers[i - 1].zMm);
    }
  });

  it('slices a coded plate with holes, brim, rectilinear infill, and warns when exceeding the bed', () => {
    const s = createCadSession();
    s.addCode(defaultCodeProgram());
    const evalResult = kernel.evaluate(s.state.document);
    const sliced = kernel.sliceForPrint(evalResult.bodies, {
      layerHeightMm: 0.3,
      firstLayerHeightMm: 0.3,
      brimMm: 2,
      infillPattern: 'rectilinear',
      infillPercent: 15,
      bedSizeMm: [50, 50, 50],
      flavor: 'klipper',
    });

    expect(sliced.stats.layers).toBe(17);
    expect(sliced.stats.fitsBed).toBe(false);
    expect(sliced.warnings.length).toBe(1);
    expect(sliced.gcode).toContain('; Flavor: klipper');
    expect(sliced.gcode).toContain(';TYPE:BRIM');
    expect(sliced.gcode).toContain(';TYPE:WALL-OUTER');
    expect(sliced.gcode).toContain(';TYPE:INFILL');
  });

  it('slices a solid box via the lazy MIT Kiri:Moto FDM engine with gyroid infill, supports, and Bambu A1 profile', async () => {
    const s = createCadSession();
    s.add({ kind: 'box', size: [20, 10, 20] }, { name: 'KiriBox' });
    const evalResult = kernel.evaluate(s.state.document);
    const sliced = await sliceBodiesWithKiri(evalResult.bodies, {
      engine: 'kiri',
      printerProfile: 'bambu-a1',
      layerHeightMm: 0.2,
      firstLayerHeightMm: 0.2,
      walls: 2,
      infillPercent: 15,
      infillPattern: 'gyroid',
      supports: true,
    });

    expect(sliced.stats.layers).toBeGreaterThanOrEqual(48);
    expect(sliced.stats.fitsBed).toBe(true);
    expect(sliced.stats.filamentGrams).toBeGreaterThan(0.5);
    expect(sliced.stats.estimatedSeconds).toBeGreaterThan(30);
    expect(sliced.gcode).toContain('Generated by Kiri:Moto');
    expect(sliced.layers.length).toBe(sliced.stats.layers);
    expect(sliced.layers[0].segments.length).toBeGreaterThan(0);
    expect(sliced.layers[0].segments.length % 6).toBe(0);
  });

  it('prints with the chosen temperatures with every printer preset', async () => {
    const s = createCadSession();
    s.add({ kind: 'box', size: [10, 2, 10] }, { name: 'Plate' });
    const { bodies } = kernel.evaluate(s.state.document);
    for (const { id } of KIRI_PRINTER_PROFILES) {
      const { gcode } = await sliceBodiesWithKiri(bodies, { engine: 'kiri', printerProfile: id, nozzleTempC: 243, bedTempC: 77 });
      // What is set last before the first layer is what the part is printed with.
      const start = gcode.slice(0, /^;.*(?:layer 0|layer num\/total_layer_count: 1\/|LAYER:0)/im.exec(gcode)?.index ?? gcode.search(/^; feature/m));
      const set = (pattern: RegExp) => [...start.matchAll(pattern)].map(m => Number(m[1])).filter(Boolean);
      expect(set(/^M10[49] S(\d+)/gm).at(-1), id).toBe(243);
      expect(set(/^M1[49]0 S(\d+)/gm), id).toSatisfy((all: number[]) => all.length > 0 && all.every(t => t === 77));
      expect(start, id).toMatch(/^G28\b/m);
      const moves = [...gcode.slice(start.length).matchAll(/^G1 X(\S+) Y(\S+)/gm)];
      expect(moves.length, id).toBeGreaterThan(20);
      expect(gcode.replace(/;.*/g, ''), id).not.toMatch(/NaN|undefined|Infinity/);
      expect(gcode.replace(/;.*/g, ''), id).toMatch(/M104 S0[\s\S]*$/);
      expect(start, id).not.toMatch(/\{(?:bed_)?temp\}/);
    }
  }, 60_000);

  it('leaves out bodies that are not printed', async () => {
    const s = createCadSession();
    s.add({ kind: 'box', size: [10, 2, 10] }, { name: 'Plate' });
    const { bodies } = kernel.evaluate(s.state.document);
    const plain = await sliceBodiesWithKiri(bodies, { printerProfile: 'generic-marlin' });
    const other = { ...bodies[0], id: 'other', positions: bodies[0].positions.map((v, i) => i % 3 === 0 ? v + 30 : v) };
    for (const kind of ['reference', 'hole', 'sheet']) {
      const sliced = await sliceBodiesWithKiri([...bodies, { ...other, [kind]: true }] as typeof bodies, { printerProfile: 'generic-marlin' });
      expect(sliced.stats.boundsMm, kind).toEqual(plain.stats.boundsMm);
    }
    await expect(sliceBodiesWithKiri([{ ...other, reference: true }] as typeof bodies, {})).rejects.toThrow('Build a solid');
  }, 60_000);
});

describe('LAN 3D printer upload client (PLAN.md P42)', () => {
  it('validates URLs and sanitizes G-code filenames', () => {
    expect(normalizePrinterUrl('http://printer.local///')).toBe('http://printer.local');
    expect(() => normalizePrinterUrl('')).toThrow();
    expect(() => normalizePrinterUrl('file:///etc/passwd')).toThrow(/http/);
    expect(sanitizeGcodeFilename('my/part:1')).toBe('my-part-1.gcode');
    expect(sanitizeGcodeFilename('benchy.GCODE')).toBe('benchy.GCODE');
  });

  it('uploads to Moonraker, OctoPrint, and PrusaLink with expected HTTP methods and headers', async () => {
    const calls: { url: string; method: string; headers: Record<string, string> }[] = [];
    const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        method: init?.method ?? 'GET',
        headers: (init?.headers ?? {}) as Record<string, string>,
      });
      return new Response('{"ok":true}', { status: 201 });
    }) as typeof fetch;

    const r1 = await uploadGcodeToLanPrinter({ kind: 'moonraker', baseUrl: 'http://voron.local', startPrint: true }, 'bracket', 'G28\n', mockFetch);
    expect(r1).toEqual({ kind: 'moonraker', filename: 'bracket.gcode', started: true, status: 201 });
    expect(calls[0].url).toBe('http://voron.local/server/files/upload');
    expect(calls[0].method).toBe('POST');

    await expect(uploadGcodeToLanPrinter({ kind: 'octoprint', baseUrl: 'http://octopi.local' }, 'part', 'G28\n', mockFetch)).rejects.toThrow(/API key/);
    const r2 = await uploadGcodeToLanPrinter({ kind: 'octoprint', baseUrl: 'http://octopi.local/', apiKey: 'secret123' }, 'part', 'G28\n', mockFetch);
    expect(r2.filename).toBe('part.gcode');
    expect(calls[1].url).toBe('http://octopi.local/api/files/local');
    expect(calls[1].headers['X-Api-Key']).toBe('secret123');

    const r3 = await uploadGcodeToLanPrinter({ kind: 'prusalink', baseUrl: 'http://prusa.local', apiKey: 'pkey', startPrint: true }, 'gear', 'G28\n', mockFetch);
    expect(r3.started).toBe(true);
    expect(calls[2].url).toBe('http://prusa.local/api/v1/files/usb/gear.gcode');
    expect(calls[2].method).toBe('PUT');
    expect(calls[2].headers['Print-After-Upload']).toBe('?1');
  });
});
