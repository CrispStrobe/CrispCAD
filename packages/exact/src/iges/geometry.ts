// SPDX-License-Identifier: BSD-3-Clause
// Geometry for the IGES reader: vectors, affine maps, NURBS evaluation, the curves and surfaces the
// reader hands to STEP (each evaluated with the parameterisation its STEP entity has), and the
// inversion of points onto surfaces that orients face boundaries.
//
// Clean-room provenance: original CrispCAD code from textbook NURBS and analytic geometry; no
// existing IGES or STEP implementation was read or copied. See docs/IGES-IMPORT.md.

export type V3=[number,number,number];
export const add=(a:V3,b:V3):V3=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
export const sub=(a:V3,b:V3):V3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const mul=(a:V3,s:number):V3=>[a[0]*s,a[1]*s,a[2]*s];
export const dot=(a:V3,b:V3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross=(a:V3,b:V3):V3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const len=(a:V3)=>Math.hypot(a[0],a[1],a[2]);
export const dist=(a:V3,b:V3)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
export const unit=(a:V3):V3=>{const l=len(a);return l>0?[a[0]/l,a[1]/l,a[2]/l]:[0,0,0];};
/** Some unit vector perpendicular to `n` (a unit vector). */
export function perpendicular(n:V3):V3{
 const a:V3=Math.abs(n[0])<0.9?[1,0,0]:[0,1,0];
 return unit(cross(n,a));
}
const TAU=2*Math.PI;

/** x ↦ m·x + t, m row-major 3×3. */
export interface Affine {readonly m:readonly number[];readonly t:V3}
export const IDENTITY:Affine={m:[1,0,0,0,1,0,0,0,1],t:[0,0,0]};
export const scaling=(s:number):Affine=>({m:[s,0,0,0,s,0,0,0,s],t:[0,0,0]});
export const linear=(a:Affine,v:V3):V3=>[a.m[0]*v[0]+a.m[1]*v[1]+a.m[2]*v[2],a.m[3]*v[0]+a.m[4]*v[1]+a.m[5]*v[2],a.m[6]*v[0]+a.m[7]*v[1]+a.m[8]*v[2]];
export const apply=(a:Affine,p:V3):V3=>add(linear(a,p),a.t);
/** a ∘ b: b first. */
export function compose(a:Affine,b:Affine):Affine{
 const m:number[]=[];
 for(let r=0;r<3;r++)for(let c=0;c<3;c++)m.push(a.m[3*r]*b.m[c]+a.m[3*r+1]*b.m[3+c]+a.m[3*r+2]*b.m[6+c]);
 return {m,t:apply(a,b.t)};
}
export const determinant=(a:Affine)=>a.m[0]*(a.m[4]*a.m[8]-a.m[5]*a.m[7])-a.m[1]*(a.m[3]*a.m[8]-a.m[5]*a.m[6])+a.m[2]*(a.m[3]*a.m[7]-a.m[4]*a.m[6]);
/** The uniform scale of a similarity (rotation, reflection, uniform scale), or null. */
export function similarityScale(a:Affine):number|null{
 const c=[0,1,2].map(k=>[a.m[k],a.m[3+k],a.m[6+k]] as V3);
 const s=len(c[0]);
 if(!(s>0))return null;
 const ok=c.every(v=>Math.abs(len(v)-s)<=1e-9*s)&&Math.abs(dot(c[0],c[1]))<=1e-9*s*s&&Math.abs(dot(c[0],c[2]))<=1e-9*s*s&&Math.abs(dot(c[1],c[2]))<=1e-9*s*s;
 return ok?s:null;
}

// ---------------------------------------------------------------- NURBS

export interface Nurbs1 {readonly degree:number;readonly knots:readonly number[];readonly poles:readonly V3[];readonly weights:readonly number[]|null}
/** The knot span holding t (clamped to the valid range). */
function span(knots:readonly number[],degree:number,count:number,t:number){
 const lo=degree,hi=count;// valid spans: [lo, hi-1]
 if(t>=knots[hi])return hi-1;
 if(t<=knots[lo])return lo;
 let a=lo,b=hi;
 while(b-a>1){const m=(a+b)>>1;if(t<knots[m])b=m;else a=m;}
 // Skip zero-length spans.
 while(a<hi-1&&knots[a+1]<=t)a++;
 return a;
}
/** The non-zero basis functions at t on span s (Cox–de Boor). */
function basis(knots:readonly number[],degree:number,s:number,t:number):number[]{
 const N=[1],left=[0],right=[0];
 for(let j=1;j<=degree;j++){
  left[j]=t-knots[s+1-j];right[j]=knots[s+j]-t;
  let saved=0;
  for(let r=0;r<j;r++){
   const d=right[r+1]+left[j-r],temp=d!==0?N[r]/d:0;
   N[r]=saved+right[r+1]*temp;saved=left[j-r]*temp;
  }
  N[j]=saved;
 }
 return N;
}
export function nurbsPoint(c:Nurbs1,t:number):V3{
 const n=c.poles.length,s=span(c.knots,c.degree,n,t),N=basis(c.knots,c.degree,s,t);
 let x=0,y=0,z=0,w=0;
 for(let j=0;j<=c.degree;j++){
  const i=s-c.degree+j,wt=(c.weights?c.weights[i]:1)*N[j],p=c.poles[i];
  x+=p[0]*wt;y+=p[1]*wt;z+=p[2]*wt;w+=wt;
 }
 return [x/w,y/w,z/w];
}
export interface Nurbs2 {
 readonly degreeU:number;readonly degreeV:number;readonly knotsU:readonly number[];readonly knotsV:readonly number[];
 /** poles[i][j]: i along u, j along v. */
 readonly poles:readonly (readonly V3[])[];readonly weights:readonly (readonly number[])[]|null;
}
export function nurbsSurfacePoint(s:Nurbs2,u:number,v:number):V3{
 const nu=s.poles.length,nv=s.poles[0].length;
 const su=span(s.knotsU,s.degreeU,nu,u),sv=span(s.knotsV,s.degreeV,nv,v);
 const Nu=basis(s.knotsU,s.degreeU,su,u),Nv=basis(s.knotsV,s.degreeV,sv,v);
 let x=0,y=0,z=0,w=0;
 for(let a=0;a<=s.degreeU;a++)for(let b=0;b<=s.degreeV;b++){
  const i=su-s.degreeU+a,j=sv-s.degreeV+b,wt=(s.weights?s.weights[i][j]:1)*Nu[a]*Nv[b],p=s.poles[i][j];
  x+=p[0]*wt;y+=p[1]*wt;z+=p[2]*wt;w+=wt;
 }
 return [x/w,y/w,z/w];
}
/** The iso-parametric curve of a NURBS surface at u = value (dir 'u') or v = value (dir 'v'),
 * exact: the control net combined with the other direction's basis in homogeneous coordinates. */
export function nurbsIsoCurve(s:Nurbs2,dir:'u'|'v',value:number):Nurbs1{
 const nu=s.poles.length,nv=s.poles[0].length;
 const fixedU=dir==='u';
 const deg=fixedU?s.degreeU:s.degreeV,knots=fixedU?s.knotsU:s.knotsV,count=fixedU?nu:nv;
 const sp=span(knots,deg,count,value),N=basis(knots,deg,sp,value);
 const other=fixedU?nv:nu,poles:V3[]=[],weights:number[]=[];
 for(let k=0;k<other;k++){
  let x=0,y=0,z=0,w=0;
  for(let a=0;a<=deg;a++){
   const i=sp-deg+a,[pi,pj]=fixedU?[i,k]:[k,i],wt=(s.weights?s.weights[pi][pj]:1)*N[a],p=s.poles[pi][pj];
   x+=p[0]*wt;y+=p[1]*wt;z+=p[2]*wt;w+=wt;
  }
  poles.push([x/w,y/w,z/w]);weights.push(w);
 }
 const rational=weights.some(w=>Math.abs(w-weights[0])>1e-12*Math.abs(weights[0]));
 return {degree:fixedU?s.degreeV:s.degreeU,knots:fixedU?[...s.knotsV]:[...s.knotsU],poles,weights:rational?weights:null};
}

// ---------------------------------------------------------------- curves

/** A curve in model space (millimetres), traversed over [t0, t1]. */
export type Curve=
 /** From p (t = 0) to q (t = 1). */
 |{readonly kind:'line';readonly p:V3;readonly q:V3}
 /** c + r(cos a·x + sin a·y), y = n × x, a from a0 to a1 (a1 > a0, a1 − a0 ≤ 2π). */
 |{readonly kind:'circle';readonly c:V3;readonly n:V3;readonly x:V3;readonly r:number;readonly a0:number;readonly a1:number}
 |({readonly kind:'nurbs';readonly t0:number;readonly t1:number}&Nurbs1);

export function curveRange(c:Curve):[number,number]{
 return c.kind==='line'?[0,1]:c.kind==='circle'?[c.a0,c.a1]:[c.t0,c.t1];
}
export function curvePoint(c:Curve,t:number):V3{
 if(c.kind==='line')return add(c.p,mul(sub(c.q,c.p),t));
 if(c.kind==='circle'){const y=cross(c.n,c.x);return add(c.c,add(mul(c.x,c.r*Math.cos(t)),mul(y,c.r*Math.sin(t))));}
 return nurbsPoint(c,t);
}
/** Points along the curve for sampling (count ≥ 2, ends included). */
export function curveSampleCount(c:Curve):number{
 if(c.kind==='line')return 3;
 if(c.kind==='circle')return Math.max(5,Math.ceil((c.a1-c.a0)/TAU*48)+1);
 const spans=new Set(c.knots.filter(k=>k>c.t0&&k<c.t1)).size+1;
 return Math.min(400,Math.max(9,spans*Math.max(4,2*c.degree)+1));
}
/** The image of a curve under an affine map: exact for every kind (a circle under a map that is
 * not a similarity becomes a rational B-spline). */
export function transformCurve(c:Curve,a:Affine):Curve{
 if(c.kind==='line')return {kind:'line',p:apply(a,c.p),q:apply(a,c.q)};
 if(c.kind==='nurbs')return {...c,poles:c.poles.map(p=>apply(a,p))};
 const s=similarityScale(a);
 if(s===null)return transformCurve(circleToNurbs(c),a);
 const x=unit(linear(a,c.x)),y=unit(linear(a,cross(c.n,c.x)));
 return {kind:'circle',c:apply(a,c.c),n:unit(cross(x,y)),x,r:c.r*s,a0:c.a0,a1:c.a1};
}
/** A circular arc as an exact rational quadratic B-spline (≤ 90° per span). */
export function circleToNurbs(c:Extract<Curve,{kind:'circle'}>):Extract<Curve,{kind:'nurbs'}>{
 const sweep=c.a1-c.a0,spans=Math.max(1,Math.ceil(sweep/(Math.PI/2)-1e-9)),step=sweep/spans,w=Math.cos(step/2);
 const y=cross(c.n,c.x),at=(a:number,r:number):V3=>add(c.c,add(mul(c.x,r*Math.cos(a)),mul(y,r*Math.sin(a))));
 const poles:V3[]=[],weights:number[]=[],knots:number[]=[0,0,0];
 for(let k=0;k<spans;k++){
  const a=c.a0+k*step;
  if(k===0){poles.push(at(a,c.r));weights.push(1);}
  poles.push(at(a+step/2,c.r/w));weights.push(w);
  poles.push(at(a+step,c.r));weights.push(1);
  if(k>0)knots.push(k/spans,k/spans);
 }
 knots.push(1,1,1);
 return {kind:'nurbs',degree:2,knots,poles,weights,t0:0,t1:1};
}
/** Any curve as a B-spline over its traversed range (lines are degree 1). */
export function curveToNurbs(c:Curve):Extract<Curve,{kind:'nurbs'}>{
 if(c.kind==='nurbs')return c;
 if(c.kind==='circle')return circleToNurbs(c);
 return {kind:'nurbs',degree:1,knots:[0,0,1,1],poles:[c.p,c.q],weights:null,t0:0,t1:1};
}
type H4=[number,number,number,number];
const toH4=(c:Nurbs1):H4[]=>c.poles.map((p,i)=>{const w=c.weights?c.weights[i]:1;return [p[0]*w,p[1]*w,p[2]*w,w];});
const lerp4=(a:H4,b:H4,t:number):H4=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t,a[3]+(b[3]-a[3])*t];
function fromH4(degree:number,knots:number[],pw:H4[]):Nurbs1{
 const poles:V3[]=pw.map(h=>[h[0]/h[3],h[1]/h[3],h[2]/h[3]]);
 const weights=pw.map(h=>h[3]);
 const rational=weights.some(w=>Math.abs(w-weights[0])>1e-12*Math.abs(weights[0]));
 return {degree,knots,poles,weights:rational?weights:null};
}
function insertKnotOnce(degree:number,knots:number[],pw:H4[],u:number):{knots:number[];pw:H4[]}{
 const n=pw.length-1;
 let k=degree;
 while(k<n&&knots[k+1]<=u)k++;
 const nextKnots=[...knots.slice(0,k+1),u,...knots.slice(k+1)];
 const nextPw:H4[]=new Array(pw.length+1);
 for(let i=0;i<=k-degree;i++)nextPw[i]=pw[i];
 for(let i=k-degree+1;i<=k;i++){
  const denom=knots[i+degree]-knots[i],alpha=denom>0?(u-knots[i])/denom:0;
  nextPw[i]=lerp4(pw[i-1],pw[i],alpha);
 }
 for(let i=k+1;i<=n+1;i++)nextPw[i]=pw[i-1];
 return {knots:nextKnots,pw:nextPw};
}
/** Clamp a NURBS curve onto its active range [t0, t1] and reparameterize onto [0, 1] (exact). */
export function nurbsClampRange(c:Extract<Curve,{kind:'nurbs'}>):Extract<Curve,{kind:'nurbs'}>{
 const p=c.degree;
 let knots=[...c.knots],pw=toH4(c);
 const a=c.t0,b=c.t1,spanLen=Math.max(1,Math.abs(b-a),Math.abs(a),Math.abs(b)),eps=1e-11*spanLen;
 const countAt=(u:number)=>knots.reduce((n,k)=>n+(Math.abs(k-u)<=eps?1:0),0);
 const needStart=a>knots[p]+eps||knots[0]<a-eps;
 if(needStart){
  const cur=countAt(a);
  for(let m=cur;m<p;m++)({knots,pw}=insertKnotOnce(p,knots,pw,a));
  const idx=knots.findIndex(k=>Math.abs(k-a)<=eps);
  pw=pw.slice(idx-1);
  knots=[a,...knots.slice(idx)];
 }
 const needEnd=b<knots[pw.length]-eps||knots[knots.length-1]>b+eps;
 if(needEnd){
  const cur=countAt(b);
  for(let m=cur;m<p;m++)({knots,pw}=insertKnotOnce(p,knots,pw,b));
  const idx=knots.findIndex(k=>Math.abs(k-b)<=eps);
  pw=pw.slice(0,idx);
  knots=[...knots.slice(0,idx+p),b];
 }
 const u0=knots[p],u1=knots[pw.length],inv=1/(u1-u0);
 const normKnots=knots.map(k=>Math.max(0,Math.min(1,(k-u0)*inv)));
 for(let i=0;i<=p;i++)normKnots[i]=0;
 for(let i=pw.length;i<normKnots.length;i++)normKnots[i]=1;
 return {kind:'nurbs',...fromH4(p,normKnots,pw),t0:0,t1:1};
}
/** Elevate a clamped [0, 1] NURBS curve from its degree to `targetDegree` in homogeneous space (exact). */
export function nurbsElevateDegree(c:Extract<Curve,{kind:'nurbs'}>,targetDegree:number):Extract<Curve,{kind:'nurbs'}>{
 const p=c.degree;
 if(targetDegree<=p)return c;
 let knots=[...c.knots],pw=toH4(c);
 const eps=1e-11;
 const interior:number[]=[];
 for(let i=p+1;i<pw.length;i++){
  const u=knots[i];
  if(u>eps&&u<1-eps&&(!interior.length||u-interior[interior.length-1]>eps))interior.push(u);
 }
 for(const u of interior){
  const cur=knots.reduce((n,k)=>n+(Math.abs(k-u)<=eps?1:0),0);
  for(let m=cur;m<p;m++)({knots,pw}=insertKnotOnce(p,knots,pw,u));
 }
 const segs=interior.length+1,q=targetDegree;
 const outPw:H4[]=[];
 for(let s=0;s<segs;s++){
  let seg=pw.slice(s*p,s*p+p+1);
  for(let d=p;d<q;d++){
   const next:H4[]=[seg[0]];
   for(let i=1;i<=d;i++)next.push(lerp4(seg[i],seg[i-1],i/(d+1)));
   next.push(seg[d]);
   seg=next;
  }
  if(s===0)outPw.push(...seg);
  else outPw.push(...seg.slice(1));
 }
 const outKnots:number[]=[];
 for(let i=0;i<=q;i++)outKnots.push(0);
 for(const u of interior)for(let i=0;i<q;i++)outKnots.push(u);
 for(let i=0;i<=q;i++)outKnots.push(1);
 return {kind:'nurbs',...fromH4(q,outKnots,outPw),t0:0,t1:1};
}
/** Make two curves compatible NURBS curves (identical degree and clamped [0, 1] knot vector) for exact ruling. */
export function nurbsMakeCompatible(c1:Curve,c2:Curve,maxPoles:number):[Extract<Curve,{kind:'nurbs'}>,Extract<Curve,{kind:'nurbs'}>]|null{
 let a=nurbsClampRange(curveToNurbs(c1)),b=nurbsClampRange(curveToNurbs(c2));
 const deg=Math.max(a.degree,b.degree);
 if(a.degree<deg)a=nurbsElevateDegree(a,deg);
 if(b.degree<deg)b=nurbsElevateDegree(b,deg);
 const eps=1e-9;
 const collect=(knots:readonly number[],count:number)=>{
  const list:{u:number;mult:number}[]=[];
  for(let i=deg+1;i<count;i++){
   const u=knots[i];
   if(u<=eps||u>=1-eps)continue;
   const last=list[list.length-1];
   if(last&&Math.abs(last.u-u)<=eps)last.mult++;
   else list.push({u,mult:1});
  }
  return list;
 };
 const ka=collect(a.knots,a.poles.length),kb=collect(b.knots,b.poles.length);
 const merged:{u:number;multA:number;multB:number}[]=[];
 let ia=0,ib=0;
 while(ia<ka.length||ib<kb.length){
  if(ia<ka.length&&(ib>=kb.length||ka[ia].u<kb[ib].u-eps)){merged.push({u:ka[ia].u,multA:ka[ia].mult,multB:0});ia++;}
  else if(ib<kb.length&&(ia>=ka.length||kb[ib].u<ka[ia].u-eps)){merged.push({u:kb[ib].u,multA:0,multB:kb[ib].mult});ib++;}
  else{merged.push({u:(ka[ia].u+kb[ib].u)/2,multA:ka[ia].mult,multB:kb[ib].mult});ia++;ib++;}
 }
 let knotsA=[...a.knots],pwA=toH4(a),knotsB=[...b.knots],pwB=toH4(b);
 for(const {u,multA,multB} of merged){
  const target=Math.max(multA,multB);
  if(pwA.length+(target-multA)>maxPoles||pwB.length+(target-multB)>maxPoles)return null;
  for(let m=multA;m<target;m++)({knots:knotsA,pw:pwA}=insertKnotOnce(deg,knotsA,pwA,u));
  for(let m=multB;m<target;m++)({knots:knotsB,pw:pwB}=insertKnotOnce(deg,knotsB,pwB,u));
 }
 return [{kind:'nurbs',...fromH4(deg,knotsA,pwA),t0:0,t1:1},{kind:'nurbs',...fromH4(deg,knotsA,pwB),t0:0,t1:1}];
}

// ---------------------------------------------------------------- surfaces

/**
 * A surface in model space, parameterised exactly as the STEP entity it is written as, so its
 * normal ∂S/∂u × ∂S/∂v is the normal STEP gives it.
 */
export type Surface=
 /** PLANE: o + u·x + v·(n × x). */
 |{readonly kind:'plane';readonly o:V3;readonly n:V3;readonly x:V3}
 /** CYLINDRICAL_SURFACE: o + r(cos u·x + sin u·y) + v·z. */
 |{readonly kind:'cylinder';readonly o:V3;readonly z:V3;readonly x:V3;readonly r:number}
 /** CONICAL_SURFACE: o + (r + v·tan α)(cos u·x + sin u·y) + v·z. */
 |{readonly kind:'cone';readonly o:V3;readonly z:V3;readonly x:V3;readonly r:number;readonly semiAngle:number}
 /** SPHERICAL_SURFACE: o + r·cos v(cos u·x + sin u·y) + r·sin v·z. */
 |{readonly kind:'sphere';readonly o:V3;readonly z:V3;readonly x:V3;readonly r:number}
 /** TOROIDAL_SURFACE: o + (R + r·cos v)(cos u·x + sin u·y) + r·sin v·z. */
 |{readonly kind:'torus';readonly o:V3;readonly z:V3;readonly x:V3;readonly major:number;readonly minor:number}
 /** SURFACE_OF_REVOLUTION: the curve at parameter v turned by angle u about the axis. */
 |{readonly kind:'revolution';readonly p:V3;readonly d:V3;readonly curve:Curve}
 /** SURFACE_OF_LINEAR_EXTRUSION: curve(u) + v·d. */
 |{readonly kind:'extrusion';readonly curve:Curve;readonly d:V3}
 |({readonly kind:'nurbs'}&Nurbs2);

const rotateAbout=(p:V3,o:V3,d:V3,a:number):V3=>{
 // Rodrigues: right-handed about unit d through o.
 const v=sub(p,o),c=Math.cos(a),s=Math.sin(a);
 return add(o,add(add(mul(v,c),mul(cross(d,v),s)),mul(d,dot(d,v)*(1-c))));
};
export function surfacePoint(s:Surface,u:number,v:number):V3{
 switch(s.kind){
  case 'plane':return add(s.o,add(mul(s.x,u),mul(cross(s.n,s.x),v)));
  case 'cylinder':{const y=cross(s.z,s.x);return add(s.o,add(add(mul(s.x,s.r*Math.cos(u)),mul(y,s.r*Math.sin(u))),mul(s.z,v)));}
  case 'cone':{const y=cross(s.z,s.x),r=s.r+v*Math.tan(s.semiAngle);return add(s.o,add(add(mul(s.x,r*Math.cos(u)),mul(y,r*Math.sin(u))),mul(s.z,v)));}
  case 'sphere':{const y=cross(s.z,s.x),r=s.r*Math.cos(v);return add(s.o,add(add(mul(s.x,r*Math.cos(u)),mul(y,r*Math.sin(u))),mul(s.z,s.r*Math.sin(v))));}
  case 'torus':{const y=cross(s.z,s.x),r=s.major+s.minor*Math.cos(v);return add(s.o,add(add(mul(s.x,r*Math.cos(u)),mul(y,r*Math.sin(u))),mul(s.z,s.minor*Math.sin(v))));}
  case 'revolution':return rotateAbout(curvePoint(s.curve,v),s.p,s.d,u);
  case 'extrusion':return add(curvePoint(s.curve,u),mul(s.d,v));
  case 'nurbs':return nurbsSurfacePoint(s,u,v);
 }
}
/** The parameter box used to seed inversion, and the periods of closed directions (0: open). */
export function surfaceDomain(s:Surface):{u:[number,number];v:[number,number];periodU:number;periodV:number}{
 switch(s.kind){
  case 'revolution':{const r=curveRange(s.curve);return {u:[0,TAU],v:r,periodU:TAU,periodV:closedCurve(s.curve)?r[1]-r[0]:0};}
  case 'extrusion':{const r=curveRange(s.curve);return {u:r,v:[0,1],periodU:closedCurve(s.curve)?r[1]-r[0]:0,periodV:0};}
  case 'nurbs':{
   const u:[number,number]=[s.knotsU[s.degreeU],s.knotsU[s.poles.length]],v:[number,number]=[s.knotsV[s.degreeV],s.knotsV[s.poles[0].length]];
   const size=Math.max(1e-12,...s.poles.flat().map(p=>Math.abs(p[0])+Math.abs(p[1])+Math.abs(p[2])));
   const closed=(dir:'u'|'v')=>[0,.25,.5,.75,1].every(f=>{
    const a=dir==='u'?surfacePoint(s,u[0],v[0]+f*(v[1]-v[0])):surfacePoint(s,u[0]+f*(u[1]-u[0]),v[0]);
    const b=dir==='u'?surfacePoint(s,u[1],v[0]+f*(v[1]-v[0])):surfacePoint(s,u[0]+f*(u[1]-u[0]),v[1]);
    return dist(a,b)<=1e-9*size;
   });
   return {u,v,periodU:closed('u')?u[1]-u[0]:0,periodV:closed('v')?v[1]-v[0]:0};
  }
  case 'torus':return {u:[0,TAU],v:[0,TAU],periodU:TAU,periodV:TAU};
  case 'sphere':return {u:[0,TAU],v:[-Math.PI/2,Math.PI/2],periodU:TAU,periodV:0};
  case 'cylinder':case 'cone':return {u:[0,TAU],v:[-1,1],periodU:TAU,periodV:0};
  case 'plane':return {u:[-1,1],v:[-1,1],periodU:0,periodV:0};
 }
}
function closedCurve(c:Curve){
 const [a,b]=curveRange(c),p=curvePoint(c,a),q=curvePoint(c,b);
 return dist(p,q)<=1e-9*Math.max(1,len(p));
}
/** First partial derivatives by central differences (only orientation and inversion use them). */
export function surfaceDerivatives(s:Surface,u:number,v:number):{p:V3;su:V3;sv:V3}{
 const d=surfaceDomain(s),hu=1e-6*Math.max(1e-3,d.u[1]-d.u[0]),hv=1e-6*Math.max(1e-3,d.v[1]-d.v[0]);
 const p=surfacePoint(s,u,v);
 // NURBS are evaluated inside their domain only: one-sided differences at the ends.
 const clampU=(x:number)=>s.kind==='nurbs'?Math.min(d.u[1],Math.max(d.u[0],x)):x;
 const clampV=(x:number)=>s.kind==='nurbs'?Math.min(d.v[1],Math.max(d.v[0],x)):x;
 const u0=clampU(u-hu),u1=clampU(u+hu),v0=clampV(v-hv),v1=clampV(v+hv);
 const su=mul(sub(surfacePoint(s,u1,v),surfacePoint(s,u0,v)),1/(u1-u0||1));
 const sv=mul(sub(surfacePoint(s,u,v1),surfacePoint(s,u,v0)),1/(v1-v0||1));
 return {p,su,sv};
}

/** Closed-form inversion where the surface has one. */
function analyticInverse(s:Surface,p:V3):[number,number]|null{
 switch(s.kind){
  case 'plane':{const d=sub(p,s.o);return [dot(d,s.x),dot(d,cross(s.n,s.x))];}
  case 'cylinder':case 'cone':{const d=sub(p,s.o),y=cross(s.z,s.x);return [Math.atan2(dot(d,y),dot(d,s.x)),dot(d,s.z)];}
  case 'sphere':{const d=sub(p,s.o),y=cross(s.z,s.x);return [Math.atan2(dot(d,y),dot(d,s.x)),Math.asin(Math.max(-1,Math.min(1,dot(d,s.z)/s.r)))];}
  case 'torus':{const d=sub(p,s.o),y=cross(s.z,s.x),a=dot(d,s.x),b=dot(d,y);return [Math.atan2(b,a),Math.atan2(dot(d,s.z),Math.hypot(a,b)-s.major)];}
  default:return null;
 }
}
/**
 * (u, v) of the surface point nearest p: closed form where possible, else Gauss–Newton from
 * `guess` or from the best point of a coarse grid. Returns the distance left, so callers can tell
 * a point that is not on the surface.
 */
export function invertSurface(s:Surface,p:V3,guess?:[number,number],accept=0):{u:number;v:number;gap:number}{
 const exact=analyticInverse(s,p);
 if(exact)return {u:exact[0],v:exact[1],gap:dist(surfacePoint(s,exact[0],exact[1]),p)};
 const d=surfaceDomain(s);
 const newton=(u:number,v:number)=>{
  for(let k=0;k<40;k++){
   const {p:q,su,sv}=surfaceDerivatives(s,u,v),r=sub(q,p);
   const a=dot(su,su),b=dot(su,sv),c=dot(sv,sv),e=-dot(su,r),f=-dot(sv,r),det=a*c-b*b;
   if(!(Math.abs(det)>1e-300))break;
   let du=(e*c-b*f)/det,dv=(a*f-b*e)/det;
   // Damp steps that leave the domain far behind.
   const maxU=(d.u[1]-d.u[0])/2,maxV=(d.v[1]-d.v[0])/2;
   if(Math.abs(du)>maxU)du=Math.sign(du)*maxU;if(Math.abs(dv)>maxV)dv=Math.sign(dv)*maxV;
   u+=du;v+=dv;
   if(s.kind==='nurbs'){
    if(d.periodU){while(u<d.u[0])u+=d.periodU;while(u>d.u[1])u-=d.periodU;}else u=Math.min(d.u[1],Math.max(d.u[0],u));
    if(d.periodV){while(v<d.v[0])v+=d.periodV;while(v>d.v[1])v-=d.periodV;}else v=Math.min(d.v[1],Math.max(d.v[0],v));
   }
   if(Math.abs(du)<1e-12*(d.u[1]-d.u[0]+1)&&Math.abs(dv)<1e-12*(d.v[1]-d.v[0]+1))break;
  }
  return {u,v,gap:dist(surfacePoint(s,u,v),p)};
 };
 let best:{u:number;v:number;gap:number}|undefined;
 if(guess){
  let [gu,gv]=guess;
  if(s.kind==='nurbs'){
   if(d.periodU){while(gu<d.u[0])gu+=d.periodU;while(gu>d.u[1])gu-=d.periodU;}else gu=Math.min(d.u[1],Math.max(d.u[0],gu));
   if(d.periodV){while(gv<d.v[0])gv+=d.periodV;while(gv>d.v[1])gv-=d.periodV;}else gv=Math.min(d.v[1],Math.max(d.v[0],gv));
  }
  best=newton(gu,gv);
 }
 const scale=Math.max(1,len(p));
 if(!best||best.gap>Math.max(accept,1e-7*scale)){
  const n=16;let seed:[number,number]=[d.u[0],d.v[0]],seedGap=Infinity;
  for(let i=0;i<=n;i++)for(let j=0;j<=n;j++){
   const u=d.u[0]+(d.u[1]-d.u[0])*i/n,v=d.v[0]+(d.v[1]-d.v[0])*j/n,g=dist(surfacePoint(s,u,v),p);
   if(g<seedGap){seedGap=g;seed=[u,v];}
  }
  const fromGrid=newton(seed[0],seed[1]);
  if(!best||fromGrid.gap<best.gap)best=fromGrid;
 }
 return best;
}

/**
 * Which way a loop of points runs on a surface, in its (u, v) parameters: `closed` loops have a
 * signed area (positive: counter-clockwise, the surface normal ∂S/∂u × ∂S/∂v pointing at the
 * viewer); loops that go once around a closed direction (the two rims of a cylinder face without a
 * seam) are `wrap`, with the parameter they advance in and their mean position in the other.
 * Points where the surface is degenerate (the apex of a cone, the poles of a sphere) carry no
 * parameter: the loop is joined across them, closing it if it passes one such point.
 */
export type LoopWinding=({kind:'closed';area:number}|{kind:'wrap';along:'u'|'v';advance:number;across:number})&{gap:number};
/** `accept`: a distance from the surface the caller tolerates (no global search below it). */
export function loopWinding(s:Surface,points:readonly V3[],accept=0):LoopWinding{
 const d=surfaceDomain(s);
 const size=Math.max(1e-9,...points.map(p=>dist(p,points[0])));
 const uv:[number,number][]=[];const breaks:number[]=[];
 let previous:[number,number]|undefined,broken=false,closingBreak=false,gap=0;
 for(const p of points){
  const r=invertSurface(s,p,previous,accept);
  gap=Math.max(gap,r.gap);
  const {su,sv}=surfaceDerivatives(s,r.u,r.v);
  const degenerate=len(cross(su,sv))<=1e-10*Math.max(len(su)*len(sv),1e-300)||len(su)<1e-9*size&&d.periodU>0||len(sv)<1e-9*size&&d.periodV>0;
  if(degenerate){broken=true;continue;}
  let u=r.u,v=r.v;
  if(previous){
   if(d.periodU)u+=Math.round((previous[0]-u)/d.periodU)*d.periodU;
   if(d.periodV)v+=Math.round((previous[1]-v)/d.periodV)*d.periodV;
  }
  if(broken){if(uv.length)breaks.push(uv.length);else closingBreak=true;}
  broken=false;
  uv.push([u,v]);previous=[u,v];
 }
 if(broken)closingBreak=true;
 if(uv.length<3)return {kind:'closed',area:0,gap};
 // Net advance over the loop, in whole periods.
 const du=uv[uv.length-1][0]-uv[0][0],dv=uv[uv.length-1][1]-uv[0][1];
 const turnsU=d.periodU?Math.round(du/d.periodU):0,turnsV=d.periodV?Math.round(dv/d.periodV):0;
 const runs=breaks.length+(closingBreak?1:0);
 if((turnsU||turnsV)&&runs===1){
  // One degenerate point: the loop closes across it. An interior one takes the jump; the part
  // after it moves back by the turns so that the closing step is continuous.
  if(breaks.length)for(let i=breaks[0];i<uv.length;i++){uv[i][0]-=turnsU*d.periodU;uv[i][1]-=turnsV*d.periodV;}
 }else if(turnsU&&!turnsV){
  return {kind:'wrap',along:'u',advance:Math.sign(turnsU),across:uv.reduce((sum,q)=>sum+q[1],0)/uv.length,gap};
 }else if(turnsV&&!turnsU){
  return {kind:'wrap',along:'v',advance:Math.sign(turnsV),across:uv.reduce((sum,q)=>sum+q[0],0)/uv.length,gap};
 }
 let area=0;
 for(let i=0;i<uv.length;i++){const a=uv[i],b=uv[(i+1)%uv.length];area+=a[0]*b[1]-b[0]*a[1];}
 return {kind:'closed',area:area/2,gap};
}
