// SPDX-License-Identifier: BSD-3-Clause
// The edges and faces of one body, for selecting them in the 3D view and for modelling tools: the
// exact kernel's listing (the numbers the `edges` command shows, stable references, face names) in
// world millimetres, with the body's surface as triangles tagged by face. Read once per model state;
// the kernel loads on the first read, which only happens when the user asks for an edge or a face.
import {constructionInputs,featureFaceSources,featureValue,localToWorldPoint,loftBodies,modelInputs,t,worldToLocalPoint} from '@brickwright/cad-core';
import type {CadDocument,ExactBodyEdge,ExactCommandHost,ExactFaceSelector,MateFaceGeometry,MateFaceMesh,SolidNode,Vec3} from '@brickwright/cad-core';

export interface BodyParts {
 /** The body that was read: a top-level one, or the body an exact feature works on. */
 readonly body:string;
 /** Edges in listing order, points in world millimetres. */
 readonly edges:readonly (Omit<ExactBodyEdge,'points'>&{readonly points:readonly Vec3[]})[];
 /** Named faces, also those that exact features made (`makerOf`), as the kernel lists them: in the frame the body is placed in (world for a top-level
  * body), which is also the frame of a feature on it. A face without a name of its own is in `mesh` as face -1. */
 readonly faces:readonly MateFaceGeometry[];
 /** Absent when the body has more triangles than picking takes. */
 readonly mesh?:MateFaceMesh;
}

/** The nodes above `id` up to its top-level body, innermost first: their transforms place it. */
export function enclosingNodes(doc:CadDocument,id:string):SolidNode[]{
 const parents:SolidNode[]=[];
 for(let child=id,guard=0;!doc.roots.includes(child)&&guard<64;guard++){
  const parent=Object.values(doc.nodes).find(node=>constructionInputs(node).includes(child));
  if(!parent)break;
  parents.push(parent);child=parent.id;
 }
 return parents;
}
const placed=(point:readonly number[],parents:readonly SolidNode[]):Vec3=>parents.reduce((p,node)=>localToWorldPoint(p,node.transform),[point[0],point[1],point[2]] as Vec3);
/** A point as the kernel lists it for `id` (in its parent's frame), in world millimetres. */
/** The other way: a world point in the frame a body is placed in. */
export const fromWorld=(doc:CadDocument,id:string,point:readonly number[]):Vec3=>enclosingNodes(doc,id).reduceRight<Vec3>((p,node)=>node.transform?worldToLocalPoint(p,node.transform):p,[point[0],point[1],point[2]]);
export const inWorld=(doc:CadDocument,id:string,point:readonly number[]):Vec3=>placed(point,enclosingNodes(doc,id));

/** The model with `id` as its only body, so the kernel can list the faces of a feature's input. */
export function isolated(doc:CadDocument,id:string):CadDocument{
 const keep=new Set<string>(),visit=(key:string)=>{if(keep.has(key))return;keep.add(key);modelInputs(doc.nodes[key]).forEach(visit);};
 visit(id);
 const {joints:_j,tracers:_t,drawings:_d,assembly:_a,modelSource:_m,...rest}=doc as CadDocument&Record<string,unknown>;
 // A linked instance's part must stay a body of its own.
 const parts=[...keep].flatMap(key=>{const node=doc.nodes[key];return node.kind==='instance'&&node.source!==id?[node.source]:node.kind==='loft'?loftBodies(node).filter(body=>body!==id):[];});
 return {...rest,roots:[id,...new Set(parts)],nodes:Object.fromEntries([...keep].map(key=>[key,doc.nodes[key]])),
  ...(doc.parametric?{parametric:{...doc.parametric,bindings:doc.parametric.bindings.filter(binding=>keep.has(binding.nodeId))}}:{})} as CadDocument;
}

/** Read the edges and faces of `id` on the exact kernel. */
export async function readBodyParts(host:ExactCommandHost,doc:CadDocument,id:string,signal?:AbortSignal):Promise<BodyParts>{
 const parents=enclosingNodes(doc,id),alone=doc.roots.includes(id)?doc:isolated(doc,id);
 const [edges,faces]=await Promise.all([
  host.run({operation:'edges',document:alone,bodies:[id]},signal),
  host.run({operation:'faces',document:alone,bodies:[id],faceMesh:true},signal),
 ]);
 if(edges.operation!=='edges'||faces.operation!=='faces')throw new Error(t('The exact kernel returned an unexpected result.'));
 const surface=faces.bodies[0],mesh=surface?.mesh;
 let world=mesh;
 if(mesh&&parents.length){
  const positions=new Float32Array(mesh.positions.length);
  for(let i=0;i<positions.length;i+=3)positions.set(placed([mesh.positions[i],mesh.positions[i+1],mesh.positions[i+2]],parents),i);
  world={...mesh,positions};
 }
 return {body:id,edges:(edges.bodies[0]?.edges??[]).map(edge=>({...edge,points:edge.points.map(point=>placed(point,parents))})),faces:surface?.faces??[],...(world?{mesh:world}:{})};
}

/** Keeps the listing of the bodies asked for while the model stays the same. */
export function createPartsCache(host:()=>ExactCommandHost){
 let doc:CadDocument|undefined;const read=new Map<string,Promise<BodyParts>>();
 return {
  read(document:CadDocument,id:string,signal?:AbortSignal):Promise<BodyParts>{
   if(doc!==document){doc=document;read.clear();}
   const known=read.get(id);if(known)return known;
   const parts=readBodyParts(host(),document,id,signal);
   read.set(id,parts);parts.catch(()=>{if(read.get(id)===parts)read.delete(id);});
   return parts;
  },
 };
}

/** How a feature names face `face` so that it finds it again after a change: by its outward normal, the
 * outermost flat face that way. Undefined for a curved face or one with another flat face in front. */
export function outermostFace(parts:BodyParts,face:number):ExactFaceSelector|undefined{
 const given=parts.faces[face];if(given?.surface!=='plane')return undefined;
 const along=(point:Vec3,normal:Vec3)=>point[0]*normal[0]+point[1]*normal[1]+point[2]*normal[2];
 if(parts.faces.some((other,i)=>i!==face&&other.surface==='plane'&&along(other.normal,given.normal)>1-1e-9&&along(other.point,given.normal)>=along(given.point,given.normal)-1e-6))return undefined;
 // 1 and 0 exactly where the kernel computed them to rounding, as the commands write them.
 return {faceNormal:given.normal.map(v=>Math.abs(v-Math.round(v))<1e-12?Math.round(v)+0:v) as Vec3,outermost:true};
}

/** Indices of the edges that bound face `face` (an index into `parts.faces`) and can be chosen. */
export function edgesOfFace(parts:BodyParts,face:number):number[]{
 const name=parts.faces[face]?.name;
 return parts.edges.flatMap((edge,i)=>name&&edge.reference?.faces.includes(name)?[i]:[]);
}

/** Squared distance from a point to a triangle (corners at offsets a, b, c of `p`). */
function triangleDistance2(p:ArrayLike<number>,a:number,b:number,c:number,q:readonly number[]):number{
 const ab=[p[b]-p[a],p[b+1]-p[a+1],p[b+2]-p[a+2]],ac=[p[c]-p[a],p[c+1]-p[a+1],p[c+2]-p[a+2]],dot=(u:readonly number[],v:readonly number[])=>u[0]*v[0]+u[1]*v[1]+u[2]*v[2];
 const at=(v:number,w:number)=>{const x=p[a]+v*ab[0]+w*ac[0]-q[0],y=p[a+1]+v*ab[1]+w*ac[1]-q[1],z=p[a+2]+v*ab[2]+w*ac[2]-q[2];return x*x+y*y+z*z;};
 const ap=[q[0]-p[a],q[1]-p[a+1],q[2]-p[a+2]],d1=dot(ab,ap),d2=dot(ac,ap);if(d1<=0&&d2<=0)return at(0,0);
 const bp=[q[0]-p[b],q[1]-p[b+1],q[2]-p[b+2]],d3=dot(ab,bp),d4=dot(ac,bp);if(d3>=0&&d4<=d3)return at(1,0);
 const vc=d1*d4-d3*d2;if(vc<=0&&d1>=0&&d3<=0)return at(d1/(d1-d3),0);
 const cp=[q[0]-p[c],q[1]-p[c+1],q[2]-p[c+2]],d5=dot(ab,cp),d6=dot(ac,cp);if(d6>=0&&d5<=d6)return at(0,1);
 const vb=d5*d2-d1*d6;if(vb<=0&&d2>=0&&d6<=0)return at(0,d2/(d2-d6));
 const va=d3*d6-d5*d4;if(va<=0&&d4-d3>=0&&d5-d6>=0){const w=(d4-d3)/(d4-d3+d5-d6);return at(1-w,w);}
 const sum=va+vb+vc;return sum?at(vb/sum,vc/sum):at(0,0);
}
/** The triangle of a mesh nearest to `point` among `triangles` (all by default), and its distance. */
export function nearestTriangle(positions:ArrayLike<number>,indices:ArrayLike<number>,point:readonly number[],triangles?:readonly number[]):{triangle:number;distance:number}{
 let triangle=-1,best=Infinity;
 const count=triangles?triangles.length:indices.length/3;
 for(let n=0;n<count;n++){
  const k=triangles?triangles[n]:n,d=triangleDistance2(positions,3*indices[3*k],3*indices[3*k+1],3*indices[3*k+2],point);
  if(d<best){best=d;triangle=k;}
 }
 return {triangle,distance:Math.sqrt(best)};
}

/** The exact feature that a face's name says made it (a round, a bevel, an inner wall), or undefined. Copies a
 * pattern made are left out: their feature is not theirs alone to change. */
export function makerOf(parts:Pick<BodyParts,'faces'>,face:number):string|undefined{
 const name=parts.faces[face]?.name;
 // The round of a flange or fold: its tool. Their flat sides are sides of the sheet, to be chosen.
 const bend=name&&/^([^/:]+):gfb[io]\d+$/.exec(name);if(bend)return bend[1];
 return name&&featureFaceSources(name)&&!name.slice(0,name.indexOf(':')).includes('/')?name.slice(0,name.indexOf(':')):undefined;
}
/** The draft that tilted a face of a listed body, seen from the body's outermost features inwards, or undefined. */
export function tiltedBy(doc:CadDocument,parts:BodyParts,face:number):string|undefined{
 const given=parts.faces[face];if(!given)return undefined;
 // A feature names directions in its own frame; `place` turns them into the listing's.
 let place=(normal:Vec3):Vec3=>normal;
 for(let node:SolidNode|undefined=doc.nodes[parts.body];node?.kind==='exact-feature';node=doc.nodes[node.source]){
  const {transform}=node,outer=place,own=(normal:Vec3):Vec3=>{const a=localToWorldPoint([0,0,0],transform),b=localToWorldPoint(normal,transform);return outer([b[0]-a[0],b[1]-a[1],b[2]-a[2]]);},angle=node.size;
  if(node.operation==='draft'&&(node.faces??[]).some(choice=>{
   if('face' in choice)return choice.face===given.name;
   // Chosen by the direction it had before: it leans from that by the angle now.
   if(given.surface!=='plane')return false;
   const was=own(choice.faceNormal),lean=Math.acos(Math.max(-1,Math.min(1,was.reduce((sum,v,k)=>sum+v*given.normal[k],0)/Math.hypot(...was))))*180/Math.PI;
   try{return Math.abs(lean-Math.abs(featureValue(angle,doc,'deg')))<.01;}catch{return false;}
  }))return node.id;
  place=own;
 }
 return undefined;
}

/** How far (mm) a point may lie from a stored result's triangles and still be on it. */
const ON_SURFACE_MM=.06;
/**
 * The exact feature that made the face at a world point of body `root`: the fillet's round, the
 * chamfer's flat, the shell's inner wall. The point lies on the stored result of that feature and
 * on none of the features it was built on. Undefined when that cannot be told (a copy made by a
 * pattern or a mirror).
 */
export function exactFeatureAt(doc:CadDocument,root:string,point:Vec3):string|undefined{
 const features:{id:string;on:boolean;below:string[]}[]=[];
 const visit=(id:string,at:Vec3):string[]=>{
  const node=doc.nodes[id];if(!node)return [];
  const local=worldToLocalPoint(at,node.transform),below=constructionInputs(node).flatMap(input=>visit(input,local));
  if(node.kind!=='exact-feature')return below;
  const on=!!node.display&&nearestTriangle(node.display.positions,node.display.indices,local).distance<=ON_SURFACE_MM;
  features.push({id,on,below});return [id,...below];
 };
 visit(root,point);
 const hit=features.filter(feature=>feature.on&&!features.some(other=>other.on&&feature.below.includes(other.id)));
 if(hit.length===1)return hit[0].id;
 return features.length===1?features[0].id:undefined;
}
