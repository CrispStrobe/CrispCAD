// SPDX-License-Identifier: BSD-3-Clause
import { describe, expect, it } from 'vitest';
import { createCadSession } from '@brickwright/cad-core';
import { createSmartDuplicate } from '../packages/editor/src/smart-duplicate.js';

describe('Smart Duplicate (P45c)', () => {
  it('repeats translation, rotation, and scale deltas on consecutive ⌘D presses in one Undo step each', () => {
    const session = createCadSession();
    const smart = createSmartDuplicate();
    const boxId = session.add({ kind: 'box', size: [10, 10, 10] });
    session.select([boxId]);

    // First duplicate: normal +10 X offset.
    const first = smart.duplicate(session);
    expect(first.smart).toBe(false);
    const copy1 = session.state.selection[0];
    expect(session.state.document.nodes[copy1].transform.position).toEqual([10, 0, 0]);

    // User moves copy1 to [25, 5, 0], rotates +15° Z, scales 1.2× X.
    session.transform([
      {
        id: copy1,
        transform: {
          position: [25, 5, 0],
          rotation: [0, 0, 15],
          scale: [1.2, 1, 1],
        },
      },
    ]);

    // Second duplicate: repeats delta (+15, +5, 0), +15° Z, ×1.2 X.
    const revBefore = session.state.revision;
    const second = smart.duplicate(session);
    expect(second.smart).toBe(true);
    expect(session.state.revision).toBe(revBefore + 1); // single Undo step
    const copy2 = session.state.selection[0];
    expect(session.state.document.nodes[copy2].transform.position[0]).toBeCloseTo(40, 6);
    expect(session.state.document.nodes[copy2].transform.position[1]).toBeCloseTo(10, 6);
    expect(session.state.document.nodes[copy2].transform.rotation[2]).toBeCloseTo(30, 6);
    expect(session.state.document.nodes[copy2].transform.scale[0]).toBeCloseTo(1.44, 6);

    // Third duplicate immediately without moving: repeats the same delta again!
    const third = smart.duplicate(session);
    expect(third.smart).toBe(true);
    const copy3 = session.state.selection[0];
    expect(session.state.document.nodes[copy3].transform.position[0]).toBeCloseTo(55, 6);
    expect(session.state.document.nodes[copy3].transform.position[1]).toBeCloseTo(15, 6);
    expect(session.state.document.nodes[copy3].transform.rotation[2]).toBeCloseTo(45, 6);
    expect(session.state.document.nodes[copy3].transform.scale[0]).toBeCloseTo(1.728, 6);

    // Selecting the original body resets the chain back to normal +10 X duplicate.
    session.select([boxId]);
    const resetCopy = smart.duplicate(session);
    expect(resetCopy.smart).toBe(false);
    const copy4 = session.state.selection[0];
    expect(session.state.document.nodes[copy4].transform.position).toEqual([10, 0, 0]);
    expect(session.state.document.nodes[copy4].transform.rotation).toEqual([0, 0, 0]);
  });
});
