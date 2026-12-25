// SPDX-License-Identifier: BSD-3-Clause
// Points of a curve through space (core: space-curve.ts) for a line that is known exactly: as many as it takes for the lines
// and arcs that are made of them to stay within 0.01 mm. Used by lines laid onto a body and by the curves where bodies meet.
import {awayFrom,spacePath} from '@brickwright/cad-core';
import type {SpacePoint,Vec3} from '@brickwright/cad-core';

/** A stretch of the line without a corner: its points for s from 0 to 1. */
export interface Stretch {readonly spot:(s:number)=>Vec3;readonly straight:boolean;/** An arc of a circle, of less than half a turn. */readonly arc?:boolean}
export interface LaidPiece {points:SpacePoint[];closed:boolean}
const sub=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],size=(a:Vec3)=>Math.hypot(...a),unit=(a:Vec3):Vec3=>{const l=size(a)||1;return [a[0]/l,a[1]/l,a[2]/l];};
/** Where two stretches run on smoothly the line keeps its direction to this angle. */
const SMOOTH=Math.PI/180,CLOSE=.005;

export function fitCurve(runs:readonly Stretch[],ring:boolean):LaidPiece{
 const ends=runs.map(r=>({a:r.spot(0),b:r.spot(1),in:unit(sub(r.spot(2e-3),r.spot(0))),out:unit(sub(r.spot(1),r.spot(1-2e-3)))})),want=runs.map(r=>r.straight||r.arc?1:4);
 const meets=(i:number)=>{const j=(i+1)%runs.length,gap=size(sub(ends[i].b,ends[j].a));return {gap,smooth:gap<CLOSE&&size(sub(ends[i].out,ends[j].in))<SMOOTH};};
 let points:SpacePoint[]=[];
 for(let round=0;;round++){
  points=[];const first:number[]=[];
  runs.forEach((r,i)=>{
   const before=i||ring?meets((i+runs.length-1)%runs.length):undefined;
   first.push(points.length);points.push({at:before&&before.gap<CLOSE?ends[i].a.map((v,j)=>(v+ends[(i+runs.length-1)%runs.length].b[j])/2) as Vec3:ends[i].a,...(before?.smooth?{smooth:true as const}:{}),...(r.straight?{straight:true as const}:r.arc?{through:r.spot(.5)}:{})});
   // Closer together towards a corner, where nothing says which way the line goes on.
   for(let j=1;j<want[i];j++)points.push({at:r.spot((1-Math.cos(Math.PI*j/want[i]))/2),smooth:true});
   if(i+1<runs.length||ring){if(meets(i).gap>=CLOSE)points.push({at:ends[i].b,straight:true});}else points.push({at:ends[i].b});
  });
  const line=spacePath({kind:'space',id:'laid',points,...(ring?{closed:true as const}:{})},v=>v as number),list=line.segments,begin=(i:number)=>i?list[i-1].to:line.start;let done=true;
  runs.forEach((r,i)=>{
   if(r.straight||r.arc)return;const from=line.from[first[i]],last=first[i]+want[i],to=line.from[last]??list.length;let worst=0;
   for(let j=0;j<want[i];j++){const p=r.spot((1-Math.cos(Math.PI*(j+.5)/want[i]))/2);let near=Infinity;for(let q=from;q<to;q++)near=Math.min(near,awayFrom(p,begin(q),list[q]));worst=Math.max(worst,near);}
   if(worst>.01&&want[i]<64){want[i]*=2;done=false;}
  });
  if(done||round>5)break;
 }
 return {points,closed:ring};
}
