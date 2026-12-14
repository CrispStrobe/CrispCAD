// SPDX-License-Identifier: BSD-3-Clause
// kernelCAD model scripts as documents: one editable CAD Script code body per converted assembly part.
// Used by the editor's import (`.kcad.ts`/`.kcad.js`), the MCP tool cad_import_kcad and the CLI, and by the
// model library's catalog insertion (which adds a provenance record).
import {programUsesLoftPairing,programUsesSmoothLoft} from './code-revision.js';
import {identityTransform,newId} from './document.js';
import type {CadDocument,SolidNode} from './document.js';
import {sha256Hex} from './hash.js';
import {t} from './i18n.js';
import {importKernelCAD,KCAD_IMPORT_LIMITS} from './kcad-import.js';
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
 * `header` (comment lines) is written at the top of every program. */
export function kernelCADFragment(converted:KernelCADImport,title:string,options:{header?:string;provenance?:Omit<ModelProvenanceRecord,'id'>}={}):CadDocument{
 const recordId=newId(),nodes:Record<string,SolidNode>={},roots:string[]=[];
 let version=options.provenance?(options.provenance.asset.licence.review==='declared'?DECLARED_LICENCE_DOCUMENT_VERSION:5):4;
 for(const part of converted.parts){
  const id=newId(),program=options.header?{...part.program,source:`${options.header}${part.program.source}`}:part.program;
  if(program.version===2)version=Math.max(version,42);
  if(programUsesSmoothLoft(program))version=Math.max(version,43);
  if(programUsesLoftPairing(program))version=Math.max(version,46);
  nodes[id]={id,kind:'code',program,name:converted.parts.length===1?title:`${title} · ${part.name}`,color:hex(part.color),transform:identityTransform(),...(options.provenance?{provenance:[recordId]}:{})} as SolidNode;
  roots.push(id);
 }
 return {format:'brickwright-cad',id:newId(),version:version as CadDocument['version'],title,units:'mm',roots,nodes,
  ...(options.provenance?{provenance:{version:1 as const,records:[{id:recordId,...options.provenance}]}}:{})};
}

/** True for a file name the kernelCAD import reads. */
export const isKernelCADFileName=(name:string)=>/\.kcad\.(?:ts|js)$/i.test(name);

export interface KernelCADFileImport {fragment:CadDocument;converted:KernelCADImport;sha256:string}
/** Convert a `.kcad.ts` (types are stripped first) or `.kcad.js` file. Any licence CrispCAD knows is
 * accepted except no-derivatives ones; non-commercial ones need `use.nonCommercial`. A licence that asks
 * for credit becomes a provenance record of the bodies, so exports carry it. Every program starts with comment lines naming the file, its
 * SHA-256, its content licence and the parameter values, so the provenance stays with the code. */
export async function importKernelCADFile(name:string,source:string,overrides:Record<string,number|string|boolean>={},use:KernelCADUse={}):Promise<KernelCADFileImport>{
 if(typeof source!=='string')throw new Error(t('Expected source text'));
 const bytes=new TextEncoder().encode(source);
 if(bytes.length>KCAD_IMPORT_LIMITS.sourceBytes)throw new Error(t('kernelCAD source exceeds 64 KiB'));
 const script=/\.ts$/i.test(name)?stripKcadTypes(source):source;
 const converted=importKernelCAD(script,overrides,use),sha256=await sha256Hex(bytes);
 const file=name.split(/[\\/]/).pop()!.replace(/[\u0000-\u001f]/g,' ').slice(0,200);
 const values=Object.keys(converted.parameters).length?JSON.stringify(converted.parameters).slice(0,1500):'{}';
 const header=`// Converted from the kernelCAD script ${file} (SHA-256 ${sha256})${converted.license?`; content licence ${converted.license}`:''}.\n// Evaluated snapshot at the parameters ${values}.\n`;
 const title=converted.title??converted.name??file.replace(/\.kcad\.(?:ts|js)$/i,'');
 let provenance:Omit<ModelProvenanceRecord,'id'>|undefined;
 if(converted.terms?.attribution){const {id:_,...record}=declaredRecord({title,author:converted.author,sourceUrl:converted.sourceUrl,licence:converted.terms},{bytes,format:'kcad'},'Converted from the kernelCAD script to CAD Script');provenance=record;}
 return {fragment:kernelCADFragment(converted,title,{header,...(provenance?{provenance}:{})}),converted,sha256};
}
