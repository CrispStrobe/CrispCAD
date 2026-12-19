// SPDX-License-Identifier: BSD-3-Clause
// Export CrispCAD mechanisms to SDFormat 1.9 (.sdf, Apache-2.0 specification) for Gazebo / Drake /
// multibody simulators:
// - Every solid root body becomes a `<link>` with world pose `0 0 0 0 0 0`, exact `<inertial>`
//   (mass in kg, CoM in m, 3x3 inertia tensor in kg*m^2 honoring P43b `massOverride`), `<visual>`
//   mesh (binary STL in metres), and `<collision>` honoring P43d `collisionMode` (`box`, `none`,
//   or mesh) + `<surface><friction>`.
// - Unlike URDF's tree-only limitation, SDFormat natively represents closed kinematic loops:
//   every `CadJoint` (`hinge` -> `revolute`, `slider` -> `prismatic`, `pivot` -> `ball`,
//   `fixed` -> `fixed`) is exported directly with `<parent>`, `<child>`, `<pose>`, `<axis>`,
//   travel limits, and P43c `<dynamics>` (`<spring_stiffness>`, `<damping>`, `<spring_reference>`).
import { defaultPartPhysics, localToWorldPoint, rotatePoint, t } from '@brickwright/cad-core';
import type { CadDocument, Vec3 } from '@brickwright/cad-core';
import { strToU8, zipSync } from 'fflate';
import { inspectBodies, massProperties } from './analysis/inspect.js';
import type { BodyMesh } from './kernel.js';

const MM_TO_M = 1e-3;
const G_TO_KG = 1e-3;
const KG_MM2_TO_KG_M2 = 1e-6;
const MIN_MASS_KG = 1e-9;
const MIN_INERTIA_KG_M2 = 1e-12;

export interface SdfExportOptions {
  /** Model name in `<model name="...">` and `<name>.sdf` inside the ZIP. */
  name?: string;
  /** Optional attribution comment lines written into the SDF header. */
  credits?: readonly string[];
  /** Mesh directory inside the ZIP (defaults to `meshes`). */
  meshDir?: string;
}

export interface SdfExportReport {
  readonly modelName: string;
  readonly linkCount: number;
  readonly jointCount: number;
  readonly totalMassKg: number;
}

export interface SdfExportResult {
  readonly sdf: string;
  readonly meshes: Record<string, Uint8Array>;
  readonly report: SdfExportReport;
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
  return `${fmt(((n >> 16) & 255) / 255)} ${fmt(((n >> 8) & 255) / 255)} ${fmt((n & 255) / 255)} 1`;
}

function normalizeVec(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 1e-12 ? [v[0] / len, v[1] / len, v[2] / len] : [0, 0, 1];
}

function linkStlMeters(body: BodyMesh): Uint8Array {
  const { positions: P, indices: I } = body;
  const triCount = Math.floor(I.length / 3);
  const buffer = new ArrayBuffer(84 + triCount * 50);
  const view = new DataView(buffer);
  const header = new TextEncoder().encode(`CrispCAD SDF mesh (m): ${body.name}`.slice(0, 79));
  new Uint8Array(buffer, 0, header.length).set(header);
  view.setUint32(80, triCount, true);
  let offset = 84;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
    const ax = P[a] * MM_TO_M, ay = P[a + 1] * MM_TO_M, az = P[a + 2] * MM_TO_M;
    const bx = P[b] * MM_TO_M, by = P[b + 1] * MM_TO_M, bz = P[b + 2] * MM_TO_M;
    const cx = P[c] * MM_TO_M, cy = P[c + 1] * MM_TO_M, cz = P[c + 2] * MM_TO_M;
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

/** Export a CrispCAD document and its evaluated meshes to SDFormat 1.9 (.sdf) + binary STL meshes. */
export function exportSDF(
  document: CadDocument,
  bodies: readonly BodyMesh[],
  options: SdfExportOptions = {},
): SdfExportResult {
  const solidBodies = bodies.filter(b => !b.reference && !b.hole && b.indices.length > 0);
  if (!solidBodies.length) throw new Error(t('There are no solid bodies to export'));

  const modelName = sanitizeIdentifier(options.name ?? document.title ?? 'crispcad_model', 'crispcad_model');
  const meshDir = (options.meshDir ?? 'meshes').replace(/^\/+|\/+$/g, '') || 'meshes';
  const bodyById = new Map(solidBodies.map(b => [b.id, b]));
  const usedLinkNames = new Set<string>();
  const linkNameById = new Map<string, string>();
  for (const b of solidBodies) {
    linkNameById.set(b.id, uniqueName(sanitizeIdentifier(b.name, `link_${b.id.slice(0, 6)}`), usedLinkNames));
  }

  const inspections = inspectBodies(solidBodies);
  const inspectionById = new Map(inspections.map(i => [i.id, i]));
  const defaultDensity = defaultPartPhysics().densityKgM3;
  const meshes: Record<string, Uint8Array> = {};
  let totalMassKg = 0;

  const xml: string[] = ['<?xml version="1.0" encoding="utf-8"?>'];
  xml.push('<!-- Generated by CrispCAD (SDFormat 1.9) -->');
  for (const line of options.credits ?? []) xml.push(`<!-- ${line.replace(/--/g, '- -')} -->`);
  xml.push('<sdf version="1.9">');
  xml.push(`  <model name="${xmlEscape(modelName)}">`);

  for (const body of solidBodies) {
    const linkName = linkNameById.get(body.id)!;
    const node = document.nodes[body.id];
    const meshFile = `${meshDir}/${linkName}.stl`;
    meshes[meshFile] = linkStlMeters(body);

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
    const comM: [number, number, number] = comWorldMm
      ? [comWorldMm[0] * MM_TO_M, comWorldMm[1] * MM_TO_M, comWorldMm[2] * MM_TO_M]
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

    const friction = node?.physics?.friction ?? defaultPartPhysics().friction;
    const collisionMode = node?.physics?.collisionMode ?? 'compound';
    const rgba = rgbaOf(body.color);

    xml.push(`    <link name="${xmlEscape(linkName)}">`);
    xml.push('      <pose>0 0 0 0 0 0</pose>');
    xml.push('      <inertial>');
    xml.push(`        <pose>${fmtVec(comM)} 0 0 0</pose>`);
    xml.push(`        <mass>${fmt(massKg)}</mass>`);
    xml.push('        <inertia>');
    xml.push(`          <ixx>${fmt(ixx)}</ixx><ixy>${fmt(ixy)}</ixy><ixz>${fmt(ixz)}</ixz>`);
    xml.push(`          <iyy>${fmt(iyy)}</iyy><iyz>${fmt(iyz)}</iyz><izz>${fmt(izz)}</izz>`);
    xml.push('        </inertia>');
    xml.push('      </inertial>');
    xml.push(`      <visual name="${xmlEscape(linkName)}_visual">`);
    xml.push(`        <geometry><mesh><uri>${xmlEscape(meshFile)}</uri></mesh></geometry>`);
    xml.push(`        <material><ambient>${rgba}</ambient><diffuse>${rgba}</diffuse></material>`);
    xml.push('      </visual>');
    if (collisionMode === 'box') {
      const cx = (body.bounds.min[0] + body.bounds.max[0]) * 0.5 * MM_TO_M;
      const cy = (body.bounds.min[1] + body.bounds.max[1]) * 0.5 * MM_TO_M;
      const cz = (body.bounds.min[2] + body.bounds.max[2]) * 0.5 * MM_TO_M;
      const sx = Math.max(1e-6, (body.bounds.max[0] - body.bounds.min[0]) * MM_TO_M);
      const sy = Math.max(1e-6, (body.bounds.max[1] - body.bounds.min[1]) * MM_TO_M);
      const sz = Math.max(1e-6, (body.bounds.max[2] - body.bounds.min[2]) * MM_TO_M);
      xml.push(`      <collision name="${xmlEscape(linkName)}_collision">`);
      xml.push(`        <pose>${fmtVec([cx, cy, cz])} 0 0 0</pose>`);
      xml.push(`        <geometry><box><size>${fmtVec([sx, sy, sz])}</size></box></geometry>`);
      xml.push(`        <surface><friction><ode><mu>${fmt(friction)}</mu><mu2>${fmt(friction)}</mu2></ode></friction></surface>`);
      xml.push('      </collision>');
    } else if (collisionMode !== 'none') {
      xml.push(`      <collision name="${xmlEscape(linkName)}_collision">`);
      xml.push(`        <geometry><mesh><uri>${xmlEscape(meshFile)}</uri></mesh></geometry>`);
      xml.push(`        <surface><friction><ode><mu>${fmt(friction)}</mu><mu2>${fmt(friction)}</mu2></ode></friction></surface>`);
      xml.push('      </collision>');
    }
    xml.push('    </link>');

    if (node?.physics?.motion === 'static') {
      xml.push(`    <joint name="${xmlEscape(linkName)}_world_fixed" type="fixed">`);
      xml.push('      <parent>world</parent>');
      xml.push(`      <child>${xmlEscape(linkName)}</child>`);
      xml.push('    </joint>');
    }
  }

  const validJoints = (document.joints ?? []).filter(j => bodyById.has(j.bodyA) && bodyById.has(j.bodyB));
  const usedJointNames = new Set<string>();
  for (const j of validJoints) {
    const parentName = linkNameById.get(j.bodyA)!;
    const childName = linkNameById.get(j.bodyB)!;
    const jName = uniqueName(sanitizeIdentifier(j.control?.port ? `joint_${j.control.port}` : `${j.kind}_${parentName}_${childName}`, `joint_${j.id.slice(0, 6)}`), usedJointNames);
    const sdfType = j.kind === 'hinge' ? 'revolute' : j.kind === 'slider' ? 'prismatic' : j.kind === 'pivot' ? 'ball' : 'fixed';
    const nodeA = document.nodes[j.bodyA];
    const anchorMm = nodeA ? localToWorldPoint(j.anchorA, nodeA.transform) : j.anchorA;
    const anchorM: [number, number, number] = [anchorMm[0] * MM_TO_M, anchorMm[1] * MM_TO_M, anchorMm[2] * MM_TO_M];
    const axisWorld = normalizeVec(nodeA ? rotatePoint(j.axisA, nodeA.transform.rotation) : j.axisA);

    xml.push(`    <joint name="${xmlEscape(jName)}" type="${sdfType}">`);
    xml.push(`      <pose>${fmtVec(anchorM)} 0 0 0</pose>`);
    xml.push(`      <parent>${xmlEscape(parentName)}</parent>`);
    xml.push(`      <child>${xmlEscape(childName)}</child>`);
    if (sdfType === 'revolute' || sdfType === 'prismatic') {
      xml.push('      <axis>');
      xml.push(`        <xyz>${fmtVec(axisWorld)}</xyz>`);
      if (j.limits) {
        const scale = j.kind === 'slider' ? MM_TO_M : 1;
        xml.push('        <limit>');
        xml.push(`          <lower>${fmt(j.limits[0] * scale)}</lower>`);
        xml.push(`          <upper>${fmt(j.limits[1] * scale)}</upper>`);
        if (j.drive) xml.push(`          <effort>${fmt(j.drive.maxEffort)}</effort>`);
        xml.push('        </limit>');
      }
      if (j.spring) {
        xml.push('        <dynamics>');
        if (j.spring.damping > 0) xml.push(`          <damping>${fmt(j.spring.damping)}</damping>`);
        if (j.spring.stiffness > 0) xml.push(`          <spring_stiffness>${fmt(j.spring.stiffness)}</spring_stiffness>`);
        if (j.spring.rest !== undefined) {
          const rest = j.kind === 'slider' ? j.spring.rest * MM_TO_M : j.spring.rest;
          xml.push(`          <spring_reference>${fmt(rest)}</spring_reference>`);
        }
        xml.push('        </dynamics>');
      }
      xml.push('      </axis>');
    }
    xml.push('    </joint>');
  }

  xml.push('  </model>');
  xml.push('</sdf>');

  return {
    sdf: `${xml.join('\n')}\n`,
    meshes,
    report: {
      modelName,
      linkCount: solidBodies.length,
      jointCount: validJoints.length,
      totalMassKg,
    },
  };
}

/** Package SDFormat 1.9 XML (`<modelName>.sdf`) and binary STL meshes into one ZIP archive. */
export function exportSDFArchive(
  document: CadDocument,
  bodies: readonly BodyMesh[],
  options: SdfExportOptions = {},
): { bytes: Uint8Array; report: SdfExportReport } {
  const { sdf, meshes, report } = exportSDF(document, bodies, options);
  const files: Record<string, Uint8Array> = { [`${report.modelName}.sdf`]: strToU8(sdf) };
  for (const [path, bytes] of Object.entries(meshes)) files[path] = bytes;
  return { bytes: zipSync(files, { level: 6 }), report };
}
