// SPDX-License-Identifier: BSD-3-Clause
// A STEP part read back into editable features (P36). A STEP file carries no history: this module finds
// features in the exact solid and rebuilds them as CrispCAD features with parameters, and keeps the rebuilt
// part only where it is the same solid as the imported one (the check of the FreeCAD import,
// solid-compare.ts). What is not recognised stays as the imported shape, named.
//
// The approach, for prismatic parts (plates, brackets, boxes with holes):
//  1. Holes: coaxial stacks of concave, closed cylinders (and cones) are holes; each is filled and cut again
//     by its rebuilt cutter, and kept only if that gives the imported solid back.
//  2. Fillets and chamfers of one size on straight edges between two flat faces are filled to the sharp edge.
//  3. The filled, sharp solid is cut into slabs along the direction that needs the fewest; each slab's section
//     (the kernel's planar split) gives outlines; outlines that run through several slabs become the base
//     extrusion, bosses, pockets and cut-outs.
//  4. The rebuilt part (base, pockets, bosses, then the fillets and chamfers on the matched edges, then the
//     holes) is lowered like any CrispCAD model and compared with the imported solid; on a mismatch the
//     features that did not hold are dropped and the rest of the body comes in as the imported shape.
//
// Original CrispCAD code under BSD-3-Clause (2026-12-15). Ideas only from published work: feature recognition
// by face adjacency and concave edges (Joshi and Chang, "Graph-based heuristics for recognition of machined
// features from a 3D solid model", Computer-Aided Design 20(2), 1988), cell decomposition of 2.5D parts along
// an extrusion direction (Shah and Mäntylä, "Parametric and Feature-Based CAD/CAM", Wiley 1995, ch. 8),
// removing blends before recognising the features they hide (Venkataraman, Sohoni and Kulkarni, "A graph-based
// framework for feature recognition", Proc. ACM Solid Modeling 2001). No code of FreeCAD, OpenCASCADE or any
// GPL/LGPL feature-recognition project was read. See docs/STEP-FEATURES.md.
import {LATEST_DOCUMENT_VERSION,MAX_FACE_LOOKS,MAX_STEP_IMPORT_BODIES,edgeReferenceAt,eulerFromMatrix,exactFaceName,identityTransform,isExactFaceName,newId,t} from '@brickwright/cad-core';
import type {CadDocument,ExactEdgeReference,ExactFaceChoice,ExactProgress,FaceLook,FeatureScalar,ParameterBinding,PlanarSketch,SolidNode,StepFeatureBody,StepFeatureOutcome,Transform,Vec3} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactSolid,ExactTopology,ExactFaceInfo} from '@crispcad/exact-kernel';
import {hex,importedFaceColours,storedBody,translatedStepError} from './step-import.js';
import {bodyAndFaceColours,coloursByPlace} from './step-colours.js';
import {compareSolids,isFatal} from './solid-compare.js';

export interface StepFeatureHooks {
 /** The exact solid of a node of `doc` (faces named for edge references when `named`). */
 lower(doc:CadDocument,id:string,named:boolean):ExactSolid;
}
export interface StepFeatureImport {
 readonly fragment:CadDocument;
 readonly report:string[];
 readonly features:StepFeatureOutcome[];
 readonly bodies:StepFeatureBody[];
 /** Exact features whose display mesh is still to be computed (ids in the fragment). */
 readonly exactFeatures:string[];
}
export interface StepFeatureOptions {
 /** Parameter names the model already has: new ones avoid them. */
 usedParameters?:Iterable<string>;
 progress?:(progress:ExactProgress)=>void;
}

/** Bodies with more faces than this are imported as they are (recognition is for parts, not assemblies of them). */
export const MAX_RECOGNISED_FACES=1500;
/** Holes that do not hold together are checked one by one for at most this long per body (ms). */
const HOLE_CHECK_MS=60_000;
/** At most this many slabs (distinct heights of flat faces along the direction). */
const MAX_SLABS=48;
/** How far a cutter reaches past the face it enters (mm), so that no Boolean meets a face it lies on. */
const ENTRY=0.2;
const DEFAULT_COLOR='#ccccd0';

type V=[number,number,number];
type P2=[number,number];
const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a:readonly number[],b:readonly number[]):V=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const add=(a:readonly number[],b:readonly number[]):V=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const mul=(a:readonly number[],s:number):V=>[a[0]*s,a[1]*s,a[2]*s];
const cross=(a:readonly number[],b:readonly number[]):V=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const len=(a:readonly number[])=>Math.hypot(a[0],a[1],a[2]);
const unit=(a:readonly number[]):V=>{const l=len(a);return [a[0]/l,a[1]/l,a[2]/l];};
const fmt=(v:number)=>String(Number(v.toPrecision(6))+0);
const mm=(v:number)=>`${fmt(v)} mm`;
/** A measured disagreement: 0 below 1e-12, else one significant digit (5.7e-16, not 7.10543e-15). */
const small=(v:number)=>Math.abs(v)<1e-12?'0':v.toExponential(1);
const cleanName=(name:string|null|undefined)=>name?.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,120)||'';
/** A direction with its sign fixed (first clear component positive), for grouping parallel lines. */
function canonical(d:readonly number[]):V{
 const u=unit(d);
 for(const c of u){if(Math.abs(c)>1e-9)return c<0?mul(u,-1):u;}
 return u;
}
const parallel=(a:readonly number[],b:readonly number[],tol=1e-6)=>len(cross(a,b))<=tol;
/** Any unit vector perpendicular to `d`. */
function perpendicular(d:V):V{
 const a:V=Math.abs(d[0])<0.9?[1,0,0]:[0,1,0];
 return unit(cross(d,a));
}

/** A rotation (rows of a 3×3 matrix with the columns u, v, w) as Euler angles for a node's transform. */
function frameTransform(origin:V,u:V,v:V,w:V):Transform{
 const m=[u[0],v[0],w[0],u[1],v[1],w[1],u[2],v[2],w[2]] as Parameters<typeof eulerFromMatrix>[0];
 return {position:[...origin] as Vec3,rotation:eulerFromMatrix(m),scale:[1,1,1]};
}
/** Moves a kernel solid built about the origin along +Z into the frame (u, v, w) at `origin`. */
function placeSolid(k:ExactKernel,solid:ExactSolid,origin:V,u:V,v:V,w:V):ExactSolid{
 // Rotation matrix R = [u v w] (columns) as an axis and an angle.
 const R=[[u[0],v[0],w[0]],[u[1],v[1],w[1]],[u[2],v[2],w[2]]];
 const trace=R[0][0]+R[1][1]+R[2][2],angle=Math.acos(Math.max(-1,Math.min(1,(trace-1)/2)));
 let placed=solid;
 if(angle>1e-12){
  let axis:V=[R[2][1]-R[1][2],R[0][2]-R[2][0],R[1][0]-R[0][1]];
  if(len(axis)<1e-9){
   // 180°: the axis is the column of R + I with the largest norm.
   const S=[[R[0][0]+1,R[0][1],R[0][2]],[R[1][0],R[1][1]+1,R[1][2]],[R[2][0],R[2][1],R[2][2]+1]];
   const cols=[0,1,2].map(c=>[S[0][c],S[1][c],S[2][c]] as V);
   axis=cols.reduce((best,c)=>len(c)>len(best)?c:best,cols[0]);
  }
  placed=k.rotate(solid,unit(axis),angle*180/Math.PI,[0,0,0]);
 }
 return len(origin)>0?k.translate(placed,origin):placed;
}

// ---------------------------------------------------------------- topology helpers

type Edge=ExactTopology['edges'][number];
/** Whether an edge is straight: a line, or a B-spline whose points all lie on its chord (kernels write some
 * lines of fillets and chamfers that way). */
function straight(e:Edge):boolean{
 if(e.curve==='line')return e.points.length>=2;
 if(e.curve!=='bspline'||e.points.length<2)return false;
 const a=e.points[0],b=e.points[e.points.length-1],d=sub(b,a),l=len(d);
 if(l<1e-12)return false;
 const u=mul(d,1/l);
 return e.points.every(p=>len(radial(p,a as V,u))<=1e-7*Math.max(1,l));
}

interface Topo {
 topology:ExactTopology;
 /** Edge indices per face. */
 faceEdges:number[][];
 span:number;
 tol:number;
}
function topo(k:ExactKernel,solid:ExactSolid):Topo{
 const topology=k.topology(solid),faceEdges=topology.faces.map(()=>[] as number[]);
 for(const e of topology.edges)for(const f of e.faces)faceEdges[f]?.push(e.index);
 const box=k.bbox(solid),span=Math.max(1,...[0,1,2].map(i=>box.max[i]-box.min[i]));
 return {topology,faceEdges,span,tol:1e-6*span+1e-7};
}
/** The points of a face's edges. */
const facePoints=(tp:Topo,face:number)=>tp.faceEdges[face].flatMap(e=>tp.topology.edges[e].points);
/** The extent of a face along a line (origin, unit direction). */
function extentAlong(tp:Topo,face:number,origin:V,dir:V):[number,number]{
 let lo=Infinity,hi=-Infinity;
 for(const p of facePoints(tp,face)){const s=dot(sub(p,origin),dir);lo=Math.min(lo,s);hi=Math.max(hi,s);}
 return [lo,hi];
}
/** The radial part of `p - origin` against the axis. */
const radial=(p:readonly number[],origin:V,dir:V)=>{const r=sub(p,origin);return sub(r,mul(dir,dot(r,dir)));};
/** Whether a face of revolution is concave (its material outside the axis): its normal points to the axis. */
function concave(face:ExactFaceInfo):boolean{
 if(!face.axis)return false;
 const o=face.axis.origin as V,d=unit(face.axis.direction);
 return dot(face.normal,radial(face.point,o,d))<0;
}
/** Whether the points of some faces go all the way round an axis (no gap above 40°). */
function closedAround(points:readonly (readonly number[])[],origin:V,dir:V):boolean{
 const e1=perpendicular(dir),e2=cross(dir,e1);
 const angles=points.map(p=>{const r=radial(p,origin,dir);return len(r)<1e-12?NaN:Math.atan2(dot(r,e2),dot(r,e1));}).filter(a=>!Number.isNaN(a)).sort((a,b)=>a-b);
 if(angles.length<3)return false;
 let gap=angles[0]+2*Math.PI-angles[angles.length-1];
 for(let i=1;i<angles.length;i++)gap=Math.max(gap,angles[i]-angles[i-1]);
 return gap<40*Math.PI/180;
}

// ---------------------------------------------------------------- holes

interface HoleSegment {kind:'cylinder'|'cone';faces:number[];
 /** Along the axis from the stack's line origin; radii at s0 and s1. */
 s0:number;s1:number;r0:number;r1:number}
interface Hole {
 faces:number[];
 /** The line: a point and the unit direction from the mouth into the material. */
 mouth:V;dir:V;
 /** Segments from the mouth inward: depth from the mouth to their far end, radius (cylinders), or radii (cones). */
 segments:{kind:'cylinder'|'cone';from:number;to:number;r0:number;r1:number}[];
 through:boolean;
 /** Total length from the mouth to the far end (the floor, or the other mouth). */
 length:number;
 /** Drill point at the bottom. */
 tip:boolean;
 /** Cylinders whose radius shrinks from the mouth inward (a 45° cone at an open end counted as a chamfer of
  * the rim, a mouth countersink cone, or a bottom drill point cone): rebuildable as parametric CrispCAD cutters. */
 plain:boolean;
 /** The cylinders a plain hole is cut with (without its rim chamfers, countersink or drill point). */
 core:Hole['segments'];
 /** 45° cones at open ends: chamfers of the rim, the size and where (the mouth, or the far end of a through hole). */
 rims:{at:'mouth'|'end';size:number}[];
 /** A mouth countersink cone (non-45° or not handled as a rim chamfer): outer radius, cone depth, included angle (deg). */
 countersink?:{radius:number;depth:number;angle:number};
 /** A conical drill point at the bottom of a blind bore: bore radius, cone height, included angle (deg), depth from mouth. */
 drillTip?:{radius:number;depth:number;angle:number;at:number};
}

/** The radius of the circle edge of a face at `s` along a line, if it has one there. */
function radiusAtEdge(tp:Topo,face:number,line:{origin:V;dir:V},s:number):number|undefined{
 for(const e of tp.faceEdges[face]){const edge=tp.topology.edges[e];if(edge.curve==='circle'&&edge.center&&edge.radius!==undefined&&Math.abs(dot(sub(edge.center,line.origin),line.dir)-s)<=tp.tol*10)return edge.radius;}
 return undefined;
}

/** Holes of a solid: coaxial stacks of concave, closed cylinders and cones with at least one open end. */
function findHoles(tp:Topo):Hole[]{
 const {topology,tol}=tp,faces=topology.faces;
 // Lines found so far; a face joins the line its axis lies on (parallel, and within the tolerance of it).
 const lines:{origin:V;dir:V;faces:number[]}[]=[];
 const lineOf=(f:ExactFaceInfo)=>{
  const dir=canonical(f.axis!.direction),o=f.axis!.origin as V;
  return {dir,o,found:lines.find(l=>parallel(l.dir,dir,1e-6)&&len(radial(o,l.origin,l.dir))<=tol*100)};
 };
 // A cone whose given point is its apex has no side to tell from: it belongs to the hole whose face it meets.
 const pending:ExactFaceInfo[]=[];
 for(const f of faces){
  if((f.surface!=='cylinder'&&f.surface!=='cone')||!f.axis)continue;
  if(f.surface==='cone'&&len(radial(f.point,f.axis.origin as V,unit(f.axis.direction)))<=tol*10){pending.push(f);continue;}
  if(!concave(f))continue;
  const {dir,o,found}=lineOf(f);
  if(found)found.faces.push(f.index);else lines.push({origin:sub(o,mul(dir,dot(o,dir))),dir,faces:[f.index]});
 }
 for(const f of pending){
  const line=lineOf(f).found;
  if(line&&tp.faceEdges[f.index].some(e=>topology.edges[e].faces.some(g=>line.faces.includes(g))))line.faces.push(f.index);
 }
 const holes:Hole[]=[];
 for(const line of lines){
  // Segments: faces of the same kind, radius and extent (a cylinder may come as two halves).
  const segs:HoleSegment[]=[];
  for(const fi of line.faces){
   const f=faces[fi];let [s0,s1]=extentAlong(tp,fi,line.origin,line.dir);
   // A cone that ends in a point (a drill point) has no edge there: its apex lies where the slope of the face,
   // read from its normal, takes the radius to zero, on the side of the face's own point.
   if(f.surface==='cone'&&s1-s0<=tol*10){
    const sc=s0,R=radiusAtEdge(tp,fi,line,sc),nr=len(radial(f.normal,[0,0,0],line.dir)),na=Math.abs(dot(f.normal,line.dir));
    if(R!==undefined&&na>1e-9){const sp=dot(sub(f.point,line.origin),line.dir),apex=sc+Math.sign(sp-sc||1)*R*nr/na;s0=Math.min(sc,apex);s1=Math.max(sc,apex);}
   }
   // Radii at both ends, from the circles bounding the face there (or edge points when a Boolean wrote a B-spline).
   const radiusAt=(s:number)=>{
    for(const e of tp.faceEdges[fi]){const edge=topology.edges[e];if(edge.curve==='circle'&&edge.center&&edge.radius!==undefined&&Math.abs(dot(sub(edge.center,line.origin),line.dir)-s)<=tol*10)return edge.radius;}
    if(f.surface==='cylinder')return f.radius!;
    let sum=0,count=0;
    for(const p of facePoints(tp,fi))if(Math.abs(dot(sub(p,line.origin),line.dir)-s)<=tol*10){sum+=len(radial(p,line.origin,line.dir));count++;}
    return count?sum/count:0;
   };
   const r0=f.surface==='cylinder'?f.radius!:radiusAt(s0),r1=f.surface==='cylinder'?f.radius!:radiusAt(s1);
   const same=segs.find(s=>s.kind===f.surface&&Math.abs(s.s0-s0)<=tol*10&&Math.abs(s.s1-s1)<=tol*10&&Math.abs(s.r0-r0)<=tol*10&&Math.abs(s.r1-r1)<=tol*10);
   if(same)same.faces.push(fi);else segs.push({kind:f.surface as 'cylinder'|'cone',faces:[fi],s0,s1,r0,r1});
  }
  // Each segment must go all the way round.
  const closed=segs.filter(s=>closedAround(s.faces.flatMap(f=>facePoints(tp,f)),line.origin,line.dir));
  closed.sort((a,b)=>a.s0-b.s0);
  // Stacks: segments that follow each other along the line.
  const stacks:HoleSegment[][]=[];
  for(const s of closed){
   const last=stacks[stacks.length-1];
   if(last&&Math.abs(last[last.length-1].s1-s.s0)<=tol*10)last.push(s);else stacks.push([s]);
  }
  for(const stack of stacks){
   const first=stack[0],last=stack[stack.length-1];
   // An end is closed by a flat floor (a disc whose edges all lie on this end's circle) or a drill point.
   const closedEnd=(seg:HoleSegment,s:number,r:number)=>{
    if(seg.kind==='cone'&&r<=tol*10)return 'tip';
    for(const fi of seg.faces)for(const e of tp.faceEdges[fi]){
     const edge=topology.edges[e];
     if(edge.curve!=='circle'||!edge.center||Math.abs(dot(sub(edge.center,line.origin),line.dir)-s)>tol*10)continue;
     for(const other of edge.faces){
      if(seg.faces.includes(other))continue;
      const g=faces[other];
      if(g.surface==='plane'&&parallel(g.normal,line.dir,1e-6)&&tp.faceEdges[other].every(x=>{const ex=topology.edges[x];return ex.curve==='circle'&&ex.center&&len(radial(ex.center,line.origin,line.dir))<=tol*10&&Math.abs(dot(sub(ex.center,line.origin),line.dir)-s)<=tol*10;}))return 'floor';
     }
    }
    return 'open';
   };
   const low=closedEnd(first,first.s0,first.r0),high=closedEnd(last,last.s1,last.r1);
   if(low!=='open'&&high!=='open')continue;
   // The mouth: the open end; of two open ends, the wider one (a counterbore's side), else the higher one.
   const atLow=low==='open'&&(high!=='open'?true:first.r0>last.r1+tol*10);
   const dir=atLow?line.dir:mul(line.dir,-1),sMouth=atLow?first.s0:last.s1;
   const mouth=add(line.origin,mul(line.dir,sMouth));
   const ordered=atLow?stack:[...stack].reverse();
   const segments=ordered.map(s=>atLow
    ?{kind:s.kind,from:s.s0-sMouth,to:s.s1-sMouth,r0:s.r0,r1:s.r1}
    :{kind:s.kind,from:sMouth-s.s1,to:sMouth-s.s0,r0:s.r1,r1:s.r0});
   const through=low==='open'&&high==='open',length=last.s1-first.s0;
   const tip=low==='tip'||high==='tip';
   // A 45° cone at an open end that narrows into a cylinder is a chamfer of the rim.
   const rims:Hole['rims']=[];let core=segments;
   const rim45=(c:typeof segments[number],into:typeof segments[number]|undefined,narrowing:'in'|'out')=>!!into&&c.kind==='cone'&&into.kind==='cylinder'&&Math.abs((narrowing==='in'?c.r0-c.r1:c.r1-c.r0)-(c.to-c.from))<=tol*100&&Math.abs((narrowing==='in'?c.r1:c.r0)-into.r0)<=tol*100&&c.to-c.from>tol*100;
   if(rim45(core[0],core[1],'in')){rims.push({at:'mouth',size:core[0].to-core[0].from});core=core.slice(1);}
   const lastSeg=core[core.length-1];
   if(through&&core.length>1&&rim45(lastSeg,core[core.length-2],'out')){rims.push({at:'end',size:lastSeg.to-lastSeg.from});core=core.slice(0,-1);}
   // A narrowing cone at the mouth (not stripped as a 45° rim chamfer) is a parametric countersink when its
   // virtual apex stays inside the hole (or the hole is through).
   let countersink:Hole['countersink'];
   if(core.length>=2&&core[0].kind==='cone'&&core[1].kind==='cylinder'&&core[0].r0>core[0].r1+tol*10&&core[0].r1>tol*10&&Math.abs(core[0].r1-core[1].r0)<=tol*100&&core[0].to-core[0].from>tol*10){
    const c=core[0],depth=c.to-c.from,zApex=c.r0*depth/(c.r0-c.r1);
    if(through||zApex<=length+tol*10){
     countersink={radius:c.r0,depth,angle:2*Math.atan2(c.r0-c.r1,depth)*180/Math.PI};
     core=core.slice(1);
    }
   }
   // A cone ending in a point at the bottom of a cylindrical bore is a parametric drill point.
   let drillTip:Hole['drillTip'];
   if(tip&&core.length>=2){
    const lastC=core[core.length-1],prev=core[core.length-2];
    if(lastC.kind==='cone'&&prev.kind==='cylinder'&&lastC.r1<=tol*10&&lastC.r0>tol*10&&Math.abs(lastC.r0-prev.r0)<=tol*100&&lastC.to-lastC.from>tol*10){
     const depth=lastC.to-lastC.from;
     drillTip={radius:lastC.r0,depth,angle:2*Math.atan2(lastC.r0,depth)*180/Math.PI,at:lastC.from};
     core=core.slice(0,-1);
    }
   }
   const plain=(!tip||!!drillTip)&&core.length>0&&core.every(s=>s.kind==='cylinder')&&core.every((s,i)=>i===0||s.r0<core[i-1].r0-tol*10);
   holes.push({faces:stack.flatMap(s=>s.faces),mouth,dir,segments,through,length,tip,plain,core,rims,...(countersink?{countersink}:{}),...(drillTip?{drillTip}:{})});
  }
 }
 return holes;
}

/** The volume a hole takes, as a solid (cylinders and cones over its segments, exactly). */
function holeFill(k:ExactKernel,h:Hole):ExactSolid{
 const u=perpendicular(h.dir),v=cross(h.dir,u);
 const parts=h.segments.map(s=>{
  const height=s.to-s.from;
  const base=s.kind==='cylinder'?k.cylinder(s.r0,height):k.cone(Math.max(s.r0,0),Math.max(s.r1,0),height);
  // Kernel primitives are centred on the origin along Z.
  return placeSolid(k,base,add(h.mouth,mul(h.dir,(s.from+s.to)/2)),u,v,h.dir);
 });
 return parts.length>1?k.union(parts[0],...parts.slice(1)):parts[0];
}
/** The cutters CrispCAD rebuilds a plain hole with: from ENTRY before the mouth to each segment's end (past the
 * far mouth by ENTRY for the last segment of a through hole). */
function holeCutterSpans(h:Hole):{radius:number;length:number}[]{
 // The last cylinder of a through hole reaches past the far mouth (past its rim chamfer, too).
 return h.core.map((s,i)=>({radius:s.r0,length:ENTRY+(h.through&&i===h.core.length-1?h.length+ENTRY:s.to)}));
}
function holeCutters(k:ExactKernel,h:Hole):ExactSolid{
 const u=perpendicular(h.dir),v=cross(h.dir,u);
 const parts=holeCutterSpans(h).map(c=>placeSolid(k,k.cylinder(c.radius,c.length),add(h.mouth,mul(h.dir,c.length/2-ENTRY)),u,v,h.dir));
 if(h.countersink){
  const zApex=h.countersink.radius/Math.tan(h.countersink.angle*Math.PI/360);
  parts.push(placeSolid(k,k.cone(h.countersink.radius,0,zApex),add(h.mouth,mul(h.dir,zApex/2)),u,v,h.dir));
  parts.push(placeSolid(k,k.cylinder(h.countersink.radius,ENTRY),add(h.mouth,mul(h.dir,-ENTRY/2)),u,v,h.dir));
 }
 if(h.drillTip){
  parts.push(placeSolid(k,k.cone(h.drillTip.radius,0,h.drillTip.depth),add(h.mouth,mul(h.dir,h.drillTip.at+h.drillTip.depth/2)),u,v,h.dir));
 }
 return parts.length>1?k.union(parts[0],...parts.slice(1)):parts[0];
}
/** The imported cutter of a hole CrispCAD cannot rebuild (cones, undercuts): its exact volume, reaching ENTRY
 * past each open end. */
function holeImportedCutter(k:ExactKernel,h:Hole):ExactSolid{
 const u=perpendicular(h.dir),v=cross(h.dir,u),fill=holeFill(k,h);
 // Outside the material only: a cone's mouth is wider than the hole just inside it.
 const r=h.segments[0].r0,entry=placeSolid(k,k.cylinder(r,ENTRY),add(h.mouth,mul(h.dir,-ENTRY/2)),u,v,h.dir);
 let cutter=k.union(fill,entry);
 if(h.through){const end=h.segments[h.segments.length-1];cutter=k.union(cutter,placeSolid(k,k.cylinder(end.r1,ENTRY),add(h.mouth,mul(h.dir,h.length+ENTRY/2)),u,v,h.dir));}
 return cutter;
}
/** A hole's signature: holes with the same one share their parameters. */
const holeKey=(h:Hole)=>`${h.through?'T':'B'}|${h.tip?'P':''}|${h.segments.map(s=>`${s.kind[1]}${s.r0.toFixed(4)}/${s.r1.toFixed(4)}@${s.from.toFixed(4)}-${s.to.toFixed(4)}`).join(';')}${h.through?`|${h.length.toFixed(4)}`:''}`;

// ---------------------------------------------------------------- fillets and chamfers on straight edges

interface Blend {
 kind:'fillet'|'chamfer';
 face:number;
 /** The size: fillet radius, or chamfer distance on both faces. */
 size:number;
 /** The other chamfer distance, when it differs. */
 size2?:number;
 /** Outward normal of the face on which `size` is measured when `size2` differs. */
 measuredNormal?:V;
 /** The sharp edge: a point on it, its direction, and its extent along it. */
 corner:V;dir:V;s0:number;s1:number;
 /** Material added (convex edge filled) or removed (concave edge). */
 convex:boolean;
 /** The fill: the cross-section's points (the corner, the two ends of the blend) and the arc's middle. */
 points:[V,V,V];arcMiddle?:V;
}

/** The two flat faces a blend face runs between: the faces across its two longest straight edges. */
function blendNeighbours(tp:Topo,face:number,dir:V):[number,number]|undefined{
 const {topology}=tp;
 const lines=tp.faceEdges[face].map(e=>topology.edges[e]).filter(e=>straight(e)&&parallel(unit(sub(e.points[e.points.length-1],e.points[0])),dir,1e-6));
 const others=new Set<number>();
 for(const e of lines)for(const f of e.faces)if(f!==face)others.add(f);
 const list=[...others];
 if(list.length!==2)return undefined;
 if(!list.every(f=>topology.faces[f].surface==='plane'))return undefined;
 return [list[0],list[1]];
}
/** Where two planes (point, normal) meet: a point on the line nearest to `near`. */
function planesMeet(p1:V,n1:V,p2:V,n2:V,near:V):V|undefined{
 const d=cross(n1,n2);if(len(d)<1e-9)return undefined;
 // Solve for the point x on both planes that is nearest to `near`: x = near + a n1 + b n2.
 const h1=dot(n1,sub(p1,near)),h2=dot(n2,sub(p2,near)),c=dot(n1,n2),den=1-c*c;
 const a=(h1-c*h2)/den,b=(h2-c*h1)/den;
 return add(near,add(mul(n1,a),mul(n2,b)));
}
/** Fillet and chamfer faces: a cylinder between two flat faces it touches, or a flat face between two flat faces
 * that it meets at an angle, both along a straight edge. */
function findBlend(tp:Topo,face:number):Blend|undefined{
 const f=tp.topology.faces[face],tol=tp.tol*10;
 if(f.surface==='cylinder'&&f.axis&&f.radius){
  const dir=unit(f.axis.direction),o=f.axis.origin as V,r=f.radius;
  const pair=blendNeighbours(tp,face,dir);if(!pair)return undefined;
  const [a,b]=pair.map(i=>tp.topology.faces[i]);
  // Tangent to both: the axis lies r from each plane.
  const da=dot(sub(o,a.point),a.normal),db=dot(sub(o,b.point),b.normal);
  if(Math.abs(Math.abs(da)-r)>tol||Math.abs(Math.abs(db)-r)>tol)return undefined;
  if(!parallel(cross(a.normal,b.normal),dir,1e-4)&&len(cross(a.normal,b.normal))>1e-9)return undefined;
  const corner=planesMeet(a.point as V,a.normal as V,b.point as V,b.normal as V,o);if(!corner)return undefined;
  const ta=sub(o,mul(a.normal as V,da)),tb=sub(o,mul(b.normal as V,db));
  if(len(radial(corner,o,dir))<1e-9)return undefined;
  const middle=add(o,mul(unit(radial(corner,o,dir)),r));
  const [s0,s1]=extentAlong(tp,face,o,dir);
  // Everything in the plane across the axis through o; s0 and s1 are measured from there.
  const flat=(q:V)=>sub(q,mul(dir,dot(sub(q,o),dir)));
  const c=flat(corner);
  return {kind:'fillet',face,size:r,corner:c,dir,s0,s1,convex:!concave(f),points:[c,flat(ta),flat(tb)],arcMiddle:flat(middle)};
 }
 if(f.surface==='plane'){
  // A chamfer: its straight edges run parallel in pairs; the two longest parallel ones border the faces it bevels.
  const edges=tp.faceEdges[face].map(e=>tp.topology.edges[e]).filter(straight);
  if(edges.length!==4)return undefined;
  const longest=[...edges].sort((x,y)=>y.length-x.length);
  const dir=unit(sub(longest[0].points[longest[0].points.length-1],longest[0].points[0]));
  const pair=blendNeighbours(tp,face,dir);if(!pair)return undefined;
  const [a,b]=pair.map(i=>tp.topology.faces[i]);
  if(parallel(a.normal,f.normal,1e-6)||parallel(b.normal,f.normal,1e-6))return undefined;
  const o=longest[0].points[0] as V;
  const corner=planesMeet(a.point as V,a.normal as V,b.point as V,b.normal as V,o);if(!corner)return undefined;
  // The chamfer's edges on each neighbour: points of the edge it shares with that face.
  const on=(g:number)=>{const e=edges.find(x=>x.faces.includes(g)&&parallel(unit(sub(x.points[x.points.length-1],x.points[0])),dir,1e-6));return e?e.points[0] as V:undefined;};
  const ea=on(pair[0]),eb=on(pair[1]);if(!ea||!eb)return undefined;
  const flat=(p:V)=>sub(p,mul(dir,dot(sub(p,o),dir)));
  const c=flat(corner),pa=flat(ea),pb=flat(eb);
  const da=len(sub(pa,c)),db=len(sub(pb,c));
  // Convex when the chamfer's normal points away from the sharp corner.
  const convex=dot(f.normal,sub(c,pa))>0;
  const [s0,s1]=extentAlong(tp,face,o,dir);
  const asym=Math.abs(da-db)>tol;
  return {kind:'chamfer',face,size:Math.min(da,db),...(asym?{size2:Math.max(da,db),measuredNormal:unit((da<=db?a.normal:b.normal) as V)}:{}),corner:c,dir,s0,s1,convex,points:[c,pa,pb]};
 }
 return undefined;
}
/** The fill of a blend: the cross-section (corner, both ends, arc) along the edge over the blend's extent. */
function blendFill(k:ExactKernel,b:Blend):ExactSolid{
 const origin=b.points[0],e3=b.dir;
 // Wound counter-clockwise about e3 for the kernel: from the corner to the end that makes it so.
 const turn=dot(cross(sub(b.points[1],origin),sub(b.points[2],origin)),e3);
 const [first,second]=turn>=0?[b.points[1],b.points[2]]:[b.points[2],b.points[1]];
 const e1=unit(sub(first,origin)),e2=unit(cross(e3,e1));
 const to2=(p:V):P2=>[dot(sub(p,origin),e1),dot(sub(p,origin),e2)];
 const p1=to2(first),p2=to2(second);
 const segments=b.arcMiddle?[{kind:'line' as const,to:p1},{kind:'arc' as const,via:to2(b.arcMiddle),to:p2},{kind:'line' as const,to:[0,0] as P2}]:[{kind:'line' as const,to:p1},{kind:'line' as const,to:p2},{kind:'line' as const,to:[0,0] as P2}];
 const profile=k.profile.path([0,0],segments);
 // Extruded from z = 0 along e3: it starts at the blend's lower end.
 return placeSolid(k,k.extrude(profile,b.s1-b.s0),add(origin,mul(e3,b.s0)),e1,e2,e3);
}

// ---------------------------------------------------------------- 2D outlines of slab sections

type Loop={kind:'circle';center:P2;radius:number}|{kind:'outline';points:P2[];bulges:number[]};
interface Island {outer:Loop;inner:Loop[]}

const near2=(a:P2,b:P2,tol:number)=>Math.hypot(a[0]-b[0],a[1]-b[1])<=tol;
function loopArea(l:Loop):number{
 if(l.kind==='circle')return Math.PI*l.radius*l.radius;
 let area=0;const n=l.points.length;
 for(let i=0;i<n;i++){
  const a=l.points[i],b=l.points[(i+1)%n],bulge=l.bulges[i]??0;
  area+=(a[0]*b[1]-b[0]*a[1])/2;
  if(bulge){const chord=Math.hypot(b[0]-a[0],b[1]-a[1]),sweep=4*Math.atan(Math.abs(bulge)),r=chord/(2*Math.sin(sweep/2));area+=Math.sign(bulge)*r*r/2*(sweep-Math.sin(sweep));}
 }
 return area;
}
/** The loop wound counter-clockwise and starting at its lowest-leftmost corner, for comparing. */
function normalLoop(l:Loop):Loop{
 if(l.kind==='circle')return l;
 let points=l.points,bulges=l.bulges;
 if(loopArea(l)<0){
  // Reversed: point order reversed, each segment's bulge negated and moved to its new start.
  const n=points.length;
  points=[...points].reverse();
  bulges=points.map((_,i)=>-(l.bulges[(n-2-i+n)%n]??0));
 }
 let start=0;
 points.forEach((p,i)=>{const q=points[start];if(p[0]<q[0]-1e-7||Math.abs(p[0]-q[0])<=1e-7&&p[1]<q[1])start=i;});
 return {kind:'outline',points:[...points.slice(start),...points.slice(0,start)],bulges:[...bulges.slice(start),...bulges.slice(0,start)]};
}
function sameLoop(a:Loop,b:Loop,tol:number):boolean{
 if(a.kind!==b.kind)return false;
 if(a.kind==='circle'&&b.kind==='circle')return near2(a.center,b.center,tol)&&Math.abs(a.radius-b.radius)<=tol;
 if(a.kind!=='outline'||b.kind!=='outline'||a.points.length!==b.points.length)return false;
 return a.points.every((p,i)=>near2(p,b.points[i],tol)&&Math.abs((a.bulges[i]??0)-(b.bulges[i]??0))<=1e-6);
}
/** Points along a loop (arcs in short steps), for inside tests. */
function loopPolygon(l:Loop):P2[]{
 if(l.kind==='circle')return Array.from({length:64},(_,i)=>[l.center[0]+l.radius*Math.cos(i*Math.PI/32),l.center[1]+l.radius*Math.sin(i*Math.PI/32)] as P2);
 const out:P2[]=[],n=l.points.length;
 for(let i=0;i<n;i++){
  const a=l.points[i],b=l.points[(i+1)%n],bulge=l.bulges[i]??0;out.push(a);
  if(!bulge)continue;
  const sweep=4*Math.atan(bulge),chord=Math.hypot(b[0]-a[0],b[1]-a[1]),r=chord/(2*Math.sin(Math.abs(sweep)/2));
  const mid:P2=[(a[0]+b[0])/2,(a[1]+b[1])/2],nx=-(b[1]-a[1])/chord,ny=(b[0]-a[0])/chord;
  const off=r*Math.cos(Math.abs(sweep)/2)*Math.sign(sweep),c:P2=[mid[0]+nx*off,mid[1]+ny*off];
  const start=Math.atan2(a[1]-c[1],a[0]-c[0]);
  for(let j=1;j<16;j++){const ang=start+sweep*j/16;out.push([c[0]+r*Math.cos(ang),c[1]+r*Math.sin(ang)]);}
 }
 return out;
}
function insidePolygon(p:P2,poly:readonly P2[]):boolean{
 let inside=false;
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){
  const a=poly[i],b=poly[j];
  if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
 }
 return inside;
}
/** A point just inside a loop (counter-clockwise: to the left of its first long straight side). */
function pointInside(l:Loop,tol:number):P2{
 if(l.kind==='circle')return [...l.center] as P2;
 const poly=loopPolygon(normalLoop(l));
 let best=0,bestLength=-1;
 for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],d=Math.hypot(b[0]-a[0],b[1]-a[1]);if(d>bestLength){bestLength=d;best=i;}}
 const a=poly[best],b=poly[(best+1)%poly.length],d=bestLength,step=Math.max(tol*100,Math.min(d*0.01,0.01));
 return [(a[0]+b[0])/2-(b[1]-a[1])/d*step,(a[1]+b[1])/2+(b[0]-a[0])/d*step];
}
const inLoop=(p:P2,l:Loop)=>l.kind==='circle'?Math.hypot(p[0]-l.center[0],p[1]-l.center[1])<l.radius:insidePolygon(p,loopPolygon(l));
/** Whether a point of the section is material. */
const material=(p:P2,islands:readonly Island[])=>islands.some(i=>inLoop(p,i.outer)&&!i.inner.some(h=>inLoop(p,h)));

/** Chained 2D closed loops of a single flat face in `(u, v)` coordinates. */
function faceLoops(tp:Topo,faceIndex:number,u:V,v:V,tol:number):Loop[]{
 const {topology}=tp;
 const to2=(p:readonly number[]):P2=>[dot(p,u),dot(p,v)];
 type Seg={a:P2;b:P2;bulge:number};
 const segs:Seg[]=[],loops:Loop[]=[];
 for(const ei of tp.faceEdges[faceIndex]){
  const e=topology.edges[ei],pts=e.points;
  if(e.curve==='circle'&&e.center&&e.radius!==undefined){
   if(e.closed){loops.push({kind:'circle',center:to2(e.center),radius:e.radius});continue;}
   const c=to2(e.center),a=to2(pts[0]),b=to2(pts[pts.length-1]),m=to2(pts[Math.floor(pts.length/2)]);
   const ang=(p:P2)=>Math.atan2(p[1]-c[1],p[0]-c[0]),norm=(x:number)=>((x%(2*Math.PI))+2*Math.PI)%(2*Math.PI);
   const ccw=norm(ang(b)-ang(a)),mid=norm(ang(m)-ang(a));
   const sweep=mid<ccw?ccw:-(2*Math.PI-ccw);
   segs.push({a,b,bulge:Math.tan(sweep/4)});
  }else if(straight(e)){segs.push({a:to2(pts[0]),b:to2(pts[pts.length-1]),bulge:0});}
  else throw new Error(t`its section holds a ${e.curve} curve, which an outline cannot hold`);
 }
 const used=new Set<number>();
 for(let s=0;s<segs.length;s++){
  if(used.has(s))continue;
  used.add(s);
  const points:P2[]=[segs[s].a],bulges:number[]=[segs[s].bulge];let end=segs[s].b;
  for(let guard=0;guard<segs.length&&!near2(end,points[0],tol*100);guard++){
   let next=-1,reversed=false;
   for(let j=0;j<segs.length&&next<0;j++){if(used.has(j))continue;if(near2(segs[j].a,end,tol*100)){next=j;}else if(near2(segs[j].b,end,tol*100)){next=j;reversed=true;}}
   if(next<0)throw new Error(t('its section does not close'));
   used.add(next);
   const seg=segs[next];points.push(reversed?seg.b:seg.a);bulges.push(reversed?-seg.bulge:seg.bulge);end=reversed?seg.a:seg.b;
  }
  if(!near2(end,points[0],tol*100))throw new Error(t('its section does not close'));
  loops.push(normalLoop({kind:'outline',points,bulges}));
 }
 return loops;
}
/** Extrudes a 2D loop in `(u, v, d)` from height `from` by `distance` along `+d`, as a kernel solid. */
function extrudeLoop(k:ExactKernel,loop:Loop,frame:{d:V;u:V;v:V},from:number,distance:number):ExactSolid{
 let profile;
 if(loop.kind==='circle'){
  profile=k.profile.translate(k.profile.circle(loop.radius),loop.center);
 }else{
  const norm=normalLoop(loop) as Extract<Loop,{kind:'outline'}>,pts=norm.points,n=pts.length;
  const segs:({kind:'line';to:P2}|{kind:'arc';via:P2;to:P2})[]=[];
  for(let i=0;i<n;i++){
   const a=pts[i],b=pts[(i+1)%n],bulge=norm.bulges[i]??0;
   if(!bulge){segs.push({kind:'line',to:b});continue;}
   const sweep=4*Math.atan(bulge),chord=Math.hypot(b[0]-a[0],b[1]-a[1]),r=chord/(2*Math.sin(Math.abs(sweep)/2));
   const mid:P2=[(a[0]+b[0])/2,(a[1]+b[1])/2],nx=-(b[1]-a[1])/chord,ny=(b[0]-a[0])/chord;
   const off=r*Math.cos(Math.abs(sweep)/2)*Math.sign(sweep),c:P2=[mid[0]+nx*off,mid[1]+ny*off];
   const ang=Math.atan2(a[1]-c[1],a[0]-c[0])+sweep/2;
   segs.push({kind:'arc',via:[c[0]+r*Math.cos(ang),c[1]+r*Math.sin(ang)],to:b});
  }
  profile=k.profile.path(pts[0],segs);
 }
 return placeSolid(k,k.extrude(profile,distance),mul(frame.d,from),frame.u,frame.v,frame.d);
}
interface SideFeature {
 kind:'boss'|'pocket';
 frame:{d:V;u:V;v:V};
 loop:Loop;
 /** Height along frame.d where the boss starts (base face) or where the pocket opens (mouth face). */
 from:number;
 /** Height of the boss along +d, or depth of the pocket along -d. */
 distance:number;
}
/** Finds and removes bosses and pockets along directions perpendicular to `primaryDir`, keeping each only when
 * the exact kernel confirms that adding/cutting it back reproduces the solid identically. */
function findSideFeatures(k:ExactKernel,solid:ExactSolid,primaryDir:V):{base:ExactSolid;features:SideFeature[]}{
 let current=solid;
 const found:SideFeature[]=[];
 for(let pass=0;pass<12;pass++){
  const tp=topo(k,current),{topology,tol}=tp;
  const vol=k.volume(current);
  let matched=false;
  for(const f of topology.faces){
   if(f.surface!=='plane'||Math.abs(dot(f.normal,primaryDir))>1e-6)continue;
   const n=unit(f.normal as V),hFace=dot(f.point,n);
   const adj=new Set<number>();
   for(const ei of tp.faceEdges[f.index])for(const g of topology.edges[ei].faces)if(g!==f.index)adj.add(g);
   if(!adj.size)continue;
   const walls=[...adj];
   const allWalls=walls.every(gi=>{
    const g=topology.faces[gi];
    if(g.surface==='plane')return Math.abs(dot(g.normal,n))<1e-6;
    if(g.surface==='cylinder'&&g.axis)return parallel(g.axis.direction,n,1e-6);
    return false;
   });
   if(!allWalls)continue;
   const extents=walls.map(gi=>extentAlong(tp,gi,[0,0,0],n));
   const isPocket=extents.every(([lo,hi])=>lo>=hFace-tol*10&&hi>hFace+tol*10);
   const isBoss=!isPocket&&extents.every(([lo,hi])=>hi<=hFace+tol*10&&lo<hFace-tol*10);
   if(!isPocket&&!isBoss)continue;
   const {u,v}=frameFor(tp,n);
   let loops:Loop[];
   try{loops=faceLoops(tp,f.index,u,v,tol);}catch{continue;}
   if(loops.length!==1)continue;
   const loop=loops[0];
   if(isPocket){
    const hMouth=Math.min(...extents.map(([,hi])=>hi)),depth=hMouth-hFace;
    if(!(depth>tol*10))continue;
    try{
     const fill=extrudeLoop(k,loop,{d:n,u,v},hFace,depth);
     const cutter=extrudeLoop(k,loop,{d:n,u,v},hFace,depth+ENTRY);
     const next=k.union(current,fill);
     if(!compareSolids(k,k.subtract(next,cutter),current).same)continue;
     current=next;
     found.push({kind:'pocket',frame:{d:n,u,v},loop,from:hMouth,distance:depth});
     matched=true;break;
    }catch(error){if(isFatal(error))throw error;continue;}
   }else{
    const hBase=Math.max(...extents.map(([lo])=>lo)),height=hFace-hBase;
    if(!(height>tol*10))continue;
    // Must protrude from a face, not span the entire body along n.
    let minSolid=Infinity;
    for(const e of topology.edges)for(const p of e.points)minSolid=Math.min(minSolid,dot(p,n));
    if(hBase<=minSolid+tol*10)continue;
    try{
     const boss=extrudeLoop(k,loop,{d:n,u,v},hBase,height);
     if(k.volume(boss)>=0.5*vol)continue;
     const peel=extrudeLoop(k,loop,{d:n,u,v},hBase,height+ENTRY);
     const next=k.subtract(current,peel);
     if(!compareSolids(k,k.union(next,boss),current).same)continue;
     current=next;
     found.push({kind:'boss',frame:{d:n,u,v},loop,from:hBase,distance:height});
     matched=true;break;
    }catch(error){if(isFatal(error))throw error;continue;}
   }
  }
  if(!matched)break;
 }
 return {base:current,features:found};
}

/** The section of a solid at height `h` along d, as islands in (u, v) coordinates. Throws a reason when the
 * section has curves CrispCAD outlines cannot hold. */
function section(k:ExactKernel,solid:ExactSolid,d:V,u:V,v:V,h:number,tol:number):Island[]{
 const [,below]=k.splitByPlane(solid,d,h);
 const tp=topo(k,below),{topology}=tp;
 const islands:Island[]=[];
 for(const f of topology.faces){
  if(f.surface!=='plane'||dot(f.normal,d)<1-1e-9||Math.abs(dot(f.point,d)-h)>tol*10)continue;
  const loops=faceLoops(tp,f.index,u,v,tol);
  if(!loops.length)continue;
  // The outside boundary is the loop of the largest area; the others are holes in it.
  loops.sort((a,b)=>Math.abs(loopArea(b))-Math.abs(loopArea(a)));
  islands.push({outer:loops[0],inner:loops.slice(1)});
 }
 return islands;
}

// ---------------------------------------------------------------- the prismatic part

interface Prism {
 d:V;u:V;v:V;
 levels:number[];
 slabs:Island[][];
}
type FaceRole='cap'|'wall'|'blend'|'other';
/** What each face is for a direction: a flat cap across it, a wall along it, a blend, or something else. */
function faceRoles(tp:Topo,d:V,holeFaces:ReadonlySet<number>):FaceRole[]{
 return tp.topology.faces.map(f=>{
  if(holeFaces.has(f.index))return 'wall';
  if(f.surface==='plane'){
   if(parallel(f.normal,d,1e-7))return 'cap';
   if(Math.abs(dot(f.normal,d))<1e-7)return 'wall';
   return 'blend';
  }
  if((f.surface==='cylinder'||f.surface==='extrusion')&&f.axis&&parallel(f.axis.direction,d,1e-7))return 'wall';
  if(f.surface==='cylinder')return 'blend';
  return 'other';
 });
}
/** Candidate directions: the normals of flat faces, the axes of cylinders; the one whose part needs the fewest
 * blends filled and the fewest slabs comes first. */
function directions(tp:Topo):V[]{
 const out:V[]=[];
 const consider=(d:readonly number[])=>{const c=canonical(d);if(!out.some(o=>parallel(o,c,1e-7)))out.push(c);};
 for(const f of tp.topology.faces){if(f.surface==='plane')consider(f.normal);}
 for(const f of tp.topology.faces){if(f.surface==='cylinder'&&f.axis)consider(f.axis.direction);}
 return out.slice(0,24);
}
function levelsOf(tp:Topo,d:V,roles:FaceRole[]):number[]{
 const hs:number[]=[];
 tp.topology.faces.forEach((f,i)=>{if(roles[i]==='cap'){const h=dot(f.point,d);if(!hs.some(x=>Math.abs(x-h)<=tp.tol*10))hs.push(h);}});
 return hs.sort((a,b)=>a-b);
}
/** The frame of the sketches: d as the extrusion direction, u and v world axes where d is one, else u along the
 * largest wall. */
function frameFor(tp:Topo,d:V):{u:V;v:V}{
 const axes:V[]=[[1,0,0],[0,1,0],[0,0,1]];
 const i=axes.findIndex(a=>parallel(a,d,1e-9));
 if(i>=0){const u=axes[(i+1)%3];return {u,v:cross(d,u)};}
 let best:ExactFaceInfo|undefined;
 for(const f of tp.topology.faces)if(f.surface==='plane'&&Math.abs(dot(f.normal,d))<1e-7&&(!best||f.area>best.area))best=f;
 const u=best?unit(cross(best.normal as V,d)):perpendicular(d);
 return {u,v:cross(d,u)};
}

// ---------------------------------------------------------------- the rebuilt part as CrispCAD nodes

interface Build {
 nodes:Record<string,SolidNode>;
 sketches:Record<string,PlanarSketch>;
 parameters:Record<string,{expression:string;unit:'mm'|'deg'}>;
 bindings:ParameterBinding[];
 used:Set<string>;
 /** Shared unit cone sketches for drill points and countersinks (created on demand). */
 drillTipSketch?:string;
 countersinkSketch?:string;
}
function parameterName(build:Build,wanted:string):string{
 let name=wanted.slice(0,36);for(let i=2;build.used.has(name);i++)name=`${wanted.slice(0,32)}_${i}`;
 build.used.add(name);return name;
}
function addParameter(build:Build,wanted:string,value:number):string{
 const name=parameterName(build,wanted);build.parameters[name]={expression:mm(value),unit:'mm'};return name;
}
function addAngleParameter(build:Build,wanted:string,degrees:number):string{
 const rounded=Math.abs(degrees-Math.round(degrees*10)/10)<1e-3?Math.round(degrees*10)/10:degrees;
 const name=parameterName(build,wanted);build.parameters[name]={expression:`${fmt(rounded)} deg`,unit:'deg'};return name;
}
function sketchOf(loops:readonly Loop[],flip:boolean):PlanarSketch['profile']{
 const one=(l:Loop)=>{
  if(l.kind==='circle')return {kind:'circle' as const,id:newId(),center:[l.center[0],flip?-l.center[1]:l.center[1]] as [number,number],radius:l.radius,segments:64};
  const points=l.points.map(p=>[p[0],flip?-p[1]:p[1]] as [number,number]),bulges=l.bulges.map(b=>flip?-b:b);
  const loop=normalLoop({kind:'outline',points,bulges}) as Extract<Loop,{kind:'outline'}>;
  return {kind:'outline' as const,id:newId(),points:loop.points.map(p=>[p[0],p[1]] as [number,number]),bulges:[...loop.bulges]};
 };
 if(loops.length===1)return one(loops[0]) as PlanarSketch['profile'];
 return {kind:'region',id:newId(),loops:loops.map(one)} as PlanarSketch['profile'];
}
/** An extrusion of loops in the frame (u, v, d) at height `from`, along +d (or -d when `down`), by `distance`. */
function extrusion(build:Build,name:string,color:string,loops:readonly Loop[],frame:{d:V;u:V;v:V},from:number,distance:FeatureScalar,down=false):string{
 const sketchId=newId(),id=newId(),{d,u,v}=frame;
 const profile=sketchOf(loops,down);
 build.sketches[sketchId]={version:1,id:sketchId,name,plane:'XY',profile};
 const w=down?mul(d,-1):d,v2=down?mul(v,-1):v;
 build.nodes[id]={id,name,color,transform:frameTransform(mul(d,from),u,v2,w),kind:'extrusion',featureVersion:1,sketchId,distance,symmetric:false} as SolidNode;
 return id;
}
function boolean(build:Build,name:string,color:string,operation:'union'|'subtract',inputs:string[]):string{
 if(inputs.length===1)return inputs[0];
 const id=newId();
 build.nodes[id]={id,name,color,transform:identityTransform(),kind:'boolean',operation,inputs} as SolidNode;
 return id;
}
/** A circle cutter along a hole's line: from ENTRY before the mouth, `distance` long. */
function holeCutterNode(build:Build,name:string,color:string,h:Hole,radius:string,distance:FeatureScalar):string{
 const sketchId=newId(),id=newId(),u=perpendicular(h.dir),v=cross(h.dir,u);
 build.sketches[sketchId]={version:1,id:sketchId,name,plane:'XY',profile:{kind:'circle',id:newId(),radius,segments:64}};
 build.nodes[id]={id,name,color,transform:frameTransform(sub(h.mouth,mul(h.dir,ENTRY)),u,v,h.dir),kind:'extrusion',featureVersion:1,sketchId,distance,symmetric:false} as SolidNode;
 return id;
}
/** A parametric conical revolution cutter (drill point or countersink) along a hole's line: unit cone in XZ
 * scaled by radius and cone height via parameter bindings, optionally positioned along the bore depth. */
function coneCutterNode(build:Build,name:string,color:string,h:Hole,kind:'tip'|'countersink',origin:V,radius:number,coneHeight:number,diameterParam:string,angleParam:string,depthParam?:string):string{
 const overlap=kind==='tip'?-0.02:-0.1;
 let sketchId=kind==='tip'?build.drillTipSketch:build.countersinkSketch;
 if(!sketchId){
  sketchId=newId();
  build.sketches[sketchId]={version:1,id:sketchId,name:kind==='tip'?t('Drill point cone'):t('Countersink cone'),plane:'XZ',profile:{kind:'outline',id:newId(),points:[[0,overlap],[1,overlap],[1,0],[0,1]],bulges:[0,0,0,0]}};
  if(kind==='tip')build.drillTipSketch=sketchId;else build.countersinkSketch=sketchId;
 }
 const id=newId(),u=perpendicular(h.dir),v=cross(h.dir,u);
 const transform:Transform={...frameTransform(origin,u,v,h.dir),scale:[radius,radius,coneHeight]};
 build.nodes[id]={id,name,color,transform,kind:'revolution',featureVersion:1,sketchId,angle:360,axisOffset:0} as SolidNode;
 const rExpr=`(${diameterParam} / 2) / (1 mm)`;
 const hExpr=`(${diameterParam} / (2 * tan(${angleParam} / 2))) / (1 mm)`;
 build.bindings.push({nodeId:id,property:'scaleX',expression:rExpr},{nodeId:id,property:'scaleY',expression:rExpr},{nodeId:id,property:'scaleZ',expression:hExpr});
 if(depthParam){
  (['positionX','positionY','positionZ'] as const).forEach((property,a)=>{
   if(Math.abs(h.dir[a])>1e-12)build.bindings.push({nodeId:id,property,expression:`${mm(h.mouth[a])} + ${fmt(h.dir[a])} * ${depthParam}`});
  });
 }
 return id;
}

// ---------------------------------------------------------------- one body

interface BodyResult {
 root:string;
 nodes:Record<string,SolidNode>;
 sketches:Record<string,PlanarSketch>;
 parameters:Record<string,{expression:string;unit:'mm'|'deg'}>;
 bindings:ParameterBinding[];
 features:StepFeatureOutcome[];
 body:StepFeatureBody;
 exactFeatures:string[];
}

/** Describes a loop for the report: "rectangle 40 × 20 mm", "circle Ø10 mm", "outline of 6 sides and 2 arcs". */
function describeLoop(l:Loop):string{
 if(l.kind==='circle')return t`circle Ø${fmt(l.radius*2)} mm`;
 const n=l.points.length,arcs=l.bulges.filter(b=>Math.abs(b)>1e-12).length;
 if(n===4&&!arcs){
  const s=l.points.map((p,i)=>{const q=l.points[(i+1)%4];return [q[0]-p[0],q[1]-p[1]] as P2;});
  const right=s.every((a,i)=>{const b=s[(i+1)%4];return Math.abs(a[0]*b[0]+a[1]*b[1])<=1e-6*Math.hypot(...a)*Math.hypot(...b);});
  if(right)return t`rectangle ${fmt(Math.hypot(...s[0]))} × ${fmt(Math.hypot(...s[1]))} mm`;
 }
 return arcs?t`outline of ${n-arcs} straight sides and ${arcs} arcs`:t`outline of ${n} sides`;
}
function cornerRadii(l:Loop):number[]{
 if(l.kind!=='outline')return [];
 const radii:number[]=[];
 l.points.forEach((a,i)=>{const b=l.points[(i+1)%l.points.length],bulge=l.bulges[i];if(!bulge)return;const sweep=4*Math.atan(Math.abs(bulge)),r=Math.hypot(b[0]-a[0],b[1]-a[1])/(2*Math.sin(sweep/2));if(!radii.some(x=>Math.abs(x-r)<1e-6))radii.push(r);});
 return radii;
}

interface RemovedFilletEdge {
 radius:number;
 a:V;b:V;mid:V;
 curve:Edge['curve'];
 center?:V;edgeRadius?:number;
}
/** Uses the exact kernel's `removeFillets` (0.1.18+) to remove curved-edge fillets and 3-corner blend patches
 * that straight-edge blend filling cannot handle, returning the defeatured solid and its newly exposed sharp edges. */
function defeatureFillets(k:ExactKernel,solid:ExactSolid,tp:Topo):{sharp:ExactSolid;edges:RemovedFilletEdge[]}|undefined{
 if(typeof k.removeFillets!=='function')return undefined;
 const candidates:{point:V;radius:number;surface:string}[]=[];
 for(const f of tp.topology.faces){
  if(f.surface==='cylinder'&&f.radius)candidates.push({point:f.point as V,radius:f.radius,surface:f.surface});
  else if(f.surface!=='plane'&&f.surface!=='cylinder'){
   let minor=Infinity;const closedRadii:number[]=[];
   for(const ei of tp.faceEdges[f.index]){
    const e=tp.topology.edges[ei];
    if(e.curve==='circle'&&e.radius!==undefined){
     if(!e.closed&&e.radius<minor)minor=e.radius;
     else if(e.closed)closedRadii.push(e.radius);
    }
   }
   if(!Number.isFinite(minor)&&closedRadii.length>=2){
    const diff=Math.max(...closedRadii)-Math.min(...closedRadii);
    if(diff>tp.tol*10)minor=diff;
   }
   if(Number.isFinite(minor)&&minor>tp.tol*10)candidates.push({point:f.point as V,radius:minor,surface:f.surface});
  }
 }
 if(!candidates.length)return undefined;
 let sharp:ExactSolid;
 try{sharp=k.removeFillets(solid,undefined,{partial:true});}
 catch(error){if(isFatal(error))throw error;return undefined;}
 if(!k.isValid(sharp)||compareSolids(k,sharp,solid).same)return undefined;
 const stp=topo(k,sharp),tol=Math.max(tp.tol*20,1e-4);
 // Keep only candidate fillet faces that were actually removed (not unchanged cylinder walls of the sharp solid).
 const removedCandidates=candidates.filter(c=>!stp.topology.faces.some(sf=>sf.surface===c.surface&&sf.radius!==undefined&&Math.abs(sf.radius-c.radius)<=tol));
 const pool=removedCandidates.length?removedCandidates:candidates;
 const edgeMid=(e:Edge):V=>{
  const a=e.points[0],b=e.points[e.points.length-1];
  return e.points.length<=2||straight(e)?[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2]:e.points[Math.floor(e.points.length/2)] as V;
 };
 const origEdges=tp.topology.edges.map(e=>({a:e.points[0] as V,b:e.points[e.points.length-1] as V,mid:edgeMid(e),curve:e.curve,center:e.center as V|undefined,radius:e.radius}));
 const near3=(p:V,q:V)=>len(sub(p,q))<=tol;
 const sameEdge=(e:Edge)=>{
  const a=e.points[0] as V,b=e.points[e.points.length-1] as V,mid=edgeMid(e);
  return origEdges.some(o=>{
   if(e.curve==='circle'&&o.curve==='circle'&&e.center&&o.center&&e.radius!==undefined&&o.radius!==undefined&&e.closed){
    return near3(e.center as V,o.center)&&Math.abs(e.radius-o.radius)<=tol;
   }
   return near3(mid,o.mid)&&((near3(a,o.a)&&near3(b,o.b))||(near3(a,o.b)&&near3(b,o.a)));
  });
 };
 const edges:RemovedFilletEdge[]=[];
 for(const e of stp.topology.edges){
  if(!e.points.length||sameEdge(e))continue;
  const a=e.points[0] as V,b=e.points[e.points.length-1] as V,mid=edgeMid(e);
  let best=pool[0],bestDist=Infinity;
  for(const c of pool){
   const d=Math.min(len(sub(mid,c.point)),len(sub(a,c.point)),len(sub(b,c.point)));
   if(d<bestDist){bestDist=d;best=c;}
  }
  edges.push({radius:best.radius,a,b,mid,curve:e.curve,...(e.center?{center:e.center as V}:{}),...(e.radius!==undefined?{edgeRadius:e.radius}:{})});
 }
 return edges.length?{sharp,edges}:undefined;
}
/** Re-applies fillets removed by `defeatureFillets` as parametric `exact-feature` nodes (supporting straight and circular edges). */
function defeaturedFilletNodes(k:ExactKernel,build:Build,source:string,edges:readonly RemovedFilletEdge[],name:string,color:string,hooks:StepFeatureHooks,p:(s:string)=>string,tol:number,startIndex:number):{root:string;ids:string[];features:StepFeatureOutcome[]}{
 const groups=new Map<string,RemovedFilletEdge[]>();
 for(const e of edges){const key=e.radius.toFixed(4);groups.set(key,[...(groups.get(key)??[]),e]);}
 let current=source,filletIndex=startIndex;
 const ids:string[]=[],features:StepFeatureOutcome[]=[];
 const near3=(a:readonly number[],b:readonly number[])=>len(sub(a,b))<=tol*20;
 for(const group of groups.values()){
  const r=group[0].radius,solid=hooks.lower(scratchDoc(build,current),current,true),named=k.topology(solid);
  const references:ExactEdgeReference[]=[];
  for(const target of group){
   const found=named.edges.filter(e=>{
    if(!e.points.length)return false;
    if(target.curve==='circle'&&target.center&&target.edgeRadius!==undefined){
     return e.curve==='circle'&&!!e.center&&e.radius!==undefined&&near3(e.center,target.center)&&Math.abs(e.radius-target.edgeRadius)<=tol*20;
    }
    const a=e.points[0],b=e.points[e.points.length-1],mid=e.points.length<=2||straight(e)?[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2]:e.points[Math.floor(e.points.length/2)];
    return near3(mid,target.mid)&&((near3(a,target.a)&&near3(b,target.b))||(near3(a,target.b)&&near3(b,target.a)));
   });
   if(!found.length)throw new Error(t`the edge of a ${'fillet'} was not found on the rebuilt part`);
   for(const e of found){
    const ref=edgeReferenceAt(named as Parameters<typeof edgeReferenceAt>[0],e.index);
    if(!ref.reference)throw new Error(t`an edge of a ${'fillet'} has no stable name on the rebuilt part`);
    if(!references.some(r0=>JSON.stringify(r0)===JSON.stringify(ref.reference)))references.push(ref.reference);
   }
  }
  const param=addParameter(build,p(`fillet${++filletIndex}_r`),r),id=newId();
  build.nodes[id]={id,name:t`Fillet R${fmt(r)}`,color,transform:identityTransform(),kind:'exact-feature',featureVersion:1,source:current,operation:'fillet',size:param,edges:{references}} as SolidNode;
  current=id;ids.push(id);
  features.push({body:name,kind:'fillet',label:t`R${fmt(r)} mm on ${references.length} edges`,parameters:[param],outcome:'rebuilt'});
 }
 return {root:current,ids,features};
}

function recogniseBody(k:ExactKernel,solid:ExactSolid,name:string,color:string,hooks:StepFeatureHooks,used:Set<string>,prefix:string):BodyResult{
 const tp=topo(k,solid),faceCount=tp.topology.faces.length;
 const features:StepFeatureOutcome[]=[];
 const imported=(reason:string,difference?:StepFeatureBody['difference']):BodyResult=>{
  const id=newId();
  return {root:id,nodes:{[id]:{id,name,color,transform:identityTransform(),kind:'exact-body',bodyVersion:1,...storedBody(k,solid,name)} as SolidNode},sketches:{},parameters:{},bindings:[],features:[{body:name,kind:'imported',label:t('the whole body, as imported'),parameters:[],outcome:'imported',reason}],body:{name,outcome:'imported',faces:faceCount,leftover:faceCount,reason,...(difference?{difference}:{})},exactFeatures:[]};
 };
 if(faceCount>MAX_RECOGNISED_FACES)return imported(t`it has ${faceCount} faces; features are recognised in parts of up to ${MAX_RECOGNISED_FACES}`);
 const p=(s:string)=>prefix+s;
 const deadline=performance.now()+HOLE_CHECK_MS;

 // 1. Holes: filling them and cutting them again with their rebuilt cutters gives the imported solid. All at once
 // first; when that fails, each on its own, for as long as the time budget lasts.
 const holes:{hole:Hole;fill:ExactSolid}[]=[],refusedHoles:{hole:Hole;reason:string}[]=[];
 const prepared:{hole:Hole;fill:ExactSolid;cutter:ExactSolid}[]=[];
 for(const hole of findHoles(tp)){
  try{prepared.push({hole,fill:holeFill(k,hole),cutter:hole.plain&&!hole.rims.length?holeCutters(k,hole):holeImportedCutter(k,hole)});}
  catch(error){if(isFatal(error))throw error;refusedHoles.push({hole,reason:error instanceof Error?error.message:String(error)});}
 }
 const together=(list:typeof prepared)=>{
  try{return compareSolids(k,k.subtract(k.union(solid,...list.map(h=>h.fill)),...list.map(h=>h.cutter)),solid).same;}
  catch(error){if(isFatal(error))throw error;return false;}
 };
 if(prepared.length&&together(prepared))holes.push(...prepared);
 else for(const h of prepared){
  if(performance.now()>deadline){refusedHoles.push({hole:h.hole,reason:t('not checked: the time for recognising this body ran out')});continue;}
  if(together([h]))holes.push(h);
  else refusedHoles.push({hole:h.hole,reason:t('cutting it again does not give the imported shape (something else lies along its line)')});
 }
 let filled=solid;
 if(holes.length){
  try{filled=k.union(solid,...holes.map(h=>h.fill));}
  catch(error){if(isFatal(error))throw error;holes.length=0;filled=solid;}
 }

 // 2. Direction, secondary-direction bosses/pockets, blends and slabs on the filled solid.
 const ftp=holes.length?topo(k,filled):tp;
 let prism:Prism|undefined,prismReason=t('no flat faces to extrude from'),blends:Blend[]=[],sharp=filled,sideFeatures:SideFeature[]=[],defeaturedEdges:RemovedFilletEdge[]=[];
 const ranked=directions(ftp).map(d=>{
  const roles=faceRoles(ftp,d,new Set());
  return {d,roles,others:roles.filter(r=>r==='other').length,blends:roles.filter(r=>r==='blend').length,levels:levelsOf(ftp,d,roles).length};
 }).sort((a,b)=>a.others-b.others||a.blends-b.blends||a.levels-b.levels);
 for(const candidate of ranked.slice(0,4)){
  // Check for bosses and pockets along directions perpendicular to candidate.d (a second extrusion direction).
  const side=findSideFeatures(k,filled,candidate.d);
  const workSolid=side.features.length?side.base:filled;
  const wtp=side.features.length?topo(k,workSolid):ftp;
  const wRoles=side.features.length?faceRoles(wtp,candidate.d,new Set()):candidate.roles;
  const wOthers=wRoles.filter(r=>r==='other').length;
  if(wOthers){prismReason=t`${wOthers} of its faces are neither flat nor cylinders along one direction`;continue;}
  // Blends: each a fillet or chamfer on a straight edge between two flat faces.
  const found:Blend[]=[];let bad=0;
  wRoles.forEach((r,i)=>{if(r!=='blend')return;const b=findBlend(wtp,i);if(b)found.push(b);else bad++;});
  if(bad){prismReason=t`${bad} of its faces are curved or sloped in a way not recognised (not a fillet or chamfer of a straight edge between two flat faces)`;continue;}
  let candidateSharp=workSolid;
  if(found.length){
   try{
    const convex=found.filter(b=>b.convex).map(b=>blendFill(k,b)),concaveFills=found.filter(b=>!b.convex).map(b=>blendFill(k,b));
    if(convex.length)candidateSharp=k.union(candidateSharp,...convex);
    if(concaveFills.length)candidateSharp=k.subtract(candidateSharp,...concaveFills);
   }catch(error){if(isFatal(error))throw error;prismReason=t`its fillets and chamfers could not be filled to sharp edges: ${error instanceof Error?error.message:String(error)}`;continue;}
  }
  const stp=found.length?topo(k,candidateSharp):wtp;
  const roles=faceRoles(stp,candidate.d,new Set());
  const left=roles.filter(r=>r!=='cap'&&r!=='wall').length;
  if(left){prismReason=t`${left} of its faces remain after filling its fillets and chamfers (corners where roundings meet)`;continue;}
  const levels=levelsOf(stp,candidate.d,roles);
  if(levels.length<2){prismReason=t('it has no flat faces across the direction to extrude along');continue;}
  if(levels.length-1>MAX_SLABS){prismReason=t`it has ${levels.length-1} levels; at most ${MAX_SLABS} are recognised`;continue;}
  const {u,v}=frameFor(stp,candidate.d);
  try{
   const slabs=levels.slice(0,-1).map((h,i)=>section(k,candidateSharp,candidate.d,u,v,(h+levels[i+1])/2,stp.tol));
   prism={d:candidate.d,u,v,levels,slabs};blends=found;sharp=candidateSharp;sideFeatures=side.features;break;
  }catch(error){if(isFatal(error))throw error;prismReason=error instanceof Error?error.message:String(error);}
 }
 // 2b. When straight-edge blend filling left 3-corner patches or curved-edge fillets (tori), try kernel removeFillets (0.1.18+).
 if(!prism){
  const df=defeatureFillets(k,filled,ftp);
  if(df){
   const dtp=topo(k,df.sharp);
   const dRanked=directions(dtp).map(d=>{
    const roles=faceRoles(dtp,d,new Set());
    return {d,roles,others:roles.filter(r=>r==='other').length,blends:roles.filter(r=>r==='blend').length,levels:levelsOf(dtp,d,roles).length};
   }).sort((a,b)=>a.others-b.others||a.blends-b.blends||a.levels-b.levels);
   for(const candidate of dRanked.slice(0,4)){
    if(candidate.others||candidate.blends)continue;
    const levels=levelsOf(dtp,candidate.d,candidate.roles);
    if(levels.length<2||levels.length-1>MAX_SLABS)continue;
    const {u,v}=frameFor(dtp,candidate.d);
    try{
     const slabs=levels.slice(0,-1).map((h,i)=>section(k,df.sharp,candidate.d,u,v,(h+levels[i+1])/2,dtp.tol));
     prism={d:candidate.d,u,v,levels,slabs};blends=[];sharp=df.sharp;sideFeatures=[];defeaturedEdges=df.edges;break;
    }catch(error){if(isFatal(error))throw error;}
   }
  }
 }

 // 3. The features of the prism.
 const build:Build={nodes:{},sketches:{},parameters:{},bindings:[],used};
 const tol=Math.max(tp.tol*100,1e-5);
 let base:string|undefined,baseFeatures:StepFeatureOutcome[]=[];
 if(prism){
  try{
   const built=prismFeatures(build,prism,name,color,tol,p);
   const lowered=hooks.lower(scratchDoc(build,built.root),built.root,false);
   const compared=compareSolids(k,lowered,sharp);
   if(compared.same){base=built.root;baseFeatures=built.features.map(f=>({...f,body:name}));}
   else prismReason=t`its outlines rebuilt differ from it (volume ${compared.volume.toExponential(1)}, box ${fmt(compared.box)} mm)`;
  }catch(error){if(isFatal(error))throw error;prismReason=error instanceof Error?error.message:String(error);}
 }
 // Without a prism the rest of the body (holes filled) is the imported shape; blends stay part of it.
 let blendIds:string[]=[],blendFeatures:StepFeatureOutcome[]=[];
 if(base&&(blends.length||defeaturedEdges.length)){
  try{
   if(blends.length){
    const done=blendNodes(k,build,base,blends,name,color,hooks,p,tol);
    base=done.root;blendIds=done.ids;blendFeatures=done.features;
   }
   if(defeaturedEdges.length){
    const startIdx=blendFeatures.filter(f=>f.kind==='fillet').length;
    const done=defeaturedFilletNodes(k,build,base,defeaturedEdges,name,color,hooks,p,tol,startIdx);
    base=done.root;blendIds=[...blendIds,...done.ids];blendFeatures=[...blendFeatures,...done.features];
   }
  }catch(error){
   if(isFatal(error))throw error;
   prismReason=t`its fillets and chamfers could not be placed on the rebuilt edges: ${error instanceof Error?error.message:String(error)}`;
   base=undefined;baseFeatures=[];blendIds=[];blendFeatures=[];
  }
 }
 // Apply secondary-direction bosses and pockets (in reverse of removal order) on top of the main prism.
 if(base&&sideFeatures.length){
  let bossCount=baseFeatures.filter(f=>f.kind==='boss').length;
  let pocketCount=baseFeatures.filter(f=>f.kind==='pocket').length;
  for(let i=sideFeatures.length-1;i>=0;i--){
   const sf=sideFeatures[i];
   if(sf.kind==='boss'){
    bossCount++;
    const param=addParameter(build,p(`boss${bossCount}_height`),sf.distance);
    const id=extrusion(build,`${t('Boss')} ${bossCount}`,color,[sf.loop],sf.frame,sf.from,param);
    base=boolean(build,t('Base and bosses'),color,'union',[base,id]);
    baseFeatures.push({body:name,kind:'boss',label:t`${describeLoop(sf.loop)}, ${fmt(sf.distance)} mm high, from ${fmt(sf.from)} mm`,parameters:[param],outcome:'rebuilt'});
   }else{
    pocketCount++;
    const param=addParameter(build,p(`pocket${pocketCount}_depth`),sf.distance);
    const id=extrusion(build,`${t('Pocket')} ${pocketCount}`,color,[sf.loop],sf.frame,sf.from+ENTRY,`${param} + ${mm(ENTRY)}`,true);
    base=boolean(build,t('Pockets and cut-outs'),color,'subtract',[base,id]);
    baseFeatures.push({body:name,kind:'pocket',label:t`${describeLoop(sf.loop)}, ${fmt(sf.distance)} mm deep, from the side`,parameters:[param],outcome:'rebuilt'});
   }
  }
 }
 const restId=newId();
 if(!base){
  for(const id of Object.keys(build.nodes))delete build.nodes[id];
  for(const id of Object.keys(build.sketches))delete build.sketches[id];
  for(const key of Object.keys(build.parameters)){delete build.parameters[key];used.delete(key);}
  build.bindings.length=0;build.drillTipSketch=undefined;build.countersinkSketch=undefined;
  build.nodes[restId]={id:restId,name:holes.length?t`${name} (imported shape, holes filled)`:t`${name} (imported shape)`,color,transform:identityTransform(),kind:'exact-body',bodyVersion:1,...storedBody(k,filled,name)} as SolidNode;
  base=restId;
 }

 // 4. Holes, grouped by size: their cutters subtract from the part.
 const before={nodes:new Set(Object.keys(build.nodes)),sketches:new Set(Object.keys(build.sketches)),parameters:new Set(Object.keys(build.parameters)),bindings:build.bindings.length};
 let made=holeNodes(k,build,holes.map(h=>h.hole),refusedHoles,name,color,p),rimsImported=false;
 let root=made.cutters.length?boolean(build,name,color,'subtract',[base,...made.cutters]):base;
 if(made.rims.length){
  try{const done=rimNodes(k,build,root,made.rims,name,color,hooks,tol);root=done.root;blendIds=[...blendIds,...done.ids];}
  catch(error){
   if(isFatal(error))throw error;
   // The rims could not be chamfered on the rebuilt part: those holes keep their imported cutters.
   for(const id of Object.keys(build.nodes))if(!before.nodes.has(id))delete build.nodes[id];
   for(const id of Object.keys(build.sketches))if(!before.sketches.has(id))delete build.sketches[id];
   for(const key of Object.keys(build.parameters))if(!before.parameters.has(key)){delete build.parameters[key];used.delete(key);}
   build.bindings.length=before.bindings;build.drillTipSketch=undefined;build.countersinkSketch=undefined;
   made=holeNodes(k,build,holes.map(h=>h.hole),refusedHoles,name,color,p,true);rimsImported=true;
   root=made.cutters.length?boolean(build,name,color,'subtract',[base,...made.cutters]):base;
  }
 }
 const holeFeatures=made.features;
 if(root===base&&build.nodes[root])build.nodes[root]={...build.nodes[root],name} as SolidNode;

 // 5. The whole rebuilt body against the imported solid; on a mismatch, step back.
 const check=(id:string)=>compareSolids(k,hooks.lower(scratchDoc(build,id),id,false),solid);
 let compared:ReturnType<typeof compareSolids>;
 try{compared=check(root);}
 catch(error){
  if(isFatal(error))throw error;
  const reason=t`the rebuilt part could not be built: ${error instanceof Error?error.message:String(error)}`;
  if(base!==restId&&holes.length)return recogniseFallback(k,solid,filled,name,color,hooks,used,prefix,holes,refusedHoles,tp,reason);
  return imported(reason);
 }
 const difference=(c:typeof compared)=>({volume:c.volume,box:c.box,mismatch:c.mismatch});
 if(!compared.same){
  if(base!==restId&&holes.length){
   // The prism held on its own but not with the holes: keep the holes on the imported shape.
   return recogniseFallback(k,solid,filled,name,color,hooks,used,prefix,holes,refusedHoles,tp,t('the rebuilt outline did not hold together with the holes'));
  }
  return imported(t`the rebuilt part differs from the imported one (volume ${compared.volume.toExponential(1)}, box ${fmt(compared.box)} mm)`,difference(compared));
 }
 const rebuilt=base!==restId;
 if(build.nodes[root])build.nodes[root]={...build.nodes[root],name} as SolidNode;
 features.push(...(rebuilt?baseFeatures:[{body:name,kind:'imported' as const,label:t('the body without its holes, as imported'),parameters:[],outcome:'imported' as const,reason:prismReason}]),...blendFeatures,...holeFeatures);
 // Holes kept as their imported cutters (drill points, countersinks, refused ones): their faces stay the imported shape.
 const keptHoles=[...holes.map(h=>h.hole).filter(h=>!h.plain||rimsImported&&h.rims.length),...refusedHoles.map(r=>r.hole)];
 const leftover=rebuilt?keptHoles.reduce((n,h)=>n+h.faces.length,0):Math.max(0,faceCount-holes.reduce((n,h)=>n+h.hole.faces.length,0));
 const outcome:StepFeatureBody['outcome']=rebuilt&&!refusedHoles.length&&holeFeatures.every(f=>f.outcome==='rebuilt')?'rebuilt':holes.length||rebuilt?'partial':'imported';
 if(outcome==='imported')return imported(prismReason,difference(compared));
 const reason=!rebuilt?prismReason:outcome==='partial'?t`holes kept as the imported shape: ${keptHoles.length}`:undefined;
 return {root,nodes:build.nodes,sketches:build.sketches,parameters:build.parameters,bindings:build.bindings,features,body:{name,outcome,faces:faceCount,leftover,...(reason?{reason}:{}),difference:difference(compared)},exactFeatures:blendIds};
}

/** The body as its imported shape with the holes filled, and the holes rebuilt. */
function recogniseFallback(k:ExactKernel,solid:ExactSolid,filled:ExactSolid,name:string,color:string,hooks:StepFeatureHooks,used:Set<string>,prefix:string,holes:{hole:Hole}[],refused:{hole:Hole;reason:string}[],tp:Topo,reason:string):BodyResult{
 const build:Build={nodes:{},sketches:{},parameters:{},bindings:[],used};
 const rest=newId();
 build.nodes[rest]={id:rest,name:t`${name} (imported shape, holes filled)`,color,transform:identityTransform(),kind:'exact-body',bodyVersion:1,...storedBody(k,filled,name)} as SolidNode;
 const made=holeNodes(k,build,holes.map(h=>h.hole),refused,name,color,s=>prefix+s);
 const cutters=made.cutters,features:StepFeatureOutcome[]=[{body:name,kind:'imported',label:t('the body without its holes, as imported'),parameters:[],outcome:'imported',reason},...made.features];
 let root=boolean(build,name,color,'subtract',[rest,...cutters]),exactFeatures:string[]=[];
 if(made.rims.length){try{const done=rimNodes(k,build,root,made.rims,name,color,hooks,Math.max(tp.tol*100,1e-5));root=done.root;exactFeatures=done.ids;}catch(error){if(isFatal(error))throw error;}}
 // The holes cut from the filled shape may not lower (a kernel failure, or the check against the mesh kernel refusing
 // it): then the body comes in as imported, with the reason.
 let compared:ReturnType<typeof compareSolids>|undefined;
 try{compared=compareSolids(k,hooks.lower(scratchDoc(build,root),root,false),solid);}
 catch(error){if(isFatal(error))throw error;const why=error instanceof Error?error.message:String(error);if(!reason.includes(why))reason=t`${reason}; with its holes cut again: ${why}`;}
 const faceCount=tp.topology.faces.length;
 if(!compared?.same){
  for(const key of Object.keys(build.parameters))used.delete(key);
  const id=newId();
  return {root:id,nodes:{[id]:{id,name,color,transform:identityTransform(),kind:'exact-body',bodyVersion:1,...storedBody(k,solid,name)} as SolidNode},sketches:{},parameters:{},bindings:[],features:[{body:name,kind:'imported',label:t('the whole body, as imported'),parameters:[],outcome:'imported',reason}],body:{name,outcome:'imported',faces:faceCount,leftover:faceCount,reason},exactFeatures:[]};
 }
 build.nodes[root]={...build.nodes[root],name} as SolidNode;
 return {root,nodes:build.nodes,sketches:build.sketches,parameters:build.parameters,bindings:build.bindings,features,body:{name,outcome:'partial',faces:faceCount,leftover:Math.max(0,faceCount-holes.reduce((n,h)=>n+h.hole.faces.length,0)),reason,difference:{volume:compared.volume,box:compared.box,mismatch:compared.mismatch}},exactFeatures};
}

interface RimChamfer {hole:Hole;rims:{at:'mouth'|'end';size:number;parameter:string}[]}
/** The rim chamfers of holes, one exact chamfer per size, on the circles where the bores meet the part's faces. */
function rimNodes(k:ExactKernel,build:Build,source:string,list:readonly RimChamfer[],name:string,color:string,hooks:StepFeatureHooks,tol:number):{root:string;ids:string[]}{
 const bySize=new Map<string,{hole:Hole;at:'mouth'|'end'}[]>();
 for(const {hole,rims} of list)for(const r of rims)bySize.set(r.parameter,[...(bySize.get(r.parameter)??[]),{hole,at:r.at}]);
 let current=source;const ids:string[]=[];
 for(const [parameter,places] of bySize){
  const named=k.topology(hooks.lower(scratchDoc(build,current),current,true));
  const references:ExactEdgeReference[]=[];
  for(const {hole,at} of places){
   const centre=at==='mouth'?hole.mouth:add(hole.mouth,mul(hole.dir,hole.length));
   const radius=at==='mouth'?hole.core[0].r0:hole.core[hole.core.length-1].r0;
   const found=named.edges.filter(e=>e.curve==='circle'&&e.center&&e.radius!==undefined&&Math.abs(e.radius-radius)<=tol*10&&len(sub(e.center,centre))<=tol*10);
   if(!found.length)throw new Error(t`the edge of a ${'chamfer'} was not found on the rebuilt part`);
   for(const e of found){
    const ref=edgeReferenceAt(named as Parameters<typeof edgeReferenceAt>[0],e.index);
    if(!ref.reference)throw new Error(t`an edge of a ${'chamfer'} has no stable name on the rebuilt part`);
    references.push(ref.reference);
   }
  }
  const id=newId(),size=Number(build.parameters[parameter].expression.replace(/ mm$/,''));
  build.nodes[id]={id,name:t`Chamfer ${fmt(size)} mm`,color,transform:identityTransform(),kind:'exact-feature',featureVersion:1,source:current,operation:'chamfer',size:parameter,edges:{references}} as SolidNode;
  current=id;ids.push(id);
 }
 void name;
 return {root:current,ids};
}

/** The holes' cutters, grouped by size (equal holes share their parameters), and what the report says of them. */
function holeNodes(k:ExactKernel,build:Build,holes:readonly Hole[],refused:readonly {hole:Hole;reason:string}[],name:string,color:string,p:(s:string)=>string,noRims=false):{cutters:string[];features:StepFeatureOutcome[];rims:RimChamfer[]}{
 const groups=new Map<string,Hole[]>();
 for(const hole of holes){const key=holeKey(hole);groups.set(key,[...(groups.get(key)??[]),hole]);}
 const cutters:string[]=[],features:StepFeatureOutcome[]=[],rims:RimChamfer[]=[];
 let index=0;
 for(const group of groups.values()){
  index++;
  const h=group[0],label=holeLabel(h,group.length);
  if(!h.plain||noRims&&h.rims.length){
   group.forEach((hole,i)=>{const id=newId(),cutterName=t`Hole ${index}.${i+1} (imported shape)`;build.nodes[id]={id,name:cutterName,color,transform:identityTransform(),kind:'exact-body',bodyVersion:1,...storedBody(k,holeImportedCutter(k,hole),cutterName)} as SolidNode;cutters.push(id);});
   features.push({body:name,kind:'hole',label,parameters:[],outcome:'imported',reason:h.plain?t('its rim chamfers could not be placed on the rebuilt part'):h.tip?t('a drill point is kept as the imported shape'):t('cones (countersinks) and holes that widen inward are kept as the imported shape')});
   continue;
  }
  const params:string[]=[],n=h.core.length;
  let csD:string|undefined,csAngle:string|undefined;
  if(h.countersink){
   csD=addParameter(build,p(`hole${index}_cs_d`),h.countersink.radius*2);
   csAngle=addAngleParameter(build,p(`hole${index}_cs_angle`),h.countersink.angle);
   params.push(csD,csAngle);
  }
  const names=h.core.map((s,i)=>{
   const role=n===1?'':i===0&&n===2?'_cb':n>2?`_${i+1}`:'';
   const d=addParameter(build,p(`hole${index}${role}_d`),s.r0*2);params.push(d);
   const depth=i===n-1&&h.through?undefined:addParameter(build,p(`hole${index}${role}_depth`),s.to);
   if(depth)params.push(depth);
   return {d,depth};
  });
  let tipAngle:string|undefined;
  if(h.drillTip){
   tipAngle=addAngleParameter(build,p(`hole${index}_tip_angle`),h.drillTip.angle);
   params.push(tipAngle);
  }
  group.forEach((hole,i)=>{
   const title=group.length>1?`${t('Hole')} ${index}.${i+1}`:`${t('Hole')} ${index}`;
   holeCutterSpans(hole).forEach((span,j)=>{
    const {d,depth}=names[j];
    cutters.push(holeCutterNode(build,j===0&&n>1?`${title} ${t('counterbore')}`:title,color,hole,`${d} / 2`,depth?`${depth} + ${mm(ENTRY)}`:span.length));
   });
   if(hole.countersink&&csD&&csAngle){
    const zApex=hole.countersink.radius/Math.tan(hole.countersink.angle*Math.PI/360);
    cutters.push(coneCutterNode(build,`${title} ${t('countersink')}`,color,hole,'countersink',hole.mouth,hole.countersink.radius,zApex,csD,csAngle));
   }
   if(hole.drillTip&&tipAngle){
    const last=names[names.length-1];
    cutters.push(coneCutterNode(build,`${title} ${t('drill point')}`,color,hole,'tip',add(hole.mouth,mul(hole.dir,hole.drillTip.at)),hole.drillTip.radius,hole.drillTip.depth,last.d,tipAngle,last.depth));
   }
  });
  // Rim chamfers: one parameter per size in the group.
  const sizes=new Map<string,string>();
  for(const r of h.rims){const key=r.size.toFixed(5);if(!sizes.has(key)){const c=addParameter(build,p(`hole${index}_chamfer${sizes.size?`_${sizes.size+1}`:''}`),r.size);sizes.set(key,c);params.push(c);}}
  if(h.rims.length)for(const hole of group)rims.push({hole,rims:hole.rims.map(r=>({...r,parameter:sizes.get(r.size.toFixed(5))!}))});
  features.push({body:name,kind:'hole',label,parameters:params,outcome:'rebuilt'});
 }
 for(const {hole,reason} of refused)features.push({body:name,kind:'hole',label:holeLabel(hole,1),parameters:[],outcome:'imported',reason});
 return {cutters,features,rims};
}

function holeLabel(h:Hole,count:number):string{
 const many=count>1?`${count} × `:'';
 const depth=h.through?t('through'):t`${fmt(h.drillTip?h.drillTip.at:h.length)} mm deep`;
 const chamfer=h.rims.length?t`, rim chamfered ${[...new Set(h.rims.map(r=>fmt(r.size)))].join('/')} mm`:'';
 if(h.plain){
  const bore=h.core[h.core.length-1],first=h.core[0];
  const cs=h.countersink?t`, countersunk Ø${fmt(h.countersink.radius*2)} mm`:'';
  const tipSuffix=h.drillTip?t`, with a drill point`:'';
  if(h.core.length===2)return t`${many}Ø${fmt(bore.r0*2)} mm, ${depth}, counterbore Ø${fmt(first.r0*2)} mm × ${fmt(first.to)} mm`+cs+chamfer+tipSuffix;
  if(h.core.length===1)return t`${many}Ø${fmt(bore.r0*2)} mm, ${depth}`+cs+chamfer+tipSuffix;
  return t`${many}stepped hole Ø${h.core.map(s=>fmt(s.r0*2)).join('/')} mm, ${depth}`+cs+chamfer+tipSuffix;
 }
 const first=h.segments[0],bore=h.segments.find(s=>s.kind==='cylinder')??first;
 const cylinders=h.segments.filter(s=>s.kind==='cylinder');
 if(h.tip&&cylinders.length&&h.segments.slice(0,-1).every(s=>s.kind==='cylinder')){
  const deep=t`${fmt(cylinders[cylinders.length-1].to)} mm deep`;
  return cylinders.length===1?t`${many}Ø${fmt(cylinders[0].r0*2)} mm, ${deep}, with a drill point`:t`${many}Ø${cylinders.map(s=>fmt(s.r0*2)).join('/')} mm, ${deep}, with a drill point`;
 }
 if(first.kind==='cone')return t`${many}Ø${fmt(bore.r0*2)} mm, ${depth}, countersunk Ø${fmt(Math.max(first.r0,first.r1)*2)} mm`;
 return t`${many}stepped hole Ø${h.segments.map(s=>fmt(Math.max(s.r0,s.r1)*2)).join('/')} mm, ${depth}`;
}

/** A document to lower a node of the build with. */
function scratchDoc(build:Build,root:string):CadDocument{
 return {format:'brickwright-cad',version:LATEST_DOCUMENT_VERSION as CadDocument['version'],units:'mm',id:'step-features',title:'step-features',nodes:{...build.nodes},sketches:{...build.sketches},roots:[root],
  ...(Object.keys(build.parameters).length?{parametric:{version:1,parameters:{...build.parameters},bindings:[...build.bindings]}}:{})};
}

/** Base, bosses, pockets and cut-outs of a prism, as extrusions and Booleans. */
function prismFeatures(build:Build,prism:Prism,name:string,color:string,tol:number,p:(s:string)=>string):{root:string;features:StepFeatureOutcome[]}{
 const {slabs,levels}=prism,frame={d:prism.d,u:prism.u,v:prism.v},n=slabs.length;
 const features:StepFeatureOutcome[]=[];
 // The base: the outline of the largest island, over the slabs that have it.
 let bestSlab=0,bestIsland=0,bestArea=-1;
 slabs.forEach((islands,j)=>islands.forEach((island,i)=>{const a=Math.abs(loopArea(island.outer));if(a>bestArea){bestArea=a;bestSlab=j;bestIsland=i;}}));
 const O=slabs[bestSlab][bestIsland].outer,hasO=(j:number)=>slabs[j].some(i=>sameLoop(i.outer,O,tol));
 let lo=bestSlab,hi=bestSlab;
 while(lo>0&&hasO(lo-1))lo--;
 while(hi<n-1&&hasO(hi+1))hi++;
 const height=levels[hi+1]-levels[lo];
 const baseId=extrusion(build,t('Base'),color,[O],frame,levels[lo],height);
 const radii=cornerRadii(O);
 features.push({body:name,kind:'base',label:radii.length?t`${describeLoop(O)}, ${fmt(height)} mm, rounded corners R${radii.map(fmt).join('/')} mm in the sketch`:t`${describeLoop(O)}, ${fmt(height)} mm`,parameters:[],outcome:'rebuilt'});
 // Islands other than the base: runs of the same outline over neighbouring slabs are bosses.
 const covered=slabs.map((islands,j)=>islands.map(island=>j>=lo&&j<=hi&&sameLoop(island.outer,O,tol)));
 const adds:{id:string;outer:Loop;slab:number}[]=[];
 let bossIndex=0;
 slabs.forEach((islands,j)=>islands.forEach((island,i)=>{
  if(covered[j][i])return;
  let end=j;covered[j][i]=true;
  for(let next=j+1;next<n;next++){const k2=slabs[next].findIndex((x,xi)=>!covered[next][xi]&&sameLoop(x.outer,island.outer,tol));if(k2<0)break;covered[next][k2]=true;end=next;}
  bossIndex++;
  const h=levels[end+1]-levels[j],param=addParameter(build,p(`boss${bossIndex}_height`),h);
  const id=extrusion(build,`${t('Boss')} ${bossIndex}`,color,[island.outer],frame,levels[j],param);
  adds.push({id,outer:island.outer,slab:j});
  features.push({body:name,kind:'boss',label:t`${describeLoop(island.outer)}, ${fmt(h)} mm high, from ${fmt(levels[j])} mm`,parameters:[param],outcome:'rebuilt'});
 }));
 // Inner outlines: runs of the same hole in the section over neighbouring slabs are pockets or cut-outs.
 const seen=slabs.map(islands=>islands.map(island=>island.inner.map(()=>false)));
 const cuts:{id:string;loop:Loop;slabs:[number,number]}[]=[];
 let pocketIndex=0,cutIndex=0;
 slabs.forEach((islands,j)=>islands.forEach((island,i)=>island.inner.forEach((loop,li)=>{
  if(seen[j][i][li])return;
  seen[j][i][li]=true;
  const find=(slab:number)=>{for(let a=0;a<slabs[slab].length;a++){const b=slabs[slab][a].inner.findIndex((x,xi)=>!seen[slab][a][xi]&&sameLoop(x,loop,tol));if(b>=0)return [a,b];}return undefined;};
  let end=j;
  for(let next=j+1;next<n;next++){const f=find(next);if(!f)break;seen[next][f[0]][f[1]]=true;end=next;}
  const inside=pointInside(loop,tol);
  const openAbove=end===n-1||!material(inside,slabs[end+1]),openBelow=j===0||!material(inside,slabs[j-1]);
  if(!openAbove&&!openBelow)throw new Error(t`a hollow inside it (${describeLoop(loop)}) opens to no side`);
  const from=levels[j],to=levels[end+1];
  if(openAbove&&openBelow){
   cutIndex++;
   cuts.push({id:extrusion(build,`${t('Cut-out')} ${cutIndex}`,color,[loop],frame,from-ENTRY,to-from+2*ENTRY),loop,slabs:[j,end]});
   features.push({body:name,kind:'cut-out',label:t`${describeLoop(loop)}, through ${fmt(to-from)} mm`,parameters:[],outcome:'rebuilt'});
   return;
  }
  pocketIndex++;
  const depth=to-from,param=addParameter(build,p(`pocket${pocketIndex}_depth`),depth);
  // From the open side into the material: the sketch at the mouth, ENTRY outside it.
  const id=openAbove?extrusion(build,`${t('Pocket')} ${pocketIndex}`,color,[loop],frame,to+ENTRY,`${param} + ${mm(ENTRY)}`,true)
   :extrusion(build,`${t('Pocket')} ${pocketIndex}`,color,[loop],frame,from-ENTRY,`${param} + ${mm(ENTRY)}`);
  cuts.push({id,loop,slabs:[j,end]});
  features.push({body:name,kind:'pocket',label:openAbove?t`${describeLoop(loop)}, ${fmt(depth)} mm deep, from the top`:t`${describeLoop(loop)}, ${fmt(depth)} mm deep, from the bottom`,parameters:[param],outcome:'rebuilt'});
 })));
 // Bosses standing inside a pocket are added after the pockets are cut.
 const inPocket=(a:{outer:Loop;slab:number})=>cuts.some(c=>a.slab>=c.slabs[0]&&a.slab<=c.slabs[1]+1&&inLoop(pointInside(a.outer,tol),c.loop));
 const outer=adds.filter(a=>!inPocket(a)),inner=adds.filter(a=>inPocket(a));
 let root=boolean(build,t('Base and bosses'),color,'union',[baseId,...outer.map(a=>a.id)]);
 if(cuts.length)root=boolean(build,t('Pockets and cut-outs'),color,'subtract',[root,...cuts.map(c=>c.id)]);
 if(inner.length)root=boolean(build,t('Bosses in pockets'),color,'union',[root,...inner.map(a=>a.id)]);
 return {root,features};
}

/** Fillets and chamfers, one exact feature per kind and size, on the rebuilt part's sharp edges. */
function blendNodes(k:ExactKernel,build:Build,source:string,blends:Blend[],name:string,color:string,hooks:StepFeatureHooks,p:(s:string)=>string,tol:number):{root:string;ids:string[];features:StepFeatureOutcome[]}{
 const groups=new Map<string,Blend[]>();
 for(const b of blends){
  const key=b.size2!==undefined?`chamfer|${b.size.toFixed(5)}|${b.size2.toFixed(5)}|${(b.measuredNormal??[0,0,0]).map(v=>Math.round(v*1e4)).join(',')}`:`${b.kind}|${b.size.toFixed(5)}`;
  groups.set(key,[...(groups.get(key)??[]),b]);
 }
 let current=source;const ids:string[]=[],features:StepFeatureOutcome[]=[];
 let filletIndex=0,chamferIndex=0;
 for(const group of groups.values()){
  const b0=group[0];
  const solid=hooks.lower(scratchDoc(build,current),current,true),named=k.topology(solid);
  const references:ExactEdgeReference[]=[];
  const measuredFaces=new Set<string>();
  for(const b of group){
   // The edges of the rebuilt part on the blend's sharp edge, within its extent.
   const found=named.edges.filter(e=>{
    if(!straight(e))return false;
    const a=e.points[0],z=e.points[e.points.length-1];
    if(!parallel(unit(sub(z,a)),b.dir,1e-6))return false;
    const off=(q:readonly number[])=>len(radial(q,b.corner,b.dir));
    if(off(a)>tol*10||off(z)>tol*10)return false;
    const sa=dot(sub(a,b.corner),b.dir),sz=dot(sub(z,b.corner),b.dir);
    return Math.min(Math.max(sa,sz),b.s1)-Math.max(Math.min(sa,sz),b.s0)>tol;
   });
   if(!found.length)throw new Error(t`the edge of a ${b.kind} was not found on the rebuilt part`);
   for(const e of found){
    const ref=edgeReferenceAt(named as Parameters<typeof edgeReferenceAt>[0],e.index);
    if(!ref.reference)throw new Error(t`an edge of a ${b.kind} has no stable name on the rebuilt part`);
    if(!references.some(r=>JSON.stringify(r)===JSON.stringify(ref.reference)))references.push(ref.reference);
    if(b.size2!==undefined&&b.measuredNormal){
     const mf=e.faces.find(fi=>{const fn=named.faces[fi];return fn?.surface==='plane'&&dot(unit(fn.normal as V),b.measuredNormal!)>0.99;});
     const fName=mf!==undefined?named.faces[mf]?.name:undefined;
     if(!isExactFaceName(fName))throw new Error(t`a chamfer of two different distances (${fmt(b.size)} and ${fmt(b.size2)} mm)`);
     measuredFaces.add(fName);
    }
   }
  }
  const index=b0.kind==='fillet'?++filletIndex:++chamferIndex;
  const param=addParameter(build,p(b0.kind==='fillet'?`fillet${index}_r`:`chamfer${index}_d`),b0.size);
  const param2=b0.size2!==undefined?addParameter(build,p(`chamfer${index}_d2`),b0.size2):undefined;
  const measuredOn:ExactFaceChoice[]|undefined=param2?[...measuredFaces].map(face=>({face})):undefined;
  const id=newId();
  build.nodes[id]={id,name:b0.kind==='fillet'?t`Fillet R${fmt(b0.size)}`:param2?t`Chamfer ${fmt(b0.size)} × ${fmt(b0.size2!)} mm`:t`Chamfer ${fmt(b0.size)} mm`,color,transform:identityTransform(),kind:'exact-feature',featureVersion:1,source:current,operation:b0.kind,size:param,...(param2?{distance2:param2,measuredOn}:{}),edges:{references}} as SolidNode;
  current=id;ids.push(id);
  features.push({body:name,kind:b0.kind,label:b0.kind==='fillet'?t`R${fmt(b0.size)} mm on ${references.length} edges`:param2?t`${fmt(b0.size)} × ${fmt(b0.size2!)} mm on ${references.length} edges`:t`${fmt(b0.size)} mm on ${references.length} edges`,parameters:param2?[param,param2]:[param],outcome:'rebuilt'});
 }
 return {root:current,ids,features};
}

// ---------------------------------------------------------------- the file

/**
 * Read a STEP file and rebuild each body from the features recognised in it. Call inside `k.scope`. Refuses
 * (ExactKernelError) what `import step` refuses; a body whose features do not give its shape back comes in as
 * the imported shape, named in the report.
 */
export function importStepFeatures(k:ExactKernel,bytes:Uint8Array,file:string,hooks:StepFeatureHooks,options:StepFeatureOptions={}):StepFeatureImport{
 if(!(bytes instanceof Uint8Array)||!bytes.byteLength)throw new ExactKernelError('invalid-input',t('The STEP file is empty.'));
 let read:ReturnType<ExactKernel['importStepBodies']>;
 options.progress?.({phase:'read',done:0,total:1});
 try{read=k.importStepBodies(bytes,{maxBodies:MAX_STEP_IMPORT_BODIES});}
 catch(error){throw translatedStepError(error);}
 const base=file.replace(/\.(step|stp)$/i,'')||'STEP body',total=read.bodies.length;
 const used=new Set(options.usedParameters??[]);
 const fragment:CadDocument={format:'brickwright-cad',version:LATEST_DOCUMENT_VERSION as CadDocument['version'],units:'mm',id:newId(),title:base,nodes:{},roots:[],sketches:{}};
 const parameters:Record<string,{expression:string;unit:'mm'|'deg'}>={},bindings:ParameterBinding[]=[];
 const features:StepFeatureOutcome[]=[],bodies:StepFeatureBody[]=[],exactFeatures:string[]=[],names=new Set<string>();
 const faceColours=importedFaceColours(k,bytes,read.bodies.map(({solid,name})=>({solid,name}))),plain:string[]=[];
 read.bodies.forEach(({solid,name,color},i)=>{
  options.progress?.({phase:'body',done:i,total});
  // Names are unique, so that the report can say which body each feature belongs to.
  let label=cleanName(name)||(total>1?`${base} ${i+1}`:base);
  for(let n=2;names.has(label);n++)label=`${cleanName(name)||base} (${n})`;
  names.add(label);
  const prefix=total>1?`b${i+1}_`:'';
  const painted=faceColours.of[i]&&bodyAndFaceColours(k.topology(solid).faces,faceColours.of[i]!,hex(color)),colour=painted?.color??hex(color)??DEFAULT_COLOR;
  if(faceColours.lost.includes(i))plain.push(label);
  let result:BodyResult;
  try{result=recogniseBody(k,solid,label,colour,hooks,used,prefix);}
  catch(error){
   // Recognition failed in the kernel (a shape it cannot mesh after filling, say): the body as imported, if that
   // works; else the file fails as `import step` would.
   if(isFatal(error))throw error;
   const reason=t`recognising its features failed in the kernel: ${error instanceof Error?error.message:String(error)}`,id=newId(),faces=k.topology(solid).faces.length;
   result={root:id,nodes:{[id]:{id,name:label,color:colour,transform:identityTransform(),kind:'exact-body',bodyVersion:1,...storedBody(k,solid,label)} as SolidNode},sketches:{},parameters:{},bindings:[],features:[{body:label,kind:'imported',label:t('the whole body, as imported'),parameters:[],outcome:'imported',reason}],body:{name:label,outcome:'imported',faces,leftover:faces,reason},exactFeatures:[]};
  }
  if(painted?.looks.length){
   const looks=paintedLooks(k,result,solid,painted.looks,hooks);
   if(looks)result.nodes={...result.nodes,[result.root]:{...result.nodes[result.root],looks} as SolidNode};else plain.push(label);
  }
  Object.assign(fragment.nodes,result.nodes);Object.assign(fragment.sketches!,result.sketches);Object.assign(parameters,result.parameters);bindings.push(...result.bindings);
  fragment.roots.push(result.root);features.push(...result.features);bodies.push(result.body);exactFeatures.push(...result.exactFeatures);
 });
 options.progress?.({phase:'body',done:total,total});
 if(Object.keys(parameters).length)fragment.parametric={version:1,parameters,bindings};
 return {fragment,report:[...stepFeatureReport(file,features,bodies),...plain.map(name=>t`${name}: the colours of its faces could not be matched to them, so it has one colour.`)],features,bodies,exactFeatures};
}

/** The colours of the imported solid's faces on the body rebuilt from it, by the names its faces have there. */
function paintedLooks(k:ExactKernel,result:BodyResult,solid:ExactSolid,looks:readonly (readonly [number,string])[],hooks:StepFeatureHooks):FaceLook[]|undefined{
 if(result.nodes[result.root].kind==='exact-body')return looks.map(([face,color])=>({face:exactFaceName(result.root,face),color}));
 try{
  const colours:(string|undefined)[]=[];for(const [face,color] of looks)colours[face]=color;
  const made=hooks.lower(scratchDoc({nodes:result.nodes,sketches:result.sketches,parameters:result.parameters,bindings:result.bindings,used:new Set()} as Build,result.root),result.root,true),found=coloursByPlace(k,made,solid,colours);
  return found?.size?[...found].filter(([face])=>isExactFaceName(face)).slice(0,MAX_FACE_LOOKS).map(([face,color])=>({face,color})):undefined;
 }catch(error){if(isFatal(error))throw error;return undefined;}
}

/** The report: per body what came in and why, per feature what was recognised and its parameters. */
export function stepFeatureReport(file:string,features:readonly StepFeatureOutcome[],bodies:readonly StepFeatureBody[]):string[]{
 const rebuilt=bodies.filter(b=>b.outcome==='rebuilt').length,partial=bodies.filter(b=>b.outcome==='partial').length;
 const lines=[t`Read ${file} into features: ${bodies.length} bodies, ${rebuilt} rebuilt from features, ${partial} in part, ${bodies.length-rebuilt-partial} as imported.`];
 const kinds:Record<StepFeatureOutcome['kind'],string>={base:t('Base'),hole:t('Hole'),pocket:t('Pocket'),'cut-out':t('Cut-out'),boss:t('Boss'),fillet:t('Fillet'),chamfer:t('Chamfer'),imported:t('Imported shape')};
 for(const body of bodies){
  const diff=body.difference?t` (volume ${small(body.difference.volume)}, box ${small(body.difference.box)} mm, difference ${Number.isNaN(body.difference.mismatch)?'–':fmt(body.difference.mismatch)} mm³)`:'';
  lines.push(body.outcome==='rebuilt'?t`${body.name}: rebuilt from features, matching the imported solid${diff}.`
   :body.outcome==='partial'?t`${body.name}: in part; ${body.leftover} of ${body.faces} faces stay the imported shape (${body.reason??''})${diff}.`
   :t`${body.name}: imported as it is (${body.reason??''}).`);
  for(const f of features.filter(f=>f.body===body.name)){
   if(f.kind==='imported'&&body.outcome==='imported')continue;
   const params=f.parameters.length?t` · parameters ${f.parameters.join(', ')}`:'';
   lines.push(f.outcome==='rebuilt'?`  ${kinds[f.kind]}: ${f.label}${params}`:t`  ${kinds[f.kind]}: ${f.label}, kept as the imported shape (${f.reason??''})`);
  }
 }
 return lines;
}

/** For tests and diagnosis: the holes of a solid as found (before they are checked), with their fill and cutter. */
export function stepHoles(k:ExactKernel,solid:ExactSolid):{through:boolean;plain:boolean;tip:boolean;segments:{kind:string;from:number;to:number;r0:number;r1:number}[];rims:{at:'mouth'|'end';size:number}[];fill:ExactSolid;cutter:ExactSolid}[]{
 return findHoles(topo(k,solid)).map(h=>({through:h.through,plain:h.plain,tip:h.tip,segments:h.segments,rims:h.rims,fill:holeFill(k,h),cutter:h.plain&&!h.rims.length?holeCutters(k,h):holeImportedCutter(k,h)}));
}
