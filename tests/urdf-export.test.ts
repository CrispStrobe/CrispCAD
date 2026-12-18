// SPDX-License-Identifier: BSD-3-Clause
// P32: URDF 1.0 mechanism export for robot simulators (ROS / Gazebo / PyBullet / MuJoCo / Isaac).
import { describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { unzipSync, strFromU8 } from 'fflate';
import { createCadSession, identityTransform, validateDocument } from '@brickwright/cad-core';
import type { PartPhysics, Vec3 } from '@brickwright/cad-core';
import { appendPortableRevision } from '@brickwright/cad-history';
import { createGeometryKernel, exportURDF, exportURDFArchive, importSTL } from '@brickwright/cad-geometry';
import { createCodeHost } from '../apps/mcp/host.mjs';

const runFile = promisify(execFile);

const phys = (overrides: Partial<PartPhysics> = {}): PartPhysics => ({
  version: 1,
  motion: 'dynamic',
  densityKgM3: 1000,
  friction: 0.4,
  restitution: 0.05,
  intent: 'rigid',
  ...overrides,
});

const at = (position: Vec3) => ({ ...identityTransform(), position });

function buildMechanismSession() {
  const session = createCadSession();
  // Base: 100 x 40 x 20 mm box centered at (0, 0, 10), static, density 2000 kg/m^3 -> mass = 0.1 * 0.04 * 0.02 * 2000 = 0.16 kg
  const baseId = session.add({ kind: 'box', size: [100, 40, 20] }, { name: 'Base Frame', color: '#336699', transform: at([0, 0, 10]), physics: phys({ motion: 'static', densityKgM3: 2000 }) });
  // Arm: 80 x 20 x 10 mm box centered at (40, 0, 25), hinged to Base at world (0, 0, 20) about Z
  const armId = session.add({ kind: 'box', size: [80, 20, 10] }, { name: 'Arm', color: '#cc4422', transform: at([40, 0, 25]), physics: phys({ densityKgM3: 1000 }) });
  // Carriage: 20 x 20 x 20 mm cube centered at (80, 0, 35), sliding along X on Arm
  const sliderId = session.add({ kind: 'box', size: [20, 20, 20] }, { name: 'Carriage', transform: at([80, 0, 35]), physics: phys({ densityKgM3: 1000 }) });
  // Follower gear: 20 x 20 x 10 mm box hinged to Base, mimicking Arm hinge with ratio -0.5
  const gearId = session.add({ kind: 'box', size: [20, 20, 10] }, { name: 'Follower Gear', transform: at([-30, 0, 25]), physics: phys({ densityKgM3: 1000 }) });
  // Ball pointer: 10 x 10 x 30 mm box pivoted on Carriage with cone angle 0.6 rad
  const pivotId = session.add({ kind: 'box', size: [10, 10, 30] }, { name: 'Pointer', transform: at([80, 0, 60]), physics: phys({ densityKgM3: 1000 }) });

  const shoulderId = session.addJoint('hinge', baseId, armId, [0, 0, 20], [0, 0, 1], { limits: [-1.5, 1.5] });
  const railId = session.addJoint('slider', armId, sliderId, [80, 0, 30], [1, 0, 0], { limits: [-25, 25] });
  const followerId = session.addJoint('hinge', baseId, gearId, [-30, 0, 20], [0, 0, 1]);
  const wristId = session.addJoint('pivot', sliderId, pivotId, [80, 0, 45], [0, 0, 1], { coneAngle: 0.6 });

  // Attach physics, gearMesh coupling on follower -> shoulder and give joints readable ids.
  const doc = structuredClone(session.state.document);
  doc.nodes[baseId]!.physics = phys({ motion: 'static', densityKgM3: 2000 });
  for (const id of [armId, sliderId, gearId, pivotId]) {
    doc.nodes[id]!.physics = phys({ densityKgM3: 1000 });
  }
  const renameJoint = (oldId: string, nextId: string) => {
    const j = doc.joints!.find(x => x.id === oldId)!;
    j.id = nextId;
    return j;
  };
  renameJoint(shoulderId, 'shoulder');
  renameJoint(railId, 'rail');
  const follower = renameJoint(followerId, 'follower');
  follower.gearMesh = { joint: 'shoulder', ratio: -0.5 };
  renameJoint(wristId, 'wrist');
  return createCadSession(validateDocument(doc));
}

describe('P32 URDF mechanism export', () => {
  it('exports links with exact mass, inertia, local-frame STL meshes in metres, and all joint types', async () => {
    const session = buildMechanismSession();
    const kernel = await createGeometryKernel();
    const evaluated = await kernel.evaluate(session.state.document);
    const { urdf, meshes, report } = exportURDF(session.state.document, evaluated.bodies, { name: 'Demo Arm' });

    expect(report.robotName).toBe('Demo_Arm');
    expect(report.links).toHaveLength(5);
    expect(report.omittedLoopJoints).toEqual([]);
    expect(urdf).toContain('<robot name="Demo_Arm">');
    expect(urdf).not.toContain('<link name="world"/>');

    // Exact analytical mass for Base Frame: 0.1 * 0.04 * 0.02 * 2000 = 0.16 kg
    const baseLink = report.links.find(l => l.linkName === 'Base_Frame')!;
    expect(baseLink.massKg).toBeCloseTo(0.16, 6);
    // Exact analytical inertia of 0.1 x 0.04 x 0.02 m box: Ixx = m/12 * (0.04^2 + 0.02^2) = 2.66667e-5 kg*m^2
    const ixxMatch = urdf.match(/<link name="Base_Frame">[\s\S]*?ixx="([^"]+)"/);
    expect(Number(ixxMatch?.[1])).toBeCloseTo((0.16 / 12) * (0.04 ** 2 + 0.02 ** 2), 8);

    // Shoulder revolute joint at (0, 0, 0.02) m with limits [-1.5, 1.5] rad
    expect(urdf).toContain('<joint name="shoulder" type="revolute">');
    expect(urdf).toContain('<origin xyz="0 0 0.02" rpy="0 0 0"/>');
    expect(urdf).toContain('<limit lower="-1.5" upper="1.5" effort="10" velocity="6"/>');

    // Prismatic slider converted mm -> m: [-25, 25] mm -> [-0.025, 0.025] m; relative origin (0.08, 0, 0.01) m
    expect(urdf).toContain('<joint name="rail" type="prismatic">');
    expect(urdf).toContain('<origin xyz="0.08 0 0.01" rpy="0 0 0"/>');
    expect(urdf).toContain('<limit lower="-0.025" upper="0.025" effort="50" velocity="1"/>');

    // Continuous follower hinge with gearMesh <mimic>
    expect(urdf).toContain('<joint name="follower" type="continuous">');
    expect(urdf).toContain('<mimic joint="shoulder" multiplier="-0.5" offset="0"/>');

    // Pivot decomposed into 3 orthogonal revolute joints with ±coneAngle
    expect(urdf).toContain('<joint name="wrist_rx" type="revolute">');
    expect(urdf).toContain('<joint name="wrist_ry" type="revolute">');
    expect(urdf).toContain('<joint name="wrist_rz" type="revolute">');
    expect(urdf).toContain('<limit lower="-0.6" upper="0.6" effort="10" velocity="6"/>');

    // Verify Arm's link-local STL mesh is in metres and matches world coordinates when shifted by link origin (0, 0, 0.02)
    const armLink = report.links.find(l => l.linkName === 'Arm')!;
    expect(armLink.originM).toEqual([0, 0, 0.02]);
    const armStl = importSTL(meshes[armLink.meshFile]!);
    const xs = armStl.positions.filter((_, i) => i % 3 === 0);
    const zs = armStl.positions.filter((_, i) => i % 3 === 2);
    // Arm world box is x in [0, 80] mm, z in [20, 30] mm -> link-local in metres is x in [0, 0.08], z in [0, 0.01]
    expect(Math.min(...xs)).toBeCloseTo(0, 5);
    expect(Math.max(...xs)).toBeCloseTo(0.08, 5);
    expect(Math.min(...zs)).toBeCloseTo(0, 5);
    expect(Math.max(...zs)).toBeCloseTo(0.01, 5);
  });

  it('reports closed kinematic loops and attaches disconnected components via world link', async () => {
    const session = createCadSession();
    const a = session.add({ kind: 'box', size: [20, 20, 20] });
    const b = session.add({ kind: 'box', size: [20, 20, 20] }, { transform: at([30, 0, 0]) });
    const c = session.add({ kind: 'box', size: [20, 20, 20] }, { transform: at([15, 30, 0]) });
    session.add({ kind: 'box', size: [20, 20, 20] }, { transform: at([100, 0, 0]) }); // disconnected
    const jAb = session.addJoint('fixed', a, b, [15, 0, 0], [0, 0, 1]);
    const jBc = session.addJoint('fixed', b, c, [22.5, 15, 0], [0, 0, 1]);
    const jCa = session.addJoint('fixed', c, a, [7.5, 15, 0], [0, 0, 1]);

    const kernel = await createGeometryKernel();
    const evaluated = await kernel.evaluate(session.state.document);
    const { bytes, report } = exportURDFArchive(session.state.document, evaluated.bodies, { name: 'loop_bot' });

    expect(report.omittedLoopJoints).toHaveLength(1);
    expect([jAb, jBc, jCa]).toContain(report.omittedLoopJoints[0]);
    const files = unzipSync(bytes);
    expect(Object.keys(files)).toContain('loop_bot.urdf');
    const urdfText = strFromU8(files['loop_bot.urdf']!);
    expect(urdfText).toContain('<link name="world"/>');
    expect(urdfText).toContain(`closed-loop joints omitted: ${report.omittedLoopJoints[0]}`);
    for (const link of report.links) {
      expect(files[link.meshFile]).toBeDefined();
      expect(files[link.meshFile]!.byteLength).toBeGreaterThan(84);
    }
  });

  it('works through MCP cad_export_urdf and CLI urdf subcommand', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'crispcad-urdf-'));
    try {
      const session = buildMechanismSession();
      const projectPath = join(dir, 'arm.bcad');
      const outZip = join(dir, 'arm.urdf.zip');
      const archive = await appendPortableRevision(undefined, session.state.document, 'Demo Arm');
      await writeFile(projectPath, archive);

      const host = await createCodeHost({ project: projectPath });
      try {
        const res = await host.call('cad_export_urdf', { name: 'arm_mcp' });
        expect(res.name).toBe('arm_mcp.urdf.zip');
        expect(res.mime).toBe('application/zip');
        expect(res.report.links).toHaveLength(5);
        const unzipped = unzipSync(Buffer.from(res.base64, 'base64'));
        expect(Object.keys(unzipped)).toContain('arm_mcp.urdf');
      } finally {
        await host.dispose?.();
      }

      const cli = resolve('apps/cli/crispcad.mjs');
      const { stdout } = await runFile(process.execPath, [cli, 'urdf', projectPath, outZip]);
      const parsed = JSON.parse(stdout);
      expect(parsed.path).toBe(outZip);
      expect(parsed.report.links).toHaveLength(5);
      const written = unzipSync(await readFile(outZip));
      expect(Object.keys(written)).toContain('arm.urdf');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
