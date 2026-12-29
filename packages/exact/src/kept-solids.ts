// SPDX-License-Identifier: BSD-3-Clause
// Solids that took long to build, kept between requests: a bevel on a knurled grip lists its edges, builds the
// feature and measures it, and each of these requests would join the same ridges again.
import {documentGeometryKey,isFacePlane,isOldFaceName,isSurfaceOperation,identityTransform,modelInputs,nodeSketchIds,numberedMeshes,upToFaceBody} from '@brickwright/cad-core';
import type {CadDocument,SolidNode} from '@brickwright/cad-core';
import type {ExactKernel,ExactSolid,ExactTopology,SmlibKernel} from '@crispcad/exact-kernel';
import type {FaceNotes} from './lower-document.js';

/** Solids kept at most, and what building one has to take to be worth it, ms. */
const KEPT=6,WORTH_MS=250;
/** The rest of what lowering a node gives, next to its solid. */
type Notes=Pick<FaceNotes,'origins'|'old'|'unsteady'>;
interface Kept {readonly solid:ExactSolid;readonly notes:Notes}
export interface KeptSolids {
 /** What the solid of `id` in the body `top` depends on; undefined for one that is not to be kept. */
 key(doc:CadDocument,id:string,top:string,form?:FaceNotes['form']):string|undefined;
 find(key:string,named:boolean):Kept|undefined;
 /** Keep a solid of the running request, if it took long (`ms`). */
 offer(key:string,named:boolean,solid:ExactSolid,notes:Notes,ms:number):void;
 readonly size:number;
 clear():void;
}
/** The kernel's own body: two handles can stand for one. */
export const bodyOf=(solid:ExactSolid):unknown=>(solid as unknown as {part?:unknown}).part??solid;
/** What the mesh kernel can only follow with the exact display of a step in between: that is made while lowering. */
const STEPS=new Set<SolidNode['kind']>(['exact-feature','loft','surface','rib']);

const counting=new WeakMap<CadDocument,boolean>();
/** Whether anything in a document names a face by its number from before version 59. What such a number means is judged by the
 * order the kernel finds in each evaluation, so its bodies are built for every request, as they were. */
function countsFaces(doc:CadDocument):boolean{
 const known=counting.get(doc);if(known!==undefined)return known;
 const look=(value:unknown):boolean=>typeof value==='string'?value.length<4000&&(value.match(/[a-zA-Z0-9][a-zA-Z0-9_-]*:f\d+/g)??[]).some(name=>isOldFaceName(doc,name))
  :Array.isArray(value)?typeof value[0]!=='number'&&value.some(look):!!value&&typeof value==='object'&&!ArrayBuffer.isView(value)&&Object.values(value).some(look);
 const found=look(doc);if(Object.isFrozen(doc))counting.set(doc,found);return found;
}
/** A face as `nameFaces` leaves it: null keeps its name, '' takes it off. */
const renamed=(face:ExactTopology['faces'][number],name:string|null|undefined)=>name===null||name===undefined?face:{...face,name:name||null};
const slot=(key:string,named:boolean)=>(named?'named ':'plain ')+key;
/** `kernel` with scopes that leave the solids offered to `kept` alive, and the solids themselves. */
export function keepSolids(k:ExactKernel,worthMs=WORTH_MS):{kernel:ExactKernel;kept:KeptSolids}{
 const solids=new Map<string,Kept>(),most=(k as Partial<SmlibKernel>).maxMemoryBytes;let offered:(readonly [string,Kept])[]=[],depth=0;
 const clear=()=>{for(const {solid} of solids.values())solid.dispose();solids.clear();};
 const kept:KeptSolids={
  key(doc,id,top,form){
   // Exact steps on top of a body, with nothing joined to them: nobody asks the mesh kernel about those.
   for(let at=top;at!==id;){const node=doc.nodes[at];if(node?.kind!=='exact-feature'||isSurfaceOperation(node.operation)){if(doc.nodes[id].kind==='exact-feature')return undefined;break;}at=node.source;}
   if(countsFaces(doc))return undefined;
   const nodes:Record<string,SolidNode>={};let steps=false;
   const visit=(at:string)=>{if(nodes[at])return;const node=doc.nodes[at];nodes[at]=node;if(STEPS.has(node.kind)||nodeSketchIds(node).some(k=>{const s=doc.sketches?.[k];return !!s&&isFacePlane(s.plane);}))steps=true;else modelInputs(node).forEach(visit);};
   let base=id;
   for(let node=doc.nodes[base];node.kind==='exact-feature';node=doc.nodes[base]){
    if(isSurfaceOperation(node.operation)||(node.upTo&&upToFaceBody(doc,base,node.upTo)))return undefined;
    const {display:_,...rest}=node;nodes[base]=rest as SolidNode;base=node.source; // Its drawing is made from the solid.
   }
   visit(base);
   if(steps)return undefined;
   const numbered=numberedMeshes(doc);
   return JSON.stringify([form??'',Object.keys(nodes).filter(at=>numbered.has(at)),documentGeometryKey({...doc,id:'',roots:[id],nodes:{...nodes,[id]:{...nodes[id],transform:identityTransform()}},assembly:undefined}),nodes[id].transform]);
  },
  find(name,named){
   const take=(key:string)=>{const found=solids.get(key);if(found){solids.delete(key);solids.set(key,found);}return found;},own=take(slot(name,named));if(own||named)return own;
   // The same solid with its faces named serves as well, once the names are gone.
   const other=take(slot(name,true));return other&&{solid:k.nameFaces(other.solid,k.topology(other.solid).faces.map(()=>'')),notes:other.notes};
  },
  offer(name,named,solid,notes,ms){
   const key=slot(name,named);
   // A node that only passes another solid on has no solid of its own to dispose of.
   if(!depth||ms<worthMs||[...solids.values(),...offered.map(([,entry])=>entry)].some(entry=>bodyOf(entry.solid)===bodyOf(solid)))return;
   offered.push([key,{solid,notes}]);
  },
  get size(){return solids.size;},clear,
 };
 const scope=<T>(run:()=>T):T=>{
  // Kept solids must not be what a request runs out of memory for.
  if(!depth&&most&&solids.size&&k.memory().used>most/2)clear();
  const before=offered.length;depth++;
  try{
   const {result}=k.scope(()=>{const result=run();return {result,offered:offered.map(([,{solid}])=>solid)};});
   if(depth===1){
    for(const [key,entry] of offered){solids.get(key)?.solid.dispose();solids.delete(key);solids.set(key,entry);}
    offered=[];
    for(const [key,{solid}] of solids){if(solids.size<=KEPT)break;solids.delete(key);solid.dispose();}
   }
   return result;
  }catch(error){offered.length=before;throw error;}
  finally{depth--;}
 };
 // A solid never changes, and reading its faces and edges takes a second on a large one. Naming its faces makes another
 // handle of the same shape: only the names differ.
 const once=<T>(read:(solid:ExactSolid)=>T)=>{const known=new WeakMap<ExactSolid,T>();return {known,of:(solid:ExactSolid):T=>{let value=known.get(solid);if(value===undefined){value=read(solid);known.set(solid,value);}return value;}};};
 const topology=once<ExactTopology>(solid=>k.topology(solid)),volume=once(solid=>k.volume(solid)),bbox=once(solid=>k.bbox(solid));
 const nameFaces=(solid:ExactSolid,names:readonly (string|null)[]):ExactSolid=>{
  const named=k.nameFaces(solid,names),shape=topology.known.get(solid),size=volume.known.get(solid),box=bbox.known.get(solid);
  if(named===solid)return named;
  if(shape)topology.known.set(named,{...shape,faces:shape.faces.map((face,i)=>renamed(face,names[i]))});
  if(size!==undefined)volume.known.set(named,size);
  if(box)bbox.known.set(named,box);
  return named;
 };
 // The kernel itself stays as it is: only this backend's requests keep something.
 const own=Object.fromEntries(Object.entries({scope,topology:topology.of,volume:volume.of,bbox:bbox.of,nameFaces}).map(([name,value])=>[name,{value,enumerable:true,configurable:true,writable:true}]));
 return {kernel:Object.create(k,own) as ExactKernel,kept};
}
