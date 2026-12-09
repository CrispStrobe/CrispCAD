// SPDX-License-Identifier: BSD-3-Clause
// Planar DXF curve pieces and their conversion to the lines and bulge arcs a
// sketch stores. Circular arcs stay exact. Ellipses and splines are replaced by
// tangent-continuous arc pairs (biarcs) within `dxfCurveTolerance` millimetres.
import {maxSketchOutlinePoints,sketchBulgeArc,t} from '@brickwright/cad-core';
import type {SketchPoint} from '@brickwright/cad-core';

type P=SketchPoint;
export type DxfSpline={degree:number;points:P[];knots:number[];weights?:number[]};
/** c + u cos t + v sin t for t from t0 to t1 (t1 > t0); a and b are the exact endpoints. */
export type DxfConic={kind:'conic';c:P;u:P;v:P;t0:number;t1:number;a:P;b:P};
export type DxfPrim={kind:'line';a:P;b:P}|{kind:'bulge';a:P;b:P;bulge:number}|DxfConic|({kind:'spline'}&DxfSpline);
export type DxfArcEdge={a:P;b:P;bulge:number};
/** x' = m0 x + m1 y + t0, y' = m2 x + m3 y + t1 */
export type DxfAffine={m:[number,number,number,number];t:P};

/** Largest distance between an imported ellipse or spline and its arcs, in millimetres. */
export const dxfCurveTolerance=.005;
const maxDepth=16;

export const tooDetailed=()=>new Error(t('A DXF spline, ellipse or block needs more arcs than a sketch allows. Simplify it and import again.'));
const badSpline=()=>new Error(t('This DXF spline has invalid knots, weights or control points, or is not continuous.'));

const sub=(a:P,b:P):P=>[a[0]-b[0],a[1]-b[1]];
const add=(a:P,b:P):P=>[a[0]+b[0],a[1]+b[1]];
const mul=(a:P,s:number):P=>[a[0]*s,a[1]*s];
const dot=(a:P,b:P)=>a[0]*b[0]+a[1]*b[1];
const cross=(a:P,b:P)=>a[0]*b[1]-a[1]*b[0];
const length=(a:P)=>Math.hypot(a[0],a[1]);

export function dxfConic(c:P,u:P,v:P,t0:number,t1:number,a?:P,b?:P):DxfConic{
 // Run every conic forward in t: c + u cos t + v sin t = c + u cos(-t) - v sin(-t).
 if(t1<t0)return dxfConic(c,u,[-v[0],-v[1]],-t0,-t1,a,b);
 const at=(s:number)=>add(c,add(mul(u,Math.cos(s)),mul(v,Math.sin(s))));
 return {kind:'conic',c,u,v,t0,t1,a:a??at(t0),b:b??at(t1)};
}

/** The circle with this centre and radius, starting and ending on its local +X axis. */
export function dxfCircle(c:P,radius:number){
 return dxfConic(c,[radius,0],[0,radius],0,2*Math.PI,[c[0]+radius,c[1]],[c[0]+radius,c[1]]);
}

export const dxfIdentity:DxfAffine={m:[1,0,0,1],t:[0,0]};
export const applyDxfAffine=({m,t:o}:DxfAffine,[x,y]:P):P=>[m[0]*x+m[1]*y+o[0],m[2]*x+m[3]*y+o[1]];
const linear=({m}:DxfAffine,[x,y]:P):P=>[m[0]*x+m[1]*y,m[2]*x+m[3]*y];
/** outer after inner */
export function composeDxfAffine(outer:DxfAffine,inner:DxfAffine):DxfAffine{
 const [a,b,c,d]=outer.m,[e,f,g,h]=inner.m;
 return {m:[a*e+b*g,a*f+b*h,c*e+d*g,c*f+d*h],t:applyDxfAffine(outer,inner.t)};
}
/** The linear 2D map given by where it sends the unit vectors. */
export function dxfLinearMap(map:(point:P)=>P):DxfAffine{
 const [a,c]=map([1,0]),[b,d]=map([0,1]);
 return {m:[a,b,c,d],t:[0,0]};
}
function similarity({m:[a,b,c,d]}:DxfAffine){
 const size=Math.max(Math.abs(a),Math.abs(b),Math.abs(c),Math.abs(d)),near=(x:number)=>Math.abs(x)<=1e-12*size;
 return near(a-d)&&near(b+c)||near(a+d)&&near(b-c);
}

export function mapDxfPrim(map:DxfAffine,prim:DxfPrim):DxfPrim{
 const at=(point:P)=>applyDxfAffine(map,point);
 const [a,b,c,d]=map.m,flip=a*d-b*c<0;
 switch(prim.kind){
  case 'line':return {kind:'line',a:at(prim.a),b:at(prim.b)};
  case 'bulge':{
   if(similarity(map))return {kind:'bulge',a:at(prim.a),b:at(prim.b),bulge:flip?-prim.bulge:prim.bulge};
   // A stretched circular arc is an elliptical arc.
   const arc=sketchBulgeArc(prim.a,prim.b,prim.bulge);
   if(!arc)return {kind:'line',a:at(prim.a),b:at(prim.b)};
   return mapDxfPrim(map,dxfConic(arc.center,[arc.radius,0],[0,arc.radius],arc.start,arc.start+arc.sweep,prim.a,prim.b));
  }
  case 'conic':return dxfConic(at(prim.c),linear(map,prim.u),linear(map,prim.v),prim.t0,prim.t1,at(prim.a),at(prim.b));
  case 'spline':return {...prim,points:prim.points.map(at)};
 }
}

/** A circular conic in the sketch plane: its radius and turning direction, or undefined. */
function circular({u,v}:DxfConic){
 const ru=length(u),rv=length(v);
 if(Math.abs(ru-rv)>1e-9*Math.max(ru,rv)||Math.abs(dot(u,v))>1e-9*ru*rv)return;
 return {radius:ru,turn:Math.sign(cross(u,v))};
}

/** A full circle as the analytic centre and radius, when the loop is exactly one. */
export function dxfFullCircle(loop:DxfPrim[]){
 const [only]=loop;
 if(loop.length!==1||only.kind!=='conic'||only.t1-only.t0<2*Math.PI-1e-9)return;
 const circle=circular(only);
 return circle&&{center:only.c,radius:circle.radius};
}

// ---------------------------------------------------------------------------
// NURBS evaluation (de Boor in homogeneous coordinates)
// ---------------------------------------------------------------------------

export function validateDxfSpline({degree,points,knots,weights}:DxfSpline){
 const n=points.length;
 if(!Number.isInteger(degree)||degree<1||degree>15||n<degree+1||n>4096||knots.length!==n+degree+1||
  knots.some((k,i)=>!Number.isFinite(k)||i>0&&k<knots[i-1])||!(knots[degree]<knots[n])||
  weights&&(weights.length!==n||weights.some(w=>!(w>0)||!Number.isFinite(w)))||
  points.some(p=>!p.every(Number.isFinite)))throw badSpline();
 // An interior knot repeated more than `degree` times breaks the curve.
 for(let i=degree+1;i<n;){
  let j=i;
  while(j<n&&knots[j]===knots[i])j++;
  if(j-i>degree)throw badSpline();
  i=j;
 }
}

function splineCurve({degree:p,points,knots,weights}:DxfSpline){
 const n=points.length,lo=knots[p],hi=knots[n];
 const at=(s:number):P=>{
  const u=Math.min(hi,Math.max(lo,s));
  let k=p;
  while(k<n-1&&knots[k+1]<=u)k++;
  const d=Array.from({length:p+1},(_,j)=>{
   const w=weights?.[k-p+j]??1,q=points[k-p+j];
   return [q[0]*w,q[1]*w,w];
  });
  for(let r=1;r<=p;r++)for(let j=p;j>=r;j--){
   const i=k-p+j,den=knots[i+p-r+1]-knots[i],alpha=den?(u-knots[i])/den:0;
   d[j]=d[j].map((value,axis)=>(1-alpha)*d[j-1][axis]+alpha*value);
  }
  return [d[p][0]/d[p][2],d[p][1]/d[p][2]];
 };
 const breaks=[...new Set(knots.slice(p,n+1))];
 return {at,breaks};
}

// ---------------------------------------------------------------------------
// Biarc approximation
// ---------------------------------------------------------------------------

type Curve={at:(s:number)=>P;tangent:(s:number,from:number,to:number)=>P};

function unit(v:P){
 const l=length(v);
 return l>0&&Number.isFinite(l)?mul(v,1/l):undefined;
}

/** Tangent-continuous pair of arcs from p0 (direction t0) to p1 (direction t1), equal tangent lengths. */
function biarc(p0:P,t0:P,p1:P,t1:P):DxfArcEdge[]|undefined{
 const v=sub(p1,p0),chord=length(v);
 if(chord<1e-9)return;
 if(Math.abs(cross(t0,v))<=1e-12*chord&&Math.abs(cross(t1,v))<=1e-12*chord&&dot(t0,v)>0&&dot(t1,v)>0)
  return [{a:p0,b:p1,bulge:0}];
 const tt=add(t0,t1),qa=dot(tt,tt)-4,qb=-2*dot(v,tt),qc=dot(v,v);
 let d:number;
 if(Math.abs(qa)<1e-12){
  if(dot(v,tt)<=1e-12*chord)return;
  d=qc/(2*dot(v,tt));
 }else d=(-qb-Math.sqrt(qb*qb-4*qa*qc))/(2*qa);
 if(!(d>0)||!Number.isFinite(d))return;
 const j=mul(add(add(p0,mul(t0,d)),sub(p1,mul(t1,d))),.5);
 const c0=sub(j,p0),c1=sub(p1,j);
 if(length(c0)<1e-7||length(c1)<1e-7)return;
 const a0=Math.atan2(cross(t0,c0),dot(t0,c0)),a1=Math.atan2(cross(c1,t1),dot(c1,t1));
 // Keep each piece under a half turn so the bulge stays well conditioned.
 if(Math.abs(a0)>Math.PI/2||Math.abs(a1)>Math.PI/2)return;
 return [{a:p0,b:j,bulge:Math.tan(a0/2)},{a:j,b:p1,bulge:Math.tan(a1/2)}];
}

function arcDistance(p:P,{a,b,bulge}:DxfArcEdge){
 const arc=Math.abs(bulge)>1e-12?sketchBulgeArc(a,b,bulge):undefined;
 if(!arc){
  const ab=sub(b,a),s=Math.max(0,Math.min(1,dot(sub(p,a),ab)/dot(ab,ab)));
  return length(sub(p,add(a,mul(ab,s))));
 }
 const turn=2*Math.PI,angle=Math.atan2(p[1]-arc.center[1],p[0]-arc.center[0]);
 const along=((Math.sign(arc.sweep)*(angle-arc.start))%turn+turn)%turn;
 return along<=Math.abs(arc.sweep)
  ?Math.abs(length(sub(p,arc.center))-arc.radius)
  :Math.min(length(sub(p,a)),length(sub(p,b)));
}

function fitBiarcs(curve:Curve,breaks:number[],a:P,b:P,out:DxfArcEdge[],budget:number){
 const fit=(s0:number,s1:number,p0:P,p1:P,depth:number)=>{
  if(out.length>budget)throw tooDetailed();
  const chord=unit(sub(p1,p0));
  const t0=unit(curve.tangent(s0,s0,s1))??chord,t1=unit(curve.tangent(s1,s0,s1))??chord;
  const arcs=t0&&t1?biarc(p0,t0,p1,t1):undefined;
  if(arcs){
   let error=0;
   for(let i=1;i<10;i++){
    const q=curve.at(s0+(s1-s0)*i/10);
    error=Math.max(error,Math.min(...arcs.map(arc=>arcDistance(q,arc))));
   }
   if(error<=dxfCurveTolerance){out.push(...arcs);return;}
  }
  if(depth>=maxDepth)throw tooDetailed();
  const sm=(s0+s1)/2,pm=curve.at(sm);
  fit(s0,sm,p0,pm,depth+1);
  fit(sm,s1,pm,p1,depth+1);
 };
 for(let i=1;i<breaks.length;i++){
  fit(breaks[i-1],breaks[i],i===1?a:curve.at(breaks[i-1]),i===breaks.length-1?b:curve.at(breaks[i]),0);
 }
}

/** One prim as sketch edges: exact for lines and circular arcs, biarcs within tolerance otherwise. */
export function dxfPrimEdges(prim:DxfPrim,budget=maxSketchOutlinePoints):DxfArcEdge[]{
 if(prim.kind==='line')return [{a:prim.a,b:prim.b,bulge:0}];
 if(prim.kind==='bulge')return [{a:prim.a,b:prim.b,bulge:prim.bulge}];
 const out:DxfArcEdge[]=[];
 if(prim.kind==='conic'){
  const {c,u,v,t0,t1}=prim,at=(s:number)=>add(c,add(mul(u,Math.cos(s)),mul(v,Math.sin(s))));
  const round=circular(prim);
  if(round){
   const sweep=t1-t0;
   if(sweep>=2*Math.PI-1e-9){
    const mid=at(t0+Math.PI);
    return [{a:prim.a,b:mid,bulge:round.turn},{a:mid,b:prim.b,bulge:round.turn}];
   }
   return [{a:prim.a,b:prim.b,bulge:round.turn*Math.tan(sweep/4)}];
  }
  const pieces=Math.max(1,Math.ceil((t1-t0)/(Math.PI/2)-1e-9));
  const breaks=Array.from({length:pieces+1},(_,i)=>t0+(t1-t0)*i/pieces);
  fitBiarcs({at,tangent:s=>add(mul(u,-Math.sin(s)),mul(v,Math.cos(s)))},breaks,prim.a,prim.b,out,budget);
  return out;
 }
 validateDxfSpline(prim);
 const {at,breaks}=splineCurve(prim);
 const tangent=(s:number,from:number,to:number)=>{
  // One-sided differences inside the knot span: a C0 knot has two tangents.
  const h=(to-from)*1e-6;
  return s===from?mul(sub(at(s+h),at(s)),1/h):mul(sub(at(s),at(s-h)),1/h);
 };
 fitBiarcs({at,tangent},breaks,at(breaks[0]),at(breaks.at(-1)!),out,budget);
 return out;
}

/** Spline endpoints, for closure checks before the sketch frame is known. */
export function dxfSplineEnds(spline:DxfSpline):[P,P]{
 validateDxfSpline(spline);
 const {at,breaks}=splineCurve(spline);
 return [at(breaks[0]),at(breaks.at(-1)!)];
}

export function dxfPrimEnds(prim:DxfPrim):[P,P]{
 return prim.kind==='spline'?dxfSplineEnds(prim):[prim.a,prim.b];
}

/** Points along a prim, for nesting tests only. */
export function dxfPrimSamples(prim:DxfPrim):P[]{
 if(prim.kind==='line')return [prim.a];
 if(prim.kind==='bulge'){
  const arc=sketchBulgeArc(prim.a,prim.b,prim.bulge);
  if(!arc)return [prim.a];
  return Array.from({length:16},(_,i)=>{
   const angle=arc.start+arc.sweep*i/16;
   return [arc.center[0]+arc.radius*Math.cos(angle),arc.center[1]+arc.radius*Math.sin(angle)] as P;
  });
 }
 if(prim.kind==='conic'){
  const {c,u,v,t0,t1}=prim;
  return Array.from({length:32},(_,i)=>{
   const s=t0+(t1-t0)*i/32;
   return add(c,add(mul(u,Math.cos(s)),mul(v,Math.sin(s))));
  });
 }
 validateDxfSpline(prim);
 const {at,breaks}=splineCurve(prim),lo=breaks[0],hi=breaks.at(-1)!;
 return Array.from({length:64},(_,i)=>at(lo+(hi-lo)*i/64));
}
