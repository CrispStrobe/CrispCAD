// SPDX-License-Identifier: BSD-3-Clause
/**
 * Where the copies of a pattern along a line lie (document version 110). A copy keeps its distance to the line and turns
 * with it, without rolling about it: along an arc as the arc turns, at a corner by the shortest way.
 */
import {t} from './i18n.js';
import {arcCircle} from './space-curve.js';
import type {SweepPath,SweepSegment} from './code-sweep.js';
import type {Vec3} from './document.js';

/** First turned about `axis` through `from` by `angle` degrees, then moved from `from` to `to`. */
export interface PatternMove {readonly axis:Vec3;readonly angle:number;readonly from:Vec3;readonly to:Vec3}
export interface PatternSpread {
 readonly count:number;
 /** From copy to copy along the line; without one the copies share the whole line. */
 readonly spacing?:number;
 /** Where on the line the first copy is, from its start. */
 readonly start?:number;
 readonly reverse?:boolean;
 /** Copies keep the direction of the first. */
 readonly fixed?:boolean;
}
type Turn=readonly [number,number,number,number];
const sub=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add=(a:Vec3,b:Vec3,k=1):Vec3=>[a[0]+k*b[0],a[1]+k*b[1],a[2]+k*b[2]];
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],size=(a:Vec3)=>Math.hypot(...a),unit=(a:Vec3):Vec3=>{const l=size(a);return [a[0]/l,a[1]/l,a[2]/l];};
const cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const about=(axis:Vec3,angle:number):Turn=>{const s=Math.sin(angle/2);return [Math.cos(angle/2),axis[0]*s,axis[1]*s,axis[2]*s];};
/** First b, then a. */
const then=(a:Turn,b:Turn):Turn=>[a[0]*b[0]-a[1]*b[1]-a[2]*b[2]-a[3]*b[3],a[0]*b[1]+a[1]*b[0]+a[2]*b[3]-a[3]*b[2],a[0]*b[2]-a[1]*b[3]+a[2]*b[0]+a[3]*b[1],a[0]*b[3]+a[1]*b[2]-a[2]*b[1]+a[3]*b[0]];
/** The shortest turn from one direction to another; straight back it goes round Z where it can. */
function between(a:Vec3,b:Vec3):Turn{
 const n=cross(a,b),s=size(n);if(s>1e-9)return about(unit(n),Math.atan2(s,dot(a,b)));
 if(dot(a,b)>0)return [1,0,0,0];
 const up:Vec3=Math.abs(a[2])<.9?[0,0,1]:[1,0,0];return about(unit(add(up,a,-dot(up,a))),Math.PI);
}
interface Stretch {readonly length:number;at(s:number):Vec3;/** The turn since its start. */turned(s:number):Turn;readonly first:Vec3;readonly last:Vec3}
function stretch(a:Vec3,s:SweepSegment):Stretch|undefined{
 const circle=s.kind==='arc'?arcCircle(a,s):undefined;
 if(!circle){const v=sub(s.to,a),length=size(v);if(!(length>1e-9))return undefined;const way=unit(v);return {length,at:d=>add(a,way,d),turned:()=>[1,0,0,0],first:way,last:way};}
 const {centre,x,y,angle}=circle,radius=size(x),axis=unit(cross(x,y)),way=(w:number)=>unit(add([-Math.sin(w)*x[0],-Math.sin(w)*x[1],-Math.sin(w)*x[2]],y,Math.cos(w)));
 return {length:radius*angle,at:d=>add(add(centre,x,Math.cos(d/radius)),y,Math.sin(d/radius)),turned:d=>about(axis,d/radius),first:way(0),last:way(angle)};
}
const ends=(path:SweepPath)=>path.segments.map((_,i)=>i?path.segments[i-1].to:path.start);
export function reversedPath(path:SweepPath):SweepPath{
 const from=ends(path);return {start:path.segments.at(-1)?.to??path.start,segments:path.segments.map((s,i):SweepSegment=>s.kind==='arc'?{kind:'arc',via:s.via,to:from[i]}:{kind:'line',to:from[i]}).reverse()};
}
export const pathIsClosed=(path:SweepPath):boolean=>path.segments.length>0&&size(sub(path.segments.at(-1)!.to,path.start))<1e-6;
export const pathLength=(path:SweepPath):number=>{const from=ends(path);return path.segments.reduce((sum,s,i)=>sum+(stretch(from[i],s)?.length??0),0);};
/** The place on the line nearest to a point, from its start. */
export function nearestOnPath(path:SweepPath,p:Vec3):{along:number;distance:number;at:Vec3}{
 let best={along:0,distance:size(sub(p,path.start)),at:path.start},gone=0;const from=ends(path);
 for(const [i,s] of path.segments.entries()){
  const part=stretch(from[i],s);if(!part)continue;const circle=s.kind==='arc'?arcCircle(from[i],s):undefined;let spot:number;
  if(!circle)spot=dot(sub(p,from[i]),part.first);
  else{const q=sub(p,circle.centre);let w=Math.atan2(dot(q,circle.y),dot(q,circle.x));if(w<0)w+=2*Math.PI;spot=w*size(circle.x);}
  for(const d of [Math.max(0,Math.min(part.length,spot)),0,part.length]){const at=part.at(d),distance=size(sub(p,at));if(distance<best.distance-1e-9)best={along:gone+d,distance,at};}
  gone+=part.length;
 }
 return best;
}
const shown=(v:number)=>String(Math.round(v*100)/100);
/** How each copy stands to the first one, which has none. */
export function movesAlong(line:SweepPath,{count,spacing,start=0,reverse,fixed}:PatternSpread):PatternMove[]{
 const path=reverse?reversedPath(line):line,closed=pathIsClosed(path),length=pathLength(path);
 if(!(length>1e-6))throw new Error(t('The line has no length.'));
 if(!(start>=0)||!(closed?start<length:start<length-1e-6))throw new Error(t`The first copy must lie on the line, which is ${shown(length)} mm long.`);
 const free=closed?length:length-start,step=spacing??(closed?free/count:free/(count-1));
 if(!(step>=.01))throw new Error(t('Use a spacing of at least 0.01 mm along the line'));
 // Round a closed line, the last copy must not reach the first.
 if(spacing!==undefined&&(closed?step*(count-1)>length-1e-6:step*(count-1)>free+1e-6))throw new Error(t`${count} copies ${shown(step)} mm apart need ${shown(step*(count-1))} mm. The line has ${shown(free)} mm.`);
 const from=ends(path),once=path.segments.flatMap((s,i)=>stretch(from[i],s)??[]),parts=closed?[...once,...once]:once;
 const starts:number[]=[],turns:Turn[]=[];let gone=0,turn:Turn=[1,0,0,0];
 for(const [i,part] of parts.entries()){if(i)turn=then(between(parts[i-1].last,part.first),turn);starts.push(gone);turns.push(turn);turn=then(part.turned(part.length),turn);gone+=part.length;}
 // At a corner a copy already looks along the line that follows.
 const place=(d:number)=>{let i=parts.length-1;while(i>0&&starts[i]>d+1e-6)i--;const own=Math.max(0,Math.min(parts[i].length,d-starts[i]));return {at:parts[i].at(own),turn:then(parts[i].turned(own),turns[i])};};
 const first=place(start),[w,x,y,z]=first.turn,back:Turn=[w,-x,-y,-z];
 return Array.from({length:count-1},(_,i)=>{
  const here=place(start+step*(i+1));let q=then(here.turn,back);if(q[0]<0)q=q.map(v=>-v) as unknown as Turn;
  const v:Vec3=[q[1],q[2],q[3]],s=size(v),none=fixed||s<1e-9;
  return {axis:none?[0,0,1]:unit(v),angle:none?0:2*Math.atan2(s,q[0])*180/Math.PI,from:first.at,to:here.at};
 });
}
/** A move as rows of a matrix and what is added after it. */
export function moveMatrix({axis:[x,y,z],angle,from,to}:PatternMove):{m:number[];d:Vec3}{
 const a=angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a),k=1-c,m=[c+x*x*k,x*y*k-z*s,x*z*k+y*s,y*x*k+z*s,c+y*y*k,y*z*k-x*s,z*x*k-y*s,z*y*k+x*s,c+z*z*k];
 return {m,d:[0,1,2].map(i=>to[i]-m[3*i]*from[0]-m[3*i+1]*from[1]-m[3*i+2]*from[2]) as Vec3};
}
