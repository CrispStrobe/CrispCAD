// SPDX-License-Identifier: BSD-3-Clause
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  DIRECT_FACE_DOCUMENT_VERSION,
  OFFSET_FACE_DOCUMENT_VERSION,
  createCadSession,
  createCommandRunner,
  parseDocument,
  parseExactFeatureCommand,
  serializeDocument,
} from '@brickwright/cad-core';
import type { ExactCommandHost, ExactCommandRequest } from '@brickwright/cad-core';
import type { ExactBackend } from '@brickwright/cad-exact';
import { createExactBackend, exactKernelIdentity, runExactRequest } from '@brickwright/cad-exact';

vi.setConfig({ testTimeout: 60_000 });

describe('Direct face defeature (P45b, document version 86)', () => {
  let backend: ExactBackend;

  beforeAll(async () => {
    backend = await createExactBackend();
  }, 60_000);
  it('gates remove-faces and remove-fillets at document version 86', () => {
    const session = createCadSession(undefined, { kernels: [exactKernelIdentity] });
    const boxId = session.add({ kind: 'box', size: [30, 20, 15] });
    const [dfId] = session.withKernel(exactKernelIdentity, () =>
      session.addExactFeatures([
        {
          source: boxId,
          settings: { operation: 'remove-fillets', size: 0 },
        },
      ]),
    );
    expect(DIRECT_FACE_DOCUMENT_VERSION).toBe(86);
    expect(session.state.document.version).toBe(86);

    const json = serializeDocument(session.state.document);
    const roundTripped = parseDocument(json);
    expect(roundTripped.nodes[dfId]).toMatchObject({
      kind: 'exact-feature',
      operation: 'remove-fillets',
    });

    const downgraded = JSON.parse(json) as { version: number };
    downgraded.version = 85;
    expect(() => parseDocument(JSON.stringify(downgraded))).toThrow();
  });

  it('removes all fillets from a filleted box via CLI defeature --fillets back to exact sharp volume', async () => {
    const host: ExactCommandHost = {
      run: async (request: ExactCommandRequest) => runExactRequest(backend, request),
    };
    const session = createCadSession(undefined, { kernels: [exactKernelIdentity] });
    const runner = createCommandRunner(session, { exact: host });
    const boxId = session.add({ kind: 'box', name: 'Block', size: [30, 20, 15] });

    await runner.runAsync(`fillet 2 ${boxId}`);
    const filletedId = session.state.document.roots[0];
    const filletedVol = backend.measure(session.state.document, [filletedId]).bodies[0].volume;
    expect(filletedVol).toBeLessThan(9000 - 100);

    const out = await runner.runAsync(`defeature ${filletedId} --fillets`);
    expect(out.edited).toBe(true);
    const unfilletedId = session.state.document.roots[0];
    const restoredVol = backend.measure(session.state.document, [unfilletedId]).bodies[0].volume;
    expect(restoredVol).toBeCloseTo(9000, 3);
  });

  it('removes a cylindrical hole face via defeature --face and heals the solid back to full volume', async () => {
    const host: ExactCommandHost = {
      run: async (request: ExactCommandRequest) => runExactRequest(backend, request),
    };
    const session = createCadSession(undefined, { kernels: [exactKernelIdentity] });
    const runner = createCommandRunner(session, { exact: host });
    const boxId = session.add({ kind: 'box', size: [30, 20, 15] });
    const cylId = session.add({ kind: 'cylinder', radius: 4, height: 30, segments: 32 });
    const cutId = session.combine('subtract', [boxId, cylId]);

    const cutVol = backend.measure(session.state.document, [cutId]).bodies[0].volume;
    expect(cutVol).toBeLessThan(9000 - 700);

    const faceInfo = backend.faces(session.state.document, [cutId]);
    const holeFace = faceInfo.bodies[0].faces.find((f) => f.surface === 'cylinder');
    if (!holeFace) throw new Error('expected cylindrical hole face');

    const parsed = parseExactFeatureCommand(session, 'defeature', `${cutId} --face ${holeFace.name}`);
    expect(parsed.operation).toBe('remove-faces');
    expect(parsed.settings.faces).toEqual([{ face: holeFace.name }]);

    await runner.runAsync(`defeature ${cutId} --face ${holeFace.name}`);
    const healedId = session.state.document.roots[0];
    const healedVol = backend.measure(session.state.document, [healedId]).bodies[0].volume;
    expect(healedVol).toBeCloseTo(9000, 3);
  });

  it('gates offset-faces at document version 87 and pushes/pulls planar and cylindrical faces via CLI offset-face', async () => {
    const host: ExactCommandHost = {
      run: async (request: ExactCommandRequest) => runExactRequest(backend, request),
    };
    const session = createCadSession(undefined, { kernels: [exactKernelIdentity] });
    const runner = createCommandRunner(session, { exact: host });
    const boxId = session.add({ kind: 'box', size: [30, 20, 15] });

    const outPush = await runner.runAsync(`offset-face 5 ${boxId} --face +Z`);
    expect(outPush.edited).toBe(true);
    expect(OFFSET_FACE_DOCUMENT_VERSION).toBe(87);
    expect(session.state.document.version).toBe(87);
    const pushedId = session.state.document.roots[0];
    expect(backend.measure(session.state.document, [pushedId]).bodies[0].volume).toBeCloseTo(30 * 20 * 20, 3);

    const json = serializeDocument(session.state.document);
    const downgraded = JSON.parse(json) as { version: number };
    downgraded.version = 86;
    expect(() => parseDocument(JSON.stringify(downgraded))).toThrow();

    const outPull = await runner.runAsync(`offset-face -3 ${pushedId} --face +Z`);
    expect(outPull.edited).toBe(true);
    const pulledId = session.state.document.roots[0];
    expect(backend.measure(session.state.document, [pulledId]).bodies[0].volume).toBeCloseTo(30 * 20 * 17, 3);
  });
});
