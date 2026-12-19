// SPDX-License-Identifier: BSD-3-Clause
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
  COLLISION_PROXY_DOCUMENT_VERSION,
  createCadSession,
  defaultPartPhysics,
  defaultSimulationSettings,
  parseDocument,
  validateDocument,
} from '@brickwright/cad-core';
import { createGeometryKernel, exportURDF } from '@brickwright/cad-geometry';
import { createPhysicsWorld, prepareCollision } from '@brickwright/cad-physics';

async function buildWorld(session: ReturnType<typeof createCadSession>, ground = true) {
  const wasmBinary = await readFile(new URL('../node_modules/manifold-3d/manifold.wasm', import.meta.url));
  const kernel = await createGeometryKernel({ wasmBinary });
  const doc = session.state.document;
  const geom = kernel.evaluate(doc);
  const prepared = new Map();
  for (const body of geom.bodies) {
    prepared.set(body.id, await prepareCollision(body, kernel));
  }
  return { world: await createPhysicsWorld(doc, geom, prepared, { ground }), geom };
}

describe('Collision proxy modes and pair filtering (P43d, document v80)', () => {
  it('gates collisionMode and collisionExclusions at document version 80 and prunes deleted bodies', () => {
    const session = createCadSession();
    const a = session.add({ kind: 'box', size: [20, 20, 20] }, { name: 'A' });
    const b = session.add({ kind: 'box', size: [20, 20, 20] }, { name: 'B', transform: { position: [0, 0, 30], rotation: [0, 0, 0], scale: [1, 1, 1] } });

    // Rejects v79 document with collisionMode.
    const badMode = structuredClone(session.state.document);
    badMode.version = 79;
    badMode.nodes[a].physics = { ...defaultPartPhysics(), collisionMode: 'box' };
    expect(() => validateDocument(badMode)).toThrow(/version 80/i);

    // Rejects v79 document with collisionExclusions.
    const badExcl = structuredClone(session.state.document);
    badExcl.version = 79;
    badExcl.simulation = { ...defaultSimulationSettings(), collisionExclusions: [[a, b]] };
    expect(() => validateDocument(badExcl)).toThrow(/version 80/i);

    // Rejects duplicate unordered pair in v80.
    const dupExcl = structuredClone(session.state.document);
    dupExcl.version = COLLISION_PROXY_DOCUMENT_VERSION;
    dupExcl.simulation = { ...defaultSimulationSettings(), collisionExclusions: [[a, b], [b, a]] };
    expect(() => validateDocument(dupExcl)).toThrow(/Invalid simulation settings/i);

    // Session updates bump to v80 and round-trip cleanly.
    session.update(a, { physics: { ...defaultPartPhysics(), collisionMode: 'convex-hull' } });
    session.setSimulation({ ...defaultSimulationSettings(), ignoreJointedCollisions: true, collisionExclusions: [[a, b]] });
    expect(session.state.document.version).toBe(80);
    const parsed = parseDocument(session.serialize());
    expect(parsed.nodes[a].physics?.collisionMode).toBe('convex-hull');
    expect(parsed.simulation?.ignoreJointedCollisions).toBe(true);
    expect(parsed.simulation?.collisionExclusions).toEqual([[a, b]]);

    // Removing body B automatically prunes the exclusion pair.
    session.remove([b]);
    expect(session.state.document.simulation?.collisionExclusions).toBeUndefined();
  });

  it('honors collisionMode box vs none against ground and exports URDF collision proxies', async () => {
    const session = createCadSession();
    const solidBox = session.add({ kind: 'box', size: [20, 20, 20] }, {
      name: 'SolidBox',
      transform: { position: [0, 0, 30], rotation: [0, 0, 0], scale: [1, 1, 1] },
    });
    const ghost = session.add({ kind: 'box', size: [20, 20, 20] }, {
      name: 'Ghost',
      transform: { position: [60, 0, 30], rotation: [0, 0, 0], scale: [1, 1, 1] },
    });
    session.update(solidBox, { physics: { ...defaultPartPhysics(), collisionMode: 'box' } });
    session.update(ghost, { physics: { ...defaultPartPhysics(), collisionMode: 'none' } });

    const { world, geom } = await buildWorld(session, true);
    try {
      for (let i = 0; i < 12; i++) world.step(0.05); // 0.6 s freefall
      // SolidBox starts with bottom at z=20mm and lands on ground (z=0) -> delta Z ≈ -20 mm.
      const boxZ = world.pose(solidBox).positionMm[2];
      expect(boxZ).toBeGreaterThan(-25);
      expect(boxZ).toBeLessThan(-15);
      // Ghost has collisionMode='none' so it falls straight through ground (z ≈ -1765 mm).
      const ghostZ = world.pose(ghost).positionMm[2];
      expect(ghostZ).toBeLessThan(-500);
    } finally {
      world.dispose();
    }

    // URDF export: SolidBox gets native <box size="..."/>, Ghost omits <collision>.
    const urdf = exportURDF(session.state.document, geom.bodies).urdf;
    expect(urdf).toContain('<box size="0.02 0.02 0.02"/>');
    const ghostLink = urdf.slice(urdf.indexOf('<link name="Ghost">'), urdf.indexOf('</link>', urdf.indexOf('<link name="Ghost">')));
    expect(ghostLink).not.toContain('<collision>');
  });

  it('honors explicit collisionExclusions between two overlapping bodies in Jolt Physics', async () => {
    const session = createCadSession();
    const shelf = session.add({ kind: 'box', size: [40, 40, 10] }, {
      name: 'Shelf',
      transform: { position: [0, 0, 50], rotation: [0, 0, 0], scale: [1, 1, 1] },
    });
    session.update(shelf, { physics: { ...defaultPartPhysics(), motion: 'static' } });
    const drop = session.add({ kind: 'box', size: [20, 20, 20] }, {
      name: 'Drop',
      transform: { position: [0, 0, 80], rotation: [0, 0, 0], scale: [1, 1, 1] },
    });

    // Without exclusion: Drop lands on top of Shelf (delta Z ≈ -15 mm).
    const { world: worldColliding } = await buildWorld(session, false);
    try {
      for (let i = 0; i < 10; i++) worldColliding.step(0.05);
      expect(worldColliding.pose(drop).positionMm[2]).toBeGreaterThan(-25);
    } finally {
      worldColliding.dispose();
    }

    // With explicit exclusion [shelf, drop]: Drop passes straight through Shelf.
    session.setSimulation({ ...defaultSimulationSettings(), ground: false, collisionExclusions: [[shelf, drop]] });
    const { world: worldExcluded } = await buildWorld(session, false);
    try {
      for (let i = 0; i < 10; i++) worldExcluded.step(0.05);
      expect(worldExcluded.pose(drop).positionMm[2]).toBeLessThan(-500);
    } finally {
      worldExcluded.dispose();
    }
  });
});
