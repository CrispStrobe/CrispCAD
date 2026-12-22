// SPDX-License-Identifier: BSD-3-Clause
import type { CadSession, Transform, Vec3 } from '@brickwright/cad-core';

/** Signed transform delta between a duplicate's initial placement and its transformed pose. */
export interface TransformDelta {
  readonly position: Vec3;
  readonly rotation: Vec3;
  readonly scale: Vec3;
}

const EPS = 1e-6;

/** Compute the delta from `before` to `after` (additive position/rotation, multiplicative scale). */
export function computeTransformDelta(before: Transform, after: Transform): TransformDelta {
  return {
    position: [
      after.position[0] - before.position[0],
      after.position[1] - before.position[1],
      after.position[2] - before.position[2],
    ],
    rotation: [
      after.rotation[0] - before.rotation[0],
      after.rotation[1] - before.rotation[1],
      after.rotation[2] - before.rotation[2],
    ],
    scale: [
      Math.abs(before.scale[0]) > EPS ? after.scale[0] / before.scale[0] : 1,
      Math.abs(before.scale[1]) > EPS ? after.scale[1] / before.scale[1] : 1,
      Math.abs(before.scale[2]) > EPS ? after.scale[2] / before.scale[2] : 1,
    ],
  };
}

/** True when a transform delta has a non-trivial move, rotation, or scale change. */
export function hasTransformDelta(delta: TransformDelta): boolean {
  return (
    delta.position.some((v) => Math.abs(v) > EPS) ||
    delta.rotation.some((v) => Math.abs(v) > EPS) ||
    delta.scale.some((v) => Math.abs(v - 1) > EPS)
  );
}

/**
 * Smart Duplicate controller (P45c):
 * 1. First Duplicate (⌘D): duplicates selection normally (+10 mm X) and remembers the new IDs + transforms.
 * 2. User moves/rotates/scales that duplicate, then hits ⌘D again: duplicates and repeats that exact delta.
 * 3. Hitting ⌘D repeatedly without moving again continues repeating the same delta (linear/radial/spiral step).
 * 4. Selecting a different body resets the chain automatically.
 */
export function createSmartDuplicate() {
  let lastIds: string[] = [];
  let initialTransforms = new Map<string, Transform>();
  let repeatedDelta: TransformDelta | null = null;

  const sameIds = (a: readonly string[], b: readonly string[]) =>
    a.length > 0 && a.length === b.length && a.every((id, i) => id === b[i]);

  const snapshot = (session: CadSession, ids: readonly string[]) => {
    const map = new Map<string, Transform>();
    for (const id of ids) {
      const node = session.state.document.nodes[id];
      if (node) map.set(id, structuredClone(node.transform));
    }
    return map;
  };

  return {
    duplicate(session: CadSession): { smart: boolean; delta?: TransformDelta } {
      const doc = session.state.document;
      const roots = session.state.selection.filter((id) => doc.roots.includes(id));
      if (!roots.length) {
        session.duplicate();
        return { smart: false };
      }

      if (sameIds(roots, lastIds)) {
        const firstId = roots[0];
        const before = initialTransforms.get(firstId);
        const after = doc.nodes[firstId]?.transform;
        if (before && after) {
          const measured = computeTransformDelta(before, after);
          const delta = hasTransformDelta(measured) ? measured : repeatedDelta;
          if (delta && hasTransformDelta(delta)) {
            repeatedDelta = delta;
            session.duplicate(roots, delta);
            lastIds = [...session.state.selection];
            initialTransforms = snapshot(session, lastIds);
            return { smart: true, delta };
          }
        }
      }

      repeatedDelta = null;
      session.duplicate(roots);
      lastIds = [...session.state.selection];
      initialTransforms = snapshot(session, lastIds);
      return { smart: false };
    },
    reset() {
      lastIds = [];
      initialTransforms.clear();
      repeatedDelta = null;
    },
  };
}
