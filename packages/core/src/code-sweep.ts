// SPDX-License-Identifier: BSD-3-Clause
// CAD Script `sweep(profile, path, options)` (document version 88, docs/CODE-MODE.md#sweeps): the path as lines and arcs,
// and the frames the profile stands in along it. Both kernels build from this one description: the mesh kernel samples
// it (packages/geometry/src/sweep.ts), the exact kernel sweeps true surfaces (packages/exact/src/lower-cad-script.ts).
//
// The profile's origin runs on the path. At the start its Y axis points up (+Z) as far as the path allows; where the path
// rises steeper than about 65 degrees, its Y axis points along +Y instead. From there it turns only as much as the path does;
// round a ring that leaves its plane it is turned a little more, evenly, so that its end fits its start.
//
// Two straight lines meet in a mitre, which is one more outline in the row. Where an arc has a corner, the two sides do not
// fit together there: the arc runs on straight in its last direction, and both sides are cut at the mitre plane, each a
// section of its own (`sweepSections`).
import {t} from './i18n.js';
import type {CodeProfile} from './code-profiles.js';
import type {Vec3} from './document.js';

export type SweepSegment={kind:'line';to:Vec3}|{kind:'arc';via:Vec3;to:Vec3};
export interface SweepPath {start:Vec3;segments:SweepSegment[]}
export interface SweepDefinition {path:SweepPath;/** Degrees the profile turns about the path, evenly along its length. */twist:number;/** The profile's size at the end, changing evenly along the length from 1. */scale:number;/** Steps of a full turn, for the mesh. */segments:number}
export const MAX_SWEEP_SEGMENTS=256;
export const DEFAULT_SWEEP_STEPS=96;

const sub=(a:Readonly<Vec3>,b:Readonly<Vec3>):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add=(a:Vec3,b:Vec3):Vec3=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],mul=(a:Vec3,s:number):Vec3=>[a[0]*s,a[1]*s,a[2]*s];
const dot=(a:Readonly<Vec3>,b:Readonly<Vec3>)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a:Readonly<Vec3>,b:Readonly<Vec3>):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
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
/** The end of a section that has to be cut: it runs on along `along` and stops at the plane through `at`, whose normal points out of it. */
export interface SweepCut {readonly at:Readonly<Vec3>;readonly along:Readonly<Vec3>;readonly normal:Readonly<Vec3>}
export interface SweepBreak {station:number;/** Of the section that ends here, and of the one that starts; none where a straight line is mitred. */end?:SweepCut;begin?:SweepCut}
export interface SweepSection {stations:SweepStation[];begin?:SweepCut;end?:SweepCut}
export interface SweepLayout {
 stations:SweepStation[];
 /** The path ends where it starts: the last station is followed by the first, and there are no end faces. */
 closed:boolean;
 /** By how much the profile comes back turned after a ring that leaves its plane (radians); the stations have it spread along the length. */
 closing:number;
 /** The path has corners, at its start too. */
 cornered:boolean;cornerAtStart:boolean;
 length:number;
 /** The tightest arc; Infinity without one. */
 radius:number;
 /** The largest turn of the path, and of the profile about it, between two stations (radians). */
 step:number;twistStep:number;
 /** Corners at an arc: the row of stations ends before each of them and starts anew at `station` (0: at the start of a ring). */
 breaks:SweepBreak[];
 /** Where the profile starts anew: at the start of the path and after each corner. `segment` counts the path's segments. */
 runs:{segment:number;at:Vec3;u:Vec3;v:Vec3;along:Vec3}[];
 /** Path and frame at the start. */
 origin:Vec3;u:Vec3;v:Vec3;along:Vec3;
}
const SMOOTH=Math.cos(1e-4);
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
  if(c<-.985)throw new Error(t('The sweep path turns back on itself. Open the corner, or round it with an arc.'));
  return true;
 };
 const corners=pieces.map((p,i)=>i?joint(pieces[i-1],p):closed&&joint(pieces[pieces.length-1],p));
 const plain=twist===0&&scale===1;
 if(corners.some(Boolean)&&!plain)throw new Error(t('Twist and end size need a path without corners. Round its corners first.'));
 if(closed&&!plain)throw new Error(t('Twist and end size need an open path.'));
 const length=pieces.reduce((sum,p)=>sum+p.length,0),along=pieces[0].first,up:Vec3=Math.abs(along[2])<.9?[0,0,1]:[0,1,0];
 let v=unit(sub(up,mul(along,dot(up,along)))),u=cross(v,along);
 // Round a ring that leaves its plane the profile comes back turned by an angle: it is turned back evenly along the way.
 let closing=0;
 if(closed){
  let a=u,b=v;pieces.forEach((p,i)=>{if(p.kind==='arc'){a=turned(a,p.axis,p.angle);b=turned(b,p.axis,p.angle);}const next=pieces[(i+1)%pieces.length];if(corners[(i+1)%pieces.length]){const axis=cross(p.last,next.first),angle=Math.atan2(size(axis),dot(p.last,next.first));a=turned(a,unit(axis),angle);b=turned(b,unit(axis),angle);}});
  closing=Math.atan2(dot(a,v),dot(a,u));if(Math.abs(closing)<1e-7)closing=0;
 }
 const layout:SweepLayout={stations:[],closed,closing,cornered:corners.some(Boolean),cornerAtStart:!!corners[0],length,radius:Math.min(Infinity,...pieces.map(p=>p.kind==='arc'?p.radius:Infinity)),step:0,twistStep:0,breaks:[],runs:[{segment:0,at:path.start,u,v,along}],origin:path.start,u,v,along};
 const turn=twist*Math.PI/180-closing;let done=0;
 const station=(at:Vec3,direction:Vec3,mitre?:Vec3)=>{
  const f=done/length,k=1+(scale-1)*f,c=Math.cos(turn*f)*k,s=Math.sin(turn*f)*k;
  layout.stations.push({at,u:add(mul(u,c),mul(v,s)),v:add(mul(v,c),mul(u,-s)),along:direction,...(mitre?{mitre}:{})});
 };
 const plane=(a:Piece,b:Piece)=>unit(add(a.last,b.first));
 // A corner with an arc on one side or both: the straight side is mitred, the bent one is cut.
 const atArc=pieces.map((p,i)=>corners[i]&&(p.kind==='arc'||pieces[(i||pieces.length)-1].kind==='arc'));
 const broken=(i:number):SweepBreak=>{const a=pieces[(i||pieces.length)-1],b=pieces[i],normal=plane(a,b);return {station:layout.stations.length,...(a.kind==='arc'?{end:{at:b.from,along:a.last,normal}}:{}),...(b.kind==='arc'?{begin:{at:b.from,along:mul(b.first,-1),normal:mul(normal,-1)}}:{})};};
 if(atArc[0])layout.breaks.push(broken(0));
 station(path.start,along,corners[0]&&!(atArc[0]&&pieces[0].kind==='arc')?plane(pieces[pieces.length-1],pieces[0]):undefined);
 pieces.forEach((p,i)=>{
  const own=Math.abs(turn)*p.length/length,bend=p.kind==='arc'?p.angle:0,steps=Math.max(1,Math.ceil(segments*(bend+own)/(2*Math.PI)-1e-9)),begin=done,u0=u,v0=v;
  layout.step=Math.max(layout.step,bend/steps);layout.twistStep=Math.max(layout.twistStep,own/steps);
  for(let k=1;k<=steps;k++){
   done=begin+p.length*k/steps;const last=k===steps,at=last?p.to:p.kind==='line'?add(p.from,mul(sub(p.to,p.from),k/steps)):add(p.centre,turned(sub(p.from,p.centre),p.axis,bend*k/steps));
   const direction=p.kind==='arc'?turned(p.first,p.axis,bend*k/steps):p.first;
   if(p.kind==='arc'){u=turned(u0,p.axis,bend*k/steps);v=turned(v0,p.axis,bend*k/steps);}
   if(last&&closed&&i===pieces.length-1){if(atArc[0])station(at,direction,p.kind==='line'?plane(p,pieces[0]):undefined);break;}
   const next=pieces[i+1],cut=last&&atArc[i+1];station(at,direction,last&&corners[i+1]&&!(cut&&p.kind==='arc')?plane(p,next):undefined);
   if(last&&corners[i+1]){const axis=cross(p.last,next.first),angle=Math.atan2(size(axis),dot(p.last,next.first)),about=unit(axis);u=turned(u,about,angle);v=turned(v,about,angle);layout.runs.push({segment:i+1,at,u,v,along:next.first});}
   if(cut){layout.breaks.push(broken(i+1));station(at,next.first,next.kind==='line'?plane(p,next):undefined);}
  }
 });
 layouts.set(sweep,layout);return layout;
}
/** The rows of stations between corners at arcs. Without such a corner there is one, all of them (which runs round if the path is closed). */
export function sweepSections({stations,breaks,closed}:SweepLayout):SweepSection[]{
 if(!breaks.length)return [{stations}];
 const starts=breaks.map(b=>b.station),part=(from:number,to?:number)=>stations.slice(from,to),sections:SweepSection[]=[];
 breaks.forEach((b,i)=>{const next=breaks[i+1];if(next)sections.push({stations:part(b.station,next.station),begin:b.begin,end:next.end});});
 const first=breaks[0],last=breaks[breaks.length-1];
 // A ring's last section runs on into its first, unless it starts at such a corner.
 if(closed)sections.push({stations:[...part(last.station),...part(0,starts[0])],begin:last.begin,end:first.end});
 else sections.unshift({stations:part(0,starts[0]),end:first.end}),sections.push({stations:part(last.station),begin:last.begin});
 // A ring with one such corner is halved, so that no section meets itself.
 if(closed&&sections.length===1){const [{stations:all,begin,end}]=sections,half=all.length>>1;return [{stations:all.slice(0,half+1),begin},{stations:all.slice(half),end}];}
 return sections;
}
/** How a section's end is cut, for a profile whose points lie at `offsets` from the path there: how far it runs on, and the box that
 * takes away what is beyond the plane: `x`, `y` and the cut's normal are its directions, `wide` and `high` half its sides, `deep` its
 * depth from the plane outwards. It is no larger than it must be, because the path may cross the same plane again elsewhere. */
export function sweepCutBox({along,normal}:SweepCut,offsets:readonly Readonly<Vec3>[]):{extra:number;x:Vec3;y:Vec3;wide:number;high:number;deep:number}{
 const x=unit(cross(along,normal)),y=cross(normal,x),across=cross(along,x),cos=dot(along,normal),most=(d:Readonly<Vec3>)=>offsets.reduce((m,o)=>Math.max(m,Math.abs(dot(o,d))),0);
 const side=most(across),extra=side*Math.sqrt(Math.max(0,1-cos*cos))/cos*1.01+.01,near=1.1*Math.hypot(extra,side)+.01;return {extra,x,y,wide:1.1*most(x)+.01,high:near,deep:near};
}
/** Profiles that look the same however they are turned: circles about the path, also with a hole. */
export const turnsFreely=(p:CodeProfile):boolean=>p.kind==='circle'||'profiles' in p&&p.profiles.length>0&&p.profiles.every(turnsFreely);
/** Where a profile point stands at a station. */
export function sweepPoint(station:SweepStation,x:number,y:number):Vec3{
 const {at,u,v,along,mitre}=station,off:Vec3=[u[0]*x+v[0]*y,u[1]*x+v[1]*y,u[2]*x+v[2]*y],h=mitre?-dot(off,mitre)/dot(along,mitre):0;
 return [at[0]+off[0]+along[0]*h,at[1]+off[1]+along[1]*h,at[2]+off[2]+along[2]*h];
}
