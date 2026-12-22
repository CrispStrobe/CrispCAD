// SPDX-License-Identifier: BSD-3-Clause
// CAD Script `sweep(profile, path, options)` (document version 88, docs/CODE-MODE.md#sweeps): the path as lines and arcs,
// and the frames the profile stands in along it. Both kernels build from this one description: the mesh kernel samples
// it (packages/geometry/src/sweep.ts), the exact kernel sweeps true surfaces (packages/exact/src/lower-cad-script.ts).
//
// The profile's origin runs on the path. At the start its Y axis points up (+Z) as far as the path allows; where the path
// rises steeper than about 65 degrees, its Y axis points along +Y instead. From there it turns only as much as the path does.
import {t} from './i18n.js';
import type {Vec3} from './document.js';

export type SweepSegment={kind:'line';to:Vec3}|{kind:'arc';via:Vec3;to:Vec3};
export interface SweepPath {start:Vec3;segments:SweepSegment[]}
export interface SweepDefinition {path:SweepPath;/** Degrees the profile turns about the path, evenly along its length. */twist:number;/** The profile's size at the end, changing evenly along the length from 1. */scale:number;/** Steps of a full turn, for the mesh. */segments:number}
export const MAX_SWEEP_SEGMENTS=256;
export const DEFAULT_SWEEP_STEPS=96;

const sub=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add=(a:Vec3,b:Vec3):Vec3=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],mul=(a:Vec3,s:number):Vec3=>[a[0]*s,a[1]*s,a[2]*s];
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const size=(a:Vec3)=>Math.hypot(...a),unit=(a:Vec3):Vec3=>mul(a,1/(size(a)||1));
/** `v` turned about the unit vector `axis`. */
const turned=(v:Vec3,axis:Vec3,angle:number):Vec3=>{const c=Math.cos(angle),s=Math.sin(angle);return add(add(mul(v,c),mul(cross(axis,v),s)),mul(axis,dot(axis,v)*(1-c)));};

type Piece={from:Vec3;to:Vec3;length:number;first:Vec3;last:Vec3}&({kind:'line'}|{kind:'arc';centre:Vec3;axis:Vec3;radius:number;angle:number});
function piece(from:Vec3,segment:SweepSegment):Piece{
 const {to}=segment;
 if(segment.kind==='line'){const length=size(sub(to,from));if(!(length>1e-6))throw new Error(t('The sweep path repeats a point.'));const along=unit(sub(to,from));return {kind:'line',from,to,length,first:along,last:along};}
 const u=sub(segment.via,from),v=sub(to,from),normal=cross(u,v),n2=dot(normal,normal);
 if(!(Math.sqrt(n2)>1e-9*Math.max(size(u),size(v))**2)||!(size(v)>1e-6))throw new Error(t('An arc of the sweep path needs three different points that are not in one line.'));
 const centre=add(from,mul(add(mul(cross(v,normal),dot(u,u)),mul(cross(normal,u),dot(v,v))),1/(2*n2))),axis=unit(normal),radius=size(sub(from,centre));
 // Start, via and end run anticlockwise about the normal of the triangle they form.
 const a=sub(from,centre),b=sub(to,centre);let angle=Math.atan2(dot(cross(a,b),axis),dot(a,b));if(angle<=0)angle+=2*Math.PI;
 return {kind:'arc',from,to,centre,axis,radius,angle,length:radius*angle,first:unit(cross(axis,a)),last:unit(cross(axis,b))};
}

/** The profile's place at one point of the path. A profile point (x, y) stands at `at + x·u + y·v`; at a corner it is moved
 * along `along` into the plane through `at` with normal `mitre`. */
export interface SweepStation {at:Vec3;u:Vec3;v:Vec3;along:Vec3;mitre?:Vec3}
export interface SweepLayout {
 stations:SweepStation[];
 /** The path ends where it starts: the last station is followed by the first, and there are no end faces. */
 closed:boolean;
 length:number;
 /** The tightest arc; Infinity without one. */
 radius:number;
 /** The largest turn of the path, and of the profile about it, between two stations (radians). */
 step:number;twistStep:number;
 /** Where the profile starts anew: at the start of the path and after each corner. `segment` counts the path's segments. */
 runs:{segment:number;at:Vec3;u:Vec3;v:Vec3;along:Vec3}[];
 /** Path and frame at the start. */
 origin:Vec3;u:Vec3;v:Vec3;along:Vec3;
}
const SMOOTH=Math.cos(1e-4),FLAT=1e-6;
const layouts=new WeakMap<SweepDefinition,SweepLayout>();
/** Check a sweep's path and place the profile along it. Throws what is wrong with the path, in words. */
export function sweepLayout(sweep:SweepDefinition):SweepLayout{
 const known=layouts.get(sweep);if(known)return known;
 const {path,twist,scale,segments}=sweep;
 if(!path.segments.length)throw new Error(t('A sweep path needs at least two points.'));
 const pieces:Piece[]=[];let from=path.start;for(const segment of path.segments){pieces.push(piece(from,segment));from=segment.to;}
 const reach=Math.max(1,...pieces.flatMap(p=>[...p.from,...p.to]).map(Math.abs)),closed=pieces.length>1&&size(sub(from,path.start))<=1e-7*reach;
 const joint=(a:Piece,b:Piece):boolean=>{
  const c=dot(a.last,b.first);if(c>=SMOOTH)return false;
  if(a.kind!=='line'||b.kind!=='line')throw new Error(t('The sweep path has a corner at an arc. Let the arc run on in the direction of its neighbours, or join two straight lines there.'));
  if(c<-.985)throw new Error(t('The sweep path turns back on itself. Open the corner, or round it with an arc.'));
  return true;
 };
 const corners=pieces.map((p,i)=>i?joint(pieces[i-1],p):closed&&joint(pieces[pieces.length-1],p));
 const plain=twist===0&&scale===1;
 if(corners.some(Boolean)&&!plain)throw new Error(t('Twist and end size need a path without corners. Round its corners first.'));
 if(closed&&!plain)throw new Error(t('Twist and end size need an open path.'));
 if(closed){
  let normal:Vec3=[0,0,0];
  for(const p of pieces)if(p.kind==='arc'&&size(normal)<.5)normal=p.axis;
  for(let i=1;i<pieces.length&&size(normal)<.5;i++){const c=cross(pieces[i-1].last,pieces[i].first);if(size(c)>1e-4)normal=unit(c);}
  if(pieces.some(p=>Math.abs(dot(sub(p.to,path.start),normal))>FLAT*reach||p.kind==='arc'&&size(cross(p.axis,normal))>1e-6))throw new Error(t('A closed sweep path must lie in one plane.'));
 }
 const length=pieces.reduce((sum,p)=>sum+p.length,0),along=pieces[0].first,up:Vec3=Math.abs(along[2])<.9?[0,0,1]:[0,1,0];
 let v=unit(sub(up,mul(along,dot(up,along)))),u=cross(v,along);
 const layout:SweepLayout={stations:[],closed,length,radius:Math.min(Infinity,...pieces.map(p=>p.kind==='arc'?p.radius:Infinity)),step:0,twistStep:0,runs:[{segment:0,at:path.start,u,v,along}],origin:path.start,u,v,along};
 const turn=twist*Math.PI/180;let done=0;
 const station=(at:Vec3,direction:Vec3,mitre?:Vec3)=>{
  const f=done/length,k=1+(scale-1)*f,c=Math.cos(turn*f)*k,s=Math.sin(turn*f)*k;
  layout.stations.push({at,u:add(mul(u,c),mul(v,s)),v:add(mul(v,c),mul(u,-s)),along:direction,...(mitre?{mitre}:{})});
 };
 const plane=(a:Piece,b:Piece)=>unit(add(a.last,b.first));
 station(path.start,along,corners[0]?plane(pieces[pieces.length-1],pieces[0]):undefined);
 pieces.forEach((p,i)=>{
  const own=Math.abs(turn)*p.length/length,bend=p.kind==='arc'?p.angle:0,steps=Math.max(1,Math.ceil(segments*(bend+own)/(2*Math.PI)-1e-9)),begin=done,u0=u,v0=v;
  layout.step=Math.max(layout.step,bend/steps);layout.twistStep=Math.max(layout.twistStep,own/steps);
  for(let k=1;k<=steps;k++){
   done=begin+p.length*k/steps;const last=k===steps,at=last?p.to:p.kind==='line'?add(p.from,mul(sub(p.to,p.from),k/steps)):add(p.centre,turned(sub(p.from,p.centre),p.axis,bend*k/steps));
   const direction=p.kind==='arc'?turned(p.first,p.axis,bend*k/steps):p.first;
   if(p.kind==='arc'){u=turned(u0,p.axis,bend*k/steps);v=turned(v0,p.axis,bend*k/steps);}
   if(last&&closed&&i===pieces.length-1)break;
   const next=pieces[i+1];station(at,direction,last&&corners[i+1]?plane(p,next):undefined);
   if(last&&corners[i+1]){const axis=cross(p.last,next.first),angle=Math.atan2(size(axis),dot(p.last,next.first)),about=unit(axis);u=turned(u,about,angle);v=turned(v,about,angle);layout.runs.push({segment:i+1,at,u,v,along:next.first});}
  }
 });
 layouts.set(sweep,layout);return layout;
}
/** Where a profile point stands at a station. */
export function sweepPoint(station:SweepStation,x:number,y:number):Vec3{
 const {at,u,v,along,mitre}=station,off:Vec3=[u[0]*x+v[0]*y,u[1]*x+v[1]*y,u[2]*x+v[2]*y],h=mitre?-dot(off,mitre)/dot(along,mitre):0;
 return [at[0]+off[0]+along[0]*h,at[1]+off[1]+along[1]*h,at[2]+off[2]+along[2]*h];
}
