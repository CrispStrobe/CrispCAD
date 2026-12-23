// SPDX-License-Identifier: BSD-3-Clause
// The curves in which two bodies cut through each other (document version 100; core: laid-curve.ts). What the bodies have in
// common has an edge wherever the skin of one runs through the skin of the other: those between a face of the first and a
// face of the second. The kernel lists points of these edges for the eye; each is set on both surfaces again, and edges that
// go on from one another become one curve.
import {MAX_LAID_PARTS,t} from '@brickwright/cad-core';
import type {Vec3} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactEdgeInfo,ExactFaceInfo,ExactKernel,ExactSolid} from '@crispcad/exact-kernel';
import {facewiseMesh} from './face-mesh.js';
import {fitCurve} from './fit-curve.js';
import type {LaidPiece} from './fit-curve.js';

const sub=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add=(a:Vec3,b:Vec3,s=1):Vec3=>[a[0]+s*b[0],a[1]+s*b[1],a[2]+s*b[2]];
const cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],size=(a:Vec3)=>Math.hypot(...a),unit=(a:Vec3):Vec3=>{const l=size(a)||1;return [a[0]/l,a[1]/l,a[2]/l];};
/** Ends of edges this close together are one place. */
const SAME=.002;

export function meetCurves(k:ExactKernel,a:ExactSolid,b:ExactSolid):LaidPiece[]{
 const apart=():never=>{throw new ExactKernelError('invalid-input',t('The two bodies do not cut through each other.'));};
 const boxes=[a,b].map(s=>k.bbox(s));if([0,1,2].some(i=>boxes[0].min[i]>=boxes[1].max[i]||boxes[1].min[i]>=boxes[0].max[i]))apart();
 const named=(solid:ExactSolid,letter:string)=>k.nameFaces(solid,k.topology(solid).faces.map((_,i)=>letter+i)),first=named(a,'a'),second=named(b,'b');
 let common:ExactSolid;try{common=k.intersect(first,second);}catch(error){if(error instanceof ExactKernelError&&/empty|no common|nothing/i.test(error.message))return apart();throw error;}
 const {faces,edges}=k.topology(common),of=(face:number)=>faces[face]?.name?.[0];
 /** Whether a flat face of what is common is flush: skin of both bodies at once, as where both stand on the workplane. It makes no curve. */
 const flat=[first,second].map(solid=>k.topology(solid).faces.filter(f=>f.surface==='plane')),lies=(f:ExactFaceInfo,g:ExactFaceInfo)=>dot(f.normal,g.normal)>1-1e-9&&Math.abs(dot(sub([...f.point],[...g.point]),f.normal))<1e-6;
 const meshes=new Map<number,ReturnType<typeof facewiseMesh>>(),within=(which:number,f:ExactFaceInfo)=>{
  const on=flat[which].filter(g=>lies(f,g)).map(g=>g.index);if(!on.length)return false;if(!meshes.has(which))meshes.set(which,facewiseMesh(k,[first,second][which],{tolerance:.05,angleDeg:15,faces:true,bands:false}));
  const mesh=meshes.get(which);if(!mesh?.faceOf)return true;const {positions:p,indices,faceOf}=mesh,q:Vec3=[...f.point],at=(i:number):Vec3=>[p[3*indices[i]],p[3*indices[i]+1],p[3*indices[i]+2]];
  for(let n=0;n<faceOf.length;n++)if(on.includes(faceOf[n])){const c=[at(3*n),at(3*n+1),at(3*n+2)];if(c.every((u,i)=>dot(cross(sub(c[(i+1)%3],u),sub(q,u)),f.normal)>=-1e-6))return true;}
  return false;
 };
 const flush=faces.map(f=>f.surface==='plane'&&within(0,f)&&within(1,f));
 const meeting=edges.filter(e=>!e.faces.some(f=>flush[f])&&e.length>SAME&&e.faces.length===2&&of(e.faces[0])!==undefined&&of(e.faces[1])!==undefined&&of(e.faces[0])!==of(e.faces[1]));if(!meeting.length)apart();
 if(meeting.length>400)throw new ExactKernelError('unsupported',t('The bodies meet along too many edges.'));
 const touch=(face:number,p:Vec3):{point:Vec3;normal:Vec3}=>{const f=faces[face];if(f.surface==='plane')return {point:add(p,[...f.normal],-dot(sub(p,[...f.point]),f.normal)),normal:[...f.normal]};const c=k.sheet.curvatureAt(common,face,p);return {point:[...c.point],normal:[...c.normal]};};
 /** The nearest place that is on both surfaces: from tangent planes to tangent planes. */
 const settle=(e:ExactEdgeInfo,at:Vec3):Vec3=>{
  let p=at;const reach=e.length;
  for(let i=0;i<12;i++){
   const u=touch(e.faces[0],p),v=touch(e.faces[1],p),c=dot(u.normal,v.normal),q=1-c*c;if(q<1e-5)return p;
   const du=dot(sub(u.point,p),u.normal),dv=dot(sub(v.point,p),v.normal),step=add(add([0,0,0],u.normal,(du-c*dv)/q),v.normal,(dv-c*du)/q),l=size(step);
   if(!(l<reach*.1))return at;p=add(p,step);if(l<1e-9)break;
  }
  return p;
 };
 const lines=meeting.map(e=>{
  const p=e.points.map(q=>[...q] as Vec3),far=[0];for(let i=1;i<p.length;i++)far.push(far[i-1]+size(sub(p[i],p[i-1])));const total=far[far.length-1],known=new Map<number,Vec3>();
  const spot=(s:number):Vec3=>{
   if(s<=0)return p[0];if(s>=1)return p[p.length-1];const there=known.get(s);if(there)return there;
   let i=1;while(i<p.length-1&&far[i]<s*total)i++;const at=add(p[i-1],sub(p[i],p[i-1]),(s*total-far[i-1])/(far[i]-far[i-1]||1)),q=e.curve==='line'?at:settle(e,at);known.set(s,q);return q;
  };
  return {spot,straight:e.curve==='line',ends:[p[0],p[p.length-1]]};
 });
 // Which end goes on into which: at a crossing of several, those that turn least.
 interface End {line:number;side:0|1;at:Vec3;out:Vec3}
 const all:End[]=lines.flatMap((l,line)=>([0,1] as const).map(side=>({line,side,at:l.ends[side],out:unit(sub(l.spot(side?1-2e-3:2e-3),l.ends[side]))}))),joined=new Map<End,End>(),places:End[][]=[];
 for(const end of all){const place=places.find(list=>size(sub(list[0].at,end.at))<SAME);if(place)place.push(end);else places.push([end]);}
 for(const place of places){
  const pairs=place.flatMap((x,i)=>place.slice(i+1).map(y=>({x,y,turn:dot(x.out,y.out)}))).sort((p,q)=>p.turn-q.turn);
  for(const {x,y} of pairs)if(!joined.has(x)&&!joined.has(y)){joined.set(x,y);joined.set(y,x);}
 }
 const end=(line:number,side:0|1)=>all[2*line+side],used=new Set<number>(),pieces:LaidPiece[]=[];
 const from=(start:End)=>{
  const run:{line:number;side:0|1}[]=[];let at:End|undefined=start;
  while(at&&!used.has(at.line)){used.add(at.line);run.push({line:at.line,side:at.side});at=joined.get(end(at.line,at.side?0:1));}
  pieces.push(fitCurve(run.map(({line,side})=>({straight:lines[line].straight,spot:side?(s:number)=>lines[line].spot(1-s):lines[line].spot})),at===start));
 };
 for(const e of all)if(!used.has(e.line)&&!joined.has(e))from(e);
 for(const e of all)if(!used.has(e.line))from(e);
 if(pieces.length>MAX_LAID_PARTS)throw new ExactKernelError('unsupported',t('The bodies meet along too many edges.'));
 // Always in the same order: along X, then Y, then Z.
 const middle=(q:LaidPiece)=>[0,1,2].map(i=>Math.round(q.points.reduce((n,p)=>n+(p.at[i] as number),0)/q.points.length*10));
 return pieces.map(q=>({q,m:middle(q)})).sort((x,y)=>x.m[0]-y.m[0]||x.m[1]-y.m[1]||x.m[2]-y.m[2]).map(e=>e.q);
}
