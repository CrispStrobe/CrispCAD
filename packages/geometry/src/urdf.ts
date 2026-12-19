// SPDX-License-Identifier: BSD-3-Clause
// Export CrispCAD mechanisms to URDF 1.0 (Unified Robot Description Format) for robot simulators
// (ROS / Gazebo / PyBullet / MuJoCo / Isaac / Drake):
// - Every solid root body becomes a `<link>` with exact mass (kg), centre of mass (m) and 3x3 inertia
//   tensor (kg*m^2) computed from its closed triangle mesh and physics density, plus visual and collision
//   binary STL meshes in metres expressed in the link's own local frame.
// - Every `CadJoint` in the kinematic spanning tree becomes a URDF `<joint>`:
//     fixed  -> fixed
//     hinge  -> revolute (with limits) or continuous (without limits)
//     slider -> prismatic (limits converted mm -> m)
//     pivot  -> 3 orthogonal revolute/continuous joints through two tiny intermediate links
//   with `gearMesh` emitted as `<mimic joint="..." multiplier="..." offset="0"/>`.
// - Every link frame is world-aligned (R = I) with its origin at the parent joint's world anchor (or world
//   origin for roots), so at q = 0 every link mesh and CoM matches CrispCAD's world pose to machine precision.
// - Closed kinematic loops (unsupported by URDF's tree model) are reported in `omittedLoopJoints` and
//   documented as an XML comment rather than silently dropped.
import { defaultPartPhysics, localToWorldPoint, rotatePoint, t } from '@brickwright/cad-core';
import type { CadDocument, CadJoint, Vec3 } from '@brickwright/cad-core';
import { strToU8, zipSync } from 'fflate';
import { inspectBodies, massProperties } from './analysis/inspect.js';
import type { BodyMesh } from './kernel.js';

const MM_TO_M = 1e-3;
const G_TO_KG = 1e-3;
const KG_MM2_TO_KG_M2 = 1e-6;
const MIN_MASS_KG = 1e-9;
const MIN_INERTIA_KG_M2 = 1e-12;
const PIVOT_HELPER_MASS_KG = 1e-6;
const PIVOT_HELPER_INERTIA_KG_M2 = 1e-9;

export interface UrdfExportOptions {
  /** Robot name in `<robot name="...">` and `<name>.urdf` inside the ZIP (defaults to document title). */
  name?: string;
  /** Optional attribution comment lines written into the URDF header. */
  credits?: readonly string[];
  /** Mesh path prefix inside `<mesh filename="..."/>` (defaults to `meshes`). */
  meshDir?: string;
}

export interface UrdfLinkSummary {
  readonly id: string;
  readonly linkName: string;
  readonly meshFile: string;
  readonly massKg: number;
  readonly originM: readonly [number, number, number];
}

export interface UrdfJointSummary {
  readonly id: string;
  readonly urdfName: string;
  readonly type: 'fixed' | 'revolute' | 'continuous' | 'prismatic' | 'pivot-3dof';
  readonly parent: string;
  readonly child: string;
}

export interface UrdfExportReport {
  readonly robotName: string;
  readonly links: readonly UrdfLinkSummary[];
  readonly joints: readonly UrdfJointSummary[];
  readonly omittedLoopJoints: readonly string[];
  readonly totalMassKg: number;
}

export interface UrdfExportResult {
  readonly urdf: string;
  /** Binary STL files keyed by relative path (e.g. `meshes/base.stl`), vertices in metres in link frame. */
  readonly meshes: Readonly<Record<string, Uint8Array>>;
  readonly report: UrdfExportReport;
}

const xmlEscape = (s: string): string =>
  s.replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);

const sanitizeId = (raw: string, fallback: string): string => {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  const base = cleaned || fallback;
  return /^[a-zA-Z_]/.test(base) ? base : `_${base}`;
};

const fmt = (n: number): string => {
  const clean = Math.abs(n) < 1e-12 ? 0 : n;
  return Number(clean.toFixed(9)).toString();
};

const fmtVec = (v: readonly number[]): string => `${fmt(v[0])} ${fmt(v[1])} ${fmt(v[2])}`;

/** Parse `#RRGGBB` into URDF `<color rgba="r g b 1"/>` string. */
function rgbaOf(color: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color.trim());
  if (!m) return '0.8 0.8 0.8 1';
  return `${fmt(parseInt(m[1], 16) / 255)} ${fmt(parseInt(m[2], 16) / 255)} ${fmt(parseInt(m[3], 16) / 255)} 1`;
}

/** Write a single body's triangle mesh as a binary STL in metres, shifted by `-originM`. */
function linkStlMeters(body: BodyMesh, originM: readonly [number, number, number]): Uint8Array {
  const triangles = body.indices.length / 3;
  const bytes = new Uint8Array(84 + triangles * 50);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode('CrispCAD URDF | metres'));
  view.setUint32(80, triangles, true);
  const P = body.positions, I = body.indices;
  const ox = originM[0], oy = originM[1], oz = originM[2];
  let offset = 84;
  for (let tri = 0; tri < I.length; tri += 3) {
    const ia = I[tri] * 3, ib = I[tri + 1] * 3, ic = I[tri + 2] * 3;
    const ax = P[ia] * MM_TO_M - ox, ay = P[ia + 1] * MM_TO_M - oy, az = P[ia + 2] * MM_TO_M - oz;
    const bx = P[ib] * MM_TO_M - ox, by = P[ib + 1] * MM_TO_M - oy, bz = P[ib + 2] * MM_TO_M - oz;
    const cx = P[ic] * MM_TO_M - ox, cy = P[ic + 1] * MM_TO_M - oy, cz = P[ic + 2] * MM_TO_M - oz;
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const wx = cx - ax, wy = cy - ay, wz = cz - az;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    view.setFloat32(offset, nx / nLen, true);
    view.setFloat32(offset + 4, ny / nLen, true);
    view.setFloat32(offset + 8, nz / nLen, true);
    view.setFloat32(offset + 12, ax, true);
    view.setFloat32(offset + 16, ay, true);
    view.setFloat32(offset + 20, az, true);
    view.setFloat32(offset + 24, bx, true);
    view.setFloat32(offset + 28, by, true);
    view.setFloat32(offset + 32, bz, true);
    view.setFloat32(offset + 36, cx, true);
    view.setFloat32(offset + 40, cy, true);
    view.setFloat32(offset + 44, cz, true);
    offset += 50;
  }
  return bytes;
}

const unitAxis = (v: readonly number[]): [number, number, number] => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 1];
};

/**
 * Export an evaluated CrispCAD document to URDF 1.0 text plus per-link binary STL meshes (in metres).
 */
export function exportURDF(document: CadDocument, bodies: readonly BodyMesh[], options: UrdfExportOptions = {}): UrdfExportResult {
  const solidBodies = bodies.filter(b => !b.reference && !b.hole && b.indices.length > 0);
  if (!solidBodies.length) throw new Error(t('The design has no solid triangles to export'));

  const robotName = sanitizeId(options.name ?? document.title ?? 'robot', 'robot');
  const meshDir = (options.meshDir ?? 'meshes').replace(/^\/+|\/+$/g, '') || 'meshes';
  const defaultDensity = defaultPartPhysics().densityKgM3;

  // Unique URDF link names per exported body id.
  const usedLinkNames = new Set<string>(['world']);
  const linkNameById = new Map<string, string>();
  const bodyById = new Map<string, BodyMesh>();
  for (const body of solidBodies) {
    bodyById.set(body.id, body);
    const base = sanitizeId(body.name || body.id, 'link');
    let candidate = base;
    let suffix = 2;
    while (usedLinkNames.has(candidate)) candidate = `${base}_${suffix++}`;
    usedLinkNames.add(candidate);
    linkNameById.set(body.id, candidate);
  }

  // Filter joints whose endpoints are both present in the exported solid bodies.
  const validJoints = (document.joints ?? []).filter(j => bodyById.has(j.bodyA) && bodyById.has(j.bodyB));

  // Build adjacency for spanning-tree traversal.
  const adjacency = new Map<string, { joint: CadJoint; other: string; reversed: boolean }[]>();
  for (const b of solidBodies) adjacency.set(b.id, []);
  for (const j of validJoints) {
    adjacency.get(j.bodyA)!.push({ joint: j, other: j.bodyB, reversed: false });
    adjacency.get(j.bodyB)!.push({ joint: j, other: j.bodyA, reversed: true });
  }

  // Order candidate roots: static bodies first, then document order.
  const orderedIds = [...solidBodies]
    .sort((a, b) => {
      const aStatic = document.nodes[a.id]?.physics?.motion === 'static' ? 0 : 1;
      const bStatic = document.nodes[b.id]?.physics?.motion === 'static' ? 0 : 1;
      return aStatic - bStatic;
    })
    .map(b => b.id);

  interface TreeEdge {
    joint: CadJoint;
    parentId: string;
    childId: string;
    reversed: boolean;
    anchorM: [number, number, number];
    axisWorld: [number, number, number];
  }

  const visited = new Set<string>();
  const componentRoots: string[] = [];
  const treeEdges: TreeEdge[] = [];
  const usedJointIds = new Set<string>();
  const linkOriginM = new Map<string, [number, number, number]>();

  const jointWorldFrame = (joint: CadJoint, reversed: boolean): { anchorM: [number, number, number]; axisWorld: [number, number, number] } => {
    const nodeA = document.nodes[joint.bodyA];
    const nodeB = document.nodes[joint.bodyB];
    const srcNode = reversed ? nodeB : nodeA;
    const srcAnchor = reversed ? joint.anchorB : joint.anchorA;
    const srcAxis = reversed ? joint.axisB : joint.axisA;
    const anchorMm = srcNode ? localToWorldPoint(srcAnchor, srcNode.transform) : srcAnchor;
    const rawAxis = srcNode ? rotatePoint(srcAxis, srcNode.transform.rotation) : srcAxis;
    const axis = unitAxis(reversed ? [-rawAxis[0], -rawAxis[1], -rawAxis[2]] : rawAxis);
    return {
      anchorM: [anchorMm[0] * MM_TO_M, anchorMm[1] * MM_TO_M, anchorMm[2] * MM_TO_M],
      axisWorld: axis,
    };
  };

  for (const startId of orderedIds) {
    if (visited.has(startId)) continue;
    visited.add(startId);
    componentRoots.push(startId);
    linkOriginM.set(startId, [0, 0, 0]);
    const queue = [startId];
    while (queue.length) {
      const parentId = queue.shift()!;
      for (const edge of adjacency.get(parentId) ?? []) {
        if (visited.has(edge.other)) continue;
        visited.add(edge.other);
        usedJointIds.add(edge.joint.id);
        const { anchorM, axisWorld } = jointWorldFrame(edge.joint, edge.reversed);
        linkOriginM.set(edge.other, anchorM);
        treeEdges.push({
          joint: edge.joint,
          parentId,
          childId: edge.other,
          reversed: edge.reversed,
          anchorM,
          axisWorld,
        });
        queue.push(edge.other);
      }
    }
  }

  const omittedLoopJoints = validJoints.filter(j => !usedJointIds.has(j.id)).map(j => j.id);

  // Compute exact mesh mass properties for every exported solid body.
  const inspections = inspectBodies(solidBodies);
  const inspectionById = new Map(inspections.map(item => [item.id, item]));

  const meshes: Record<string, Uint8Array> = {};
  const linkSummaries: UrdfLinkSummary[] = [];
  const xmlLines: string[] = ['<?xml version="1.0" encoding="UTF-8"?>'];

  if (options.credits?.length) {
    for (const line of options.credits) xmlLines.push(`<!-- ${line.replace(/--/g, '- -')} -->`);
  }
  if (omittedLoopJoints.length) {
    xmlLines.push(`<!-- Note: URDF is a kinematic tree; closed-loop joints omitted: ${omittedLoopJoints.map(id => id.replace(/--/g, '- -')).join(', ')} -->`);
  }

  xmlLines.push(`<robot name="${xmlEscape(robotName)}">`);

  const needsWorldRoot = componentRoots.length > 1;
  if (needsWorldRoot) {
    xmlLines.push('  <link name="world"/>');
  }

  let totalMassKg = 0;
  for (const body of solidBodies) {
    const linkName = linkNameById.get(body.id)!;
    const originM = linkOriginM.get(body.id) ?? [0, 0, 0];
    const meshFile = `${meshDir}/${linkName}.stl`;
    meshes[meshFile] = linkStlMeters(body, originM);

    const node = document.nodes[body.id];
    const density = node?.physics?.densityKgM3 ?? defaultDensity;
    const override = node?.physics?.massOverride;
    const insp = inspectionById.get(body.id);
    const props = insp ? massProperties(insp, density) : null;
    const baseMassKg = props ? Math.max(MIN_MASS_KG, Math.abs(props.massG) * G_TO_KG) : MIN_MASS_KG;
    const massKg = override?.massKg !== undefined ? Math.max(MIN_MASS_KG, override.massKg) : baseMassKg;
    totalMassKg += massKg;

    const comWorldMm: readonly number[] | null = override?.centerOfMassMm && node
      ? localToWorldPoint(override.centerOfMassMm, node.transform)
      : (props ? props.centroidMm : null);
    const comLocalM: [number, number, number] = comWorldMm
      ? [
          comWorldMm[0] * MM_TO_M - originM[0],
          comWorldMm[1] * MM_TO_M - originM[1],
          comWorldMm[2] * MM_TO_M - originM[2],
        ]
      : [0, 0, 0];

    let I: number[][] | undefined = props?.inertiaKgMm2;
    if (override?.inertiaKgMm2 && node) {
      const [ix, iy, iz] = override.inertiaKgMm2;
      const e0 = rotatePoint([1, 0, 0], node.transform.rotation);
      const e1 = rotatePoint([0, 1, 0], node.transform.rotation);
      const e2 = rotatePoint([0, 0, 1], node.transform.rotation);
      I = [0, 1, 2].map(r => [0, 1, 2].map(c => e0[r] * ix * e0[c] + e1[r] * iy * e1[c] + e2[r] * iz * e2[c]));
    } else if (override?.massKg !== undefined && I && baseMassKg > 0) {
      const scale = massKg / baseMassKg;
      I = I.map(row => row.map(v => v * scale));
    }
    const ixx = Math.max(MIN_INERTIA_KG_M2, (I?.[0]?.[0] ?? 0) * KG_MM2_TO_KG_M2);
    const iyy = Math.max(MIN_INERTIA_KG_M2, (I?.[1]?.[1] ?? 0) * KG_MM2_TO_KG_M2);
    const izz = Math.max(MIN_INERTIA_KG_M2, (I?.[2]?.[2] ?? 0) * KG_MM2_TO_KG_M2);
    const ixy = (I?.[0]?.[1] ?? 0) * KG_MM2_TO_KG_M2;
    const ixz = (I?.[0]?.[2] ?? 0) * KG_MM2_TO_KG_M2;
    const iyz = (I?.[1]?.[2] ?? 0) * KG_MM2_TO_KG_M2;

    xmlLines.push(`  <link name="${xmlEscape(linkName)}">`);
    xmlLines.push('    <inertial>');
    xmlLines.push(`      <origin xyz="${fmtVec(comLocalM)}" rpy="0 0 0"/>`);
    xmlLines.push(`      <mass value="${fmt(massKg)}"/>`);
    xmlLines.push(`      <inertia ixx="${fmt(ixx)}" ixy="${fmt(ixy)}" ixz="${fmt(ixz)}" iyy="${fmt(iyy)}" iyz="${fmt(iyz)}" izz="${fmt(izz)}"/>`);
    xmlLines.push('    </inertial>');
    xmlLines.push('    <visual>');
    xmlLines.push('      <origin xyz="0 0 0" rpy="0 0 0"/>');
    xmlLines.push(`      <geometry><mesh filename="${xmlEscape(meshFile)}"/></geometry>`);
    xmlLines.push(`      <material name="${xmlEscape(linkName)}_mat"><color rgba="${rgbaOf(body.color)}"/></material>`);
    xmlLines.push('    </visual>');
    const collisionMode = node?.physics?.collisionMode ?? 'compound';
    if (collisionMode === 'box') {
      const boxCenterM: [number, number, number] = [
        (body.bounds.min[0] + body.bounds.max[0]) * 0.5 * MM_TO_M - originM[0],
        (body.bounds.min[1] + body.bounds.max[1]) * 0.5 * MM_TO_M - originM[1],
        (body.bounds.min[2] + body.bounds.max[2]) * 0.5 * MM_TO_M - originM[2],
      ];
      const boxSizeM: [number, number, number] = [
        Math.max(1e-6, (body.bounds.max[0] - body.bounds.min[0]) * MM_TO_M),
        Math.max(1e-6, (body.bounds.max[1] - body.bounds.min[1]) * MM_TO_M),
        Math.max(1e-6, (body.bounds.max[2] - body.bounds.min[2]) * MM_TO_M),
      ];
      xmlLines.push('    <collision>');
      xmlLines.push(`      <origin xyz="${fmtVec(boxCenterM)}" rpy="0 0 0"/>`);
      xmlLines.push(`      <geometry><box size="${fmtVec(boxSizeM)}"/></geometry>`);
      xmlLines.push('    </collision>');
    } else if (collisionMode !== 'none') {
      xmlLines.push('    <collision>');
      xmlLines.push('      <origin xyz="0 0 0" rpy="0 0 0"/>');
      xmlLines.push(`      <geometry><mesh filename="${xmlEscape(meshFile)}"/></geometry>`);
      xmlLines.push('    </collision>');
    }
    xmlLines.push('  </link>');

    linkSummaries.push({ id: body.id, linkName, meshFile, massKg, originM });
  }

  // Unique URDF joint names and reversal lookup (for gearMesh <mimic> sign).
  const usedJointNames = new Set<string>();
  const urdfJointNameById = new Map<string, string>();
  const reversedById = new Map<string, boolean>();
  for (const edge of treeEdges) {
    const base = sanitizeId(edge.joint.id, 'joint');
    let candidate = base;
    let suffix = 2;
    while (usedJointNames.has(candidate)) candidate = `${base}_${suffix++}`;
    usedJointNames.add(candidate);
    urdfJointNameById.set(edge.joint.id, candidate);
    reversedById.set(edge.joint.id, edge.reversed);
  }

  const jointSummaries: UrdfJointSummary[] = [];

  if (needsWorldRoot) {
    for (const rootId of componentRoots) {
      const childLink = linkNameById.get(rootId)!;
      const jointName = sanitizeId(`world_to_${childLink}`, 'world_joint');
      xmlLines.push(`  <joint name="${xmlEscape(jointName)}" type="fixed">`);
      xmlLines.push('    <parent link="world"/>');
      xmlLines.push(`    <child link="${xmlEscape(childLink)}"/>`);
      xmlLines.push('    <origin xyz="0 0 0" rpy="0 0 0"/>');
      xmlLines.push('  </joint>');
      jointSummaries.push({ id: jointName, urdfName: jointName, type: 'fixed', parent: 'world', child: childLink });
    }
  }

  for (const edge of treeEdges) {
    const { joint, parentId, childId, reversed, anchorM, axisWorld } = edge;
    const parentLink = linkNameById.get(parentId)!;
    const childLink = linkNameById.get(childId)!;
    const parentOrigin = linkOriginM.get(parentId) ?? [0, 0, 0];
    const relOrigin: [number, number, number] = [
      anchorM[0] - parentOrigin[0],
      anchorM[1] - parentOrigin[1],
      anchorM[2] - parentOrigin[2],
    ];
    const jName = urdfJointNameById.get(joint.id)!;

    if (joint.kind === 'pivot') {
      // Standard URDF 1.0 represents a 3-DOF spherical/pivot joint via 3 orthogonal revolute/continuous joints
      // through two minimal-inertia intermediate links centered at the pivot point.
      const linkX = `${jName}_pivot_x`;
      const linkY = `${jName}_pivot_y`;
      for (const helper of [linkX, linkY]) {
        xmlLines.push(`  <link name="${xmlEscape(helper)}">`);
        xmlLines.push('    <inertial>');
        xmlLines.push('      <origin xyz="0 0 0" rpy="0 0 0"/>');
        xmlLines.push(`      <mass value="${fmt(PIVOT_HELPER_MASS_KG)}"/>`);
        xmlLines.push(`      <inertia ixx="${fmt(PIVOT_HELPER_INERTIA_KG_M2)}" ixy="0" ixz="0" iyy="${fmt(PIVOT_HELPER_INERTIA_KG_M2)}" iyz="0" izz="${fmt(PIVOT_HELPER_INERTIA_KG_M2)}"/>`);
        xmlLines.push('    </inertial>');
        xmlLines.push('  </link>');
      }
      const axes: readonly [string, string, string, [number, number, number], [number, number, number]][] = [
        [`${jName}_rx`, parentLink, linkX, relOrigin, [1, 0, 0]],
        [`${jName}_ry`, linkX, linkY, [0, 0, 0], [0, 1, 0]],
        [`${jName}_rz`, linkY, childLink, [0, 0, 0], [0, 0, 1]],
      ];
      const hasCone = joint.coneAngle !== undefined;
      const dofType = hasCone ? 'revolute' : 'continuous';
      for (const [name, p, c, orig, ax] of axes) {
        xmlLines.push(`  <joint name="${xmlEscape(name)}" type="${dofType}">`);
        xmlLines.push(`    <parent link="${xmlEscape(p)}"/>`);
        xmlLines.push(`    <child link="${xmlEscape(c)}"/>`);
        xmlLines.push(`    <origin xyz="${fmtVec(orig)}" rpy="0 0 0"/>`);
        xmlLines.push(`    <axis xyz="${fmtVec(ax)}"/>`);
        if (hasCone) {
          xmlLines.push(`    <limit lower="${fmt(-joint.coneAngle!)}" upper="${fmt(joint.coneAngle!)}" effort="10" velocity="6"/>`);
        } else {
          xmlLines.push('    <limit effort="10" velocity="6"/>');
        }
        xmlLines.push('  </joint>');
      }
      jointSummaries.push({ id: joint.id, urdfName: jName, type: 'pivot-3dof', parent: parentLink, child: childLink });
      continue;
    }

    const limits = joint.limits
      ? (reversed ? [-joint.limits[1], -joint.limits[0]] as [number, number] : joint.limits)
      : undefined;

    let urdfType: 'fixed' | 'revolute' | 'continuous' | 'prismatic';
    if (joint.kind === 'fixed') urdfType = 'fixed';
    else if (joint.kind === 'slider') urdfType = 'prismatic';
    else urdfType = limits ? 'revolute' : 'continuous';

    xmlLines.push(`  <joint name="${xmlEscape(jName)}" type="${urdfType}">`);
    xmlLines.push(`    <parent link="${xmlEscape(parentLink)}"/>`);
    xmlLines.push(`    <child link="${xmlEscape(childLink)}"/>`);
    xmlLines.push(`    <origin xyz="${fmtVec(relOrigin)}" rpy="0 0 0"/>`);

    if (urdfType !== 'fixed') {
      xmlLines.push(`    <axis xyz="${fmtVec(axisWorld)}"/>`);
    }
    if (urdfType === 'revolute' && limits) {
      xmlLines.push(`    <limit lower="${fmt(limits[0])}" upper="${fmt(limits[1])}" effort="10" velocity="6"/>`);
    } else if (urdfType === 'continuous') {
      xmlLines.push('    <limit effort="10" velocity="6"/>');
    } else if (urdfType === 'prismatic') {
      const loM = (limits ? limits[0] : -1000) * MM_TO_M;
      const hiM = (limits ? limits[1] : 1000) * MM_TO_M;
      xmlLines.push(`    <limit lower="${fmt(loM)}" upper="${fmt(hiM)}" effort="50" velocity="1"/>`);
    }

    if (joint.gearMesh && urdfJointNameById.has(joint.gearMesh.joint)) {
      const targetName = urdfJointNameById.get(joint.gearMesh.joint)!;
      const signFlip = (reversed !== !!reversedById.get(joint.gearMesh.joint)) ? -1 : 1;
      const multiplier = joint.gearMesh.ratio * signFlip;
      xmlLines.push(`    <mimic joint="${xmlEscape(targetName)}" multiplier="${fmt(multiplier)}" offset="0"/>`);
    }

    xmlLines.push('  </joint>');
    jointSummaries.push({ id: joint.id, urdfName: jName, type: urdfType, parent: parentLink, child: childLink });
  }

  xmlLines.push('</robot>');

  return {
    urdf: `${xmlLines.join('\n')}\n`,
    meshes,
    report: {
      robotName,
      links: linkSummaries,
      joints: jointSummaries,
      omittedLoopJoints,
      totalMassKg,
    },
  };
}

/** Package `<robotName>.urdf` and `meshes/<link>.stl` into one ZIP archive for simulator import. */
export function exportURDFArchive(document: CadDocument, bodies: readonly BodyMesh[], options: UrdfExportOptions = {}): { bytes: Uint8Array; report: UrdfExportReport } {
  const { urdf, meshes, report } = exportURDF(document, bodies, options);
  const files: Record<string, Uint8Array> = {
    [`${report.robotName}.urdf`]: strToU8(urdf),
    ...meshes,
  };
  const bytes = zipSync(files);
  if (bytes.byteLength > 64 * 1024 * 1024) {
    throw new Error(t('The URDF archive exceeds 64 MiB; no export was delivered.'));
  }
  return { bytes, report };
}
