// SPDX-License-Identifier: BSD-3-Clause
// The holes of a body from its exact faces (PLAN.md P49): round walls that look at their own axis, joined along it to
// counterbores, countersinks and drill tips, with where they open and how deep they go. For the hole table on drawings.
import {outlines,runsAround} from './feature-faces.js';
import type {CadDocument,Vec3} from './document.js';
import type {ExactBodyEdge,ExactCommandHost} from './exact-commands.js';
import type {MateFaceGeometry} from './mates.js';
import {formatNumber,t} from './i18n.js';

export interface Hole {
 /** Where the axis comes out, and the way into the body from there. */
 readonly at:Vec3;readonly into:Vec3;
 /** Of the narrowest round wall. */
 readonly diameter:number;
 /** From the opening to the end of that wall, without the tip of the drill; absent when it goes through. */
 readonly depth?:number;
 readonly bore?:{readonly diameter:number;readonly depth:number};
 readonly sink?:{readonly diameter:number;readonly angle:number};
}
export interface HoleRow extends Hole {readonly label:string}
export interface DrawingHoleTable {readonly id:string;readonly name:string;readonly holes:readonly HoleRow[];readonly error?:string}

const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],sub=(a:readonly number[],b:readonly number[]):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const NEAR=1e-4,clean=(v:number)=>{const r=Math.round(v*1e6)/1e6;return Object.is(r,-0)?0:r;};
interface Wall {kind:'cylinder'|'cone';from:number;to:number;/** The radius at `from` and at `to`. */r0:number;r1:number;/** What closes or opens the two ends. */ends:[End,End]}
type End='floor'|'open';

export function findHoles(faces:readonly MateFaceGeometry[],edges:readonly ExactBodyEdge[]):Hole[]{
 const at=new Map<string,number[]>();faces.forEach((face,i)=>at.set(face.name,[...(at.get(face.name)??[]),i]));
 const around=faces.map(()=>[] as {edge:ExactBodyEdge;others:number[]}[]);
 for(const edge of edges){const sides=[...new Set(edge.reference?.faces??[])].flatMap(name=>at.get(name)??[]);for(const side of sides)around[side].push({edge,others:sides.filter(other=>other!==side)});}
 // Walls by the line they stand around, whichever way the kernel gives it.
 const lines:{origin:Vec3;d:Vec3;walls:Wall[]}[]=[];
 faces.forEach((face,i)=>{
  if(face.surface!=='cylinder'&&face.surface!=='cone'||!face.axis||!around[i].length)return;
  const length=Math.hypot(...face.axis.direction);let d=face.axis.direction.map(v=>v/length) as unknown as Vec3;
  if((d.find(v=>Math.abs(v)>1e-9)??0)<0)d=d.map(v=>-v) as unknown as Vec3;
  const off=(p:readonly number[])=>{const v=sub(p,face.axis!.origin),along=dot(v,d);return sub(v,d.map(n=>n*along));};
  // A wall of a hole looks at its axis; a boss looks away from it.
  if(dot(off(face.point),face.normal)>=0)return;
  // A wall stands between two rims. The pieces a slot made of one wall are listed as one face: every further pair of rims is another.
  const height=(p:readonly number[])=>dot(sub(p,face.axis!.origin),d),rims=outlines(around[i].map(({edge})=>edge)).filter(rim=>runsAround(rim.points,face.axis!))
   .map(rim=>({...rim,mean:rim.points.reduce((sum,p)=>sum+height(p),0)/rim.points.length})).sort((a,b)=>a.mean-b.mean);
  const pairs=rims.length===1&&face.surface==='cone'?[rims]:rims.length%2?[]:rims.flatMap((rim,k)=>k%2?[]:[[rim,rims[k+1]]]);if(!pairs.length)return;
  let line=lines.find(one=>Math.abs(dot(one.d,d))>1-1e-9&&Math.hypot(...(v=>sub(v,one.d.map(n=>n*dot(v,one.d))))(sub(face.axis!.origin,one.origin)))<NEAR);
  if(!line)lines.push(line={origin:face.axis.origin as Vec3,d,walls:[]});
  for(const pair of pairs){
   const points=pair.flatMap(rim=>rim.points),own=around[i].filter(({edge})=>pair.some(rim=>rim.edges.has(edge))),heights=points.map(p=>dot(sub(p,line.origin),line.d)),radii=points.map(p=>Math.hypot(...off(p))),from=Math.min(...heights),to=Math.max(...heights);
   const at0=radii.filter((_,k)=>heights[k]-from<NEAR),at1=radii.filter((_,k)=>to-heights[k]<NEAR);
   let r0=Math.max(...at0),r1=Math.max(...at1),low=from,high=to;
   if(face.surface==='cone'&&to-from<NEAR){
    // The tip of a drill has one rim, its point is no edge: how far it goes follows from the slope of the wall.
    const slope=Math.abs(dot(face.normal,line.d)),height=r0*Math.sqrt(Math.max(0,1-slope*slope))/Math.max(1e-9,slope);
    if(dot(sub(face.point,line.origin),line.d)>from){high=from+height;r1=0;}else{low=from-height;r0=0;}
   }
   /** A flat face at an end that looks into the hole is its floor. */
   const end=(height:number,out:number):End=>{
    const next=own.filter(({edge})=>edge.points.some(p=>Math.abs(dot(sub(p,line.origin),line.d)-height)<NEAR)).flatMap(({others})=>others).filter(k=>faces[k].surface==='plane');
    return next.some(k=>dot(faces[k].normal,line.d)*out<-.02)?'floor':'open';
   };
   line.walls.push({kind:face.surface,from:low,to:high,r0,r1,ends:[r0<NEAR?'floor':end(from,-1),r1<NEAR?'floor':end(to,1)]});
  }
 });
 const holes:Hole[]=[];
 for(const {origin,d,walls} of lines){
  walls.sort((a,b)=>a.from-b.from||a.to-b.to);
  for(let i=0;i<walls.length;){
   // Walls that follow each other without a gap are one hole; the two flanges of a fork are two.
   const run=[walls[i++]];let reach=run[0].to;while(i<walls.length&&walls[i].from<=reach+NEAR){reach=Math.max(reach,walls[i].to);run.push(walls[i++]);}
   const hole=describe(run,origin,d);if(hole)holes.push(hole);
  }
 }
 return holes;
}
function describe(run:Wall[],origin:Vec3,d:Vec3):Hole|undefined{
 const round=run.filter(wall=>wall.kind==='cylinder');if(!round.length)return undefined;
 const from=run[0].from,to=Math.max(...run.map(wall=>wall.to)),last=run.find(wall=>wall.to>to-NEAR)!,openLow=run[0].ends[0]==='open',openHigh=last.ends[1]==='open';
 if(!openLow&&!openHigh)return undefined;
 const narrow=round.reduce((a,b)=>b.r0<a.r0-NEAR?b:a),through=openLow&&openHigh;
 // A hole through the body is read from its wider side, else from above, from behind or from the right.
 const wide=(height:number)=>Math.max(...run.map(wall=>Math.abs(wall.from-height)<NEAR?wall.r0:Math.abs(wall.to-height)<NEAR?wall.r1:0)),low=wide(from),high=wide(to);
 const top=through?Math.abs(low-high)>NEAR?high>low:true:openHigh,mouth=top?to:from,into=(top?d.map(v=>-v):[...d]).map(clean) as unknown as Vec3;
 const deep=(height:number)=>Math.abs(height-mouth),end=(wall:Wall)=>Math.max(deep(wall.from),deep(wall.to)),starts=(wall:Wall)=>Math.min(deep(wall.from),deep(wall.to))<NEAR;
 const bore=round.filter(wall=>wall!==narrow&&starts(wall)&&wall.r0>narrow.r0+NEAR)[0],sink=run.find(wall=>wall.kind==='cone'&&starts(wall)&&Math.max(wall.r0,wall.r1)>narrow.r0+NEAR);
 // Two equal walls in a row, as a cross hole leaves them, end where the last one does.
 const depth=Math.max(...round.filter(wall=>Math.abs(wall.r0-narrow.r0)<NEAR).map(end));
 return {at:origin.map((v,i)=>clean(v+d[i]*mouth)) as unknown as Vec3,into,diameter:clean(2*narrow.r0),...(through?{}:{depth:clean(depth)}),
  ...(bore?{bore:{diameter:clean(2*bore.r0),depth:clean(end(bore))}}:{}),
  ...(sink?{sink:{diameter:clean(2*Math.max(sink.r0,sink.r1)),angle:clean(2*Math.atan2(Math.abs(sink.r0-sink.r1),sink.to-sink.from)*180/Math.PI)}}:{})};
}
/** Ø5 · 12 deep; what two holes must share to be drilled alike. */
export function holeSize(hole:Hole):string{
 const n=(value:number)=>formatNumber(Number(value.toFixed(3)));
 return [`Ø${n(hole.diameter)}`,hole.depth===undefined?t('through'):t`${n(hole.depth)} deep`,...(hole.bore?[t`counterbore Ø${n(hole.bore.diameter)} × ${n(hole.bore.depth)}`]:[]),...(hole.sink?[t`countersink Ø${n(hole.sink.diameter)} × ${n(hole.sink.angle)}°`]:[])].join(' · ');
}
/** A, B, … Z, AA, …: one letter for each size, and a number for each hole of it. */
const letters=(i:number):string=>(i>=26?letters(Math.floor(i/26)-1):'')+String.fromCharCode(65+i%26);
export function labelHoles(holes:readonly Hole[],start=0):{rows:HoleRow[];next:number}{
 const sizes=new Map<string,Hole[]>(),order=[...holes].sort((a,b)=>a.diameter-b.diameter||a.at[0]-b.at[0]||a.at[1]-b.at[1]||a.at[2]-b.at[2]);
 for(const hole of order){const size=holeSize(hole)+hole.into.map(v=>Math.abs(v).toFixed(4)).join();sizes.set(size,[...(sizes.get(size)??[]),hole]);}
 let i=start;const rows=[...sizes.values()].flatMap(list=>{const letter=letters(i++);return list.map((hole,k)=>({...hole,label:letter+(k+1)}));});
 return {rows,next:i};
}
/** The holes of every body of a model, for drawing sheets that show them (document version 108). Letters go on from body to body. */
export async function drawingHoleTables(doc:CadDocument,host:ExactCommandHost,signal?:AbortSignal):Promise<DrawingHoleTable[]>{
 const tables:DrawingHoleTable[]=[];let next=0;
 for(const id of doc.roots.filter(root=>!doc.nodes[root].reference&&doc.nodes[root].role!=='hole')){
  const name=doc.nodes[id].name;
  try{
   const [edges,faces]=await Promise.all([host.run({operation:'edges',document:doc,bodies:[id]},signal),host.run({operation:'faces',document:doc,bodies:[id]},signal)]);
   if(edges.operation!=='edges'||faces.operation!=='faces')throw new Error(t('The exact kernel returned an unexpected result.'));
   const labelled=labelHoles(findHoles(faces.bodies[0]?.faces??[],edges.bodies[0]?.edges??[]),next);next=labelled.next;
   if(labelled.rows.length)tables.push({id,name,holes:labelled.rows});
  }catch(error){if(signal?.aborted)throw error;tables.push({id,name,holes:[],error:error instanceof Error?error.message:String(error)});}
 }
 return tables;
}
