// SPDX-License-Identifier: BSD-3-Clause
// Picking exact faces directly in the 3D view, for mates. The exact kernel returns each body's faces
// as triangles tagged with the face they belong to (the `faces` operation with `faceMesh`, in world
// millimetres, the display tessellation face by face). A tap casts a ray from the camera; the nearest
// triangle it crosses, over every body offered, names the face. So a face hidden behind another body,
// or behind the body's own front, never takes the tap. The picked faces are drawn over the model.
import * as THREE from 'three';
import type {MateFaceMesh} from '@brickwright/cad-core';

/** One body's faces offered for picking. */
export interface PickableFaces {readonly body:string;readonly mesh:MateFaceMesh}
/** Where a ray first meets one of the bodies' faces: `face` is the position in the body's face list,
 * -1 for a face without a stable name (a fillet's round). */
export interface FaceHit {readonly body:string;readonly face:number;readonly distance:number;readonly point:readonly [number,number,number]}

interface Prepared {readonly body:string;readonly mesh:MateFaceMesh;readonly min:readonly number[];readonly max:readonly number[]}
/** Bodies with their bounding boxes, for `faceAt`. */
export function prepareFaces(bodies:readonly PickableFaces[]):readonly Prepared[]{
 return bodies.map(({body,mesh})=>{
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity],p=mesh.positions;
  for(let i=0;i<p.length;i+=3)for(let j=0;j<3;j++){min[j]=Math.min(min[j],p[i+j]);max[j]=Math.max(max[j],p[i+j]);}
  return {body,mesh,min,max};
 });
}
function boxHit(origin:readonly number[],direction:readonly number[],min:readonly number[],max:readonly number[],slack:number){
 let near=-Infinity,far=Infinity;
 for(let j=0;j<3;j++){
  const lo=min[j]-slack,hi=max[j]+slack;
  if(Math.abs(direction[j])<1e-12){if(origin[j]<lo||origin[j]>hi)return false;continue;}
  const a=(lo-origin[j])/direction[j],b=(hi-origin[j])/direction[j];
  near=Math.max(near,Math.min(a,b));far=Math.min(far,Math.max(a,b));
 }
 return near<=far&&far>=0;
}
/** Every named face the ray crosses, nearest first, each once: also those behind the front one. */
export function facesAlong(bodies:readonly Prepared[],origin:readonly number[],direction:readonly number[],most=6):FaceHit[]{
 const found:FaceHit[]=[];let from=[...origin],passed=0;
 for(let guard=0;guard<40&&found.length<most;guard++){
  const hit=faceAt(bodies,from,direction);if(!hit)break;
  if(hit.face>=0&&!found.some(other=>other.body===hit.body&&other.face===hit.face))found.push({...hit,distance:hit.distance+passed});
  const step=hit.distance+1e-4;passed+=step;from=from.map((v,i)=>v+direction[i]*step);
 }
 return found;
}
/** The face the ray from `origin` along the unit `direction` meets first, over all bodies (both
 * sides of each triangle count, so a tap from inside a body still names a face). */
export function faceAt(bodies:readonly Prepared[],origin:readonly number[],direction:readonly number[]):FaceHit|undefined{
 let best:FaceHit|undefined;
 for(const {body,mesh,min,max} of bodies){
  if(!boxHit(origin,direction,min,max,1e-6))continue;
  const p=mesh.positions,ix=mesh.indices;
  for(let k=0;k<ix.length;k+=3){
   const a=ix[k]*3,b=ix[k+1]*3,c=ix[k+2]*3;
   const e1x=p[b]-p[a],e1y=p[b+1]-p[a+1],e1z=p[b+2]-p[a+2],e2x=p[c]-p[a],e2y=p[c+1]-p[a+1],e2z=p[c+2]-p[a+2];
   const hx=direction[1]*e2z-direction[2]*e2y,hy=direction[2]*e2x-direction[0]*e2z,hz=direction[0]*e2y-direction[1]*e2x;
   const det=e1x*hx+e1y*hy+e1z*hz;
   if(Math.abs(det)<1e-14)continue;
   const inv=1/det,sx=origin[0]-p[a],sy=origin[1]-p[a+1],sz=origin[2]-p[a+2];
   const u=(sx*hx+sy*hy+sz*hz)*inv;if(u<0||u>1)continue;
   const qx=sy*e1z-sz*e1y,qy=sz*e1x-sx*e1z,qz=sx*e1y-sy*e1x;
   const v=(direction[0]*qx+direction[1]*qy+direction[2]*qz)*inv;if(v<0||u+v>1)continue;
   const distance=(e2x*qx+e2y*qy+e2z*qz)*inv;
   if(distance<0||best&&distance>=best.distance)continue;
   best={body,face:mesh.face[k/3],distance,point:[origin[0]+direction[0]*distance,origin[1]+direction[1]*distance,origin[2]+direction[2]*distance]};
  }
 }
 return best;
}
/** One point on each named face of each body (the centroid of one of its largest triangles that the
 * view ray through it reaches first), with the screen position `project` gives it: where a test or an
 * assistive tool can tap that face. `ray` gives the view ray through a world point (from the eye for a
 * perspective camera, along the view for an orthographic one). Faces hidden from here are left out. */
export function faceTargets(bodies:readonly Prepared[],ray:(point:readonly number[])=>{origin:readonly number[];direction:readonly number[]},project:(point:readonly number[])=>readonly [number,number]|undefined,perFace=6){
 const targets:{body:string;face:number;x:number;y:number}[]=[];
 for(const {body,mesh} of bodies){
  const p=mesh.positions,ix=mesh.indices,byFace=new Map<number,{k:number;area:number}[]>();
  for(let k=0;k<ix.length/3;k++){
   const face=mesh.face[k];if(face<0)continue;
   const a=ix[3*k]*3,b=ix[3*k+1]*3,c=ix[3*k+2]*3;
   const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2],vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2];
   const area=Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx)/2;
   (byFace.get(face)??byFace.set(face,[]).get(face)!).push({k,area});
  }
  for(const [face,triangles] of byFace){
   for(const {k} of triangles.sort((x,y)=>y.area-x.area).slice(0,perFace)){
    const a=ix[3*k]*3,b=ix[3*k+1]*3,c=ix[3*k+2]*3;
    const centre=[0,1,2].map(j=>(p[a+j]+p[b+j]+p[c+j])/3),{origin,direction}=ray(centre);
    const hit=faceAt(bodies,origin,direction);
    if(!hit||hit.body!==body||hit.face!==face)continue;
    const xy=project(centre);if(!xy)continue;
    targets.push({body,face,x:Math.round(xy[0]),y:Math.round(xy[1])});break;
   }
  }
 }
 return targets;
}

/** Picked faces drawn over the model: the first in one colour, the second in another. */
export function createFaceOverlay(scene:THREE.Scene,bodies:readonly PickableFaces[],colours:readonly number[]=[0x4fb3ff,0xfac15a]){
 const group=new THREE.Group();group.name='face-pick-overlay';group.renderOrder=3;scene.add(group);
 const materials=colours.map(color=>new THREE.MeshBasicMaterial({color,transparent:true,opacity:.85,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
 const clear=()=>{for(const child of [...group.children]){group.remove(child);(child as THREE.Mesh).geometry.dispose();}};
 return {
  /** Draw `picks`, each in the colour of its `tone`, else of its place in the list. */
  paint(picks:readonly {body:string;face:number;tone?:number}[],opacity=.85){
   for(const material of materials)material.opacity=opacity;
   clear();
   picks.forEach((pick,order)=>{
    const source=bodies.find(b=>b.body===pick.body)?.mesh;if(!source||pick.face<0)return;
    const indices:number[]=[];
    for(let k=0;k<source.face.length;k++)if(source.face[k]===pick.face)indices.push(source.indices[3*k],source.indices[3*k+1],source.indices[3*k+2]);
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(source.positions,3));geometry.setIndex(indices);
    const mesh=new THREE.Mesh(geometry,materials[Math.min(pick.tone??order,materials.length-1)]);mesh.renderOrder=3;group.add(mesh);
   });
  },
  dispose(){clear();scene.remove(group);for(const m of materials)m.dispose();},
 };
}
export type FaceOverlay=ReturnType<typeof createFaceOverlay>;
