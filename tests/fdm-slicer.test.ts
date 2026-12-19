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
import { createGeometryKernel } from '@brickwright/cad-geometry';
import type { GeometryKernel } from '@brickwright/cad-geometry';

let kernel: GeometryKernel;

beforeAll(async () => {
  kernel = await createGeometryKernel({ wasmBinary: readFileSync('node_modules/manifold-3d/manifold.wasm') });
});

describe('Built-in clean-room FDM slicer (PLAN.md P42)', () => {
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
