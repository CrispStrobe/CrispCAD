// SPDX-License-Identifier: BSD-3-Clause
// Moves and turns a hole, a pocket or a boss of a finished body (PLAN.md P48). The body is closed without it (`bare`), what
// was missing or added there becomes a body of its own (`tool`), and that is cut out or joined again in its new place.
import {t} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactSolid,Vec3} from '@crispcad/exact-kernel';

export interface FaceMove {
 readonly shift:Vec3;
 /** About `axis` through `through`, or through the middle of what is moved. */
 readonly turn?:{readonly axis:Vec3;readonly angle:number;readonly through?:Vec3};
}
const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a:readonly number[],b:readonly number[]):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
/** `v` turned by `degrees` about the unit vector `axis` (Rodrigues). */
function turned(v:readonly number[],axis:Vec3,degrees:number):Vec3{
 const a=degrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a),d=dot(axis,v)*(1-c),x=[axis[1]*v[2]-axis[2]*v[1],axis[2]*v[0]-axis[0]*v[2],axis[0]*v[1]-axis[1]*v[0]];
 return [0,1,2].map(i=>v[i]*c+x[i]*s+axis[i]*d) as unknown as Vec3;
}
/** The body closed over these faces. The kernel wants a rounded foot or rim taken off first, then what it rounded: round faces with
 * two bends first, then also cylinders, which round straight edges. */
function closedWithout(k:ExactKernel,solid:ExactSolid,chosen:readonly number[]):ExactSolid|undefined{
 try{return k.removeFaces(solid,{faceIndices:chosen});}catch{/* in two steps */}
 const {faces}=k.topology(solid);
 for(const rounds of [['torus','revolution','sphere','bspline','offset','other'],['torus','revolution','sphere','bspline','offset','other','cylinder']]){
  const first=chosen.filter(index=>rounds.includes(faces[index].surface));if(!first.length||first.length===chosen.length)continue;
  try{const sharp=k.removeFaces(solid,{faceIndices:first});return k.removeFaces(sharp,{faceIndices:k.topology(sharp).faces.filter(face=>/^m/.test(face.name??'')).map(face=>face.index)});}catch{/* the next */}
 }
 return undefined;
}
const failed=(message:string)=>new ExactKernelError('kernel-failure',message);

export function moveFaces(k:ExactKernel,solid:ExactSolid,faces:readonly number[],{shift,turn}:FaceMove):ExactSolid{
 if(!turn&&!shift.some(v=>v))return solid;
 const chosen=new Set(faces),own=k.topology(solid).faces.map(face=>face.name),cannot=()=>failed(t('These faces cannot be moved: choose all faces of one hole, pocket or boss, also its rounded edges.'));
 // Every face carries its number while the parts are taken apart, so the closing faces of the tool are known; then its name again.
 const numbered=k.nameFaces(solid,own.map((_,i)=>`${chosen.has(i)?'m':'b'}${i}`));
 const named=(part:ExactSolid)=>k.nameFaces(part,k.topology(part).faces.map(face=>{const i=/^[mb](\d+)$/.exec(face.name??'');return i?own[Number(i[1])]??'':'';}));
 const bare0=closedWithout(k,numbered,[...chosen]);if(!bare0)throw cannot();
 let bare=bare0;
 const whole=k.volume(solid),closed=k.volume(bare),hollow=closed>whole;
 if(!k.isValid(bare)||Math.abs(closed-whole)<1e-9*Math.max(1,whole))throw cannot();
 let tool=hollow?k.subtract(bare,numbered):k.subtract(numbered,bare);
 // Closing a body can fill or take away more than what was chosen; then the parts do not add up.
 if(!k.isValid(tool)||Math.abs(k.volume(tool)-Math.abs(closed-whole))>1e-6*Math.max(1,whole))throw cannot();
 const box=k.bbox(tool),middle=box.min.map((v,i)=>(v+box.max[i])/2) as unknown as Vec3,about=turn?.through??middle;
 const place=(p:readonly number[]):Vec3=>{const q=turn?turned(sub(p,about),turn.axis,turn.angle):sub(p,about);return [q[0]+about[0]+shift[0],q[1]+about[1]+shift[1],q[2]+about[2]+shift[2]];};
 const way=(n:Vec3)=>turn?turned(n,turn.axis,turn.angle):n;
 // The faces that close the tool must still reach the body's surface in the new place, or a skin stays over a hole and a gap
 // under a boss. A flat one is pushed out by exactly what it falls short, a bent one by as far as it moves.
 const size=Math.hypot(...sub(box.max,box.min)),isCap=(face:{name:string|null})=>!/^m/.test(face.name??'');
 const outline=(topology:ReturnType<ExactKernel['topology']>,index:number)=>topology.edges.filter(edge=>edge.faces.includes(index)).flatMap(edge=>edge.points);
 const extend=(indices:number[],by:number)=>{try{tool=k.offsetFaces(tool,{faceIndices:indices},by);}catch{
  // A rounded foot or rim runs out into the face it stands on; past that face it has no shape.
  const now=k.topology(tool),bent=now.edges.some(edge=>edge.faces.some(i=>indices.includes(i))&&edge.faces.some(i=>['torus','revolution','sphere','bspline','other'].includes(now.faces[i].surface)));
  throw failed(bent?t('With a rounded foot or rim it can only move along the face it stands on. Take the rounding off first and add it again afterwards.'):t('It cannot be made long enough to reach the body in its new place.'));
 }};
 {
  const start=k.topology(tool),bent=start.faces.filter(face=>isCap(face)&&face.surface!=='plane').map(face=>face.index);
  const far=Math.max(0,...bent.flatMap(index=>outline(start,index)).map(p=>Math.hypot(...sub(place(p),p))));
  if(far>1e-7)extend(bent,far);
 }
 // Where the body's own faces lie, which the closing faces must reach.
 const level=new Map(k.topology(tool).faces.filter(face=>isCap(face)&&face.surface==='plane').map(face=>[face.name,dot(face.normal,face.point)]));
 for(let round=0;;round++){
  const now=k.topology(tool),short=now.faces.flatMap(face=>{
   if(!isCap(face)||face.surface!=='plane')return [];
   const by=level.get(face.name)!-Math.min(...outline(now,face.index).map(p=>dot(face.normal,place(p))));
   return by>1e-7*Math.max(1,size)?[{face,by}]:[];
  })[0];
  if(!short)break;
  const slope=dot(short.face.normal,way(short.face.normal));
  if(slope<.05||round>=64)throw failed(t('Turned this far it no longer meets the face it stands on. Turn it by less.'));
  extend([short.face.index],short.by/slope+Math.max(.01,.01*size));
 }
 // A closing face that is still there after a cut is a skin inside the body.
 const skin='closing-face';
 tool=k.nameFaces(tool,k.topology(tool).faces.map(face=>isCap(face)?skin:own[Number(face.name!.slice(1))]??''));bare=named(bare);
 if(turn)tool=k.rotate(tool,turn.axis,turn.angle,about);
 if(shift.some(v=>v))tool=k.translate(tool,shift);
 const result=hollow?k.subtract(bare,tool):k.union(bare,tool),after=k.volume(result);
 if(hollow&&closed-after<1e-9*Math.max(1,closed))throw failed(t('In its new place it no longer touches the body.'));
 if(!hollow&&k.solidCount(result)>k.solidCount(bare))throw failed(t('In its new place it no longer touches the body.'));
 if(hollow&&k.solidCount(result)>k.solidCount(solid))throw failed(t('In its new place it would cut the body into pieces.'));
 if(hollow&&k.topology(result).faces.some(face=>face.name===skin))throw failed(t('It cannot be made long enough to reach the body in its new place.'));
 if(!k.isValid(result))throw failed(t('The exact kernel could not put it together again in its new place.'));
 return hollow?result:k.nameFaces(result,k.topology(result).faces.map(face=>face.name===skin?'':face.name));
}
