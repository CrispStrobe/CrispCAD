// SPDX-License-Identifier: BSD-3-Clause
// Snapping while bodies are moved on the workplane or across a sloped face (P25, P25b): the moved selection's box (its
// corners, the middles of its sides and its middle) lands on the corners, side middles and middles of the other bodies'
// boxes (and of a sloped face's own outline), where lines through two of them cross, in line with one, on the extension
// of a side or on a side. What it rested on is remembered for the rest of the move on that plane. One pure function
// decides (point-snap.ts); this keeps the scene and the memory of one move.
import {snapPoint,t} from '@brickwright/cad-core';
import type {AxisSnapTarget,Point2,PointSnap,SnapTarget,Vec3} from '@brickwright/cad-core';

export interface MoveSnapBody {readonly id:string;readonly name:string;readonly min:Vec3;readonly max:Vec3}
export interface MoveSnapPlane {readonly x:Vec3;readonly y:Vec3;readonly z:Vec3;readonly distance:number}
export interface MoveSnapFace {readonly name:string;readonly points:readonly Vec3[];readonly edges:readonly (readonly [Vec3,Vec3])[]}
export interface MoveSnapResult {readonly dx:number;readonly dy:number;readonly snap?:PointSnap;/** The moved box's point that met it, after the move. */readonly at?:Point2}
export const WORKPLANE:MoveSnapPlane={x:[1,0,0],y:[0,1,0],z:[0,0,1],distance:0};
const PRIORITY=['corner','edge-middle','middle','origin','point','crossing','aligned','extension','parallel','on-edge'];
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
/** Project a 3D world point into a plane's 2D (x, y) coordinates. */
export const projectToPlane=(p:Vec3,plane:MoveSnapPlane):Point2=>[dot(p,plane.x),dot(p,plane.y)];
/** Map a 2D (u, v) point in `plane` back to 3D world coordinates, lifted by `lift` mm along `plane.z`. */
export const unprojectFromPlane=(u:number,v:number,plane:MoveSnapPlane,lift=0):Vec3=>{
 const d=plane.distance+lift;
 return [u*plane.x[0]+v*plane.y[0]+d*plane.z[0],u*plane.x[1]+v*plane.y[1]+d*plane.z[1],u*plane.x[2]+v*plane.y[2]+d*plane.z[2]];
};

/** 3D targets of a body's box for snapping along a tool arrow: its 8 corners and its middle. */
export function boxAxisTargets(body:MoveSnapBody):AxisSnapTarget[]{
 const [x0,y0,z0]=body.min,[x1,y1,z1]=body.max,corners:AxisSnapTarget[]=[];
 for(const x of [x0,x1])for(const y of [y0,y1])for(const z of [z0,z1])corners.push({at:[x,y,z],kind:'corner',label:t`corner of ${body.name}`});
 return [...corners,{at:[(x0+x1)/2,(y0+y1)/2,(z0+z1)/2],kind:'middle',label:t`middle of ${body.name}`}];
}
/** 3D targets of all bodies in the view plus the origin (and optional 3D guide targets), for `snapAlongAxis`. */
export function bodiesAxisTargets(bodies:readonly MoveSnapBody[],extra:readonly AxisSnapTarget[]=[]):AxisSnapTarget[]{
 return [...extra,...bodies.flatMap(boxAxisTargets),{at:[0,0,0],kind:'origin',label:t('the origin')}];
}

/** The targets of a box seen from above: corners, the middles of its sides and its middle, with its sides as edges. */
export function boxTargets(body:MoveSnapBody):{points:SnapTarget[];edges:[Point2,Point2][]}{
 const [x0,y0]=body.min,[x1,y1]=body.max,c:Point2[]=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
 const edges=c.map((p,i)=>[p,c[(i+1)%4]] as [Point2,Point2]);
 return {points:[...c.map(at=>({at,kind:'corner' as const,label:t`corner of ${body.name}`})),
  ...edges.map(([a,b])=>({at:[(a[0]+b[0])/2,(a[1]+b[1])/2] as Point2,kind:'edge-middle' as const,label:t`middle of a side of ${body.name}`})),
  {at:[(x0+x1)/2,(y0+y1)/2],kind:'middle',label:t`middle of ${body.name}`}],edges};
}

/** The targets of a box projected into an arbitrary plane's (x, y) frame. */
export function boxTargetsInPlane(body:MoveSnapBody,plane:MoveSnapPlane):{points:SnapTarget[];edges:[Point2,Point2][]}{
 if(plane.z[2]>.999999&&plane.x[0]>.999999)return boxTargets(body);
 const [x0,y0,z0]=body.min,[x1,y1,z1]=body.max;
 let u0=Infinity,v0=Infinity,u1=-Infinity,v1=-Infinity;
 for(const x of [x0,x1])for(const y of [y0,y1])for(const z of [z0,z1]){
  const [u,v]=projectToPlane([x,y,z],plane);
  if(u<u0)u0=u;if(u>u1)u1=u;if(v<v0)v0=v;if(v>v1)v1=v;
 }
 return boxTargets({id:body.id,name:body.name,min:[u0,v0,0],max:[u1,v1,0]});
}

/**
 * Extract the clean boundary polygon (corners and merged straight edges) from flat coplanar triangle coordinates
 * `[ax,ay,az, bx,by,bz, cx,cy,cz, ...]` lying on `plane`.
 */
export function coplanarFaceBoundary(triangles:readonly number[],plane:MoveSnapPlane):{points:Vec3[];edges:[Vec3,Vec3][]}{
 const key=(p:Vec3)=>`${Math.round(p[0]*1e3)},${Math.round(p[1]*1e3)},${Math.round(p[2]*1e3)}`;
 const verts=new Map<string,Vec3>(),counts=new Map<string,{a:string;b:string;n:number}>();
 for(let i=0;i+8<triangles.length;i+=9){
  const tri:Vec3[]=[[triangles[i],triangles[i+1],triangles[i+2]],[triangles[i+3],triangles[i+4],triangles[i+5]],[triangles[i+6],triangles[i+7],triangles[i+8]]];
  const ks=tri.map(p=>{const k=key(p);if(!verts.has(k))verts.set(k,p);return k;});
  for(let e=0;e<3;e++){
   const k1=ks[e],k2=ks[(e+1)%3];if(k1===k2)continue;
   const ek=k1<k2?`${k1}|${k2}`:`${k2}|${k1}`,cur=counts.get(ek);
   if(cur)cur.n++;else counts.set(ek,{a:k1,b:k2,n:1});
  }
 }
 // Keep only boundary edges (shared by one coplanar triangle) and merge collinear adjacent pairs.
 const adj=new Map<string,Set<string>>();
 const addEdge=(a:string,b:string)=>{if(!adj.has(a))adj.set(a,new Set());if(!adj.has(b))adj.set(b,new Set());adj.get(a)!.add(b);adj.get(b)!.add(a);};
 for(const {a,b,n} of counts.values())if(n===1)addEdge(a,b);
 const dir2=(a:string,b:string)=>{const pa=projectToPlane(verts.get(a)!,plane),pb=projectToPlane(verts.get(b)!,plane),dx=pb[0]-pa[0],dy=pb[1]-pa[1],l=Math.hypot(dx,dy);return l>1e-9?[dx/l,dy/l]:[0,0];};
 let merged=true;
 while(merged){
  merged=false;
  for(const [v,nbrs] of [...adj.entries()]){
   if(nbrs.size!==2)continue;
   const [a,b]=[...nbrs],d1=dir2(a,v),d2=dir2(v,b);
   if(Math.abs(d1[0]*d2[1]-d1[1]*d2[0])<1e-4&&d1[0]*d2[0]+d1[1]*d2[1]>0){
    adj.delete(v);adj.get(a)?.delete(v);adj.get(b)?.delete(v);
    if(a!==b)addEdge(a,b);
    merged=true;
   }
  }
 }
 const seen=new Set<string>(),edges:[Vec3,Vec3][]=[],points:Vec3[]=[];
 for(const [a,nbrs] of adj){
  if(nbrs.size)points.push(verts.get(a)!);
  for(const b of nbrs){
   const ek=a<b?`${a}|${b}`:`${b}|${a}`;if(seen.has(ek))continue;seen.add(ek);
   edges.push([verts.get(a)!,verts.get(b)!]);
  }
 }
 return {points,edges};
}

/** Targets of a sloped face's boundary polygon projected into `plane`. */
export function faceTargetsInPlane(face:MoveSnapFace,plane:MoveSnapPlane):{points:SnapTarget[];edges:[Point2,Point2][]}{
 const pts2=face.points.map(p=>projectToPlane(p,plane));
 const edges2=face.edges.map(([a,b])=>[projectToPlane(a,plane),projectToPlane(b,plane)] as [Point2,Point2]);
 const targets:SnapTarget[]=[
  ...pts2.map(at=>({at,kind:'corner' as const,label:t`corner of ${face.name}`})),
  ...edges2.map(([a,b])=>({at:[(a[0]+b[0])/2,(a[1]+b[1])/2] as Point2,kind:'edge-middle' as const,label:t`middle of a side of ${face.name}`})),
 ];
 if(pts2.length){
  const u0=Math.min(...pts2.map(p=>p[0])),u1=Math.max(...pts2.map(p=>p[0])),v0=Math.min(...pts2.map(p=>p[1])),v1=Math.max(...pts2.map(p=>p[1]));
  targets.push({at:[(u0+u1)/2,(v0+v1)/2],kind:'middle',label:t`middle of ${face.name}`});
 }
 return {points:targets,edges:edges2};
}

export function createMoveSnap(){
 let own:Point2[]=[],points:SnapTarget[]=[],edges:[Point2,Point2][]=[],memory:readonly SnapTarget[]=[],plane:MoveSnapPlane=WORKPLANE;
 return {
  /**
   * At the start of a move (or when moving onto a new plane): the moved bodies and the others, boxes in world
   * millimetres. When `plane` and `base` are given, `own` is relative to `base` on `plane` (so `adjust(u, v, tol)` takes
   * the pointer's `(u, v)` on `plane` and returns the snapped `(u, v)`).
   */
  begin(moved:readonly MoveSnapBody[],others:readonly MoveSnapBody[],onPlane?:MoveSnapPlane,base?:Vec3,face?:MoveSnapFace,extra?:{readonly points:readonly SnapTarget[];readonly edges:readonly [Point2,Point2][]}){
   memory=[];plane=onPlane??WORKPLANE;
   if(!moved.length){own=[];return;}
   const min=[0,1].map(i=>Math.min(...moved.map(b=>b.min[i]))),max=[0,1].map(i=>Math.max(...moved.map(b=>b.max[i])));
   const ox=base?base[0]:0,oy=base?base[1]:0;
   own=boxTargets({id:'',name:'',min:[min[0]-ox,min[1]-oy,0],max:[max[0]-ox,max[1]-oy,0]}).points.map(p=>p.at);
   const faceScene=face?faceTargetsInPlane(face,plane):undefined;
   const bodyScenes=others.map(b=>boxTargetsInPlane(b,plane));
   const origin=projectToPlane([0,0,0],plane);
   points=[...(extra?.points??[]),...(faceScene?.points??[]),...bodyScenes.flatMap(s=>s.points),{at:origin,kind:'origin',label:t('the origin')}];
   edges=[...(extra?.edges??[]),...(faceScene?.edges??[]),...bodyScenes.flatMap(s=>s.edges)];
  },
  /** A proposed move (or plane `(u, v)` when begun with `base`), and the move after snapping. `tolerance` in mm. */
  adjust(dx:number,dy:number,tolerance:number):MoveSnapResult{
   let best:{snap:PointSnap;rank:number;d:number;from:Point2}|undefined;
   for(const p of own){
    const at:Point2=[p[0]+dx,p[1]+dy],snap=snapPoint(at,{points,edges},memory,{tolerance,step:0});
    if(snap.reason==='step')continue;
    const rank=PRIORITY.indexOf(snap.reason),d=Math.hypot(snap.point[0]-at[0],snap.point[1]-at[1]);
    if(!best||rank<best.rank||rank===best.rank&&d<best.d)best={snap,rank,d,from:at};
   }
   if(!best)return {dx,dy};
   memory=best.snap.memory;
   return {dx:dx+best.snap.point[0]-best.from[0],dy:dy+best.snap.point[1]-best.from[1],snap:best.snap,at:best.snap.point};
  },
  end(){memory=[];own=[];points=[];edges=[];plane=WORKPLANE;},
  get memory(){return memory;},
  get plane(){return plane;},
 };
}
