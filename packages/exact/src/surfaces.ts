// SPDX-License-Identifier: BSD-3-Clause
// Surfaces on the exact kernel (document version 63, model: packages/core/src/surfaces.ts): sheets from points and curves,
// and the solids made of them by thickening, joining and cutting.
//
// What is checked, since a sheet has no twin in the mesh kernel (P23a, cross-check.ts):
// - every sheet: the kernel's own checks of its faces, edges and joints find nothing (`problems`), and its area is that of
//   its fine tessellation;
// - a fitted cloud: no point lies further from the surface than the tolerance (a cloud that is no height field fits badly
//   without an error);
// - a thickened sheet: one valid solid; its volume is the thickness times the mean area of the sheet and its offset, as its
//   own surface gives them, within 2 %, and lies between half and one and a half times area × thickness; it is the volume
//   its own fine tessellation encloses; it reaches no further than the thickness beyond the sheet;
// - a join: the solid is valid and encloses a volume (sheets sewn into a closed shell can read as a solid of zero volume);
//   its area is that of the pieces; its volume is the one its tessellation encloses;
// - a cut: both sides are solids, together they have the volume of the body that was cut, and the side kept lies in its box.
// What is built on these results is checked against the mesh kernel as usual, with their display meshes standing in.
import {EXACT_DISPLAY_TOLERANCE,MAX_EXACT_DISPLAY_INDICES,MAX_EXACT_DISPLAY_POSITIONS,cloudTolerance,curveEnd,evaluateExactFeature,exactFeatureKey,exactMadeFaceName,featureValue,sheetMessage,surfaceKey,t} from '@brickwright/cad-core';
import type {CadDocument,EvaluatedSurfaceFeature,ExactFeatureDisplay,SolidNode,SurfaceCurve,SurfaceSegment,Vec3} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {CurvePath,ExactKernel,ExactSheet,ExactSolid,ExactTopology,NurbsSurfaceData} from '@crispcad/exact-kernel';
import {CellMap} from './face-mesh.js';
import {meshVolume} from './display-mesh.js';
import {settledNames} from './face-names.js';

type SurfaceNode=Extract<SolidNode,{kind:'surface'}>;
type FeatureNode=Extract<SolidNode,{kind:'exact-feature'}>;
/** How the rest of the document is lowered (lower-document.ts). */
export interface SurfaceLowering {solid(id:string):ExactSolid;cache:Map<string,ExactSheet>}
const fail=(message:string,code:ExactKernelError['code']='invalid-input'):never=>{throw new ExactKernelError(code,message);};

const reversed=(curve:SurfaceCurve):SurfaceCurve=>{
 const points=[curve.start,...curve.segments.map(curveEndOf)],segments:SurfaceSegment[]=[];
 for(let i=curve.segments.length-1;i>=0;i--){
  const segment=curve.segments[i],to=points[i];
  segments.push(segment.kind==='line'?{kind:'line',to}:segment.kind==='arc'?{kind:'arc',via:segment.via,to}:{kind:'spline',through:[...segment.through.slice(0,-1).reverse(),to]});
 }
 return {start:curveEnd(curve),segments};
};
const curveEndOf=(segment:SurfaceSegment):Vec3=>segment.kind==='spline'?segment.through[segment.through.length-1]:segment.to;
const moved=(curve:SurfaceCurve,by:readonly number[]):SurfaceCurve=>{
 const add=(p:Vec3):Vec3=>[p[0]+by[0],p[1]+by[1],p[2]+by[2]];
 return {start:add(curve.start),segments:curve.segments.map(s=>s.kind==='line'?{kind:'line',to:add(s.to)}:s.kind==='arc'?{kind:'arc',via:add(s.via),to:add(s.to)}:{kind:'spline',through:s.through.map(add)})};
};
const path=(curve:SurfaceCurve):CurvePath=>({start:curve.start,segments:curve.segments.map(s=>s.kind==='spline'?{kind:'spline',through:s.through}:s)});
const gap=(a:readonly number[],b:readonly number[])=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const sub3=(a:readonly number[],b:readonly number[]):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross3=(a:readonly number[],b:readonly number[]):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot3=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const lerp3=(a:readonly number[],b:readonly number[],t:number):Vec3=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];

/** Dense polyline samples along a 3-point circular arc (excluding start, including end). */
function sampleArc3(a:Vec3,b:Vec3,c:Vec3,steps=32):Vec3[]{
 const u=sub3(b,a),v=sub3(c,a),n=cross3(u,v),n2=dot3(n,n);
 if(n2<1e-18)return [b,c];
 const u2=dot3(u,u),v2=dot3(v,v),vn=cross3(v,n),nu=cross3(n,u);
 const center:Vec3=[a[0]+(u2*vn[0]+v2*nu[0])/(2*n2),a[1]+(u2*vn[1]+v2*nu[1])/(2*n2),a[2]+(u2*vn[2]+v2*nu[2])/(2*n2)];
 const r=gap(a,center);
 if(!(r>1e-12))return [b,c];
 const e1:Vec3=[(a[0]-center[0])/r,(a[1]-center[1])/r,(a[2]-center[2])/r];
 const nLen=Math.sqrt(n2),nUnit:Vec3=[n[0]/nLen,n[1]/nLen,n[2]/nLen];
 let e2=cross3(nUnit,e1);
 const angle=(p:Vec3)=>{const d=sub3(p,center),t=Math.atan2(dot3(d,e2),dot3(d,e1));return t<0?t+2*Math.PI:t;};
 const tb=angle(b);let tc=angle(c);
 if(tb>tc){e2=[-e2[0],-e2[1],-e2[2]];tc=2*Math.PI-tc;}
 const out:Vec3[]=[];
 for(let i=1;i<=steps;i++){
  const th=tc*(i/steps),cs=Math.cos(th),sn=Math.sin(th);
  out.push(i===steps?c:[center[0]+r*(cs*e1[0]+sn*e2[0]),center[1]+r*(cs*e1[1]+sn*e2[1]),center[2]+r*(cs*e1[2]+sn*e2[2])]);
 }
 return out;
}
/** Centripetal Catmull-Rom cubic spline samples through `pts` (excluding pts[0], including last). */
function sampleSpline(pts:readonly Vec3[],stepsPerSpan=16):Vec3[]{
 if(pts.length<=2)return pts.slice(1);
 const m=pts.length,ext:Vec3[]=[[2*pts[0][0]-pts[1][0],2*pts[0][1]-pts[1][1],2*pts[0][2]-pts[1][2]],...pts,[2*pts[m-1][0]-pts[m-2][0],2*pts[m-1][1]-pts[m-2][1],2*pts[m-1][2]-pts[m-2][2]]];
 const out:Vec3[]=[];
 for(let i=0;i<m-1;i++){
  const p0=ext[i],p1=ext[i+1],p2=ext[i+2],p3=ext[i+3];
  const t0=0,t1=t0+Math.max(1e-6,Math.sqrt(gap(p0,p1))),t2=t1+Math.max(1e-6,Math.sqrt(gap(p1,p2))),t3=t2+Math.max(1e-6,Math.sqrt(gap(p2,p3)));
  for(let k=1;k<=stepsPerSpan;k++){
   if(k===stepsPerSpan){out.push(p2);continue;}
   const t=t1+(t2-t1)*(k/stepsPerSpan);
   const a1=lerp3(p0,p1,(t-t0)/(t1-t0)),a2=lerp3(p1,p2,(t-t1)/(t2-t1)),a3=lerp3(p2,p3,(t-t2)/(t3-t2));
   const b1=lerp3(a1,a2,(t-t0)/(t2-t0)),b2=lerp3(a2,a3,(t-t1)/(t3-t1));
   out.push(lerp3(b1,b2,(t-t1)/(t2-t1)));
  }
 }
 return out;
}
/** Uniform arc-length resampling of a SurfaceCurve into `count` points (exact endpoints preserved). */
function sampleCurve(curve:SurfaceCurve,count:number):Vec3[]{
 const poly:Vec3[]=[curve.start];let cursor=curve.start;
 for(const seg of curve.segments){
  if(seg.kind==='line'){for(let k=1;k<=16;k++)poly.push(k===16?seg.to:lerp3(cursor,seg.to,k/16));cursor=seg.to;}
  else if(seg.kind==='arc'){poly.push(...sampleArc3(cursor,seg.via,seg.to));cursor=seg.to;}
  else{poly.push(...sampleSpline([cursor,...seg.through]));cursor=seg.through[seg.through.length-1];}
 }
 const cum=[0];
 for(let i=1;i<poly.length;i++)cum.push(cum[i-1]+gap(poly[i-1],poly[i]));
 const total=cum[cum.length-1];
 if(!(total>1e-12))return Array.from({length:count},()=>[...curve.start] as Vec3);
 const out:Vec3[]=[poly[0]];let seg=0;
 for(let i=1;i<count-1;i++){
  const target=total*(i/(count-1));
  while(seg+1<cum.length-1&&cum[seg+1]<target)seg++;
  const span=cum[seg+1]-cum[seg],u=span>1e-12?(target-cum[seg])/span:0;
  out.push(lerp3(poly[seg],poly[seg+1],u));
 }
 out.push(poly[poly.length-1]);
 return out;
}
/** Bilinearly blended Coons patch grid from 4 boundary curves [bottom, right, top, left] around a closed loop. */
export function buildCoonsGrid(curves:readonly SurfaceCurve[],samples=13):Vec3[][]{
 const bottom=sampleCurve(curves[0],samples),right=sampleCurve(curves[1],samples);
 const top=sampleCurve(reversed(curves[2]),samples),left=sampleCurve(reversed(curves[3]),samples);
 const p00=bottom[0],p10=bottom[samples-1],p11=top[samples-1],p01=top[0];
 const rows:Vec3[][]=[];
 for(let j=0;j<samples;j++){
  const v=j/(samples-1),row:Vec3[]=[];
  for(let i=0;i<samples;i++){
   const u=i/(samples-1);
   row.push([0,1,2].map(k=>
    (1-v)*bottom[i][k]+v*top[i][k]
    +(1-u)*left[j][k]+u*right[j][k]
    -(1-u)*(1-v)*p00[k]-u*(1-v)*p10[k]
    -u*v*p11[k]-(1-u)*v*p01[k]
   ) as Vec3);
  }
  rows.push(row);
 }
 return rows;
}
/** Natural cubic spline evaluation (strictly linear in `values`, exact at every `params[k]`, linear for n=2). */
function naturalSpline1D(params:readonly number[],values:readonly Vec3[],t:number):Vec3{
 const n=params.length;
 if(n===2){const span=params[1]-params[0],u=span>1e-12?(t-params[0])/span:0;return lerp3(values[0],values[1],u);}
 // Clamp t to [params[0], params[n-1]] and locate span i.
 let i=0;
 if(t>=params[n-1])i=n-2;
 else while(i<n-2&&params[i+1]<t)i++;
 const h:number[]=[];for(let k=0;k<n-1;k++)h.push(Math.max(1e-9,params[k+1]-params[k]));
 const out:[number,number,number]=[0,0,0];
 for(let c=0;c<3;c++){
  // Solve tridiagonal system for natural second derivatives M[0..n-1] with M[0]=M[n-1]=0.
  const m=new Array<number>(n).fill(0);
  const alpha=new Array<number>(n).fill(0),l=new Array<number>(n).fill(1),mu=new Array<number>(n).fill(0),z=new Array<number>(n).fill(0);
  for(let k=1;k<n-1;k++)alpha[k]=(3/h[k])*(values[k+1][c]-values[k][c])-(3/h[k-1])*(values[k][c]-values[k-1][c]);
  for(let k=1;k<n-1;k++){l[k]=2*(params[k+1]-params[k-1])-h[k-1]*mu[k-1];mu[k]=h[k]/l[k];z[k]=(alpha[k]-h[k-1]*z[k-1])/l[k];}
  for(let k=n-2;k>=1;k--)m[k]=z[k]-mu[k]*m[k+1];
  const hi=h[i],dx=t-params[i];
  const b=(values[i+1][c]-values[i][c])/hi-hi*(m[i+1]+2*m[i])/3;
  const d=(m[i+1]-m[i])/(3*hi);
  out[c]=values[i][c]+b*dx+m[i]*dx*dx+d*dx*dx*dx;
 }
 return out;
}
/** Closest pair between two densely sampled polylines, returning normalized arc-length fractions and midpoint. */
function curveCrossing(a:readonly Vec3[],b:readonly Vec3[]):{ua:number;ub:number;point:Vec3;dist:number}{
 let bestI=0,bestJ=0,bestD2=Infinity;
 for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++){
  const dx=a[i][0]-b[j][0],dy=a[i][1]-b[j][1],dz=a[i][2]-b[j][2],d2=dx*dx+dy*dy+dz*dz;
  if(d2<bestD2){bestD2=d2;bestI=i;bestJ=j;}
 }
 return {ua:bestI/(a.length-1),ub:bestJ/(b.length-1),point:lerp3(a[bestI],b[bestJ],0.5),dist:Math.sqrt(bestD2)};
}
/** Gordon surface grid interpolating intersecting families of U and V curves (`S = L_v + L_u - T`). */
export function buildGordonGrid(uCurves:readonly SurfaceCurve[],vCurves:readonly SurfaceCurve[],name:string,samples=9):Vec3[][]{
 const M=uCurves.length,N=vCurves.length,dense=65;
 const uDense=uCurves.map(c=>sampleCurve(c,dense)),vDense=vCurves.map(c=>sampleCurve(c,dense));
 const size=Math.max(1,...[...uDense,...vDense].flat().flatMap(p=>p.map(Math.abs)));
 const tol=Math.max(0.25,1e-2*size);
 const Q:Vec3[][]=Array.from({length:M},()=>new Array<Vec3>(N));
 const uSums=new Array<number>(N).fill(0),vSums=new Array<number>(M).fill(0);
 for(let i=0;i<M;i++)for(let j=0;j<N;j++){
  const hit=curveCrossing(uDense[i],vDense[j]);
  if(hit.dist>tol)fail(t`${name}: U curve ${i+1} and V curve ${j+1} miss by ${hit.dist.toPrecision(3)} mm. All U and V curves of a network must intersect.`);
  Q[i][j]=hit.point;uSums[j]+=hit.ua;vSums[i]+=hit.ub;
 }
 const uParams=uSums.map((s,j)=>j===0?0:j===N-1?1:s/M);
 const vParams=vSums.map((s,i)=>i===0?0:i===M-1?1:s/N);
 for(let j=1;j<N;j++)if(!(uParams[j]>uParams[j-1]+1e-6))fail(t`${name}: V curves must cross the U curves in strictly increasing order.`);
 for(let i=1;i<M;i++)if(!(vParams[i]>vParams[i-1]+1e-6))fail(t`${name}: U curves must cross the V curves in strictly increasing order.`);
 const U=uCurves.map(c=>sampleCurve(c,samples)),V=vCurves.map(c=>sampleCurve(c,samples));
 const rows:Vec3[][]=[];
 for(let tIdx=0;tIdx<samples;tIdx++){
  const v=tIdx/(samples-1),row:Vec3[]=[];
  for(let sIdx=0;sIdx<samples;sIdx++){
   const u=sIdx/(samples-1);
   const lv=naturalSpline1D(vParams,U.map(curve=>curve[sIdx]),v);
   const lu=naturalSpline1D(uParams,V.map(curve=>curve[tIdx]),u);
   const tv=naturalSpline1D(vParams,Q.map(qRow=>naturalSpline1D(uParams,qRow,u)),v);
   row.push([lv[0]+lu[0]-tv[0],lv[1]+lu[1]-tv[1],lv[2]+lu[2]-tv[2]]);
  }
  rows.push(row);
 }
 return rows;
}
/** General arbitrary-degree rational NURBS surface evaluation (Cox–de Boor). */
function evalNurbsSurface(surface:NurbsSurfaceData,u:number,v:number):Vec3{
 const basis=(knots:readonly number[],p:number,t:number,count:number)=>{
  const top=knots[count];let k=p;
  if(t>=top)k=count-1;else while(k<count-1&&knots[k+1]<=t)k++;
  const N=new Array<number>(p+1).fill(0);N[0]=1;
  const left=new Array<number>(p+1).fill(0),right=new Array<number>(p+1).fill(0);
  for(let j=1;j<=p;j++){
   left[j]=t-knots[k+1-j];right[j]=knots[k+j]-t;let saved=0;
   for(let r=0;r<j;r++){const d=right[r+1]+left[j-r],temp=d?N[r]/d:0;N[r]=saved+right[r+1]*temp;saved=left[j-r]*temp;}
   N[j]=saved;
  }
  return {k,N};
 };
 const [pu,pv]=surface.degrees,nu=surface.points.length,nv=surface.points[0].length;
 const bu=basis(surface.knots[0],pu,u,nu),bv=basis(surface.knots[1],pv,v,nv);
 let x=0,y=0,z=0,wSum=0;
 for(let i=0;i<=pu;i++)for(let j=0;j<=pv;j++){
  const ui=bu.k-pu+i,vj=bv.k-pv+j,p=surface.points[ui][vj];
  const weight=(surface.weights?surface.weights[ui][vj]:1)*bu.N[i]*bv.N[j];
  x+=weight*p[0];y+=weight*p[1];z+=weight*p[2];wSum+=weight;
 }
 return wSum>1e-15?[x/wSum,y/wSum,z/wSum]:[x,y,z];
}
/** Outward unit tangent at a boundary point `p0` with interior neighbors `p1`, `p2`. */
function outwardTangent(p0:Vec3,p1:Vec3,p2:Vec3):Vec3{
 let dx=3*p0[0]-4*p1[0]+p2[0],dy=3*p0[1]-4*p1[1]+p2[1],dz=3*p0[2]-4*p1[2]+p2[2];
 let len=Math.hypot(dx,dy,dz);
 if(len<1e-12){dx=p0[0]-p1[0];dy=p0[1]-p1[1];dz=p0[2]-p1[2];len=Math.hypot(dx,dy,dz);}
 return len>1e-12?[dx/len,dy/len,dz/len]:[0,0,0];
}
/** Extend a single-face sheet along its boundary tangents by `distance` mm on `side`. */
function extendSheet(k:ExactKernel,name:string,sheet:ExactSheet,distance:number,side:'all'|'u0'|'u1'|'v0'|'v1'):ExactSheet{
 const topo=k.sheet.topology(sheet);
 if(topo.faces.length!==1)fail(t`${name}: only a single-face sheet can be extended.`);
 const nurbs=k.sheet.nurbsOf(sheet,0),[pu,pv]=nurbs.degrees,nu=nurbs.points.length,nv=nurbs.points[0].length;
 const uMin=nurbs.knots[0][pu],uMax=nurbs.knots[0][nu],vMin=nurbs.knots[1][pv],vMax=nurbs.knots[1][nv];
 const N=7;
 let grid:Vec3[][]=Array.from({length:N},(_,j)=>{
  const v=vMin+(vMax-vMin)*(j/(N-1));
  return Array.from({length:N},(_,i)=>evalNurbsSurface(nurbs,uMin+(uMax-uMin)*(i/(N-1)),v));
 });
 const step=(p:Vec3,dir:Vec3,d:number):Vec3=>[p[0]+dir[0]*d,p[1]+dir[1]*d,p[2]+dir[2]*d];
 if(side==='all'||side==='u0'){
  grid=grid.map(row=>[step(row[0],outwardTangent(row[0],row[1],row[2]),distance),...row]);
 }
 if(side==='all'||side==='u1'){
  grid=grid.map(row=>{const m=row.length-1;return [...row,step(row[m],outwardTangent(row[m],row[m-1],row[m-2]),distance)];});
 }
 if(side==='all'||side==='v0'){
  const cols=grid[0].length;
  const rFull=Array.from({length:cols},(_,i)=>step(grid[0][i],outwardTangent(grid[0][i],grid[1][i],grid[2][i]),distance));
  grid=[rFull,...grid];
 }
 if(side==='all'||side==='v1'){
  const m=grid.length-1,cols=grid[0].length;
  const rFull=Array.from({length:cols},(_,i)=>step(grid[m][i],outwardTangent(grid[m][i],grid[m-1][i],grid[m-2][i]),distance));
  grid=[...grid,rFull];
 }
 const extended=k.sheet.grid(grid);
 checkSheet(k,name,extended);
 return extended;
}
/** The second curve of a ruled surface, running the way the first does: ruled from end to start, the surface would twist. */
export function alignedCurves(a:SurfaceCurve,b:SurfaceCurve):{b:SurfaceCurve;turned:boolean}{
 const along=gap(a.start,b.start)+gap(curveEnd(a),curveEnd(b)),across=gap(a.start,curveEnd(b))+gap(curveEnd(a),b.start);
 return across<along-1e-9?{b:reversed(b),turned:true}:{b,turned:false};
}

/** Fixed-axis X, then Y, then Z rotation, as in the viewport. */
function placeSheet(k:ExactKernel,sheet:ExactSheet,node:SolidNode):ExactSheet{
 const {scale,rotation,position}=node.transform;let out=sheet;
 if(scale.some(v=>v!==1))out=k.sheet.scale(out,scale);
 ([[1,0,0],[0,1,0],[0,0,1]] as Vec3[]).forEach((axis,i)=>{if(rotation[i])out=k.sheet.rotate(out,axis,rotation[i]);});
 if(position.some(v=>v!==0))out=k.sheet.translate(out,position);
 return out;
}

/** Detect interior rows or columns of a point grid where every cross-section turns sharply (>= minAngleDeg). */
export function detectGridCreases(rows:readonly (readonly Vec3[])[],minAngleDeg=45):{rows:number[];cols:number[]}{
 const m=rows.length,n=rows[0]?.length??0,cosLimit=Math.cos(minAngleDeg*Math.PI/180);
 const sharp=(a:Vec3,b:Vec3,c:Vec3):boolean|null=>{
  const u=sub3(b,a),v=sub3(c,b),lu=Math.hypot(u[0],u[1],u[2]),lv=Math.hypot(v[0],v[1],v[2]);
  if(!(lu>1e-6&&lv>1e-6))return null;
  return dot3(u,v)/(lu*lv)<cosLimit;
 };
 const creaseRows:number[]=[],creaseCols:number[]=[];
 for(let r=1;r<m-1;r++){
  let any=false,all=true;
  for(let c=0;c<n;c++){const s=sharp(rows[r-1][c],rows[r][c],rows[r+1][c]);if(s===null)continue;any=true;if(!s){all=false;break;}}
  if(any&&all)creaseRows.push(r);
 }
 for(let c=1;c<n-1;c++){
  let any=false,all=true;
  for(let r=0;r<m;r++){const s=sharp(rows[r][c-1],rows[r][c],rows[r][c+1]);if(s===null)continue;any=true;if(!s){all=false;break;}}
  if(any&&all)creaseCols.push(c);
 }
 return {rows:creaseRows,cols:creaseCols};
}
/** Upsample a 2- or 3-point grid span to >= 4 points while preserving exact endpoints and interior points. */
function upsampleSpan(pts:readonly Vec3[]):Vec3[]{
 if(pts.length>=4)return [...pts];
 if(pts.length===2)return [pts[0],lerp3(pts[0],pts[1],1/3),lerp3(pts[0],pts[1],2/3),pts[1]];
 return [pts[0],lerp3(pts[0],pts[1],.5),pts[1],lerp3(pts[1],pts[2],.5),pts[2]];
}
/** Build a point-grid sheet, splitting along sharp interior creases (P33) so creases stay exact B-rep edges before meshing. */
function buildGridSheet(k:ExactKernel,rows:readonly (readonly Vec3[])[]):ExactSheet{
 const m=rows.length,n=rows[0]?.length??0,{rows:cr,cols:cc}=detectGridCreases(rows);
 if(!cr.length&&!cc.length)return k.sheet.grid(rows);
 const rowBounds=[0,...cr,m-1],colBounds=[0,...cc,n-1];
 if((rowBounds.length-1)*(colBounds.length-1)>64)return k.sheet.grid(rows);
 const pieces:ExactSheet[]=[];
 for(let i=0;i<rowBounds.length-1;i++)for(let j=0;j<colBounds.length-1;j++){
  const rawCols=rows.slice(rowBounds[i],rowBounds[i+1]+1).map(row=>upsampleSpan(row.slice(colBounds[j],colBounds[j+1]+1)));
  const colCount=rawCols[0].length,colsUp=Array.from({length:colCount},(_,c)=>upsampleSpan(rawCols.map(r=>r[c])));
  const sub=Array.from({length:colsUp[0].length},(_,r)=>Array.from({length:colCount},(__,c)=>colsUp[c][r]));
  pieces.push(k.sheet.grid(sub));
 }
 const stitched=k.sheet.stitch(pieces);
 return stitched.kind==='sheet'?stitched.sheet:k.sheet.grid(rows);
}
/** The sheet of a surface node in its own frame, and how far fitted points lie from it. */
export function buildSurface(k:ExactKernel,doc:CadDocument,node:SurfaceNode):{sheet:ExactSheet;fit?:{maxDistance:number;rmsDistance:number};turned?:boolean}{
 let sheet:ExactSheet,fit:{maxDistance:number;rmsDistance:number}|undefined,turned=false;
 switch(node.from){
  case 'grid':sheet=buildGridSheet(k,node.rows!);break;
  case 'cloud':{
   const points=node.points!,min=[0,1,2].map(i=>Math.min(...points.map(p=>p[i]))),max=[0,1,2].map(i=>Math.max(...points.map(p=>p[i]))),size=Math.hypot(...max.map((v,i)=>v-min[i]));
   const made=k.sheet.fitPoints(points,{...(node.controls!==undefined?{controls:node.controls}:{}),...(node.smoothing!==undefined?{smoothing:node.smoothing}:{})});
   sheet=made.sheet;fit={maxDistance:made.report.maxDistance,rmsDistance:made.report.rmsDistance};
   const most=node.tolerance??cloudTolerance(size);
   if(!(fit.maxDistance<=most))fail(t`${node.name}: the points lie up to ${fit.maxDistance.toPrecision(3)} mm from the fitted surface, more than the ${most.toPrecision(3)} mm allowed. They are no surface seen from one side (a height field). Give them as rows (a grid), or allow more with --tolerance.`);
   break;
  }
  case 'between':{const aligned=alignedCurves(node.curves![0],node.curves![1]);turned=aligned.turned;sheet=k.sheet.ruled(path(node.curves![0]),path(aligned.b));break;}
  case 'along':{
   const length=featureValue(node.distance!,doc),by=node.direction!.map(v=>v*length);
   sheet=k.sheet.ruled(path(node.curves![0]),path(moved(node.curves![0],by)));break;
  }
  case 'fill':sheet=k.sheet.fill(node.curves!.map(path),{tangent:false});break;
  case 'coons':sheet=k.sheet.grid(buildCoonsGrid(node.curves!));break;
  case 'network':sheet=k.sheet.grid(buildGordonGrid(node.uCurves!,node.vCurves!,node.name));break;
 }
 checkSheet(k,node.name,sheet);
 return {sheet,...(fit?{fit}:{}),...(turned?{turned}:{})};
}

/** The kernel's own checks, and the area against that of a fine mesh of the sheet. */
export function checkSheet(k:ExactKernel,name:string,sheet:ExactSheet):void{
 const problems=k.sheet.problems(sheet);
 if(problems.length)fail(t`${name}: the kernel finds the surface faulty (${problems.slice(0,3).join('; ')}). It was not used.`,'kernel-failure');
 const box=k.sheet.bbox(sheet),size=Math.max(1e-6,...[0,1,2].map(i=>box.max[i]-box.min[i])),area=k.sheet.area(sheet);
 const mesh=k.sheet.tessellate(sheet,{tolerance:size*1e-4,angleDeg:5}),meshed=meshArea(mesh);
 // A fine mesh lies on the surface; it falls short of a curved one by about its sag over the curvature, far below 1 %.
 if(!(Math.abs(area-meshed)<=.01*area+size*size*1e-9))fail(t`${name}: the kernel gives the surface ${area.toPrecision(6)} mm², but its mesh has ${meshed.toPrecision(6)} mm². It was not used.`,'kernel-failure');
}
const meshArea=({positions:p,indices:f}:{positions:ArrayLike<number>;indices:ArrayLike<number>})=>{
 let sum=0;
 for(let i=0;i<f.length;i+=3){
  const a=3*f[i],b=3*f[i+1],c=3*f[i+2],u=[p[b]-p[a],p[b+1]-p[a+1],p[b+2]-p[a+2]],v=[p[c]-p[a],p[c+1]-p[a+1],p[c+2]-p[a+2]];
  sum+=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])/2;
 }
 return sum;
};

/** A node as a sheet, in its parent's frame: a surface, or a join that stays open. */
export function lowerSheet(k:ExactKernel,doc:CadDocument,id:string,lowering:SurfaceLowering):ExactSheet{
 const cached=lowering.cache.get(id);if(cached)return cached;
 const node=doc.nodes[id];let sheet:ExactSheet;
 if(node?.kind==='surface')sheet=placeSheet(k,buildSurface(k,doc,node).sheet,node);
 else if(node?.kind==='exact-feature'&&node.operation==='join'){
  const joined=join(k,doc,node,evaluateExactFeature(node,doc).surface!,lowering);
  if(joined.kind==='solid')return fail(t`${node.name} is closed: it is a solid now, not a sheet. Use it as a body.`);
  sheet=placeSheet(k,joined.sheet,node);
 }else if(node?.kind==='exact-feature'&&node.operation==='sheet-fillet'){
  const feature=evaluateExactFeature(node,doc).surface!;
  const a=lowerSheet(k,doc,node.source,lowering),b=lowerSheet(k,doc,node.others![0],lowering);
  let blended:ExactSheet|undefined,firstError:unknown;
  for(const sides of [[1,1],[1,-1],[-1,1],[-1,-1]] as const){
   try{blended=k.sheet.fillet(a,b,feature.size,{trim:true,sides});break;}catch(error){firstError??=error;}
  }
  if(!blended)throw firstError;
  checkSheet(k,node.name,blended);sheet=placeSheet(k,blended,node);
 }else if(node?.kind==='exact-feature'&&node.operation==='trim'){
  const feature=evaluateExactFeature(node,doc).surface!;
  const s=lowerSheet(k,doc,node.source,lowering),solid=lowering.solid(node.others![0]);
  const trimmed=k.sheet.trim(s,solid,feature.keep==='inside'?'inside':'outside');
  checkSheet(k,node.name,trimmed);sheet=placeSheet(k,trimmed,node);
 }else if(node?.kind==='exact-feature'&&node.operation==='extend'){
  const feature=evaluateExactFeature(node,doc).surface!;
  const s=lowerSheet(k,doc,node.source,lowering);
  const side=(feature.keep??'all') as 'all'|'u0'|'u1'|'v0'|'v1';
  sheet=placeSheet(k,extendSheet(k,node.name,s,feature.size,side),node);
 }else return fail(t`${node?.name??id} is a solid, not a sheet. Thicken, join and cut take sheets; use Split for a flat cut of a solid.`);
 lowering.cache.set(id,sheet);return sheet;
}

/** The free edges of a sheet (on one face only), in chains that close where they can. */
export function openLoops(topology:ExactTopology):number[][]{
 const free=topology.edges.filter(edge=>edge.faces.length===1),left=new Set(free.map(edge=>edge.index)),loops:number[][]=[];
 const ends=(i:number)=>{const points=topology.edges[i].points;return [points[0],points[points.length-1]];};
 const size=Math.max(1,...free.flatMap(edge=>edge.points.flatMap(p=>p.map(Math.abs)))),near=1e-6*size;
 while(left.size){
  const first=left.values().next().value!;left.delete(first);
  const loop=[first];let [start,end]=ends(first);
  for(let grown=true;grown&&gap(start,end)>near;){
   grown=false;
   for(const i of left){
    const [a,b]=ends(i);
    if(gap(a,end)<=near)end=b;else if(gap(b,end)<=near)end=a;else if(gap(a,start)<=near)start=b;else if(gap(b,start)<=near)start=a;else continue;
    loop.push(i);left.delete(i);grown=true;break;
   }
  }
  loops.push(loop);
 }
 return loops;
}
/** How far the points of a loop lie from their best plane, against the loop's size. */
function flatness(topology:ExactTopology,loop:readonly number[]):{off:number;size:number}{
 const points=loop.flatMap(i=>topology.edges[i].points),n=points.length,c=[0,1,2].map(j=>points.reduce((s,p)=>s+p[j],0)/n),normal=[0,0,0];
 for(let i=0;i<n;i++){const p=points[i],q=points[(i+1)%n];normal[0]+=(p[1]-q[1])*(p[2]+q[2]);normal[1]+=(p[2]-q[2])*(p[0]+q[0]);normal[2]+=(p[0]-q[0])*(p[1]+q[1]);}
 const length=Math.hypot(...normal),size=Math.max(...[0,1,2].map(j=>Math.max(...points.map(p=>p[j]))-Math.min(...points.map(p=>p[j]))));
 if(length<1e-12)return {off:Infinity,size};
 return {off:Math.max(...points.map(p=>Math.abs(p.reduce((s,v,j)=>s+(v-c[j])*normal[j],0))/length)),size};
}
type Joined={kind:'solid';solid:ExactSolid;open:0}|{kind:'sheet';sheet:ExactSheet;open:number};
/** Sew the pieces; with `close`, cap the flat openings first. */
function join(k:ExactKernel,doc:CadDocument,node:FeatureNode,feature:EvaluatedSurfaceFeature,lowering:SurfaceLowering):Joined{
 const pieces=[node.source,...(node.others??[])].map(id=>lowerSheet(k,doc,id,lowering)),tolerance=feature.size;
 let stitched=k.sheet.stitch(pieces,{tolerance}),area=pieces.reduce((sum,piece)=>sum+k.sheet.area(piece),0);
 if(feature.close&&stitched.kind==='sheet'){
  const sheet=stitched.sheet,topology=k.sheet.topology(sheet),caps:ExactSheet[]=[];
  for(const loop of openLoops(topology)){
   const {off,size}=flatness(topology,loop);
   if(!(off<=Math.max(1e-6*size,tolerance)))fail(t`${node.name}: an opening of ${size.toPrecision(3)} mm is not flat (${off===Infinity?'its edges do not go round':`${off.toPrecision(2)} mm out of its plane`}), so it cannot be capped. Fill it with a surface (surface fill) and join that.`);
   caps.push(k.sheet.fill([{body:sheet,edgeIndices:loop}],{tangent:false}));
  }
  area+=caps.reduce((sum,cap)=>sum+k.sheet.area(cap),0);
  if(caps.length)stitched=k.sheet.stitch([sheet,...caps],{tolerance});
 }
 if(stitched.kind==='sheet'){checkSheet(k,node.name,stitched.sheet);return {kind:'sheet',sheet:stitched.sheet,open:stitched.report.openEdges};}
 const solid=stitched.solid,volume=k.volume(solid),box=k.bbox(solid),size=Math.max(...[0,1,2].map(i=>box.max[i]-box.min[i]));
 // Sheets sewn into a closed shell can read as a solid of no volume (two faces on each other): not a body.
 if(!(volume>1e-6*size**3)||!k.isValid(solid))fail(t`${node.name}: the pieces close, but around no volume (${volume.toPrecision(3)} mm³): some lie on each other. Leave out the doubled piece.`);
 const solidArea=k.area(solid);
 if(!(Math.abs(solidArea-area)<=1e-6*area+1e-9))fail(t`${node.name}: the joined body has ${solidArea.toPrecision(7)} mm² of surface, its pieces ${area.toPrecision(7)} mm². It was not used.`,'kernel-failure');
 checkVolume(k,node.name,solid,volume);
 return {kind:'solid',solid,open:0};
}
/** The kernel's volume against the one its fine mesh encloses (a face missing or turned makes them differ). */
export function checkSolidVolume(k:ExactKernel,name:string,solid:ExactSolid,volume:number){checkVolume(k,name,solid,volume);}
function checkVolume(k:ExactKernel,name:string,solid:ExactSolid,volume:number){
 const box=k.bbox(solid),size=Math.max(...[0,1,2].map(i=>box.max[i]-box.min[i])),sag=size*1e-4,mesh=k.tessellate(solid,{tolerance:sag,angleDeg:5}),inside=meshVolume(mesh),area=meshArea(mesh);
 if(!(Math.abs(volume-inside)<=1.5*sag*area+1e-6*volume))fail(t`${name}: the kernel gives it ${volume.toPrecision(7)} mm³, but its surface encloses ${inside.toPrecision(7)} mm³. It was not used.`,'kernel-failure');
}

/** Thicken, join or cut: a solid, or for a join that stays open, an error that says it is a sheet (lowerSheet takes it). */
export function applySurfaceFeature(k:ExactKernel,doc:CadDocument,node:FeatureNode,feature:EvaluatedSurfaceFeature,lowering:SurfaceLowering):ExactSolid{
 if(feature.operation==='thicken'){
  const sheet=lowerSheet(k,doc,node.source,lowering),area=k.sheet.area(sheet),thickness=Math.abs(feature.size);
  const solid=k.sheet.thicken(sheet,feature.size,feature.both?{both:true}:{}),volume=k.volume(solid),from=k.sheet.bbox(sheet),to=k.bbox(solid);
  if(!k.isValid(solid)||k.solidCount(solid)!==1)fail(t`${node.name}: the thickened sheet is not one closed solid.`,'kernel-failure');
  // Its surface is the sheet, the offset sheet and a wall of the thickness along the border, so (area − border × thickness) / 2
  // is the mean of the sheets' areas, and the volume that mean times the thickness (exact where the area changes linearly
  // with the distance; a curved sheet adds far less than 2 %).
  const border=k.sheet.topology(sheet).edges.reduce((sum,edge)=>sum+(edge.faces.length===1?edge.length:0),0),mean=(k.area(solid)-border*thickness)/2,expected=mean*thickness;
  if(!(volume>=.5*area*thickness&&volume<=1.5*area*thickness&&Math.abs(volume-expected)<=.02*expected))fail(t`${node.name}: a sheet of ${area.toPrecision(6)} mm² thickened by ${thickness} mm has ${volume.toPrecision(6)} mm³; its surface says ${expected.toPrecision(6)} mm³. It was not used.`,'kernel-failure');
  const grown=Math.max(...[0,1,2].flatMap(i=>[from.min[i]-to.min[i],to.max[i]-from.max[i]]));
  if(grown>thickness*(1+1e-6)+1e-4)fail(t`${node.name}: the thickened sheet reaches ${grown.toPrecision(3)} mm beyond the sheet, more than its thickness. It was not used.`,'kernel-failure');
  checkVolume(k,node.name,solid,volume);
  return solid;
 }
 if(feature.operation==='join'){
  const joined=join(k,doc,node,feature,lowering);
  if(joined.kind==='sheet')fail(t`${node.name}: ${joined.open} edges are still open, so it is a sheet, not a solid. Join the missing pieces, or close flat openings (surface close). ${sheetMessage(node)}`);
  return (joined as {solid:ExactSolid}).solid;
 }
 if(feature.operation==='sheet-fillet'||feature.operation==='trim'||feature.operation==='extend')fail(sheetMessage(node));
 const solid=lowering.solid(node.source),sheet=lowerSheet(k,doc,node.others![0],lowering);
 let parts:[ExactSolid,ExactSolid];
 try{parts=k.sheet.split(solid,sheet);}
 catch(error){if(error instanceof Error&&/does not cut through/i.test(error.message))fail(t`${node.name}: the sheet does not cut through the body. Its edges end inside the body or it misses it: make the sheet reach past the body on every side.`);throw error;}
 const before=k.volume(solid),[above,below]=parts.map(part=>k.volume(part)),box=k.bbox(solid),size=Math.max(...[0,1,2].map(i=>box.max[i]-box.min[i]));
 if(!(above>1e-9*size**3&&below>1e-9*size**3))fail(t`${node.name}: the sheet does not cut through the body, so nothing is cut off.`);
 if(!(Math.abs(above+below-before)<=1e-6*before))fail(t`${node.name}: the two sides have ${(above+below).toPrecision(7)} mm³ together, the body had ${before.toPrecision(7)} mm³. It was not used.`,'kernel-failure');
 const kept=feature.keep==='below'?parts[1]:parts[0],to=k.bbox(kept);
 if([0,1,2].some(i=>to.min[i]<box.min[i]-1e-6*size-1e-6||to.max[i]>box.max[i]+1e-6*size+1e-6))fail(t`${node.name}: the side kept reaches out of the body it was cut from. It was not used.`,'kernel-failure');
 return kept;
}
/** The faces of a surface feature's solid get names of their own, so that edges on them can be chosen (version 63). */
export const nameSurfaceFaces=(k:ExactKernel,solid:ExactSolid,id:string)=>k.nameFaces(solid,settledNames(k.topology(solid)).map(name=>exactMadeFaceName(id,name)));

/** The welded, open display mesh of a sheet in its own frame, with its free edges. */
export function sheetDisplay(k:ExactKernel,sheet:ExactSheet,name:string):Omit<ExactFeatureDisplay,'sourceKey'>{
 const mesh=k.sheet.tessellate(sheet,EXACT_DISPLAY_TOLERANCE),positions:number[]=[],indices:number[]=[],welded=new CellMap(),remap=new Uint32Array(mesh.positions.length/3);
 const round=(v:number)=>{const r=Math.round(v*1e6)/1e6;return Object.is(r,-0)?0:r;};
 for(let i=0;i<remap.length;i++){
  const ix=Math.round(mesh.positions[3*i]*1e6),iy=Math.round(mesh.positions[3*i+1]*1e6),iz=Math.round(mesh.positions[3*i+2]*1e6);
  let index=welded.get(ix,iy,iz);
  if(index===undefined){index=positions.length/3;welded.set(ix,iy,iz,index);positions.push(round(mesh.positions[3*i]),round(mesh.positions[3*i+1]),round(mesh.positions[3*i+2]));}
  remap[i]=index;
 }
 for(let i=0;i<mesh.indices.length;i+=3){const a=remap[mesh.indices[i]],b=remap[mesh.indices[i+1]],c=remap[mesh.indices[i+2]];if(a!==b&&b!==c&&c!==a)indices.push(a,b,c);}
 if(!indices.length)fail(t`${name}: the surface has no area to show.`,'kernel-failure');
 if(positions.length>MAX_EXACT_DISPLAY_POSITIONS||indices.length>MAX_EXACT_DISPLAY_INDICES)fail(t`${name}: the exact display mesh exceeds 250000 vertices or 500000 triangles.`,'unsupported');
 const openEdges=k.sheet.topology(sheet).edges.filter(edge=>edge.faces.length===1).slice(0,4096).map(edge=>edge.points.slice(0,1000).flatMap(p=>p.map(round)));
 return {positions,indices,sheet:true,...(openEdges.length?{openEdges}:{})};
}

/** The display of a surface, or of a join that stays open (in its own frame); undefined for a join that closed. */
export function surfaceDisplay(k:ExactKernel,doc:CadDocument,id:string,lowering:SurfaceLowering):{display:ExactFeatureDisplay;area:number}|undefined{
 const node=doc.nodes[id];
 if(node?.kind==='surface'){
  const built=buildSurface(k,doc,node);
  return {display:{sourceKey:surfaceKey(doc,id),...sheetDisplay(k,built.sheet,node.name),...(built.fit?{fit:built.fit}:{})},area:k.sheet.area(built.sheet)};
 }
 if(node?.kind!=='exact-feature')return undefined;
 if(node.operation==='sheet-fillet'||node.operation==='trim'||node.operation==='extend'){
  const sheet=lowerSheet(k,doc,id,lowering);
  return {display:{sourceKey:exactFeatureKey(doc,id),...sheetDisplay(k,sheet,node.name)},area:k.sheet.area(sheet)};
 }
 if(node.operation!=='join')return undefined;
 const joined=join(k,doc,node,evaluateExactFeature(node,doc).surface!,lowering);
 if(joined.kind==='solid')return undefined;
 return {display:{sourceKey:exactFeatureKey(doc,id),...sheetDisplay(k,joined.sheet,node.name)},area:k.sheet.area(joined.sheet)};
}
