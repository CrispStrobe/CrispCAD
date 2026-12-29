// SPDX-License-Identifier: BSD-3-Clause
// 3D tape-measure construction guides (PLAN.md P52, SketchUp parity):
// pure geometry, edge/face offset builders, plane projection, and 3D snap resolution.
// Transient view/sketch aids only — never persisted in the document or undo history.
import {t} from '@brickwright/cad-core';
import type {AxisSnapTarget,Point2,SnapTarget,Vec3} from '@brickwright/cad-core';
import {projectToPlane} from './move-snap.js';
import type {MoveSnapPlane} from './move-snap.js';

export interface GuidePoint {
 readonly id:string;
 readonly kind:'point';
 readonly at:Vec3;
 /** Optional origin point of the tape-measure span so a faint leader tail can be drawn. */
 readonly from?:Vec3;
 readonly label?:string;
}

export interface GuideLine {
 readonly id:string;
 readonly kind:'line';
 readonly origin:Vec3;
 /** Unit direction vector of the infinite construction line. */
 readonly dir:Vec3;
 readonly label?:string;
}

export type ConstructionGuide=GuidePoint|GuideLine;

export interface FaceEdgeHit {
 readonly a:Vec3;
 readonly b:Vec3;
 readonly dir:Vec3;
 /** Unit vector lying in the face plane, perpendicular to the edge and pointing into the face. */
 readonly inward:Vec3;
 readonly closest:Vec3;
 readonly distance:number;
 readonly length:number;
}

export interface GuidePickSnap {
 readonly point:Vec3;
 readonly kind:'guide-point'|'guide-crossing'|'corner'|'edge-middle'|'guide-line'|'edge'|'raw';
 readonly label:string;
}

const sub=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const add=(a:Vec3,b:Vec3):Vec3=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const scale=(a:Vec3,s:number):Vec3=>[a[0]*s,a[1]*s,a[2]*s];
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const len=(a:Vec3)=>Math.hypot(a[0],a[1],a[2]);
const unit=(a:Vec3):Vec3|undefined=>{const l=len(a);return l>1e-9?[a[0]/l,a[1]/l,a[2]/l]:undefined;};
const dist=(a:Vec3,b:Vec3)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const round6=(v:number)=>Number(v.toFixed(6))+0;
const clean3=(v:Vec3):Vec3=>[round6(v[0]),round6(v[1]),round6(v[2])];

let nextGuideId=1;
const makeId=(prefix:string)=>`${prefix}-${nextGuideId++}`;

/** Creates a 3D guide point placed along `from -> to` at `distanceMm` (or directly at `to`). */
export function guidePointAlong(from:Vec3,to:Vec3,distanceMm?:number,label?:string):GuidePoint{
 const delta=sub(to,from),d=len(delta);
 if(distanceMm===undefined||!(d>1e-9))return {id:makeId('gp'),kind:'point',at:clean3(to),from:clean3(from),label};
 const dir=scale(delta,1/d);
 return {id:makeId('gp'),kind:'point',at:clean3(add(from,scale(dir,distanceMm))),from:clean3(from),label};
}

/** Creates a 3D guide point offset along a flat face's normal from `hitPoint`. */
export function guidePointOffsetFromFace(hitPoint:Vec3,normal:Vec3,offsetMm:number,label?:string):GuidePoint{
 const n=unit(normal)??[0,0,1];
 return {id:makeId('gp'),kind:'point',at:clean3(add(hitPoint,scale(n,offsetMm))),from:clean3(hitPoint),label};
}

/** Creates an infinite 3D construction guide line passing through `a` and `b`. */
export function guideLineFromPoints(a:Vec3,b:Vec3,label?:string):GuideLine|undefined{
 const dir=unit(sub(b,a));
 if(!dir)return undefined;
 return {id:makeId('gl'),kind:'line',origin:clean3(a),dir:clean3(dir),label};
}

/** Creates a 3D construction guide line parallel to edge `edgeA -> edgeB`, offset by `offsetMm` along `direction`. */
export function guideLineOffsetFromEdge(edgeA:Vec3,edgeB:Vec3,direction:Vec3,offsetMm:number,label?:string):GuideLine|undefined{
 const dir=unit(sub(edgeB,edgeA)),shift=unit(direction);
 if(!dir||!shift)return undefined;
 const mid=scale(add(edgeA,edgeB),0.5);
 return {id:makeId('gl'),kind:'line',origin:clean3(add(mid,scale(shift,offsetMm))),dir:clean3(dir),label};
}

/** Closest point on segment `[a, b]` to `p`, plus parameter `t in [0, 1]`. */
function closestOnSegment(p:Vec3,a:Vec3,b:Vec3):{point:Vec3;t:number;distance:number}{
 const ab=sub(b,a),ab2=dot(ab,ab);
 if(!(ab2>1e-12))return {point:a,t:0,distance:dist(p,a)};
 const t=Math.max(0,Math.min(1,dot(sub(p,a),ab)/ab2));
 const point=add(a,scale(ab,t));
 return {point,t,distance:dist(p,point)};
}

/** Closest point on infinite line `(origin, dir)` to `p`. */
function closestOnLine(p:Vec3,origin:Vec3,dir:Vec3):{point:Vec3;s:number;distance:number}{
 const s=dot(sub(p,origin),dir);
 const point=add(origin,scale(dir,s));
 return {point,s,distance:dist(p,point)};
}

/**
 * Finds the straight boundary edge of a flat face nearest to `point` and computes the unit
 * in-face inward normal pointing toward the face's interior.
 */
export function nearestFaceEdge(point:Vec3,edges:readonly (readonly [Vec3,Vec3])[],faceNormal:Vec3):FaceEdgeHit|undefined{
 const n=unit(faceNormal);
 if(!n||!edges.length)return undefined;
 // Compute face centroid from unique edge endpoints so inward normal consistently points into the face.
 let cx=0,cy=0,cz=0,count=0;
 for(const [a,b] of edges){cx+=a[0]+b[0];cy+=a[1]+b[1];cz+=a[2]+b[2];count+=2;}
 const centroid:Vec3=[cx/count,cy/count,cz/count];
 let best:FaceEdgeHit|undefined;
 for(const [a,b] of edges){
  const length=dist(a,b);
  if(!(length>1e-6))continue;
  const dir=unit(sub(b,a));
  if(!dir)continue;
  const hit=closestOnSegment(point,a,b);
  if(!best||hit.distance<best.distance-1e-6){
   const perp=unit(cross(n,dir));
   if(!perp)continue;
   const mid=scale(add(a,b),0.5);
   const toCenter=sub(centroid,mid);
   const inward:Vec3=dot(toCenter,perp)>=0?perp:scale(perp,-1);
   best={a,b,dir,inward,closest:hit.point,distance:hit.distance,length};
  }
 }
 return best;
}

/** Pairwise 3D crossing points of non-parallel coplanar `GuideLine` pairs within `eps` mm. */
export function guideIntersections3D(guides:readonly ConstructionGuide[],eps=1e-3):Vec3[]{
 const lines=guides.filter((g):g is GuideLine=>g.kind==='line');
 const out:Vec3[]=[];
 for(let i=0;i<lines.length;i++){
  for(let j=i+1;j<lines.length;j++){
   const a=lines[i],b=lines[j];
   const n=cross(a.dir,b.dir),n2=dot(n,n);
   if(n2<1e-10)continue; // parallel
   const w=sub(b.origin,a.origin);
   const skew=Math.abs(dot(w,n))/Math.sqrt(n2);
   if(skew>eps)continue;
   const s=dot(cross(w,b.dir),n)/n2;
   const pt=add(a.origin,scale(a.dir,s));
   if(!out.some(p=>dist(p,pt)<1e-3))out.push(clean3(pt));
  }
 }
 return out;
}

/** 3D targets of visible construction guides for 1D axis snapping (`snapAlongAxis` in tool handles). */
export function guideAxisTargets(guides:readonly ConstructionGuide[]):AxisSnapTarget[]{
 const out:AxisSnapTarget[]=[];
 for(const g of guides){
  if(g.kind==='point')out.push({at:g.at,kind:'corner',label:g.label||t('guide point')});
 }
 for(const pt of guideIntersections3D(guides)){
  out.push({at:pt,kind:'corner',label:t('guide crossing')});
 }
 return out;
}

/**
 * Projects visible 3D construction guides onto an arbitrary 2D plane (`WORKPLANE`, sloped face, or sketch plane):
 * - in-plane guide points -> `point` snap targets
 * - out-of-plane guide line pierce points -> `crossing` snap targets
 * - in-plane guide lines -> long 2D segments `[Point2, Point2]` + their pairwise 2D intersections
 */
export function guidesForPlane(guides:readonly ConstructionGuide[],plane:MoveSnapPlane,tolerance=1e-2,halfSpan=2000):{points:SnapTarget[];edges:[Point2,Point2][]}{
 const points:SnapTarget[]=[];
 const edges:[Point2,Point2][]=[];
 const inPlaneLines:{o:Point2;d:Point2}[]=[];
 const addUniquePoint=(at:Point2,kind:SnapTarget['kind'],label:string)=>{
  if(!points.some(p=>Math.hypot(p.at[0]-at[0],p.at[1]-at[1])<1e-4))points.push({at,kind,label});
 };
 for(const g of guides){
  if(g.kind==='point'){
   const signed=dot(g.at,plane.z)-plane.distance;
   if(Math.abs(signed)<=tolerance)addUniquePoint(projectToPlane(g.at,plane),'point',g.label||t('guide point'));
  }else{
   const dz=dot(g.dir,plane.z);
   const signed=dot(g.origin,plane.z)-plane.distance;
   if(Math.abs(dz)<=1e-4){
    if(Math.abs(signed)<=tolerance){
     const o=projectToPlane(g.origin,plane);
     const d2Raw:Point2=[dot(g.dir,plane.x),dot(g.dir,plane.y)];
     const l=Math.hypot(d2Raw[0],d2Raw[1]);
     if(l>1e-6){
      const d:Point2=[d2Raw[0]/l,d2Raw[1]/l];
      inPlaneLines.push({o,d});
      edges.push([[o[0]-d[0]*halfSpan,o[1]-d[1]*halfSpan],[o[0]+d[0]*halfSpan,o[1]+d[1]*halfSpan]]);
     }
    }
   }else{
    const s=-signed/dz;
    const hit=add(g.origin,scale(g.dir,s));
    addUniquePoint(projectToPlane(hit,plane),'corner',t('guide crossing'));
   }
  }
 }
 // Pairwise 2D crossings between in-plane guide lines.
 for(let i=0;i<inPlaneLines.length;i++){
  for(let j=i+1;j<inPlaneLines.length;j++){
   const a=inPlaneLines[i],b=inPlaneLines[j];
   const det=a.d[0]*b.d[1]-a.d[1]*b.d[0];
   if(Math.abs(det)<1e-6)continue;
   const dx=b.o[0]-a.o[0],dy=b.o[1]-a.o[1];
   const s=(dx*b.d[1]-dy*b.d[0])/det;
   addUniquePoint([a.o[0]+a.d[0]*s,a.o[1]+a.d[1]*s],'corner',t('guide crossing'));
  }
 }
 return {points,edges};
}

/** Projects visible 3D construction guides into a sketch's local `(u, v)` coordinates (relative to `frame.origin`). */
export function guidesForSketchFrame(
 guides:readonly ConstructionGuide[],
 frame:{readonly origin:Vec3;readonly u:Vec3;readonly v:Vec3;readonly n:Vec3},
 tolerance=1e-2,
 halfSpan=2000,
):{points:{at:[number,number];label:string}[];lines:[[number,number],[number,number]][]}{
 const plane:MoveSnapPlane={x:frame.u,y:frame.v,z:frame.n,distance:dot(frame.origin,frame.n)};
 const ou=dot(frame.origin,frame.u),ov=dot(frame.origin,frame.v);
 const projected=guidesForPlane(guides,plane,tolerance,halfSpan);
 const shift=([x,y]:Point2):[number,number]=>[round6(x-ou),round6(y-ov)];
 return {
  points:projected.points.map(p=>({at:shift(p.at),label:p.label})),
  lines:projected.edges.map(([a,b])=>[shift(a),shift(b)]),
 };
}

/** Distance from point `p` to ray `(rayOrigin, rayDir)` (unit `rayDir`), or Infinity if behind ray. */
function distanceToRay(p:Vec3,rayOrigin:Vec3,rayDir:Vec3):number{
 const rel=sub(p,rayOrigin);
 const along=dot(rel,rayDir);
 if(along<0)return Infinity;
 const proj=add(rayOrigin,scale(rayDir,along));
 return dist(p,proj);
}

/** Closest points between ray `(ro, rd)` and infinite line `(lo, ld)` (both unit directions). */
function rayToLineClosest(ro:Vec3,rd:Vec3,lo:Vec3,ld:Vec3):{linePoint:Vec3;distance:number}|undefined{
 const w=sub(ro,lo);
 const b=dot(rd,ld),d=dot(rd,w),e=dot(ld,w);
 const denom=1-b*b;
 if(denom<1e-8)return undefined;
 const s=(b*e-d)/denom;
 if(s<0)return undefined;
 const tLine=(e-b*d)/denom;
 const pr=add(ro,scale(rd,s));
 const pl=add(lo,scale(ld,tLine));
 return {linePoint:pl,distance:dist(pr,pl)};
}

/**
 * Snaps a 3D picked point against visible construction guides (points, crossings, lines)
 * and optionally the hit face's corners, edge midpoints, and straight boundary edges.
 */
export function snap3DPickPoint(
 raw:Vec3,
 rayOrigin:Vec3,
 rayDir:Vec3,
 options:{
  readonly guides:readonly ConstructionGuide[];
  readonly facePoints?:readonly Vec3[];
  readonly faceEdges?:readonly (readonly [Vec3,Vec3])[];
  readonly toleranceMm:number;
 },
):GuidePickSnap{
 const rd=unit(rayDir)??[0,0,-1];
 const tol=Math.max(1e-3,options.toleranceMm);

 // Helper to pick closest point candidate within tolerance (measured perpendicular to pick ray).
 const pickPointCandidate=(pts:readonly {at:Vec3;label:string}[],kind:GuidePickSnap['kind']):GuidePickSnap|undefined=>{
  let best:GuidePickSnap|undefined,bestD=tol;
  for(const item of pts){
   const d=distanceToRay(item.at,rayOrigin,rd);
   if(d<bestD){bestD=d;best={point:clean3(item.at),kind,label:item.label};}
  }
  return best;
 };

 // 1) Visible guide points.
 const guidePoints=options.guides.filter((g):g is GuidePoint=>g.kind==='point').map(g=>({at:g.at,label:g.label||t('guide point')}));
 const gpHit=pickPointCandidate(guidePoints,'guide-point');
 if(gpHit)return gpHit;

 // 2) Visible 3D guide-line intersections.
 const crossings=guideIntersections3D(options.guides).map(at=>({at,label:t('guide crossing')}));
 const gcHit=pickPointCandidate(crossings,'guide-crossing');
 if(gcHit)return gcHit;

 // 3) Face corners.
 if(options.facePoints?.length){
  const cHit=pickPointCandidate(options.facePoints.map(at=>({at,label:t('corner')})),'corner');
  if(cHit)return cHit;
 }

 // 4) Face edge midpoints.
 if(options.faceEdges?.length){
  const mids=options.faceEdges.map(([a,b])=>({at:scale(add(a,b),0.5),label:t('middle of the edge')}));
  const mHit=pickPointCandidate(mids,'edge-middle');
  if(mHit)return mHit;
 }

 // 5) Nearest point on a visible 3D guide line.
 let bestLine:GuidePickSnap|undefined,bestLineD=tol;
 for(const g of options.guides){
  if(g.kind!=='line')continue;
  const hit=rayToLineClosest(rayOrigin,rd,g.origin,g.dir);
  if(hit&&hit.distance<bestLineD){
   bestLineD=hit.distance;
   bestLine={point:clean3(hit.linePoint),kind:'guide-line',label:g.label||t('on guide line')};
  }
 }
 if(bestLine)return bestLine;

 // 6) Nearest point on a face boundary edge.
 if(options.faceEdges?.length){
  let bestEdge:GuidePickSnap|undefined,bestEdgeD=tol;
  for(const [a,b] of options.faceEdges){
   const hit=closestOnSegment(raw,a,b);
   if(hit.distance<bestEdgeD){
    bestEdgeD=hit.distance;
    bestEdge={point:clean3(hit.point),kind:'edge',label:t('on edge')};
   }
  }
  if(bestEdge)return bestEdge;
 }

 // Fallback: nearest point on a guide line to raw point (helps orthographic/direct picks).
 for(const g of options.guides){
  if(g.kind!=='line')continue;
  const hit=closestOnLine(raw,g.origin,g.dir);
  if(hit.distance<tol)return {point:clean3(hit.point),kind:'guide-line',label:g.label||t('on guide line')};
 }

 return {point:clean3(raw),kind:'raw',label:''};
}
