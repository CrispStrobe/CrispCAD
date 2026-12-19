// SPDX-License-Identifier: BSD-3-Clause
// Every decision about exporting bodies made from recorded library sources (model-provenance.ts), in one
// place: which sources an export contains, which formats may carry them and how, and what the user must
// state first. The editor, MCP, the CLI and the command layer all ask `attributedExport`; none of them
// decides on its own. See docs/MODEL-ATTRIBUTION.md.
import {modelInputs,validateDocument} from './document.js';
import type {CadDocument} from './document.js';
import {t} from './i18n.js';
import type {ModelProvenanceRecord} from './model-provenance.js';
import {NonCommercialUseError,recordTerms} from './content-licence.js';
import type {ExportTerms} from './content-licence.js';

export type ExportFormat='stl'|'3mf'|'obj'|'urdf'|'mjcf'|'sdf'|'step'|'ldraw'|'dxf';
/** How a format carries recorded sources: `sidecar` beside the file, `embedded` in the package,
 * `comments` in the file. Every format has one, so no source is refused for its format. */
export type AttributionCarrier='sidecar'|'embedded'|'comments';
const CARRIERS:Readonly<Record<ExportFormat,AttributionCarrier>>={stl:'sidecar','3mf':'embedded',obj:'comments',urdf:'comments',mjcf:'comments',sdf:'comments',step:'comments',ldraw:'comments',dxf:'comments'};

export interface ExportPolicy {
 readonly format:ExportFormat;
 /** The printable roots exported (never references or holes). */
 readonly rootIds:readonly string[];
 /** The exported geometry contains recorded library sources. */
 readonly attributed:boolean;
 /** Those sources, operands and linked originals included. */
 readonly records:readonly ModelProvenanceRecord[];
 /** Every node that contributes geometry, with the records it names. */
 readonly nodes:readonly {readonly id:string;readonly provenanceIds:readonly string[]}[];
 readonly carrier:AttributionCarrier;
 /** The user must describe changes since insertion. */
 readonly notesRequired:boolean;
 /** What the licences ask for; `nonCommercial` sources need the user's confirmation at every export. */
 readonly terms:ExportTerms;
}
export const isPrintableRoot=(document:CadDocument,id:string)=>document.roots.includes(id)&&!document.nodes[id].reference&&document.nodes[id].role!=='hole';
/** Explicit notes of at most 4096 characters on one line. */
export const validModificationNotes=(notes:unknown):notes is string=>typeof notes==='string'&&!!notes.trim()&&notes.length<=4096&&!/[\u0000-\u001f]/.test(notes);

/** What exporting these roots (default: every printable one) in a format involves. Throws only for an invalid document. */
export function exportPolicy(input:CadDocument,format:ExportFormat,rootIds?:readonly string[]):ExportPolicy{
 const document=validateDocument(input),roots=(rootIds?.length?rootIds:document.roots).filter(id=>isPrintableRoot(document,id));
 const nodes:{id:string;provenanceIds:string[]}[]=[],seen=new Set<string>(),used=new Set<string>();
 // Before version 5 these fields are opaque extension data.
 if(document.version>=5){
  const visit=(id:string)=>{
   if(seen.has(id))return;seen.add(id);
   const node=document.nodes[id],provenanceIds=[...node.provenance??[]];
   nodes.push({id,provenanceIds});provenanceIds.forEach(ref=>used.add(ref));modelInputs(node).forEach(visit);
  };
  roots.forEach(visit);
 }
 const records=(document.version>=5?document.provenance?.records??[]:[]).filter(record=>used.has(record.id)),attributed=records.length>0,carrier=CARRIERS[format];
 return {format,rootIds:roots,attributed,records,nodes,carrier,terms:recordTerms(records),notesRequired:attributed&&(carrier==='sidecar'||carrier==='embedded')};
}
/** The gate every export passes: throws when non-commercial use is not confirmed or the notes are
 * missing; returns the policy to export by. */
export function attributedExport(document:CadDocument,format:ExportFormat,options:{rootIds?:readonly string[];modificationNotes?:unknown;/** The user confirmed that this export is for non-commercial use. */nonCommercial?:boolean}={}):ExportPolicy{
 const policy=exportPolicy(document,format,options.rootIds);
 if(policy.terms.nonCommercial.length&&!options.nonCommercial)throw new NonCommercialUseError(policy.terms.nonCommercial,'export');
 if(policy.notesRequired&&!validModificationNotes(options.modificationNotes))throw new Error(t('Describe changes since insertion accurately (modificationNotes), including when unchanged.'));
 return policy;
}

/** The credits of an export as plain lines, for formats that carry them as comments; empty without recorded sources. */
export function attributionLines(policy:ExportPolicy,changes='Exported from a CrispCAD model, possibly edited further.'):string[]{
 if(!policy.attributed)return [];
 return [...(policy.terms.nonCommercial.length?[`Non-commercial use only: ${policy.terms.nonCommercial.join(', ')}. Exported after the user confirmed non-commercial use.`]:[]),
  ...policy.records.flatMap(({asset,modificationNotes})=>[`Contains "${asset.title}" by ${asset.author} (${asset.sourceUrl}), licence ${asset.licence.spdx}.`,`Attribution: ${asset.licence.attribution}`,`Changes: ${modificationNotes} ${changes}`])].map(line=>line.replace(/\s+/g,' ').trim());
}
/** Part 21 allows comments between tokens, in the basic alphabet only: names are folded to ASCII, what has no
 * ASCII form is written as a code point, and the text cannot end the comment. */
const stepText=(line:string)=>line.replace(/ß/g,'ss').replace(/[“”„]/g,'"').replace(/[‘’]/g,"'").replace(/[–—]/g,'-').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7e]/gu,c=>`U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4,'0')}`).replace(/\*\//g,'* /');
/** The STEP file with the credits in comments after its first line. */
export function creditStep(step:string,policy:ExportPolicy):string{
 const lines=attributionLines(policy);if(!lines.length)return step;
 const head=/^\s*ISO-10303-21;/.exec(step);if(!head)throw new Error(t('The exact kernel returned an unexpected result.'));
 return `${head[0]}\n${lines.map(line=>`/* ${stepText(line)} */`).join('\n')}${step.slice(head[0].length)}`;
}
/** The OBJ file with the credits in comment lines at its top. */
export const creditObj=(obj:string,policy:ExportPolicy)=>attributionLines(policy).map(line=>`# ${line}\n`).join('')+obj;
