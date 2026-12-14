// SPDX-License-Identifier: BSD-3-Clause
// The free curves of kernelCAD paths, as points. A spline through points is there what OpenCASCADE's
// GeomAPI_PointsToBSpline makes of them (degree 3): measured on it, this is an interpolation with parameters by chord
// length and as many control points as points, whose inner knots lie evenly among the points. Through three points it
// starts and ends in the directions of the parabola through them. (For dense points OpenCASCADE takes fewer control points
// and stays within 1e-4 mm of them; so does this.) With end tangents, and for control points, the textbook formulas.

type P=readonly number[];
export interface Curve {degree:number;knots:readonly number[];points:readonly P[];weights?:readonly number[]}
const apart=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

/** The non-zero basis functions at u, and the span they belong to. */
function basis(knots:readonly number[],degree:number,count:number,u:number):{first:number;values:number[]}{
 let k=degree;while(k<count-1&&knots[k+1]<=u)k++;
 const values=[1],left:number[]=[],right:number[]=[];
 for(let j=1;j<=degree;j++){
  left[j]=u-knots[k+1-j];right[j]=knots[k+j]-u;let saved=0;
  for(let r=0;r<j;r++){const w=right[r+1]+left[j-r],f=w?values[r]/w:0;values[r]=saved+right[r+1]*f;saved=left[j-r]*f;}
  values[j]=saved;
 }
 return {first:k-degree,values};
}
function solve(rows:number[][],values:number[][]):number[][]|undefined{
 const n=rows.length,a=rows.map((row,i)=>[...row,...values[i]]);
 for(let c=0;c<n;c++){
  let best=c;for(let r=c+1;r<n;r++)if(Math.abs(a[r][c])>Math.abs(a[best][c]))best=r;
  if(Math.abs(a[best][c])<1e-12)return undefined;
  [a[c],a[best]]=[a[best],a[c]];
  for(let r=c+1;r<n;r++){const f=a[r][c]/a[c][c];if(f)for(let k=c;k<a[r].length;k++)a[r][k]-=f*a[c][k];}
 }
 for(let c=n-1;c>=0;c--)for(let k=n;k<a[c].length;k++){for(let r=c+1;r<n;r++)a[c][k]-=a[c][r]*a[r][k];a[c][k]/=a[c][c];}
 return a.map(row=>row.slice(n));
}
/** Passes through the points at these parameters; `ends`: the derivatives at the two ends as well. */
function through(points:readonly P[],at:readonly number[],knots:readonly number[],degree:number,ends?:readonly [P,P]):Curve|undefined{
 const count=points.length+(ends?2:0),row=(u:number)=>{const {first,values}=basis(knots,degree,count,u),out=Array<number>(count).fill(0);values.forEach((v,i)=>{out[first+i]=v;});return out;};
 const rows=at.map(row),values=points.map(p=>[...p]);
 if(ends){
  const unit=(i:number,j:number)=>{const out=Array<number>(count).fill(0);out[i]=-1;out[j]=1;return out;},first=knots[degree+1]/degree,last=(1-knots[knots.length-degree-2])/degree;
  rows.splice(1,0,unit(0,1));values.splice(1,0,ends[0].map(v=>v*first));
  rows.splice(rows.length-1,0,unit(count-2,count-1));values.splice(values.length-1,0,ends[1].map(v=>v*last));
 }
 const solved=solve(rows,values);return solved&&{degree,knots,points:solved};
}
/** The spline of `path().spline(points, { startTangent, endTangent })`, or undefined where none exists. Points must differ from their neighbours. */
export function splineCurve(points:readonly P[],start?:P,end?:P):Curve|undefined{
 const n=points.length,steps=points.slice(1).map((p,i)=>apart(p,points[i])),length=steps.reduce((a,b)=>a+b,0);
 if(n<2||steps.some(s=>!(s>1e-9)))return undefined;
 const at=[0];for(const step of steps)at.push(at[at.length-1]+step/length);at[n-1]=1;
 const clamp=(degree:number,inner:readonly number[])=>[...Array<number>(degree+1).fill(0),...inner,...Array<number>(degree+1).fill(1)];
 if(start||end){
  // Each direction has the length of the first or last chord; one left out runs along its chord.
  const degree=Math.min(3,Math.max(1,n-1)),toward=(given:P|undefined,a:P,b:P)=>{const d=given??[b[0]-a[0],b[1]-a[1]],l=Math.hypot(d[0],d[1]);return l>1e-12?d.map(v=>v/l*apart(a,b)):undefined;};
  const one=toward(start,points[0],points[1]),two=toward(end,points[n-2],points[n-1]);if(!one||!two)return undefined;
  const inner=Array.from({length:n-degree+1},(_,i)=>at.slice(i,i+degree).reduce((a,b)=>a+b,0)/degree);
  return through(points,at,clamp(degree,inner),degree,[one,two]);
 }
 if(n===2)return {degree:1,knots:[0,0,1,1],points};
 if(n===3){
  const m=at[1],slope=(u:number)=>{const d=[0,1].map(c=>points[0][c]*(2*u-m-1)/m+points[1][c]*(2*u-1)/(m*(m-1))+points[2][c]*(2*u-m)/(1-m)),l=Math.hypot(d[0],d[1]);return l>1e-12?d.map(v=>v/l*length):undefined;},one=slope(0),two=slope(1);
  return one&&two&&through(points,at,clamp(3,[m]),3,[one,two]);
 }
 const inner=Array.from({length:n-4},(_,j)=>{const t=(n-1)*(j+1)/(n-3),i=Math.floor(t);return at[i]+(t-i)*((at[i+1]??1)-at[i]);});
 return through(points,at,clamp(3,inner),3);
}
/** `path().nurbsSegment(points, { degree, weights, knots })`: evenly spaced knots unless given. */
export function nurbsCurve(points:readonly P[],degree=3,weights?:readonly number[],knots?:readonly number[]):Curve|undefined{
 const n=points.length;
 if(!Number.isInteger(degree)||degree<1||degree>25||n<degree+1||weights&&(weights.length!==n||weights.some(w=>!(w>0))))return undefined;
 const given=knots??[...Array<number>(degree+1).fill(0),...Array.from({length:n-degree-1},(_,i)=>(i+1)/(n-degree)),...Array<number>(degree+1).fill(1)];
 if(given.length!==n+degree+1||given.some((k,i)=>!Number.isFinite(k)||i>0&&k<given[i-1])||!(given[n]>given[degree]))return undefined;
 return {degree,knots:given,points,...(weights?{weights}:{})};
}
export const cubicCurve=(a:P,b:P,c:P,d:P):Curve=>({degree:3,knots:[0,0,0,0,1,1,1,1],points:[a,b,c,d]});
export function curvePoint({degree,knots,points,weights}:Curve,u:number):number[]{
 const {first,values}=basis(knots,degree,points.length,u),out=points[0].map(()=>0);let w=0;
 values.forEach((v,i)=>{const f=v*(weights?.[first+i]??1);w+=f;points[first+i].forEach((x,c)=>{out[c]+=f*x;});});
 return out.map(v=>v/w);
}
/**
 * Points for a curve after its start, evenly in its parameter within each of its pieces, so that curves with as many
 * pieces are divided alike (lofts pair them point by point). One point where it runs straight. The points between
 * its ends stand two thirds of the chords' height outside the bend: so the outline through them encloses the area the
 * curve does, and strays less from it than one through points of the curve.
 */
export function curvePoints(curve:Curve,least=64):number[][]{
 const {degree,knots,points}=curve,from=knots[degree],to=knots[points.length],end=curvePoint(curve,to),start=curvePoint(curve,from);
 const across=points.reduce((m,p)=>Math.max(m,Math.abs((p[0]-start[0])*(end[1]-start[1])-(p[1]-start[1])*(end[0]-start[0]))/(apart(start,end)||1)),0),size=points.reduce((m,p)=>Math.max(m,apart(p,start)),0);
 if(degree===1&&points.length===2||apart(start,end)>1e-9*size&&across<1e-9*size)return [end];
 const pieces=[...new Set(knots.slice(degree,points.length+1))],each=Math.max(3,Math.ceil(least/(pieces.length-1))),out:number[][]=[];
 for(let i=1;i<pieces.length;i++)for(let k=1;k<=each;k++)out.push(k===each?curvePoint(curve,pieces[i]):curvePoint(curve,pieces[i-1]+(pieces[i]-pieces[i-1])*k/each));
 const line=[start,...out];
 return out.map((p,i)=>{
  if(i===out.length-1)return p;
  const a=line[i],b=out[i+1],one=apart(a,p),two=apart(p,b),chord=apart(a,b);if(!(one>0&&two>0&&chord>0))return p;
  const nx=-(b[1]-a[1])/chord,ny=(b[0]-a[0])/chord,height=(p[0]-a[0])*nx+(p[1]-a[1])*ny,by=height*(one*one-one*two+two*two)/(6*one*two);
  return [p[0]+by*nx,p[1]+by*ny];
 });
}
