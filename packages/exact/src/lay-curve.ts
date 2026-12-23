// SPDX-License-Identifier: BSD-3-Clause
// A line laid onto a body (document version 98; core: laid-curve.ts): each of its points goes straight on until it meets the
// body. The display triangles say which face that is; the point itself is then found on the true surface. Where the line comes
// to another face it gets a point, a corner if it bends there; over a step it goes straight down the side. Where it runs
// beside the body for a while (over a hole, a slot, between two ribs) it falls into pieces.
import {MAX_LAID_PARTS,arcCircle,awayFrom,spacePath,t} from '@brickwright/cad-core';
import type {SpacePoint,SweepPath,Vec3} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactFaceInfo,ExactKernel,ExactSolid} from '@crispcad/exact-kernel';
import {facewiseMesh} from './face-mesh.js';

const sub=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add=(a:Vec3,b:Vec3,s=1):Vec3=>[a[0]+s*b[0],a[1]+s*b[1],a[2]+s*b[2]];
const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],size=(a:Vec3)=>Math.hypot(...a),unit=(a:Vec3):Vec3=>{const l=size(a)||1;return [a[0]/l,a[1]/l,a[2]/l];};
const invalid=(message:string):never=>{throw new ExactKernelError('invalid-input',message);};
/** Between two faces that run on smoothly the line keeps its direction to this angle. */
const SMOOTH=Math.PI/180,CLOSE=.005;
interface Hit {face:number;at:Vec3}
interface Run {from:number;to:number;face:number}
export interface LaidPiece {points:SpacePoint[];closed:boolean}

/** `down`: the way the line goes to the body (a unit vector). */
export function layCurve(k:ExactKernel,solid:ExactSolid,path:SweepPath,down:Vec3):{/** In the order of the line. */pieces:LaidPiece[];/** A part beside the body was left out. */cut:boolean}{
 const starts=path.segments.map((_,i)=>i?path.segments[i-1].to:path.start),count=path.segments.length,circles=path.segments.map((s,i)=>s.kind==='arc'?arcCircle(starts[i],s):undefined);
 /** A point of the line: segment i from g = i to i + 1. */
 const on=(g:number):Vec3=>{const i=Math.min(count-1,Math.max(0,Math.floor(g))),s=g-i,c=circles[i];return c?add(add(c.centre,c.x,Math.cos(c.angle*s)),c.y,Math.sin(c.angle*s)):add(starts[i],sub(path.segments[i].to,starts[i]),s);};
 const {min,max}=k.bbox(solid),reach=Math.hypot(...max.map((v,i)=>v-min[i])),mesh=facewiseMesh(k,solid,{tolerance:Math.max(1e-3,reach*2e-4),angleDeg:10,faces:true,bands:false});
 if(!mesh?.faceOf)throw new ExactKernelError('unsupported',t('The faces of this body could not be read.'));
 const faces=k.topology(solid).faces as readonly ExactFaceInfo[];
 // Seen along `down`: X and Y across it.
 const a=unit(Math.abs(down[2])<.9?[down[1],-down[0],0]:[0,down[2],-down[1]]),b:Vec3=[down[1]*a[2]-down[2]*a[1],down[2]*a[0]-down[0]*a[2],down[0]*a[1]-down[1]*a[0]];
 const sample=Array.from({length:count*16+1},(_,i)=>on(i/16)).map(p=>[dot(p,a),dot(p,b)]),low=[0,1].map(i=>Math.min(...sample.map(p=>p[i]))-reach*.01),high=[0,1].map(i=>Math.max(...sample.map(p=>p[i]))+reach*.01);
 const triangles:number[][]=[],{positions,indices,faceOf}=mesh;
 for(let n=0;n<indices.length/3;n++){
  const c=[0,1,2].map(j=>{const v=3*indices[3*n+j],p=[positions[v],positions[v+1],positions[v+2]];return [dot(p,a),dot(p,b),-dot(p,down)];});
  if([0,1].some(i=>c.every(p=>p[i]<low[i])||c.every(p=>p[i]>high[i])))continue;
  const area=(c[1][0]-c[0][0])*(c[2][1]-c[0][1])-(c[1][1]-c[0][1])*(c[2][0]-c[0][0]);if(Math.abs(area)<1e-14)continue;
  triangles.push([...c[0],...c[1],...c[2],area,faceOf[n]]);
 }
 const over=(p:Vec3):Hit|undefined=>{
  const x=dot(p,a),y=dot(p,b);let best=-Infinity,face=-1;
  for(const q of triangles){
   const w1=((x-q[0])*(q[7]-q[1])-(y-q[1])*(q[6]-q[0]))/q[9],w2=((q[3]-q[0])*(y-q[1])-(q[4]-q[1])*(x-q[0]))/q[9];if(w1<-1e-9||w2<-1e-9||w1+w2>1+1e-9)continue;
   const h=q[2]+w1*(q[5]-q[2])+w2*(q[8]-q[2]);if(h>best+1e-9){best=h;face=q[10];}
  }
  return face<0?undefined:{face,at:add(add(add([0,0,0],a,x),b,y),down,-best)};
 };
 /** The point on the true surface under a point of the triangles: from tangent plane to tangent plane. */
 const settle=({face,at}:Hit):Vec3=>{
  const info=faces[face];if(info.surface==='plane'){const d=dot(down,info.normal);return Math.abs(d)<1e-9?at:add(at,down,dot(sub([...info.point] as Vec3,at),info.normal)/d);}
  let p=at;for(let i=0;i<12;i++){const c=k.sheet.curvatureAt(solid,face,p),d=dot(down,c.normal);if(Math.abs(d)<1e-4)break;const step=dot(sub([...c.point] as Vec3,p),c.normal)/d;if(Math.abs(step)>reach*.05)break;p=add(p,down,step);if(Math.abs(step)<1e-9)break;}
  return p;
 };
 // Which face lies under which part of the line.
 const known=new Map<number,Hit|undefined>(),hit=(g:number)=>{if(!known.has(g))known.set(g,over(on(g)));return known.get(g);},faceAt=(g:number)=>hit(g)?.face??-1;
 const breaks:number[]=[];
 const part=(x:number,y:number)=>{const f=faceAt(x),g=faceAt(y);if(f===g)return;if(y-x<1e-9){breaks.push((x+y)/2);return;}const m=(x+y)/2;part(x,m);part(m,y);};
 const runs:Run[]=[];
 for(let i=0;i<count;i++){
  const c=circles[i],length=c?c.angle*size(c.x):size(sub(path.segments[i].to,starts[i])),n=Math.min(128,Math.max(16,Math.ceil(length/reach*100),c?Math.ceil(c.angle/.1):0));
  breaks.length=0;for(let j=0;j<n;j++)part(i+j/n,i+(j+1)/n);
  const ends=[i,...breaks,i+1];for(let j=0;j+1<ends.length;j++)if(ends[j+1]-ends[j]>1e-8)runs.push({from:ends[j],to:ends[j+1],face:faceAt((ends[j]+ends[j+1])/2)});
 }
 const off=(r:Run)=>r.face<0;
 // A gap narrower than rounding is none.
 for(let i=runs.length-1;i>=0;i--)if(off(runs[i])&&size(sub(on(runs[i].to),on(runs[i].from)))<1e-4&&runs[i].to-runs[i].from<.5)runs.splice(i,1);
 // A closed line that lies on the body in part starts where it comes onto it.
 const cut=runs.some(off),ring=size(sub(on(count),path.start))<1e-7;if(ring&&cut&&!off(runs[0])){const first=runs.findIndex(off);runs.push(...runs.splice(0,first));}
 const groups:Run[][]=[];runs.forEach((r,i)=>{if(off(r))return;if(!i||off(runs[i-1]))groups.push([]);groups[groups.length-1].push(r);});
 // What only touches a corner of the body is no piece.
 const parts=groups.filter(g=>g.some(r=>size(sub(on(r.to),on(g[0].from)))>.02||r.to-r.from>.5));
 if(!parts.length)invalid(t('The line does not lie over the body.'));
 if(parts.length>MAX_LAID_PARTS||parts.some(g=>g.length>120))throw new ExactKernelError('unsupported',t('The line crosses too many faces.'));
 // Just inside a run, so that a point at its end belongs to its own face.
 const spot=(r:Run,s:number):Vec3=>{const g=r.from+(r.to-r.from)*Math.max(1e-7,Math.min(1-1e-7,s)),at=over(on(g));return settle(at&&at.face===r.face?at:{face:r.face,at:at?.at??hit((r.from+r.to)/2)!.at});};
 const lay=(runs:readonly Run[],ring:boolean):LaidPiece=>{
  const ends=runs.map(r=>({a:spot(r,0),b:spot(r,1),in:unit(sub(spot(r,2e-3),spot(r,0))),out:unit(sub(spot(r,1),spot(r,1-2e-3)))}));
  const straight=runs.map(r=>faces[r.face].surface==='plane'&&!circles[Math.floor((r.from+r.to)/2)]),want=runs.map((r,i)=>straight[i]?1:4);
  const meets=(i:number)=>{const j=(i+1)%runs.length,gap=size(sub(ends[i].b,ends[j].a));return {gap,smooth:gap<CLOSE&&size(sub(ends[i].out,ends[j].in))<SMOOTH};};
  let points:SpacePoint[]=[];
  for(let round=0;;round++){
   points=[];const first:number[]=[];
   runs.forEach((r,i)=>{
    const before=i||ring?meets((i+runs.length-1)%runs.length):undefined;
    first.push(points.length);points.push({at:before&&before.gap<CLOSE?ends[i].a.map((v,j)=>(v+ends[(i+runs.length-1)%runs.length].b[j])/2) as Vec3:ends[i].a,...(before?.smooth?{smooth:true as const}:{}),...(straight[i]?{straight:true as const}:{})});
    // Closer together towards a corner, where nothing says which way the line goes on.
    for(let j=1;j<want[i];j++)points.push({at:spot(r,(1-Math.cos(Math.PI*j/want[i]))/2),smooth:true});
    if(i+1<runs.length||ring){if(meets(i).gap>=CLOSE)points.push({at:ends[i].b,straight:true});}else points.push({at:ends[i].b});
   });
   const line=spacePath({kind:'space',id:'laid',points,...(ring?{closed:true as const}:{})},v=>v as number),list=line.segments,begin=(i:number)=>i?list[i-1].to:line.start;let done=true;
   runs.forEach((r,i)=>{
    if(straight[i])return;const from=line.from[first[i]],last=first[i]+want[i],to=line.from[last]??list.length;let worst=0;
    for(let j=0;j<want[i];j++){const s=(1-Math.cos(Math.PI*(j+.5)/want[i]))/2,p=spot(r,s);let near=Infinity;for(let q=from;q<to;q++)near=Math.min(near,awayFrom(p,begin(q),list[q]));worst=Math.max(worst,near);}
    if(worst>.01&&want[i]<64){want[i]*=2;done=false;}
   });
   if(done||round>5)break;
  }
  return {points,closed:ring};
 };
 return {pieces:parts.map(g=>lay(g,ring&&!cut)),cut};
}
