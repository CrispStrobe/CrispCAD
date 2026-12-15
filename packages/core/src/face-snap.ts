// SPDX-License-Identifier: BSD-3-Clause
/**
 * Snapping on a face (P40, the first part of P25): one pure function from the face's edges and the pointer, both in the
 * sketch's coordinates on the face, to where the point lands, why, and the guide lines to show.
 *
 * Fixed priority, nearest first within each kind: a corner of the face, the middle of one of its edges, the middle of the
 * face, the sketch's 0, 0, a point on an edge; else the pointer rounded to the step. Only what lies within `tolerance` (mm)
 * of the pointer counts. One switch (`off`) turns it all off but the step.
 */
import {t} from './i18n.js';

export type Point2=readonly [number,number];
/** One edge of the face as a polyline in the sketch's coordinates (a straight edge has two points). */
export type SnapEdge=readonly Point2[];
export type SnapReason='corner'|'edge-middle'|'face-middle'|'origin'|'on-edge'|'step';
export interface FaceSnap {
 readonly point:[number,number];
 readonly reason:SnapReason;
 /** In words, for the label beside the pointer. */
 readonly label:string;
 /** Lines to draw while it holds: the edge that was met, or the cross through a middle. */
 readonly guides:readonly (readonly [Point2,Point2])[];
}
export interface FaceSnapOptions {
 /** How near (mm) a point must be to be met: a number of pixels times the millimetres per pixel. */
 readonly tolerance:number;
 /** Rounding where nothing is met (mm); 0 keeps the pointer. */
 readonly step:number;
 readonly off?:boolean;
}

const distance=(a:Point2,b:Point2)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
/** The point half way along a polyline. */
export function edgeMiddle(edge:SnapEdge):[number,number]{
 const lengths=edge.slice(1).map((p,i)=>distance(edge[i],p)),total=lengths.reduce((a,b)=>a+b,0);
 let left=total/2;
 for(let i=0;i<lengths.length;i++){
  if(left<=lengths[i]||i===lengths.length-1){const s=lengths[i]?Math.min(1,left/lengths[i]):0,a=edge[i],b=edge[i+1];return [a[0]+(b[0]-a[0])*s,a[1]+(b[1]-a[1])*s];}
  left-=lengths[i];
 }
 return [edge[0][0],edge[0][1]];
}
/** The nearest point on a polyline, and the segment it is on. */
function nearestOn(edge:SnapEdge,p:Point2):{point:[number,number];segment:[Point2,Point2];distance:number}{
 let best={point:[edge[0][0],edge[0][1]] as [number,number],segment:[edge[0],edge[edge.length-1]] as [Point2,Point2],distance:Infinity};
 for(let i=0;i+1<edge.length;i++){
  const a=edge[i],b=edge[i+1],dx=b[0]-a[0],dy=b[1]-a[1],length2=dx*dx+dy*dy,s=length2?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/length2)):0;
  const point:[number,number]=[a[0]+dx*s,a[1]+dy*s],d=distance(point,p);
  if(d<best.distance)best={point,segment:[a,b],distance:d};
 }
 return best;
}
/** The middle of the face: the middle of the box around its edges. */
export function faceMiddle(edges:readonly SnapEdge[]):[number,number]|undefined{
 const points=edges.flat();if(!points.length)return undefined;
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
 return [(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ys)+Math.max(...ys))/2];
}
const round=(value:number,step:number)=>step>0?Number((Math.round(value/step)*step).toFixed(9))+0:value;

/** Where a point at `pointer` lands on a face with these edges. */
export function snapOnFace(pointer:Point2,edges:readonly SnapEdge[],options:FaceSnapOptions):FaceSnap{
 const {tolerance}=options,cross=(p:Point2):(readonly [Point2,Point2])[]=>[[[p[0]-tolerance*3,p[1]],[p[0]+tolerance*3,p[1]]],[[p[0],p[1]-tolerance*3],[p[0],p[1]+tolerance*3]]];
 if(!options.off){
  const near=<T extends {point:Point2}>(list:readonly T[])=>list.map(entry=>({...entry,d:distance(entry.point,pointer)})).filter(entry=>entry.d<=tolerance).sort((a,b)=>a.d-b.d)[0];
  const corner=near(edges.flatMap(edge=>edge.length?[{point:edge[0],edge},{point:edge[edge.length-1],edge}]:[]));
  if(corner)return {point:[corner.point[0],corner.point[1]],reason:'corner',label:t('corner of the face'),guides:[]};
  const middle=near(edges.filter(edge=>edge.length>1).map(edge=>({point:edgeMiddle(edge),edge})));
  if(middle)return {point:[middle.point[0],middle.point[1]],reason:'edge-middle',label:t('middle of the edge'),guides:[[middle.edge[0],middle.edge[middle.edge.length-1]]]};
  const centre=faceMiddle(edges);
  if(centre&&distance(centre,pointer)<=tolerance)return {point:centre,reason:'face-middle',label:t('middle of the face'),guides:cross(centre)};
  if(distance([0,0],pointer)<=tolerance)return {point:[0,0],reason:'origin',label:t('0, 0 of the sketch'),guides:cross([0,0])};
  const on=edges.filter(edge=>edge.length>1).map(edge=>nearestOn(edge,pointer)).sort((a,b)=>a.distance-b.distance)[0];
  if(on&&on.distance<=tolerance)return {point:on.point,reason:'on-edge',label:t('on the edge'),guides:[on.segment]};
 }
 return {point:[round(pointer[0],options.step),round(pointer[1],options.step)],reason:'step',label:'',guides:[]};
}
