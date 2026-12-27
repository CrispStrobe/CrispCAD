// SPDX-License-Identifier: BSD-3-Clause
import {createModelAttributionSidecar, modelAttributionText, recordedSources, t} from '@brickwright/cad-core';
import type {CadDocument, ExportPolicy, ModelAttributionSidecar} from '@brickwright/cad-core';
import { strToU8, zipSync } from 'fflate';
import type { BodyMesh } from './kernel.js';
/** Binary STL, world-space millimetres. Normals are calculated from winding. */
export function exportSTL(bodies: readonly BodyMesh[]): Uint8Array {
  bodies = bodies.filter(body=>!body.reference&&!body.hole);
  const triangles = bodies.reduce((s, b) => s + b.indices.length / 3, 0);
  if (!triangles) throw new Error(t('The design has no solid triangles to export'));
  const bytes = new Uint8Array(84 + triangles * 50); const view = new DataView(bytes.buffer);
  // Pre-rename header kept on purpose: library and example STLs are hash-verified byte for byte.
  bytes.set(new TextEncoder().encode('Brickwright CAD | millimetres')); view.setUint32(80, triangles, true);
  let offset = 84;
  for (const b of bodies) for (let t = 0; t < b.indices.length; t += 3) {
    const p = [0, 1, 2].map(k => Array.from(b.positions.subarray(b.indices[t + k] * 3, b.indices[t + k] * 3 + 3)));
    const a = p[1].map((x, i) => x - p[0][i]); const c = p[2].map((x, i) => x - p[0][i]);
    const n = [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]]; const len = Math.hypot(...n) || 1;
    [...n.map(x => x / len), ...p.flat()].forEach((v, i) => view.setFloat32(offset + i * 4, v, true)); offset += 50;
  } return bytes;
}
/** Reads a binary or ASCII STL as a triangle soup. `reoriented` counts the closed shells turned to
 * face the right way for their nesting (see `orientShells`). */
export function importSTL(bytes: Uint8Array): { positions: number[]; indices: number[]; reoriented?: number } {
  const positions=readStlPositions(bytes);
  const reoriented = orientShells(positions);
  return { positions, indices: Array.from({ length: positions.length / 3 }, (_, i) => i), ...(reoriented ? { reoriented } : {}) };
}

/** Inspect the source winding without the project importer's shell correction.
 * A stored facet normal is metadata. It may disagree even on a closed mesh. */
export function readSTLForRepair(bytes:Uint8Array){
  const normals:number[][]=[];
  const positions=readStlPositions(bytes,normals);
  let opposed=0,missing=0;
  for(let i=0;i<positions.length;i+=9){
    const n=normals[i/9];
    if(!n||!n.every(Number.isFinite)||!Math.hypot(...n)){missing++;continue;}
    const [x,y,z,a,b,c,d,e,f]=positions.slice(i,i+9);
    const nx=(b-y)*(f-z)-(c-z)*(e-y),ny=(c-z)*(d-x)-(a-x)*(f-z),nz=(a-x)*(e-y)-(b-y)*(d-x);
    if(nx*n[0]+ny*n[1]+nz*n[2]<0)opposed++;
  }
  return {positions,indices:Array.from({length:positions.length/3},(_,i)=>i),storedNormals:{opposed,missing}};
}

function readStlPositions(bytes:Uint8Array,normals?:number[][]){
  if (bytes.byteLength > 16 * 1024 * 1024) throw new Error(t('STL exceeds 16 MiB'));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); const positions: number[] = [];
  const count = bytes.length >= 84 ? view.getUint32(80, true) : 0;
  if (count && bytes.length === 84 + count * 50) {
    if(normals)for(let i=0;i<count;i++)normals.push([0,4,8].map(j=>view.getFloat32(84+i*50+j,true)));
    for (let t = 0; t < count; t++) for (let j = 0; j < 9; j++) positions.push(view.getFloat32(84 + t * 50 + 12 + j * 4, true));
  } else {
    const text = new TextDecoder().decode(bytes);
    if (!/^\s*solid\b/i.test(text) || !/endsolid/i.test(text)) throw new Error(t('Not a valid binary or ASCII STL'));
    if(normals)for(const match of text.matchAll(/\bfacet\b([^\r\n]*)/gi)){
      const n=/^\s*normal\s+(\S+)\s+(\S+)\s+(\S+)/i.exec(match[1]);
      normals.push(n?n.slice(1).map(Number):[]);
    }
    const vertices = [...text.matchAll(/\bvertex\s+([^\s]+)\s+([^\s]+)\s+([^\s]+)/gi)];
    for (const v of vertices) positions.push(Number(v[1]), Number(v[2]), Number(v[3]));
  }
  if (positions.length < 36 || positions.length % 9 || positions.length > 750000 || positions.some(x => !Number.isFinite(x) || Math.abs(x) > 1e6)) throw new Error(t('STL has invalid or excessive triangle data'));
  return positions;
}

/**
 * Orients the closed shells of an STL triangle soup by nesting (even-odd): a shell inside an even
 * number of others faces outward, one inside an odd number faces inward (a sealed void). Some
 * exporters write every shell facing outward, which would make a void count as extra solid. Shells
 * that are not closed are left alone. Flips triangles in place; returns how many shells it turned.
 * (kernelCAD's sealed-void import, upstream 606ce6f06, keeps inward shells as voids; this also
 * repairs the outward-written case.)
 */
export function orientShells(positions: number[]): number {
  const triangles = positions.length / 9, key = (v: number) => `${positions[3 * v]},${positions[3 * v + 1]},${positions[3 * v + 2]}`;
  const ids = new Map<string, number>(), vertex = (v: number) => { const k = key(v); let id = ids.get(k); if (id === undefined) { id = ids.size; ids.set(k, id); } return id; };
  const corners = Array.from({ length: triangles }, (_, tri) => [vertex(3 * tri), vertex(3 * tri + 1), vertex(3 * tri + 2)]);
  // Shells: triangles joined through shared vertices.
  const parent = Array.from({ length: ids.size }, (_, i) => i), root = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (const [a, b, c] of corners) { parent[root(b)] = root(a); parent[root(c)] = root(a); }
  const shells = new Map<number, number[]>();
  corners.forEach(([a], tri) => { const r = root(a); const list = shells.get(r); if (list) list.push(tri); else shells.set(r, [tri]); });
  if (shells.size < 2) return 0;
  const point = (tri: number, k: number): [number, number, number] => [positions[9 * tri + 3 * k], positions[9 * tri + 3 * k + 1], positions[9 * tri + 3 * k + 2]];
  const closed = (tris: number[]) => { const edges = new Map<string, number>(); for (const tri of tris) for (let k = 0; k < 3; k++) { const a = corners[tri][k], b = corners[tri][(k + 1) % 3], e = a < b ? `${a}|${b}` : `${b}|${a}`; edges.set(e, (edges.get(e) ?? 0) + 1); } return [...edges.values()].every(n => n === 2); };
  const volume = (tris: number[]) => { let v = 0; for (const tri of tris) { const [a, b, c] = [0, 1, 2].map(k => point(tri, k)); v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); } return v / 6; };
  // Ray parity from a point along a direction no axis-aligned model lines up with.
  const dir: [number, number, number] = [0.8017837, 0.5345225, 0.2672612];
  const inside = (p: [number, number, number], tris: number[]) => {
    let crossings = 0;
    for (const tri of tris) {
      const [a, b, c] = [0, 1, 2].map(k => point(tri, k)), e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const h = [dir[1] * e2[2] - dir[2] * e2[1], dir[2] * e2[0] - dir[0] * e2[2], dir[0] * e2[1] - dir[1] * e2[0]], det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
      if (Math.abs(det) < 1e-12) continue;
      const s = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det;
      if (u < 0 || u > 1) continue;
      const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], v = (dir[0] * q[0] + dir[1] * q[1] + dir[2] * q[2]) / det;
      if (v < 0 || u + v > 1) continue;
      if ((e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det > 1e-9) crossings++;
    }
    return crossings % 2 === 1;
  };
  const list = [...shells.values()].filter(closed);
  let turned = 0;
  for (const tris of list) {
    const p = point(tris[0], 0), depth = list.filter(other => other !== tris && inside(p, other)).length;
    if ((volume(tris) > 0) === (depth % 2 === 0)) continue;
    for (const tri of tris) for (let c = 0; c < 3; c++) { const i = 9 * tri + 3 + c, j = 9 * tri + 6 + c; [positions[i], positions[j]] = [positions[j], positions[i]]; }
    turned++;
  }
  return turned;
}
const escape = (s: string) => s.replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);
/** #RRGGBB, upper case as 3MF writes sRGB colours; anything else is light grey. */
const colorOf = (color: string) => /^#[0-9a-f]{6}$/i.test(color) ? color.toUpperCase() : '#CCCCCC';
/** The 3D model part; `metadata` are core-specification metadata elements, written before the resources. */
function modelPart(bodies: readonly BodyMesh[], metadata: readonly (readonly [string, string])[] = []): Uint8Array {
  // Empty boolean results have no printable object in the 3MF core format.
  bodies = bodies.filter(body => !body.reference&&!body.hole && body.indices.length > 0);
  if (!bodies.some(b => b.indices.length)) throw new Error(t('The design has no solid triangles to export'));
  // Each body's colour as a core-spec base material (one per distinct colour), so slicers keep per-part colours; a face with a
  // colour of its own names it on its triangles.
  const colors = [...new Set(bodies.flatMap(b => [colorOf(b.color), ...new Set((b.faceColors ?? []).flatMap(c => c ? [colorOf(c)] : []))]))];
  const paint = (b: BodyMesh, n: number) => { const c = b.faceColors?.[n]; return c ? ` pid="1" p1="${colors.indexOf(colorOf(c))}"` : ''; };
  const materials = `<basematerials id="1">${colors.map(c => `<base name="${c}" displaycolor="${c}"/>`).join('')}</basematerials>`;
  const objects = materials + bodies.map((b, i) => `<object id="${i + 2}" type="model" name="${escape(b.name)}" pid="1" pindex="${colors.indexOf(colorOf(b.color))}"><mesh><vertices>${Array.from({ length: b.positions.length / 3 }, (_, n) => `<vertex x="${b.positions[n * 3]}" y="${b.positions[n * 3 + 1]}" z="${b.positions[n * 3 + 2]}"/>`).join('')}</vertices><triangles>${Array.from({ length: b.indices.length / 3 }, (_, n) => `<triangle v1="${b.indices[n * 3]}" v2="${b.indices[n * 3 + 1]}" v3="${b.indices[n * 3 + 2]}"${paint(b, n)}/>`).join('')}</triangles></mesh></object>`).join('');
  const model = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">${metadata.map(([name, value]) => `<metadata name="${name}">${escape(value)}</metadata>`).join('')}<resources>${objects}</resources><build>${bodies.map((_, i) => `<item objectid="${i + 2}"/>`).join('')}</build></model>`;
  return strToU8(model);
}
const XML = '<?xml version="1.0"?>', RELATIONSHIPS = 'http://schemas.openxmlformats.org/package/2006/relationships';
/** The OPC package: content types, the root relationship, the model part and any further parts. */
function package3MF(model: Uint8Array, contentTypes = '', parts: Record<string, Uint8Array> = {}): Uint8Array {
  return zipSync({ '[Content_Types].xml': strToU8(`${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>${contentTypes}</Types>`), '_rels/.rels': strToU8(`${XML}<Relationships xmlns="${RELATIONSHIPS}"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`), '3D/3dmodel.model': model, ...parts });
}
export function export3MF(bodies: readonly BodyMesh[]): Uint8Array { return package3MF(modelPart(bodies)); }

/** 3MF package parts that hold the recorded sources (docs/MODEL-ATTRIBUTION.md). */
export const ATTRIBUTION_3MF_PARTS = Object.freeze({ credits: 'Metadata/credits.txt', manifest: 'Metadata/attribution.json' });
/** One 3MF with its recorded sources inside: a readable credits text and the attribution manifest as
 * package parts, related to the model part as "must preserve" so editors keep them, and the core
 * metadata Title, Copyright and LicenseTerms. `policy` comes from core's `attributedExport`; `bodies`
 * are its roots, evaluated from this document. */
export async function exportAttributed3MF(document: CadDocument, bodies: readonly BodyMesh[], policy: ExportPolicy, modificationNotes: string): Promise<{ bytes: Uint8Array; sidecar: ModelAttributionSidecar }> {
  const authors = [...new Set(policy.records.map(r => r.asset.author))].join('; '), licences = [...new Set(policy.records.map(r => r.asset.licence.spdx))].join(', ');
  const model = modelPart(bodies, [['Title', document.title], ['Application', 'CrispCAD'], ['Copyright', `Contains sources by: ${authors}`],
    ['LicenseTerms', `Contains sources under ${licences}. Full credits, licences and changes: ${ATTRIBUTION_3MF_PARTS.credits} in this package.`]]);
  const sidecar = await createModelAttributionSidecar(document, { filename: '3dmodel.model', format: '3mf', bytes: model, modificationNotes, rootIds: policy.rootIds });
  // Object ids as modelPart numbers them.
  sidecar.objects = bodies.filter(b => !b.reference && !b.hole && b.indices.length > 0).map((b, i) => ({ object: i + 2, provenanceIds: recordedSources(document, [b.id]).map(r => r.id) }));
  const preserve = `${RELATIONSHIPS}/mustpreserve`, { credits, manifest } = ATTRIBUTION_3MF_PARTS;
  const bytes = package3MF(model, '<Default Extension="txt" ContentType="text/plain"/><Default Extension="json" ContentType="application/json"/>', {
    '3D/_rels/3dmodel.model.rels': strToU8(`${XML}<Relationships xmlns="${RELATIONSHIPS}"><Relationship Target="/${credits}" Id="credits" Type="${preserve}"/><Relationship Target="/${manifest}" Id="attribution" Type="${preserve}"/></Relationships>`),
    [credits]: strToU8(modelAttributionText(sidecar)), [manifest]: strToU8(JSON.stringify(sidecar, null, 2)) });
  if (bytes.byteLength > 64 * 1024 * 1024) throw new Error(t('The 3MF with its attribution exceeds 64 MiB; no export was delivered.'));
  return { bytes, sidecar };
}

/** Package the caller's same-snapshot STL and recorded attribution as one download.
 * The caller must supply all printable bodies evaluated from this document.
 */
export async function exportAttributedSTL(document: CadDocument, bodies: readonly BodyMesh[], filename: string, modificationNotes: string): Promise<Uint8Array> {
  const bytes = exportSTL(bodies);
  const sidecar = await createModelAttributionSidecar(document, {filename, format: 'stl', bytes, modificationNotes});
  const attribution = strToU8(JSON.stringify(sidecar, null, 2));
  // Match the standalone native single-file limit, before and after compression.
  if (bytes.byteLength + attribution.byteLength > 64 * 1024 * 1024) throw new Error(t('STL and attribution exceed 64 MiB; no export was delivered.'));
  const archive = zipSync({[filename]: bytes, [`${filename}.attribution.json`]: attribution});
  if (archive.byteLength > 64 * 1024 * 1024) throw new Error(t('STL and attribution exceed 64 MiB; no export was delivered.'));
  return archive;
}
