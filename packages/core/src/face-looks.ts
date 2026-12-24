// SPDX-License-Identifier: BSD-3-Clause
/**
 * Colours and finishes of single faces, and the finish of a body (document version 103).
 *
 * `finish` says how a body reflects light; without one it has the finish of the body it was made from, else `satin`. `looks` of
 * a body names faces by their stable names (exact-edge-references.ts) and gives each a colour, a finish or both. A name stays
 * with its face when the body is resized, rounded, cut or joined, so the look does too; one whose face is gone waits unseen.
 * The looks of the bodies a body is made from show on it as well, below its own. None of this is part of a body's shape.
 */
import {t} from './i18n.js';
import {constructionInputs} from './document.js';
import type {CadDocument,SolidNode} from './document.js';
import {FACE_LOOKS_DOCUMENT_VERSION} from './document-version.js';
import {isExactFaceName,mapFaceNameIds} from './exact-edge-references.js';

/** `satin` is what every body looked like before version 103. */
export const FINISHES=['satin','matt','gloss','metal','glass'] as const;
export type Finish=typeof FINISHES[number];
export const isFinish=(value:unknown):value is Finish=>(FINISHES as readonly unknown[]).includes(value);
/** Glass is for whole bodies: behind a single face there would be nothing to see but the body itself. */
export const isFaceFinish=(value:unknown):value is Exclude<Finish,'glass'>=>isFinish(value)&&value!=='glass';
export interface FaceLook {face:string;color?:string;finish?:Exclude<Finish,'glass'>}
export interface BodyLooks {finish?:Finish;looks?:FaceLook[]}
export const MAX_FACE_LOOKS=512;
const hex=(value:unknown):value is string=>typeof value==='string'&&/^#[0-9a-fA-F]{6}$/.test(value);

/** Structural check of `finish` and `looks` (document.ts calls it for every node). */
export function checkBodyLooks(raw:Record<string,unknown>,version:number):boolean{
 if(raw.finish===undefined&&raw.looks===undefined)return !('finish' in raw)&&!('looks' in raw);
 if(version<FACE_LOOKS_DOCUMENT_VERSION||raw.reference===true)return false;
 if(raw.finish!==undefined&&!isFinish(raw.finish))return false;
 if(raw.looks===undefined)return true;
 const seen=new Set<string>();
 return Array.isArray(raw.looks)&&raw.looks.length>0&&raw.looks.length<=MAX_FACE_LOOKS&&raw.looks.every((look:unknown)=>{
  if(!look||typeof look!=='object'||Array.isArray(look))return false;
  const {face,color,finish,...rest}=look as Partial<FaceLook>;
  if(!isExactFaceName(face)||seen.has(face)||Object.keys(rest).length||color===undefined&&finish===undefined)return false;
  seen.add(face);return (color===undefined||hex(color))&&(finish===undefined||isFaceFinish(finish));
 });
}
const inputsOf=(node:SolidNode|undefined):readonly string[]=>node?.kind==='instance'?[node.source]:constructionInputs(node);
/** The finish a body shows. */
export function bodyFinish(doc:Pick<CadDocument,'nodes'>,id:string):Finish{
 const seen=new Set<string>();
 for(let key:string|undefined=id;key!==undefined&&!seen.has(key);){seen.add(key);const node:SolidNode|undefined=doc.nodes[key];if(node?.finish)return node.finish;key=inputsOf(node)[0];}
 return 'satin';
}
/** The looks of the faces of a body: its own over those of what it is made from. */
export function faceLooks(doc:Pick<CadDocument,'nodes'>,id:string):ReadonlyMap<string,Omit<FaceLook,'face'>>{
 const out=new Map<string,Omit<FaceLook,'face'>>(),seen=new Set<string>();
 const visit=(key:string)=>{
  const node=doc.nodes[key];if(!node||seen.has(key))return;seen.add(key);inputsOf(node).forEach(visit);
  for(const {face,...look} of node.looks??[])out.set(face,{...out.get(face),...look});
 };
 visit(id);return out;
}
export const hasFaceLooks=(doc:Pick<CadDocument,'nodes'>,id:string):boolean=>faceLooks(doc,id).size>0;

/** What to change: `null` takes the colour or finish away again, a missing one stays as it is. */
export interface FacePaint {color?:string|null;finish?:Exclude<Finish,'glass'>|null}
/** Paint faces of a top-level body of a draft. What an instance shows of its source is covered, not changed. */
export function paintFacesOf(d:CadDocument,id:string,faces:readonly string[],paint:FacePaint):void{
 const chosen=new Set(faces),body=d.nodes[id];
 if(!body||!d.roots.includes(id))throw new Error(t('Select a top-level body'));
 if(body.reference)throw new Error(t('Reference helpers have no faces to colour.'));
 if(!chosen.size)throw new Error(t('Choose at least one face.'));
 for(const face of chosen)if(!isExactFaceName(face))throw new Error(t`${face} is not the name of a face.`);
 if(paint.color===undefined&&paint.finish===undefined)throw new Error(t('Give a colour or a finish.'));
 if(paint.color!=null&&!hex(paint.color))throw new Error(t('Choose a six-digit colour'));
 if(paint.finish!=null&&!isFaceFinish(paint.finish))throw new Error(t`A face can be ${FINISHES.filter(isFaceFinish).join(', ')}. Glass is for a whole body.`);
 const before=faceLooks(d,id),keys=(['color','finish'] as const).filter(key=>paint[key]!==undefined);
 // Taken away below as well, so that nothing older shows through; the source of an instance stays as it is.
 const seen=new Set<string>(),visit=(key:string)=>{
  const node=d.nodes[key];if(!node||seen.has(key))return;seen.add(key);constructionInputs(node).forEach(visit);
  if(!node.looks?.some(look=>chosen.has(look.face)))return;
  const left=node.looks.flatMap(look=>{if(!chosen.has(look.face))return [look];const next={...look};for(const key of keys)delete next[key];return next.color===undefined&&next.finish===undefined?[]:[next];}),next={...node};
  if(left.length)next.looks=left;else delete next.looks;d.nodes[key]=next;
 };
 visit(id);
 const under=faceLooks(d,id),looks=new Map((d.nodes[id].looks??[]).map(look=>[look.face,{...look}]));
 for(const face of chosen){
  const look:FaceLook=looks.get(face)??{face},shown=under.get(face);
  if(paint.color)look.color=paint.color.toLowerCase();else if(paint.color===null&&shown?.color)look.color=body.color;
  if(paint.finish)look.finish=paint.finish;else if(paint.finish===null&&shown?.finish){const own=bodyFinish(d,id);look.finish=own==='glass'?'satin':own;}
  if(look.color!==undefined||look.finish!==undefined)looks.set(face,look);
 }
 if(looks.size>MAX_FACE_LOOKS)throw new Error(t`A body can have at most ${MAX_FACE_LOOKS} faces with a look of their own.`);
 const next={...d.nodes[id]};if(looks.size)next.looks=[...looks.values()];else delete next.looks;d.nodes[id]=next;
 const after=faceLooks(d,id);if([...chosen].every(face=>JSON.stringify(before.get(face)??{})===JSON.stringify(after.get(face)??{})))throw new Error(t('These faces look like that already.'));
}
/** The looks of copied nodes name the faces of the copies. */
export function mapLookIds(doc:Pick<CadDocument,'nodes'>,copies:Iterable<string>,map:(id:string)=>string|undefined):void{
 for(const id of copies){const node=doc.nodes[id];if(node?.looks)doc.nodes[id]={...node,looks:node.looks.map(look=>({...look,face:mapFaceNameIds(look.face,map)}))};}
}
/** An instance that becomes a body of its own keeps what it looked like. */
export function keepInstanceLooks(root:SolidNode,instance:BodyLooks,map:(id:string)=>string|undefined):void{
 if(instance.finish)root.finish=instance.finish;
 if(!instance.looks)return;
 const looks=new Map((root.looks??[]).map(look=>[look.face,look]));
 for(const look of instance.looks){const face=mapFaceNameIds(look.face,map);looks.set(face,{...looks.get(face),...look,face});}
 root.looks=[...looks.values()].slice(0,MAX_FACE_LOOKS);
}

/** Triangles tagged with the face they belong to, as the exact kernel lists a body. */
export interface TaggedMesh {readonly positions:ArrayLike<number>;readonly indices:ArrayLike<number>;readonly face:ArrayLike<number>}
/**
 * Which face each triangle of a displayed mesh belongs to. The display and the kernel's listing are two meshes of one shape, so
 * a triangle belongs to the face that lies nearest to its middle and looks the same way; -1 where nothing is within `reach` mm.
 */
export function facesOfTriangles(shown:{readonly positions:ArrayLike<number>;readonly indices:ArrayLike<number>},tagged:TaggedMesh,reach=Infinity):Int32Array{
 const p=tagged.positions,ix=tagged.indices,count=tagged.face.length,boxes=new Float64Array(6*count),normals=new Float64Array(3*count),order=Uint32Array.from({length:count},(_,i)=>i);
 const normalOf=(q:ArrayLike<number>,a:number,b:number,c:number):[number,number,number]=>{
  const ux=q[b]-q[a],uy=q[b+1]-q[a+1],uz=q[b+2]-q[a+2],vx=q[c]-q[a],vy=q[c+1]-q[a+1],vz=q[c+2]-q[a+2],x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx,l=Math.hypot(x,y,z)||1;return [x/l,y/l,z/l];
 };
 for(let k=0;k<count;k++){
  const a=3*ix[3*k],b=3*ix[3*k+1],c=3*ix[3*k+2];normals.set(normalOf(p,a,b,c),3*k);
  for(let j=0;j<3;j++){boxes[6*k+j]=Math.min(p[a+j],p[b+j],p[c+j]);boxes[6*k+3+j]=Math.max(p[a+j],p[b+j],p[c+j]);}
 }
 // A tree of boxes, split at the middle of the longest side.
 interface Branch {box:number[];from:number;to:number;left?:Branch;right?:Branch}
 const build=(from:number,to:number):Branch=>{
  const box=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
  for(let i=from;i<to;i++)for(let j=0;j<3;j++){box[j]=Math.min(box[j],boxes[6*order[i]+j]);box[3+j]=Math.max(box[3+j],boxes[6*order[i]+3+j]);}
  if(to-from<=8)return {box,from,to};
  const axis=[0,1,2].reduce((best,j)=>box[3+j]-box[j]>box[3+best]-box[best]?j:best,0),middle=(k:number)=>boxes[6*k+axis]+boxes[6*k+3+axis];
  order.subarray(from,to).sort((a,b)=>middle(a)-middle(b));const at=(from+to)>>1;return {box,from,to,left:build(from,at),right:build(at,to)};
 };
 const tree=count?build(0,count):undefined,out=new Int32Array(shown.indices.length/3).fill(-1),q=shown.positions;
 const toBox=(b:number[],x:number,y:number,z:number)=>{const dx=Math.max(b[0]-x,0,x-b[3]),dy=Math.max(b[1]-y,0,y-b[4]),dz=Math.max(b[2]-z,0,z-b[5]);return dx*dx+dy*dy+dz*dz;};
 for(let n=0;n<out.length;n++){
  const a=3*shown.indices[3*n],b=3*shown.indices[3*n+1],c=3*shown.indices[3*n+2],[nx,ny,nz]=normalOf(q,a,b,c),at:[number,number,number]=[(q[a]+q[b]+q[c])/3,(q[a+1]+q[b+1]+q[c+1])/3,(q[a+2]+q[b+2]+q[c+2])/3];
  let best=Number.isFinite(reach)?reach*reach:Infinity,face=-1;
  const visit=(branch:Branch)=>{
   if(toBox(branch.box,...at)>=best)return;
   if(branch.left&&branch.right){const l=toBox(branch.left.box,...at),r=toBox(branch.right.box,...at);if(l<=r){visit(branch.left);visit(branch.right);}else{visit(branch.right);visit(branch.left);}return;}
   for(let i=branch.from;i<branch.to;i++){
    const k=order[i],along=nx*normals[3*k]+ny*normals[3*k+1]+nz*normals[3*k+2];if(along<.5)continue;
    // Looking another way counts as distance: where two faces meet, the one that is parallel wins.
    const d=toTriangle(p,3*ix[3*k],3*ix[3*k+1],3*ix[3*k+2],at)+1e-4*(1-along);if(d<best){best=d;face=tagged.face[k];}
   }
  };
  if(tree)visit(tree);out[n]=face;
 }
 return out;
}
/** Squared distance from a point to a triangle (Ericson, Real-Time Collision Detection, 5.1.5: the regions of the closest point). */
function toTriangle(p:ArrayLike<number>,a:number,b:number,c:number,q:readonly [number,number,number]):number{
 const abx=p[b]-p[a],aby=p[b+1]-p[a+1],abz=p[b+2]-p[a+2],acx=p[c]-p[a],acy=p[c+1]-p[a+1],acz=p[c+2]-p[a+2],apx=q[0]-p[a],apy=q[1]-p[a+1],apz=q[2]-p[a+2];
 const away=(v:number,w:number)=>{const x=apx-v*abx-w*acx,y=apy-v*aby-w*acy,z=apz-v*abz-w*acz;return x*x+y*y+z*z;};
 const d1=abx*apx+aby*apy+abz*apz,d2=acx*apx+acy*apy+acz*apz;if(d1<=0&&d2<=0)return away(0,0);
 const bb=abx*abx+aby*aby+abz*abz,cc=acx*acx+acy*acy+acz*acz,bc=abx*acx+aby*acy+abz*acz,d3=d1-bb,d4=d2-bc;if(d3>=0&&d4<=d3)return away(1,0);
 const vc=d1*d4-d3*d2;if(vc<=0&&d1>=0&&d3<=0)return away(d1/(d1-d3),0);
 const d5=d1-bc,d6=d2-cc;if(d6>=0&&d5<=d6)return away(0,1);
 const vb=d5*d2-d1*d6;if(vb<=0&&d2>=0&&d6<=0)return away(0,d2/(d2-d6));
 const va=d3*d6-d5*d4;if(va<=0&&d4-d3>=0&&d5-d6>=0){const w=(d4-d3)/(d4-d3+d5-d6);return away(1-w,w);}
 const sum=va+vb+vc;return sum>0?away(vb/sum,vc/sum):Math.min(away(0,0),away(1,0),away(0,1));
}
