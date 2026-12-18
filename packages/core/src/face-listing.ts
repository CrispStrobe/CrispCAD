// SPDX-License-Identifier: BSD-3-Clause
/**
 * `faces ["body"|id ...] [--kind plane|cylinder|…] [--near X,Y,Z]`: the exact faces of bodies with
 * their stable names (the names `mate`, `datum`, `tolerance` and edge references use), from the
 * exact kernel's `faces` operation. Read-only. `--near` measures the distance from a point to each
 * face on the kernel's face-by-face mesh (to the face's surface when the kernel gives no mesh) and
 * sorts the faces nearest first.
 */
import {t} from './i18n.js';
import type {CadSession} from './session.js';
import type {Vec3} from './document.js';
import {commandNumber,commandTokens,parseCommandPoint} from './command-arguments.js';
import type {MateBodyFaces,MateFaceGeometry} from './mates.js';
import type {ExactBodyEdgesReport} from './exact-commands.js';
import {formatEdgeReference} from './exact-edge-references.js';

export interface FilterBox {readonly min:Vec3;readonly max:Vec3}
export interface FaceQuery {
 /** Top-level bodies; empty: every top-level body. */
 readonly bodies:readonly string[];
 /** Only faces of this surface kind (plane, cylinder, cone, sphere, torus, revolution, …). */
 readonly kind?:string;
 /** Only faces whose normal (or axis direction for round faces) aligns with this direction. */
 readonly direction?:Vec3;
 /** Only round faces with radius in [minRadiusMm, maxRadiusMm]. */
 readonly minRadiusMm?:number;
 readonly maxRadiusMm?:number;
 /** Only faces whose sample point lies inside this world axis-aligned box (mm). */
 readonly box?:FilterBox;
 /** Sort by distance from this point (world mm) and report the distance. */
 readonly near?:Vec3;
 /** At most this many faces per body (after filtering and sorting). */
 readonly limit?:number;
}
export interface EdgeQuery {
 /** Only edges of this curve kind (line, circle, arc, ellipse, spline, …). */
 readonly kind?:string;
 /** Only straight edges parallel to this direction. */
 readonly direction?:Vec3;
 /** Only circular/arc edges with radius in [minRadiusMm, maxRadiusMm]. */
 readonly minRadiusMm?:number;
 readonly maxRadiusMm?:number;
 /** Only edges whose sampled points lie inside this world axis-aligned box (mm). */
 readonly box?:FilterBox;
 /** Sort by distance from this point (world mm) and report the distance. */
 readonly near?:Vec3;
 /** At most this many edges per body (after filtering and sorting). */
 readonly limit?:number;
}
export interface ListedEdge {
 readonly number:number;
 readonly curve:string;
 readonly lengthMm:number;
 readonly start:Vec3;
 readonly mid:Vec3;
 readonly end:Vec3;
 readonly direction?:Vec3;
 readonly radiusMm?:number;
 readonly reference?:string;
 readonly unreferable?:'unnamed'|'seam';
 readonly distanceMm?:number;
}
export interface ListedBodyEdges {readonly id:string;readonly name:string;readonly edges:readonly ListedEdge[];readonly total:number}
export interface ListedFace {
 /** 1-based, in kernel order: the number `mate` accepts for this body. */
 readonly number:number;
 /** The stable face name (node:f2 style). */
 readonly name:string;
 readonly surface:string;
 readonly areaMm2:number;
 readonly point:Vec3;
 readonly normal:Vec3;
 readonly radiusMm?:number;
 readonly axis?:{origin:Vec3;direction:Vec3};
 /** With `near`: the distance from the point to the face. */
 readonly distanceMm?:number;
 /** How the distance was measured: on the face's mesh, or to its unbounded surface. */
 readonly distanceFrom?:'mesh'|'surface';
}
export interface ListedBodyFaces {readonly id:string;readonly name:string;readonly faces:readonly ListedFace[];readonly total:number;readonly unnamed:number}

const quote=(value:string)=>/^[A-Za-z0-9_.:-]+$/.test(value)?value:'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
const usage=()=>t('Usage: faces [all|"name"|id ...] [--kind plane|cylinder|cone|sphere|torus|…] [--direction +z|-z|X,Y,Z] [--min-radius mm] [--max-radius mm] [--box x1,y1,z1,x2,y2,z2] [--near X,Y,Z].');
const AXES:Record<string,Vec3>={'+x':[1,0,0],x:[1,0,0],'-x':[-1,0,0],'+y':[0,1,0],y:[0,1,0],'-y':[0,-1,0],'+z':[0,0,1],z:[0,0,1],'-z':[0,0,-1]};
/** Parses a direction filter (`+x`/`-z` or `[dx, dy, dz]` / `"dx,dy,dz"`) to a unit vector. */
export function parseDirectionFilter(raw:string|readonly number[]):Vec3{
 const v=typeof raw==='string'?(AXES[raw.trim().toLowerCase()]??parseCommandPoint(raw)):(Array.isArray(raw)&&raw.length===3&&raw.every(n=>typeof n==='number'&&Number.isFinite(n))?raw as unknown as Vec3:undefined);
 if(!v)throw new Error(t`Invalid ${'direction'}`);
 const l=Math.hypot(v[0],v[1],v[2]);if(l<1e-9)throw new Error(t`Invalid ${'direction'}`);
 return [v[0]/l,v[1]/l,v[2]/l];
}
/** Parses an axis-aligned filter box (`[minX, minY, minZ, maxX, maxY, maxZ]` or `"x1,y1,z1,x2,y2,z2"`). */
export function parseBoxFilter(raw:string|readonly number[]):FilterBox{
 const nums=typeof raw==='string'?raw.split(',').map(s=>commandNumber(s.trim())):Array.isArray(raw)?raw:undefined;
 if(!nums||nums.length!==6||nums.some(n=>typeof n!=='number'||!Number.isFinite(n)))throw new Error(t`Invalid ${'box'}`);
 return {min:[Math.min(nums[0],nums[3]),Math.min(nums[1],nums[4]),Math.min(nums[2],nums[5])],max:[Math.max(nums[0],nums[3]),Math.max(nums[1],nums[4]),Math.max(nums[2],nums[5])]};
}

export function parseFacesCommand(session:CadSession,tail:string):FaceQuery&{invocation:string}{
 const tokens=commandTokens(tail),doc=session.state.document,names:string[]=[];
 let kind:string|undefined,direction:Vec3|undefined,minRadiusMm:number|undefined,maxRadiusMm:number|undefined,box:FilterBox|undefined,near:Vec3|undefined;
 for(let i=0;i<tokens.length;i++){
  const token=tokens[i],word=token.value.toLowerCase();
  if(!token.quoted&&word==='--kind'){if(!tokens[i+1])throw new Error(usage());kind=tokens[++i].value.toLowerCase();if(!/^[a-z-]{2,32}$/.test(kind))throw new Error(usage());}
  else if(!token.quoted&&word==='--direction'){if(!tokens[i+1])throw new Error(usage());direction=parseDirectionFilter(tokens[++i].value);}
  else if(!token.quoted&&word==='--min-radius'){if(!tokens[i+1])throw new Error(usage());minRadiusMm=commandNumber(tokens[++i].value);if(minRadiusMm<0)throw new Error(usage());}
  else if(!token.quoted&&word==='--max-radius'){if(!tokens[i+1])throw new Error(usage());maxRadiusMm=commandNumber(tokens[++i].value);if(maxRadiusMm<0)throw new Error(usage());}
  else if(!token.quoted&&word==='--box'){if(!tokens[i+1])throw new Error(usage());box=parseBoxFilter(tokens[++i].value);}
  else if(!token.quoted&&word==='--near'){if(!tokens[i+1])throw new Error(usage());near=parseCommandPoint(tokens[++i].value);}
  else if(!token.quoted&&word.startsWith('--'))throw new Error(usage());
  else names.push(token.value);
 }
 let bodies:string[];
 if(!names.length||names.length===1&&names[0].toLowerCase()==='all'&&!tokens.find(token=>token.value===names[0])?.quoted)bodies=[];
 else bodies=[...new Set(names.map(value=>{if(doc.roots.includes(value))return value;const matches=doc.roots.filter(id=>doc.nodes[id].name===value);if(matches.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${value}`);return matches[0];}))];
 const invocation=['faces',...bodies.map(quote),...(kind?['--kind',kind]:[]),...(direction?['--direction',direction.join(',')]:[]),...(minRadiusMm!==undefined?['--min-radius',String(minRadiusMm)]:[]),...(maxRadiusMm!==undefined?['--max-radius',String(maxRadiusMm)]:[]),...(box?['--box',[...box.min,...box.max].join(',')]:[]),...(near?['--near',near.join(',')]:[])].join(' ');
 return {invocation,bodies,...(kind?{kind}:{}),...(direction?{direction}:{}),...(minRadiusMm!==undefined?{minRadiusMm}:{}),...(maxRadiusMm!==undefined?{maxRadiusMm}:{}),...(box?{box}:{}),...(near?{near}:{})};
}

const sub=(a:readonly number[],b:readonly number[]):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const length=(a:readonly number[])=>Math.hypot(a[0],a[1],a[2]);
/** Distance from p to triangle abc (Ericson, Real-Time Collision Detection, 5.1.5). */
function triangleDistance(p:Vec3,a:Vec3,b:Vec3,c:Vec3):number{
 const ab=sub(b,a),ac=sub(c,a),ap=sub(p,a),d1=dot(ab,ap),d2=dot(ac,ap);
 if(d1<=0&&d2<=0)return length(ap);
 const bp=sub(p,b),d3=dot(ab,bp),d4=dot(ac,bp);
 if(d3>=0&&d4<=d3)return length(bp);
 const vc=d1*d4-d3*d2;
 if(vc<=0&&d1>=0&&d3<=0){const v=d1/(d1-d3);return length(sub(p,[a[0]+v*ab[0],a[1]+v*ab[1],a[2]+v*ab[2]]));}
 const cp=sub(p,c),d5=dot(ab,cp),d6=dot(ac,cp);
 if(d6>=0&&d5<=d6)return length(cp);
 const vb=d5*d2-d1*d6;
 if(vb<=0&&d2>=0&&d6<=0){const w=d2/(d2-d6);return length(sub(p,[a[0]+w*ac[0],a[1]+w*ac[1],a[2]+w*ac[2]]));}
 const va=d3*d6-d5*d4;
 if(va<=0&&d4-d3>=0&&d5-d6>=0){const w=(d4-d3)/((d4-d3)+(d5-d6));return length(sub(p,[b[0]+w*(c[0]-b[0]),b[1]+w*(c[1]-b[1]),b[2]+w*(c[2]-b[2])]));}
 const denominator=1/(va+vb+vc),v=vb*denominator,w=vc*denominator;
 return length(sub(p,[a[0]+ab[0]*v+ac[0]*w,a[1]+ab[1]*v+ac[1]*w,a[2]+ab[2]*v+ac[2]*w]));
}
/** Distance to the face's unbounded surface where the kernel describes it; else to its point. */
function surfaceDistance(p:Vec3,face:MateFaceGeometry):number{
 if(face.surface==='plane')return Math.abs(dot(sub(p,face.point),face.normal)/(length(face.normal)||1));
 if(face.axis&&face.radius!==undefined&&face.surface==='cylinder'){
  const d=face.axis.direction,n=length(d)||1,v=sub(p,face.axis.origin),along=dot(v,d)/n;
  return Math.abs(Math.sqrt(Math.max(0,dot(v,v)-along*along))-face.radius);
 }
 if(face.surface==='sphere'&&face.radius!==undefined&&face.axis)return Math.abs(length(sub(p,face.axis.origin))-face.radius);
 return length(sub(p,face.point));
}

/** The faces the query asks for, from the kernel's `faces` result (with `faceMesh` for `near`). */
export function listFaces(found:readonly MateBodyFaces[],query:Omit<FaceQuery,'bodies'>={}):ListedBodyFaces[]{
 return found.map(body=>{
  const distances=new Map<number,number>();
  if(query.near&&body.mesh){
   const {positions,indices,face}=body.mesh,vertex=(i:number):Vec3=>[positions[3*i],positions[3*i+1],positions[3*i+2]];
   for(let tri=0;tri<face.length;tri++){
    const index=face[tri];if(index<0)continue;
    const distance=triangleDistance(query.near,vertex(indices[3*tri]),vertex(indices[3*tri+1]),vertex(indices[3*tri+2]));
    if(!(distances.get(index)!<=distance))distances.set(index,distance);
   }
  }
  let faces:ListedFace[]=body.faces.map((f,i)=>{
   const distance=query.near?distances.get(i)??surfaceDistance(query.near,f):undefined;
   return {number:i+1,name:f.name,surface:f.surface,areaMm2:f.area,point:[...f.point] as Vec3,normal:[...f.normal] as Vec3,
    ...(f.radius!==undefined?{radiusMm:f.radius}:{}),...(f.axis?{axis:{origin:[...f.axis.origin] as Vec3,direction:[...f.axis.direction] as Vec3}}:{}),
    ...(distance!==undefined?{distanceMm:distance,distanceFrom:distances.has(i)?'mesh' as const:'surface' as const}:{})};
  });
  if(query.kind)faces=faces.filter(f=>f.surface===query.kind);
  if(query.direction){
   const d=query.direction,dl=length(d)||1,u:Vec3=[d[0]/dl,d[1]/dl,d[2]/dl];
   faces=faces.filter(f=>{
    if(f.axis&&f.surface!=='plane'){const al=length(f.axis.direction)||1;return Math.abs(dot(f.axis.direction,u)/al)>=0.99;}
    const nl=length(f.normal)||1;return dot(f.normal,u)/nl>=0.99;
   });
  }
  if(query.minRadiusMm!==undefined)faces=faces.filter(f=>f.radiusMm!==undefined&&f.radiusMm>=query.minRadiusMm!-1e-6);
  if(query.maxRadiusMm!==undefined)faces=faces.filter(f=>f.radiusMm!==undefined&&f.radiusMm<=query.maxRadiusMm!+1e-6);
  if(query.box){
   const {min,max}=query.box,eps=1e-4;
   faces=faces.filter(f=>f.point[0]>=min[0]-eps&&f.point[0]<=max[0]+eps&&f.point[1]>=min[1]-eps&&f.point[1]<=max[1]+eps&&f.point[2]>=min[2]-eps&&f.point[2]<=max[2]+eps);
  }
  if(query.near)faces.sort((a,b)=>a.distanceMm!-b.distanceMm!||a.number-b.number);
  if(query.limit!==undefined)faces=faces.slice(0,query.limit);
  return {id:body.id,name:body.name,faces,total:body.faces.length,unnamed:body.unnamed};
 });
}

function edgeRadius(curve:string,lengthMm:number,points:readonly (readonly number[])[]):number|undefined{
 const k=curve.toLowerCase();
 if(k!=='circle'&&k!=='arc'&&!k.includes('circle'))return undefined;
 if(points.length>=2){
  const a=points[0],b=points[points.length-1];
  if(Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])<1e-3&&lengthMm>1e-6)return lengthMm/(2*Math.PI);
 }
 if(points.length>=3){
  const a=points[0],m=points[Math.floor(points.length/2)],b=points[points.length-1];
  const ab=sub(m,a),ac=sub(b,a),bc=sub(b,m);
  const cr=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]];
  const denom=2*length(cr);
  if(denom>1e-9)return (length(ab)*length(ac)*length(bc))/denom;
 }
 return undefined;
}
/** Filters and sorts exact edges by curve kind, direction, radius, world box, and distance to a point (P33). */
export function listEdges(found:readonly ExactBodyEdgesReport[],query:EdgeQuery={}):ListedBodyEdges[]{
 const eps=1e-4;
 return found.map(body=>{
  let edges:ListedEdge[]=body.edges.map(e=>{
   const pts=e.points.length?e.points:[[0,0,0]];
   const start=[pts[0][0],pts[0][1],pts[0][2]] as Vec3;
   const end=[pts[pts.length-1][0],pts[pts.length-1][1],pts[pts.length-1][2]] as Vec3;
   const m=pts[Math.floor(pts.length/2)],mid=[m[0],m[1],m[2]] as Vec3;
   let direction:Vec3|undefined;
   if(e.curve.toLowerCase()==='line'){const dv=sub(end,start),dl=length(dv);if(dl>1e-9)direction=[dv[0]/dl,dv[1]/dl,dv[2]/dl];}
   const radiusMm=edgeRadius(e.curve,e.length,pts);
   let distanceMm:number|undefined;
   if(query.near){
    distanceMm=Infinity;
    for(const p of pts){const d=Math.hypot(p[0]-query.near[0],p[1]-query.near[1],p[2]-query.near[2]);if(d<distanceMm)distanceMm=d;}
   }
   return {number:e.number,curve:e.curve,lengthMm:e.length,start,mid,end,...(direction?{direction}:{}),...(radiusMm!==undefined?{radiusMm}:{}),...(e.reference?{reference:formatEdgeReference(e.reference)}:{}),...(e.unreferable?{unreferable:e.unreferable}:{}),...(distanceMm!==undefined?{distanceMm}:{})};
  });
  if(query.kind){const k=query.kind.toLowerCase();edges=edges.filter(e=>e.curve.toLowerCase()===k);}
  if(query.direction){
   const d=query.direction,dl=length(d)||1,u:Vec3=[d[0]/dl,d[1]/dl,d[2]/dl];
   edges=edges.filter(e=>e.direction!==undefined&&Math.abs(dot(e.direction,u))>=0.99);
  }
  if(query.minRadiusMm!==undefined)edges=edges.filter(e=>e.radiusMm!==undefined&&e.radiusMm>=query.minRadiusMm!-1e-6);
  if(query.maxRadiusMm!==undefined)edges=edges.filter(e=>e.radiusMm!==undefined&&e.radiusMm<=query.maxRadiusMm!+1e-6);
  if(query.box){
   const {min,max}=query.box;
   const inside=(p:Vec3)=>p[0]>=min[0]-eps&&p[0]<=max[0]+eps&&p[1]>=min[1]-eps&&p[1]<=max[1]+eps&&p[2]>=min[2]-eps&&p[2]<=max[2]+eps;
   edges=edges.filter(e=>inside(e.start)&&inside(e.mid)&&inside(e.end));
  }
  if(query.near)edges.sort((a,b)=>a.distanceMm!-b.distanceMm!||a.number-b.number);
  if(query.limit!==undefined)edges=edges.slice(0,query.limit);
  return {id:body.id,name:body.name,edges,total:body.edges.length};
 });
}
export function formatEdgeListing(bodies:readonly ListedBodyEdges[]):string{
 const p=(v:readonly number[])=>`[${v.map(n=>+n.toFixed(4)).join(', ')}]`;
 return bodies.map(body=>[
  t`${body.name} (${body.id}): ${body.edges.length} of ${body.total} edges`,
  ...body.edges.map(e=>`  ${e.number}: ${e.curve} · ${+e.lengthMm.toFixed(3)} mm${e.radiusMm!==undefined?` · r ${+e.radiusMm.toFixed(4)} mm`:''}${e.direction?` · dir ${p(e.direction)}`:''} · ${p(e.start)} → ${p(e.end)}${e.reference?` · ${e.reference}`:''}${e.distanceMm!==undefined?' · '+t`${+e.distanceMm.toFixed(4)} mm away`:''}`),
 ].join('\n')).join('\n');
}

export function formatFaceListing(bodies:readonly ListedBodyFaces[]):string{
 const p=(v:readonly number[])=>`[${v.map(n=>+n.toFixed(4)).join(', ')}]`;
 return bodies.map(body=>[
  t`${body.name} (${body.id}): ${body.faces.length} of ${body.total} faces${body.unnamed?t`, ${body.unnamed} without a stable name`:''}`,
  ...body.faces.map(f=>`  ${f.number}: ${f.name} · ${f.surface} · ${+f.areaMm2.toFixed(3)} mm²${f.radiusMm!==undefined?` · r ${+f.radiusMm.toFixed(4)} mm`:''} · ${f.axis?t`axis ${p(f.axis.origin)} ${p(f.axis.direction)}`:t`normal ${p(f.normal)} at ${p(f.point)}`}${f.distanceMm!==undefined?' · '+t`${+f.distanceMm.toFixed(4)} mm away`:''}`),
 ].join('\n')).join('\n');
}
