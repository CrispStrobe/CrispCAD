// SPDX-License-Identifier: BSD-3-Clause
import type {CadDocument,Vec3} from './document.js';
import {MATE_CONNECTOR_DOCUMENT_VERSION} from './document-version.js';
import {formatEdgeReference,isExactFaceName,parseEdgeReference} from './exact-edge-references.js';
import {faceLeafPlacement,facePoint,faceSketchFrame} from './face-sketch.js';
import type {FaceFrame} from './face-sketch.js';
import {rotationMatrix} from './fasteners.js';
import {t} from './i18n.js';
import type {MateBodyFaces} from './mates.js';
import {isSheetNode} from './surfaces.js';

/** A named frame on one top-level body. Offset is in anchor millimetres and rotation is fixed-axis XYZ in anchor degrees. */
export interface MateConnector {
 id:string;
 name:string;
 body:string;
 anchor:{face:string}|{edge:string};
 offset:Vec3;
 rotation:Vec3;
}

const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const idOk=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
const nameOk=(v:unknown):v is string=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=160&&!/[\x00-\x1f\x7f]/.test(v);
const boundedVector=(value:unknown,max:number):boolean=>Array.isArray(value)&&value.length===3&&
 [...value].every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=max);

function edgeOk(value:unknown):boolean{
 if(typeof value!=='string'||value.length>5000)return false;
 try{return formatEdgeReference(parseEdgeReference(value))===value;}catch{return false;}
}

/** Whether a root can own connectors. Suppression can be temporary and does not change ownership. */
export function canOwnMateConnector(doc:CadDocument,body:string):boolean{
 const node=doc.nodes[body];
 return !!node&&doc.roots.includes(body)&&!node.reference&&node.role!=='hole'&&!isSheetNode(doc,body);
}

/** Validate the persisted shape. Existing names can become stale as the geometry evolves. */
export function checkMateConnectors(doc:CadDocument,value:unknown,fail:(why:string)=>never):void{
 if(doc.version<MATE_CONNECTOR_DOCUMENT_VERSION)fail(t('mate connectors require document version 119'));
 if(!Array.isArray(value)||value.length>500)fail(t('mate connectors must be a list of at most 500 entries'));
 const ids=new Set<string>(),names=new Set<string>();
 for(const entry of value as unknown[]){
  if(!record(entry)||!idOk(entry.id)||ids.has(entry.id)||!nameOk(entry.name))
   fail(t('each mate connector needs a unique ID and a non-empty name of at most 160 characters'));
  for(const key of Object.keys(entry)){
   if(!['id','name','body','anchor','offset','rotation'].includes(key))fail(t`unknown mate connector field ${key}`);
  }
  if(typeof entry.body!=='string'||!canOwnMateConnector(doc,entry.body))fail(t('a mate connector needs a top-level solid body'));
  const name=`${entry.body}\0${entry.name}`;
  if(names.has(name))fail(t('mate connector names must be unique on each body'));
  if(!record(entry.anchor)||Object.keys(entry.anchor).length!==1||!(
   Object.hasOwn(entry.anchor,'face')&&isExactFaceName(entry.anchor.face)||
   Object.hasOwn(entry.anchor,'edge')&&edgeOk(entry.anchor.edge)
  ))fail(t('a mate connector needs one named face or edge'));
  if(!boundedVector(entry.offset,100000))fail(t('mate connector offset must have three values within ±100000 mm'));
  if(!boundedVector(entry.rotation,360))fail(t('mate connector rotation must have three values within ±360°'));
  ids.add(entry.id);
  names.add(name);
 }
}

const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const scale=(a:Vec3,s:number):Vec3=>[a[0]*s,a[1]*s,a[2]*s];
const step=(point:Vec3,direction:Vec3,length:number):Vec3=>point.map((v,i)=>v+length*direction[i]) as Vec3;

function unit(direction:Vec3,fail:()=>never):Vec3{
 const length=Math.hypot(...direction);
 if(!Number.isFinite(length)||length<1e-12)fail();
 return scale(direction,1/length);
}

/** Reverse an unoriented kernel axis if necessary and choose its roll in the body's frame.
 * The body axes move with the owner. Ties use their X, Y, Z order, ignoring kernel roundoff. */
function axialFrame(origin:Vec3,direction:Vec3,ownerRotation:Vec3,fail:()=>never):FaceFrame{
 if(!origin.every(Number.isFinite))fail();
 const r=rotationMatrix(ownerRotation);
 const axes:Vec3[]=[[r[0],r[3],r[6]],[r[1],r[4],r[7]],[r[2],r[5],r[8]]];
 const axis=unit(direction,fail),dots=axes.map(dir=>dot(dir,axis)),alignment=dots.map(Math.abs);
 const strongest=alignment.findIndex(value=>value>=Math.max(...alignment)-1e-12);
 const weakest=alignment.findIndex(value=>value<=Math.min(...alignment)+1e-12);
 const n=dots[strongest]<0?scale(axis,-1):axis;
 const u=unit(step(axes[weakest],n,-dot(axes[weakest],n)),fail);
 return {origin,u,v:cross(n,u),n};
}

/** Resolve from the owning body's current exact geometry in world space. */
export function resolveMateConnector(doc:CadDocument,connector:MateConnector,faces:readonly MateBodyFaces[]):FaceFrame{
 const {body,anchor,name,offset,rotation}=connector;
 const owner=faces.find(candidate=>candidate.id===body);
 if(!canOwnMateConnector(doc,body)||!owner)throw new Error(t`The body ${body} for mate connector ${name} is unavailable.`);
 const ownerRotation=doc.nodes[body].transform.rotation;
 let frame:FaceFrame;
 if('face' in anchor){
  const face=owner.faces.find(candidate=>candidate.name===anchor.face);
  if(!face)throw new Error(t`Mate connector ${name} cannot find face ${anchor.face} on ${owner.name}.`);
  const unsupported=():never=>{throw new Error(t`Mate connector ${name} needs a planar, cylindrical or conical face. Face ${anchor.face} on ${owner.name} is unsupported.`);};
  if(face.surface==='plane'){
   if(!face.point.every(Number.isFinite))unsupported();
   unit(face.normal,unsupported);
   frame=faceSketchFrame(doc,body,face.name,face);
  }else if((face.surface==='cylinder'||face.surface==='cone')&&face.axis){
   const {origin,direction}=face.axis;
   const axis=unit(direction,unsupported);
   // Project the leaf's datum onto the axis. Splitting a wall can change its sampled point.
   const datum=faceLeafPlacement(doc,body,face.name).d;
   const projected=step(origin,axis,dot(datum.map((v,i)=>v-origin[i]) as Vec3,axis));
   frame=axialFrame(projected,axis,ownerRotation,unsupported);
  }else return unsupported();
 }else{
  const edge=owner.edges?.find(candidate=>candidate.name===anchor.edge);
  const unsupported=():never=>{throw new Error(t`Mate connector ${name} cannot find a supported straight or circular edge ${anchor.edge} on ${owner.name}.`);};
  if(!edge||edge.curve!=='line'&&edge.curve!=='circle')return unsupported();
  // The straight edge midpoint is invariant under reversal of the kernel's endpoints.
  const origin=edge.curve==='line'?step(edge.point,unit(edge.direction,unsupported),edge.length/2):[...edge.point] as Vec3;
  frame=axialFrame(origin,edge.direction,ownerRotation,unsupported);
 }
 const r=rotationMatrix(rotation);
 const rotate=(column:number)=>[0,1,2].map(i=>frame.u[i]*r[column]+frame.v[i]*r[column+3]+frame.n[i]*r[column+6]) as Vec3;
 return {origin:facePoint(frame,...offset),u:rotate(0),v:rotate(1),n:rotate(2)};
}
