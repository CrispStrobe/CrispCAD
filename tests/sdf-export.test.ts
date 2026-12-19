// SPDX-License-Identifier: BSD-3-Clause
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { createCadSession, defaultPartPhysics } from '@brickwright/cad-core';
import { appendPortableRevision } from '@brickwright/cad-history';
import { createGeometryKernel, exportSDF, exportSDFArchive, importSTL } from '@brickwright/cad-geometry';
import { createCodeHost } from '../apps/mcp/host.mjs';

describe('SDFormat 1.9 (.sdf) closed-loop mechanism export (P43 polish)', () => {
  it('exports a closed-loop 4-bar linkage with massOverride, spring-dampers, and collisionMode', async () => {
    const wasmBinary = await readFile(new URL('../node_modules/manifold-3d/manifold.wasm', import.meta.url));
    const kernel = await createGeometryKernel({ wasmBinary });

    const session = createCadSession();
    const ground = session.add({ kind: 'box', size: [120, 20, 10] }, { name: 'Ground', transform: { position: [50, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } });
    session.update(ground, { physics: { ...defaultPartPhysics(), motion: 'static', collisionMode: 'box' } });
    const crank = session.add({ kind: 'box', size: [10, 60, 10] }, { name: 'Crank', transform: { position: [0, 30, 12], rotation: [0, 0, 0], scale: [1, 1, 1] } });
    session.setMassOverride(crank, { massKg: 0.35, centerOfMassMm: [0, 0, 0], inertiaKgMm2: [20, 30, 40] });
    const coupler = session.add({ kind: 'box', size: [100, 10, 10] }, { name: 'Coupler', transform: { position: [50, 60, 24], rotation: [0, 0, 0], scale: [1, 1, 1] } });
    const rocker = session.add({ kind: 'box', size: [10, 60, 10] }, { name: 'Rocker', transform: { position: [100, 30, 12], rotation: [0, 0, 0], scale: [1, 1, 1] } });
    session.update(rocker, { physics: { ...defaultPartPhysics(), collisionMode: 'none' } });

    const j1 = session.addJoint('hinge', ground, crank, [0, 0, 12], [0, 0, 1]);
    session.addJoint('hinge', crank, coupler, [0, 60, 24], [0, 0, 1]);
    session.addJoint('hinge', coupler, rocker, [100, 60, 24], [0, 0, 1]);
    session.addJoint('hinge', rocker, ground, [100, 0, 12], [0, 0, 1]);
    session.updateJoint(j1, { spring: { stiffness: 0.12, damping: 0.03, rest: 0.25 } });

    const geom = kernel.evaluate(session.state.document);
    const { sdf, meshes, report } = exportSDF(session.state.document, geom.bodies, { name: 'four_bar_sdf' });

    expect(report.modelName).toBe('four_bar_sdf');
    expect(report.linkCount).toBe(4);
    expect(report.jointCount).toBe(4);
    expect(sdf).toContain('<sdf version="1.9">');
    expect(sdf).toContain('<mass>0.35</mass>');
    expect(sdf).toContain('<spring_stiffness>0.12</spring_stiffness>');
    expect(sdf).toContain('<damping>0.03</damping>');
    expect(sdf).toContain('<box><size>0.12 0.02 0.01</size></box>');
    const rockerBlock = sdf.slice(sdf.indexOf('<link name="Rocker">'), sdf.indexOf('</link>', sdf.indexOf('<link name="Rocker">')));
    expect(rockerBlock).not.toContain('<collision');

    const archive = exportSDFArchive(session.state.document, geom.bodies, { name: 'four_bar_sdf' });
    const entries = unzipSync(archive.bytes);
    expect(strFromU8(entries['four_bar_sdf.sdf'])).toBe(sdf);
    expect(Object.keys(meshes).length).toBe(4);
    expect(importSTL(entries['meshes/Crank.stl']).indices.length).toBeGreaterThan(0);
  });

  it('works through MCP cad_export_sdf', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'crispcad-sdf-'));
    try {
      const session = createCadSession();
      session.add({ kind: 'box', size: [20, 20, 20] }, { name: 'Link' });
      const projectPath = join(dir, 'link.bcad');
      await writeFile(projectPath, await appendPortableRevision(undefined, session.state.document, 'Link'));
      const host = await createCodeHost({ project: projectPath });
      try {
        const res = await host.call('cad_export_sdf', { name: 'mcp_sdf' });
        expect(res.name).toBe('mcp_sdf.sdf.zip');
        expect(res.report.linkCount).toBe(1);
        const entries = unzipSync(Buffer.from(res.base64, 'base64'));
        expect(strFromU8(entries['mcp_sdf.sdf'])).toContain('<model name="mcp_sdf">');
      } finally {
        await host.dispose?.();
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
