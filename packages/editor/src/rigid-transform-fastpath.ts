// SPDX-License-Identifier: BSD-3-Clause
import * as THREE from 'three';
import { constructionInputs, documentGeometryKey } from '@brickwright/cad-core';
import type { CadDocument, SolidNode, Transform, Vec3 } from '@brickwright/cad-core';
import type { BodyMesh, GeometryResult } from '@brickwright/cad-geometry';
import { transformMatrix } from './transform-selection.js';

export interface RigidTransformFastPath {
  readonly result: GeometryResult;
  readonly movedIds: readonly string[];
}

const sameVec3 = (a: readonly number[], b: readonly number[]) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
const sameTransform = (a: Transform, b: Transform) => sameVec3(a.position, b.position) && sameVec3(a.rotation, b.rotation) && sameVec3(a.scale, b.scale);
const rigidMatrix = (tr: Transform) => transformMatrix({ position: tr.position, rotation: tr.rotation, scale: [1, 1, 1] });

/** Fast deep equality that short-circuits on identical references (critical for large mesh arrays). */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameValue(a[i], b[i])) return false;
    return true;
  }
  if (ArrayBuffer.isView(a) || ArrayBuffer.isView(b)) return false;
  const ao = a as Record<string, unknown>, bo = b as Record<string, unknown>;
  const ak = Object.keys(ao), bk = Object.keys(bo);
  if (ak.length !== bk.length) return false;
  for (let i = 0; i < ak.length; i++) {
    const k = ak[i];
    if (!Object.prototype.hasOwnProperty.call(bo, k) || !sameValue(ao[k], bo[k])) return false;
  }
  return true;
}

/** True when two nodes are identical in every field except `transform` and `provenance`. */
function sameNodeExceptTransform(a: SolidNode, b: SolidNode): boolean {
  if (a === b) return true;
  const ao = a as unknown as Record<string, unknown>, bo = b as unknown as Record<string, unknown>;
  const ak = Object.keys(ao), bk = Object.keys(bo);
  for (let i = 0; i < ak.length; i++) {
    const k = ak[i];
    if (k === 'transform' || k === 'provenance') continue;
    if (!sameValue(ao[k], bo[k])) return false;
  }
  for (let i = 0; i < bk.length; i++) {
    const k = bk[i];
    if (k === 'transform' || k === 'provenance') continue;
    if (!Object.prototype.hasOwnProperty.call(ao, k) && bo[k] !== undefined) return false;
  }
  return true;
}

function transformBodyAffine(body: BodyMesh, from: Transform, to: Transform): BodyMesh {
  const src = body.positions;
  const positions = new Float32Array(src.length);
  const sameScale = sameVec3(from.scale, to.scale);
  const volFactor = sameScale ? 1 : Math.abs((to.scale[0] / from.scale[0]) * (to.scale[1] / from.scale[1]) * (to.scale[2] / from.scale[2]));
  if (sameScale && sameVec3(from.rotation, to.rotation)) {
    const dx = to.position[0] - from.position[0];
    const dy = to.position[1] - from.position[1];
    const dz = to.position[2] - from.position[2];
    for (let i = 0; i < src.length; i += 3) {
      positions[i] = src[i] + dx;
      positions[i + 1] = src[i + 1] + dy;
      positions[i + 2] = src[i + 2] + dz;
    }
    const bounds = {
      min: [body.bounds.min[0] + dx, body.bounds.min[1] + dy, body.bounds.min[2] + dz],
      max: [body.bounds.max[0] + dx, body.bounds.max[1] + dy, body.bounds.max[2] + dz],
    };
    return { ...body, positions, bounds };
  }
  const delta = sameScale
    ? rigidMatrix(to).multiply(rigidMatrix(from).invert())
    : transformMatrix(to).multiply(transformMatrix(from).invert());
  const e = delta.elements;
  const m00 = e[0], m10 = e[1], m20 = e[2];
  const m01 = e[4], m11 = e[5], m21 = e[6];
  const m02 = e[8], m12 = e[9], m22 = e[10];
  const tx = e[12], ty = e[13], tz = e[14];
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < src.length; i += 3) {
    const x = src[i], y = src[i + 1], z = src[i + 2];
    const px = positions[i] = m00 * x + m01 * y + m02 * z + tx;
    const py = positions[i + 1] = m10 * x + m11 * y + m12 * z + ty;
    const pz = positions[i + 2] = m20 * x + m21 * y + m22 * z + tz;
    if (px < minX) minX = px; if (px > maxX) maxX = px;
    if (py < minY) minY = py; if (py > maxY) maxY = py;
    if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
  }
  const bounds = src.length
    ? { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] }
    : { min: [0, 0, 0], max: [0, 0, 0] };
  return { ...body, positions, bounds, volume: body.volume * volFactor };
}

/**
 * When a document revision only changes rigid transforms (position/rotation, unchanged scale) of
 * independent top-level root bodies, compute the updated GeometryResult synchronously on the main
 * thread without a geometry worker round-trip or "Building solid…" stall.
 */
export function tryRigidTransformResult(
  prevDoc: CadDocument | null | undefined,
  prevResult: GeometryResult | null | undefined,
  nextDoc: CadDocument,
): RigidTransformFastPath | null {
  if (!prevDoc || !prevResult) return null;
  if (prevDoc.id !== nextDoc.id || prevDoc.version !== nextDoc.version) return null;
  if (prevDoc.roots.length !== nextDoc.roots.length) return null;
  for (let i = 0; i < prevDoc.roots.length; i++) if (prevDoc.roots[i] !== nextDoc.roots[i]) return null;
  if (!sameValue(prevDoc.assembly?.suppressed ?? [], nextDoc.assembly?.suppressed ?? [])) return null;
  if (!sameValue(prevDoc.parametric, nextDoc.parametric)) return null;
  if (!sameValue(prevDoc.sketches, nextDoc.sketches)) return null;

  const prevIds = Object.keys(prevDoc.nodes);
  const nextIds = Object.keys(nextDoc.nodes);
  if (prevIds.length !== nextIds.length) return null;

  const rootSet = new Set(nextDoc.roots);
  const moved = new Map<string, { from: Transform; to: Transform }>();
  for (let i = 0; i < nextIds.length; i++) {
    const id = nextIds[i];
    const prevNode = prevDoc.nodes[id];
    const nextNode = nextDoc.nodes[id];
    if (!prevNode || !nextNode) return null;
    if (!sameNodeExceptTransform(prevNode, nextNode)) return null;
    if (!sameTransform(prevNode.transform, nextNode.transform)) {
      if (!rootSet.has(id)) return null;
      if (prevNode.transform.scale.some(v => !(v > 0)) || nextNode.transform.scale.some(v => !(v > 0))) return null;
      moved.set(id, { from: prevNode.transform, to: nextNode.transform });
    }
  }
  if (!moved.size) return null;

  // Ensure no other node or face-bound sketch depends on any moved root.
  for (const node of Object.values(nextDoc.nodes)) {
    if (node.kind === 'instance' && moved.has(node.source)) return null;
    if (node.kind === 'loft' && node.sections.some(section => section.on !== undefined)) return null;
    for (const input of constructionInputs(node)) if (moved.has(input)) return null;
  }
  if (nextDoc.sketches) {
    for (const sketch of Object.values(nextDoc.sketches)) {
      if (typeof sketch.plane === 'object' && 'face' in sketch.plane && typeof sketch.plane.face === 'string') {
        for (const id of moved.keys()) {
          if (sketch.plane.face.includes(id)) return null;
        }
      }
    }
  }

  const bodyById = new Map(prevResult.bodies.map(b => [b.id, b]));
  for (const id of moved.keys()) {
    const body = bodyById.get(id);
    if (!body || body.sheet || body.openEdges?.length) return null;
  }

  let volumeDelta = 0;
  const bodies = prevResult.bodies.map(body => {
    const m = moved.get(body.id);
    if (!m) return body;
    const next = transformBodyAffine(body, m.from, m.to);
    if (!body.reference && !body.hole) volumeDelta += next.volume - body.volume;
    return next;
  });

  return {
    movedIds: [...moved.keys()],
    result: {
      sourceKey: documentGeometryKey(nextDoc),
      bodies,
      volume: prevResult.volume + volumeDelta,
      triangles: prevResult.triangles,
    },
  };
}
