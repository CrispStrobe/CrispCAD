// SPDX-License-Identifier: BSD-3-Clause
import { describe, expect, it } from 'vitest';
import { createCadSession, createDocument, identityTransform } from '@brickwright/cad-core';
import { createGeometryKernel } from '@brickwright/cad-geometry';

describe('incremental kernel evaluation (skipBodies)', () => {
  it('skips unchanged bodies and produces identical sourceKey and geometry when merged', async () => {
    const kernel = await createGeometryKernel();
    const session = createCadSession(createDocument('Incremental eval'));
    const a = session.add({ kind: 'box', size: [20, 10, 8] }, { transform: { ...identityTransform(), position: [0, 0, 4] } });
    const b = session.add({ kind: 'cylinder', radius: 6, height: 12, segments: 24 }, { transform: { ...identityTransform(), position: [40, 0, 6] } });
    const initial = kernel.evaluate(session.state.document);
    const cachedB = initial.bodies.find(x => x.id === b)!;

    // Resize body A while skipping unchanged body B
    session.update(a, { size: [30, 12, 10] });
    const full = kernel.evaluate(session.state.document);
    const partial = kernel.evaluate(session.state.document, { skipBodies: new Set([b]) });

    expect(partial.sourceKey).toBe(full.sourceKey);
    const placeholderB = partial.bodies.find(x => x.id === b)!;
    expect(placeholderB.reused).toBe(true);
    expect(placeholderB.positions.length).toBe(0);
    expect(placeholderB.indices.length).toBe(0);

    const rebuiltA = partial.bodies.find(x => x.id === a)!;
    const fullA = full.bodies.find(x => x.id === a)!;
    expect(rebuiltA.reused).toBeUndefined();
    expect(rebuiltA.volume).toBeCloseTo(fullA.volume, 4);
    expect(rebuiltA.positions.length).toBe(fullA.positions.length);

    const mergedBodies = partial.bodies.map(body => (body.reused ? cachedB : body));
    const totalVol = mergedBodies.reduce((s, body) => s + body.volume, 0);
    expect(totalVol).toBeCloseTo(full.volume, 4);

    session.dispose();
  });
});
