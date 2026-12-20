// SPDX-License-Identifier: BSD-3-Clause
import { describe, expect, it } from 'vitest';
import {
  VARIABLE_FILLET_DOCUMENT_VERSION,
  compileCode,
  createCadSession,
  exactFeatureExpressions,
  exactFeatureKey,
  mapExactFeatureExpressions,
  parseDocument,
  parseExactFeatureCommand,
  serializeDocument,
} from '@brickwright/cad-core';
import { createExactBackend, exactKernelIdentity } from '@brickwright/cad-exact';

describe('Variable-radius exact fillets (P44h, document version 85)', () => {
  it('gates endSize at document version 85 and rejects endSize on non-fillet operations', () => {
    const session = createCadSession(undefined, { kernels: [exactKernelIdentity] });
    const boxId = session.add({ kind: 'box', size: [30, 20, 15] });
    const [filletId] = session.withKernel(exactKernelIdentity, () =>
      session.addExactFeatures([
        {
          source: boxId,
          settings: {
            operation: 'fillet',
            size: 1,
            endSize: 4,
            edges: { faceNormal: [0, 0, 1], outermost: true },
          },
        },
      ]),
    );

    expect(VARIABLE_FILLET_DOCUMENT_VERSION).toBe(85);
    expect(session.state.document.version).toBe(85);
    const json = serializeDocument(session.state.document);
    const roundTripped = parseDocument(json);
    const node = roundTripped.nodes[filletId];
    expect(node.kind).toBe('exact-feature');
    if (node.kind === 'exact-feature') {
      expect(node.size).toBe(1);
      expect(node.endSize).toBe(4);
    }

    // Downgrading version below 85 must fail validation.
    const downgraded = JSON.parse(json) as { version: number };
    downgraded.version = 84;
    expect(() => parseDocument(JSON.stringify(downgraded))).toThrow();

    // endSize on chamfer must be rejected.
    const box2Id = session.add({ kind: 'box', size: [20, 20, 20] });
    expect(() =>
      session.withKernel(exactKernelIdentity, () =>
        session.addExactFeatures([
          {
            source: box2Id,
            settings: {
              operation: 'chamfer',
              size: 1,
              endSize: 3,
              edges: 'all',
            },
          },
        ]),
      ),
    ).toThrow();
  });

  it('lowers variable-radius exact fillet on a selected edge with volume strictly between constant start and end radii', async () => {
    const backend = await createExactBackend();
    const baseSession = createCadSession(undefined, { kernels: [exactKernelIdentity] });
    const baseBox = baseSession.add({ kind: 'box', size: [30, 20, 15] });
    const edgeInfo = backend.edges(baseSession.state.document, [baseBox]);
    const edgeRef = edgeInfo.bodies[0].edges[0].reference;
    if (!edgeRef) throw new Error('expected stable edge reference on box');

    const measureFor = (size: number, endSize?: number): number => {
      const session = createCadSession(undefined, { kernels: [exactKernelIdentity] });
      const boxId = session.add({ kind: 'box', size: [30, 20, 15] });
      const refForBox = {
        faces: edgeRef.faces.map((f) => f.replace(baseBox, boxId)) as [string, string],
        ...(edgeRef.segment !== undefined ? { segment: edgeRef.segment } : {}),
      };
      const [filletId] = session.withKernel(exactKernelIdentity, () =>
        session.addExactFeatures([
          {
            source: boxId,
            settings: {
              operation: 'fillet',
              size,
              ...(endSize !== undefined ? { endSize } : {}),
              edges: { references: [refForBox] },
            },
          },
        ]),
      );
      return backend.measure(session.state.document, [filletId]).bodies[0].volume;
    };

    const volSmall = measureFor(1);
    const volVar = measureFor(1, 4);
    const volLarge = measureFor(4);
    expect(volVar).toBeLessThan(volSmall - 1);
    expect(volVar).toBeGreaterThan(volLarge + 1);
  });

  it('supports parametric formulas in endSize and invalidates exactFeatureKey on change', () => {
    const session = createCadSession(undefined, { kernels: [exactKernelIdentity] });
    session.setParametric({
      version: 1,
      parameters: {
        r_start: { unit: 'mm', expression: '1' },
        r_end: { unit: 'mm', expression: '3' },
      },
      bindings: [],
    });
    const boxId = session.add({ kind: 'box', size: [30, 20, 15] });
    const [filletId] = session.withKernel(exactKernelIdentity, () =>
      session.addExactFeatures([
        {
          source: boxId,
          settings: {
            operation: 'fillet',
            size: 'r_start',
            endSize: 'r_end',
            edges: 'all',
          },
        },
      ]),
    );

    const node = session.state.document.nodes[filletId];
    if (node.kind !== 'exact-feature') throw new Error('expected exact-feature');
    expect(exactFeatureExpressions(node)).toEqual(['r_start', 'r_end']);
    const rewritten = mapExactFeatureExpressions(node, (expr) => `${expr}_2`);
    expect(rewritten.endSize).toBe('r_end_2');

    const keyBefore = exactFeatureKey(session.state.document, filletId);
    session.setParametric({
      version: 1,
      parameters: {
        r_start: { unit: 'mm', expression: '1' },
        r_end: { unit: 'mm', expression: '4' },
      },
      bindings: [],
    });
    const keyAfter = exactFeatureKey(session.state.document, filletId);
    expect(keyAfter).not.toBe(keyBefore);
  });

  it('parses CLI fillet --end <mm> option', () => {
    const session = createCadSession(undefined, { kernels: [exactKernelIdentity] });
    const boxId = session.add({ kind: 'box', name: 'Block', size: [30, 20, 15] });
    const parsed = parseExactFeatureCommand(session, 'fillet', `1 ${boxId} edges 1 --end 3`);
    expect(parsed.operation).toBe('fillet');
    expect(parsed.bodies).toEqual([boxId]);
    expect(parsed.settings.size).toBe(1);
    expect(parsed.settings.endSize).toBe(3);
    expect(parsed.invocation).toContain('--end 3');
  });

  it('compiles and lowers CAD Script fillet([r1, r2], shape, edgeIndex)', async () => {
    const compiled = compileCode({
      version: 1,
      language: 'brickwright-cad-script',
      parameters: {},
      source: 'return fillet([1, 4], box(30, 20, 15), 0);',
    });
    expect(compiled.usesExactPostOp).toBe(true);
    expect(compiled.shape.kind).toBe('fillet');
    if (compiled.shape.kind === 'fillet') {
      expect(compiled.shape.size).toBe(1);
      expect(compiled.shape.endSize).toBe(4);
      expect(compiled.shape.edgeIndices).toEqual([0]);
    }

    const backend = await createExactBackend();
    const measureScript = (source: string): number => {
      const session = createCadSession();
      const id = session.addCode({
        version: 1,
        language: 'brickwright-cad-script',
        parameters: {},
        source,
      });
      return backend.measure(session.state.document, [id]).bodies[0].volume;
    };

    const volSmall = measureScript('return fillet(1, box(30, 20, 15), 0);');
    const volVar = measureScript('return fillet([1, 4], box(30, 20, 15), 0);');
    const volLarge = measureScript('return fillet(4, box(30, 20, 15), 0);');
    expect(volVar).toBeLessThan(volSmall - 1);
    expect(volVar).toBeGreaterThan(volLarge + 1);
  });
});
