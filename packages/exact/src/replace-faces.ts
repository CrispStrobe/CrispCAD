// SPDX-License-Identifier: BSD-3-Clause
// Lays a flat face of a finished body on another plane (PLAN.md P49): the body grows or shrinks at that face until it ends there.
// The body is made too long at the face, and of the column between its shortest and longest state the part past the plane is cut off;
// whatever else of the body reaches past the plane stays.
import {t} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactSolid,Vec3} from '@crispcad/exact-kernel';

export interface FacePlane {readonly origin:Vec3;readonly normal:Vec3}
const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const failed=(message:string)=>new ExactKernelError('kernel-failure',message);

/** The slice taken off at the face, made longer until it ends `far` past the face (at `level` along `n`): for growing past a neighbour,
 * which would swallow it. Only a slice with straight sides keeps its outline that way. */
function straight(k:ExactKernel,slice:ExactSolid,n:Vec3,level:number,far:number,index:number):ExactSolid|undefined{
 const axis:Vec3=[n[1],-n[0],0],sine=Math.hypot(...axis),tilt=Math.atan2(sine,n[2])*180/Math.PI,unit=(sine>1e-12?axis.map(v=>v/sine):[1,0,0]) as unknown as Vec3;
 let up=tilt>1e-9?k.rotate(slice,unit,tilt):slice;const box=k.bbox(up),height=box.max[2]-box.min[2],{faces}=k.topology(up);
 // Straight: every side stands upright, so the slice is as large at its bottom as at its top.
 if(!faces.some(face=>face.name===`f${index}`)||Math.abs(box.max[2]-level)>1e-6*Math.max(1,Math.abs(level))||faces.some(face=>face.surface==='plane'?Math.abs(face.normal[2])>1e-9&&Math.abs(face.normal[2])<1-1e-9:face.surface!=='cylinder'))return undefined;
 // Shorter by half along its height it must fill just half: a lying cylinder does not.
 const cut=k.box([4*(box.max[0]-box.min[0])+1,4*(box.max[1]-box.min[1])+1,height/2]),own=k.bbox(cut);
 const half=k.intersect(up,k.translate(cut,[0,1].map(i=>(box.min[i]+box.max[i]-own.min[i]-own.max[i])/2).concat(box.min[2]-own.min[2]) as unknown as Vec3));
 if(Math.abs(k.volume(half)*2-k.volume(up))>1e-7*k.volume(up))return undefined;
 up=k.translate(up,[0,0,-box.min[2]]);up=k.scale(up,[1,1,(height+far)/height]);up=k.translate(up,[0,0,box.min[2]]);
 return tilt>1e-9?k.rotate(up,unit,-tilt):up;
}
/** `beyond` mm further out than the plane, measured across it. */
export function replaceFace(k:ExactKernel,solid:ExactSolid,index:number,plane:FacePlane,beyond=0):ExactSolid{
 const start=k.topology(solid),face=start.faces[index],length=Math.hypot(...plane.normal);
 if(face.surface!=='plane')throw failed(t('Only a flat face can be laid on another one.'));
 const n=face.normal,facing=Math.sign(dot(plane.normal,n))||1,m=plane.normal.map(v=>v/length*facing) as unknown as Vec3,slope=dot(m,n);
 if(slope<.05)throw failed(t('The two faces stand too steeply to each other: the face would never reach the other plane.'));
 const level=dot(m,plane.origin)+beyond,gaps=start.edges.filter(edge=>edge.faces.includes(index)).flatMap(edge=>edge.points).map(p=>(level-dot(m,p))/slope);
 const far=Math.max(...gaps),near=Math.min(...gaps),box=k.bbox(solid),size=Math.hypot(...box.max.map((v,i)=>v-box.min[i])),tiny=1e-7*Math.max(1,size);
 if(far<tiny&&near>-tiny)return solid;
 const marked=k.nameFaces(solid,start.faces.map((_,i)=>`f${i}`)),named=(part:ExactSolid)=>k.nameFaces(part,k.topology(part).faces.map(now=>{const i=/^f(\d+)$/.exec(now.name??'');return i?start.faces[Number(i[1])].name??'':'';}));
 const at=(by:number)=>{
  if(Math.abs(by)<tiny)return marked;
  try{const moved=k.offsetFaces(marked,{faceIndices:[index]},by);if(k.isValid(moved)&&k.solidCount(moved)===k.solidCount(solid)&&k.topology(moved).faces.some(now=>now.name===`f${index}`&&Math.abs(dot(now.normal,now.point)-dot(n,face.point)-by)<1e-5*Math.max(1,size)))return moved;}catch{/* said below */}
  throw failed(by>0?t('The face cannot grow that far: a neighbouring face ends before it.'):t('The face cannot go in that far: it would swallow a neighbouring face.'));
 };
 const spare=Math.max(.01,.01*size);
 // Level with each other: only a longer or shorter body.
 if(far-near<tiny)try{return named(at((far+near)/2));}catch(error){if(far<tiny)throw error;}
 const short=at(Math.min(0,near)-Math.min(spare,.001));
 let long:ExactSolid|undefined;try{long=at(Math.max(0,far)+spare);}catch(error){if(far<tiny)throw error;/* past a neighbour: a straight column instead */}
 let column:ExactSolid|undefined=long&&k.subtract(long,short);
 // The slice to make longer: down to `short` where the plane goes into the body, else as thick as the body allows.
 for(const depth of near<-tiny?[0]:[1,.1,.01]){
  if(column)break;
  try{column=straight(k,k.subtract(marked,depth?at(-depth*Math.min(1,.1*size)):short),n,dot(n,face.point),Math.max(0,far)+spare,index);}catch{/* thinner */}
 }
 if(!column)throw failed(t('The face cannot grow that far: a neighbouring face ends before it.'));
 // A block that begins at the plane and reaches past everything.
 const reach=4*(size+Math.abs(far)+spare),centre=box.min.map((v,i)=>(v+box.max[i])/2),above=level-dot(m,centre);
 const axis:Vec3=[-m[1],m[0],0],sine=Math.hypot(...axis);
 let block=k.box([reach,reach,reach]);const own=k.bbox(block);block=k.translate(block,[-(own.min[0]+own.max[0])/2,-(own.min[1]+own.max[1])/2,-own.min[2]]);
 if(sine>1e-12)block=k.rotate(block,axis.map(v=>v/sine) as unknown as Vec3,Math.atan2(sine,m[2])*180/Math.PI);else if(m[2]<0)block=k.rotate(block,[1,0,0],180);
 block=k.translate(block,centre.map((v,i)=>v+m[i]*above) as unknown as Vec3);
 block=k.nameFaces(block,k.topology(block).faces.map(now=>dot(now.normal,m)<-.999?`f${index}`:''));
 const result=long?k.subtract(long,k.intersect(column,block)):k.union(near<-tiny?short:marked,k.subtract(column,block));
 if(!k.isValid(result)||k.solidCount(result)!==k.solidCount(solid))throw failed(t('The exact kernel could not close the body at the other plane.'));
 return named(result);
}
