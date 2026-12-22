// SPDX-License-Identifier: BSD-3-Clause
/**
 * A drawn sketch (document version 92): lines, arcs and circles that share points, as many as wanted, crossing where they
 * like. What is made of it is the areas they close off (drawingAreas), all of them or the chosen ones.
 *
 * The areas come from the arrangement of the curves: every curve is cut where another meets it, loose ends and bridges are
 * left out, and the faces of what remains are the areas. Without a choice an area counts when it lies inside an even number
 * of others, so a circle in a rectangle is a hole and a rectangle in that circle is an island.
 *
 * An arc carries its bulge, tan(sweep / 4), as outlines do (sketch-outline.ts): positive turns counter-clockwise from its
 * first point to its second.
 */
import {t} from './i18n.js';
import {isSketchPoint,sketchBulgeArc,sketchBulgeTessellation} from './sketch-outline.js';
import type {SketchPoint} from './sketch-outline.js';
import type {FeatureScalar,PlanarSketch,SketchProfile} from './features.js';
import type {SketchLoop,SketchOutlineProfile} from './sketch-region.js';

export interface DrawnLine {id:string;kind:'line';from:string;to:string;construction?:true}
export interface DrawnArc {id:string;kind:'arc';from:string;to:string;bulge:number;construction?:true}
export interface DrawnCircle {id:string;kind:'circle';center:string;radius:number;construction?:true}
export type DrawnCurve=DrawnLine|DrawnArc|DrawnCircle;
/** What has to hold between points and curves (sketch-rules.ts). `value` is in mm, or degrees for an angle. */
export type DrawnRule={id:string}&(
 |{kind:'horizontal'|'vertical';a:string;b:string}
 |{kind:'parallel'|'perpendicular'|'equal'|'collinear'|'tangent'|'concentric';a:string;b:string}
 |{kind:'on'|'midpoint';point:string;curve:string}
 |{kind:'symmetric';a:string;b:string;about:string}
 |{kind:'fix';point:string;at:SketchPoint}
 |{kind:'distance'|'distance-x'|'distance-y';a:string;b:string;value:FeatureScalar}
 |{kind:'line-distance';point:string;curve:string;value:FeatureScalar}
 |{kind:'radius'|'diameter';curve:string;value:FeatureScalar}
 |{kind:'angle';a:string;b:string;value:FeatureScalar});
/** A chosen area: a point in it and the curves around it, so that it is found again after a change. */
export interface DrawnAreaChoice {at:SketchPoint;curves:string[]}
// A type, not an interface: checks that narrow to a plain record would drop it from the union otherwise.
export type SketchDrawingProfile={
 kind:'drawing';id:string;
 points:Record<string,SketchPoint>;
 curves:DrawnCurve[];
 rules?:DrawnRule[];
 /** The areas that count; absent: by nesting. */
 areas?:DrawnAreaChoice[];
};
export const MAX_DRAWN_CURVES=512;
const CIRCLE_SEGMENTS=64;
const NEAR=1e-5;

// ---- One curve as geometry -----------------------------------------------------------------------
type P=readonly [number,number];
interface Straight {type:'line';a:P;b:P}
interface Round {type:'arc';center:P;radius:number;start:number;sweep:number;full:boolean}
type Shape=Straight|Round;
const TAU=2*Math.PI;
const dist=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export const drawnCurvePoints=(curve:DrawnCurve):string[]=>curve.kind==='circle'?[curve.center]:[curve.from,curve.to];

function shapeOf(profile:Pick<SketchDrawingProfile,'points'>,curve:DrawnCurve):Shape|undefined{
 if(curve.kind==='circle'){const center=profile.points[curve.center];return curve.radius>NEAR?{type:'arc',center,radius:curve.radius,start:0,sweep:TAU,full:true}:undefined;}
 const a=profile.points[curve.from],b=profile.points[curve.to];if(dist(a,b)<NEAR)return undefined;
 if(curve.kind==='arc'){const arc=sketchBulgeArc(a,b,curve.bulge);if(arc&&arc.radius<1e7)return {type:'arc',...arc,full:false};}
 return {type:'line',a,b};
}
const at=(s:Shape,u:number):SketchPoint=>s.type==='line'?[s.a[0]+u*(s.b[0]-s.a[0]),s.a[1]+u*(s.b[1]-s.a[1])]:[s.center[0]+s.radius*Math.cos(s.start+u*s.sweep),s.center[1]+s.radius*Math.sin(s.start+u*s.sweep)];
const lengthOf=(s:Shape)=>s.type==='line'?dist(s.a,s.b):Math.abs(s.sweep)*s.radius;
/** Where along the curve (0 to 1) it comes nearest to p, and how near. */
function nearestOn(s:Shape,p:P):{u:number;d:number}{
 let u:number;
 if(s.type==='line'){const x=s.b[0]-s.a[0],y=s.b[1]-s.a[1];u=Math.max(0,Math.min(1,((p[0]-s.a[0])*x+(p[1]-s.a[1])*y)/(x*x+y*y)));}
 else{
  const turn=(Math.atan2(p[1]-s.center[1],p[0]-s.center[0])-s.start)*Math.sign(s.sweep);
  u=((turn%TAU)+TAU)%TAU/Math.abs(s.sweep);
  if(u>1)u=(u-1)*Math.abs(s.sweep)<(TAU-Math.abs(s.sweep))/2?1:0;
 }
 return {u,d:dist(at(s,u),p)};
}
function meetings(a:Shape,b:Shape):SketchPoint[]{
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
/** Where two curves of a sketch meet. */
export function drawnMeetings(profile:Pick<SketchDrawingProfile,'points'>,a:DrawnCurve,b:DrawnCurve):SketchPoint[]{
 const s=shapeOf(profile,a),q=shapeOf(profile,b);
 return s&&q?meetings(s,q).filter(p=>nearestOn(s,p).d<NEAR&&nearestOn(q,p).d<NEAR):[];
}
/** The nearest point of a curve to p: where along it (0 to 1), the point, and how far away. */
export function nearestOnDrawn(profile:Pick<SketchDrawingProfile,'points'>,curve:DrawnCurve,p:P):{u:number;d:number;point:SketchPoint}|undefined{
 const s=shapeOf(profile,curve);if(!s)return undefined;const near=nearestOn(s,p);return {...near,point:at(s,near.u)};
}
/** The curve as a polyline, for drawing it. */
export function drawnPolyline(profile:Pick<SketchDrawingProfile,'points'>,curve:DrawnCurve):SketchPoint[]{
 const s=shapeOf(profile,curve);if(!s)return [];if(s.type==='line')return [[...s.a],[...s.b]];
 const n=Math.max(4,Math.ceil(Math.abs(s.sweep)/(Math.PI/36)));return Array.from({length:n+1},(_,i)=>at(s,i/n));
}
/** Centre and radius of an arc or circle. */
export function drawnCircleOf(profile:Pick<SketchDrawingProfile,'points'>,curve:DrawnCurve):{center:SketchPoint;radius:number}|undefined{
 const s=shapeOf(profile,curve);return s?.type==='arc'?{center:[s.center[0],s.center[1]],radius:s.radius}:undefined;
}
export const drawnLength=(profile:Pick<SketchDrawingProfile,'points'>,curve:DrawnCurve)=>{const s=shapeOf(profile,curve);return s?lengthOf(s):0;};

// ---- The arrangement ------------------------------------------------------------------------------
/** A piece of a curve between two meetings. */
interface Piece {curve:string;a:number;b:number;bulge:number}
/** One way along a piece: `2 i` from its first vertex to its second, `2 i + 1` back. */
type Half=number;
export interface DrawnLoopOutline {kind:'outline';points:SketchPoint[];bulges:number[];curves:string[]}
export interface DrawnLoopCircle {kind:'circle';center:SketchPoint;radius:number;segments:number;curves:string[]}
/** A closed loop. Outside loops run counter-clockwise, holes clockwise. */
export type DrawnLoop=DrawnLoopOutline|DrawnLoopCircle;
export interface DrawnRegion {outer:DrawnLoop;holes:DrawnLoop[]}
export interface DrawnArea extends DrawnRegion {
 /** A point inside. */
 at:SketchPoint;
 /** The curves around it, sorted. */
 curves:string[];
 area:number;
 /** How many areas it lies inside. */
 depth:number;
}

export interface DrawnArrangement {
 areas:DrawnArea[];
 /** Several areas as one shape: neighbours are joined, what they enclose stays open. */
 join(chosen:readonly number[]):DrawnRegion[];
 /** Points where a curve ends without another: why something is not closed. */
 ends:SketchPoint[];
}

export function arrangeDrawing(profile:Pick<SketchDrawingProfile,'points'|'curves'>):DrawnArrangement{
 const curves=profile.curves.filter(c=>!c.construction).flatMap(c=>{const shape=shapeOf(profile,c);return shape?[{id:c.id,shape}]:[];});
 const boxes=curves.map(({shape:s})=>s.type==='line'?[Math.min(s.a[0],s.b[0]),Math.min(s.a[1],s.b[1]),Math.max(s.a[0],s.b[0]),Math.max(s.a[1],s.b[1])]:[s.center[0]-s.radius,s.center[1]-s.radius,s.center[0]+s.radius,s.center[1]+s.radius]);
 const cuts=curves.map(({shape})=>shape.type==='arc'&&shape.full?[] as number[]:[0,1]);
 const cut=(i:number,p:P)=>{const {u,d}=nearestOn(curves[i].shape,p);if(d<NEAR)cuts[i].push(u);};
 for(let i=0;i<curves.length;i++)for(let j=i+1;j<curves.length;j++){
  const p=boxes[i],q=boxes[j];if(p[0]>q[2]+NEAR||q[0]>p[2]+NEAR||p[1]>q[3]+NEAR||q[1]>p[3]+NEAR)continue;
  const a=curves[i].shape,b=curves[j].shape;
  for(const m of meetings(a,b))if(nearestOn(a,m).d<NEAR&&nearestOn(b,m).d<NEAR){cut(i,m);cut(j,m);}
  // Ends that lie on the other curve: corners, T-junctions, and overlapping stretches.
  if(!(a.type==='arc'&&a.full)){cut(j,at(a,0));cut(j,at(a,1));}
  if(!(b.type==='arc'&&b.full)){cut(i,at(b,0));cut(i,at(b,1));}
 }
 // Vertices, met within NEAR.
 const vertices:SketchPoint[]=[],cells=new Map<string,number[]>(),size=NEAR*8;
 const vertex=(p:SketchPoint):number=>{
  const x=Math.floor(p[0]/size),y=Math.floor(p[1]/size);
  for(let i=-1;i<2;i++)for(let j=-1;j<2;j++)for(const v of cells.get(`${x+i},${y+j}`)??[])if(dist(vertices[v],p)<2*NEAR)return v;
  vertices.push(p);const key=`${x},${y}`;cells.set(key,[...(cells.get(key)??[]),vertices.length-1]);return vertices.length-1;
 };
 const pieces:Piece[]=[],seen=new Map<string,SketchPoint[]>();
 curves.forEach(({id,shape},i)=>{
  const length=lengthOf(shape),full=shape.type==='arc'&&shape.full;
  let list=[...cuts[i]].sort((a,b)=>a-b).filter((u,k,all)=>!k||(u-all[k-1])*length>2*NEAR);
  if(full){if(list.length>1&&(1-list[list.length-1]+list[0])*length<=2*NEAR)list=list.slice(0,-1);if(!list.length)list=[0,.5];else if(list.length===1)list=[list[0],list[0]+.5];list=[...list,list[0]+1];}
  for(let k=0;k+1<list.length;k++){
   const u=list[k],v=list[k+1],a=vertex(at(shape,u)),b=vertex(at(shape,v));if(a===b)continue;
   // Lines and arcs that lie on each other count once.
   const middle=at(shape,(u+v)/2),key=a<b?`${a},${b}`:`${b},${a}`,known=seen.get(key)??[];
   if(known.some(m=>dist(m,middle)<4*NEAR))continue;
   seen.set(key,[...known,middle]);
   pieces.push({curve:id,a,b,bulge:shape.type==='arc'?Math.tan(shape.sweep*(v-u)/4):0});
  }
 });
 const start=(h:Half)=>h&1?pieces[h>>1].b:pieces[h>>1].a,end=(h:Half)=>start(h^1),bulge=(h:Half)=>h&1?-pieces[h>>1].bulge:pieces[h>>1].bulge;
 const degree=vertices.map(()=>0);for(const p of pieces){degree[p.a]++;degree[p.b]++;}
 const ends=vertices.filter((_,v)=>degree[v]===1);
 // Leave out loose ends, then bridges (the same face on both sides), until neither is left.
 const alive=pieces.map(()=>true);
 const prune=()=>{for(let again=true;again;){again=false;for(let i=0;i<pieces.length;i++)if(alive[i]&&(degree[pieces[i].a]<2||degree[pieces[i].b]<2)){alive[i]=false;degree[pieces[i].a]--;degree[pieces[i].b]--;again=true;}}};
 let around:Half[][]=[],place:number[]=[];
 function sortAround(){
  around=vertices.map(()=>[]);place=new Array(2*pieces.length).fill(-1);
  pieces.forEach((p,i)=>{if(alive[i]){around[p.a].push(2*i);around[p.b].push(2*i+1);}});
  for(const list of around){
   if(!list.length)continue;
   const short=.1*Math.min(...list.map(h=>dist(vertices[start(h)],vertices[end(h)])));
   const key=new Map(list.map(h=>{
    // The direction a little way along: curves that leave in one direction are told apart by how they bend.
    const a=vertices[start(h)],b=vertices[end(h)],sweep=4*Math.atan(bulge(h)),chord=dist(a,b),bend=sweep?2*Math.sin(Math.abs(sweep)/2)/chord*Math.sign(sweep):0;
    const angle=Math.atan2(b[1]-a[1],b[0]-a[0])-sweep/2+bend*short/2;
    return [h,((angle%TAU)+TAU)%TAU] as const;
   }));
   list.sort((p,q)=>key.get(p)!-key.get(q)!||p-q);list.forEach((h,i)=>{place[h]=i;});
  }
 }
 const following=(h:Half,wanted:(h:Half)=>boolean=()=>true):Half=>{const list=around[end(h)];for(let i=1;i<=list.length;i++){const next=list[(place[h^1]-i+list.length*2)%list.length];if(wanted(next))return next;}return h^1;};
 const areaOf=(loop:readonly Half[])=>{const o=vertices[start(loop[0])];return loop.reduce((sum,h)=>{const a=vertices[start(h)],b=vertices[end(h)],sweep=4*Math.atan(bulge(h)),r=sweep?dist(a,b)/2/Math.sin(Math.abs(sweep)/2):0;return sum+((a[0]-o[0])*(b[1]-o[1])-(b[0]-o[0])*(a[1]-o[1])+(sweep?r*r*(sweep-Math.sin(sweep)):0))/2;},0);};
 let cycles:Half[][]=[],cycleOf:number[]=[];
 for(;;){
  prune();sortAround();cycles=[];cycleOf=new Array(2*pieces.length).fill(-1);
  for(let h=0;h<2*pieces.length;h++){if(!alive[h>>1]||cycleOf[h]>=0)continue;const loop:Half[]=[];for(let g=h;cycleOf[g]<0;g=following(g)){cycleOf[g]=cycles.length;loop.push(g);}cycles.push(loop);}
  const bridges=pieces.flatMap((_,i)=>alive[i]&&cycleOf[2*i]===cycleOf[2*i+1]?[i]:[]);if(!bridges.length)break;
  for(const i of bridges){alive[i]=false;degree[pieces[i].a]--;degree[pieces[i].b]--;}
 }
 /** Inside a loop of pieces, exactly: inside the polygon of the chords, turned over in each cap between chord and arc. */
 const inside=(p:P,loop:readonly Half[])=>loop.reduce((odd,h)=>{
  const a=vertices[start(h)],b=vertices[end(h)],k=bulge(h);
  if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<a[0]+(p[1]-a[1])*(b[0]-a[0])/(b[1]-a[1]))odd=!odd;
  if(k){const arc=sketchBulgeArc(a,b,k);if(arc&&dist(p,arc.center)<arc.radius&&((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]))*k<0)odd=!odd;}
  return odd;
 },false);
 const middleOf=(h:Half):SketchPoint=>{const a=vertices[start(h)],b=vertices[end(h)],k=bulge(h);return [(a[0]+b[0]+(b[1]-a[1])*k)/2,(a[1]+b[1]-(b[0]-a[0])*k)/2];};
 // Which pieces hang together.
 const group=vertices.map((_,i)=>i),root=(i:number):number=>{while(group[i]!==i)i=group[i]=group[group[i]];return i;};
 pieces.forEach((p,i)=>{if(alive[i])group[root(p.a)]=root(p.b);});
 const together=(loop:readonly Half[])=>root(start(loop[0])),signed=cycles.map(areaOf);
 const faces=cycles.flatMap((_,i)=>signed[i]>0?[i]:[]);
 const holder=new Map<number,number>(),holesOf=new Map<number,number[]>();
 cycles.forEach((loop,i)=>{
  if(signed[i]>0)return;
  const p=middleOf(loop[0]),own=together(loop),around=faces.filter(f=>together(cycles[f])!==own&&signed[f]>0&&inside(p,cycles[f])).sort((a,b)=>signed[a]-signed[b])[0];
  if(around!==undefined){holder.set(own,around);holesOf.set(around,[...(holesOf.get(around)??[]),i]);}
 });
 const depthOf=(face:number):number=>{let depth=0;for(let f:number|undefined=holder.get(together(cycles[face]));f!==undefined&&depth<=curves.length;f=holder.get(together(cycles[f])))depth++;return depth;};
 // The face on the left of every half: a hole's edge belongs to the face around it.
 const faceOf=cycles.map((_,i)=>signed[i]>0?faces.indexOf(i):-1);
 for(const [face,holes] of holesOf)for(const hole of holes)faceOf[hole]=faces.indexOf(face);

 /** A chain of halves as a loop, with pieces of one curve that follow each other joined again. */
 function loopOf(chain:readonly Half[]):DrawnLoop{
  const curve=(h:Half)=>pieces[h>>1].curve,sweep=(h:Half)=>4*Math.atan(bulge(h)),joins=(g:Half,h:Half)=>curve(g)===curve(h)&&(g&1)===(h&1);
  let first=chain.findIndex((h,i)=>!joins(chain[(i+chain.length-1)%chain.length],h));
  const whole=profile.curves.find(c=>c.id===curve(chain[0]));
  if(first<0&&whole?.kind==='circle')return {kind:'circle',center:[...profile.points[whole.center]],radius:whole.radius,segments:CIRCLE_SEGMENTS,curves:[whole.id]};
  if(first<0)first=0;
  const points:SketchPoint[]=[],bulges:number[]=[],names:string[]=[];let turn=0;
  for(let i=0;i<chain.length;i++){
   const h=chain[(first+i)%chain.length],before=i?chain[(first+i-1)%chain.length]:undefined;
   if(before!==undefined&&joins(before,h)&&Math.abs(turn+sweep(h))<TAU-1e-6){turn+=sweep(h);bulges[bulges.length-1]=turn?Math.tan(turn/4):0;continue;}
   turn=sweep(h);points.push([...vertices[start(h)]]);bulges.push(bulge(h));names.push(curve(h));
  }
  return {kind:'outline',points,bulges,curves:names};
 }
 function join(chosen:readonly number[]):DrawnRegion[]{
  const picked=new Set(chosen),border=(h:Half)=>alive[h>>1]&&picked.has(faceOf[cycleOf[h]])&&!picked.has(faceOf[cycleOf[h^1]]),used=new Set<Half>(),loops:Half[][]=[];
  for(let h=0;h<2*pieces.length;h++){
   if(!border(h)||used.has(h))continue;
   let chain:Half[]=[];
   for(let g=h;!used.has(g);g=following(g,border)){
    used.add(g);
    // Loops that touch in a point are loops of their own.
    const again=chain.findIndex(c=>start(c)===start(g));if(again>=0){loops.push(chain.slice(again));chain=chain.slice(0,again);}
    chain.push(g);
   }
   if(chain.length)loops.push(chain);
  }
  const sizes=loops.map(areaOf),outer=loops.flatMap((_,i)=>sizes[i]>0?[i]:[]),holes=new Map<number,number[]>(outer.map(i=>[i,[]]));
  loops.forEach((loop,i)=>{if(sizes[i]>0)return;const p=middleOf(loop[0]),at=outer.filter(o=>sizes[o]>-sizes[i]&&inside(p,loops[o])).sort((a,b)=>sizes[a]-sizes[b])[0];if(at!==undefined)holes.get(at)!.push(i);});
  return outer.map(i=>({outer:loopOf(loops[i]),holes:holes.get(i)!.map(h=>loopOf(loops[h]))}));
 }
 const areas=faces.map((cycle,i):DrawnArea=>{
  const holes=(holesOf.get(cycle)??[]).map(h=>cycles[h]);
  let at:SketchPoint=[0,0],best=-1;
  // A point inside: a step to the left of the middle of an edge, the furthest that is still inside.
  for(const h of cycles[cycle]){
   const a=vertices[start(h)],b=vertices[end(h)],m=middleOf(h),l=dist(a,b),x=-(b[1]-a[1])/l,y=(b[0]-a[0])/l;
   for(let step=Math.sqrt(signed[cycle])/2;step>best&&step>NEAR;step/=2){const p:SketchPoint=[m[0]+x*step,m[1]+y*step];if(inside(p,cycles[cycle])&&!holes.some(hole=>inside(p,hole))){at=p;best=step;break;}}
  }
  const [region]=join([i]);
  return {...region,at,curves:[...new Set(cycles[cycle].map(h=>pieces[h>>1].curve))].sort(),area:signed[cycle]+holes.reduce((sum,hole)=>sum+areaOf(hole),0),depth:depthOf(cycle)};
 });
 return {areas,join,ends};
}

const same=(a:readonly string[],b:readonly string[])=>a.length===b.length&&a.every((v,i)=>v===b[i]);
/** Whether a point lies in an area (not in its holes). */
export function insideDrawnRegion(p:P,{outer,holes}:DrawnRegion):boolean{
 const within=(loop:DrawnLoop):boolean=>{
  if(loop.kind==='circle')return dist(p,loop.center)<loop.radius;
  return loop.points.reduce((odd,a,i)=>{const b=loop.points[(i+1)%loop.points.length],k=loop.bulges[i];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<a[0]+(p[1]-a[1])*(b[0]-a[0])/(b[1]-a[1]))odd=!odd;const arc=k?sketchBulgeArc(a,b,k):undefined;if(arc&&dist(p,arc.center)<arc.radius&&((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]))*k<0)odd=!odd;return odd;},false);
 };
 return within(outer)&&!holes.some(within);
}
/** The areas that count (indices into `areas`): the chosen ones found again, or by nesting. */
export function chosenDrawnAreas(areas:readonly DrawnArea[],choice?:readonly DrawnAreaChoice[]):number[]{
 if(!choice)return areas.flatMap((area,i)=>area.depth%2?[]:[i]);
 const found=new Set<number>();
 for(const wanted of choice){
  const alike=areas.flatMap((area,i)=>same(area.curves,[...wanted.curves].sort())?[i]:[]);
  const at=areas.findIndex(area=>insideDrawnRegion(wanted.at,area));
  if(alike.length===1)found.add(alike[0]);
  else if(alike.length&&!alike.includes(at))found.add(alike.reduce((a,b)=>dist(areas[a].at,wanted.at)<=dist(areas[b].at,wanted.at)?a:b));
  else if(at>=0)found.add(at);
 }
 return [...found].sort((a,b)=>a-b);
}
/** What the sketch makes: one or more separate shapes with their holes. */
export function drawingRegions(profile:SketchDrawingProfile):DrawnRegion[]{
 const arranged=arrangeDrawing(profile);
 if(!arranged.areas.length)throw new Error(t('Nothing is closed yet: join the lines so that they go round an area.'));
 const chosen=chosenDrawnAreas(arranged.areas,profile.areas);
 if(!chosen.length)throw new Error(t('Choose at least one closed area of the sketch.'));
 return arranged.join(chosen);
}
/** A loop with its curves as short straight lines, counter-clockwise outside and clockwise for a hole. */
export function drawnContour(loop:DrawnLoop):SketchPoint[]{
 if(loop.kind==='circle')return Array.from({length:loop.segments},(_,i)=>{const angle=i*TAU/loop.segments;return [loop.center[0]+loop.radius*Math.cos(angle),loop.center[1]+loop.radius*Math.sin(angle)] as SketchPoint;});
 return loop.points.flatMap((a,i)=>{
  const b=loop.points[(i+1)%loop.points.length],arc=sketchBulgeTessellation(a,b,loop.bulges[i],loop.points.length);
  return arc?Array.from({length:arc.segments},(_,j)=>j?[arc.center[0]+arc.radius*Math.cos(arc.start+arc.sweep*j/arc.segments),arc.center[1]+arc.radius*Math.sin(arc.start+arc.sweep*j/arc.segments)] as SketchPoint:a):[a];
 });
}
/** One separate shape of the sketch as an ordinary profile (an outline, a circle or a region). */
export function regionProfile(id:string,{outer,holes}:DrawnRegion):Exclude<SketchProfile,{kind:'drawing'}>{
 const loop=(l:DrawnLoop,id:string):SketchLoop=>l.kind==='circle'?{kind:'circle',id,center:[l.center[0],l.center[1]],radius:l.radius,segments:l.segments}:{kind:'outline',id,points:l.points,...(l.bulges.some(Boolean)?{bulges:l.bulges}:{})};
 if(holes.length)return {kind:'region',id,loops:[outer,...holes].map((l,i)=>loop(l,`${id}-${i}`))};
 return outer.kind==='circle'?{kind:'circle',id,radius:outer.radius,segments:outer.segments,...(outer.center[0]||outer.center[1]?{center:outer.center}:{})}:loop(outer,id) as SketchOutlineProfile;
}
/** The sketch for tools that take one shape: a drawn sketch as the outline, circle or region it makes. */
export function singleShapeSketch(sketch:PlanarSketch):PlanarSketch{
 if(sketch.profile.kind!=='drawing')return sketch;
 const regions=drawingRegions(sketch.profile);
 if(regions.length!==1)throw new Error(t`${sketch.name} makes ${regions.length} separate shapes; this needs one. Choose one area in the sketch.`);
 return {...sketch,profile:regionProfile(sketch.profile.id,regions[0])};
}
export interface EvaluatedDrawing {contour:SketchPoint[];holes:SketchPoint[][];islands:{contour:SketchPoint[];holes:SketchPoint[][]}[];edgeIds:string[]}
export function evaluateDrawing(profile:SketchDrawingProfile):EvaluatedDrawing{
 const regions=drawingRegions(profile).map(region=>({contour:drawnContour(region.outer),holes:region.holes.map(hole=>drawnContour(hole).reverse())}));
 // Holes come out counter-clockwise from a circle and clockwise from an outline: all clockwise.
 for(const region of regions)region.holes=region.holes.map(hole=>turned(hole)>0?hole.reverse():hole);
 const [first,...islands]=regions;
 return {...first,islands,edgeIds:profile.curves.filter(c=>!c.construction).map(c=>`${profile.id}:${c.id}`)};
}
const turned=(loop:readonly SketchPoint[])=>loop.reduce((sum,a,i)=>{const b=loop[(i+1)%loop.length];return sum+a[0]*b[1]-b[0]*a[1];},0);

// ---- What a file may hold ---------------------------------------------------------------------------
const ID=/^[A-Za-z0-9_-]{1,96}$/;
/** Points and curves: short, as the faces a curve makes are named after it. */
const PART=/^[0-9a-z]{1,16}$/;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const only=(value:Record<string,unknown>,keys:readonly string[])=>Object.keys(value).every(key=>keys.includes(key));
const RULE_KEYS:Record<string,readonly string[]>={
 horizontal:['a','b'],vertical:['a','b'],parallel:['a','b'],perpendicular:['a','b'],equal:['a','b'],collinear:['a','b'],tangent:['a','b'],concentric:['a','b'],
 on:['point','curve'],midpoint:['point','curve'],symmetric:['a','b','about'],fix:['point','at'],
 distance:['a','b','value'],'distance-x':['a','b','value'],'distance-y':['a','b','value'],'line-distance':['point','curve','value'],
 radius:['curve','value'],diameter:['curve','value'],angle:['a','b','value']};
/** Rules whose `a` and `b` are points; in the others they are curves. */
const POINT_RULES=new Set(['horizontal','vertical','symmetric','distance','distance-x','distance-y']);
/** The points and curves a rule is about. */
export function drawnRuleParts(rule:DrawnRule):{points:string[];curves:string[]}{
 const r=rule as unknown as Record<string,string>,ab=['a','b'].flatMap(key=>typeof r[key]==='string'?[r[key]]:[]),points=POINT_RULES.has(rule.kind);
 return {points:[...(points?ab:[]),...(r.point?[r.point]:[])],curves:[...(points?[]:ab),...(r.curve?[r.curve]:[]),...(r.about?[r.about]:[])]};
}
export const drawnRuleValue=(rule:DrawnRule):FeatureScalar|undefined=>'value' in rule?rule.value:undefined;

export function checkSketchDrawing(value:unknown):asserts value is SketchDrawingProfile{
 const invalid=():never=>{throw new Error(t('Invalid drawn sketch.'));};
 if(!record(value)||value.kind!=='drawing'||typeof value.id!=='string'||!ID.test(value.id)||!only(value,['kind','id','points','curves','rules','areas'])||!record(value.points)||!Array.isArray(value.curves))return invalid();
 const points=value.points,names=Object.keys(points),curves=new Set<string>(),has=(id:unknown):id is string=>typeof id==='string'&&Object.hasOwn(points,id);
 if(value.curves.length>MAX_DRAWN_CURVES||names.length>2*MAX_DRAWN_CURVES)throw new Error(t`A sketch can hold up to ${MAX_DRAWN_CURVES} curves.`);
 if(!names.every(id=>PART.test(id)&&isSketchPoint(points[id])))invalid();
 for(const c of value.curves as unknown[]){
  if(!record(c)||typeof c.id!=='string'||!PART.test(c.id)||curves.has(c.id)||c.construction!==undefined&&c.construction!==true)return invalid();
  curves.add(c.id);
  if(c.kind==='circle'){if(!only(c,['id','kind','center','radius','construction'])||!has(c.center)||!(typeof c.radius==='number'&&c.radius>0&&c.radius<=1e5))invalid();}
  else if(c.kind==='line'||c.kind==='arc'){
   if(!only(c,['id','kind','from','to','construction',...(c.kind==='arc'?['bulge']:[])])||!has(c.from)||!has(c.to)||c.from===c.to)invalid();
   if(c.kind==='arc'&&!(typeof c.bulge==='number'&&Number.isFinite(c.bulge)&&c.bulge&&Math.abs(c.bulge)<=1e4))invalid();
  }else invalid();
 }
 if(value.rules!==undefined){
  if(!Array.isArray(value.rules)||!value.rules.length||value.rules.length>4*MAX_DRAWN_CURVES)return invalid();
  const ids=new Set<string>();
  for(const rule of value.rules as unknown[]){
   if(!record(rule)||typeof rule.id!=='string'||!PART.test(rule.id)||ids.has(rule.id)||typeof rule.kind!=='string'||!Object.hasOwn(RULE_KEYS,rule.kind))return invalid();
   ids.add(rule.id);const keys=RULE_KEYS[rule.kind];
   if(!only(rule,['id','kind',...keys])||keys.some(key=>rule[key]===undefined))invalid();
   const parts=drawnRuleParts(rule as unknown as DrawnRule);
   if(!parts.points.every(has)||!parts.curves.every(id=>curves.has(id))||rule.a!==undefined&&rule.a===rule.b)invalid();
   if(rule.at!==undefined&&!isSketchPoint(rule.at))invalid();
   if(rule.value!==undefined&&!(typeof rule.value==='number'&&Number.isFinite(rule.value)&&Math.abs(rule.value)<=1e5||typeof rule.value==='string'&&rule.value.trim()&&rule.value.length<=160))invalid();
  }
 }
 if(value.areas!==undefined&&(!Array.isArray(value.areas)||!value.areas.length||value.areas.length>MAX_DRAWN_CURVES||!value.areas.every(area=>record(area)&&only(area,['at','curves'])&&isSketchPoint(area.at)&&Array.isArray(area.curves)&&area.curves.length<=MAX_DRAWN_CURVES&&area.curves.every(id=>typeof id==='string'&&PART.test(id)))))invalid();
}
