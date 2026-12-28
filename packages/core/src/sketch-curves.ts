// SPDX-License-Identifier: BSD-3-Clause
/** Plane geometry of the curves of a drawn sketch: where they meet, and the nearest point on them. Not part of the SDK. */
import {sketchBulgeArc} from './sketch-outline.js';
import type {SketchPoint} from './sketch-outline.js';
import type {DrawnCurve,SketchDrawingProfile} from './sketch-drawing.js';

/** Closer than this (mm) is the same place. */
export const NEAR=1e-5;
// ---- One curve as geometry -----------------------------------------------------------------------
export type P=readonly [number,number];
export interface Straight {type:'line';a:P;b:P}
export interface Round {type:'arc';center:P;radius:number;start:number;sweep:number;full:boolean}
export type Shape=Straight|Round;
export const TAU=2*Math.PI;
export const dist=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

export function shapeOf(profile:Pick<SketchDrawingProfile,'points'>,curve:DrawnCurve):Shape|undefined{
 if(curve.kind==='circle'){const center=profile.points[curve.center];return curve.radius>NEAR?{type:'arc',center,radius:curve.radius,start:0,sweep:TAU,full:true}:undefined;}
 const a=profile.points[curve.from],b=profile.points[curve.to];if(dist(a,b)<NEAR)return undefined;
 if(curve.kind==='arc'){const arc=sketchBulgeArc(a,b,curve.bulge);if(arc&&arc.radius<1e7)return {type:'arc',...arc,full:false};}
 return {type:'line',a,b};
}
export const at=(s:Shape,u:number):SketchPoint=>s.type==='line'?[s.a[0]+u*(s.b[0]-s.a[0]),s.a[1]+u*(s.b[1]-s.a[1])]:[s.center[0]+s.radius*Math.cos(s.start+u*s.sweep),s.center[1]+s.radius*Math.sin(s.start+u*s.sweep)];
export const lengthOf=(s:Shape)=>s.type==='line'?dist(s.a,s.b):Math.abs(s.sweep)*s.radius;
/** Bounds for the pair filter in arrangeDrawing. A short arc may have a
 * supporting circle many letters wide. Only the endpoints and the cardinal
 * directions crossed by the sweep can be extrema. */
export function meetingBounds(s:Shape):[number,number,number,number]{
 if(s.type==='line')return [Math.min(s.a[0],s.b[0]),Math.min(s.a[1],s.b[1]),Math.max(s.a[0],s.b[0]),Math.max(s.a[1],s.b[1])];
 const [x,y]=s.center,r=s.radius;
 if(s.full)return [x-r,y-r,x+r,y+r];
 const a=at(s,0),b=at(s,1);
 let left=Math.min(a[0],b[0]),bottom=Math.min(a[1],b[1]),right=Math.max(a[0],b[0]),top=Math.max(a[1],b[1]);
 const end=s.start+s.sweep,quarter=TAU/4;
 for(let k=Math.ceil(Math.min(s.start,end)/quarter);k<=Math.max(s.start,end)/quarter;k++){
  switch((k%4+4)%4){
   case 0:right=x+r;break;
   case 1:top=y+r;break;
   case 2:left=x-r;break;
   case 3:bottom=y-r;break;
  }
 }
 // The intersection of the supporting curves may be within NEAR of
 // both endpoints. Keep that margin, bounded by the old circle box.
 return [Math.max(x-r,left-NEAR),Math.max(y-r,bottom-NEAR),Math.min(x+r,right+NEAR),Math.min(y+r,top+NEAR)];
}
/** Where along the curve (0 to 1) it comes nearest to p, and how near. */
export function nearestOn(s:Shape,p:P):{u:number;d:number}{
 let u:number;
 if(s.type==='line'){const x=s.b[0]-s.a[0],y=s.b[1]-s.a[1];u=Math.max(0,Math.min(1,((p[0]-s.a[0])*x+(p[1]-s.a[1])*y)/(x*x+y*y)));}
 else{
  const turn=(Math.atan2(p[1]-s.center[1],p[0]-s.center[0])-s.start)*Math.sign(s.sweep);
  u=((turn%TAU)+TAU)%TAU/Math.abs(s.sweep);
  if(u>1)u=(u-1)*Math.abs(s.sweep)<(TAU-Math.abs(s.sweep))/2?1:0;
 }
 return {u,d:dist(at(s,u),p)};
}
export function meetings(a:Shape,b:Shape):SketchPoint[]{
 if(a.type==='line'&&b.type==='line'){
  const x=a.b[0]-a.a[0],y=a.b[1]-a.a[1],v=b.b[0]-b.a[0],w=b.b[1]-b.a[1],det=x*w-y*v;
  if(Math.abs(det)<1e-12*Math.hypot(x,y)*Math.hypot(v,w))return [];
  const u=((b.a[0]-a.a[0])*w-(b.a[1]-a.a[1])*v)/det;return [[a.a[0]+u*x,a.a[1]+u*y]];
 }
 if(a.type==='arc'&&b.type==='line')return meetings(b,a);
 if(a.type==='line'&&b.type==='arc'){
  const l=dist(a.a,a.b),x=(a.b[0]-a.a[0])/l,y=(a.b[1]-a.a[1])/l,along=(b.center[0]-a.a[0])*x+(b.center[1]-a.a[1])*y,foot:SketchPoint=[a.a[0]+along*x,a.a[1]+along*y],off=dist(foot,b.center),half=b.radius**2-off**2;
  // Touching to rounding is one meeting, not two or none.
  if(Math.abs(off-b.radius)<NEAR/10)return [foot];
  if(half<0)return [];const h=Math.sqrt(half);return [[foot[0]-h*x,foot[1]-h*y],[foot[0]+h*x,foot[1]+h*y]];
 }
 if(a.type==='arc'&&b.type==='arc'){
  const d=dist(a.center,b.center);if(d<NEAR)return [];
  const x=(b.center[0]-a.center[0])/d,y=(b.center[1]-a.center[1])/d,along=(d*d+a.radius**2-b.radius**2)/(2*d),half=a.radius**2-along**2,foot:SketchPoint=[a.center[0]+along*x,a.center[1]+along*y];
  if(Math.abs(d-a.radius-b.radius)<NEAR/10||Math.abs(d-Math.abs(a.radius-b.radius))<NEAR/10)return [foot];
  if(half<0)return [];const h=Math.sqrt(half);return [[foot[0]-h*y,foot[1]+h*x],[foot[0]+h*y,foot[1]-h*x]];
 }
 return [];
}
