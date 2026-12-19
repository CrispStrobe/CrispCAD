// SPDX-License-Identifier: BSD-3-Clause
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import {
  createCadSession,
  defaultPartPhysics,
  defaultSimulationSettings,
} from '@brickwright/cad-core';
import { appendPortableRevision } from '@brickwright/cad-history';
import { createGeometryKernel, exportMJCF, exportMJCFArchive, importSTL } from '@brickwright/cad-geometry';
import { createCodeHost } from '../apps/mcp/host.mjs';

describe('MJCF (MuJoCo XML) closed-loop mechanism export (P43e)', () => {
  it('exports a closed-loop 4-bar linkage with <equality><connect>, mass overrides, springs, actuators, and contact exclusions', async () => {
    const wasmBinary = await readFile(new URL('../node_modules/manifold-3d/manifold.wasm', import.meta.url));
    const kernel = await createGeometryKernel({ wasmBinary });

    const session = createCadSession();
    const ground = session.add({ kind: 'box', size: [120, 20, 10] }, {
      name: 'Ground',
      transform: { position: [50, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    });
    session.update(ground, { physics: { ...defaultPartPhysics(), motion: 'static', collisionMode: 'box' } });

    const crank = session.add({ kind: 'box', size: [10, 60, 10] }, {
      name: 'Crank',
      transform: { position: [0, 30, 12], rotation: [0, 0, 0], scale: [1, 1, 1] },
    });
    session.setMassOverride(crank, { massKg: 0.25, centerOfMassMm: [0, 0, 0], inertiaKgMm2: [20, 30, 40] });

    const coupler = session.add({ kind: 'box', size: [100, 10, 10] }, {
      name: 'Coupler',
      transform: { position: [50, 60, 24], rotation: [0, 0, 0], scale: [1, 1, 1] },
    });

    const rocker = session.add({ kind: 'box', size: [10, 60, 10] }, {
      name: 'Rocker',
      transform: { position: [100, 30, 12], rotation: [0, 0, 0], scale: [1, 1, 1] },
    });
    session.update(rocker, { physics: { ...defaultPartPhysics(), collisionMode: 'none' } });

    // Closed 4-bar loop: 4 hinge joints.
    const j1 = session.addJoint('hinge', ground, crank, [0, 0, 12], [0, 0, 1]);
    const j2 = session.addJoint('hinge', crank, coupler, [0, 60, 24], [0, 0, 1]);
    const j3 = session.addJoint('hinge', coupler, rocker, [100, 60, 24], [0, 0, 1]);
    const j4 = session.addJoint('hinge', rocker, ground, [100, 0, 12], [0, 0, 1]);

    session.updateJoint(j1, {
      spring: { stiffness: 0.1, damping: 0.02, rest: 0.2 },
      drive: { mode: 'velocity', profile: { kind: 'constant', value: 2 }, maxEffort: 0.8 },
    });
    session.setSimulation({
      ...defaultSimulationSettings(),
      ignoreJointedCollisions: true,
      collisionExclusions: [[crank, rocker]],
    });

    const geom = kernel.evaluate(session.state.document);
    const { xml, meshes, report } = exportMJCF(session.state.document, geom.bodies, { name: 'four_bar' });

    expect(report.modelName).toBe('four_bar');
    expect(report.bodyCount).toBe(4);
    expect(report.treeJointCount).toBe(3);
    expect(report.loopEqualityConstraints.length).toBe(1);
    expect([j1, j2, j3, j4]).toContain(report.loopEqualityConstraints[0]);
    expect(report.actuatorCount).toBeGreaterThanOrEqual(1);
    expect(report.contactExclusionCount).toBeGreaterThanOrEqual(4);

    // Closed-loop <equality><connect> present (unlike URDF which must omit it).
    expect(xml).toContain('<equality>');
    expect(xml).toContain('<connect ');
    // P43b mass override on Crank.
    expect(xml).toContain('mass="0.25"');
    // P43c spring & velocity actuator on j1.
    expect(xml).toContain('stiffness="0.1"');
    expect(xml).toContain('damping="0.02"');
    expect(xml).toContain('<actuator>');
    expect(xml).toContain('<velocity ');
    // P43d collision proxies & exclusions.
    expect(xml).toContain('type="box"');
    expect(xml).toContain('contype="0" conaffinity="0"');
    expect(xml).toContain('<contact>');
    expect(xml).toContain('<exclude body1="Crank" body2="Rocker"/>');

    // Archive ZIP contains valid XML + binary STL meshes in metres.
    const archive = exportMJCFArchive(session.state.document, geom.bodies, { name: 'four_bar' });
    const entries = unzipSync(archive.bytes);
    expect(strFromU8(entries['four_bar.xml'])).toBe(xml);
    expect(Object.keys(meshes).length).toBe(4);
    const crankStl = importSTL(entries['meshes/Crank.stl']);
    expect(crankStl.indices.length).toBeGreaterThan(0);
  });

  it('works through MCP cad_export_mjcf', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'crispcad-mjcf-'));
    try {
      const session = createCadSession();
      session.add({ kind: 'box', size: [20, 20, 20] }, { name: 'Link' });
      const projectPath = join(dir, 'link.bcad');
      await writeFile(projectPath, await appendPortableRevision(undefined, session.state.document, 'Link'));
      const host = await createCodeHost({ project: projectPath });
      try {
        const res = await host.call('cad_export_mjcf', { name: 'mcp_link' });
        expect(res.name).toBe('mcp_link.mjcf.zip');
        expect(res.report.bodyCount).toBe(1);
        const entries = unzipSync(Buffer.from(res.base64, 'base64'));
        expect(strFromU8(entries['mcp_link.xml'])).toContain('<mujoco model="mcp_link">');
      } finally {
        await host.dispose?.();
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
