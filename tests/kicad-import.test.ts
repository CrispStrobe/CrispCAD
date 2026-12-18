// SPDX-License-Identifier: BSD-3-Clause
// P30: Clean-room KiCad PCB (.kicad_pcb) reader as CrispCAD reference bodies.
import { describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { createCadSession } from '@brickwright/cad-core';
import { appendPortableRevision } from '@brickwright/cad-history';
import { createGeometryKernel, formatKicadReport, kicadImport, KicadError } from '@brickwright/cad-geometry';
import { createCodeHost } from '../apps/mcp/host.mjs';

const runFile = promisify(execFile);

/** A realistic 60 x 40 x 1.6 mm KiCad 8 PCB with 4 M3 mounting holes, 1 oval slot, 1 inner cutout,
 *  a top IC with explicit Height, a top USB-C connector (estimated height), and a bottom resistor. */
const SAMPLE_PCB = `(kicad_pcb (version 20240108) (generator "pcbnew")
  (general (thickness 1.6))
  (gr_line (start 100 100) (end 160 100) (layer "Edge.Cuts"))
  (gr_line (start 160 100) (end 160 140) (layer "Edge.Cuts"))
  (gr_line (start 160 140) (end 100 140) (layer "Edge.Cuts"))
  (gr_line (start 100 140) (end 100 100) (layer "Edge.Cuts"))
  (gr_rect (start 125 115) (end 135 125) (layer "Edge.Cuts"))

  (footprint "MountingHole:MountingHole_3.2mm_M3" (layer "F.Cu") (at 105 105)
    (property "Reference" "H1") (property "Value" "M3")
    (pad "" np_thru_hole circle (at 0 0) (size 3.2 3.2) (drill 3.2)))
  (footprint "MountingHole:MountingHole_3.2mm_M3" (layer "F.Cu") (at 155 105)
    (property "Reference" "H2") (property "Value" "M3")
    (pad "" np_thru_hole circle (at 0 0) (size 3.2 3.2) (drill 3.2)))
  (footprint "MountingHole:MountingHole_3.2mm_M3" (layer "F.Cu") (at 155 135)
    (property "Reference" "H3") (property "Value" "M3")
    (pad "" np_thru_hole circle (at 0 0) (size 3.2 3.2) (drill 3.2)))
  (footprint "MountingHole:MountingHole_3.2mm_M3" (layer "F.Cu") (at 105 135)
    (property "Reference" "H4") (property "Value" "M3")
    (pad "" np_thru_hole circle (at 0 0) (size 3.2 3.2) (drill 3.2)))

  (footprint "Connector_USB:USB_C_Receptacle" (layer "F.Cu") (at 104 120 90)
    (property "Reference" "J1") (property "Value" "USB_C")
    (fp_rect (start -4.5 -3.5) (end 4.5 3.5) (layer "F.CrtYd"))
    (pad "S1" thru_hole oval (at 0 -3) (size 2.4 1.6) (drill oval 2.0 1.2))
    (pad "1" thru_hole circle (at 0 0) (size 0.8 0.8) (drill 0.4)))

  (footprint "Package_QFP:TQFP-32" (layer "F.Cu") (at 145 120)
    (property "Reference" "U1") (property "Value" "MCU") (property "Height" "4.2 mm")
    (fp_rect (start -5 -5) (end 5 5) (layer "F.CrtYd")))

  (footprint "Resistor_SMD:R_0805" (layer "B.Cu") (at 120 130)
    (property "Reference" "R1") (property "Value" "10k")
    (fp_rect (start -1.5 -0.8) (end 1.5 0.8) (layer "B.CrtYd")))
)`;

describe('P30 KiCad PCB board reader', () => {
  it('imports board outline, cutout, mounting/slot holes and top/bottom components as reference bodies', async () => {
    const { fragment, report } = kicadImport('controller.kicad_pcb', SAMPLE_PCB);
    expect(report.sizeMm).toEqual([60, 40, 1.6]);
    expect(report.cutoutCount).toBe(1);
    expect(report.holeCount).toBe(5); // 4 M3 + 1 oval shield slot (0.4 mm pin skipped)
    expect(report.skippedSmallHoles).toBe(1);
    expect(report.componentCount).toBe(3); // J1, U1, R1 (H1..H4 skipped)
    expect(report.explicitHeightCount).toBe(1);
    expect(report.estimatedHeightCount).toBe(2);
    expect(formatKicadReport(report)).toContain('60.0 × 40.0 × 1.60 mm');

    // Every imported root body is a reference body (never exported as printable solid).
    expect(fragment.roots).toHaveLength(2);
    for (const id of fragment.roots) {
      expect(fragment.nodes[id]!.reference).toBe(true);
    }

    const kernel = await createGeometryKernel();
    const evaluated = await kernel.evaluate(fragment);
    const pcb = evaluated.bodies.find(b => b.name === 'controller PCB')!;
    const comps = evaluated.bodies.find(b => b.name === 'controller components')!;
    expect(pcb.reference).toBe(true);
    expect(comps.reference).toBe(true);

    // Exact analytical PCB volume:
    // outer 60*40 = 2400 mm^2, cutout 10*10 = 100 mm^2, 4x M3 (d=3.2) = 4*pi*1.6^2 ≈ 32.17 mm^2,
    // oval slot (L=2.0, W=1.2) = pi*0.6^2 + 0.8*1.2 ≈ 2.091 mm^2 -> net area ≈ 2265.74 mm^2 -> vol ≈ 3625.2 mm^3.
    const expectedArea = 60 * 40 - 10 * 10 - 4 * Math.PI * 1.6 * 1.6 - (Math.PI * 0.6 * 0.6 + 0.8 * 1.2);
    expect(pcb.volume).toBeCloseTo(expectedArea * 1.6, 0);

    // Component bounds: bottom R1 reaches z = -1.5 mm, top U1 reaches z = 1.6 + 4.2 = 5.8 mm.
    expect(comps.bounds.min[2]).toBeCloseTo(-1.5, 2);
    expect(comps.bounds.max[2]).toBeCloseTo(5.8, 2);
  });

  it('supports rounded gr_arc corners on Edge.Cuts', async () => {
    const rounded = `(kicad_pcb (version 20240108)
      (general (thickness 2.0))
      (gr_line (start 5 0) (end 25 0) (layer "Edge.Cuts"))
      (gr_arc (start 25 0) (mid 28.5355 1.4645) (end 30 5) (layer "Edge.Cuts"))
      (gr_line (start 30 5) (end 30 15) (layer "Edge.Cuts"))
      (gr_arc (start 30 15) (mid 28.5355 18.5355) (end 25 20) (layer "Edge.Cuts"))
      (gr_line (start 25 20) (end 5 20) (layer "Edge.Cuts"))
      (gr_arc (start 5 20) (mid 1.4645 18.5355) (end 0 15) (layer "Edge.Cuts"))
      (gr_line (start 0 15) (end 0 5) (layer "Edge.Cuts"))
      (gr_arc (start 0 5) (mid 1.4645 1.4645) (end 5 0) (layer "Edge.Cuts"))
    )`;
    const { fragment, report } = kicadImport('rounded.kicad_pcb', rounded);
    expect(report.sizeMm).toEqual([30, 20, 2]);
    const kernel = await createGeometryKernel();
    const pcb = (await kernel.evaluate(fragment)).bodies[0]!;
    // 30*20 rectangle with four r=5 corners removed: area = 600 - (100 - 25*pi) ≈ 578.54 mm^2 -> vol ≈ 1157.1 mm^3.
    expect(pcb.volume).toBeCloseTo((600 - (100 - 25 * Math.PI)) * 2, 0);
  });

  it('refuses invalid or outline-less files cleanly', () => {
    expect(() => kicadImport('bad.kicad_pcb', '(not_kicad 1 2)')).toThrow(KicadError);
    expect(() => kicadImport('unclosed.kicad_pcb', '(kicad_pcb (general (thickness 1.6))')).toThrow(KicadError);
    expect(() => kicadImport('empty.kicad_pcb', '(kicad_pcb (general (thickness 1.6)))')).toThrow(/Edge\.Cuts/);
  });

  it('imports through MCP cad_import_kicad and CLI import', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'crispcad-kicad-'));
    try {
      const projectPath = join(dir, 'enclosure.bcad');
      const pcbPath = join(dir, 'controller.kicad_pcb');
      await writeFile(projectPath, await appendPortableRevision(undefined, createCadSession().state.document, 'Init'));
      await writeFile(pcbPath, SAMPLE_PCB);

      const host = await createCodeHost({ project: projectPath });
      try {
        const rev = (await host.call('cad_get_model')).revision;
        const preview = await host.call('cad_import_kicad', {
          name: 'controller.kicad_pcb',
          base64: Buffer.from(SAMPLE_PCB).toString('base64'),
          expectedRevision: rev,
          preview: true,
        });
        expect(preview.committed).toBe(false);
        expect(preview.report.holeCount).toBe(5);
        expect(preview.report.componentCount).toBe(3);
      } finally {
        await host.dispose?.();
      }

      const cli = resolve('apps/cli/crispcad.mjs');
      const { stdout } = await runFile(process.execPath, [cli, 'import', projectPath, pcbPath]);
      const parsed = JSON.parse(stdout);
      expect(parsed.committed).toBe(true);
      expect(parsed.report.sizeMm).toEqual([60, 40, 1.6]);
      expect(parsed.objectIds).toHaveLength(2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 30_000);
});
