// SPDX-License-Identifier: BSD-3-Clause
// Sketch Loft and Path Sweep builders (PLAN.md P44f).
// Evaluates closed sketches and path sketches into CAD Script `loft` / `smoothLoft` solids
// that work identically on both the mesh kernel and the exact B-rep kernel with no new doc version.
import {t} from './i18n.js';
import type {CadDocument,Vec3} from './document.js';
import {evaluateSketch} from './features.js';
import type {SketchPlane} from './features.js';

const round4=(v:number)=>{const r=Math.round(v*1e4)/1e4;return Object.is(r,-0)?0:r;};

/** Uniform arc-length resampling of a closed 2D polygon into `count` CCW vertices. */
export function resampleClosed2D(points:readonly [number,number][],count:number):[number,number][]{
 const pts=[...points];
 // Ensure CCW orientation so lofts never twist inside out.
 let area=0;
 for(let i=0;i<pts.length;i++){const [x1,y1]=pts[i],[x2,y2]=pts[(i+1)%pts.length];area+=x1*y2-x2*y1;}
 if(area<0)pts.reverse();
 const cum=[0];
 for(let i=0;i<pts.length;i++){
  const a=pts[i],b=pts[(i+1)%pts.length];
  cum.push(cum[i]+Math.hypot(b[0]-a[0],b[1]-a[1]));
 }
 const total=cum[cum.length-1];
 if(!(total>1e-9))throw new Error(t('Sketch contour has zero perimeter and cannot be lofted or swept.'));
 const out:[number,number][]=[];
 let seg=0;
 for(let i=0;i<count;i++){
  const target=total*(i/count);
  while(seg+1<pts.length&&cum[seg+1]<target)seg++;
  const a=pts[seg],b=pts[(seg+1)%pts.length],span=cum[seg+1]-cum[seg],u=span>1e-12?(target-cum[seg])/span:0;
  out.push([round4(a[0]+(b[0]-a[0])*u),round4(a[1]+(b[1]-a[1])*u)]);
 }
 // Align start vertex to the +X direction around the centroid so dissimilar profiles loft without twist.
 const cx=out.reduce((s,p)=>s+p[0],0)/out.length,cy=out.reduce((s,p)=>s+p[1],0)/out.length;
 let bestIdx=0,bestAngle=Infinity;
 for(let i=0;i<out.length;i++){
  const ang=Math.abs(Math.atan2(out[i][1]-cy,out[i][0]-cx));
  if(ang<bestAngle){bestAngle=ang;bestIdx=i;}
 }
 return bestIdx===0?out:[...out.slice(bestIdx),...out.slice(0,bestIdx)];
}

/** Place a 2D point from a sketch plane into 3D world coordinates. */
function planePoint3D(plane:SketchPlane,x:number,y:number,offset=0):Vec3{
 if(plane==='XZ')return [x,offset,y];
 if(plane==='YZ')return [offset,x,y];
 return [x,y,offset];
}

/** Build a CAD Script `loft` or `smoothLoft` source string from 2+ closed sketches at given Z heights. */
export function buildSketchLoftSource(doc:CadDocument,sketchIds:readonly string[],heights:readonly number[],smooth=false):{source:string;version:1|2;minDocVersion:4|43}{
 if(sketchIds.length<2)throw new Error(t('Loft requires at least two closed sketches.'));
 if(heights.length!==sketchIds.length)throw new Error(t('Provide one height per sketch.'));
 for(let i=1;i<heights.length;i++)if(!(heights[i]>heights[i-1]+1e-4))throw new Error(t('Loft section heights must strictly increase.'));
 const contours=sketchIds.map(id=>{
  const sk=doc.sketches?.[id];
  if(!sk)throw new Error(t`Sketch not found: ${id}`);
  const ev=evaluateSketch(sk,doc);
  if(!ev.contour||ev.contour.length<3)throw new Error(t`Sketch ${sk.name} is not a closed profile.`);
  return ev.contour;
 });
 const targetVerts=Math.min(64,Math.max(16,...contours.map(c=>c.length)));
 const sections=contours.map((c,idx)=>resampleClosed2D(c,targetVerts).map(([x,y]):Vec3=>[x,y,round4(heights[idx])]));
 const useSmooth=smooth&&sections.length>=3;
 const fn=useSmooth?'smoothLoft':'loft';
 const body=sections.map(ring=>'['+ring.map(p=>`[${p[0]},${p[1]},${p[2]}]`).join(',')+']').join(',\n  ');
 return {source:`return ${fn}([\n  ${body}\n]);`,version:2,minDocVersion:useSmooth?43:4};
}

const sub3=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const dot3=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross3=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm3=(v:Vec3):Vec3=>{const l=Math.hypot(v[0],v[1],v[2])||1;return [v[0]/l,v[1]/l,v[2]/l];};

/** Build a CAD Script `loft` source string sweeping a closed profile sketch along a path sketch using Bishop frames. */
export function buildSketchSweepSource(doc:CadDocument,profileSketchId:string,pathSketchId:string,steps=16):{source:string;version:2;minDocVersion:4}{
 const profileSk=doc.sketches?.[profileSketchId],pathSk=doc.sketches?.[pathSketchId];
 if(!profileSk)throw new Error(t`Sketch not found: ${profileSketchId}`);
 if(!pathSk)throw new Error(t`Sketch not found: ${pathSketchId}`);
 const profEval=evaluateSketch(profileSk,doc);
 if(!profEval.contour||profEval.contour.length<3)throw new Error(t`Sketch ${profileSk.name} is not a closed profile.`);
 // Extract raw path vertices in the path sketch's plane.
 const plane:SketchPlane=pathSk.plane==='XZ'||pathSk.plane==='YZ'?pathSk.plane:'XY';
 let raw2D:[number,number][]=[];
 if(pathSk.profile.kind==='path'){
  raw2D=pathSk.profile.points.map(p=>[Number(p[0]),Number(p[1])]);
 }else{
  const pathEval=evaluateSketch(pathSk,doc);
  raw2D=pathEval.contour.map(p=>[p[0],p[1]]);
 }
 if(raw2D.length<2)throw new Error(t`Path sketch ${pathSk.name} needs at least two points.`);
 const raw3D:Vec3[]=raw2D.map(([x,y])=>planePoint3D(plane,x,y,0));
 // Uniform arc-length resample along the open path.
 const cum=[0];
 for(let i=1;i<raw3D.length;i++)cum.push(cum[i-1]+Math.hypot(...sub3(raw3D[i],raw3D[i-1])));
 const total=cum[cum.length-1];
 if(!(total>1e-4))throw new Error(t`Path sketch ${pathSk.name} has zero length.`);
 const sampleCount=Math.max(2,Math.min(64,Math.round(steps)))+1;
 const rail:Vec3[]=[];
 let seg=0;
 for(let i=0;i<sampleCount;i++){
  const target=total*(i/(sampleCount-1));
  while(seg+1<raw3D.length-1&&cum[seg+1]<target)seg++;
  const a=raw3D[seg],b=raw3D[seg+1],span=cum[seg+1]-cum[seg],u=span>1e-12?(target-cum[seg])/span:0;
  rail.push([a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u,a[2]+(b[2]-a[2])*u]);
 }
 // Compute rotation-minimizing (Bishop) frames along the rail.
 const tangents:Vec3[]=rail.map((_,i)=>norm3(i===0?sub3(rail[1],rail[0]):i===rail.length-1?sub3(rail[i],rail[i-1]):sub3(rail[i+1],rail[i-1])));
 const refUp:Vec3=Math.abs(dot3(tangents[0],[0,0,1]))<0.9?[0,0,1]:[1,0,0];
 let nVec=norm3(cross3(refUp,tangents[0]));
 let bVec=norm3(cross3(tangents[0],nVec));
 const ring2D=resampleClosed2D(profEval.contour,Math.min(32,Math.max(12,profEval.contour.length)));
 const sections:Vec3[][]=[];
 for(let i=0;i<rail.length;i++){
  if(i>0){
   const tPrev=tangents[i-1],tCurr=tangents[i];
   const axis=cross3(tPrev,tCurr),sinA=Math.hypot(axis[0],axis[1],axis[2]);
   if(sinA>1e-8){
    const k=norm3(axis),cosA=Math.max(-1,Math.min(1,dot3(tPrev,tCurr)));
    // Rodrigues rotation of nVec around k by angle acos(cosA)
    const rot=(v:Vec3):Vec3=>{
     const kv=cross3(k,v),kd=dot3(k,v);
     return [v[0]*cosA+kv[0]*sinA+k[0]*kd*(1-cosA),v[1]*cosA+kv[1]*sinA+k[1]*kd*(1-cosA),v[2]*cosA+kv[2]*sinA+k[2]*kd*(1-cosA)];
    };
    nVec=norm3(rot(nVec));
    bVec=norm3(cross3(tCurr,nVec));
   }
  }
  const c=rail[i];
  sections.push(ring2D.map(([x,y]):Vec3=>[
   round4(c[0]+nVec[0]*x+bVec[0]*y),
   round4(c[1]+nVec[1]*x+bVec[1]*y),
   round4(c[2]+nVec[2]*x+bVec[2]*y),
  ]));
 }
 // Triangulate the 2D CCW profile via ear clipping for watertight start/end caps.
 const capTris=triangulateCCW2D(ring2D);
 const m=ring2D.length,nSec=sections.length;
 const points:Vec3[]=sections.flat();
 const faces:[number,number,number][]=[];
 // Side walls: outward normal = (ring CCW tangent) x (+rail tangent)
 for(let i=0;i<nSec-1;i++){
  const baseA=i*m,baseB=(i+1)*m;
  for(let j=0;j<m;j++){
   const j1=(j+1)%m;
   faces.push([baseA+j,baseA+j1,baseB+j1],[baseA+j,baseB+j1,baseB+j]);
  }
 }
 // Start cap (-t normal -> reversed CCW) and end cap (+t normal -> CCW)
 const endBase=(nSec-1)*m;
 for(const [a,b,c] of capTris){
  faces.push([a,c,b]);
  faces.push([endBase+a,endBase+b,endBase+c]);
 }
 const ptsSrc=points.map(p=>`[${p[0]},${p[1]},${p[2]}]`).join(',');
 const facesSrc=faces.map(f=>`[${f[0]},${f[1]},${f[2]}]`).join(',');
 return {source:`return polyhedron([${ptsSrc}],[${facesSrc}]);`,version:2,minDocVersion:4};
}

/** Simple ear-clipping triangulation of a CCW 2D polygon into vertex index triples. */
function triangulateCCW2D(pts:readonly [number,number][]):[number,number,number][]{
 const idx=pts.map((_,i)=>i);
 const tris:[number,number,number][]=[];
 const cross2=(a:[number,number],b:[number,number],c:[number,number])=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 const inTri=(p:[number,number],a:[number,number],b:[number,number],c:[number,number])=>cross2(a,b,p)>=-1e-9&&cross2(b,c,p)>=-1e-9&&cross2(c,a,p)>=-1e-9;
 let guard=idx.length*idx.length+10;
 while(idx.length>3&&guard-->0){
  let clipped=false;
  for(let i=0;i<idx.length;i++){
   const ia=idx[(i-1+idx.length)%idx.length],ib=idx[i],ic=idx[(i+1)%idx.length];
   if(cross2(pts[ia],pts[ib],pts[ic])<=1e-9)continue;
   let hasInside=false;
   for(let j=0;j<idx.length;j++){
    const k=idx[j];
    if(k===ia||k===ib||k===ic)continue;
    if(inTri(pts[k],pts[ia],pts[ib],pts[ic])){hasInside=true;break;}
   }
   if(hasInside)continue;
   tris.push([ia,ib,ic]);
   idx.splice(i,1);
   clipped=true;
   break;
  }
  if(!clipped)break;
 }
 if(idx.length===3)tris.push([idx[0],idx[1],idx[2]]);
 return tris;
}
