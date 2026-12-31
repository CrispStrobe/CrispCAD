// SPDX-License-Identifier: BSD-3-Clause
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createCodeHost } from '../apps/mcp/host.mjs';

vi.setConfig({ testTimeout: 120_000 });

let host: Awaited<ReturnType<typeof createCodeHost>>;

beforeEach(async () => {
  host = await createCodeHost({ commandSeconds: 120 });
});

afterEach(async () => {
  await host?.dispose();
});

describe('P56: rounded-rectangle & across-flats/across-corners parity across face-sketch, draw-sketch, and MCP', () => {
  it('supports cornerRadius on cad_sketch_on_face for exact 4-arc rounded rectangle bosses and pockets', async () => {
    const model0 = await host.call('cad_get_model', {});
    const made = await host.call('cad_run_commands', {
      commands: 'box 60,40,12',
      expectedRevision: model0.revision,
    });
    const bodyId = (await host.call('cad_get_model', {})).objects[0].id;

    // Cut a 24 x 16 rounded rectangle pocket with r = 3 mm, rotated 30 deg, 4 mm deep on top face
    const cut = await host.call('cad_sketch_on_face', {
      action: 'cut',
      objectId: bodyId,
      face: 'top',
      depth: 4,
      width: 24,
      height: 16,
      cornerRadius: 3,
      at: [5, -2],
      angle: 30,
      expectedRevision: made.revision,
    });
    const measured = await host.call('cad_measure_exact', {});
    const pocketVol = 4 * (24 * 16 - (4 - Math.PI) * 9);
    expect(measured.bodies[0].volume).toBeCloseTo(60 * 40 * 12 - pocketVol, 2);

    const faces = await host.call('cad_faces', {});
    const cyls = faces.bodies[0].faces.filter((f: { surface: string; radiusMm?: number }) => f.surface === 'cylinder');
    expect(cyls).toHaveLength(4);
    for (const cyl of cyls) expect(cyl.radiusMm).toBeCloseTo(3, 4);

    // Reject cornerRadius with non-rect shapes or negative radius
    const cutId = (await host.call('cad_get_model', {})).objects[0].id;
    await expect(
      host.call('cad_sketch_on_face', {
        action: 'cut',
        objectId: cutId,
        face: 'top',
        depth: 2,
        diameter: 8,
        cornerRadius: 2,
        expectedRevision: cut.revision,
      }),
    ).rejects.toThrow(/only for --rect/i);

    await expect(
      host.call('cad_sketch_on_face', {
        action: 'cut',
        objectId: cutId,
        face: 'top',
        depth: 2,
        width: 10,
        height: 10,
        cornerRadius: -1,
        expectedRevision: cut.revision,
      }),
    ).rejects.toThrow(/zero or positive/i);
  });

  it('supports acrossCorners on cad_sketch_on_face polygon alongside default across-flats mode', async () => {
    const model0 = await host.call('cad_get_model', {});
    const made = await host.call('cad_run_commands', {
      commands: 'box 60,30,12',
      expectedRevision: model0.revision,
    });
    const bodyId = (await host.call('cad_get_model', {})).objects[0].id;

    // Left pocket: hex 10 mm across flats (default), depth 4 mm -> area = (sqrt(3)/2)*10^2
    const flatCut = await host.call('cad_sketch_on_face', {
      action: 'cut',
      objectId: bodyId,
      face: 'top',
      depth: 4,
      polygon: [6, 10],
      at: [-14, 0],
      expectedRevision: made.revision,
    });
    const m1 = await host.call('cad_measure_exact', {});
    const flatHexVol = 4 * (Math.sqrt(3) / 2) * 100;
    expect(60 * 30 * 12 - m1.bodies[0].volume).toBeCloseTo(flatHexVol, 2);

    // Right pocket: hex 10 mm across corners (circumradius R = 5 mm), depth 4 mm -> area = (3*sqrt(3)/2)*25
    const afterFlatId = (await host.call('cad_get_model', {})).objects[0].id;
    const cornerCut = await host.call('cad_sketch_on_face', {
      action: 'cut',
      objectId: afterFlatId,
      face: 'top',
      depth: 4,
      polygon: [6, 10],
      acrossCorners: true,
      at: [14, 0],
      expectedRevision: flatCut.revision,
    });
    const m2 = await host.call('cad_measure_exact', {});
    const cornerHexVol = 4 * ((3 * Math.sqrt(3)) / 2) * 25;
    expect(m1.bodies[0].volume - m2.bodies[0].volume).toBeCloseTo(cornerHexVol, 2);

    // Reject acrossCorners without polygon
    const afterCornerId = (await host.call('cad_get_model', {})).objects[0].id;
    await expect(
      host.call('cad_sketch_on_face', {
        action: 'cut',
        objectId: afterCornerId,
        face: 'top',
        depth: 2,
        width: 10,
        height: 10,
        acrossCorners: true,
        expectedRevision: cornerCut.revision,
      }),
    ).rejects.toThrow(/only for --polygon/i);
  });

  it('supports rounded-rect and polygon across-flats steps in cad_draw_sketch and extrudes to exact solids', async () => {
    const model0 = await host.call('cad_get_model', {});

    // Draw a 24 x 16 rounded rectangle (r = 3) and extrude 8 mm
    const sk1 = await host.call('cad_draw_sketch', {
      action: 'new',
      name: 'RoundedPlate',
      plane: 'XY',
      steps: ['rounded-rect -12,-8 12,8 3'],
      expectedRevision: model0.revision,
    });
    expect(sk1.results[0].output).toMatch(/8 curves, 1 closed areas, 0 open ends/);
    const ext1 = await host.call('cad_run_commands', {
      commands: 'extrude "RoundedPlate" 8',
      expectedRevision: sk1.revision,
    });
    const m1 = await host.call('cad_measure_exact', {});
    expect(m1.bodies[0].volume).toBeCloseTo(8 * (24 * 16 - (4 - Math.PI) * 9), 2);
    const faces1 = await host.call('cad_faces', {});
    const cyls1 = faces1.bodies[0].faces.filter((f: { surface: string; radiusMm?: number }) => f.surface === 'cylinder');
    expect(cyls1).toHaveLength(4);
    for (const cyl of cyls1) expect(cyl.radiusMm).toBeCloseTo(3, 4);

    // Draw a 7 mm across-flats hexagon (apothem = 3.5 mm to flat midpoint (0, 3.5)) and extrude 5 mm
    const sk2 = await host.call('cad_draw_sketch', {
      action: 'new',
      name: 'HexNut',
      plane: 'XY',
      steps: ['polygon 0,0 0,3.5 6 across-flats'],
      expectedRevision: ext1.revision,
    });
    expect(sk2.results[0].output).toMatch(/7 curves, 1 closed areas, 0 open ends/);
    await host.call('cad_run_commands', {
      commands: 'extrude "HexNut" 5',
      expectedRevision: sk2.revision,
    });
    const m2 = await host.call('cad_measure_exact', {});
    const hexBody = m2.bodies.find((b: { name: string }) => b.name.includes('HexNut')) ?? m2.bodies[1];
    expect(hexBody.volume).toBeCloseTo(5 * (Math.sqrt(3) / 2) * 49, 2);
    // Flat top/bottom at y = +/-3.5 mm
    expect(hexBody.bounds.max[1] - hexBody.bounds.min[1]).toBeCloseTo(7, 4);

    // Draw a centered slot symmetric about (0, 0) with one end at (8, 0) and width 6 mm (r = 3)
    const sk3 = await host.call('cad_draw_sketch', {
      action: 'new',
      name: 'CenteredSlot',
      plane: 'XY',
      steps: ['center-slot 0,0 8,0 6'],
      expectedRevision: (await host.call('cad_get_model', {})).revision,
    });
    expect(sk3.results[0].output).toMatch(/7 curves, 1 closed areas, 0 open ends/);
    const show3 = await host.call('cad_draw_sketch', {
      action: 'show',
      sketch: 'CenteredSlot',
      expectedRevision: sk3.revision,
    });
    expect(show3.results[0].output).toMatch(/midpoint/i);
    await host.call('cad_run_commands', {
      commands: 'extrude "CenteredSlot" 5',
      expectedRevision: sk3.revision,
    });
    const m3 = await host.call('cad_measure_exact', {});
    const slotBody = m3.bodies.find((b: { name: string }) => b.name.includes('CenteredSlot')) ?? m3.bodies[2];
    expect(slotBody.volume).toBeCloseTo(5 * (16 * 6 + Math.PI * 9), 2);
    expect(slotBody.bounds.min[0]).toBeCloseTo(-11, 4);
    expect(slotBody.bounds.max[0]).toBeCloseTo(11, 4);
    expect(slotBody.bounds.min[1]).toBeCloseTo(-3, 4);
    expect(slotBody.bounds.max[1]).toBeCloseTo(3, 4);
  });
});
