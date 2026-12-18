// SPDX-License-Identifier: BSD-3-Clause
import * as T from 'three';

const POSITION_PRECISION = 1e4;

function nextPow2(n: number): number {
  let cap = 16;
  while (cap < n) cap <<= 1;
  return cap;
}

interface IndexedTopology {
  triCount: number;
  uniqueCount: number;
  canon: Uint32Array;
  triNormals: Float32Array;
}

/**
 * Welds coincident vertex positions (at 1e-4 precision, matching Three.js
 * `toCreasedNormals` and `EdgesGeometry`) and computes unit face normals
 * using flat typed-array open-addressed hashing (no string keys or Maps).
 */
function buildIndexedTopology(positions: Float32Array, indices: Uint32Array): IndexedTopology {
  const vertCount = (positions.length / 3) | 0;
  const triCount = (indices.length / 3) | 0;
  const canon = new Uint32Array(vertCount);
  const triNormals = new Float32Array(triCount * 3);
  if (vertCount === 0 || triCount === 0) {
    return { triCount: 0, uniqueCount: 0, canon, triNormals };
  }

  const qxyz = new Float64Array(vertCount * 3);
  const cap = nextPow2(vertCount * 2);
  const mask = cap - 1;
  const slots = new Int32Array(cap);
  slots.fill(-1);
  let uniqueCount = 0;

  for (let v = 0; v < vertCount; v++) {
    const v3 = v * 3;
    const qx = Math.round(positions[v3] * POSITION_PRECISION);
    const qy = Math.round(positions[v3 + 1] * POSITION_PRECISION);
    const qz = Math.round(positions[v3 + 2] * POSITION_PRECISION);
    qxyz[v3] = qx;
    qxyz[v3 + 1] = qy;
    qxyz[v3 + 2] = qz;
    let h = (Math.imul(qx | 0, 73856093) ^ Math.imul(qy | 0, 19349663) ^ Math.imul(qz | 0, 83492791)) & mask;
    while (true) {
      const existing = slots[h];
      if (existing === -1) {
        slots[h] = v;
        canon[v] = uniqueCount++;
        break;
      }
      const e3 = existing * 3;
      if (qxyz[e3] === qx && qxyz[e3 + 1] === qy && qxyz[e3 + 2] === qz) {
        canon[v] = canon[existing];
        break;
      }
      h = (h + 1) & mask;
    }
  }

  for (let t = 0; t < triCount; t++) {
    const t3 = t * 3;
    const a = indices[t3] * 3;
    const b = indices[t3 + 1] * 3;
    const c = indices[t3 + 2] * 3;
    const abx = positions[b] - positions[a];
    const aby = positions[b + 1] - positions[a + 1];
    const abz = positions[b + 2] - positions[a + 2];
    const acx = positions[c] - positions[a];
    const acy = positions[c + 1] - positions[a + 1];
    const acz = positions[c + 2] - positions[a + 2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 0) {
      const inv = 1 / len;
      triNormals[t3] = nx * inv;
      triNormals[t3 + 1] = ny * inv;
      triNormals[t3 + 2] = nz * inv;
    }
  }

  return { triCount, uniqueCount, canon, triNormals };
}

function buildCreasedSurface(
  positions: Float32Array,
  indices: Uint32Array,
  topo: IndexedTopology,
  creaseAngle = Math.PI / 6,
): T.BufferGeometry {
  const { triCount, uniqueCount, canon, triNormals } = topo;
  const outVerts = triCount * 3;
  const outPos = new Float32Array(outVerts * 3);
  const outNorm = new Float32Array(outVerts * 3);
  if (triCount === 0) {
    const empty = new T.BufferGeometry();
    empty.setAttribute('position', new T.BufferAttribute(outPos, 3));
    empty.setAttribute('normal', new T.BufferAttribute(outNorm, 3));
    return empty;
  }

  const counts = new Uint32Array(uniqueCount);
  for (let k = 0; k < outVerts; k++) counts[canon[indices[k]]]++;

  const offsets = new Uint32Array(uniqueCount + 1);
  for (let c = 0; c < uniqueCount; c++) offsets[c + 1] = offsets[c] + counts[c];

  const cursor = offsets.slice(0, uniqueCount);
  const adj = new Uint32Array(outVerts);
  for (let t = 0; t < triCount; t++) {
    const t3 = t * 3;
    adj[cursor[canon[indices[t3]]]++] = t;
    adj[cursor[canon[indices[t3 + 1]]]++] = t;
    adj[cursor[canon[indices[t3 + 2]]]++] = t;
  }

  const creaseDot = Math.cos(creaseAngle);
  for (let t = 0; t < triCount; t++) {
    const t3 = t * 3;
    const fnx = triNormals[t3];
    const fny = triNormals[t3 + 1];
    const fnz = triNormals[t3 + 2];
    for (let j = 0; j < 3; j++) {
      const k = t3 + j;
      const v = indices[k];
      const v3 = v * 3;
      const out3 = k * 3;
      outPos[out3] = positions[v3];
      outPos[out3 + 1] = positions[v3 + 1];
      outPos[out3 + 2] = positions[v3 + 2];

      const c = canon[v];
      const start = offsets[c];
      const end = offsets[c + 1];
      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (let p = start; p < end; p++) {
        const nt3 = adj[p] * 3;
        const nx = triNormals[nt3];
        const ny = triNormals[nt3 + 1];
        const nz = triNormals[nt3 + 2];
        if (fnx * nx + fny * ny + fnz * nz >= creaseDot) {
          sx += nx;
          sy += ny;
          sz += nz;
        }
      }
      const len = Math.hypot(sx, sy, sz);
      if (len > 0) {
        const inv = 1 / len;
        outNorm[out3] = sx * inv;
        outNorm[out3 + 1] = sy * inv;
        outNorm[out3 + 2] = sz * inv;
      } else {
        outNorm[out3] = fnx;
        outNorm[out3 + 1] = fny;
        outNorm[out3 + 2] = fnz;
      }
    }
  }

  const display = new T.BufferGeometry();
  display.setAttribute('position', new T.BufferAttribute(outPos, 3));
  display.setAttribute('normal', new T.BufferAttribute(outNorm, 3));
  return display;
}

function buildCreaseEdges(
  positions: Float32Array,
  indices: Uint32Array,
  topo: IndexedTopology,
  thresholdDeg = 28,
): T.BufferGeometry {
  const { triCount, canon, triNormals } = topo;
  if (triCount === 0) {
    const empty = new T.BufferGeometry();
    empty.setAttribute('position', new T.BufferAttribute(new Float32Array(0), 3));
    return empty;
  }

  const thresholdDot = Math.cos(T.MathUtils.DEG2RAD * thresholdDeg);
  const cap = nextPow2(triCount * 6);
  const mask = cap - 1;
  const edgeLo = new Uint32Array(cap);
  const edgeHi = new Uint32Array(cap);
  const edgeTri = new Int32Array(cap);
  edgeTri.fill(-1);
  const edgeV0 = new Uint32Array(cap);
  const edgeV1 = new Uint32Array(cap);

  let out = new Float32Array(Math.max(96, triCount * 6));
  let outLen = 0;
  const pushSegment = (a: number, b: number) => {
    if (outLen + 6 > out.length) {
      const grown = new Float32Array(out.length * 2);
      grown.set(out);
      out = grown;
    }
    const a3 = a * 3;
    const b3 = b * 3;
    out[outLen++] = positions[a3];
    out[outLen++] = positions[a3 + 1];
    out[outLen++] = positions[a3 + 2];
    out[outLen++] = positions[b3];
    out[outLen++] = positions[b3 + 1];
    out[outLen++] = positions[b3 + 2];
  };

  for (let t = 0; t < triCount; t++) {
    const t3 = t * 3;
    const nx = triNormals[t3];
    const ny = triNormals[t3 + 1];
    const nz = triNormals[t3 + 2];
    if (nx === 0 && ny === 0 && nz === 0) continue;

    for (let j = 0; j < 3; j++) {
      const a = indices[t3 + j];
      const b = indices[t3 + (j === 2 ? 0 : j + 1)];
      const ca = canon[a];
      const cb = canon[b];
      if (ca === cb) continue;
      const lo = ca < cb ? ca : cb;
      const hi = ca < cb ? cb : ca;
      let h = (Math.imul(lo, 73856093) ^ Math.imul(hi, 19349663)) & mask;
      while (true) {
        const state = edgeTri[h];
        if (state === -1) {
          edgeLo[h] = lo;
          edgeHi[h] = hi;
          edgeTri[h] = t;
          edgeV0[h] = a;
          edgeV1[h] = b;
          break;
        }
        if (edgeLo[h] === lo && edgeHi[h] === hi) {
          if (state >= 0) {
            const p3 = state * 3;
            const dot = triNormals[p3] * nx + triNormals[p3 + 1] * ny + triNormals[p3 + 2] * nz;
            if (dot <= thresholdDot) pushSegment(a, b);
            edgeTri[h] = -2;
          } else {
            edgeTri[h] = t;
            edgeV0[h] = a;
            edgeV1[h] = b;
          }
          break;
        }
        h = (h + 1) & mask;
      }
    }
  }

  for (let h = 0; h < cap; h++) {
    if (edgeTri[h] >= 0) pushSegment(edgeV0[h], edgeV1[h]);
  }

  const edges = new T.BufferGeometry();
  edges.setAttribute('position', new T.BufferAttribute(out.subarray(0, outLen).slice(), 3));
  return edges;
}

/** Display normals only. The kernel mesh used for export/collision stays intact. */
export function surfaceGeometry(positions: Float32Array, indices: Uint32Array): T.BufferGeometry {
  return buildCreasedSurface(positions, indices, buildIndexedTopology(positions, indices), Math.PI / 6);
}

/** Fast crease-edge line-segment geometry equivalent to `THREE.EdgesGeometry(mesh, thresholdDeg)`. */
export function creaseEdgesGeometry(
  positions: Float32Array,
  indices: Uint32Array,
  thresholdDeg = 28,
): T.BufferGeometry {
  return buildCreaseEdges(positions, indices, buildIndexedTopology(positions, indices), thresholdDeg);
}

/** Builds both creased display surface and crease-edge outline from a single topology pass. */
export function surfaceAndEdges(
  positions: Float32Array,
  indices: Uint32Array,
  creaseAngle = Math.PI / 6,
  thresholdDeg = 28,
): { surface: T.BufferGeometry; edges: T.BufferGeometry } {
  const topo = buildIndexedTopology(positions, indices);
  return {
    surface: buildCreasedSurface(positions, indices, topo, creaseAngle),
    edges: buildCreaseEdges(positions, indices, topo, thresholdDeg),
  };
}
