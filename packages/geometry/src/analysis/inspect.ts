// SPDX-License-Identifier: BSD-3-Clause
import { t } from '@brickwright/cad-core';
import type { BodyMesh } from '../kernel.js';
import { checkMeshTopology, weldMesh, type MeshTopologyCheck } from './mesh-topology.js';

export interface BodyInspection {
  id: string; name: string; color: string; triangles: number;
  volumeMm3: number; surfaceAreaMm2: number;
  boundsMm: { min: number[]; max: number[] }; sizeMm: number[];
  /** Volume centroid of the closed mesh (uniform density). */
  centroidMm: number[];
  topology: MeshTopologyCheck;
  /** ∫ (x−c)ᵢ (x−c)ⱼ dV about the centroid, mm⁵: xx, yy, zz, xy, yz, zx (uniform density). */
  secondMomentsMm5: [number, number, number, number, number, number];
}

/** Exact mesh measurements of evaluated bodies (signed tetrahedra about the origin). */
export function inspectBodies(bodies: readonly BodyMesh[]): BodyInspection[] {
  return bodies.filter(b => !b.reference && !b.hole).map(body => {
    const P = body.positions, I = body.indices;
    let volume = 0, area = 0; const moment = [0, 0, 0], second = [0, 0, 0, 0, 0, 0];
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ax = P[a], ay = P[a + 1], az = P[a + 2], bx = P[b], by = P[b + 1], bz = P[b + 2], cx = P[c], cy = P[c + 1], cz = P[c + 2];
      const v = (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
      volume += v; moment[0] += v * (ax + bx + cx) / 4; moment[1] += v * (ay + by + cy) / 4; moment[2] += v * (az + bz + cz) / 4;
      // Tetrahedron (origin, a, b, c): ∫ xᵢxⱼ dV = V/20 · (Σₖ vₖᵢvₖⱼ + Sᵢ Sⱼ), S the vertex sum.
      const sx = ax + bx + cx, sy = ay + by + cy, sz = az + bz + cz, f = v / 20;
      second[0] += f * (ax * ax + bx * bx + cx * cx + sx * sx); second[1] += f * (ay * ay + by * by + cy * cy + sy * sy); second[2] += f * (az * az + bz * bz + cz * cz + sz * sz);
      second[3] += f * (ax * ay + bx * by + cx * cy + sx * sy); second[4] += f * (ay * az + by * bz + cy * cz + sy * sz); second[5] += f * (az * ax + bz * bx + cz * cx + sz * sx);
      const ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx - ax, wy = cy - ay, wz = cz - az;
      area += Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2;
    }
    // Welded, as printability and export judge it: Float32 positions that coincide are one vertex.
    const topology = checkMeshTopology(weldMesh(body));
    const c = Math.abs(volume) > 1e-12 ? moment.map(m => m / volume) : [0, 0, 0];
    const central = [second[0] - volume * c[0] * c[0], second[1] - volume * c[1] * c[1], second[2] - volume * c[2] * c[2],
      second[3] - volume * c[0] * c[1], second[4] - volume * c[1] * c[2], second[5] - volume * c[2] * c[0]] as BodyInspection['secondMomentsMm5'];
    return {
      id: body.id, name: body.name, color: body.color, triangles: I.length / 3,
      volumeMm3: volume, surfaceAreaMm2: area, boundsMm: { min: [...body.bounds.min], max: [...body.bounds.max] },
      sizeMm: body.bounds.max.map((v, i) => v - body.bounds.min[i]),
      centroidMm: Math.abs(volume) > 1e-12 ? moment.map(m => m / volume) : body.bounds.min.map((v, i) => (v + body.bounds.max[i]) / 2),
      topology, secondMomentsMm5: central,
    };
  });
}

export interface MassProperties {
  densityKgM3: number;
  massG: number;
  centroidMm: number[];
  /** Inertia tensor about the centroid, world axes, kg·mm² (products of inertia with the minus sign). */
  inertiaKgMm2: number[][];
  /** Principal moments about the centroid, kg·mm², ascending, with their unit axes. */
  principalMomentsKgMm2: number[];
  principalAxes: number[][];
}
/** Mass, centroid and inertia of an inspected body at a uniform density (kg/m³). */
export function massProperties(body: Pick<BodyInspection, 'volumeMm3' | 'centroidMm' | 'secondMomentsMm5'>, densityKgM3: number): MassProperties {
  const rho = densityKgM3 * 1e-9, [xx, yy, zz, xy, yz, zx] = body.secondMomentsMm5.map(v => v * rho);
  const inertia = [[yy + zz, -xy, -zx], [-xy, xx + zz, -yz], [-zx, -yz, xx + yy]];
  const { values, vectors } = symmetricEigen(inertia);
  return { densityKgM3, massG: body.volumeMm3 * rho * 1000, centroidMm: [...body.centroidMm], inertiaKgMm2: inertia, principalMomentsKgMm2: values, principalAxes: vectors };
}
/** Eigenvalues (ascending) and unit eigenvectors of a symmetric 3×3 matrix (cyclic Jacobi). */
export function symmetricEigen(matrix: readonly (readonly number[])[]): { values: number[]; vectors: number[][] } {
  const a = matrix.map(row => [...row]), v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 50; sweep++) {
    const off = Math.abs(a[0][1]) + Math.abs(a[0][2]) + Math.abs(a[1][2]), scale = Math.abs(a[0][0]) + Math.abs(a[1][1]) + Math.abs(a[2][2]);
    if (off <= 1e-15 * Math.max(scale, 1e-300)) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]] as const) {
      if (a[p][q] === 0) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]), tan = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const cos = 1 / Math.sqrt(tan * tan + 1), sin = tan * cos;
      for (let k = 0; k < 3; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = cos * akp - sin * akq; a[k][q] = sin * akp + cos * akq; }
      for (let k = 0; k < 3; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = cos * apk - sin * aqk; a[q][k] = sin * apk + cos * aqk; }
      for (let k = 0; k < 3; k++) { const vkp = v[k][p], vkq = v[k][q]; v[k][p] = cos * vkp - sin * vkq; v[k][q] = sin * vkp + cos * vkq; }
    }
  }
  const order = [0, 1, 2].sort((i, j) => a[i][i] - a[j][j]);
  return { values: order.map(i => a[i][i]), vectors: order.map(i => [v[0][i], v[1][i], v[2][i]]) };
}

export interface ExportMeshIssue { id: string; name: string; openEdges: number; nonManifoldEdges: number; degenerateTriangles: number }
/**
 * The bodies a mesh export would write that are not closed manifold solids once their Float32
 * coordinates are welded — the same criterion as inspection and printability. Exports still
 * write the file, and every host names these bodies next to it, so a "watertight" label can
 * never hide a mesh a slicer will reject.
 */
export function exportMeshIssues(bodies: readonly BodyMesh[]): ExportMeshIssue[] {
  return bodies.filter(b => !b.reference && !b.hole && b.indices.length).flatMap(body => {
    const { openEdges, nonManifoldEdges, degenerateTriangles, watertight } = checkMeshTopology(weldMesh(body));
    return watertight ? [] : [{ id: body.id, name: body.name, openEdges, nonManifoldEdges, degenerateTriangles }];
  });
}
/** One line for hosts: empty when every exported body is closed. */
export function formatExportMeshIssues(issues: readonly ExportMeshIssue[]): string {
  return issues.map(i => t`Not a closed solid after welding, check before printing: ${i.name} (${i.openEdges} open, ${i.nonManifoldEdges} non-manifold edges, ${i.degenerateTriangles} degenerate triangles)`).join('\n');
}
