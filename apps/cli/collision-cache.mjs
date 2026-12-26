// SPDX-License-Identifier: BSD-3-Clause
import {createHash} from 'node:crypto';
import {readFile,mkdir,writeFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {prepareDocumentCollisions} from '@brickwright/cad-physics';

// Reuse the partition of translated copies. Only two-layer prisms with
// matching vertex sets are eligible. Triangulate the material of the top
// face, preserving through holes and tooth flanks, and merge convex neighbours.
function prism(kernel,p,tri,limit){
 for(let z=0;z<3;z++){
  const levels=new Set();
  for(let i=z;i<p.length&&levels.size<=2;i+=3)levels.add(p[i]);
  if(levels.size!==2)continue;
  const top=Math.max(...levels),bottom=Math.min(...levels),x=(z+1)%3,y=(z+2)%3;
  const key=i=>p[i*3+x]+','+p[i*3+y];
  const base=new Set(),cap=new Set();
  for(let i=0;i<p.length/3;i++)(p[3*i+z]===top?cap:base).add(key(i));
  if(base.size!==cap.size||[...base].some(a=>!cap.has(a)))continue;
  const polygons=[];
  for(let i=0;i<tri.length;i+=3){
   const face=[tri[i],tri[i+1],tri[i+2]];
   if(face.every(j=>p[3*j+z]===top))polygons.push(face);
  }
  if(!polygons.length||polygons.length>8192)continue;
  const convex=poly=>poly.every((b,i)=>{
   const a=poly[(i+poly.length-1)%poly.length],c=poly[(i+1)%poly.length];
   return (p[3*b+x]-p[3*a+x])*(p[3*c+y]-p[3*b+y])>=(p[3*b+y]-p[3*a+y])*(p[3*c+x]-p[3*b+x])-1e-8;
  });
  const edges=new Map();
  for(let i=0;i<polygons.length;i++){
   let poly=polygons[i];
   for(let j=0;j<poly.length&&poly.length<32;j++){
    const a=poly[j],b=poly[(j+1)%poly.length],k=edges.get(b+','+a);
    if(k===undefined||!polygons[k])continue;
    const other=polygons[k],s=other.indexOf(b);
    if(other[(s+1)%other.length]!==a||other.length+poly.length>34)continue;
    const merged=[...poly.slice(0,j+1),...other.slice(s+1).concat(other.slice(0,s)).slice(1),...poly.slice(j+1)];
    if(convex(merged)){polygons[k]=null;polygons[i]=poly=merged;j=-1;}
   }
   poly.forEach((a,j)=>edges.set(a+','+poly[(j+1)%poly.length],i));
  }
  const live=polygons.filter(Boolean);
  if(live.length>limit)return;
  return live.map(poly=>kernel.hullPoints(poly.flatMap(i=>[top,bottom].map(level=>{
   const point=Array.from(p.slice(3*i,3*i+3));point[z]=level;return point;
  }))));
 }
}

// The disk tier stores candidate hulls only. Every run measures them against
// the current source by CSG. No serialized certificate can authorize a shape.
export async function prepareCached(doc,geometry,kernel,directory){
 const memory=new Map(),stats={diskHits:0,reused:0,prisms:0,partitions:0},writes=[];
 if(directory)await mkdir(directory,{recursive:true});
 const records=new Map();
 function normalized(mesh){
  const origin=mesh.bounds?.min??[0,0,0];
  const p=Float32Array.from(mesh.positions,(v,i)=>v-origin[i%3]);
  const key=createHash('sha256').update('prism-v1/'+p.length).update(p).update(mesh.indices).digest('hex');
  return {origin,key,p};
 }
 if(directory)for(const mesh of geometry.bodies){
  if(doc.nodes[mesh.id]?.kind!=='code'||doc.nodes[mesh.id].physics?.collisionAssembly)continue;
  const {key}=normalized(mesh),file=join(directory,key+'.json');
  try{
   const info=await stat(file);
   if(info.size>8388608)continue;
   const data=JSON.parse(await readFile(file,'utf8'));
   if(!Array.isArray(data)||!data.length||data.length>2048||!data.every(h=>
    Array.isArray(h?.positions)&&h.positions.length>=12&&h.positions.length<=192&&h.positions.length%3===0&&h.positions.every(Number.isFinite)&&
    Array.isArray(h.indices)&&h.indices.length>=12&&h.indices.length<=384&&h.indices.length%3===0&&h.indices.every(i=>Number.isInteger(i)&&i>=0&&3*i<h.positions.length)))continue;
   records.set(key,data);
  }catch{ /* Miss or incomplete cache entry. */ }
 }
 const proxy={...kernel,partitionConvex(mesh,limit=2048,steps=false){
  if(!steps)return kernel.partitionConvex(mesh,limit);
  const {origin,key,p}=normalized(mesh);
  let pieces=memory.get(key);
  if(pieces)stats.reused++;
  else if(records.has(key)){pieces=records.get(key);stats.diskHits++;}
  else{
   try{pieces=prism(kernel,p,mesh.indices,limit);}catch{ /* use the general partition */ }
   if(pieces)stats.prisms++;
   else{pieces=kernel.partitionConvex({positions:p,indices:mesh.indices},limit,true);stats.partitions++;}
   if(directory)writes.push({key,pieces});
  }
  memory.set(key,pieces);
  return pieces.map(h=>({positions:Float64Array.from(h.positions,(v,i)=>v+origin[i%3]),indices:new Uint32Array(h.indices)}));
 }};
 const prepared=await prepareDocumentCollisions(doc,geometry,proxy);
 for(const {key,pieces} of writes){
  const data=pieces.map(h=>({positions:Array.from(h.positions),indices:Array.from(h.indices)}));
  try{await writeFile(join(directory,key+'.json'),JSON.stringify(data),{flag:'wx'});}catch(e){if(e.code!=='EEXIST')throw e;}
 }
 return {prepared,stats};
}
