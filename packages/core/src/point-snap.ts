// SPDX-License-Identifier: BSD-3-Clause
/**
 * Snapping that remembers (P25), next to face-snap.ts: one pure function from points, edges, what was met before and the
 * pointer to where the point lands, why, and the guide lines to draw. All in one plane, in its own coordinates (a face's
 * sketch frame, or the workplane's X and Y for moving bodies).
 *
 * The pointer "rests" on a point when it meets it; that point is remembered (the last two). Later the point may land where
 * the lines through remembered points cross (one along X through the first, one along Y through the second, or the other
 * way round), or in line with one of them, or on the extension of an edge beyond its ends, or so that the line from
 * `anchor` runs parallel to an edge. Fixed priority, first that holds within `tolerance`:
 *
 *   1. a point (corner, middle of an edge, middle, origin, other points the caller gives);
 *   2. where the lines through two remembered points cross;
 *   3. in line with a remembered point (along X or Y);
 *   4. on the extension of an edge;
 *   5. parallel to an edge (from `anchor`);
 *   6. on an edge;
 *   7. the step.
 *
 * One switch (`off`) leaves only the step.
 */
import {t} from './i18n.js';
import type {Vec3} from './document.js';
import type {Point2} from './face-snap.js';

export type SnapPointKind='corner'|'edge-middle'|'middle'|'origin'|'point';
export interface SnapTarget {readonly at:Point2;readonly kind:SnapPointKind;/** In words: "corner of Block". */readonly label:string}
export type PointSnapReason=SnapPointKind|'crossing'|'aligned'|'extension'|'parallel'|'on-edge'|'step';
export interface PointSnap {
 readonly point:[number,number];
 readonly reason:PointSnapReason;
 readonly label:string;
 readonly guides:readonly (readonly [Point2,Point2])[];
 /** What is remembered after this: pass it to the next call. */
 readonly memory:readonly SnapTarget[];
}
export interface PointSnapScene {
 /** Points to meet, in the order of priority among equals (nearest first anyway). */
 readonly points:readonly SnapTarget[];
 /** Straight edges (polylines are given as their segments). */
 readonly edges:readonly (readonly [Point2,Point2])[];
}
export interface PointSnapOptions {
 readonly tolerance:number;
 readonly step:number;
 readonly off?:boolean;
 /** The other end of the line being drawn or the place the move started: parallels are taken from here. */
 readonly anchor?:Point2;
 /** How many met points are remembered (default 2). */
 readonly remember?:number;
}

const distance=(a:Point2,b:Point2)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const round=(value:number,step:number)=>step>0?Number((Math.round(value/step)*step).toFixed(9))+0:value;
const same=(a:Point2,b:Point2)=>distance(a,b)<1e-9;

/** Where the pointer lands, and what is remembered after it. */
export function snapPoint(pointer:Point2,scene:PointSnapScene,memory:readonly SnapTarget[],options:PointSnapOptions):PointSnap{
 const {tolerance}=options,keep=options.remember??2,far=tolerance*40;
 const result=(point:[number,number],reason:PointSnapReason,label:string,guides:PointSnap['guides']=[],met?:SnapTarget):PointSnap=>
  ({point,reason,label,guides,memory:met?[met,...memory.filter(m=>!same(m.at,met.at))].slice(0,keep):memory});
 if(options.off)return result([round(pointer[0],options.step),round(pointer[1],options.step)],'step','');
 // 1. A point.
 const point=scene.points.map(target=>({target,d:distance(target.at,pointer)})).filter(entry=>entry.d<=tolerance).sort((a,b)=>a.d-b.d)[0];
 if(point)return result([point.target.at[0],point.target.at[1]],point.target.kind,point.target.label,[],point.target);
 // 2. Where the lines through two remembered points cross: X of one, Y of the other.
 const crossings=memory.flatMap((a,i)=>memory.filter((_,j)=>j!==i).map(b=>({at:[a.at[0],b.at[1]] as [number,number],a,b})))
  .map(entry=>({...entry,d:distance(entry.at,pointer)})).filter(entry=>entry.d<=tolerance).sort((p,q)=>p.d-q.d);
 if(crossings[0]){const {at,a,b}=crossings[0];return result(at,'crossing',t`in line with ${a.label} and ${b.label}`,[[a.at,at],[b.at,at]]);}
 // 3. In line with a remembered point.
 const lines=memory.flatMap(m=>[{m,axis:0 as const,d:Math.abs(pointer[0]-m.at[0])},{m,axis:1 as const,d:Math.abs(pointer[1]-m.at[1])}]).filter(entry=>entry.d<=tolerance&&distance(entry.m.at,pointer)<=far).sort((a,b)=>a.d-b.d);
 if(lines[0]){
  const {m,axis}=lines[0],at:[number,number]=axis===0?[m.at[0],round(pointer[1],options.step)]:[round(pointer[0],options.step),m.at[1]];
  return result(at,'aligned',t`in line with ${m.label}`,[[m.at,at]]);
 }
 // 4. On the extension of an edge, beyond its ends.
 const along=scene.edges.flatMap(([a,b])=>{
  const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);if(length<1e-9)return [];
  const s=((pointer[0]-a[0])*dx+(pointer[1]-a[1])*dy)/(length*length);if(s>=0&&s<=1)return [];
  const at:[number,number]=[a[0]+dx*s,a[1]+dy*s],d=distance(at,pointer),end=s<0?a:b;
  return d<=tolerance&&distance(end,at)<=far?[{at,d,end}]:[];
 }).sort((p,q)=>p.d-q.d);
 if(along[0])return result(along[0].at,'extension',t('on the extension of an edge'),[[along[0].end,along[0].at]]);
 // 5. Parallel to an edge, from the anchor.
 if(options.anchor){
  const anchor=options.anchor,reach=distance(anchor,pointer);
  if(reach>tolerance){
   const parallel=scene.edges.flatMap(([a,b])=>{
    const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);if(length<1e-9)return [];
    const ux=dx/length,uy=dy/length,s=(pointer[0]-anchor[0])*ux+(pointer[1]-anchor[1])*uy,at:[number,number]=[anchor[0]+ux*s,anchor[1]+uy*s],d=distance(at,pointer);
    // Lines along X or Y are "in line", not parallel: those come from the step and the axes.
    return d<=tolerance&&Math.abs(ux)>1e-6&&Math.abs(uy)>1e-6?[{at,d,a,b}]:[];
   }).sort((p,q)=>p.d-q.d);
   if(parallel[0])return result(parallel[0].at,'parallel',t('parallel to an edge'),[[anchor,parallel[0].at],[parallel[0].a,parallel[0].b]]);
  }
 }
 // 6. On an edge.
 const on=scene.edges.map(([a,b])=>{
  const dx=b[0]-a[0],dy=b[1]-a[1],length2=dx*dx+dy*dy,s=length2?Math.max(0,Math.min(1,((pointer[0]-a[0])*dx+(pointer[1]-a[1])*dy)/length2)):0;
  const at:[number,number]=[a[0]+dx*s,a[1]+dy*s];return {at,d:distance(at,pointer),a,b};
 }).filter(entry=>entry.d<=tolerance).sort((p,q)=>p.d-q.d)[0];
 if(on)return result(on.at,'on-edge',t('on the edge'),[[on.a,on.b]]);
 return result([round(pointer[0],options.step),round(pointer[1],options.step)],'step','');
}
/** The segments of polylines, for `PointSnapScene.edges`. */
export const segmentsOf=(polylines:readonly (readonly Point2[])[]):[Point2,Point2][]=>polylines.flatMap(line=>line.slice(1).map((p,i)=>[line[i],p] as [Point2,Point2]));

export interface AxisSnapTarget {readonly at:Vec3;readonly kind:SnapPointKind;/** In words: "corner of Block". */readonly label:string}
export interface AxisSnapOptions {readonly tolerance:number;readonly step:number;readonly min:number;readonly max:number;readonly off?:boolean}
export interface AxisSnap {
 readonly value:number;
 readonly reason:PointSnapReason;
 readonly label:string;
 /** Guide line in 3D from the met point to the snapped point on the arrow's line. */
 readonly guide?:readonly [Vec3,Vec3];
}
const AXIS_KIND_ORDER:readonly SnapPointKind[]=['corner','edge-middle','middle','origin','point'];
/**
 * Snapping along a tool arrow (P25b): projects 3D targets onto the line `origin + s * direction` and delegates to
 * `snapPoint`, keeping the nearest 3D target at each projected distance `s` within `[min, max]`.
 */
export function snapAlongAxis(raw:number,origin:Vec3,direction:Vec3,targets:readonly AxisSnapTarget[],options:AxisSnapOptions):AxisSnap{
 const clamp=(v:number)=>Number(Math.max(options.min,Math.min(options.max,v)).toFixed(9))+0;
 const len=Math.hypot(direction[0],direction[1],direction[2]);
 if(len<1e-9)return {value:clamp(round(raw,options.step)),reason:'step',label:''};
 const d:Vec3=[direction[0]/len,direction[1]/len,direction[2]/len];
 const projected:{s:number;perp2:number;rank:number;target:AxisSnapTarget}[]=[];
 for(const target of targets){
  const vx=target.at[0]-origin[0],vy=target.at[1]-origin[1],vz=target.at[2]-origin[2];
  const s=vx*d[0]+vy*d[1]+vz*d[2];
  if(s<options.min-1e-9||s>options.max+1e-9)continue;
  const px=vx-s*d[0],py=vy-s*d[1],pz=vz-s*d[2];
  const perp2=px*px+py*py+pz*pz,rank=AXIS_KIND_ORDER.indexOf(target.kind);
  const existing=projected.findIndex(e=>Math.abs(e.s-s)<1e-6);
  if(existing<0)projected.push({s,perp2,rank,target});
  else{
   const cur=projected[existing];
   if(rank<cur.rank||(rank===cur.rank&&perp2<cur.perp2))projected[existing]={s,perp2,rank,target};
  }
 }
 const points:SnapTarget[]=projected.map(e=>({at:[e.s,0],kind:e.target.kind,label:e.target.label}));
 const snap=snapPoint([raw,0],{points,edges:[]},[],{tolerance:options.tolerance,step:options.step,off:options.off});
 const value=clamp(snap.point[0]);
 if(snap.reason==='step')return {value,reason:'step',label:''};
 const met=projected.find(e=>Math.abs(e.s-snap.point[0])<1e-6&&e.target.label===snap.label);
 const onAxis:Vec3=[origin[0]+d[0]*value,origin[1]+d[1]*value,origin[2]+d[2]*value];
 return {value,reason:snap.reason,label:snap.label,...(met?{guide:[met.target.at,onAxis] as const}:{})};
}
