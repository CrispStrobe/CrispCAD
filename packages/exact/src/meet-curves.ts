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
import type {LaidPiece,Stretch} from './fit-curve.js';

const sub=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add=(a:Vec3,b:Vec3,s=1):Vec3=>[a[0]+s*b[0],a[1]+s*b[1],a[2]+s*b[2]];
const cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],size=(a:Vec3)=>Math.hypot(...a),unit=(a:Vec3):Vec3=>{const l=size(a)||1;return [a[0]/l,a[1]/l,a[2]/l];};
/** Ends of edges this close together are one place. */
const SAME=.002;

interface Line {readonly edge:number;readonly spot:(s:number)=>Vec3;readonly straight:boolean;readonly arc?:true;readonly ends:readonly [Vec3,Vec3]|Vec3[]}
export interface EdgePiece extends LaidPiece {/** The edges it runs along, in its order. */edges:number[]}
/** A round edge as true arcs of at most a third of a turn. */
function roundEdge(e:ExactEdgeInfo):Line[]|undefined{
 if(e.curve!=='circle'||!e.center||!e.radius||e.points.length<3)return undefined;
 const c:Vec3=[...e.center],p=e.points.map(q=>[...q] as Vec3),x=sub(p[0],c),r=size(x),n=unit(cross(x,sub(p[1],c))),y=cross(n,x),turn=e.length/r,end=(a:number)=>add(add(c,x,Math.cos(a)),y,Math.sin(a));
 // What the kernel says of the circle has to be what its points show.
 if(!(Math.abs(r-e.radius)<1e-6*Math.max(1,r))||turn>2*Math.PI+1e-6||size(sub(end(turn),p[p.length-1]))>1e-5*Math.max(1,r))return undefined;
 const count=Math.max(1,Math.ceil(turn/(2*Math.PI/3)-1e-9)),spot=(s:number):Vec3=>s<=0?p[0]:s>=1?p[p.length-1]:end(turn*s);
 return Array.from({length:count},(_,i)=>{const own=(s:number)=>spot((i+s)/count);return {edge:e.index,spot:own,straight:false,arc:true as const,ends:[own(0),own(1)]};});
}
/** Between points of a smooth curve, on a cubic through them. */
function between(p:readonly Vec3[],far:readonly number[],i:number,at:number):Vec3{
 const way=(j:number):Vec3=>{const a=Math.max(0,j-1),b=Math.min(p.length-1,j+1);if(a===j||b===j){const d=far[b]-far[a]||1;return sub(p[b],p[a]).map(v=>v/d) as Vec3;}
  const h=far[j]-far[a],g=far[b]-far[j],u=sub(p[j],p[a]),v=sub(p[b],p[j]);return [0,1,2].map(k=>(u[k]/h*g+v[k]/g*h)/(h+g)) as Vec3;};
 const l=far[i]-far[i-1]||1,s=(at-far[i-1])/l,q=1-s,a=way(i-1),b=way(i);return [0,1,2].map(k=>q*q*(1+2*s)*p[i-1][k]+s*q*q*l*a[k]+s*s*(3-2*s)*p[i][k]-s*s*q*l*b[k]) as Vec3;
}
/** Edges of a solid as curves: those that go on from one another are one. `arcs` keeps round edges as true arcs. */
export function curvesOf(k:ExactKernel,solid:ExactSolid,faces:readonly ExactFaceInfo[],meeting:readonly ExactEdgeInfo[],arcs:boolean):EdgePiece[]{
 const touch=(face:number,p:Vec3):{point:Vec3;normal:Vec3}=>{const f=faces[face];if(f.surface==='plane')return {point:add(p,[...f.normal],-dot(sub(p,[...f.point]),f.normal)),normal:[...f.normal]};const c=k.sheet.curvatureAt(solid,face,p);return {point:[...c.point],normal:[...c.normal]};};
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
 const lines:Line[]=meeting.flatMap(e=>{
  const circle=arcs?roundEdge(e):undefined;if(circle)return circle;
  const p=e.points.map(q=>[...q] as Vec3),far=[0];for(let i=1;i<p.length;i++)far.push(far[i-1]+size(sub(p[i],p[i-1])));const total=far[far.length-1],known=new Map<number,Vec3>();
  const spot=(s:number):Vec3=>{
   if(s<=0)return p[0];if(s>=1)return p[p.length-1];const there=known.get(s);if(there)return there;
   let i=1;while(i<p.length-1&&far[i]<s*total)i++;const at=arcs&&p.length>3?between(p,far,i,s*total):add(p[i-1],sub(p[i],p[i-1]),(s*total-far[i-1])/(far[i]-far[i-1]||1)),q=e.curve==='line'?at:settle(e,at);known.set(s,q);return q;
  };
  return [{edge:e.index,spot,straight:e.curve==='line',ends:[p[0],p[p.length-1]]}];
 });
 // Which end goes on into which: at a crossing of several, those that turn least.
 interface End {line:number;side:0|1;at:Vec3;out:Vec3}
 const all:End[]=lines.flatMap((l,line)=>([0,1] as const).map(side=>({line,side,at:l.ends[side],out:unit(sub(l.spot(side?1-2e-3:2e-3),l.ends[side]))}))),joined=new Map<End,End>(),places:End[][]=[];
 for(const end of all){const place=places.find(list=>size(sub(list[0].at,end.at))<SAME);if(place)place.push(end);else places.push([end]);}
 for(const place of places){
  const pairs=place.flatMap((x,i)=>place.slice(i+1).map(y=>({x,y,turn:dot(x.out,y.out)}))).sort((p,q)=>p.turn-q.turn);
  for(const {x,y} of pairs)if(!joined.has(x)&&!joined.has(y)){joined.set(x,y);joined.set(y,x);}
 }
 const end=(line:number,side:0|1)=>all[2*line+side],used=new Set<number>(),pieces:EdgePiece[]=[];
 const from=(start:End)=>{
  const run:{line:number;side:0|1}[]=[];let at:End|undefined=start;
  while(at&&!used.has(at.line)){used.add(at.line);run.push({line:at.line,side:at.side});at=joined.get(end(at.line,at.side?0:1));}
  const ring=at===start,parts=ring&&run.length<3?2:1;
  // A ring takes three points: of one or two edges the arcs are halved.
  const stretches=run.flatMap(({line,side}):Stretch[]=>{const {straight,arc,spot}=lines[line],go=side?(s:number)=>spot(1-s):spot;return arc?Array.from({length:parts},(_,i)=>({straight:false,arc:true,spot:(s:number)=>go((i+s)/parts)})):[{straight,spot:go}];});
  pieces.push({...fitCurve(stretches,ring),edges:[...new Set(run.map(({line})=>lines[line].edge))]});
 };
 for(const e of all)if(!used.has(e.line)&&!joined.has(e))from(e);
 for(const e of all)if(!used.has(e.line))from(e);
 return pieces;
}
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
 const pieces=curvesOf(k,common,faces,meeting,false);
 if(pieces.length>MAX_LAID_PARTS)throw new ExactKernelError('unsupported',t('The bodies meet along too many edges.'));
 // Always in the same order: along X, then Y, then Z.
 const middle=(q:LaidPiece)=>[0,1,2].map(i=>Math.round(q.points.reduce((n,p)=>n+(p.at[i] as number),0)/q.points.length*10));
 return pieces.map(q=>({q,m:middle(q)})).sort((x,y)=>x.m[0]-y.m[0]||x.m[1]-y.m[1]||x.m[2]-y.m[2]).map(({q:{points,closed}})=>({points,closed}));
}
/** The curves along edges of a body, given as indices of its edges. */
export function edgeCurvesOf(k:ExactKernel,solid:ExactSolid,indices:readonly number[]):(LaidPiece&{edges:number[]})[]{
 const {faces,edges}=k.topology(solid),chosen=[...new Set(indices)].map(i=>edges[i]).filter(e=>e.length>SAME),pieces=curvesOf(k,solid,faces,chosen,true);
 if(!pieces.length||pieces.length>MAX_LAID_PARTS)throw new ExactKernelError('unsupported',t('Choose edges that go on from one another.'));
 return pieces.map(piece=>({...piece,edges:piece.edges.map(i=>indices.indexOf(i))}));
}
