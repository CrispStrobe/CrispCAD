// SPDX-License-Identifier: BSD-3-Clause
// kernelCAD model scripts as documents: one editable CAD Script code body per converted assembly part.
// Used by the editor's import (`.kcad.ts`/`.kcad.js`), the MCP tool cad_import_kcad and the CLI, and by the
// model library's catalog insertion (which adds a provenance record).
import {programUsesLoftPairing,programUsesSmoothLoft} from './code-revision.js';
import {identityTransform,newId} from './document.js';
import type {CadDocument,SolidNode} from './document.js';
import type {CadJoint} from './physics.js';
import {sha256Hex} from './hash.js';
import {t} from './i18n.js';
import {importKernelCAD,kcadProgram,KCAD_IMPORT_LIMITS} from './kcad-import.js';
import {SHEET_METAL_DOCUMENT_VERSION,needsSheetMetalVersion} from './sheet-metal.js';
import {buildKernelCADFeatures} from './kcad-features.js';
import {EXACT_DRAFT_DOCUMENT_VERSION,needsExactDraftVersion} from './exact-feature.js';
import {documentUsesFeatureFaces,EXACT_EDGE_REFERENCE_DOCUMENT_VERSION,FACE_PROVENANCE_DOCUMENT_VERSION,usesFaceProvenance} from './exact-edge-references.js';
import type {ExactCommandHost} from './exact-commands.js';
import type {CodeProgram} from './code.js';
import type {KernelCADImport,KernelCADUse} from './kcad-import.js';
import {declaredRecord,DECLARED_LICENCE_DOCUMENT_VERSION} from './content-licence.js';
import {stripKcadTypes} from './kcad-strip-types.js';
import type {ModelProvenanceRecord} from './model-provenance.js';

const DEFAULT_COLOR='#76b7ce';
const hex=(color:string|undefined)=>{
 if(!color)return DEFAULT_COLOR;
 const short=/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(color);
 if(short)return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toLowerCase();
 return /^#[0-9a-f]{6}$/i.test(color)?color.toLowerCase():DEFAULT_COLOR;
};

/** A fragment with one code body per part. Its document version is the lowest that holds its programs and
 * records: 4 (code), 5 with provenance (56 when the script itself declares it), 42 with ruled lofts, 43 with smooth lofts, 46 with loft pairing. A
 * `header` (comment lines) is written at the top of every program. `built`: the parts of a script with exact
 * features, as buildKernelCADFeatures made them (their programs have their header already). */
export function kernelCADFragment(converted:KernelCADImport,title:string,options:{header?:string;provenance?:Omit<ModelProvenanceRecord,'id'>;built?:readonly KernelCADBuiltPart[]}={}):CadDocument{
 const recordId=newId(),nodes:Record<string,SolidNode>={},roots:string[]=[];
 if(converted.features&&!options.built)throw new Error(t('This kernelCAD script uses fillets, chamfers, shells or drafts, which need the exact kernel.'));
 let version=options.provenance?(options.provenance.asset.licence.review==='declared'?DECLARED_LICENCE_DOCUMENT_VERSION:5):4;
 const raise=(program:CodeProgram)=>{
  if(program.version===2)version=Math.max(version,42);
  if(programUsesSmoothLoft(program))version=Math.max(version,43);
  if(programUsesLoftPairing(program))version=Math.max(version,46);
 };
 const name=(part:string,count:number)=>count===1?title:`${title} · ${part}`;
 const partRoots=new Map<string,string>();
 for(const part of options.built??[]){
  // Exact features with edge references: document version 44.
  version=Math.max(version,EXACT_EDGE_REFERENCE_DOCUMENT_VERSION,...(Object.values(part.nodes).some(node=>node.kind==='exact-feature'&&usesFaceProvenance(node.edges))?[FACE_PROVENANCE_DOCUMENT_VERSION]:[]),...(Object.values(part.nodes).some(node=>node.kind==='exact-feature'&&needsExactDraftVersion(node))||documentUsesFeatureFaces({nodes:part.nodes})?[EXACT_DRAFT_DOCUMENT_VERSION]:[]),...(Object.values(part.nodes).some(node=>node.kind==='exact-feature'&&needsSheetMetalVersion(node))?[SHEET_METAL_DOCUMENT_VERSION]:[]));
  for(const [id,node] of Object.entries(part.nodes)){
   const top=id===part.root;
   const next={...node,...(top?{name:name(part.name,options.built!.length),color:hex(part.color)}:{}),...(options.provenance?{provenance:[recordId]}:{})} as SolidNode;
   if(next.kind==='code')raise(next.program);
   nodes[id]=next;
  }
  roots.push(part.root);
  partRoots.set(part.name,part.root);
 }
 for(const part of options.built?[]:converted.parts){
  const id=newId(),program=options.header?{...part.program,source:`${options.header}${part.program.source}`}:part.program;
  raise(program);
  nodes[id]={id,kind:'code',program,name:name(part.name,converted.parts.length),color:hex(part.color),transform:identityTransform(),...(options.provenance?{provenance:[recordId]}:{})} as SolidNode;
  roots.push(id);
  partRoots.set(part.name,id);
 }
 const joints:CadJoint[]=[];
 for(const j of converted.joints??[]){
  const bodyA=partRoots.get(j.partA),bodyB=partRoots.get(j.partB);
  if(!bodyA||!bodyB||bodyA===bodyB)continue;
  joints.push({id:newId(),kind:j.kind,bodyA,bodyB,anchorA:[...j.anchor],anchorB:[...j.anchor],axisA:[...j.axis],axisB:[...j.axis],...(j.limits?{limits:[...j.limits]}:{})});
 }
 if(joints.length)version=Math.max(version,joints.some(j=>j.kind==='slider'||j.kind==='pivot')?8:6);
 return {format:'brickwright-cad',id:newId(),version:version as CadDocument['version'],title,units:'mm',roots,nodes,
  ...(joints.length?{joints}:{}),
  ...(options.provenance?{provenance:{version:1 as const,records:[{id:recordId,...options.provenance}]}}:{})};
}

/** True for a file name the kernelCAD import reads. */
export const isKernelCADFileName=(name:string)=>/\.kcad\.(?:ts|js)$/i.test(name);

export type KernelCADBuiltPart=Awaited<ReturnType<typeof buildKernelCADFeatures>>[number];
export interface KernelCADFileImport {fragment:CadDocument;converted:KernelCADImport;sha256:string}
/** Convert a `.kcad.ts` (types are stripped first) or `.kcad.js` file. Any licence CrispCAD knows is
 * accepted except no-derivatives ones; non-commercial ones need `use.nonCommercial`. A licence that asks
 * for credit becomes a provenance record of the bodies, so exports carry it. Every program starts with comment lines naming the file, its
 * SHA-256, its content licence and the parameter values, so the provenance stays with the code.
 * With `exact`, fillets, chamfers and shells become exact features; the kernel is only asked when a script
 * uses one. Without it such scripts are refused. */
export async function importKernelCADFile(name:string,source:string,overrides:Record<string,number|string|boolean>={},use:KernelCADUse={},exact?:ExactCommandHost,signal?:AbortSignal):Promise<KernelCADFileImport>{
 if(typeof source!=='string')throw new Error(t('Expected source text'));
 const bytes=new TextEncoder().encode(source);
 if(bytes.length>KCAD_IMPORT_LIMITS.sourceBytes)throw new Error(t('kernelCAD source exceeds 64 KiB'));
 const script=/\.ts$/i.test(name)?stripKcadTypes(source):source;
 const converted=importKernelCAD(script,overrides,{...use,...(exact?{features:true}:{})}),sha256=await sha256Hex(bytes);
 const file=name.split(/[\\/]/).pop()!.replace(/[\u0000-\u001f]/g,' ').slice(0,200);
 const values=Object.keys(converted.parameters).length?JSON.stringify(converted.parameters).slice(0,1500):'{}';
 const header=`// Converted from the kernelCAD script ${file} (SHA-256 ${sha256})${converted.license?`; content licence ${converted.license}`:''}.\n// Evaluated snapshot at the parameters ${values}.\n`;
 const title=converted.title??converted.name??file.replace(/\.kcad\.(?:ts|js)$/i,'');
 let provenance:Omit<ModelProvenanceRecord,'id'>|undefined;
 if(converted.terms?.attribution){const {id:_,...record}=declaredRecord({title,author:converted.author,sourceUrl:converted.sourceUrl,licence:converted.terms},{bytes,format:'kcad'},'Converted from the kernelCAD script to CAD Script');provenance=record;}
 const built=converted.features?await buildKernelCADFeatures(converted.features,converted.featureParts!,expression=>{const program=kcadProgram(expression);return {...program,source:header+program.source};},exact!,46,signal,converted.labels):undefined;
 return {fragment:kernelCADFragment(converted,title,{header,...(built?{built}:{}),...(provenance?{provenance}:{})}),converted,sha256};
}
