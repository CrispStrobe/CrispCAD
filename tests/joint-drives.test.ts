// SPDX-License-Identifier: BSD-3-Clause
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
  JOINT_DRIVE_DOCUMENT_VERSION,
  createCadSession,
  defaultPartPhysics,
  defaultSimulationSettings,
  evaluateJointProfile,
  parseDocument,
  validateDocument,
} from '@brickwright/cad-core';
import { createGeometryKernel } from '@brickwright/cad-geometry';
import { createPhysicsWorld, prepareCollision } from '@brickwright/cad-physics';

async function buildWorld(session: ReturnType<typeof createCadSession>) {
  const wasmBinary = await readFile(new URL('../node_modules/manifold-3d/manifold.wasm', import.meta.url));
  const kernel = await createGeometryKernel({ wasmBinary });
  const doc = session.state.document;
  const geom = kernel.evaluate(doc);
  const prepared = new Map();
  for (const body of geom.bodies) {
    prepared.set(body.id, await prepareCollision(body, kernel));
  }
  return createPhysicsWorld(doc, geom, prepared, { ground: false });
}

describe('Joint spring-dampers, actuators and motion profiles (P43c, document v79)', () => {
  it('gates spring and drive at document version 79, validates bounds, and evaluates profiles', () => {
    const session = createCadSession();
    const base = session.add({ kind: 'box', size: [30, 30, 10] }, { name: 'Base' });
    const arm = session.add({ kind: 'box', size: [40, 10, 10] }, { name: 'Arm', transform: { position: [20, 0, 15], rotation: [0, 0, 0], scale: [1, 1, 1] } });
    const jid = session.addJoint('hinge', base, arm, [0, 0, 10], [0, 0, 1]);

    // Rejects v78 document carrying spring or drive.
    const badSpringVer = structuredClone(session.state.document);
    badSpringVer.version = 78;
    badSpringVer.joints![0].spring = { stiffness: 0.1, damping: 0.01 };
    expect(() => validateDocument(badSpringVer)).toThrow(/version 79/i);

    const badDriveVer = structuredClone(session.state.document);
    badDriveVer.version = 78;
    badDriveVer.joints![0].drive = { mode: 'velocity', profile: { kind: 'constant', value: 2 }, maxEffort: 0.5 };
    expect(() => validateDocument(badDriveVer)).toThrow(/version 79/i);

    // Rejects zero-stiffness & zero-damping spring.
    const zeroSpring = structuredClone(session.state.document);
    zeroSpring.version = JOINT_DRIVE_DOCUMENT_VERSION;
    zeroSpring.joints![0].spring = { stiffness: 0, damping: 0 };
    expect(() => validateDocument(zeroSpring)).toThrow(/Invalid joint spring-damper/i);

    // Session update bumps to v79 and round-trips cleanly.
    session.updateJoint(jid, {
      spring: { stiffness: 0.08, damping: 0.01, rest: 0.5 },
      drive: { mode: 'position', profile: { kind: 'ramp', start: 0, end: 1, durationS: 2 }, maxEffort: 0.5 },
    });
    expect(session.state.document.version).toBe(79);
    const parsed = parseDocument(session.serialize());
    expect(parsed.joints![0].spring).toEqual({ stiffness: 0.08, damping: 0.01, rest: 0.5 });
    expect(parsed.joints![0].drive).toEqual({
      mode: 'position',
      profile: { kind: 'ramp', start: 0, end: 1, durationS: 2 },
      maxEffort: 0.5,
    });

    // Clear spring & drive.
    session.updateJoint(jid, { spring: undefined, drive: undefined });
    expect(session.state.document.joints![0].spring).toBeUndefined();
    expect(session.state.document.joints![0].drive).toBeUndefined();

    // Profile math checks.
    expect(evaluateJointProfile({ kind: 'constant', value: 3.5 }, 1.2)).toBe(3.5);
    expect(evaluateJointProfile({ kind: 'sine', amplitude: 2, frequencyHz: 0.5, offset: 1 }, 0.5)).toBeCloseTo(3, 9);
    expect(evaluateJointProfile({ kind: 'ramp', start: -1, end: 3, durationS: 2 }, 1)).toBeCloseTo(1, 9);
    expect(evaluateJointProfile({ kind: 'ramp', start: -1, end: 3, durationS: 2 }, 5)).toBe(3);
  });

  it('simulates a spring-loaded hinge latch settling toward its rest angle in Jolt Physics', async () => {
    const session = createCadSession();
    session.setSimulation({ ...defaultSimulationSettings(), gravity: [0, 0, 0], ground: false });
    const base = session.add({ kind: 'box', size: [20, 20, 10] }, {
      name: 'Base',
      physics: { ...defaultPartPhysics(), motion: 'static' },
    });
    const latch = session.add({ kind: 'box', size: [40, 8, 8] }, {
      name: 'Latch',
      transform: { position: [20, 0, 12], rotation: [0, 0, 0], scale: [1, 1, 1] },
    });
    const jid = session.addJoint('hinge', base, latch, [0, 0, 12], [0, 0, 1]);
    const targetRad = Math.PI / 4;
    session.updateJoint(jid, { spring: { stiffness: 0.05, damping: 0.008, rest: targetRad } });

    const world = await buildWorld(session);
    try {
      expect(world.hingeAngle(jid)).toBeCloseTo(0, 4);
      for (let i = 0; i < 25; i++) world.step(0.04); // 1.0 s total
      const settled = world.hingeAngle(jid);
      expect(settled).toBeGreaterThan(targetRad * 0.85);
      expect(settled).toBeLessThan(targetRad * 1.15);
    } finally {
      world.dispose();
    }
  });

  it('simulates a sine-profile velocity actuator driving a crank forward and back in Jolt Physics', async () => {
    const session = createCadSession();
    session.setSimulation({ ...defaultSimulationSettings(), gravity: [0, 0, 0], ground: false });
    const base = session.add({ kind: 'box', size: [20, 20, 10] }, {
      name: 'Base',
      physics: { ...defaultPartPhysics(), motion: 'static' },
    });
    const crank = session.add({ kind: 'box', size: [36, 8, 8] }, {
      name: 'Crank',
      transform: { position: [18, 0, 12], rotation: [0, 0, 0], scale: [1, 1, 1] },
    });
    const jid = session.addJoint('hinge', base, crank, [0, 0, 12], [0, 0, 1]);
    // Velocity profile v(t) = 4 * sin(2*pi*1*t): integral from 0..0.5s is 4/pi ≈ 1.27 rad, returns near 0 at t=1.0s.
    session.updateJoint(jid, {
      drive: { mode: 'velocity', profile: { kind: 'sine', amplitude: 4, frequencyHz: 1 }, maxEffort: 1.0 },
    });

    const world = await buildWorld(session);
    try {
      for (let i = 0; i < 10; i++) world.step(0.05); // t = 0.5 s
      const peakAngle = world.hingeAngle(jid);
      expect(peakAngle).toBeGreaterThan(0.9);
      expect(peakAngle).toBeLessThan(1.6);

      for (let i = 0; i < 10; i++) world.step(0.05); // t = 1.0 s
      const endAngle = world.hingeAngle(jid);
      expect(Math.abs(endAngle)).toBeLessThan(0.25);
    } finally {
      world.dispose();
    }
  });
});
