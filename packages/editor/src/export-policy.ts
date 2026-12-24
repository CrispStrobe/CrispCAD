// SPDX-License-Identifier: BSD-3-Clause
import {attributedExport, attributionLines, faceLooks, validateDocument} from '@brickwright/cad-core';
import type {CadDocument, ExactCommandHost} from '@brickwright/cad-core';
import {withFaceColours, export3MF, exportOBJArchive, exportSTL, exportURDFArchive, exportMJCFArchive, exportSDFArchive, exportAttributedSTL, exportAttributed3MF, exportMeshIssues} from '@brickwright/cad-geometry';
import type {GeometryResult} from '@brickwright/cad-geometry';

/** Evaluate and package one captured document. The host checks cancellation and
 * revision before/after every asynchronous boundary, including sidecar hashing.
 */
export async function prepareMeshExport(input: CadDocument, format: 'stl' | '3mf' | 'obj' | 'urdf' | 'mjcf' | 'sdf', evaluate: (document: CadDocument) => Promise<GeometryResult>, checkCurrent: () => void, modificationNotes?: string, confirmed: {nonCommercial?: boolean} = {}, exact?: ExactCommandHost) {
  const snapshot = validateDocument(input);
  // Which sources, which formats and which statements: decided in core for every host.
  const policy = attributedExport(snapshot, format, {modificationNotes, ...confirmed}), {attributed} = policy;
  checkCurrent();
  const result = await evaluate(snapshot);
  checkCurrent();
  // Colours of single faces: only 3MF can hold them.
  const {bodies: painted, plain} = format === '3mf' ? await withFaceColours(snapshot, result.bodies, exact) : {bodies: result.bodies, plain: Object.keys(snapshot.nodes).length && format === 'obj' ? result.bodies.filter(b => !b.reference && [...faceLooks(snapshot, b.id).values()].some(look => look.color)).map(b => b.name) : []};
  checkCurrent();
  // Same welded-topology criterion as inspection and printability (see exportMeshIssues).
  const meshIssues = exportMeshIssues(result.bodies);
  const title = snapshot.title.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '-').trim() || 'design';
  const name = `${attributed ? title.slice(0, 230) : title}.${format}`;
  if (format === 'obj') {
    // OBJ keeps colours in a companion MTL file; both travel in one ZIP.
    const bytes = exportOBJArchive(result.bodies, title, attributionLines(policy));
    checkCurrent();
    return {name: `${name}.zip`, bytes, mime: 'application/zip', meshIssues, plain};
  }
  if (format === 'urdf') {
    // URDF packages the robot description (.urdf) and per-link binary STL meshes (metres) in one ZIP.
    const {bytes} = exportURDFArchive(snapshot, result.bodies, {name: title, credits: attributionLines(policy)});
    checkCurrent();
    return {name: `${name}.zip`, bytes, mime: 'application/zip', meshIssues, plain};
  }
  if (format === 'mjcf') {
    // MJCF packages the MuJoCo XML (.xml) with closed-loop equalities and per-body STL meshes (metres) in one ZIP.
    const {bytes} = exportMJCFArchive(snapshot, result.bodies, {name: title, credits: attributionLines(policy)});
    checkCurrent();
    return {name: `${name}.zip`, bytes, mime: 'application/zip', meshIssues, plain};
  }
  if (format === 'sdf') {
    // SDFormat 1.9 packages the SDF XML (.sdf) with closed loops and per-link STL meshes (metres) in one ZIP.
    const {bytes} = exportSDFArchive(snapshot, result.bodies, {name: title, credits: attributionLines(policy)});
    checkCurrent();
    return {name: `${name}.zip`, bytes, mime: 'application/zip', meshIssues, plain};
  }
  if (attributed && format === '3mf') {
    // One package: the credits travel inside it.
    const {bytes} = await exportAttributed3MF(snapshot, painted, policy, modificationNotes!);
    checkCurrent();
    return {name, bytes, mime: 'model/3mf', meshIssues, plain};
  }
  const bytes = attributed ? await exportAttributedSTL(snapshot, result.bodies, name, modificationNotes!) : format === 'stl' ? exportSTL(result.bodies) : export3MF(painted);
  checkCurrent();
  return {name: attributed ? `${name}.zip` : name, bytes, mime: attributed ? 'application/zip' : format === 'stl' ? 'model/stl' : 'model/3mf', meshIssues, plain};
}
