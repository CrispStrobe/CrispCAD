// SPDX-License-Identifier: BSD-3-Clause
// The kernel lab's CC0 model catalog as model library bundles (docs/MODEL-LIBRARY.md, "Kernel lab
// catalog"). scripts/build-kcad-catalog.mjs writes one gzip JSON catalog (titles, kits, tags,
// descriptions, conversion status), one gzip JSON bundle per kit (type-stripped scripts, parameters,
// presets) and one WebP sprite per kit. Hosts fetch them only when the library asks for them; every
// file is checked against the SHA-256 the catalog pins for its content before it is used.
import {importKernelCAD} from './kcad-import.js';
import type {KernelCADImport} from './kcad-import.js';
import {sha256Hex} from './hash.js';
import {t} from './i18n.js';
import type {ModelLibraryAsset} from './model-library.js';

export const KCAD_CATALOG_FORMAT='crispcad-kcad-catalog';
export const KCAD_CATALOG_KIT_FORMAT='crispcad-kcad-catalog-kit';
export const KCAD_CATALOG_REPOSITORY='https://github.com/CrispStrobe/crispcad-kernel-lab';
/** Thumbnail tile size in the kit sprites, in pixels. */
export const KCAD_CATALOG_TILE=128;
/** Limits on decoded files: the catalog, one kit bundle, one sprite. */
export const KCAD_CATALOG_LIMITS=Object.freeze({catalogBytes:4<<20,kitBytes:4<<20,spriteBytes:1<<20,models:5000,kits:200,params:32});

export type KcadCatalogStatus='converted'|'partial'|'refused';
export interface KcadCatalogModel {
 id:string;kit:string;title:string;description:string;tags:string[];
 /** At the default parameters: every part converted, some parts over CAD Script limits, or refused. */
 status:KcadCatalogStatus;reason?:string;parts:number;skipped?:string[];
 /** Index of the model's tile in its kit's sprite (row-major). */
 tile:number;
}
export interface KcadCatalogKit {
 id:string;title:string;description:string;models:number;
 bundle:{file:string;sha256:string};
 thumbnails:{file:string;sha256:string;columns:number;rows:number};
}
export interface KcadCatalog {
 format:typeof KCAD_CATALOG_FORMAT;version:1;
 source:{repository:string;commit:string;committedOn:string;index:string;indexSha256:string};
 licence:'CC0-1.0';
 counts:Record<KcadCatalogStatus,number>;
 kits:KcadCatalogKit[];
 models:KcadCatalogModel[];
}
export type KcadCatalogParameter=
 |{name:string;type:'number';default:number;label:string;min:number;max:number;step:number;unit?:string}
 |{name:string;type:'color';default:string;label:string}
 |{name:string;type:'choice';default:string;label:string;choices:string[]}
 |{name:string;type:'boolean';default:boolean;label:string};
export interface KcadCatalogEntry {
 id:string;
 /** Path of the original `.kcad.ts` in the lab repository. */
 path:string;sourceSha256:string;sourceBytes:number;
 /** The original with TypeScript annotations and comments stripped: what the converter reads. */
 script:string;scriptSha256:string;
 params:KcadCatalogParameter[];
 presets:Record<string,Record<string,number|string|boolean>>;
}
export interface KcadCatalogKitBundle {format:typeof KCAD_CATALOG_KIT_FORMAT;version:1;kit:string;commit:string;models:KcadCatalogEntry[]}
export type KcadParameterValues=Record<string,number|string|boolean>;

const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const text=(v:unknown,max=4096):v is string=>typeof v==='string'&&v.length>0&&v.length<=max;
const slug=(v:unknown):v is string=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,79}$/.test(v);
const hash=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const commitHash=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const fileName=(v:unknown,folder:string,ext:string):v is string=>typeof v==='string'&&new RegExp(`^${folder}/[a-z0-9][a-z0-9-]{0,79}\\.${ext.replace('.','\\.')}$`).test(v);
const color=(v:unknown):v is string=>typeof v==='string'&&/^#[0-9a-fA-F]{6}$/.test(v);
const invalid=(what:string):never=>{throw new Error(t`Invalid model catalog: ${what}`);};

/** gzip (detected by its magic bytes) or plain UTF-8 JSON; a server may already have decoded the gzip. */
export async function decodeKcadCatalogFile(bytes:Uint8Array,maxBytes:number):Promise<string>{
 let data=bytes;
 if(data.length>=2&&data[0]===0x1f&&data[1]===0x8b){
  if(typeof DecompressionStream!=='function')throw new Error(t('This browser cannot decompress the model catalog'));
  const stream=new Blob([data.slice().buffer as ArrayBuffer]).stream().pipeThrough(new DecompressionStream('gzip')),reader=stream.getReader(),chunks:Uint8Array[]=[];let total=0;
  for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>maxBytes){await reader.cancel();throw new Error(t('Model catalog file exceeds its size limit'));}chunks.push(value);}
  data=new Uint8Array(total);let at=0;for(const chunk of chunks){data.set(chunk,at);at+=chunk.length;}
 }
 if(data.length>maxBytes)throw new Error(t('Model catalog file exceeds its size limit'));
 return new TextDecoder('utf-8',{fatal:true}).decode(data);
}
async function verified(bytes:Uint8Array,maxBytes:number,sha256?:string):Promise<unknown>{
 const json=await decodeKcadCatalogFile(bytes,maxBytes);
 if(sha256!==undefined&&await sha256Hex(new TextEncoder().encode(json))!==sha256)throw new Error(t('Model catalog file does not match its SHA-256'));
 try{return JSON.parse(json);}catch{return invalid('JSON');}
}

export function validateKcadCatalog(value:unknown):KcadCatalog{
 if(!object(value)||value.format!==KCAD_CATALOG_FORMAT||value.version!==1)return invalid('format or version');
 const source=value.source;
 if(!object(source)||source.repository!==KCAD_CATALOG_REPOSITORY||!commitHash(source.commit)||!/^\d{4}-\d{2}-\d{2}$/.test(String(source.committedOn))||!hash(source.indexSha256))invalid('source');
 if(value.licence!=='CC0-1.0')invalid('licence');
 if(!Array.isArray(value.kits)||value.kits.length>KCAD_CATALOG_LIMITS.kits||!Array.isArray(value.models)||value.models.length>KCAD_CATALOG_LIMITS.models)invalid('kit or model list');
 const kits=new Set<string>();
 for(const kit of value.kits as unknown[]){
  if(!object(kit)||!slug(kit.id)||kits.has(kit.id)||!text(kit.title,200)||typeof kit.description!=='string'||!Number.isSafeInteger(kit.models))invalid('kit');
  const k=kit as unknown as KcadCatalogKit;
  if(!object(k.bundle)||!fileName(k.bundle.file,'kits','json.gz')||!hash(k.bundle.sha256)||!object(k.thumbnails)||!fileName(k.thumbnails.file,'thumbs','webp')||!hash(k.thumbnails.sha256)||!Number.isSafeInteger(k.thumbnails.columns)||k.thumbnails.columns<1||!Number.isSafeInteger(k.thumbnails.rows)||k.thumbnails.rows<1)invalid(`kit ${k.id} files`);
  kits.add(k.id);
 }
 const ids=new Set<string>();
 for(const model of value.models as unknown[]){
  if(!object(model)||!slug(model.id)||!kits.has(model.kit as string)||ids.has(`${model.kit}/${model.id}`)||!text(model.title,200)||typeof model.description!=='string'||model.description.length>4096||!Array.isArray(model.tags)||!model.tags.every(tag=>text(tag,80))||!['converted','partial','refused'].includes(model.status as string)||!Number.isSafeInteger(model.parts)||!Number.isSafeInteger(model.tile)||(model.tile as number)<0)invalid('model');
  ids.add(`${(model as {kit:string}).kit}/${(model as {id:string}).id}`);
 }
 return value as unknown as KcadCatalog;
}
export function validateKcadCatalogKit(value:unknown,kit:string,commit:string):KcadCatalogKitBundle{
 if(!object(value)||value.format!==KCAD_CATALOG_KIT_FORMAT||value.version!==1||value.kit!==kit||value.commit!==commit||!Array.isArray(value.models))return invalid(`kit ${kit}`);
 for(const entry of value.models as unknown[]){
  if(!object(entry)||!slug(entry.id)||typeof entry.path!=='string'||!entry.path.startsWith(`catalog/kits/${kit}/`)||!hash(entry.sourceSha256)||!Number.isSafeInteger(entry.sourceBytes)||!text(entry.script,65536)||!hash(entry.scriptSha256)||!Array.isArray(entry.params)||entry.params.length>KCAD_CATALOG_LIMITS.params||!object(entry.presets))invalid(`kit ${kit} model`);
  for(const p of (entry as unknown as KcadCatalogEntry).params){
   const ok=object(p)&&typeof p.name==='string'&&/^[A-Za-z_$][\w$]{0,63}$/.test(p.name)&&text(p.label,200)&&(
    p.type==='number'?[p.default,p.min,p.max,p.step].every(n=>typeof n==='number'&&Number.isFinite(n)):
    p.type==='color'?color(p.default):
    p.type==='choice'?Array.isArray(p.choices)&&p.choices.every(c=>typeof c==='string')&&p.choices.includes(p.default):
    p.type==='boolean'&&typeof p.default==='boolean');
   if(!ok)invalid(`kit ${kit} parameter`);
  }
 }
 return value as unknown as KcadCatalogKitBundle;
}
/** Decode, verify and validate the catalog file (no pinned hash: hosts ship it with the SDK). */
export async function readKcadCatalog(bytes:Uint8Array):Promise<KcadCatalog>{return validateKcadCatalog(await verified(bytes,KCAD_CATALOG_LIMITS.catalogBytes));}
/** Decode one kit bundle and check it against the SHA-256 the catalog pins for it. */
export async function readKcadCatalogKit(catalog:KcadCatalog,kit:string,bytes:Uint8Array):Promise<KcadCatalogKitBundle>{
 const entry=catalog.kits.find(k=>k.id===kit);if(!entry)throw new Error(t`Unknown model catalog kit ${kit}`);
 return validateKcadCatalogKit(await verified(bytes,KCAD_CATALOG_LIMITS.kitBytes,entry.bundle.sha256),kit,catalog.source.commit);
}
/** Check a kit's sprite bytes against the catalog's SHA-256 for them. */
export async function verifyKcadCatalogSprite(catalog:KcadCatalog,kit:string,bytes:Uint8Array):Promise<void>{
 const entry=catalog.kits.find(k=>k.id===kit);if(!entry)throw new Error(t`Unknown model catalog kit ${kit}`);
 if(bytes.length>KCAD_CATALOG_LIMITS.spriteBytes||await sha256Hex(bytes)!==entry.thumbnails.sha256)throw new Error(t('Model catalog file does not match its SHA-256'));
}

const fold=(s:string)=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLocaleLowerCase();
const searchText=new WeakMap<KcadCatalogModel,string>();
/** Models of one kit (or all) whose title, tags, description or kit contain every search term. */
export function searchKcadCatalog(catalog:KcadCatalog,query:string,kit?:string):KcadCatalogModel[]{
 const terms=fold(query).split(/\s+/).filter(Boolean),titles=new Map(catalog.kits.map(k=>[k.id,k.title]));
 return catalog.models.filter(model=>{
  if(kit&&model.kit!==kit)return false;if(!terms.length)return true;
  let haystack=searchText.get(model);if(haystack===undefined){haystack=fold(`${model.title} ${model.tags.join(' ')} ${model.description} ${titles.get(model.kit)??''} ${model.id}`);searchText.set(model,haystack);}
  return terms.every(term=>haystack.includes(term));
 });
}

/** Parameter values: the defaults, then a preset, then explicit values; unknown names and wrong types are dropped. */
export function kcadParameterValues(entry:KcadCatalogEntry,preset?:string,values:KcadParameterValues={}):KcadParameterValues{
 const out:KcadParameterValues={},known=new Map(entry.params.map(p=>[p.name,p]));
 const accept=(name:string,value:unknown)=>{const p=known.get(name);if(!p)return;
  if(p.type==='number'&&typeof value==='number'&&Number.isFinite(value))out[name]=Math.min(p.max,Math.max(p.min,value));
  else if(p.type==='color'&&color(value))out[name]=value.toLowerCase();
  else if(p.type==='choice'&&typeof value==='string'&&p.choices.includes(value))out[name]=value;
  else if(p.type==='boolean'&&typeof value==='boolean')out[name]=value;};
 for(const p of entry.params)out[p.name]=p.default;
 if(preset!==undefined){const set=entry.presets[preset];if(!set)throw new Error(t`Unknown preset ${preset}`);for(const [name,value] of Object.entries(set))accept(name,value);}
 for(const [name,value] of Object.entries(values))accept(name,value);
 return out;
}
/** Convert one catalog entry at the given parameter values, after checking its script against the pinned hash. */
export async function convertKcadCatalogEntry(entry:KcadCatalogEntry,values:KcadParameterValues):Promise<KernelCADImport>{
 if(await sha256Hex(new TextEncoder().encode(entry.script))!==entry.scriptSha256)throw new Error(t('Model catalog file does not match its SHA-256'));
 const converted=importKernelCAD(entry.script,values);
 if(converted.license!=='CC0-1.0')throw new Error(t`kernelCAD content licence ${converted.license} is not accepted; only CC0-1.0 and MIT models can be imported`);
 return converted;
}
/** The model library record kept as provenance for inserted catalog parts (model-provenance.ts). */
export function kcadCatalogAsset(catalog:KcadCatalog,model:KcadCatalogModel,entry:KcadCatalogEntry):ModelLibraryAsset{
 const {commit,committedOn,repository}=catalog.source,kit=catalog.kits.find(k=>k.id===model.kit);
 const url=`${repository}/blob/${commit}/${entry.path}`;
 return {
  id:`kcad-${model.kit}-${model.id}`.slice(0,96),version:`${repository.split('/').pop()}@${commit.slice(0,12)}`,title:model.title,
  author:'CrispCAD kernel lab catalog contributors',sourceUrl:url,sourceRevision:{repositoryUrl:repository,commit},
  licence:{spdx:'CC0-1.0',scope:'asset',attribution:`“${model.title}” (${kit?.title??model.kit} kit) from the CrispCAD kernel lab model catalog, ${entry.path} at ${commit}. Dedicated to the public domain under CC0-1.0, as declared by the model's meta().`,
   evidenceUrl:url,capturedOn:committedOn,review:'accepted',reviewer:'Catalog build licence gate (scripts/build-kcad-catalog.mjs): the lab index and meta() declare CC0-1.0'},
  original:{url,format:'kcad-ts',sha256:entry.sourceSha256,bytes:entry.sourceBytes},
  derivatives:[],
  modificationNotes:'TypeScript annotations and comments stripped when the catalog was built; the script is converted by the bounded interpreter to editable CAD Script (an evaluated snapshot at the chosen parameters), one code body per assembly part.',
  conversion:{sourceUnits:'mm',unitAssumption:'Catalog models are authored in millimetres with Z up.',sourceUpAxis:'Z',toMillimetresZUp:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]},
 };
}
