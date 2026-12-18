// SPDX-License-Identifier: BSD-3-Clause
import {attributedExport, attributionLines, validateDocument} from '@brickwright/cad-core';
import type {CadDocument} from '@brickwright/cad-core';
import {export3MF, exportOBJArchive, exportSTL, exportURDFArchive, exportAttributedSTL, exportAttributed3MF, exportMeshIssues} from '@brickwright/cad-geometry';
import type {GeometryResult} from '@brickwright/cad-geometry';

/** Evaluate and package one captured document. The host checks cancellation and
 * revision before/after every asynchronous boundary, including sidecar hashing.
 */
export async function prepareMeshExport(input: CadDocument, format: 'stl' | '3mf' | 'obj' | 'urdf', evaluate: (document: CadDocument) => Promise<GeometryResult>, checkCurrent: () => void, modificationNotes?: string, confirmed: {nonCommercial?: boolean} = {}) {
  const snapshot = validateDocument(input);
  // Which sources, which formats and which statements: decided in core for every host.
  const policy = attributedExport(snapshot, format, {modificationNotes, ...confirmed}), {attributed} = policy;
  checkCurrent();
  const result = await evaluate(snapshot);
  checkCurrent();
  // Same welded-topology criterion as inspection and printability (see exportMeshIssues).
  const meshIssues = exportMeshIssues(result.bodies);
  const title = snapshot.title.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '-').trim() || 'design';
  const name = `${attributed ? title.slice(0, 230) : title}.${format}`;
  if (format === 'obj') {
    // OBJ keeps colours in a companion MTL file; both travel in one ZIP.
    const bytes = exportOBJArchive(result.bodies, title, attributionLines(policy));
    checkCurrent();
    return {name: `${name}.zip`, bytes, mime: 'application/zip', meshIssues};
  }
  if (format === 'urdf') {
    // URDF packages the robot description (.urdf) and per-link binary STL meshes (metres) in one ZIP.
    const {bytes} = exportURDFArchive(snapshot, result.bodies, {name: title, credits: attributionLines(policy)});
    checkCurrent();
    return {name: `${name}.zip`, bytes, mime: 'application/zip', meshIssues};
  }
  if (attributed && format === '3mf') {
    // One package: the credits travel inside it.
    const {bytes} = await exportAttributed3MF(snapshot, result.bodies, policy, modificationNotes!);
    checkCurrent();
    return {name, bytes, mime: 'model/3mf', meshIssues};
  }
  const bytes = attributed ? await exportAttributedSTL(snapshot, result.bodies, name, modificationNotes!) : format === 'stl' ? exportSTL(result.bodies) : export3MF(result.bodies);
  checkCurrent();
  return {name: attributed ? `${name}.zip` : name, bytes, mime: attributed ? 'application/zip' : format === 'stl' ? 'model/stl' : 'model/3mf', meshIssues};
}
