// SPDX-License-Identifier: BSD-3-Clause
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
  MASS_OVERRIDE_DOCUMENT_VERSION,
  createCadSession,
  defaultPartPhysics,
  identityTransform,
  parseDocument,
  validateDocument,
} from '@brickwright/cad-core';
import { createGeometryKernel, exportURDF } from '@brickwright/cad-geometry';
import { applyMassOverride, solidMassProperties } from '@brickwright/cad-physics';

describe('Per-body mass, CoM and inertia overrides (P43b, document v78)', () => {
  it('gates massOverride at document version 78 and validates bounds & triangle inequality', () => {
    const session = createCadSession();
    const id = session.add({ kind: 'box', size: [40, 20, 10] }, { name: 'Link' });
    expect(session.state.document.version).toBe(1);

    // Rejects v77 document carrying a massOverride.
    const badVersion = structuredClone(session.state.document);
    badVersion.version = 77;
    badVersion.nodes[id].physics = { ...defaultPartPhysics(), massOverride: { massKg: 0.5 } };
    expect(() => validateDocument(badVersion)).toThrow(/version 78/i);

    // Rejects unphysical inertia violating the rigid-body triangle inequality (Ixx + Iyy < Izz).
    const badTriangle = structuredClone(session.state.document);
    badTriangle.version = MASS_OVERRIDE_DOCUMENT_VERSION;
    badTriangle.nodes[id].physics = { ...defaultPartPhysics(), massOverride: { inertiaKgMm2: [10, 10, 50] } };
    expect(() => validateDocument(badTriangle)).toThrow(/triangle inequality/i);

    // Rejects empty override object and unknown keys.
    const emptyOv = structuredClone(session.state.document);
    emptyOv.version = MASS_OVERRIDE_DOCUMENT_VERSION;
    emptyOv.nodes[id].physics = { ...defaultPartPhysics(), massOverride: {} };
    expect(() => validateDocument(emptyOv)).toThrow(/Invalid mass override/i);

    // Session API bumps version to 78, round-trips cleanly, and supports clear + undo.
    session.setMassOverride(id, { massKg: 1.5, centerOfMassMm: [4, -2, 1], inertiaKgMm2: [100, 150, 200] });
    expect(session.state.document.version).toBe(78);
    const parsed = parseDocument(session.serialize());
    expect(parsed.nodes[id].physics?.massOverride).toEqual({
      massKg: 1.5,
      centerOfMassMm: [4, -2, 1],
      inertiaKgMm2: [100, 150, 200],
    });

    session.setMassOverride(id, undefined);
    expect(session.state.document.nodes[id].physics?.massOverride).toBeUndefined();
    session.undo();
    expect(session.state.document.nodes[id].physics?.massOverride?.massKg).toBe(1.5);
  });

  it('applies mass scaling, CoM transform, and rotated diagonal inertia in physics and URDF', async () => {
    const wasmBinary = await readFile(new URL('../node_modules/manifold-3d/manifold.wasm', import.meta.url));
    const kernel = await createGeometryKernel({ wasmBinary });

    // Box rotated 90° about Z, shifted by [100, 0, 0] mm.
    const session = createCadSession();
    const id = session.add(
      { kind: 'box', size: [40, 20, 10] },
      { name: 'Arm', transform: { position: [100, 0, 0], rotation: [0, 0, 90], scale: [1, 1, 1] } },
    );

    const baseGeom = kernel.evaluate(session.state.document);
    const baseMass = solidMassProperties(baseGeom.bodies[0], 1050);

    // 1. Mass-only override scales geometric inertia proportionally.
    const scaled = applyMassOverride(baseMass, { massKg: baseMass.massKg * 3 }, session.state.document.nodes[id].transform);
    expect(scaled.massKg).toBeCloseTo(baseMass.massKg * 3, 10);
    expect(scaled.inertiaKgM2[0][0]).toBeCloseTo(baseMass.inertiaKgM2[0][0] * 3, 12);
    expect(scaled.inertiaKgM2[1][1]).toBeCloseTo(baseMass.inertiaKgM2[1][1] * 3, 12);
    expect(scaled.centerM).toEqual(baseMass.centerM);

    // 2. Full override: local CoM [10, 0, 0] rotated 90° Z + [100, 0, 0] -> world [100, 10, 0] mm = [0.1, 0.01, 0] m.
    // Diagonal local inertia [100, 300, 350] kg·mm² rotated 90° Z swaps Ixx and Iyy in world frame.
    const fullOverride = { massKg: 2.0, centerOfMassMm: [10, 0, 0] as [number, number, number], inertiaKgMm2: [100, 300, 350] as [number, number, number] };
    session.setMassOverride(id, fullOverride);
    const applied = applyMassOverride(baseMass, fullOverride, session.state.document.nodes[id].transform);
    expect(applied.massKg).toBe(2.0);
    expect(applied.centerM[0]).toBeCloseTo(0.1, 9);
    expect(applied.centerM[1]).toBeCloseTo(0.01, 9);
    expect(applied.centerM[2]).toBeCloseTo(0, 9);
    expect(applied.inertiaKgM2[0][0]).toBeCloseTo(300e-6, 12);
    expect(applied.inertiaKgM2[1][1]).toBeCloseTo(100e-6, 12);
    expect(applied.inertiaKgM2[2][2]).toBeCloseTo(350e-6, 12);
    expect(Math.abs(applied.inertiaKgM2[0][1])).toBeLessThan(1e-12);

    // 3. URDF export writes the exact overridden mass, CoM, and rotated inertia tensor.
    const urdfGeom = kernel.evaluate(session.state.document);
    const exported = exportURDF(session.state.document, urdfGeom.bodies);
    expect(exported.report.totalMassKg).toBeCloseTo(2.0, 9);
    expect(exported.urdf).toContain('<mass value="2"/>');
    expect(exported.urdf).toContain('<origin xyz="0.1 0.01 0" rpy="0 0 0"/>');
    expect(exported.urdf).toMatch(/ixx="0\.0003"\s+ixy="0"\s+ixz="0"\s+iyy="0\.0001"\s+iyz="0"\s+izz="0\.00035"/);

    // 4. Identity transform smoke check.
    const idBox = applyMassOverride(baseMass, { inertiaKgMm2: [50, 60, 70] }, identityTransform());
    expect(idBox.inertiaKgM2[0][0]).toBeCloseTo(50e-6, 12);
    expect(idBox.inertiaKgM2[1][1]).toBeCloseTo(60e-6, 12);
    expect(idBox.inertiaKgM2[2][2]).toBeCloseTo(70e-6, 12);
  });
});
