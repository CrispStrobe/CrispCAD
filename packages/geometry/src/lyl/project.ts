// SPDX-License-Identifier: BSD-3-Clause
// Layerling project files (.lyl): the package (a ZIP with project.json and content-addressed
// assets) read and validated as a whole before anything is translated. A file that breaks the
// format (unknown schema, a newer format version, missing or altered assets, duplicate or dangling
// node references, cyclic groups, non-finite transforms) is refused with a message; nothing of it
// is imported.
//
// Clean-room provenance: original CrispCAD code, written on 2026-12-11 from Layerling's published
// format description `docs/LYL_PROJECT_FORMAT.md` and its CHANGELOG (henmedia/layerling at commit
// 1ddfbe1beb87f91adf29d1c5d50222186b4bf462). The field names the description leaves open were
// read as data from .lyl files saved by the public layerling.com app (version 1.198.0) for this
// purpose; those files are not part of CrispCAD. No Layerling code was read or used. See
// docs/LYL-IMPORT.md.
import {sha256HexSync,t} from '@brickwright/cad-core';
import {LylError,readZipDirectory,readZipEntry} from './zip.js';
import type {ZipEntry,ZipLimits} from './zip.js';

export {LylError} from './zip.js';

/** What one .lyl import may hold. Tablets get the lower set (as the IGES and mesh importers do). */
export interface LylLimits extends ZipLimits {
 /** The .lyl file itself (bytes). */
 readonly maxFileBytes:number;
 /** project.json, expanded (bytes). */
 readonly maxProjectJsonBytes:number;
 /** Object nodes in the imported (current) state, group members included. */
 readonly maxNodes:number;
 /** Undo states listed in the file (only the current one is imported). */
 readonly maxStates:number;
 /** How deep groups may nest. */
 readonly maxDepth:number;
 /** Mesh coordinates over all imported meshes (three per vertex). */
 readonly maxMeshCoordinates:number;
}
const MiB=1048576;
export const LYL_LIMITS_TABLET:LylLimits=Object.freeze({maxFileBytes:16*MiB,maxProjectJsonBytes:16*MiB,maxEntries:4096,maxExpandedBytes:64*MiB,maxEntryBytes:16*MiB,maxRatio:1000,maxNodes:2000,maxStates:5001,maxDepth:16,maxMeshCoordinates:750_000});
export const LYL_LIMITS_DESKTOP:LylLimits=Object.freeze({maxFileBytes:64*MiB,maxProjectJsonBytes:64*MiB,maxEntries:4096,maxExpandedBytes:256*MiB,maxEntryBytes:64*MiB,maxRatio:1000,maxNodes:10000,maxStates:5001,maxDepth:32,maxMeshCoordinates:3_000_000});

/** The schema identifiers: the current one and the one from before the rename (.skf). */
export const LYL_SCHEMAS=['com.layerling.project','com.sketchforge.project'] as const;
/** The newest format version this reader knows (version 4: picture and PDF attachments). */
export const LYL_READER_VERSION=4;

type Json=Record<string,unknown>;
export interface LylAsset {readonly id:string;readonly kind:string;readonly path:string;readonly byteLength:number;readonly sha256:string;readonly mediaType?:string;readonly sourceFormat?:string;readonly fileName?:string}
export interface LylNode {
 readonly nodeId:string;
 readonly objectType:string;
 readonly definition:Json;
 readonly importedMesh?:Json;
 readonly children:readonly string[];
 readonly raw:Json;
}
export interface LylProject {
 readonly name:string;
 readonly formatVersion:number;
 readonly schema:string;
 readonly createdWithVersion?:string;
 readonly units?:string;
 readonly roots:readonly string[];
 readonly nodes:ReadonlyMap<string,LylNode>;
 readonly assets:ReadonlyMap<string,LylAsset>;
 readonly groups:readonly Json[];
 readonly features:readonly Json[];
 readonly sketches:number;
 readonly exactCad:number;
 readonly attachments:number;
 readonly states:number;
 readonly workplanes:number;
 readonly editor:Json|undefined;
 readonly thumbnail:boolean;
 /** An asset's bytes (verified against its length and SHA-256 when the project was read). */
 asset(id:string):Uint8Array;
}

const record=(v:unknown):v is Json=>!!v&&typeof v==='object'&&!Array.isArray(v);
const text=(v:unknown,max=512):v is string=>typeof v==='string'&&v.length>0&&v.length<=max;
const bad=(what:string):never=>{throw new LylError(t`The .lyl file is malformed: ${what}.`);};
/** Numbers a placement needs: finite, and sizes positive. */
const NUMBERS=['x','z','elevation','rotation','rotationX','rotationZ'] as const,SIZES=['width','depth','height'] as const;

/** Reads and validates a .lyl package. Throws LylError for anything that is not a valid file. */
export function readLylProject(bytes:Uint8Array,limits:LylLimits=LYL_LIMITS_DESKTOP):LylProject{
 if(!bytes.byteLength)throw new LylError(t('The .lyl file is empty.'));
 if(bytes.byteLength>limits.maxFileBytes)throw new LylError(t`The .lyl file is larger than ${Math.floor(limits.maxFileBytes/MiB)} MiB.`);
 // Version 0 was a plain JSON prototype; the description documents it as migrated by Layerling only.
 const first=bytes.find(b=>b>32);
 if(first===0x7b)throw new LylError(t('This is a plain-JSON layerling prototype file (format version 0). Open it in layerling and save it again to get a current .lyl file.'));
 const entries=readZipDirectory(bytes,limits);
 const json=entries.get('project.json')??bad(t('project.json is missing'));
 if(json.size>limits.maxProjectJsonBytes)throw new LylError(t`project.json in the .lyl file is larger than ${Math.floor(limits.maxProjectJsonBytes/MiB)} MiB.`);
 let value:unknown;
 try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(readZipEntry(bytes,json)));}catch(error){if(error instanceof LylError)throw error;bad(t('project.json is not valid JSON'));}
 if(!record(value))bad(t('project.json is not an object'));
 const p=value as Json;
 if(!LYL_SCHEMAS.includes(p.schema as typeof LYL_SCHEMAS[number]))throw new LylError(t`The .lyl file is not a layerling project (schema ${String(p.schema).slice(0,60)}).`);
 const version=p.formatVersion,minimum=p.minimumReaderVersion??version;
 if(!Number.isInteger(version)||(version as number)<1||!Number.isInteger(minimum)||(minimum as number)<1)bad(t('the format version'));
 if((version as number)>LYL_READER_VERSION||(minimum as number)>LYL_READER_VERSION)throw new LylError(t`The .lyl file needs a reader for format version ${Math.max(version as number,minimum as number)}; CrispCAD reads versions 1 to ${LYL_READER_VERSION}.`);
 const metadata=record(p.metadata)?p.metadata:{};

 // Assets: safe paths below assets/, present, of the recorded length and SHA-256.
 if(p.assets!==undefined&&!Array.isArray(p.assets))bad(t('the asset list'));
 const assets=new Map<string,LylAsset>(),assetEntries=new Map<string,ZipEntry>();
 for(const a of (p.assets as unknown[]|undefined)??[]){
  if(!record(a)||!text(a.id,200)||!text(a.kind,64)||!text(a.path,400)||!Number.isInteger(a.byteLength)||(a.byteLength as number)<0||typeof a.sha256!=='string'||!/^[0-9a-f]{64}$/.test(a.sha256))bad(t('an asset record'));
  const asset=a as unknown as LylAsset;
  if(assets.has(asset.id))bad(t`asset ${asset.id} is listed twice`);
  if(!asset.path.startsWith('assets/'))bad(t`asset ${asset.id} lies outside assets/`);
  const entry=entries.get(asset.path)??bad(t`asset ${asset.id} is missing`);
  if(entry.size!==asset.byteLength)bad(t`asset ${asset.id} has the wrong length`);
  if(asset.kind==='attachment'&&(version as number)<3)bad(t('attachments in a package older than version 3'));
  assets.set(asset.id,asset);assetEntries.set(asset.id,entry);
 }
 // Every asset is checked now, so an altered file is refused as a whole; geometry is kept for use.
 const verified=new Map<string,Uint8Array>();
 for(const [id,entry] of assetEntries){
  const data=readZipEntry(bytes,entry);
  if(sha256HexSync(data)!==assets.get(id)!.sha256)bad(t`asset ${id} does not match its SHA-256`);
  if(assets.get(id)!.kind==='derived-mesh'||assets.get(id)!.kind==='source')verified.set(id,data);
 }
 const asset=(id:string)=>verified.get(id)??bad(t`asset ${id} is not geometry`);
 if(p.attachments!==undefined){if(!Array.isArray(p.attachments))bad(t('the attachment list'));if((version as number)<3&&(p.attachments as unknown[]).length)bad(t('attachments in a package older than version 3'));}

 // States: the scene state (or the history's current one) is the one imported.
 if(!Array.isArray(p.states)||!p.states.length)bad(t('the state list'));
 const states=p.states as unknown[];
 if(states.length>limits.maxStates)throw new LylError(t`The .lyl file has more than ${limits.maxStates} undo states.`);
 const stateIds=new Set<string>();
 for(const s of states){if(!record(s)||!text(s.id,200))bad(t('a state'));if(stateIds.has((s as Json).id as string))bad(t('a state is listed twice'));stateIds.add((s as Json).id as string);}
 let sceneId=p.sceneStateId;
 if(sceneId===undefined&&record(p.history)&&Array.isArray(p.history.entries)&&Number.isInteger(p.history.index)){const entry=p.history.entries[p.history.index as number];if(record(entry))sceneId=entry.stateId;}
 if(sceneId===undefined&&states.length===1)sceneId=(states[0] as Json).id;
 if(!text(sceneId,200)||!stateIds.has(sceneId))bad(t('the current state is missing'));
 const scene=states.find(s=>(s as Json).id===sceneId) as Json;
 if(!Array.isArray(scene.nodes)||!Array.isArray(scene.rootNodeIds))bad(t('the current state has no nodes'));
 if((scene.nodes as unknown[]).length>limits.maxNodes)throw new LylError(t`The .lyl file has more than ${limits.maxNodes} objects.`);

 const nodes=new Map<string,LylNode>();
 for(const raw of scene.nodes as unknown[]){
  if(!record(raw)||!text(raw.nodeId,1024)||!record(raw.definition))bad(t('an object node'));
  const n=raw as Json,d=n.definition as Json;
  if(nodes.has(n.nodeId as string))bad(t`object ${String(n.nodeId).slice(0,80)} is listed twice`);
  if(!text(d.kind,64))bad(t`object ${String(d.name??n.nodeId).slice(0,80)} has no kind`);
  for(const key of NUMBERS)if(d[key]!==undefined&&(typeof d[key]!=='number'||!Number.isFinite(d[key] as number)||Math.abs(d[key] as number)>1e7))bad(t`object ${String(d.name??n.nodeId).slice(0,80)} has an invalid ${key}`);
  for(const key of SIZES)if(typeof d[key]!=='number'||!Number.isFinite(d[key] as number)||(d[key] as number)<0||(d[key] as number)>1e7)bad(t`object ${String(d.name??n.nodeId).slice(0,80)} has an invalid ${key}`);
  if(n.importedMesh!==undefined){
   if(!record(n.importedMesh))bad(t('an imported mesh record'));
   const im=n.importedMesh as Json;
   for(const key of ['meshAssetId','sourceAssetId'])if(im[key]!==undefined&&(!text(im[key],200)||!assets.has(im[key] as string)))bad(t`object ${String(d.name??n.nodeId).slice(0,80)} refers to a missing asset`);
  }
  const children=n.groupedShapeNodeIds??[];
  if(!Array.isArray(children)||children.some(c=>!text(c,1024)))bad(t('a group member list'));
  nodes.set(n.nodeId as string,{nodeId:n.nodeId as string,objectType:typeof n.objectType==='string'?n.objectType:'native',definition:d,...(n.importedMesh?{importedMesh:n.importedMesh as Json}:{}),children:children as string[],raw:n});
 }
 const roots=scene.rootNodeIds as unknown[];
 if(roots.some(r=>typeof r!=='string'||!nodes.has(r)))bad(t('a top-level object is missing'));
 if(new Set(roots).size!==roots.length)bad(t('a top-level object is listed twice'));
 // Every member once, no cycles, bounded depth.
 const parent=new Map<string,string>();
 for(const node of nodes.values())for(const child of node.children){
  if(!nodes.has(child))bad(t`group ${String(node.definition.name??node.nodeId).slice(0,80)} has a missing member`);
  if(parent.has(child)||roots.includes(child))bad(t('an object belongs to two groups'));
  parent.set(child,node.nodeId);
 }
 const depthOf=(id:string)=>{let depth=0;for(let at:string|undefined=id;at!==undefined;at=parent.get(at)){if(++depth>limits.maxDepth+1)break;}return depth;};
 for(const id of nodes.keys()){
  if(depthOf(id)>limits.maxDepth)throw new LylError(t`Groups in the .lyl file nest deeper than ${limits.maxDepth} levels (or form a cycle).`);
 }
 const reachable=new Set<string>();const visit=(id:string)=>{if(reachable.has(id))return;reachable.add(id);for(const c of nodes.get(id)!.children)visit(c);};roots.forEach(r=>visit(r as string));
 for(const id of nodes.keys())if(!reachable.has(id))bad(t('an object belongs to no group and is not top-level'));

 const list=(v:unknown)=>Array.isArray(v)?v:[];
 return {
  name:text(metadata.projectName,200)?metadata.projectName:'',
  formatVersion:version as number,schema:p.schema as string,
  ...(typeof p.createdWithVersion==='string'?{createdWithVersion:p.createdWithVersion.slice(0,40)}:{}),
  ...(typeof metadata.units==='string'?{units:metadata.units}:{}),
  roots:roots as string[],nodes,assets,
  groups:list(p.groups).filter(record),features:list(p.features).filter(record),
  sketches:list(p.sketches).length,exactCad:list(p.exactCad).length,attachments:list(p.attachments).length,
  states:states.length,workplanes:list(p.workplanes).filter(w=>record(w)&&w.kind!=='base').length,
  editor:record(p.editor)?p.editor:undefined,thumbnail:entries.has('thumbnail.png'),
  asset,
 };
}
