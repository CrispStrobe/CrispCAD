// SPDX-License-Identifier: BSD-3-Clause
// The provenance records of a 3MF that CrispCAD wrote (Metadata/attribution.json), read back when the
// file is imported. The manifest is untrusted input: it is checked like a project's own records, its
// licences pass the same policy as any import, and what it calls reviewed becomes a statement.
import {assertLicenceForImport,DECLARED_LICENCE_DOCUMENT_VERSION,NonCommercialUseError} from './content-licence.js';
import type {CadDocument} from './document.js';
import {t} from './i18n.js';
import {checkModelProvenance} from './model-provenance.js';
import type {ModelProvenanceRecord} from './model-provenance.js';

export const ATTRIBUTION_MANIFEST_MAX_BYTES=8*1024*1024;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export interface ImportedAttribution {
 readonly records:readonly ModelProvenanceRecord[];
 /** Record ids for a 3MF object, or for any object when the manifest cannot say which. */
 recordsOf(objectId:string):readonly string[];
 /** The model part is not the one the manifest describes: every record then counts for every body. */
 readonly changed:boolean;
}
/**
 * Reads a manifest; undefined when the part belongs to another program. `modelSha256` is the hash of the
 * package's model part. Throws for a damaged manifest of ours (its credits must not vanish silently), a
 * licence that may not be imported, and NonCommercialUseError until `nonCommercial` is confirmed.
 */
export function readAttributionManifest(bytes:Uint8Array,modelSha256:string,confirmed:{nonCommercial?:boolean}={}):ImportedAttribution|undefined{
 const damaged=(why:string)=>new Error(t`The credits in this 3MF (Metadata/attribution.json) are damaged: ${why}. Nothing was imported, so that no credit is lost.`);
 if(bytes.byteLength>ATTRIBUTION_MANIFEST_MAX_BYTES)throw damaged(t('too large'));
 let value:unknown;
 try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw damaged(t('not readable JSON'));}
 if(!object(value)||value.format!=='brickwright-model-attribution')return undefined;
 if(value.version!==1||!Array.isArray(value.records)||!value.records.length||value.records.length>1000)throw damaged(t('unknown version or no records'));
 let records:ModelProvenanceRecord[];
 try{
  const ids=value.records.map(r=>object(r)?r.id:undefined) as string[];
  // The same check a saved project passes, on a copy that holds nothing else.
  checkModelProvenance({version:DECLARED_LICENCE_DOCUMENT_VERSION,nodes:{body:{provenance:ids}},provenance:{version:1,records:value.records}} as unknown as CadDocument);
  records=structuredClone(value.records) as ModelProvenanceRecord[];
 }catch(error){throw damaged(error instanceof Error?error.message.slice(0,300):String(error));}
 const nonCommercial:string[]=[];
 for(const {asset} of records){
  const terms=assertLicenceForImport(asset.licence.spdx,asset.title,{nonCommercial:true});
  if(terms.nonCommercial)nonCommercial.push(`${asset.title} (${terms.id})`);
  // A file can claim any review: here it is what the file states.
  asset.licence.review='declared';asset.licence.reviewer='Stated by the imported 3MF; not verified again';
 }
 if(nonCommercial.length&&!confirmed.nonCommercial)throw new NonCommercialUseError([...new Set(nonCommercial)],'import');
 const known=new Set(records.map(r=>r.id)),all=[...known],output=object(value.output)?value.output:{},changed=output.sha256!==modelSha256,byObject=new Map<string,string[]>();
 let mapped=!changed&&Array.isArray(value.objects);
 if(mapped)for(const entry of value.objects as unknown[]){
  if(!object(entry)||!Number.isSafeInteger(entry.object)||!Array.isArray(entry.provenanceIds)||!entry.provenanceIds.every(ref=>typeof ref==='string'&&known.has(ref))){mapped=false;break;}
  byObject.set(String(entry.object),[...new Set(entry.provenanceIds as string[])]);
 }
 return {records,changed,recordsOf:id=>mapped?byObject.get(id)??all:all};
}
