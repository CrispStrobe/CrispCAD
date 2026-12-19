// SPDX-License-Identifier: BSD-3-Clause
// Export CrispCAD mechanisms to MJCF (MuJoCo XML, Apache-2.0 specification) for multibody physics
// simulators (MuJoCo / MJX / Brax / Isaac Lab):
// - Every solid root body becomes a `<body>` inside `<worldbody>` with exact mass (kg), centre of
//   mass (m) and 3x3 inertia tensor (`fullinertia`, kg*m^2) honoring P43b `massOverride`, plus
//   binary STL visual/collision meshes in metres under `meshes/`.
// - Every spanning-tree `CadJoint` becomes a `<joint>` (`hinge`, `slide`, `ball`, or rigid child
//   body for `fixed`) honoring P43c `spring` (`stiffness`, `damping`, `springref`) and travel limits.
// - Unlike URDF's tree-only model, closed kinematic loops are exported directly as `<equality>`
//   `<connect>` (for hinge/slider/pivot loops) or `<weld>` (for fixed loops) constraints, and
//   `gearMesh` pairs are exported as `<equality><joint polycoef="0 ratio 0 0 0"/>`.
// - P43d `collisionMode` (`box`, `none`, `convex-hull`, `compound`), `collisionExclusions`, and
//   `ignoreJointedCollisions` map to `<geom>` and `<contact><exclude .../>`.
// - P43c `drive` actuators map to `<actuator>` (`<position>`, `<velocity>`, `<motor>`).
import { defaultPartPhysics, localToWorldPoint, rotatePoint, simulationSettings, t } from '@brickwright/cad-core';
import type { CadDocument, CadJoint, Vec3 } from '@brickwright/cad-core';
import { strToU8, zipSync } from 'fflate';
import { inspectBodies, massProperties } from './analysis/inspect.js';
import type { BodyMesh } from './kernel.js';

const MM_TO_M = 1e-3;
const G_TO_KG = 1e-3;
const KG_MM2_TO_KG_M2 = 1e-6;
const MIN_MASS_KG = 1e-9;
const MIN_INERTIA_KG_M2 = 1e-12;

export interface MjcfExportOptions {
  /** Model name in `<mujoco model="...">` and `<name>.xml` inside the ZIP. */
  name?: string;
  /** Optional attribution comment lines written into the MJCF header. */
  credits?: readonly string[];
  /** Mesh directory inside the ZIP (defaults to `meshes`). */
  meshDir?: string;
}

export interface MjcfExportReport {
  readonly modelName: string;
  readonly bodyCount: number;
  readonly treeJointCount: number;
  readonly loopEqualityConstraints: readonly string[];
  readonly gearEqualityConstraints: readonly string[];
  readonly actuatorCount: number;
  readonly contactExclusionCount: number;
  readonly totalMassKg: number;
}

export interface MjcfExportResult {
  readonly xml: string;
  readonly meshes: Record<string, Uint8Array>;
  readonly report: MjcfExportReport;
}

function xmlEscape(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function sanitizeIdentifier(raw: string, fallback: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
}

function uniqueName(base: string, used: Set<string>): string {
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate)) candidate = `${base}_${suffix++}`;
  used.add(candidate);
  return candidate;
}

function fmt(n: number): string {
  if (!Number.isFinite(n) || Math.abs(n) < 1e-12) return '0';
  return Number(n.toFixed(9)).toString();
}

function fmtVec(v: readonly number[]): string {
  return v.map(fmt).join(' ');
}

function rgbaOf(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return '0.7 0.72 0.75 1';
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  return `${fmt(r)} ${fmt(g)} ${fmt(b)} 1`;
}

function normalizeVec(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 1e-12 ? [v[0] / len, v[1] / len, v[2] / len] : [0, 0, 1];
}

function bodyStlMeters(body: BodyMesh, originM: readonly [number, number, number]): Uint8Array {
  const { positions: P, indices: I } = body;
  const triCount = Math.floor(I.length / 3);
  const buffer = new ArrayBuffer(84 + triCount * 50);
  const view = new DataView(buffer);
  const header = new TextEncoder().encode(`CrispCAD MJCF mesh (m): ${body.name}`.slice(0, 79));
  new Uint8Array(buffer, 0, header.length).set(header);
  view.setUint32(80, triCount, true);
  let offset = 84;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    const ax = P[a] * MM_TO_M - originM[0], ay = P[a + 1] * MM_TO_M - originM[1], az = P[a + 2] * MM_TO_M - originM[2];
    const bx = P[b] * MM_TO_M - originM[0], by = P[b + 1] * MM_TO_M - originM[1], bz = P[b + 2] * MM_TO_M - originM[2];
    const cx = P[c] * MM_TO_M - originM[0], cy = P[c + 1] * MM_TO_M - originM[1], cz = P[c + 2] * MM_TO_M - originM[2];
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nlen = Math.hypot(nx, ny, nz);
    if (nlen > 0) { nx /= nlen; ny /= nlen; nz /= nlen; } else { nx = 0; ny = 0; nz = 0; }
    view.setFloat32(offset, nx, true); offset += 4;
    view.setFloat32(offset, ny, true); offset += 4;
    view.setFloat32(offset, nz, true); offset += 4;
    view.setFloat32(offset, ax, true); offset += 4;
    view.setFloat32(offset, ay, true); offset += 4;
    view.setFloat32(offset, az, true); offset += 4;
    view.setFloat32(offset, bx, true); offset += 4;
    view.setFloat32(offset, by, true); offset += 4;
    view.setFloat32(offset, bz, true); offset += 4;
    view.setFloat32(offset, cx, true); offset += 4;
    view.setFloat32(offset, cy, true); offset += 4;
    view.setFloat32(offset, cz, true); offset += 4;
    view.setUint16(offset, 0, true); offset += 2;
  }
  return new Uint8Array(buffer);
}

interface TreeEdge {
  joint: CadJoint;
  parentId: string;
  childId: string;
  flipped: boolean;
  anchorWorldM: [number, number, number];
  axisWorld: Vec3;
}

/** Export a CrispCAD document and its evaluated meshes to MJCF (MuJoCo XML) + binary STL meshes. */
export function exportMJCF(
  document: CadDocument,
  bodies: readonly BodyMesh[],
  options: MjcfExportOptions = {},
): MjcfExportResult {
  const solidBodies = bodies.filter(b => !b.reference && !b.hole && b.indices.length > 0);
  if (!solidBodies.length) throw new Error(t('There are no solid bodies to export'));

  const modelName = sanitizeIdentifier(options.name ?? document.title ?? 'crispcad_model', 'crispcad_model');
  const meshDir = (options.meshDir ?? 'meshes').replace(/^\/+|\/+$/g, '') || 'meshes';
  const sim = simulationSettings(document);
  const bodyById = new Map(solidBodies.map(b => [b.id, b]));

  const usedBodyNames = new Set<string>();
  const bodyNameById = new Map<string, string>();
  for (const body of solidBodies) {
    bodyNameById.set(body.id, uniqueName(sanitizeIdentifier(body.name, `body_${body.id.slice(0, 6)}`), usedBodyNames));
  }

  const validJoints = (document.joints ?? []).filter(j => bodyById.has(j.bodyA) && bodyById.has(j.bodyB));
  const adjacency = new Map<string, CadJoint[]>();
  for (const b of solidBodies) adjacency.set(b.id, []);
  for (const j of validJoints) {
    adjacency.get(j.bodyA)!.push(j);
    adjacency.get(j.bodyB)!.push(j);
  }

  const visited = new Set<string>();
  const childrenByParent = new Map<string, TreeEdge[]>();
  const treeJointIds = new Set<string>();
  const loopJoints: CadJoint[] = [];
  const componentRoots: string[] = [];

  const isStatic = (id: string) => document.nodes[id]?.physics?.motion === 'static';
  const orderedIds = [...solidBodies.map(b => b.id)].sort((a, b) => Number(isStatic(b)) - Number(isStatic(a)));

  const jointWorldFrame = (joint: CadJoint, flipped: boolean): { anchorWorldM: [number, number, number]; axisWorld: Vec3 } => {
    const refId = flipped ? joint.bodyB : joint.bodyA;
    const node = document.nodes[refId];
    const anchorLocal = flipped ? joint.anchorB : joint.anchorA;
    const axisLocal = flipped ? joint.axisB : joint.axisA;
    const anchorMm = node ? localToWorldPoint(anchorLocal, node.transform) : anchorLocal;
    const axisRaw = node ? rotatePoint(axisLocal, node.transform.rotation) : axisLocal;
    const axis = normalizeVec(flipped ? [-axisRaw[0], -axisRaw[1], -axisRaw[2]] : axisRaw);
    return {
      anchorWorldM: [anchorMm[0] * MM_TO_M, anchorMm[1] * MM_TO_M, anchorMm[2] * MM_TO_M],
      axisWorld: axis,
    };
  };

  for (const startId of orderedIds) {
    if (visited.has(startId)) continue;
    visited.add(startId);
    componentRoots.push(startId);
    const queue = [startId];
    while (queue.length) {
      const curr = queue.shift()!;
      for (const j of adjacency.get(curr) ?? []) {
        if (treeJointIds.has(j.id)) continue;
        const other = j.bodyA === curr ? j.bodyB : j.bodyA;
        if (visited.has(other)) continue;
        visited.add(other);
        treeJointIds.add(j.id);
        const flipped = j.bodyB === curr;
        const { anchorWorldM, axisWorld } = jointWorldFrame(j, flipped);
        const list = childrenByParent.get(curr) ?? [];
        list.push({ joint: j, parentId: curr, childId: other, flipped, anchorWorldM, axisWorld });
        childrenByParent.set(curr, list);
        queue.push(other);
      }
    }
  }
  for (const j of validJoints) {
    if (!treeJointIds.has(j.id)) loopJoints.push(j);
  }

  // World-space origin (in metres) of each body frame: root at [0,0,0], children at their parent joint anchor.
  const bodyOriginM = new Map<string, [number, number, number]>();
  for (const rootId of componentRoots) {
    bodyOriginM.set(rootId, [0, 0, 0]);
    const stack = [rootId];
    while (stack.length) {
      const parentId = stack.pop()!;
      for (const edge of childrenByParent.get(parentId) ?? []) {
        bodyOriginM.set(edge.childId, edge.anchorWorldM);
        stack.push(edge.childId);
      }
    }
  }

  const inspections = inspectBodies(solidBodies);
  const inspectionById = new Map(inspections.map(i => [i.id, i]));
  const defaultDensity = defaultPartPhysics().densityKgM3;
  const meshes: Record<string, Uint8Array> = {};
  const usedJointNames = new Set<string>();
  const mjcfJointNameById = new Map<string, string>();
  const actuatorLines: string[] = [];
  let totalMassKg = 0;

  const xml: string[] = ['<?xml version="1.0" encoding="utf-8"?>'];
  xml.push(`<!-- Generated by CrispCAD (MJCF / MuJoCo XML) -->`);
  for (const line of options.credits ?? []) xml.push(`<!-- ${line.replace(/--/g, '- -')} -->`);
  xml.push(`<mujoco model="${xmlEscape(modelName)}">`);
  xml.push(`  <compiler angle="radian" meshdir="${xmlEscape(meshDir)}" autolimits="true"/>`);
  xml.push(`  <option gravity="${fmtVec(sim.gravity)}" timestep="0.005"/>`);

  // <asset>
  xml.push('  <asset>');
  for (const body of solidBodies) {
    const bName = bodyNameById.get(body.id)!;
    const originM = bodyOriginM.get(body.id) ?? [0, 0, 0];
    const file = `${bName}.stl`;
    meshes[`${meshDir}/${file}`] = bodyStlMeters(body, originM);
    xml.push(`    <mesh name="${xmlEscape(bName)}_mesh" file="${xmlEscape(file)}"/>`);
  }
  xml.push('  </asset>');

  // Recursive <body> emitter inside <worldbody>
  const emitBody = (bodyId: string, parentOriginM: readonly [number, number, number], incoming: TreeEdge | undefined, indent: string) => {
    const body = bodyById.get(bodyId)!;
    const node = document.nodes[bodyId];
    const bName = bodyNameById.get(bodyId)!;
    const originM = bodyOriginM.get(bodyId) ?? [0, 0, 0];
    const relPosM: [number, number, number] = [
      originM[0] - parentOriginM[0],
      originM[1] - parentOriginM[1],
      originM[2] - parentOriginM[2],
    ];

    xml.push(`${indent}<body name="${xmlEscape(bName)}" pos="${fmtVec(relPosM)}">`);

    // Joint (for child bodies or free root bodies)
    if (!incoming) {
      if (!isStatic(bodyId)) xml.push(`${indent}  <freejoint name="${xmlEscape(bName)}_free"/>`);
    } else if (incoming.joint.kind !== 'fixed') {
      const j = incoming.joint;
      const jName = uniqueName(sanitizeIdentifier(j.control?.port ? `joint_${j.control.port}` : `${j.kind}_${bName}`, `joint_${j.id.slice(0, 6)}`), usedJointNames);
      mjcfJointNameById.set(j.id, jName);
      const jType = j.kind === 'hinge' ? 'hinge' : j.kind === 'slider' ? 'slide' : 'ball';
      const attrs: string[] = [`name="${xmlEscape(jName)}"`, `type="${jType}"`, `pos="0 0 0"`];
      if (jType !== 'ball') attrs.push(`axis="${fmtVec(incoming.axisWorld)}"`);
      if (j.limits && (j.kind === 'hinge' || j.kind === 'slider')) {
        const scale = j.kind === 'slider' ? MM_TO_M : 1;
        const [lo, hi] = incoming.flipped ? [-j.limits[1] * scale, -j.limits[0] * scale] : [j.limits[0] * scale, j.limits[1] * scale];
        attrs.push(`limited="true"`, `range="${fmt(lo)} ${fmt(hi)}"`);
      } else if (j.kind === 'pivot' && j.coneAngle !== undefined) {
        attrs.push(`limited="true"`, `range="0 ${fmt(j.coneAngle)}"`);
      }
      if (j.spring) {
        if (j.spring.stiffness > 0) attrs.push(`stiffness="${fmt(j.spring.stiffness)}"`);
        if (j.spring.damping > 0) attrs.push(`damping="${fmt(j.spring.damping)}"`);
        if (j.spring.rest !== undefined) {
          const rest = (j.kind === 'slider' ? j.spring.rest * MM_TO_M : j.spring.rest) * (incoming.flipped ? -1 : 1);
          attrs.push(`springref="${fmt(rest)}"`);
        }
      }
      xml.push(`${indent}  <joint ${attrs.join(' ')}/>`);

      // Actuator for P43c drive or motor port
      if (j.drive) {
        const effort = fmt(j.drive.maxEffort);
        if (j.drive.mode === 'position') {
          actuatorLines.push(`    <position name="${xmlEscape(jName)}_act" joint="${xmlEscape(jName)}" kp="20" forcerange="-${effort} ${effort}"/>`);
        } else if (j.drive.mode === 'velocity') {
          actuatorLines.push(`    <velocity name="${xmlEscape(jName)}_act" joint="${xmlEscape(jName)}" kv="5" forcerange="-${effort} ${effort}"/>`);
        } else {
          actuatorLines.push(`    <motor name="${xmlEscape(jName)}_act" joint="${xmlEscape(jName)}" ctrlrange="-${effort} ${effort}" forcerange="-${effort} ${effort}"/>`);
        }
      } else if (j.control?.port) {
        const lim = j.kind === 'slider' ? '10' : '1';
        actuatorLines.push(`    <velocity name="${xmlEscape(jName)}_motor" joint="${xmlEscape(jName)}" kv="5" forcerange="-${lim} ${lim}"/>`);
      }
    }

    // <inertial> honoring P43b massOverride
    const density = node?.physics?.densityKgM3 ?? defaultDensity;
    const override = node?.physics?.massOverride;
    const insp = inspectionById.get(bodyId);
    const props = insp ? massProperties(insp, density) : null;
    const baseMassKg = props ? Math.max(MIN_MASS_KG, Math.abs(props.massG) * G_TO_KG) : MIN_MASS_KG;
    const massKg = override?.massKg !== undefined ? Math.max(MIN_MASS_KG, override.massKg) : baseMassKg;
    totalMassKg += massKg;

    const comWorldMm: readonly number[] | null = override?.centerOfMassMm && node
      ? localToWorldPoint(override.centerOfMassMm, node.transform)
      : (props ? props.centroidMm : null);
    const comLocalM: [number, number, number] = comWorldMm
      ? [comWorldMm[0] * MM_TO_M - originM[0], comWorldMm[1] * MM_TO_M - originM[1], comWorldMm[2] * MM_TO_M - originM[2]]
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
    xml.push(`${indent}  <inertial pos="${fmtVec(comLocalM)}" mass="${fmt(massKg)}" fullinertia="${fmtVec([ixx, iyy, izz, ixy, ixz, iyz])}"/>`);

    // <geom> honoring P43d collisionMode & friction
    const collisionMode = node?.physics?.collisionMode ?? 'compound';
    const friction = node?.physics?.friction ?? defaultPartPhysics().friction;
    const rgba = rgbaOf(body.color);
    if (collisionMode === 'none') {
      xml.push(`${indent}  <geom name="${xmlEscape(bName)}_visual" type="mesh" mesh="${xmlEscape(bName)}_mesh" rgba="${rgba}" contype="0" conaffinity="0"/>`);
    } else if (collisionMode === 'box') {
      xml.push(`${indent}  <geom name="${xmlEscape(bName)}_visual" type="mesh" mesh="${xmlEscape(bName)}_mesh" rgba="${rgba}" contype="0" conaffinity="0"/>`);
      const boxCenterM: [number, number, number] = [
        (body.bounds.min[0] + body.bounds.max[0]) * 0.5 * MM_TO_M - originM[0],
        (body.bounds.min[1] + body.bounds.max[1]) * 0.5 * MM_TO_M - originM[1],
        (body.bounds.min[2] + body.bounds.max[2]) * 0.5 * MM_TO_M - originM[2],
      ];
      const halfSizeM: [number, number, number] = [
        Math.max(1e-5, (body.bounds.max[0] - body.bounds.min[0]) * 0.5 * MM_TO_M),
        Math.max(1e-5, (body.bounds.max[1] - body.bounds.min[1]) * 0.5 * MM_TO_M),
        Math.max(1e-5, (body.bounds.max[2] - body.bounds.min[2]) * 0.5 * MM_TO_M),
      ];
      xml.push(`${indent}  <geom name="${xmlEscape(bName)}_col" type="box" pos="${fmtVec(boxCenterM)}" size="${fmtVec(halfSizeM)}" friction="${fmt(friction)} 0.005 0.0001" rgba="0 0 0 0"/>`);
    } else {
      xml.push(`${indent}  <geom name="${xmlEscape(bName)}_geom" type="mesh" mesh="${xmlEscape(bName)}_mesh" rgba="${rgba}" friction="${fmt(friction)} 0.005 0.0001"/>`);
    }

    for (const child of childrenByParent.get(bodyId) ?? []) {
      emitBody(child.childId, originM, child, `${indent}  `);
    }
    xml.push(`${indent}</body>`);
  };

  xml.push('  <worldbody>');
  if (sim.ground !== false) {
    xml.push(`    <geom name="ground" type="plane" pos="0 0 0" size="2 2 0.01" friction="${fmt(sim.groundFriction)} 0.005 0.0001" rgba="0.85 0.87 0.9 1"/>`);
  }
  for (const rootId of componentRoots) {
    emitBody(rootId, [0, 0, 0], undefined, '    ');
  }
  xml.push('  </worldbody>');

  // <contact> exclusions (P43d)
  const excludePairs = new Set<string>();
  const contactLines: string[] = [];
  const addExclude = (a: string, b: string) => {
    if (a === b || !bodyNameById.has(a) || !bodyNameById.has(b)) return;
    const key = a < b ? `${a}\0${b}` : `${b}\0${a}`;
    if (excludePairs.has(key)) return;
    excludePairs.add(key);
    contactLines.push(`    <exclude body1="${xmlEscape(bodyNameById.get(a)!)}" body2="${xmlEscape(bodyNameById.get(b)!)}"/>`);
  };
  for (const [a, b] of sim.collisionExclusions ?? []) addExclude(a, b);
  for (const j of validJoints) {
    if (j.collideConnected === false || (sim.ignoreJointedCollisions === true && j.collideConnected !== true)) {
      addExclude(j.bodyA, j.bodyB);
    }
  }
  if (contactLines.length) {
    xml.push('  <contact>');
    xml.push(...contactLines);
    xml.push('  </contact>');
  }

  // <equality> closed kinematic loops & gear meshes
  const equalityLines: string[] = [];
  const loopEqualityConstraints: string[] = [];
  const gearEqualityConstraints: string[] = [];
  for (const j of loopJoints) {
    const b1 = bodyNameById.get(j.bodyA)!;
    const b2 = bodyNameById.get(j.bodyB)!;
    const eqName = `loop_${sanitizeIdentifier(j.id, 'joint')}`;
    loopEqualityConstraints.push(j.id);
    if (j.kind === 'fixed') {
      equalityLines.push(`    <weld name="${xmlEscape(eqName)}" body1="${xmlEscape(b1)}" body2="${xmlEscape(b2)}"/>`);
    } else {
      const { anchorWorldM } = jointWorldFrame(j, false);
      const b1Origin = bodyOriginM.get(j.bodyA) ?? [0, 0, 0];
      const anchorLocalM: [number, number, number] = [
        anchorWorldM[0] - b1Origin[0],
        anchorWorldM[1] - b1Origin[1],
        anchorWorldM[2] - b1Origin[2],
      ];
      equalityLines.push(`    <connect name="${xmlEscape(eqName)}" body1="${xmlEscape(b1)}" body2="${xmlEscape(b2)}" anchor="${fmtVec(anchorLocalM)}"/>`);
    }
  }
  for (const j of validJoints) {
    if (j.kind !== 'hinge' || !j.gearMesh) continue;
    const j1 = mjcfJointNameById.get(j.id);
    const j2 = mjcfJointNameById.get(j.gearMesh.joint);
    if (!j1 || !j2) continue;
    const eqName = `gear_${sanitizeIdentifier(j.id, 'pair')}`;
    gearEqualityConstraints.push(j.id);
    equalityLines.push(`    <joint name="${xmlEscape(eqName)}" joint1="${xmlEscape(j2)}" joint2="${xmlEscape(j1)}" polycoef="0 ${fmt(j.gearMesh.ratio)} 0 0 0"/>`);
  }
  if (equalityLines.length) {
    xml.push('  <equality>');
    xml.push(...equalityLines);
    xml.push('  </equality>');
  }

  if (actuatorLines.length) {
    xml.push('  <actuator>');
    xml.push(...actuatorLines);
    xml.push('  </actuator>');
  }

  xml.push('</mujoco>');

  return {
    xml: `${xml.join('\n')}\n`,
    meshes,
    report: {
      modelName,
      bodyCount: solidBodies.length,
      treeJointCount: treeJointIds.size,
      loopEqualityConstraints,
      gearEqualityConstraints,
      actuatorCount: actuatorLines.length,
      contactExclusionCount: contactLines.length,
      totalMassKg,
    },
  };
}

/** Package MJCF XML (`<modelName>.xml`) and its binary STL meshes into one ZIP archive. */
export function exportMJCFArchive(
  document: CadDocument,
  bodies: readonly BodyMesh[],
  options: MjcfExportOptions = {},
): { bytes: Uint8Array; report: MjcfExportReport } {
  const { xml, meshes, report } = exportMJCF(document, bodies, options);
  const files: Record<string, Uint8Array> = { [`${report.modelName}.xml`]: strToU8(xml) };
  for (const [path, bytes] of Object.entries(meshes)) files[path] = bytes;
  return { bytes: zipSync(files, { level: 6 }), report };
}
