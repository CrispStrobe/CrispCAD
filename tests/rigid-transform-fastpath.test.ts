// SPDX-License-Identifier: BSD-3-Clause
import { describe, expect, it } from 'vitest';
import { createCadSession, createDocument, identityTransform } from '@brickwright/cad-core';
import { createGeometryKernel } from '@brickwright/cad-geometry';
import { tryRigidTransformResult } from '../packages/editor/src/rigid-transform-fastpath.js';

describe('tryRigidTransformResult', () => {
  it('updates translated and rotated root bodies identically to kernel evaluation while preserving unchanged bodies', async () => {
    const kernel = await createGeometryKernel();
    const session = createCadSession(createDocument('Rigid fastpath'));
    const a = session.add({ kind: 'box', size: [20, 10, 8] }, { transform: { ...identityTransform(), position: [0, 0, 4] } });
    const b = session.add({ kind: 'cylinder', radius: 6, height: 12, segments: 24 }, { transform: { ...identityTransform(), position: [40, 0, 6] } });
    const doc0 = session.state.document;
    const res0 = kernel.evaluate(doc0);

    // Pure translation of body A
    session.transform([{ id: a, transform: { position: [12, -5, 10], rotation: [0, 0, 0], scale: [1, 1, 1] } }]);
    const doc1 = session.state.document;
    const fast1 = tryRigidTransformResult(doc0, res0, doc1);
    expect(fast1).not.toBeNull();
    expect(fast1!.movedIds).toEqual([a]);
    // Unchanged body B keeps the exact same BodyMesh reference
    expect(fast1!.result.bodies.find(x => x.id === b)).toBe(res0.bodies.find(x => x.id === b));
    const exact1 = kernel.evaluate(doc1);
    expect(fast1!.result.sourceKey).toBe(exact1.sourceKey);
    const bodyA1 = fast1!.result.bodies.find(x => x.id === a)!;
    const exactA1 = exact1.bodies.find(x => x.id === a)!;
    for (let i = 0; i < 3; i++) {
      expect(bodyA1.bounds.min[i]).toBeCloseTo(exactA1.bounds.min[i], 4);
      expect(bodyA1.bounds.max[i]).toBeCloseTo(exactA1.bounds.max[i], 4);
    }

    // Rigid rotation + translation of body A
    session.transform([{ id: a, transform: { position: [-8, 15, 14], rotation: [15, -30, 45], scale: [1, 1, 1] } }]);
    const doc2 = session.state.document;
    const fast2 = tryRigidTransformResult(doc1, fast1!.result, doc2);
    expect(fast2).not.toBeNull();
    const exact2 = kernel.evaluate(doc2);
    expect(fast2!.result.sourceKey).toBe(exact2.sourceKey);
    const bodyA2 = fast2!.result.bodies.find(x => x.id === a)!;
    const exactA2 = exact2.bodies.find(x => x.id === a)!;
    expect(bodyA2.positions.length).toBe(exactA2.positions.length);
    for (let i = 0; i < 3; i++) {
      expect(bodyA2.bounds.min[i]).toBeCloseTo(exactA2.bounds.min[i], 4);
      expect(bodyA2.bounds.max[i]).toBeCloseTo(exactA2.bounds.max[i], 4);
    }
    session.dispose();
  });

  it('supports positive scale changes identically to kernel evaluation and returns null for property edits or non-independent roots', async () => {
    const kernel = await createGeometryKernel();
    const session = createCadSession(createDocument('Affine fastpath'));
    const a = session.add({ kind: 'box', size: [20, 10, 8] }, { transform: { ...identityTransform(), position: [0, 0, 4] } });
    const doc0 = session.state.document;
    const res0 = kernel.evaluate(doc0);

    // Positive scale change uses the affine fast path and matches kernel.evaluate
    session.transform([{ id: a, transform: { position: [5, -3, 8], rotation: [0, 0, 30], scale: [2, 1.5, 0.5] } }]);
    const docScaled = session.state.document;
    const fastScaled = tryRigidTransformResult(doc0, res0, docScaled);
    expect(fastScaled).not.toBeNull();
    const exactScaled = kernel.evaluate(docScaled);
    expect(fastScaled!.result.sourceKey).toBe(exactScaled.sourceKey);
    expect(fastScaled!.result.volume).toBeCloseTo(exactScaled.volume, 3);
    for (let i = 0; i < 3; i++) {
      expect(fastScaled!.result.bodies[0].bounds.min[i]).toBeCloseTo(exactScaled.bodies[0].bounds.min[i], 4);
      expect(fastScaled!.result.bodies[0].bounds.max[i]).toBeCloseTo(exactScaled.bodies[0].bounds.max[i], 4);
    }

    // Color change must fall back
    session.undo();
    session.update(a, { color: '#ff0000' });
    expect(tryRigidTransformResult(doc0, res0, session.state.document)).toBeNull();

    // Instance source must fall back when moved
    session.undo();
    session.addInstances(a, [{ position: [30, 0, 4], rotation: [0, 0, 0] }]);
    const docInst = session.state.document;
    const resInst = kernel.evaluate(docInst);
    session.transform([{ id: a, transform: { position: [5, 0, 4], rotation: [0, 0, 0], scale: [1, 1, 1] } }]);
    expect(tryRigidTransformResult(docInst, resInst, session.state.document)).toBeNull();

    session.dispose();
  });
});
