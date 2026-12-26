// SPDX-License-Identifier: BSD-3-Clause
import {t} from '@brickwright/cad-core';
import {simplifyRadialProfile} from './radial-profile.js';
import { documentGeometryKey, validateDocument, pruneModelProvenance } from '@brickwright/cad-core';
import type {CadDocument,Vec3,Transform} from '@brickwright/cad-core';
import type {BodyMesh,GeometryKernel,GeometryResult} from '@brickwright/cad-geometry';
import {prepareCollision} from './collision.js';
import type {ConvexPiece,MeasureCollision,PreparedCollision} from './collision.js';
function pointTransform(transform:Transform){
 const [scaleX,scaleY,scaleZ]=transform.scale;
 const [offsetX,offsetY,offsetZ]=transform.position;
 const [rx,ry,rz]=transform.rotation.map(degrees=>degrees*Math.PI/180);
 const cx=Math.cos(rx),sx=Math.sin(rx),cy=Math.cos(ry),sy=Math.sin(ry),cz=Math.cos(rz),sz=Math.sin(rz);
 return (point:Vec3)=>{
  const x=point[0]*scaleX,y=point[1]*scaleY,z=point[2]*scaleZ;
  const y1=cx*y-sx*z,z1=sx*y+cx*z;
  const x2=cy*x+sy*z1,z2=-sy*x+cy*z1;
  point[0]=cz*x2-sz*y1+offsetX;
  point[1]=sz*x2+cz*y1+offsetY;
  point[2]=z2+offsetZ;
 };
}
function triangulate(profile:number[][]):number[][] {
 const ids=profile.map((_,i)=>i);if(Math.hypot(...profile[0].map((v,i)=>v-profile.at(-1)![i]))<1e-6)ids.pop();
 const cross=(a:number,b:number,c:number)=>(profile[b][0]-profile[a][0])*(profile[c][1]-profile[a][1])-(profile[b][1]-profile[a][1])*(profile[c][0]-profile[a][0]);
 const area=ids.reduce((s,a,i)=>{const b=ids[(i+1)%ids.length];return s+profile[a][0]*profile[b][1]-profile[b][0]*profile[a][1];},0);if(area<0)ids.reverse();
 const result:number[][]=[];let attempts=0;
 while(ids.length>3){if(++attempts>profile.length**2)throw new Error(t('Could not triangulate radial collision profile'));let cut=false;for(let i=0;i<ids.length;i++){const a=ids[(i+ids.length-1)%ids.length],b=ids[i],c=ids[(i+1)%ids.length],turn=cross(a,b,c);if(Math.abs(turn)<1e-7){ids.splice(i,1);cut=true;break;}if(turn<0)continue;if(ids.some(p=>p!==a&&p!==b&&p!==c&&cross(a,b,p)>=-1e-7&&cross(b,c,p)>=-1e-7&&cross(c,a,p)>=-1e-7))continue;result.push([a,b,c]);ids.splice(i,1);cut=true;break;}if(!cut)throw new Error(t('Radial profile is not a simple polygon'));}
 if(ids.length===3)result.push([...ids]);
 // Merge adjacent triangles only when their combined profile stays convex.
 // This keeps thin vessel walls accurate without spending a hull per triangle.
 let changed=true;while(changed){changed=false;outer:for(let a=0;a<result.length;a++)for(let b=a+1;b<result.length;b++){
  const edges=[result[a],result[b]].flatMap(poly=>poly.map((v,i)=>[v,poly[(i+1)%poly.length]]));const boundary=edges.filter(([u,v])=>!edges.some(([x,y])=>x===v&&y===u));if(boundary.length===edges.length||boundary.length>32)continue;
  const next=new Map(boundary.map(([u,v])=>[u,v])),poly=[boundary[0][0]];while(next.has(poly.at(-1)!)){const v=next.get(poly.at(-1)!)!;if(v===poly[0])break;if(poly.includes(v)){poly.length=0;break;}poly.push(v);}if(poly.length!==boundary.length||poly.some((v,i)=>cross(v,poly[(i+1)%poly.length],poly[(i+2)%poly.length])< -1e-7))continue;result[a]=poly;result.splice(b,1);changed=true;break outer;
 }}return result;
}
/** Candidate generation follows the retained construction graph, so a union
 * keeps its useful convex parts and a cutter is applied to those parts before
 * final qualification. Nothing bypasses the current source-mesh CSG gate. */
export async function prepareDocumentCollisions(input:CadDocument,result:GeometryResult,kernel:GeometryKernel,background?:{bodyIds:ReadonlySet<string>;measure:MeasureCollision;started:Promise<void>}):Promise<Map<string,PreparedCollision>>{
 const doc=validateDocument(input);if(result.sourceKey!==documentGeometryKey(doc))throw new Error(t('Geometry is stale for collision preparation'));const prepared=new Map<string,PreparedCollision>();
 // Root meshes were already evaluated and checked against this document's geometry key.
 const localCache=new Map(result.bodies.map(body=>[body.id,body]));
 const pointTransforms=new WeakMap<Transform,ReturnType<typeof pointTransform>>();
 const transformPoint=(p:Vec3,transforms:Transform[])=>{
  for(let i=transforms.length-1;i>=0;i--){
   const transform=transforms[i];
   let apply=pointTransforms.get(transform);
   if(!apply){apply=pointTransform(transform);pointTransforms.set(transform,apply);}
   apply(p);
  }
  return p;
 };
 function worldMesh(id:string,parents:Transform[]){let body=localCache.get(id);if(!body){const nodes:CadDocument['nodes']={};const visit=(key:string)=>{if(nodes[key])return;const n=doc.nodes[key];nodes[key]=n;if(n.kind==='boolean')n.inputs.forEach(visit);if(n.kind==='instance')visit(n.source);};visit(id);const fragment:CadDocument={...doc,nodes,roots:[id],joints:undefined,parametric:doc.parametric?{...doc.parametric,bindings:doc.parametric.bindings.filter(b=>Object.hasOwn(nodes,b.nodeId))}:undefined};
   // Construction evaluation is a private subset. Retain only source records
   // and tracers that still belong to that subset, without changing the scene.
   pruneModelProvenance(fragment);if(fragment.version>=8&&fragment.tracers)fragment.tracers=fragment.tracers.filter(trace=>trace.bodyId===id);
   body=kernel.evaluate(fragment).bodies[0];localCache.set(id,body);}if(!parents.length)return body;const positions=new Float32Array(body.positions.length),min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(let i=0;i<positions.length;i+=3){const p=transformPoint([body.positions[i],body.positions[i+1],body.positions[i+2]],parents);for(let j=0;j<3;j++){positions[i+j]=p[j];min[j]=Math.min(min[j],p[j]);max[j]=Math.max(max[j],p[j]);}}return {...body,positions,bounds:{min,max}};}
 function candidatesFor(id:string,parents:Transform[],refineAnnular=false):ConvexPiece[]{
  const node=doc.nodes[id],hint=node.physics?.collisionHint;
  if(node.physics?.collisionAssembly){
   const transforms=[...parents,node.transform];
   const point:Vec3=[0,0,0];
   return node.physics.collisionAssembly.map(piece=>{
    const positions=new Float64Array(piece.positions.length);
    for(let i=0;i<positions.length;i+=3){
     point[0]=piece.positions[i];point[1]=piece.positions[i+1];point[2]=piece.positions[i+2];
     positions.set(transformPoint(point,transforms),i);
    }
    return {positions,indices:new Uint32Array(piece.indices)};
   });
  }
  if(node.kind==='boolean'&&node.operation==='union'){const pieces=node.inputs.flatMap(child=>candidatesFor(child,[...parents,node.transform],refineAnnular));if(pieces.length>2048)throw new Error(t('Construction collision exceeds its compound budget'));return pieces;}
  if(node.kind==='boolean'&&node.operation==='intersect'){const transforms=[...parents,node.transform];return kernel.collisionCSG.intersect(candidatesFor(node.inputs[0],transforms,refineAnnular),node.inputs.slice(1).map(child=>worldMesh(child,transforms)));}
  if(node.kind==='boolean'&&node.operation==='subtract'){const transforms=[...parents,node.transform],base=candidatesFor(node.inputs[0],transforms,refineAnnular),cuts=node.inputs.slice(1).map(child=>worldMesh(child,transforms));const seeded=node.physics?.sourcePreset==='nut'?kernel.collisionCSG.grid(candidatesFor(node.inputs[0],[],refineAnnular)).map(piece=>{const positions=new Float64Array(piece.positions.length);for(let i=0;i<positions.length;i+=3){const p=transformPoint([piece.positions[i],piece.positions[i+1],piece.positions[i+2]],transforms);positions.set(p,i);}return {...piece,positions};}):base;return kernel.collisionCSG.subtract(seeded,cuts);}
  if(node.kind==='mesh'&&node.physics?.sourcePreset==='bent-tube'&&hint?.kind!=='annular-grid'){
   const points=(theta:number,phi:number,radius:number):Vec3=>[(20+radius*Math.cos(phi))*Math.cos(theta),(20+radius*Math.cos(phi))*Math.sin(theta),radius*Math.sin(phi)];const pieces:ConvexPiece[]=[];
   for(let i=0;i<12;i++)for(let j=0;j<32;j++){const vertices:Vec3[]=[];for(const step of [i,i+.5,i+1])for(const side of [j,j+1])for(const radius of [3,5])vertices.push(transformPoint(points(step/12*Math.PI/2,side/32*Math.PI*2,radius),[...parents,node.transform]));pieces.push(kernel.hullPoints(vertices));}return pieces;
  }
  if(hint?.kind==='annular-grid'&&node.kind==='mesh'){
   const S=hint.sides,N=hint.segments,at=(ring:number,side:number,inner:number):Vec3=>{const i=(ring*2+inner)*(S+1)+(side+S)%S;return [node.positions[i*3],node.positions[i*3+1],node.positions[i*3+2]];},transforms=[...parents,node.transform],pieces:ConvexPiece[]=[];
   // Neighbour interpolation overlaps shared sector boundaries without relying
   // on a particular bend radius or section shape. Qualification includes it.
   const edge=(ring:number,side:number,inner:number,direction:number):Vec3=>{const a=at(ring,side,inner),b=at(ring,side+direction,inner);return a.map((v,i)=>v+1e-4*(b[i]-v)) as Vec3;};
   const filled=Array.from({length:N+1},(_,ring)=>Array.from({length:S},(_,side)=>at(ring,side,1))).flat().every(p=>Math.hypot(p[0],p[1])<1e-6),groups=Math.min(N,Math.floor((filled?2047:2048)/S));
   if(refineAnnular&&!filled){
    if(N*S>2048)throw new Error(t('Section collision refinement exceeds its compound budget'));
    const faces=[0,1,3,0,3,2,4,6,7,4,7,5,0,4,5,0,5,1,2,3,7,2,7,6,0,2,6,0,6,4,1,5,7,1,7,3];
    for(let ring=0;ring<N;ring++)for(let side=0;side<S;side++){
     const v:Vec3[]=[];for(const inner of [0,1])for(const level of [ring,ring+1])for(const [offset,direction]of [[0,-1],[1,1]])v.push(transformPoint(edge(level,side+offset,inner,direction),transforms));
     let volume=0;const origin=v[0];for(let i=0;i<faces.length;i+=3){const [a,b,c]=faces.slice(i,i+3).map(j=>v[j].map((n,k)=>n-origin[k]));volume+=a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]);}
     const indices=new Uint32Array(faces);if(volume<0)for(let i=0;i<indices.length;i+=3)[indices[i+1],indices[i+2]]=[indices[i+2],indices[i+1]];
     pieces.push(...kernel.partitionConvex({positions:new Float32Array(v.flat()),indices},Math.max(1,2048-pieces.length)));if(pieces.length>2048)throw new Error(t('Section collision refinement exceeds its compound budget'));
    }
    return pieces;
   }
   for(let group=0;group<groups;group++)for(let side=0;side<S;side++){const points:Vec3[]=[];for(let r=Math.floor(group*N/groups);r<=Math.floor((group+1)*N/groups);r++)for(const inner of [0,1]){points.push(transformPoint(edge(r,side,inner,-1),transforms),transformPoint(edge(r,side+1,inner,1),transforms));}pieces.push(kernel.hullPoints(points));}
   // Keep the centre of filled transitions in one supporting face, rather than
   // making all sector tips meet at a numerically ambiguous axis.
   if(filled){let radius=Infinity;for(let ring=0;ring<=N;ring++)for(let side=0;side<S;side++){const p=at(ring,side,0);radius=Math.min(radius,Math.hypot(p[0],p[1])*.5);}const points:Vec3[]=[];for(const z of [at(0,0,1)[2],at(N,0,1)[2]])for(let side=0;side<32;side++)points.push(transformPoint([radius*Math.cos(side*Math.PI/16),radius*Math.sin(side*Math.PI/16),z],transforms));pieces.push(kernel.hullPoints(points));}
   return pieces;
  }
  if(hint&&node.kind==='mesh'){
   if(hint.kind==='tube-grid'&&Math.ceil(hint.segments/(hint.stride??1))>2048)throw new Error(t('Construction collision exceeds its compound budget'));
   const stride=hint.stride??1,perSide=hint.sides+(hint.seam===false?0:1),at=(ring:number,side:number):Vec3=>{const i=hint.layout==='rows'?ring*perSide+side:side*(hint.segments+1)+ring;return [node.positions[i*3],node.positions[i*3+1],node.positions[i*3+2]];},transforms=[...parents,node.transform],pieces:ConvexPiece[]=[];
   if(hint.kind==='tube-grid')for(let ring=0;ring<hint.segments;ring+=stride){const points:Vec3[]=[];for(let r=ring;r<=Math.min(hint.segments,ring+stride);r++)for(let side=0;side<hint.sides;side++)points.push(transformPoint(at(r,side),transforms));pieces.push(kernel.hullPoints(points));}
   // A tiny angular overlap closes numerical seams between adjacent convex
   // sectors. Source/compound volume and bounds gates include the overlap.
   else {const profile=Array.from({length:hint.sides+1},(_,i)=>{const p=at(0,i);return [Math.hypot(p[0],p[1]),p[2]];}),extent=Math.max(...profile.map(p=>p[0]))+Math.max(...profile.map(p=>p[1]))-Math.min(...profile.map(p=>p[1])),selected=simplifyRadialProfile(profile,Math.min(.05,extent*.001)),polygons=triangulate(selected.map(i=>profile[i])).map(p=>p.map(i=>selected[i])),step=Math.max(1,Math.ceil(hint.segments*polygons.length/2048));for(let ring=0;ring<hint.segments;ring+=step)for(const polygon of polygons){const points:Vec3[]=[];for(const [r,overlap]of [[ring,-1e-5],[Math.min(hint.segments,ring+step),1e-5]])for(const side of polygon){const p=at(r,side),c=Math.cos(overlap),s=Math.sin(overlap);points.push(transformPoint([p[0]*c-p[1]*s,p[0]*s+p[1]*c,p[2]],transforms));}pieces.push(kernel.hullPoints(points));}}
   // A sector compound is volume-correct but a ray exactly on its shared
   // radial boundaries can miss every floor sector in Jolt. Add an inscribed
   // floor core so the central support face is one convex surface. It remains
   // inside the sampled source and participates in normal CSG qualification.
   if(hint.kind==='radial-profile'&&node.physics?.sourcePreset==='vase'){
    const profile=Array.from({length:hint.sides+1},(_,i)=>{const p=at(0,i);return [Math.hypot(p[0],p[1]),p[2]];}),bottom=profile[0][1],floor=profile.at(-1)![1],top=Math.max(...profile.map(p=>p[1])),end=profile.findIndex(p=>p[1]===top);
    if(profile[0][0]<1e-6&&profile.at(-1)![0]<1e-6&&floor>bottom){const outer=profile.slice(1,end+1).filter(p=>p[1]<=floor),radius=Math.min(...outer.map(p=>p[0]))*Math.cos(Math.PI/hint.segments);if(radius>0&&Number.isFinite(radius)){const points:Vec3[]=[];for(const z of [bottom,floor])for(let i=0;i<32;i++)points.push(transformPoint([radius*Math.cos(i*Math.PI/16),radius*Math.sin(i*Math.PI/16),z],transforms));pieces.push(kernel.hullPoints(points));}}
   }
   return pieces;
  }
  const mesh=worldMesh(id,parents);
  return node.kind==='code'?kernel.partitionConvex(mesh,2048,true):kernel.partitionConvex(mesh);
 }
 const annularCache=new Map<string,boolean>();const hasAnnular=(id:string):boolean=>{const prior=annularCache.get(id);if(prior!==undefined)return prior;const n=doc.nodes[id],value=n.physics?.collisionHint?.kind==='annular-grid'||n.kind==='boolean'&&n.inputs.some(hasAnnular);annularCache.set(id,value);return value;};
 async function prepareBody(mesh:BodyMesh,measure?:MeasureCollision){
  try{return await prepareCollision(mesh,kernel,{candidates:candidatesFor(mesh.id,[]),measure});}
  catch(first){let construction=first;if(hasAnnular(mesh.id)){try{return await prepareCollision(mesh,kernel,{candidates:candidatesFor(mesh.id,[],true),measure});}catch(refinement){construction=new Error(`${first instanceof Error?first.message:String(first)}; ${refinement instanceof Error?refinement.message:String(refinement)}`);}}
   try{return await prepareCollision(mesh,kernel,{measure});}catch(second){throw new Error(t`${mesh.name}: source construction failed (${construction instanceof Error?construction.message:String(construction)}); whole-mesh preparation also failed. ${second instanceof Error?second.message:String(second)}`);}
  }
 }
 const bodies=result.bodies.filter(b=>!b.reference&&!b.hole);
 const jobs=background?bodies.filter(body=>background.bodyIds.has(body.id))
  .map(async body=>[body.id,await prepareBody(body,background.measure)] as const):[];
 const backgroundResults=jobs.length?Promise.all(jobs):undefined;
 // Give the nested worker time to initialize before starting synchronous
 // CSG here. On browsers that deny the helper, the local fallback settles
 // the background result instead.
 try{
  if(backgroundResults)await Promise.race([background!.started,backgroundResults]);
  for(const mesh of bodies)if(!background?.bodyIds.has(mesh.id))prepared.set(mesh.id,await prepareBody(mesh));
  if(backgroundResults)for(const [id,collision] of await backgroundResults)prepared.set(id,collision);
 }catch(error){await Promise.allSettled(jobs);throw error;}
 if(!backgroundResults)return prepared;
 return new Map(bodies.map(mesh=>[mesh.id,prepared.get(mesh.id)!]));
}
