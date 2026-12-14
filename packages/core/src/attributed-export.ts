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

export type ExportFormat='stl'|'3mf'|'obj'|'step'|'ldraw';
/** How a format carries recorded sources: `sidecar` beside the file, `embedded` in the package,
 * `comments` in the file; null: it cannot, so the export is refused. */
export type AttributionCarrier='sidecar'|'embedded'|'comments';
const CARRIERS:Readonly<Record<ExportFormat,AttributionCarrier|null>>={stl:'sidecar','3mf':'embedded',obj:null,step:null,ldraw:'comments'};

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
 readonly carrier:AttributionCarrier|null;
 /** The user must describe changes since insertion. */
 readonly notesRequired:boolean;
 /** What the licences ask for; `nonCommercial` sources need the user's confirmation at every export. */
 readonly terms:ExportTerms;
 /** Why this format is refused (translated), or undefined. */
 readonly refusal?:string;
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
 const refusal=!attributed||carrier?undefined:format==='step'?t('Recorded library sources export as STL or 3MF with attribution; exact STEP export is not available for them yet.')
  :t('Recorded library sources export as STL or 3MF with attribution. OBJ attribution export is not supported.');
 return {format,rootIds:roots,attributed,records,nodes,carrier,terms:recordTerms(records),notesRequired:attributed&&(carrier==='sidecar'||carrier==='embedded'),...(refusal?{refusal}:{})};
}
/** The gate every export passes: throws when the format cannot carry the recorded sources or the notes
 * are missing; returns the policy to export by. */
export function attributedExport(document:CadDocument,format:ExportFormat,options:{rootIds?:readonly string[];modificationNotes?:unknown;/** The user confirmed that this export is for non-commercial use. */nonCommercial?:boolean}={}):ExportPolicy{
 const policy=exportPolicy(document,format,options.rootIds);
 if(policy.refusal)throw new Error(policy.refusal);
 if(policy.terms.nonCommercial.length&&!options.nonCommercial)throw new NonCommercialUseError(policy.terms.nonCommercial,'export');
 if(policy.notesRequired&&!validModificationNotes(options.modificationNotes))throw new Error(t('Describe changes since insertion accurately (modificationNotes), including when unchanged.'));
 return policy;
}
