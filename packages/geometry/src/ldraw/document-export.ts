// SPDX-License-Identifier: BSD-3-Clause
// Bodies of a CrispCAD model as one LDraw part file (dat.ts): which bodies go in, and the credit
// lines for what they were made from.
import {attributedExport,t} from '@brickwright/cad-core';
import type {CadDocument,LdrawExportRequest} from '@brickwright/cad-core';
import type {BodyMesh} from '../kernel.js';
import {exportLdrawPart} from './dat.js';
import type {LdrawExportFile} from './dat.js';
import {LdrawError} from './parse.js';

/** The evaluated bodies (`ids`, or every solid body) as a .dat; references and holes are never exported. */
export function exportDocumentLdraw(document:CadDocument,bodies:readonly BodyMesh[],ids:readonly string[],request:LdrawExportRequest={}):LdrawExportFile{
 const chosen=ids.length?bodies.filter(b=>ids.includes(b.id)):bodies.filter(b=>!b.reference&&!b.hole),helper=chosen.find(b=>b.reference||b.hole);
 if(helper)throw new LdrawError(t`${helper.name} is a reference body or a hole and cannot be exported as an LDraw part.`);
 // The shared export gate (docs/MODEL-ATTRIBUTION.md): this format carries recorded sources as comment lines.
 const credits=attributedExport(document,'ldraw',{rootIds:chosen.map(b=>b.id),nonCommercial:request.nonCommercial}).records.flatMap(({asset,modificationNotes})=>[
  `Contains "${asset.title}" by ${asset.author} (${asset.sourceUrl}), licence ${asset.licence.spdx}.`,`Attribution: ${asset.licence.attribution}`,`Changes: ${modificationNotes} Exported from a CrispCAD model, possibly edited further.`]);
 const title=request.title??(chosen.length===1?chosen[0].name:document.title),{keepOrigin,nonCommercial:_,...rest}=request;
 return exportLdrawPart(chosen,{...rest,title,...(keepOrigin?{origin:'keep' as const}:{}),credits});
}
