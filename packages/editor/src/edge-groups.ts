// SPDX-License-Identifier: BSD-3-Clause
// Edges that belong to a chosen one, offered with their number: along the line it runs on smoothly, around
// a face it bounds, and of the same size. A group only finds the edges; they are then chosen one by
// one, as if each had been tapped, and nothing about the group is stored.
import type {Vec3} from '@brickwright/cad-core';
import {edgesOfFace} from './body-parts.js';
import type {BodyParts} from './body-parts.js';

export type EdgeGroupKind='line'|'face'|'size';
export interface EdgeGroup {readonly kind:EdgeGroupKind;readonly edges:readonly number[];/** `face` only: the face. */readonly face?:number}

const direction=(a:Vec3,b:Vec3):Vec3=>{const d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],n=Math.hypot(...d)||1;return [d[0]/n,d[1]/n,d[2]/n];};
/** The ends of an edge with the direction that leads out of it; a closed edge has none. */
function ends(points:readonly Vec3[]):{at:Vec3;out:Vec3}[]{
 const n=points.length;if(n<2||Math.hypot(points[0][0]-points[n-1][0],points[0][1]-points[n-1][1],points[0][2]-points[n-1][2])<1e-6)return [];
 return [{at:points[0],out:direction(points[1],points[0])},{at:points[n-1],out:direction(points[n-2],points[n-1])}];
}
/** Sampled curves turn by up to a step between their last points, so "smoothly" allows this much (degrees). */
const SMOOTH_DEG=12;
/** Edges reached from `start` over ends where one edge runs on into the next without a corner. */
export function smoothLine(parts:BodyParts,start:number):number[]{
 const all=parts.edges.map(edge=>edge.reference?ends(edge.points):[]),found=new Set([start]),queue=[start],limit=-Math.cos(SMOOTH_DEG*Math.PI/180);
 while(queue.length)for(const end of all[queue.pop()!])all.forEach((other,i)=>{
  if(found.has(i))return;
  if(other.some(({at,out})=>Math.hypot(at[0]-end.at[0],at[1]-end.at[1],at[2]-end.at[2])<1e-5&&out[0]*end.out[0]+out[1]*end.out[1]+out[2]*end.out[2]<limit)){found.add(i);queue.push(i);}
 });
 return [...found].sort((a,b)=>a-b);
}
/** Edges of the same kind and length as `start`. */
export function sameSize(parts:BodyParts,start:number):number[]{
 const {curve,length}=parts.edges[start];
 return parts.edges.flatMap((edge,i)=>edge.reference&&edge.curve===curve&&Math.abs(edge.length-length)<=1e-4*Math.max(1,length)?[i]:[]);
}
/** The groups around a chosen edge that hold more than the edge itself; two equal ones are offered once. */
export function edgeGroups(parts:BodyParts,start:number):EdgeGroup[]{
 const names=parts.edges[start]?.reference?.faces;if(!names)return [];
 const sides=names.map(name=>parts.faces.findIndex(face=>face.name===name)).filter(face=>face>=0).map(face=>({kind:'face' as const,face,edges:edgesOfFace(parts,face)}));
 const seen=new Set<string>();
 return [{kind:'line' as const,edges:smoothLine(parts,start)},...sides,{kind:'size' as const,edges:sameSize(parts,start)}].filter(({edges})=>{const key=edges.join();if(edges.length<2||seen.has(key))return false;seen.add(key);return true;});
}
