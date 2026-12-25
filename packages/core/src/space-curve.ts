// SPDX-License-Identifier: BSD-3-Clause
/**
 * Curves through space (document version 98, docs/SKETCHER.md#curves-in-space): a sketch whose points have a height over its
 * plane. A point is a corner, a rounded corner, or one the curve runs through smoothly. Everything that follows a line (sweeps,
 * pipes, guides of lofts) reads it as lines and true arcs: the smooth stretches are a cubic spline through the points, laid
 * out in pairs of arcs that keep its direction, so both kernels build round surfaces from it.
 */
import {t} from './i18n.js';
import type {Vec3} from './document.js';
import type {SweepPath,SweepSegment} from './code-sweep.js';
import type {FeatureScalar} from './features.js';
import type {OtherBody} from './sketch-made.js';
import {checkEdgeReferences} from './exact-edge-references.js';
import type {ExactEdgeReference} from './exact-edge-references.js';
import {spaceRulesSound} from './space-rules.js';
import type {SpaceRule} from './space-rules.js';

export type SpaceSpot=[FeatureScalar,FeatureScalar,FeatureScalar];
export interface SpacePoint {
 /** Its name, when rules speak of it (document version 99). */
 id?:string;
 /** X and Y on the sketch's plane, and the height over it. */
 at:SpaceSpot;
 /** The curve runs on smoothly here. */
 smooth?:true;
 /** A corner between two straight lines, rounded. */
 radius?:FeatureScalar;
 /** The direction the curve runs in here, on the axes of the sketch; its length says nothing (document version 100). */
 way?:Vec3;
 /** The line to the next point is straight, although the curve is smooth at one of its ends. */
 straight?:true;
 /** The line to the next point is an arc of a circle through this place (document version 105). */
 through?:Vec3;
}
/** The curve is a line of another sketch laid onto a body; the points are where it lay when it was last read. */
export interface LaidCurve {
 sketch:string;body:string;
 /** How the body lay then, seen from the sketch (as `OtherBody`), and the key of its shape and of the line. */
 place:number[];was:string;line:string;
 /** Laid on from below the sketch's plane. */
 flip?:true;
 /** The line lies on the body in `parts` pieces with gaps between them, and this is the piece `piece`, counted from 0 (document version 99). */
 piece?:number;parts?:number;
}
/** The curve is where two bodies cut through each other (document version 100). It follows their shape and how they lie to each other. */
export interface MeetingCurve {
 /** Each with where it lay when the curve was read, seen from the sketch, and the key of its shape. */
 bodies:[OtherBody,OtherBody];
 /** They meet in `parts` curves, and this is the piece `piece`, counted from 0. */
 piece?:number;parts?:number;
}
/** The curve runs along edges of a body (document version 105), in this order. It follows the shape of the body, as laid ones do. */
export interface EdgeLine extends OtherBody {edges:ExactEdgeReference[]}
export type SpaceProfile={kind:'space';id:string;points:SpacePoint[];closed?:true;on?:LaidCurve;meets?:MeetingCurve;along?:EdgeLine;/** Sizes and rules between the points (document version 99). */rules?:SpaceRule[]};
/** Whether it needs document version 99. */
export const hasSpaceRules=(p:SpaceProfile):boolean=>p.rules!==undefined||p.on?.piece!==undefined||p.on?.parts!==undefined||Array.isArray(p.points)&&p.points.some(q=>q?.id!==undefined);
/** Whether points of it have a direction, which needs document version 100. */
export const hasSpaceWays=(p:SpaceProfile):boolean=>Array.isArray(p.points)&&p.points.some(q=>q?.way!==undefined);
/** Whether it needs document version 105. */
export const hasEdgeLine=(p:SpaceProfile):boolean=>p.along!==undefined||Array.isArray(p.points)&&p.points.some(q=>q?.through!==undefined);
export const MAX_SPACE_POINTS=2000,MAX_LAID_PARTS=64;

const sub=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add=(a:Vec3,b:Vec3,s=1):Vec3=>[a[0]+s*b[0],a[1]+s*b[1],a[2]+s*b[2]],mul=(a:Vec3,s:number):Vec3=>[a[0]*s,a[1]*s,a[2]*s];
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],size=(a:Vec3)=>Math.hypot(...a),unit=(a:Vec3):Vec3=>mul(a,1/(size(a)||1));
const angleBetween=(a:Vec3,b:Vec3)=>{const s=size(sub(a,b));return 2*Math.asin(Math.min(1,s/2));};

const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const only=(v:Record<string,unknown>,keys:readonly string[])=>Object.keys(v).every(key=>keys.includes(key));
/** Whether a profile read from a file has the form of a curve through space. */
export function checkSpaceProfile(raw:unknown):void{
 const p=raw as unknown as Record<string,unknown>,scalar=(v:unknown)=>typeof v==='number'?Number.isFinite(v)&&Math.abs(v)<=1e5:typeof v==='string'&&!!v.trim()&&v.length<=500;
 const flag=(v:unknown)=>v===undefined||v===true,name=(v:unknown)=>typeof v==='string'&&!!v&&v.length<=200;
 const spot=(v:unknown)=>record(v)&&only(v,['id','at','smooth','radius','straight','way','through'])&&(v.through===undefined||v.straight===undefined&&Array.isArray(v.through)&&v.through.length===3&&v.through.every(x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1e5))&&(v.way===undefined||Array.isArray(v.way)&&v.way.length===3&&v.way.every(x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=1e5)&&Math.hypot(...v.way as number[])>1e-6&&v.radius===undefined)&&Array.isArray(v.at)&&v.at.length===3&&v.at.every(scalar)&&flag(v.smooth)&&flag(v.straight)&&(v.radius===undefined||scalar(v.radius)&&v.smooth===undefined);
 const parts=(v:Record<string,unknown>)=>v.piece===undefined?v.parts===undefined:Number.isInteger(v.piece)&&Number.isInteger(v.parts)&&(v.piece as number)>=0&&(v.parts as number)>1&&(v.piece as number)<(v.parts as number)&&(v.parts as number)<=MAX_LAID_PARTS;
 const lying=(v:unknown)=>Array.isArray(v)&&v.length===12&&v.every(x=>typeof x==='number'&&Number.isFinite(x));
 const meeting=(v:unknown)=>record(v)&&only(v,['bodies','piece','parts'])&&parts(v)&&Array.isArray(v.bodies)&&v.bodies.length===2&&v.bodies.every(b=>record(b)&&only(b,['body','place','was'])&&name(b.body)&&name(b.was)&&lying(b.place))&&v.bodies[0].body!==v.bodies[1].body;
 const edgeLine=(v:unknown)=>{if(!record(v)||!only(v,['body','place','was','edges'])||!name(v.body)||!name(v.was)||!lying(v.place)||!Array.isArray(v.edges)||!v.edges.length)return false;checkEdgeReferences({references:v.edges});return true;};
 const laid=(v:unknown)=>record(v)&&only(v,['sketch','body','place','was','line','flip','piece','parts'])&&parts(v)&&name(v.sketch)&&name(v.body)&&name(v.was)&&name(v.line)&&flag(v.flip)&&Array.isArray(v.place)&&v.place.length===12&&v.place.every(n=>typeof n==='number'&&Number.isFinite(n));
 if(!record(p)||!only(p,['kind','id','points','closed','on','rules','meets','along'])||!Array.isArray(p.points)||p.points.length<2||p.points.length>MAX_SPACE_POINTS||!p.points.every(spot)||!flag(p.closed)||p.closed&&p.points.length<3||p.on!==undefined&&(!laid(p.on)||p.rules!==undefined)||p.meets!==undefined&&(!meeting(p.meets)||p.on!==undefined||p.rules!==undefined)||p.along!==undefined&&(!edgeLine(p.along)||p.on!==undefined||p.meets!==undefined||p.rules!==undefined)||!spaceRulesSound(p.points as {id?:unknown}[],p.rules))throw new Error(t('This curve through space is damaged.'));
}
export const spaceScalars=(p:SpaceProfile):FeatureScalar[]=>[...p.points.flatMap(q=>[...q.at,...(q.radius===undefined?[]:[q.radius])]),...(p.rules??[]).flatMap(rule=>'value' in rule?[rule.value]:[])];
export function mapSpaceScalars(p:SpaceProfile,map:(v:FeatureScalar)=>FeatureScalar):void{for(const q of p.points){q.at=q.at.map(map) as SpaceSpot;if(q.radius!==undefined)q.radius=map(q.radius);}for(const rule of p.rules??[])if('value' in rule)rule.value=map(rule.value);}

/** The arc that leaves `a` along `way` and ends at `b`; a line where it is as good as straight. */
function arcTo(a:Vec3,way:Vec3,b:Vec3):SweepSegment{
 const chord=sub(b,a),l=size(chord),c=mul(chord,1/(l||1));
 if(!(l>1e-9)||angleBetween(way,c)<1e-5)return {kind:'line',to:b};
 // The middle of the arc lies between the direction it leaves in and the chord.
 const half=add(way,c),m=size(half);return {kind:'arc',via:add(a,half,l/(m*m)),to:b};
}
/** Two arcs from `a` to `b` that leave and arrive in the given directions and meet without a corner. */
export function arcPair(a:Vec3,from:Vec3,b:Vec3,to:Vec3):SweepSegment[]{
 const v=sub(b,a),both=add(from,to),s=dot(v,both),k=2*(1-dot(from,to)),q=dot(v,v);
 const d=k>1e-9?(-s+Math.sqrt(Math.max(0,s*s+k*q)))/k:s>1e-12?q/(2*s):NaN;
 if(!(d>1e-9)||!(d<1e4*Math.sqrt(q)))return [{kind:'line',to:b}];
 const middle=mul(add(add(a,b),sub(from,to),d),.5),first=arcTo(a,from,middle),back=arcTo(b,mul(to,-1),middle);
 return first.kind==='line'&&back.kind==='line'&&angleBetween(from,unit(v))<1e-5?[{kind:'line',to:b}]:[first,back.kind==='line'?{kind:'line',to:b}:{kind:'arc',via:back.via,to:b}];
}

type Cubic=(s:number)=>{at:Vec3;way:Vec3};
/** The spline through a run of points; `first` and `last` are the directions it must keep at its ends, `ways` those at its points, `round` closes it. */
function splineThrough(p:readonly Vec3[],first:Vec3|undefined,last:Vec3|undefined,round:boolean,ways:readonly (Vec3|undefined)[]=[]):Cubic[]{
 const n=round?p.length:p.length-1,next=(i:number)=>round?(i+1)%p.length:i+1,h=Array.from({length:n},(_,i)=>size(sub(p[next(i)],p[i]))),d=h.map((l,i)=>mul(sub(p[next(i)],p[i]),1/l)),m:Vec3[]=p.map((_,i)=>d[Math.min(i,n-1)]);
 // Each slope leans on its neighbours by at most half: a few dozen rounds settle it to the last digit.
 for(let turn=0;turn<60;turn++)for(let i=0;i<p.length;i++){
  if(ways[i]){m[i]=ways[i]!;continue;}
  if(!round&&i===0){m[0]=first??mul(sub(mul(d[0],3),m[1]),.5);continue;}
  if(!round&&i===p.length-1){m[i]=last??mul(sub(mul(d[n-1],3),m[i-1]),.5);continue;}
  const b=(i+n-1)%n,x=h[b],y=h[i],before=m[(i+p.length-1)%p.length],after=m[next(i)];
  m[i]=mul(sub(mul(add(mul(d[b],y),d[i],x),3),add(mul(before,y),after,x)),1/(2*(x+y)));
 }
 return Array.from({length:n},(_,i):Cubic=>{const a=p[i],b=p[next(i)],u=mul(m[i],h[i]),w=mul(m[next(i)],h[i]);return s=>{const q=1-s;
  return {at:[0,1,2].map(k=>q*q*(1+2*s)*a[k]+s*q*q*u[k]+s*s*(3-2*s)*b[k]-s*s*q*w[k]) as Vec3,way:unit([0,1,2].map(k=>6*s*q*(b[k]-a[k])+q*(1-3*s)*u[k]+s*(3*s-2)*w[k]) as Vec3)};};});
}
const cross=(x:Vec3,y:Vec3):Vec3=>[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]];
/** The circle of an arc from `a`: its points are centre + x cos + y sin, for angles from 0 on. */
export function arcCircle(a:Vec3,s:{via:Vec3;to:Vec3}):{centre:Vec3;x:Vec3;y:Vec3;angle:number}|undefined{
 const u=sub(s.via,a),v=sub(s.to,a),n=cross(u,v),n2=dot(n,n);if(!(n2>0))return undefined;
 const centre=add(a,mul(add(mul(cross(v,n),dot(u,u)),mul(cross(n,u),dot(v,v))),1/(2*n2))),x=sub(a,centre),y=cross(unit(n),x);let angle=Math.atan2(dot(sub(s.to,centre),y),dot(sub(s.to,centre),x));if(angle<=0)angle+=2*Math.PI;
 return {centre,x,y,angle};
}
/** How far a point is from a line or arc that starts at `a`. */
export function awayFrom(p:Vec3,a:Vec3,segment:SweepSegment):number{
 if(segment.kind==='line'){const v=sub(segment.to,a),l=dot(v,v),s=l?Math.max(0,Math.min(1,dot(sub(p,a),v)/l)):0;return size(sub(p,add(a,v,s)));}
 const c=arcCircle(a,segment);if(!c)return awayFrom(p,a,{kind:'line',to:segment.to});
 const q=sub(p,c.centre),n=unit(cross(c.x,c.y)),up=dot(q,n);return Math.hypot(up,size(sub(q,mul(n,up)))-size(c.x));
}
/** A stretch of the spline as arcs that stay within `off` of it. */
function arcsAlong(cubic:Cubic,off:number):SweepSegment[]{
 let out:SweepSegment[]=[];
 for(const n of [1,2,3,4,6,8,12,16,24,32]){
  out=[];let worst=0,a=cubic(0);
  for(let i=1;i<=n;i++){
   const b=cubic(i/n),pair=arcPair(a.at,a.way,b.at,b.way);out.push(...pair);
   for(const f of [.2,.4,.6,.8]){const p=cubic((i-1+f)/n).at;worst=Math.max(worst,Math.min(...pair.map((s,k)=>awayFrom(p,k?pair[0].to:a.at,s))));}
   if(pair.length===1&&angleBetween(a.way,b.way)>1e-4)worst=Infinity;
   a=b;
  }
  if(worst<=off)break;
 }
 return out;
}

/** The curve as lines and arcs, in the coordinates of its sketch, with the segments that start at each point. */
export function spacePath(profile:SpaceProfile,value:(v:FeatureScalar)=>number):SweepPath&{/** Per point: the first of the segments that lead from it to the next. */from:number[]}{
 const {points,closed}=profile,p=points.map(q=>q.at.map(value) as Vec3),n=points.length,count=closed?n:n-1;
 for(const [i,q] of p.entries())if(q.some(v=>!(Math.abs(v)<=1e5)))throw new Error(t`Point ${i+1} of the curve is further than 100000 mm away.`);
 for(let i=0;i<count;i++)if(!(size(sub(p[(i+1)%n],p[i]))>1e-6))throw new Error(t`Points ${i+1} and ${(i+1)%n+1} of the curve lie on the same place.`);
 const smooth=(i:number)=>!!points[i].smooth&&(!!closed||i>0&&i<n-1),led=(i:number)=>!!points[i].way&&(smooth(i)||!closed&&(i===0||i===n-1)),bent=(i:number)=>!points[i].straight&&!points[i].through&&(smooth(i)||smooth((i+1)%n)||led(i)||led((i+1)%n)),ways=points.map((q,i)=>led(i)?unit([...q.way!]):undefined);
 for(const [i,q] of points.entries())if(q.way){
  if(!led(i))throw new Error(t`Point ${i+1} is a corner. Make it smooth to give it a direction.`);
  if((closed||i<n-1)&&!bent(i)||(closed||i>0)&&!bent((i+n-1)%n))throw new Error(t`Point ${i+1} is at a straight line, which gives the direction there.`);
 }
 // An arc has a direction of its own at each end; a line has one.
 const arcs=points.map((q,i)=>q.through&&(closed||i<n-1)?arcCircle(p[i],{via:q.through,to:p[(i+1)%n]}):undefined),out=(i:number)=>arcs[i]?unit(arcs[i]!.y):along(i),into=(i:number)=>{const c=arcs[i];return c?unit(add(mul(c.y,Math.cos(c.angle)),c.x,-Math.sin(c.angle))):along(i);};
 const pieces:SweepSegment[][]=new Array(count),along=(i:number)=>unit(sub(p[(i+1)%n],p[i])),length=(i:number)=>size(sub(p[(i+1)%n],p[i]));
 const reach=Math.max(...p.map((_,i)=>i<count?length(i):0)),off=Math.max(.005,Math.min(.02,reach*2e-4));
 // Smooth stretches run from corner to corner, or to a straight line that they carry on.
 const seam=closed?Array.from({length:n},(_,i)=>i).find(i=>!smooth(i)||!bent(i)||!bent((i+n-1)%n)):0;
 if(seam===undefined)splineThrough(p,undefined,undefined,true,ways).forEach((cubic,i)=>{pieces[i]=arcsAlong(cubic,off);});
 else for(let j=0;j<count;j++){
  const i=(seam+j)%n;if(!bent(i)){pieces[i]=[arcs[i]?{kind:'arc',via:[...points[i].through!],to:p[(i+1)%n]}:{kind:'line',to:p[(i+1)%n]}];continue;}
  let k=j;while(k+1<count&&smooth((seam+k+1)%n)&&bent((seam+k+1)%n))k++;
  const run=Array.from({length:k-j+2},(_,q)=>p[(seam+j+q)%n]),end=(seam+k+1)%n,before=(i+n-1)%n;
  splineThrough(run,smooth(i)?into(before):undefined,smooth(end)?out(end):undefined,false,run.map((_,q)=>ways[(seam+j+q)%n])).forEach((cubic,q)=>{pieces[(seam+j+q)%n]=arcsAlong(cubic,off);});j=k;
 }
 // Rounded corners take a piece off the two lines beside them.
 const used=new Array<number>(count).fill(0),start=[...p];
 for(let i=0;i<n;i++){
  const radius=points[i].radius===undefined?0:value(points[i].radius!);if(!radius||!closed&&(i===0||i===n-1))continue;
  if(!(radius>0&&radius<=1e5))throw new Error(t`Point ${i+1}: the radius must be larger than 0.`);
  const b=(i+n-1)%n;if(bent(b)||bent(i)||arcs[b]||arcs[i])throw new Error(t`Point ${i+1} can only be rounded between two straight lines.`);
  const from=along(b),to=along(i),turn=angleBetween(from,to);if(turn<1e-6)continue;if(turn>Math.PI-1e-3)throw new Error(t`At point ${i+1} the curve turns straight back. It cannot be rounded there.`);
  const cut=radius*Math.tan(turn/2);used[b]+=cut;used[i]+=cut;
  if(used[b]>length(b)+1e-9||used[i]>length(i)+1e-9)throw new Error(t`The radius at point ${i+1} is too large for the lines beside it.`);
  const a=add(p[i],from,-cut),c=add(p[i],to,cut);
  // The line before ends where the arc begins. The arc counts to the line after it.
  pieces[b]=[...pieces[b].slice(0,-1),{kind:'line',to:a}];pieces[i]=[arcTo(a,from,c),...pieces[i]];start[i]=a;
 }
 const segments:SweepSegment[]=[],from:number[]=[];let at=start[0];
 for(let i=0;i<count;i++){from.push(segments.length);for(const s of pieces[i]){if(size(sub(s.to,at))>1e-7)segments.push(s);at=s.to;}}
 if(closed&&size(sub(at,start[0]))>1e-7)segments.push({kind:'line',to:start[0]});
 return {start:start[0],segments,from};
}
/** Points along lines and arcs, close enough for the eye. */
export function pathPoints(path:SweepPath,step=Math.PI/36):Vec3[]{
 const out:Vec3[]=[path.start];let a=path.start;
 for(const s of path.segments){
  if(s.kind==='arc'){
   const c=arcCircle(a,s);if(c){const k=Math.max(1,Math.ceil(c.angle/step));for(let i=1;i<k;i++)out.push(add(add(c.centre,c.x,Math.cos(c.angle*i/k)),c.y,Math.sin(c.angle*i/k)));}
  }
  out.push(s.to);a=s.to;
 }
 return out;
}
/** Arcs that were meant to run on smoothly but miss it by a hair (rounded numbers, curves drawn with handles) are laid anew so that they do. Lines stay. */
export function mendPath(path:SweepPath):SweepPath{
 const {segments}=path,n=segments.length,at=(i:number)=>i?segments[i-1].to:path.start,closed=n>1&&size(sub(segments[n-1].to,path.start))<1e-7;
 const ways=segments.map((s,i)=>{const a=at(i);if(s.kind==='line'){const w=unit(sub(s.to,a));return [w,w];}const back=(p:Vec3,q:Vec3,r:Vec3)=>{const v=sub(q,p),w=sub(r,p),c=mul(v,1/dot(v,v)),d=mul(w,1/dot(w,w));return unit(sub(c,d));};return [back(a,s.via,s.to),mul(back(s.to,s.via,a),-1)];});
 const wanted=ways.map(w=>[...w]);let any=false;
 for(let i=0;i<n;i++){
  const b=i||closed?(i+n-1)%n:-1;if(b<0||segments[b].kind==='line'&&segments[i].kind==='line')continue;
  const off=angleBetween(ways[b][1],ways[i][0]);if(off<2e-5||off>Math.PI/90)continue;
  wanted[b][1]=wanted[i][0]=segments[b].kind==='line'?ways[b][1]:segments[i].kind==='line'?ways[i][0]:unit(add(ways[b][1],ways[i][0]));any=true;
 }
 if(!any)return path;
 return {start:path.start,segments:segments.flatMap((s,i)=>s.kind==='line'||angleBetween(wanted[i][0],ways[i][0])+angleBetween(wanted[i][1],ways[i][1])<1e-6?[s]:arcPair(at(i),wanted[i][0],s.to,wanted[i][1]))};
}
/** Where lines and arcs run through a plane. Those that lie in it have no such place. */
export function pathCrossings(path:SweepPath,plane:{origin:Vec3;n:Vec3}):Vec3[]{
 const out:Vec3[]=[],over=(p:Vec3)=>dot(sub(p,plane.origin),plane.n),put=(p:Vec3)=>{if(!out.some(q=>size(sub(p,q))<1e-7))out.push(p);};let a=path.start;
 for(const s of path.segments){
  const circle=s.kind==='arc'?arcCircle(a,s):undefined,h=over(a),k=over(s.to);
  if(!circle){if(Math.abs(h)<1e-9&&Math.abs(k)<1e-9){a=s.to;continue;}if(Math.abs(h)<1e-9)put(a);else if(Math.abs(k)<1e-9)put(s.to);else if(h*k<0)put(add(a,sub(s.to,a),h/(h-k)));}
  else{
   // height(angle) = c + x cos + y sin
   const c=over(circle.centre),x=dot(circle.x,plane.n),y=dot(circle.y,plane.n),r=Math.hypot(x,y);
   if(r>1e-9&&Math.abs(c)<=r+1e-9){const middle=Math.atan2(y,x),half=Math.acos(Math.max(-1,Math.min(1,-c/r)));for(const angle of [middle-half,middle+half]){const q=((angle%(2*Math.PI))+2*Math.PI)%(2*Math.PI),e=1e-9;if(q<=circle.angle+e||q>=2*Math.PI-e)put(add(add(circle.centre,circle.x,Math.cos(q)),circle.y,Math.sin(q)));}}
  }
  a=s.to;
 }
 return out;
}
