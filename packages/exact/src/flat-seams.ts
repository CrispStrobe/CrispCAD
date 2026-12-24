// SPDX-License-Identifier: BSD-3-Clause
// Rounds and bevels on bodies with flat faces side by side in one plane, such as the top of a straight loft. Where a rounded
// edge runs across such a seam, the kernel's result often has a face it cannot turn into triangles, or it fails. With the
// faces in one plane made one face it works. Edges and faces are chosen by the source's own names and numbers, so this is
// only done where the direct way fails.
import {EXACT_DISPLAY_TOLERANCE,meshFaces} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactSolid,ExactTopology,Vec3} from '@crispcad/exact-kernel';
import {displayTessellation} from './display-mesh.js';

type EdgeChoice=Parameters<ExactKernel['fillet']>[2];
type P3=readonly number[];
const sub=(a:P3,b:P3)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a:P3,b:P3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a:P3,b:P3)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],size=(a:P3)=>Math.hypot(a[0],a[1],a[2]);
/** Bodies with more faces than this are left to the kernel. */
const MAX_FACES=500;

const straight=(points:readonly P3[])=>{const a=points[0],way=sub(points[points.length-1],a),length=size(way);return length>0&&points.every(p=>size(cross(sub(p,a),way))/length<1e-7*Math.max(1,length));};
/** The edges between two flat faces in one plane, or undefined when there are none or a face or an edge is curved. */
export function flatSeams({edges,faces}:ExactTopology):Set<number>|undefined{
 if(faces.length>MAX_FACES||edges.some(e=>e.faces.length!==2||!straight(e.points)))return undefined;
 // The kernel calls some flat faces and straight edges free-form: a face between straight edges in one plane is flat.
 const corners:P3[][]=faces.map(()=>[]);for(const e of edges)for(const f of e.faces)corners[f].push(e.points[0],e.points[e.points.length-1]);
 const reach=Math.max(1,...corners.flat().map(size)),near=1e-7*reach;
 if(faces.some((face,i)=>corners[i].some(p=>Math.abs(dot(sub(p,face.point),face.normal))>near)))return undefined;
 const seams=new Set<number>();edges.forEach((e,i)=>{const [a,b]=e.faces.map(f=>faces[f].normal);if(dot(a,b)>0&&size(cross(a,b))<1e-7)seams.add(i);});
 return seams.size?seams:undefined;
}
/** The body with its faces in one plane made one, and the chosen edges on it; undefined where that is not certain. */
function merged(k:ExactKernel,source:ExactSolid,before:ExactTopology,seams:ReadonlySet<number>,choice:EdgeChoice):{solid:ExactSolid;edges:EdgeChoice}|undefined{
 const mesh=displayTessellation(k,source,''),form=meshFaces(mesh.positions,mesh.indices),volume=k.volume(source);
 let solid=k.polyhedron(form.points,form.faces.map(f=>f.holes.length?f:f.outer),{tolerance:2e-5});
 if(!k.isValid(solid)||Math.abs(k.volume(solid)-volume)>1e-6*volume)return undefined;
 const after=k.topology(solid),near=1e-5*Math.max(1,...form.points.map(size)),ends=(e:ExactTopology['edges'][number])=>[e.points[0],e.points[e.points.length-1]] as const;
 // Which edge now runs where each edge ran.
 const parts=new Map<number,number[]>(),names=after.faces.map(():string|null=>null);
 for(const [i,edge] of before.edges.entries()){
  if(seams.has(i))continue;
  const [p,q]=ends(edge),now=after.edges.findIndex(e=>{const [a,b]=ends(e),way=sub(b,a),length=size(way);return [p,q].every(x=>{const d=sub(x,a),t=dot(d,way)/length;return t>-near&&t<length+near&&size(cross(d,way))/length<near;});});
  if(now<0)return undefined;parts.set(now,[...(parts.get(now)??[]),i]);
  for(const f of edge.faces)for(const g of after.edges[now].faces)if(dot(before.faces[f].normal,after.faces[g].normal)>1-1e-9)names[g]??=before.faces[f].name;
 }
 let edges=choice;
 if(choice&&choice!=='all'&&'edgeIndices' in choice){
  const chosen=new Set(choice.edgeIndices),mine:number[]=[];
  for(const [now,all] of parts){const count=all.filter(i=>chosen.has(i)).length;if(count&&count<all.length)return undefined;if(count)mine.push(now);}
  if(!mine.length)return undefined;edges={edgeIndices:mine};
 }
 if(names.some(Boolean))solid=k.nameFaces(solid,names);
 return {solid,edges};
}
/** `make` on the source; where that fails or cannot be shown because of flat seams, on the source without them. */
export function overFlatSeams(k:ExactKernel,source:ExactSolid,choice:EdgeChoice,make:(solid:ExactSolid,edges:EdgeChoice)=>ExactSolid):ExactSolid{
 let topology:ExactTopology|undefined,seams:ReadonlySet<number>|undefined;
 const look=()=>{topology=k.topology(source);seams=flatSeams(topology);return seams;};
 let made:ExactSolid|undefined,failure:unknown;
 try{made=make(source,choice);}catch(error){if(!(error instanceof ExactKernelError)||error.code!=='kernel-failure')throw error;failure=error;}
 if(!look())if(made)return made;else throw failure;
 if(made)try{k.tessellate(made,EXACT_DISPLAY_TOLERANCE);return made;}catch(error){failure=error;}
 try{
  const other=merged(k,source,topology!,seams!,choice);
  if(other){const again=make(other.solid,other.edges);k.tessellate(again,EXACT_DISPLAY_TOLERANCE);return again;}
 }catch{/* Then the first failure is the one to tell. */}
 if(made)return made;throw failure;
}
