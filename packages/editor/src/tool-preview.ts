// SPDX-License-Identifier: BSD-3-Clause
// Quick previews of modelling tools, computed here from the body's face-tagged triangles so that they
// keep up with a finger: the strip a fillet or chamfer puts along an edge, the inner walls of a
// shell. They are drawn as a see-through overlay, never as the body: corners where several strips
// meet, faces that a large radius swallows and curved inner walls are only approximate here. The
// exact kernel's result replaces them when the drag ends.
import type {Vec3} from '@brickwright/cad-core';
import {nearestTriangle} from './body-parts.js';
import type {BodyParts} from './body-parts.js';

/** A see-through surface with the lines that outline it, in world millimetres. */
export interface ToolPreview {readonly positions:readonly number[];readonly indices:readonly number[];readonly lines:readonly (readonly Vec3[])[];
 /** Lines drawn in the warning colour: a part that lies where it may not be meant (a sketch past its face). */
 readonly warn?:readonly (readonly Vec3[])[];
 /** Freeform (prototype): `shaded` lights the blue preview so that its shape can be judged (it stays blue and see-through);
  * `exact` draws the exact result as a body is drawn. Left out: flat, as every other tool's preview. */
 readonly look?:'shaded'|'exact'|'faceted'|'deviation';
 /** Screen-sized rings anchored to small features in world space. */
 readonly locators?:readonly Vec3[];
 /** Optional per-vertex RGB colours in [0, 1] (length === positions.length), e.g. curvature display. */
 readonly colors?:readonly number[];
 /** Lines in colours of their own, over everything. */
 readonly accents?:readonly {readonly colour:string;readonly width:number;readonly lines:readonly (readonly Vec3[])[]}[];
 /** The surface's own colour, and whether bodies in front of it hide it (a wall that stands in the model). */
 readonly tint?:string;readonly depth?:boolean}
/** Where a handle can sit, and the direction in which pulling it makes the value larger. */
export interface HandleSpot {readonly at:Vec3;readonly direction:Vec3;
 /** How much the value grows per millimetre pulled, where that is not 1 (an angle: degrees). */
 readonly perMm?:number;
 /** The place of a value in the view: the arrow then sits exactly there (on the plane it moves) and follows the pointer along that line. */
 readonly on?:(value:number)=>Vec3}

const add=(a:Vec3,b:Vec3,s=1):Vec3=>[a[0]+s*b[0],a[1]+s*b[1],a[2]+s*b[2]];
const sub=(a:Vec3,b:Vec3):Vec3=>add(a,b,-1);
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=(a:Vec3):Vec3|undefined=>{const n=Math.hypot(...a);return n>1e-12?[a[0]/n,a[1]/n,a[2]/n]:undefined;};

/** An edge at one of its points: the directions along the edge and into its two faces, away from it. */
export interface EdgeFrame {readonly point:Vec3;readonly along:Vec3;readonly a:Vec3;readonly b:Vec3}
export interface EdgeFrames {
 /** One frame per edge point. */
 readonly frames:readonly EdgeFrame[];
 readonly middle:EdgeFrame;
 readonly closed:boolean;
}

/** The frames of the body's edges, worked out once per edge. */
export function createEdgeFrames(parts:BodyParts){
 const {mesh}=parts,known=new Map<number,EdgeFrames|undefined>(),triangles=new Map<number,number[]>();
 const index=new Map(parts.faces.map((face,i)=>[face.name,i]));
 const trianglesOf=(face:number)=>{
  let list=triangles.get(face);
  if(!list){list=[];for(let k=0;k<mesh!.face.length;k++)if(mesh!.face[k]===face)list.push(k);triangles.set(face,list);}
  return list;
 };
 const corner=(i:number):Vec3=>[mesh!.positions[3*i],mesh!.positions[3*i+1],mesh!.positions[3*i+2]];
 /** The direction from an edge point into a face: in the face's plane there, square to the edge. */
 function into(face:number,at:Vec3,along:Vec3):Vec3|undefined{
  const {triangle}=nearestTriangle(mesh!.positions,mesh!.indices,at,trianglesOf(face));if(triangle<0)return undefined;
  const [p,q,r]=[0,1,2].map(i=>corner(mesh!.indices[3*triangle+i]));
  const normal=unit(cross(sub(q,p),sub(r,p))),side=normal&&unit(cross(normal,along));if(!side)return undefined;
  // Towards the corner of the triangle that lies furthest from the edge.
  const reach=[p,q,r].map(c=>dot(sub(c,at),side)).reduce((a,b)=>Math.abs(b)>Math.abs(a)?b:a,0);
  return reach<0?[-side[0],-side[1],-side[2]]:side;
 }
 return (edge:number):EdgeFrames|undefined=>{
  if(known.has(edge))return known.get(edge);
  let result:EdgeFrames|undefined;
  const given=parts.edges[edge],faces=given?.reference?.faces.map(name=>index.get(name));
  if(mesh&&given&&given.points.length>1&&faces&&faces[0]!==undefined&&faces[1]!==undefined){
   const points=given.points,segments=points.slice(1).map((q,i)=>{
    const p=points[i],along=unit(sub(q,p)),at:Vec3=[(p[0]+q[0])/2,(p[1]+q[1])/2,(p[2]+q[2])/2];if(!along)return undefined;
    const a=into(faces[0]!,at,along),b=into(faces[1]!,at,along);
    return a&&b?{point:at,along,a,b}:undefined;
   });
   if(segments.every(segment=>segment)){
    const all=segments as EdgeFrame[],closed=Math.hypot(...sub(points[0],points[points.length-1]))<1e-6;
    const mean=(p:Vec3,q:Vec3)=>unit(add(p,q))??p;
    const frames=points.map((point,i):EdgeFrame=>{
     const before=all[i-1]??(closed?all[all.length-1]:all[0]),after=all[i]??(closed?all[0]:all[all.length-1]);
     return {point,along:mean(before.along,after.along),a:mean(before.a,after.a),b:mean(before.b,after.b)};
    });
    result={frames,middle:all[Math.floor(all.length/2)],closed};
   }
  }
  known.set(edge,result);return result;
 };
}

/** Edges whose faces run on smoothly have nothing to round. */
const usable=(a:Vec3,b:Vec3)=>{const c=dot(a,b);return c>-.9998&&c<.9998;};
const bisector=({a,b}:EdgeFrame):Vec3=>unit(add(a,b))??a;
/** The handle of a fillet or chamfer: pulled from the edge towards where the surface moves. */
export const edgeSpot=(edge:EdgeFrames):HandleSpot=>({at:edge.middle.point,direction:bisector(edge.middle)});

function strip(rows:readonly (readonly Vec3[])[]):{positions:number[];indices:number[]}{
 const positions=rows.flat(2) as number[],indices:number[]=[],width=rows[0]?.length??0;
 for(let i=0;i+1<rows.length;i++)for(let j=0;j+1<width;j++){const p=i*width+j;indices.push(p,p+1,p+width,p+1,p+width+1,p+width);}
 return {positions,indices};
}
export function mergePreviews(previews:readonly ToolPreview[]):ToolPreview{
 const positions:number[]=[],indices:number[]=[],lines:(readonly Vec3[])[]=[];
 for(const preview of previews){const base=positions.length/3;for(const v of preview.positions)positions.push(v);for(const i of preview.indices)indices.push(base+i);lines.push(...preview.lines);}
 return {positions,indices,lines};
}
/** The strip of a fillet of radius `size` or a chamfer along one edge. A chamfer's setbacks on the edge's
 * two faces (in the order of its reference) come from `legs`, by default `size` on both. */
export function edgeTreatmentPreview(edge:EdgeFrames,kind:'round'|'bevel',size:number,legs:(between:number)=>readonly [number,number]=()=>[size,size],steps=8):ToolPreview|undefined{
 if(!edge.frames.every(({a,b})=>usable(a,b)))return undefined;
 const rows=edge.frames.map(frame=>{
  const {point,a,b}=frame;
  if(kind==='bevel'){const [onA,onB]=legs(Math.acos(Math.max(-1,Math.min(1,dot(a,b)))));return [add(point,a,onA),add(point,b,onB)];}
  // The arc touches both faces: tan(half the angle) gives where, sin gives its centre.
  const half=Math.acos(Math.max(-1,Math.min(1,dot(a,b))))/2,reach=size/Math.tan(half),centre=add(point,bisector(frame),size/Math.sin(half));
  const from=sub(add(point,a,reach),centre),to=sub(add(point,b,reach),centre),angle=Math.PI-2*half;
  return Array.from({length:steps+1},(_,i)=>{const t=i/steps,u=Math.sin((1-t)*angle)/Math.sin(angle),v=Math.sin(t*angle)/Math.sin(angle);return add(add(centre,from,u),to,v);});
 });
 return {...strip(rows),lines:[rows.map(row=>row[0]),rows.map(row=>row[row.length-1])]};
}

/** The least-norm vector m with m·n = value for up to a few directions (least squares when they conflict). */
function solveOffsets(given:readonly {normal:Vec3;value:number}[]):Vec3{
 const m=[[1e-4,0,0],[0,1e-4,0],[0,0,1e-4]],v=[0,0,0];
 for(const {normal,value} of given)for(let i=0;i<3;i++){v[i]+=normal[i]*value;for(let j=0;j<3;j++)m[i][j]+=normal[i]*normal[j];}
 const [a,b,c]=m as Vec3[],w=v as Vec3,det=dot(a,cross(b,c));
 return [dot(w,cross(b,c))/det,dot(a,cross(w,c))/det,dot(a,cross(b,w))/det];
}
/**
 * The inner walls of a shell, for any wall thickness: every corner of the body moves inwards by the
 * thickness from each closed face it touches, and along the open ones; a negative thickness moves them
 * outwards. Returns undefined without a mesh.
 */
export function createHollowPreview(parts:BodyParts,open:ReadonlySet<number>):((thickness:number)=>ToolPreview)|undefined{
 const {mesh}=parts;if(!mesh)return undefined;
 const ids=new Map<string,number>(),points:Vec3[]=[],normals:{normal:Vec3;value:number;sum:Vec3}[][]=[];
 const id=(i:number)=>{
  const p:Vec3=[mesh.positions[3*i],mesh.positions[3*i+1],mesh.positions[3*i+2]],key=p.map(v=>Math.round(v*1e3)).join(',');
  let found=ids.get(key);if(found===undefined){found=points.length;ids.set(key,found);points.push(p);normals.push([]);}return found;
 };
 const walls:number[]=[],rim=new Map<string,[number,number]>();
 for(let k=0;k<mesh.face.length;k++){
  const corners=[0,1,2].map(i=>id(mesh.indices[3*k+i])),[p,q,r]=corners.map(c=>points[c]),normal=unit(cross(sub(q,p),sub(r,p)));if(!normal)continue;
  const value=open.has(mesh.face[k])?0:-1;
  for(const c of corners){
   // Facets of one curved face count as one direction.
   const same=normals[c].find(other=>other.value===value&&dot(other.normal,normal)>.9);
   if(same){same.sum=add(same.sum,normal);same.normal=unit(same.sum)??same.normal;}else normals[c].push({normal,value,sum:normal});
  }
  if(value)walls.push(corners[0],corners[2],corners[1]);
  else for(let i=0;i<3;i++){const u=corners[i],v=corners[(i+1)%3],back=`${v},${u}`;if(rim.has(back))rim.delete(back);else rim.set(`${u},${v}`,[u,v]);}
 }
 const moves=normals.map(solveOffsets),count=points.length;
 return thickness=>{
  const inner=points.map((p,i)=>add(p,moves[i],thickness)),indices=walls.map(i=>count+i),lines:Vec3[][]=[];
  for(const [u,v] of rim.values()){indices.push(u,v,count+u,v,count+v,count+u);lines.push([inner[u],inner[v]]);}
  return {positions:[...points,...inner].flat(),indices,lines};
 };
}
/** Handles of a shell: at the rim of an open face, pulled inwards from the outer wall. */
export function rimSpots(parts:BodyParts,open:ReadonlySet<number>,frames:(edge:number)=>EdgeFrames|undefined):HandleSpot[]{
 const names=new Set([...open].map(face=>parts.faces[face]?.name));
 return parts.edges.flatMap((edge,i)=>{
  const at=edge.reference?.faces.findIndex(name=>names.has(name))??-1;if(at<0||names.has(edge.reference!.faces[1-at]))return [];
  const frame=frames(i);return frame?[{at:frame.middle.point,direction:at===0?frame.middle.a:frame.middle.b}]:[];
 });
}

/** What a draft turns about: a point of the plane that keeps its size, and the way the body gets narrower. */
export interface PullPlane {readonly origin:Vec3;readonly along:Vec3}
/** The face's outward direction at a point of triangle `k`, square to the pull; undefined for faces across it. */
function lateral(normal:Vec3,along:Vec3):Vec3|undefined{const side=sub(normal,[along[0]*dot(normal,along),along[1]*dot(normal,along),along[2]*dot(normal,along)] as Vec3);return Math.hypot(...side)>.05?unit(side):undefined;}
/** Chosen faces tilted about the plane, for any angle (degrees), and where an arrow can pull them. */
export function createDraftPreview(parts:BodyParts,faces:ReadonlySet<number>,plane:PullPlane):{at(angle:number):ToolPreview;spots:readonly HandleSpot[]}|undefined{
 const {mesh}=parts;if(!mesh)return undefined;
 const corners:{point:Vec3;side:Vec3;height:number}[]=[],indices:number[]=[],ids=new Map<string,number>(),spots:HandleSpot[]=[];
 for(const face of faces){
  let top:{point:Vec3;side:Vec3;height:number}|undefined,sum:Vec3=[0,0,0],count=0;
  const own:number[]=[];
  for(let k=0;k<mesh.face.length;k++)if(mesh.face[k]===face){
   const at=[0,1,2].map(i=>{const v=3*mesh.indices[3*k+i];return [mesh.positions[v],mesh.positions[v+1],mesh.positions[v+2]] as Vec3;}),normal=unit(cross(sub(at[1],at[0]),sub(at[2],at[0]))),side=normal&&lateral(normal,plane.along);
   if(!side)continue;
   for(const point of at){
    const key=`${face}:${point.map(v=>Math.round(v*1e3)).join()}`;let id=ids.get(key);
    if(id===undefined){id=corners.length;ids.set(key,id);corners.push({point,side,height:dot(sub(point,plane.origin),plane.along)});own.push(id);}
    else corners[id].side=unit(add(corners[id].side,side))??side;
    indices.push(id);
   }
  }
  for(const id of own){const corner=corners[id];if(!top||Math.abs(corner.height)>Math.abs(top.height)+1e-4)top=corner;}
  // The arrow sits at the middle of the side furthest from the plane, where the tilt moves most.
  if(top)for(const id of own)if(Math.abs(corners[id].height-top.height)<1e-3){sum=add(sum,corners[id].point);count++;}
  if(top&&Math.abs(top.height)>1e-6){const flat=parts.faces[face].surface==='plane',point=flat?sum.map(v=>v/count) as Vec3:top.point,away=Math.sign(top.height);spots.push({at:point,direction:top.side.map(v=>-v*away) as Vec3,perMm:180/Math.PI/Math.abs(top.height)});}
 }
 return {spots,at(angle){
  const turn=Math.tan(Math.max(-89,Math.min(89,angle))*Math.PI/180);
  return {positions:corners.flatMap(({point,side,height})=>add(point,side,-height*turn)),indices,lines:[]};
 }};
}
/** Faces that still stick in a mould pulled along the plane's direction: upright ones, and those that lean
 * the wrong way. The face that keeps its size lies on the parting plane and does not count. */
export function stickingFaces(parts:BodyParts,plane:PullPlane):number[]{
 return parts.faces.flatMap((face,i)=>{
  if(face.surface==='plane'){const lean=dot(unit(face.normal)??face.normal,plane.along);return lean>.008||lean<-.9999&&Math.abs(dot(sub(face.point,plane.origin),plane.along))<1e-6?[]:[i];}
  return face.surface==='cylinder'&&face.axis&&Math.abs(Math.abs(dot(unit(face.axis.direction)??plane.along,plane.along))-1)<1e-6?[i]:[];
 });
}

/** Round steps: 1, 2 or 5 times a power of ten, at least `smallest`. */
export function roundStep(least:number,smallest=.1):number{
 const wanted=Math.max(least,smallest),power=10**Math.floor(Math.log10(wanted)+1e-9);
 const step=[1,2,5,10].find(n=>n*power>=wanted*(1-1e-9))!*power;return Number(step.toPrecision(1));
}
/** The lengths of the box around a body's edges. */
function extent(parts:BodyParts):number[]{
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const edge of parts.edges)for(const p of edge.points)for(let i=0;i<3;i++){min[i]=Math.min(min[i],p[i]);max[i]=Math.max(max[i],p[i]);}
 return max.map((v,i)=>v-min[i]);
}
export const longestSide=(parts:BodyParts):number=>{const side=Math.max(...extent(parts));return side>0?side:Infinity;};
/** A fitting first value for a body: about a tenth of its smallest side, rounded down to a round number. */
export function firstSize(parts:BodyParts,share=.1):number{
 const least=Math.min(...extent(parts))*share;if(!(least>0&&least<Infinity))return 1;
 const power=10**Math.floor(Math.log10(least)+1e-9),size=[5,2,1].find(n=>n*power<=least*(1+1e-9))!*power;
 return Number(Math.min(10,Math.max(.1,size)).toPrecision(1));
}
