// SPDX-License-Identifier: BSD-3-Clause
// Kept apart from the printability check: the evaluator needs these two on every build, while the
// check itself is a separate bundle chunk that loads on first use.
import type { BodyMesh } from '../kernel.js';

export interface MeshTopologyCheck {
  watertight: boolean;
  /** Edges used by exactly one triangle. */
  openEdges: number;
  /** Edges used by more than two triangles, or twice with the same direction. */
  nonManifoldEdges: number;
  degenerateTriangles: number;
}

/** Weld exact duplicate coordinates; manifold output is normally already welded. Inspection,
 * printability and export screening all judge topology on this welded mesh (the geometry an STL
 * or 3MF file carries), never on the evaluator's indices alone. */
export function weldMesh(body: Pick<BodyMesh, 'positions' | 'indices'>): { vertices: number[]; triangles: number[] } {
  const map = new Map<string, number>(), remap = new Int32Array(body.positions.length / 3), vertices: number[] = [];
  for (let i = 0; i < remap.length; i++) {
    const x = body.positions[3 * i], y = body.positions[3 * i + 1], z = body.positions[3 * i + 2], key = `${x},${y},${z}`;
    let index = map.get(key);
    if (index === undefined) { index = vertices.length / 3; vertices.push(x, y, z); map.set(key, index); }
    remap[i] = index;
  }
  return { vertices, triangles: Array.from(body.indices, i => remap[i]) };
}

export function checkMeshTopology(mesh: { vertices: ArrayLike<number>; triangles: ArrayLike<number> }): MeshTopologyCheck {
  // Per undirected edge: uses in the low→high and high→low vertex direction.
  const edges = new Map<string, [number, number]>();
  let degenerateTriangles = 0;
  for (let t = 0; t < mesh.triangles.length; t += 3) {
    const v = [mesh.triangles[t], mesh.triangles[t + 1], mesh.triangles[t + 2]];
    if (v[0] === v[1] || v[1] === v[2] || v[2] === v[0]) { degenerateTriangles++; continue; }
    for (let k = 0; k < 3; k++) {
      const a = v[k], b = v[(k + 1) % 3], key = a < b ? `${a},${b}` : `${b},${a}`, uses = edges.get(key) ?? [0, 0];
      uses[a < b ? 0 : 1]++; edges.set(key, uses);
    }
  }
  let openEdges = 0, nonManifoldEdges = 0;
  for (const [forward, backward] of edges.values()) {
    if (forward + backward === 1) openEdges++;
    else if (forward !== 1 || backward !== 1) nonManifoldEdges++;
  }
  return { watertight: openEdges === 0 && nonManifoldEdges === 0 && degenerateTriangles === 0, openEdges, nonManifoldEdges, degenerateTriangles };
}
