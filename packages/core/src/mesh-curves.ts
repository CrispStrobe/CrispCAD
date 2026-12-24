// SPDX-License-Identifier: BSD-3-Clause
// The curves a closed outline of straight sides stands for: arcs, and free curves through its points. Only where that is
// certain: a curve turns by no more than a circle of 16 sides does, and its sides grow and turn evenly.
import type {MeshCurve} from './mesh-form.js';

type Vec2=readonly [number,number];
/** The most a curve turns from one side to the next: more is meant as a corner. */
const MAX_TURN=2*Math.PI/16+1e-6;
const MIN_ARC_SIDES=4,MIN_SPLINE_SIDES=8;
/** Neighbouring sides of one free curve differ by no more than this factor in length, and in how sharply they turn. */
const EVEN=2.5;

/** The parts of an outline in order, `from` counting its points, or undefined when it is straight sides only. */
export function outlineCurves(points:readonly Vec2[],near:number):MeshCurve[]|undefined{
 const n=points.length;if(n<MIN_ARC_SIDES+1)return;
 const at=(i:number)=>points[(i%n+n)%n],way=points.map((p,i)=>[at(i+1)[0]-p[0],at(i+1)[1]-p[1]] as const),length=way.map(w=>Math.hypot(w[0],w[1]));if(length.some(l=>!(l>0)))return;
 /** How far the outline turns at a point, to the left. */
 const turn=way.map((v,i)=>{const u=way[(i+n-1)%n];return Math.atan2(u[0]*v[1]-u[1]*v[0],u[0]*v[0]+u[1]*v[1]);});
 const L=(i:number)=>length[(i%n+n)%n],T=(i:number)=>turn[(i%n+n)%n];
 // Start at the sharpest corner, or where the sides differ most: no curve is cut there that is whole.
 let start=0;const breaks=(i:number)=>Math.abs(T(i))>MAX_TURN?10+Math.abs(T(i)):Math.abs(Math.log(L(i)/L(i-1)));for(let i=1;i<n;i++)if(breaks(i)>breaks(start)+1e-9)start=i;
 const arcFrom=(i:number,end:number)=>{
  const side=L(i),angle=T(i+1);if(!(Math.abs(angle)<=MAX_TURN&&Math.abs(angle)>1e-4))return;
  const alike=8*near/side;let j=i+1;while(j<end&&Math.abs(L(j)-side)<=4*near&&Math.abs(T(j)-angle)<=alike)j++;
  const sides=j-i;if(sides<MIN_ARC_SIDES||alike>Math.abs(angle)/2)return;
  // The circle through the first point, a middle one and the last.
  const [ax,ay]=at(i),m=at(i+(sides>>1)),e=at(j),bx=m[0]-ax,by=m[1]-ay,cx=e[0]-ax,cy=e[1]-ay,det=2*(bx*cy-by*cx);if(!det)return;
  const centre:[number,number]=[ax+(cy*(bx*bx+by*by)-by*(cx*cx+cy*cy))/det,ay+(bx*(cx*cx+cy*cy)-cx*(bx*bx+by*by))/det],radius=Math.hypot(ax-centre[0],ay-centre[1]);
  for(let k=i;k<=j;k++)if(Math.abs(Math.hypot(at(k)[0]-centre[0],at(k)[1]-centre[1])-radius)>2*near)return;
  return {sides,arc:{at:centre,radius}};
 };
 const curvature=(i:number)=>2*T(i)/(L(i-1)+L(i));
 const evenSides=(i:number)=>{const r=L(i)/L(i-1);return Math.abs(T(i))<=MAX_TURN&&r<=EVEN&&r>=1/EVEN;};
 const evenTurn=(i:number)=>{const a=curvature(i-1),b=curvature(i),step=Math.abs(b-a)*(L(i-1));return a*b>0&&Math.max(a/b,b/a)<=EVEN||step<=.1;};
 const splineFrom=(i:number,end:number)=>{let j=i+1;while(j<end&&evenSides(j)&&(j===i+1||evenTurn(j))&&!arcFrom(j,end))j++;return j-i>=MIN_SPLINE_SIDES?{sides:j-i,spline:true as const}:undefined;};
 const parts:MeshCurve[]=[];let curved=false;
 for(let i=start;i<start+n;){
  const found=arcFrom(i,start+n)??splineFrom(i,start+n);
  if(found){curved=true;parts.push({from:i%n,...found});i+=found.sides;}else{parts.push({from:i%n,sides:1});i++;}
 }
 if(!curved)return;
 // Where many sides are left that turn like a curve and yet are none, it was not understood (gear roots in few, uneven steps).
 const loose=parts.filter((part,k)=>{const next=parts[(k+1)%parts.length];return part.sides===1&&next.sides===1&&Math.abs(T(next.from))<=MAX_TURN;}).length;
 if(loose>n/10)return;
 // The directions a free curve starts and ends with where its neighbour runs on into it.
 const unit=(v:Vec2):[number,number]=>{const l=Math.hypot(v[0],v[1]);return [v[0]/l,v[1]/l];};
 const along=(part:MeshCurve,point:number):[number,number]=>{
  if(!part.arc)return unit(way[point===part.from?point:(part.from+part.sides-1)%n]);
  const [x,y]=[at(point)[0]-part.arc.at[0],at(point)[1]-part.arc.at[1]],left=T(part.from+1)>0?1:-1;return unit([-y*left,x*left]);
 };
 return parts.map((part,k)=>{
  if(!part.spline)return part;
  if(parts.length===1&&Math.abs(T(part.from))<=MAX_TURN){const v=unit([at(part.from+1)[0]-at(part.from-1)[0],at(part.from+1)[1]-at(part.from-1)[1]]);return {...part,starts:v,ends:v};}
  const before=parts[(k+parts.length-1)%parts.length],after=parts[(k+1)%parts.length],last=part.from+part.sides;
  const runsOn=(joint:number,inside:number)=>Math.abs(T(joint))<=.75*Math.abs(T(inside));
  return {...part,...(!before.spline&&runsOn(part.from,part.from+1)?{starts:along(before,part.from)}:{}),...(!after.spline&&runsOn(last,last-1)?{ends:along(after,last%n)}:{})};
 });
}
/** How much area an outline's straight sides leave out of its curves (or add, where they bend inwards) at most, and how far they
 * stand back from them. An arc is known; a free curve bends between two sides as the outline turns there. */
export function outlineLoss(points:readonly Vec2[],curves:readonly MeshCurve[]):{area:number;sag:number}{
 const n=points.length,at=(i:number)=>points[i%n],side=(i:number)=>[at(i+1)[0]-at(i)[0],at(i+1)[1]-at(i)[1]] as const;let area=0,sag=0;
 const turn=(i:number)=>{const u=side(i-1+n),v=side(i);return Math.abs(Math.atan2(u[0]*v[1]-u[1]*v[0],u[0]*v[0]+u[1]*v[1]));};
 for(const {from,sides,arc,spline} of curves){
  if(arc){const chord=Math.hypot(...side(from)),step=2*Math.asin(Math.min(1,chord/2/arc.radius));area+=sides*arc.radius**2/2*(step-Math.sin(step));sag=Math.max(sag,arc.radius*(1-Math.cos(step/2)));}
  else if(spline)for(let i=from;i<from+sides;i++){
   // At an end only the inner corner tells how it bends; a little more there, where the curve is free to bend further.
   const bend=i===from?1.5*turn(i+1):i===from+sides-1?1.5*turn(i):Math.max(turn(i),turn(i+1)),chord=Math.hypot(...side(i));area+=chord*chord*bend/12;sag=Math.max(sag,chord*bend/8);
  }
 }
 return {area,sag};
}
