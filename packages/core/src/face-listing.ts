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
import {commandTokens} from './command-arguments.js';
import {parseCommandPoint} from './command-arguments.js';
import type {MateBodyFaces,MateFaceGeometry} from './mates.js';

export interface FaceQuery {
 /** Top-level bodies; empty: every top-level body. */
 readonly bodies:readonly string[];
 /** Only faces of this surface kind (plane, cylinder, cone, sphere, torus, revolution, …). */
 readonly kind?:string;
 /** Sort by distance from this point (world mm) and report the distance. */
 readonly near?:Vec3;
 /** At most this many faces per body (after filtering and sorting). */
 readonly limit?:number;
}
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
const usage=()=>t('Usage: faces [all|"name"|id ...] [--kind plane|cylinder|cone|sphere|torus|…] [--near X,Y,Z].');

export function parseFacesCommand(session:CadSession,tail:string):FaceQuery&{invocation:string}{
 const tokens=commandTokens(tail),doc=session.state.document,names:string[]=[];
 let kind:string|undefined,near:Vec3|undefined;
 for(let i=0;i<tokens.length;i++){
  const token=tokens[i],word=token.value.toLowerCase();
  if(!token.quoted&&word==='--kind'){if(!tokens[i+1])throw new Error(usage());kind=tokens[++i].value.toLowerCase();if(!/^[a-z-]{2,32}$/.test(kind))throw new Error(usage());}
  else if(!token.quoted&&word==='--near'){if(!tokens[i+1])throw new Error(usage());near=parseCommandPoint(tokens[++i].value);}
  else if(!token.quoted&&word.startsWith('--'))throw new Error(usage());
  else names.push(token.value);
 }
 let bodies:string[];
 if(!names.length||names.length===1&&names[0].toLowerCase()==='all'&&!tokens.find(token=>token.value===names[0])?.quoted)bodies=[];
 else bodies=[...new Set(names.map(value=>{if(doc.roots.includes(value))return value;const matches=doc.roots.filter(id=>doc.nodes[id].name===value);if(matches.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${value}`);return matches[0];}))];
 const invocation=['faces',...bodies.map(quote),...(kind?['--kind',kind]:[]),...(near?['--near',near.join(',')]:[])].join(' ');
 return {invocation,bodies,...(kind?{kind}:{}),...(near?{near}:{})};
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
  if(query.near)faces.sort((a,b)=>a.distanceMm!-b.distanceMm!||a.number-b.number);
  if(query.limit!==undefined)faces=faces.slice(0,query.limit);
  return {id:body.id,name:body.name,faces,total:body.faces.length,unnamed:body.unnamed};
 });
}

export function formatFaceListing(bodies:readonly ListedBodyFaces[]):string{
 const p=(v:readonly number[])=>`[${v.map(n=>+n.toFixed(4)).join(', ')}]`;
 return bodies.map(body=>[
  t`${body.name} (${body.id}): ${body.faces.length} of ${body.total} faces${body.unnamed?t`, ${body.unnamed} without a stable name`:''}`,
  ...body.faces.map(f=>`  ${f.number}: ${f.name} · ${f.surface} · ${+f.areaMm2.toFixed(3)} mm²${f.radiusMm!==undefined?` · r ${+f.radiusMm.toFixed(4)} mm`:''} · ${f.axis?t`axis ${p(f.axis.origin)} ${p(f.axis.direction)}`:t`normal ${p(f.normal)} at ${p(f.point)}`}${f.distanceMm!==undefined?' · '+t`${+f.distanceMm.toFixed(4)} mm away`:''}`),
 ].join('\n')).join('\n');
}
