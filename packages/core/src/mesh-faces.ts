// SPDX-License-Identifier: BSD-3-Clause
// A closed triangle mesh as an exact solid: triangles that lie in one plane become one flat face, so the
// body has the edges a person sees and not the mesh's inner diagonals. A curved surface stays as flat as
// its facets are; nothing is guessed about the shape the mesh came from.
import {constructionInputs} from './document.js';
import type {CadDocument,Vec3} from './document.js';
import {t} from './i18n.js';

/** Flat faces an exact solid from a mesh may have: beyond this, stitching and every later step take minutes. */
export const MAX_MESH_SOLID_FACES=2048;
export interface MeshFace{outer:number[];holes:number[][]}
export interface MeshFaces{points:Vec3[];faces:MeshFace[]}

class TooManyFaces extends Error {}
const refuse=(message:string):never=>{throw new Error(message);};
const sub=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross=(a:Vec3,b:Vec3):Vec3=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

/** The flat faces of a closed mesh, each with its outer loop (counter-clockwise from outside) and its holes. */
export function meshFaces(positions:ArrayLike<number>,indices:ArrayLike<number>):MeshFaces{
 let size=0;for(let i=0;i<positions.length;i++)size=Math.max(size,Math.abs(positions[i]));
 // Coordinates may have been 32-bit once: that is the noise two corners of one plane may have.
 const weld=Math.max(1e-7,size*2e-7),flat=Math.max(1e-5,size*1e-6);
 const points:Vec3[]=[],cells=new Map<string,number[]>(),ids:number[]=[];
 for(let i=0;i<positions.length;i+=3){
  const p:Vec3=[positions[i],positions[i+1],positions[i+2]],c=p.map(v=>Math.floor(v/weld));let id=-1;
  for(let x=-1;x<2&&id<0;x++)for(let y=-1;y<2&&id<0;y++)for(let z=-1;z<2&&id<0;z++)for(const j of cells.get(`${c[0]+x},${c[1]+y},${c[2]+z}`)??[])if(Math.hypot(...sub(points[j],p))<=weld){id=j;break;}
  if(id<0){id=points.length;points.push(p);const key=c.join();const list=cells.get(key);if(list)list.push(id);else cells.set(key,[id]);}
  ids.push(id);
 }
 const triangles:[number,number,number][]=[];
 for(let i=0;i<indices.length;i+=3){const v:[number,number,number]=[ids[indices[i]],ids[indices[i+1]],ids[indices[i+2]]];if(v[0]!==v[1]&&v[1]!==v[2]&&v[2]!==v[0])triangles.push(v);}
 // Half-edge a→b of triangle t is 3t+k; its twin runs b→a in the triangle on the other side.
 const count=points.length,half=new Map<number,number>();
 triangles.forEach((v,i)=>{for(let k=0;k<3;k++){const key=v[k]*count+v[(k+1)%3];if(half.has(key))refuse(t('This mesh is not a clean solid: some of its faces meet in more than one place. Repair the mesh first.'));half.set(key,3*i+k);}});
 const twin=new Int32Array(triangles.length*3);
 for(const [key,at] of half){const a=Math.floor(key/count),b=key%count,other=half.get(b*count+a);if(other===undefined)refuse(t('This mesh is not closed. Repair the mesh first.'));twin[at]=other!;}
 const normals=triangles.map(([a,b,c])=>cross(sub(points[b],points[a]),sub(points[c],points[a]))),areas=normals.map(n=>Math.hypot(...n));
 let volume=0;for(const [a,b,c] of triangles)volume+=dot(points[a],cross(points[b],points[c]))/6;
 if(!(volume>0))refuse(t('This mesh encloses no volume, or its faces point inwards. Repair the mesh first.'));
 // Largest triangles first: their planes are the surest.
 const face=new Int32Array(triangles.length).fill(-1);let faces=0;
 for(const seed of areas.map((_,i)=>i).sort((a,b)=>areas[b]-areas[a]||a-b)){
  if(face[seed]>=0)continue;
  const id=faces++;face[seed]=id;if(!(areas[seed]>0))continue;
  const n=normals[seed].map(v=>v/areas[seed]) as Vec3,origin=points[triangles[seed][0]],stack=[seed];
  while(stack.length){const at=stack.pop()!;for(let k=0;k<3;k++){
   const next=Math.floor(twin[3*at+k]/3);if(face[next]>=0)continue;
   // Slivers have no direction worth asking for; they go with the plane their corners lie in.
   if(triangles[next].some(v=>Math.abs(dot(n,sub(points[v],origin)))>flat)||areas[next]>flat*flat*100&&dot(n,normals[next])<.9999*areas[next])continue;
   face[next]=id;stack.push(next);
  }}
  if(faces>MAX_MESH_SOLID_FACES)throw new TooManyFaces(t`This mesh has more than ${MAX_MESH_SOLID_FACES} flat faces; that is too many for exact edges.`);
 }
 // Loops: from one border half-edge to the next one around its end corner, inside the same face.
 const border=(e:number)=>face[Math.floor(e/3)]!==face[Math.floor(twin[e]/3)],next=(e:number)=>e%3===2?e-2:e+1,from=(e:number)=>triangles[Math.floor(e/3)][e%3];
 const loops:number[][][]=Array.from({length:faces},()=>[]),seen=new Uint8Array(triangles.length*3);
 for(let e=0;e<seen.length;e++){
  if(seen[e]||!border(e))continue;
  const loop:number[]=[];let at=e;
  do{seen[at]=1;loop.push(from(at));at=next(at);while(!border(at))at=next(twin[at]);}while(at!==e);
  loops[face[Math.floor(e/3)]].push(loop);
 }
 // A corner between only two faces, on their straight common edge, is a leftover of the triangles.
 const around=new Map<number,number>();for(const loop of loops.flat())for(const v of loop)around.set(v,(around.get(v)??0)+1);
 const needed=new Set<number>();
 for(const loop of loops.flat())loop.forEach((v,i)=>{
  const a=points[loop[(i+loop.length-1)%loop.length]],b=points[loop[(i+1)%loop.length]],along=sub(b,a),length=Math.hypot(...along);
  if(around.get(v)!>2||!(length>0)||Math.hypot(...cross(along,sub(points[v],a)))/length>weld*2||dot(sub(points[v],a),sub(b,points[v]))<=0)needed.add(v);
 });
 const result:MeshFace[]=[];
 loops.forEach(list=>{
  const kept=list.map(loop=>loop.filter(v=>needed.has(v))).filter(loop=>loop.length>=3);if(!kept.length)return;
  // The outer loop encloses the others: it has the largest area.
  const area=kept.map(loop=>Math.hypot(...loop.reduce<Vec3>((sum,v,i)=>{const c=cross(sub(points[v],points[loop[0]]),sub(points[loop[(i+1)%loop.length]],points[loop[0]]));return [sum[0]+c[0],sum[1]+c[1],sum[2]+c[2]];},[0,0,0]))),outer=area.indexOf(Math.max(...area));
  result.push({outer:kept[outer],holes:kept.filter((_,i)=>i!==outer)});
 });
 const used=[...new Set(result.flatMap(f=>[f.outer,...f.holes].flat()))],at=new Map(used.map((v,i)=>[v,i])),renumber=(loop:number[])=>loop.map(v=>at.get(v)!);
 return {points:used.map(v=>points[v]),faces:result.map(f=>({outer:renumber(f.outer),holes:f.holes.map(renumber)}))};
}

const known=new WeakMap<readonly number[],{closed:boolean;reason?:string}>();
function checked(positions:readonly number[],indices:readonly number[]){
 let result=known.get(positions);
 if(!result){
  try{meshFaces(positions,indices);result={closed:true};}
  catch(error){result={closed:error instanceof TooManyFaces,reason:error instanceof Error?error.message:String(error)};}
  known.set(positions,result);
 }
 return result;
}
/** Whether a mesh is a closed solid with its faces outwards: then there is nothing to repair. */
export const isClosedMesh=(positions:readonly number[],indices:readonly number[])=>checked(positions,indices).closed;
/** Why a body's meshes give it no exact edges, or undefined when they do (or it has none). */
export function meshSolidRefusal(document:CadDocument,id:string,seen=new Set<string>()):string|undefined{
 const node=document.nodes[id];if(!node||seen.has(id))return;seen.add(id);
 if(node.kind==='mesh')return node.surface?t('A reference surface is not a solid.'):checked(node.positions,node.indices).reason;
 for(const input of constructionInputs(node)){const reason=meshSolidRefusal(document,input,seen);if(reason)return reason;}
 return;
}
