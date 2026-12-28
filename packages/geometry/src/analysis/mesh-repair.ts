// SPDX-License-Identifier: BSD-3-Clause
// Repair of a downloaded mesh (P27): joins corners a hair apart, removes triangles without area and
// doubled ones, splits T-junctions, separates edges where shapes touch, turns triangles and shells to
// face the right way, closes openings and merges overlapping shells. Every change is counted; what
// cannot be fixed safely (a large opening that is not flat, a one-sided shell, a surface that crosses
// itself) is left as it is and named. Original code; the welding, T-junction, touching-edge and
// opening routines are the LDraw reader's (ldraw/mesh.ts).
import {measureMeshDeviation} from './mesh-deviation.js';
import {auditMesh,rimPlane,triangleHeight} from './mesh-audit.js';
import {checkPrintability} from './printability.js';
import {MESH_REPAIR_VERSION,t,localToWorldPoint} from '@brickwright/cad-core';
import type {MeshRepairChange,MeshRepairOptions,MeshRepairRefusal,MeshRepairResult,MeshRepairStats,Vec3} from '@brickwright/cad-core';
import {capLoops,normal,repairTJunctions,separateTouchingEdges} from '../ldraw/mesh.js';
import type {Face,IndexedMesh} from '../ldraw/mesh.js';
import {InsideQuery} from '../ldraw/inside.js';

/** Closed shells handed to the mesh kernel to be merged: outward ones are joined, inward ones (voids) cut from them. */
export type ShellUnion=(shells:readonly {positions:number[];indices:number[];inward:boolean}[])=>{positions:number[];indices:number[];volume:number}|undefined;
export interface MeshRepairInternalOptions extends MeshRepairOptions {
 /** Merges overlapping shells; without it they are named, not merged. */
 readonly union?:ShellUnion;
}
const MAX_VERTICES=250000;
const ORDER:readonly MeshRepairChange['kind'][]=['joined-corners','degenerate','duplicate','inner-pair','t-junction','touching-edge','turned-triangles','closed-opening','loose-piece','turned-shell','merged-shells','resolved-self-crossing'];
/** Open pieces smaller than this share of the surface are loose debris. */
const LOOSE_SHARE=0.005;
/** Thinner than this (volume over area, mm), a closed surface is a sheet folded onto itself. */
const SHEET_MM=0.005;

const edgeKey=(p:number,q:number)=>p<q?`${p},${q}`:`${q},${p}`;
const area=(verts:readonly number[][],[a,b,c]:readonly (number|string)[])=>normal([...verts[a as number],...verts[b as number],...verts[c as number]])?.[3]??0;
function signedVolume(verts:readonly number[][],faces:readonly Face[]):number{
 let v=0;for(const [a,b,c] of faces){const p=verts[a],q=verts[b],r=verts[c];v+=p[0]*(q[1]*r[2]-q[2]*r[1])-p[1]*(q[0]*r[2]-q[2]*r[0])+p[2]*(q[0]*r[1]-q[1]*r[0]);}
 return v/6;
}
function stats(mesh:IndexedMesh,weldMm:number,planeTolerance:number,marks=false):MeshRepairStats{
 const audit=auditMesh(mesh,weldMm,planeTolerance,marks,orientConsistently);
 const volume=signedVolume(mesh.verts,mesh.faces);
 const {openEdges,nonManifoldEdges,flippedEdges,degenerateTriangles,duplicateFaces}=audit;
 return {...audit,triangles:mesh.faces.length,vertices:mesh.verts.length,shells:shellsOf(mesh.faces).length,
  closed:!openEdges&&!nonManifoldEdges&&!flippedEdges&&!degenerateTriangles&&!duplicateFaces&&volume>0,volumeMm3:volume};
}
/** Faces joined through edges, as lists of face indices. */
function shellsOf(faces:readonly Face[]):number[][]{
 const parent=faces.map((_,i)=>i),root=(i:number):number=>{while(parent[i]!==i)i=parent[i]=parent[parent[i]];return i;},first=new Map<string,number>();
 faces.forEach(([a,b,c],i)=>{for(const [p,q] of [[a,b],[b,c],[c,a]]){const key=edgeKey(p,q),other=first.get(key);if(other===undefined)first.set(key,i);else parent[root(i)]=root(other);}});
 const groups=new Map<number,number[]>();faces.forEach((_,i)=>{const r=root(i),list=groups.get(r);if(list)list.push(i);else groups.set(r,[i]);});
 return [...groups.values()];
}
const centre=(verts:readonly number[][],f:Face):Vec3=>[0,1,2].map(k=>(verts[f[0]][k]+verts[f[1]][k]+verts[f[2]][k])/3) as Vec3;
const round=(p:readonly number[]):Vec3=>p.map(v=>Math.round(v*1000)/1000) as Vec3;

/** Turns triangles so that neighbours across an edge with two triangles run it in opposite directions. Per
 * group, the smaller part is turned. Groups where that cannot work (one-sided) are counted and left. */
function orientConsistently(faces:Face[]):{input:readonly Face[];faces:Face[];turned:number;oneSided:number;oneSidedAt?:number}{
 const uses=new Map<string,number[]>();
 faces.forEach(([a,b,c],i)=>{for(const [p,q] of [[a,b],[b,c],[c,a]]){const key=edgeKey(p,q),list=uses.get(key);if(list)list.push(i);else uses.set(key,[i]);}});
 const runs=(f:Face,p:number,q:number)=>[0,1,2].some(k=>f[k]===p&&f[(k+1)%3]===q);
 const flip=new Int8Array(faces.length).fill(-1),out=[...faces];let turned=0,oneSided=0,oneSidedAt:number|undefined;
 for(let seed=0;seed<faces.length;seed++){
  if(flip[seed]>=0)continue;
  const group=[seed];flip[seed]=0;let conflict=false;
  for(let g=0;g<group.length;g++){
   const i=group[g],[a,b,c]=faces[i];
   for(const [p,q] of [[a,b],[b,c],[c,a]]){
    const list=uses.get(edgeKey(p,q))!;if(list.length!==2)continue;
    const j=list[0]===i?list[1]:list[0];
    // Same direction along the edge: one of the two has to turn.
    const same=runs(faces[j],p,q),want=(flip[i]^(same?1:0)) as 0|1;
    if(flip[j]<0){flip[j]=want;group.push(j);}else if(flip[j]!==want)conflict=true;
   }
  }
  if(conflict){oneSided++;oneSidedAt??=group[0];for(const i of group)flip[i]=0;continue;}
  const many=group.filter(i=>flip[i]===1).length,invert=many*2>group.length;
  for(const i of group){const f=(flip[i]===1)!==invert;if(f){const [a,b,c,col]=faces[i];out[i]=[a,c,b,col];turned++;}}
 }
 return {input:faces,faces:out,turned,oneSided,...(oneSidedAt!==undefined?{oneSidedAt}:{})};
}

/** A hash of a grid cell; different cells may share one (callers compare the real positions). */
const cellHash=(x:number,y:number,z:number)=>(Math.imul(x|0,73856093)^Math.imul(y|0,19349663)^Math.imul(z|0,83492791))>>>0;
/** Corners closer than `eps` become one (matched in the 27 neighbouring cells of a grid of that size); triangles that collapse go. */
function weldSoup(tris:readonly {v:number[]}[],eps:number):IndexedMesh{
 const grid=new Map<number,number[]>(),verts:number[][]=[],faces:Face[]=[];
 const id=(x:number,y:number,z:number)=>{
  const gx=Math.round(x/eps),gy=Math.round(y/eps),gz=Math.round(z/eps);
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++){
   const cell=grid.get(cellHash(gx+dx,gy+dy,gz+dz));if(!cell)continue;
   for(const i of cell){const v=verts[i];if(Math.abs(v[0]-x)<=eps&&Math.abs(v[1]-y)<=eps&&Math.abs(v[2]-z)<=eps)return i;}
  }
  const i=verts.length,key=cellHash(gx,gy,gz);verts.push([x,y,z]);
  const cell=grid.get(key);if(cell)cell.push(i);else grid.set(key,[i]);
  return i;
 };
 for(const {v} of tris){const a=id(v[0],v[1],v[2]),b=id(v[3],v[4],v[5]),c=id(v[6],v[7],v[8]);if(a!==b&&b!==c&&a!==c)faces.push([a,b,c,'0']);}
 return {verts,faces};
}
/** Pairs of triangles (of any shells) that cross each other: neither shares a corner with the other. Found on a grid
 * of boxes; a pair is tested in one cell only, the one holding the low corner of where their boxes overlap. */
function crossings(verts:readonly number[][],faces:readonly Face[],limit=2000):[number,number][]{
 const n=faces.length;if(n<2)return [];
 const box=new Float64Array(n*6);let span=0;
 faces.forEach((f,i)=>{for(let k=0;k<3;k++){const a=verts[f[0] as number][k],b=verts[f[1] as number][k],c=verts[f[2] as number][k];box[i*6+k]=Math.min(a,b,c);box[i*6+3+k]=Math.max(a,b,c);span+=box[i*6+3+k]-box[i*6+k];}});
 const cell=Math.max(span/(3*n)*2,1e-6),grid=new Map<number,number[]>(),found:[number,number][]=[],at=(v:number)=>Math.floor(v/cell);
 for(let i=0;i<n;i++){
  const lo=[0,1,2].map(k=>at(box[i*6+k])),hi=[0,1,2].map(k=>at(box[i*6+3+k]));
  if((hi[0]-lo[0]+1)*(hi[1]-lo[1]+1)*(hi[2]-lo[2]+1)>4096)continue;// a huge sliver: skipped rather than slow
  for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++){const key=cellHash(x,y,z),list=grid.get(key);if(list)list.push(i);else grid.set(key,[i]);}
 }
 for(const list of grid.values()){
  for(let a=0;a<list.length;a++)for(let b=a+1;b<list.length;b++){
   const i=list[a],j=list[b];
   if(i===j||[0,1,2].some(k=>box[i*6+k]>box[j*6+3+k]||box[j*6+k]>box[i*6+3+k]))continue;
   // Tested where the overlap of the two boxes starts, and only in a list of that cell (hash collisions share lists).
   const ox=at(Math.max(box[i*6],box[j*6])),oy=at(Math.max(box[i*6+1],box[j*6+1])),oz=at(Math.max(box[i*6+2],box[j*6+2]));
   if(grid.get(cellHash(ox,oy,oz))!==list)continue;
   const F=faces[i],G=faces[j];if([0,1,2].some(k=>G[0]===F[k]||G[1]===F[k]||G[2]===F[k]))continue;
   if(trianglesCross(verts[F[0] as number],verts[F[1] as number],verts[F[2] as number],verts[G[0] as number],verts[G[1] as number],verts[G[2] as number])){found.push(i<j?[i,j]:[j,i]);if(found.length>=limit)return found;}
  }
 }
 // A collision of hashes can put one pair in a list twice.
 return [...new Map(found.map(p=>[p[0]*n+p[1],p])).values()];
}
const sub=(a:readonly number[],b:readonly number[])=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a:readonly number[],b:readonly number[])=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
/** Whether a segment pierces a triangle strictly inside both (touching at an edge or a corner does not count). */
function segmentPierces(p:readonly number[],q:readonly number[],a:readonly number[],b:readonly number[],c:readonly number[]):boolean{
 const d=sub(q,p),e1=sub(b,a),e2=sub(c,a),h=cross(d,e2),det=dot(e1,h),scale=Math.sqrt(dot(e1,e1)*dot(e2,e2)*dot(d,d));
 if(Math.abs(det)<=1e-9*scale)return false;
 const s=sub(p,a),u=dot(s,h)/det;if(u<=1e-7||u>=1-1e-7)return false;
 const r=cross(s,e1),v=dot(d,r)/det;if(v<=1e-7||u+v>=1-1e-7)return false;
 const tt=dot(e2,r)/det;return tt>1e-7&&tt<1-1e-7;
}
/** Two triangles cross where an edge of one pierces the other. Coplanar overlaps are not counted. */
function trianglesCross(a:readonly number[],b:readonly number[],c:readonly number[],d:readonly number[],e:readonly number[],f:readonly number[]):boolean{
 return segmentPierces(a,b,d,e,f)||segmentPierces(b,c,d,e,f)||segmentPierces(c,a,d,e,f)||segmentPierces(d,e,a,b,c)||segmentPierces(e,f,a,b,c)||segmentPierces(f,d,a,b,c);
}
/** Whether two triangles on opposite sides of the same plane overlap with positive 2D area. */
function trianglesTouchCoplanar(a:readonly number[],b:readonly number[],c:readonly number[],n1:readonly number[],d1:number,d:readonly number[],e:readonly number[],f:readonly number[],n2:readonly number[],tol:number):boolean{
 if(dot(n1,n2)>-0.999)return false;
 if(Math.abs(dot(n1,d)-d1)>tol||Math.abs(dot(n1,e)-d1)>tol||Math.abs(dot(n1,f)-d1)>tol)return false;
 const ax=Math.abs(n1[0])>=Math.abs(n1[1])&&Math.abs(n1[0])>=Math.abs(n1[2])?0:Math.abs(n1[1])>=Math.abs(n1[2])?1:2;
 const u=(ax+1)%3,v=(ax+2)%3,proj=(p:readonly number[]):[number,number]=>[p[u],p[v]];
 const clip:[number,number][]=[proj(a),proj(b),proj(c)];
 if((clip[1][0]-clip[0][0])*(clip[2][1]-clip[0][1])-(clip[1][1]-clip[0][1])*(clip[2][0]-clip[0][0])<0)[clip[1],clip[2]]=[clip[2],clip[1]];
 let poly:[number,number][]=[proj(d),proj(e),proj(f)];
 for(let edge=0;edge<3;edge++){
  const P=clip[edge],Q=clip[(edge+1)%3],dx=Q[0]-P[0],dy=Q[1]-P[1];
  const side=(X:[number,number])=>dx*(X[1]-P[1])-dy*(X[0]-P[0]);
  const next:[number,number][]=[];
  for(let k=0;k<poly.length;k++){
   const A=poly[k],B=poly[(k+1)%poly.length],sA=side(A),sB=side(B);
   if(sA>=0){next.push(A);if(sB<0){const t=sA/(sA-sB);next.push([A[0]+t*(B[0]-A[0]),A[1]+t*(B[1]-A[1])]);}}
   else if(sB>=0){const t=sA/(sA-sB);next.push([A[0]+t*(B[0]-A[0]),A[1]+t*(B[1]-A[1])]);}
  }
  poly=next;if(poly.length<3)return false;
 }
 let area2=0;for(let k=0;k<poly.length;k++){const A=poly[k],B=poly[(k+1)%poly.length];area2+=A[0]*B[1]-B[0]*A[1];}
 return Math.abs(area2)*0.5>tol*tol*10;
}
/** Shell indices of distinct shells that touch flush along opposite-facing coplanar triangles. */
function touchingShells(verts:readonly number[][],faces:readonly Face[],shellOf:Int32Array,tol:number):Set<number>{
 const n=faces.length,touched=new Set<number>();if(n<2)return touched;
 const box=new Float64Array(n*6),norms=new Float64Array(n*4);let span=0;
 faces.forEach((f,i)=>{
  const a=verts[f[0] as number],b=verts[f[1] as number],c=verts[f[2] as number];
  const cr=cross(sub(b,a),sub(c,a)),len=Math.hypot(cr[0],cr[1],cr[2]);
  if(len>0){norms[i*4]=cr[0]/len;norms[i*4+1]=cr[1]/len;norms[i*4+2]=cr[2]/len;norms[i*4+3]=dot([norms[i*4],norms[i*4+1],norms[i*4+2]],a);}
  for(let k=0;k<3;k++){box[i*6+k]=Math.min(a[k],b[k],c[k])-tol;box[i*6+3+k]=Math.max(a[k],b[k],c[k])+tol;span+=box[i*6+3+k]-box[i*6+k];}
 });
 const cell=Math.max(span/(3*n)*2,tol*4,1e-6),grid=new Map<number,number[]>(),at=(v:number)=>Math.floor(v/cell);
 for(let i=0;i<n;i++){
  if(!norms[i*4]&&!norms[i*4+1]&&!norms[i*4+2])continue;
  const lo=[0,1,2].map(k=>at(box[i*6+k])),hi=[0,1,2].map(k=>at(box[i*6+3+k]));
  if((hi[0]-lo[0]+1)*(hi[1]-lo[1]+1)*(hi[2]-lo[2]+1)>4096)continue;
  for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++){const key=cellHash(x,y,z),list=grid.get(key);if(list)list.push(i);else grid.set(key,[i]);}
 }
 const seenPair=new Set<string>();
 for(const list of grid.values()){
  for(let a=0;a<list.length;a++)for(let b=a+1;b<list.length;b++){
   const i=list[a],j=list[b],si=shellOf[i],sj=shellOf[j];
   if(si===sj)continue;
   const pairKey=si<sj?`${si},${sj}`:`${sj},${si}`;if(seenPair.has(pairKey))continue;
   if([0,1,2].some(k=>box[i*6+k]>box[j*6+3+k]||box[j*6+k]>box[i*6+3+k]))continue;
   const ox=at(Math.max(box[i*6],box[j*6])),oy=at(Math.max(box[i*6+1],box[j*6+1])),oz=at(Math.max(box[i*6+2],box[j*6+2]));
   if(grid.get(cellHash(ox,oy,oz))!==list)continue;
   const F=faces[i],G=faces[j];
   if(trianglesTouchCoplanar(verts[F[0] as number],verts[F[1] as number],verts[F[2] as number],[norms[i*4],norms[i*4+1],norms[i*4+2]],norms[i*4+3],verts[G[0] as number],verts[G[1] as number],verts[G[2] as number],[norms[j*4],norms[j*4+1],norms[j*4+2]],tol)){
    seenPair.add(pairKey);touched.add(si);touched.add(sj);
   }
  }
 }
 return touched;
}

/** Repairs a mesh (positions in mm, indices into them; a triangle soup is fine). */
function repairGeometry(positions:ArrayLike<number>,indices:ArrayLike<number>,options:MeshRepairInternalOptions={}):MeshRepairResult{
 if(!indices.length||positions.length%3||indices.length%3||positions.length>MAX_VERTICES*3)throw new Error(t('The mesh has invalid or excessive triangle data.'));
 const count=positions.length/3;
 for(let i=0;i<indices.length;i++)if(!Number.isInteger(indices[i])||indices[i]<0||indices[i]>=count)throw new Error(t('The mesh has invalid or excessive triangle data.'));
 const tris:{c:string;v:number[]}[]=[];
 for(let i=0;i<indices.length;i+=3){const v:number[]=[];for(let k=0;k<3;k++)for(let j=0;j<3;j++)v.push(positions[indices[i+k]*3+j]);tris.push({c:'0',v});}
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<positions.length;i++){if(!Number.isFinite(positions[i]))throw new Error(t('The mesh has invalid or excessive triangle data.'));min[i%3]=Math.min(min[i%3],positions[i]);max[i%3]=Math.max(max[i%3],positions[i]);}
 const diagonal=Math.hypot(...max.map((v,i)=>v-min[i]))||1;
 const mode=options.mode??'standard',conservative=mode==='conservative';
 const weldMm=options.weldMm??Math.min(1e-3,Math.max(1e-5,diagonal*2e-6))*(mode==='aggressive'?5:1);
 const share=options.largestOpeningShare??(conservative?0.01:mode==='aggressive'?0.20:0.05);
 if(!['standard','conservative','aggressive'].includes(mode)||!Number.isFinite(weldMm)||weldMm<=0||!Number.isFinite(share)||share<0||share>1)throw new Error(t('Invalid mesh repair settings.'));
 const tol=Math.max(weldMm*20,diagonal*1e-5);
 const enabled=(kind:MeshRepairChange['kind'])=>!options.skip?.includes(kind);
 const leaveOpen=new Set(options.leaveOpen);
 const settings={mode,weldMm};
 // As the file is: corners that are exactly equal are one corner.
 const exact=new Map<string,number>(),plain:IndexedMesh={verts:[],faces:[]};
 for(const tri of tris){const ids=[0,1,2].map(k=>{const p=tri.v.slice(k*3,k*3+3),key=p.join();let id=exact.get(key);if(id===undefined){id=plain.verts.length;plain.verts.push(p);exact.set(key,id);}return id;});plain.faces.push([ids[0],ids[1],ids[2],'0']);}
 const before=stats(plain,weldMm,tol*5,options.marks);
 const changes:MeshRepairChange[]=[],refused:MeshRepairRefusal[]=[];
 const change=(c:MeshRepairChange)=>{if(c.count>0)changes.push(c);};

 // 1. Corners a hair apart; triangles that collapse.
 let mesh=plain;
 if(enabled('degenerate')&&enabled('joined-corners')){
  mesh=weldSoup(tris,weldMm);
  change({kind:'joined-corners',count:plain.verts.length-mesh.verts.length});
  let degenerate=tris.length-mesh.faces.length;
  // 2. Remove zero-area triangles and slivers up to the weld tolerance.
  mesh={verts:mesh.verts,faces:mesh.faces.filter(f=>{
   const keep=triangleHeight(mesh.verts,f,area(mesh.verts,f))>weldMm;if(!keep)degenerate++;return keep;
  })};
  change({kind:'degenerate',count:degenerate});
 }
 // 3. The same triangle twice: kept once. Two on each other facing opposite ways: both go.
 {
  const groups=new Map<string,{i:number;even:boolean}[]>();
  mesh.faces.forEach(([a,b,c],i)=>{const s=[a,b,c].sort((x,y)=>x-y),even=(a===s[0]&&b===s[1])||(b===s[0]&&c===s[1])||(c===s[0]&&a===s[1]),key=s.join(),list=groups.get(key);if(list)list.push({i,even});else groups.set(key,[{i,even}]);});
  const drop=new Set<number>();let duplicates=0,pairs=0;
  for(const list of groups.values()){
   if(list.length<2)continue;
   const even=list.filter(x=>x.even),odd=list.filter(x=>!x.even),k=enabled('inner-pair')?Math.min(even.length,odd.length):0;
   for(let i=0;i<k;i++){drop.add(even[i].i);drop.add(odd[i].i);}pairs+=k;
   if(enabled('duplicate'))for(const x of [...even.slice(k+1),...odd.slice(k+1)]){drop.add(x.i);duplicates++;}
  }
  if(drop.size)mesh={verts:mesh.verts,faces:mesh.faces.filter((_,i)=>!drop.has(i))};
  change({kind:'duplicate',count:duplicates});change({kind:'inner-pair',count:pairs});
 }
 // 4. T-junctions on open edges.
 if(enabled('t-junction')){
  const original=new Set(mesh.faces),split=repairTJunctions(mesh,Math.max(weldMm*10,diagonal*1e-6));
  change({kind:'t-junction',count:mesh.faces.length-split.faces.filter(f=>original.has(f)).length});
  mesh=split;
 }
 // 5. Triangles that run against their neighbours.
 const oriented=orientConsistently(mesh.faces);
 if(enabled('turned-triangles')){
  mesh={verts:mesh.verts,faces:oriented.faces};
  change({kind:'turned-triangles',count:oriented.turned,...(oriented.turned?{at:round(centre(mesh.verts,mesh.faces[oriented.faces.findIndex((f,i)=>f!==oriented.input[i])]))}:{})});
 }
 if(oriented.oneSided)refused.push({kind:'one-sided',count:oriented.oneSided,...(oriented.oneSidedAt!==undefined?{at:round(centre(mesh.verts,mesh.faces[oriented.oneSidedAt]))}:{})});
 // 6. Edges with more than two triangles: where shapes touch.
 {
  const uses=new Map<string,number>();for(const [a,b,c] of mesh.faces)for(const [p,q] of [[a,b],[b,c],[c,a]])uses.set(edgeKey(p,q),(uses.get(edgeKey(p,q))??0)+1);
  const many=[...uses.values()].filter(u=>u>2).length;
  if(many&&enabled('touching-edge')){mesh=separateTouchingEdges(mesh);change({kind:'touching-edge',count:many});}
 }
 // 7. Fill openings within the area limits of the selected preset.
 const surfaceArea=mesh.faces.reduce((s,f)=>s+area(mesh.verts,f),0);
 /** The faces of each cap kept, with the change that reports it (taken back if its shell stays an open sheet). */
 const caps=new Map<Face,MeshRepairChange>();
 if(enabled('closed-opening')&&(enabled('turned-triangles')||!oriented.turned)){
  const capped=capLoops(mesh,tol);
  const removed=new Set<number>();
  capped.caps.forEach(([from,to],k)=>{
   const loop=capped.loops[k],faces=capped.faces.slice(from,to),capArea=faces.reduce((s,f)=>s+area(capped.verts,f),0);
   // Flat: every rim corner within the tolerance of the rim's plane.
   const {centre:c,flat}=rimPlane(loop.map(i=>capped.verts[i]),tol*5),at=round(c);
   if(flat&&conservative&&capArea>0.05*surfaceArea){
    for(let f=from;f<to;f++)removed.add(f);
    refused.push({kind:'large-flat',count:1,areaMm2:capArea,edges:loop.length,at});return;
   }
   if(!flat&&capArea>share*surfaceArea){for(let f=from;f<to;f++)removed.add(f);refused.push({kind:'large-opening',count:1,areaMm2:capArea,edges:loop.length,at});return;}
   const entry:MeshRepairChange={kind:'closed-opening',count:1,opening:k,areaMm2:capArea,edges:loop.length,flat,at};
   changes.push(entry);for(const f of faces)caps.set(f,entry);
  });
  if(capped.skipped)refused.push({kind:'open-walk',count:capped.skipped});
  mesh={verts:capped.verts,faces:capped.faces.filter((_,i)=>!removed.has(i))};
  // Caps can meet along an edge (separating keeps the face objects of faces it does not touch).
  const uses=new Map<string,number>();for(const [a,b,c] of mesh.faces)for(const [p,q] of [[a,b],[b,c],[c,a]])uses.set(edgeKey(p,q),(uses.get(edgeKey(p,q))??0)+1);
  if(enabled('touching-edge')&&[...uses.values()].some(u=>u>2)){const before=mesh.faces,after=separateTouchingEdges(mesh);after.faces.forEach((f,i)=>{const was=before[i],entry=was&&caps.get(was);if(entry&&f!==was)caps.set(f,entry);});mesh=after;}
 }
 // 8. Shells: loose open pieces go; a sheet stays open (its caps are taken back: a sheet folded onto itself has no volume);
 // closed shells face outward, or inward inside an odd number of others (a sealed void).
 {
  const shells=shellsOf(mesh.faces),closed:number[][]=[],drop=new Set<number>();let loose=0,looseArea=0,stillOpen=0;let openAt:Vec3|undefined;
  const isClosed=(list:readonly number[])=>{const sides=new Map<string,number>();for(const i of list){const [a,b,c]=mesh.faces[i];for(const [p,q] of [[a,b],[b,c],[c,a]]){const key=edgeKey(p,q),side=p<q?1:2,had=sides.get(key)??0;if(had&side)return false;sides.set(key,had|side);}}return [...sides.values()].every(v=>v===3);};
  for(const list of shells){
   const a=list.reduce((s,i)=>s+area(mesh.verts,mesh.faces[i]),0),volume=Math.abs(signedVolume(mesh.verts,list.map(i=>mesh.faces[i])));
   if(isClosed(list)&&volume>SHEET_MM*a){closed.push(list);continue;}
   const own=list.filter(i=>!caps.has(mesh.faces[i])),ownArea=own.reduce((s,i)=>s+area(mesh.verts,mesh.faces[i]),0);
   for(const i of list){const entry=caps.get(mesh.faces[i]);if(entry){drop.add(i);const at=changes.indexOf(entry);if(at>=0)changes.splice(at,1);}}
   if(!conservative&&enabled('loose-piece')&&enabled('closed-opening')&&ownArea<LOOSE_SHARE*surfaceArea){loose++;looseArea+=ownArea;own.forEach(i=>drop.add(i));continue;}
   const sides=new Map<string,number>();for(const i of own){const [x,y,z]=mesh.faces[i];for(const [p,q] of [[x,y],[y,z],[z,x]])sides.set(edgeKey(p,q),(sides.get(edgeKey(p,q))??0)+1);}
   stillOpen+=[...sides.values()].filter(v=>v===1).length;openAt??=round(centre(mesh.verts,mesh.faces[own[0]]));
  }
  if(loose)changes.push({kind:'loose-piece',count:loose,areaMm2:looseArea});
  const faces=[...mesh.faces];let turnedShells=0;
  if(closed.length&&enabled('turned-shell')){
   // Inside another shell: all of up to 16 of its corners are (a shell that crosses another is not inside it).
   const queries=closed.length>1&&closed.length<=200?closed.map(list=>new InsideQuery({verts:mesh.verts,faces:list.map(i=>faces[i])})):undefined;
   closed.forEach((list,k)=>{
    const corners=[...new Set(list.flatMap(i=>[faces[i][0],faces[i][1],faces[i][2]] as number[]))],step=Math.max(1,Math.floor(corners.length/16)),samples=corners.filter((_,i)=>i%step===0).slice(0,16).map(v=>mesh.verts[v]);
    const depth=queries?queries.filter((q,j)=>j!==k&&samples.every(p=>Math.abs(q.winding(p))>0.5)).length:0;
    const volume=signedVolume(mesh.verts,list.map(i=>faces[i]));
    if((volume>0)===(depth%2===0))return;
    for(const i of list){const [a,b,c,col]=faces[i];faces[i]=[a,c,b,col];}turnedShells++;
   });
  }
  // Validate all caps together first. Removing one earlier would make the
  // sheet guard roll back every other cap on the same shell.
  if(leaveOpen.size){
   for(const list of closed)for(const i of list){
    const entry=caps.get(mesh.faces[i]);
    if(entry?.opening===undefined||!leaveOpen.has(entry.opening))continue;
    drop.add(i);
    const index=changes.indexOf(entry);
    if(index>=0){changes.splice(index,1);stillOpen+=entry.edges??0;openAt??=entry.at;}
   }
  }
  change({kind:'turned-shell',count:turnedShells});
  mesh={verts:mesh.verts,faces:faces.filter((_,i)=>!drop.has(i))};
  if(stillOpen)refused.push({kind:'still-open',count:stillOpen,...(openAt?{at:openAt}:{})});
 }
 // 9. Surfaces that cross: overlapping shells are merged by the mesh kernel; a shell crossing itself is named.
 let merged:{positions:number[];indices:number[]}|undefined;
 {
  const shells=shellsOf(mesh.faces),shellOf=new Int32Array(mesh.faces.length);shells.forEach((list,k)=>list.forEach(i=>{shellOf[i]=k;}));
  const pairs=crossings(mesh.verts,mesh.faces),own=pairs.filter(([i,j])=>shellOf[i]===shellOf[j]),between=pairs.filter(([i,j])=>shellOf[i]!==shellOf[j]);
  const allClosed=!refused.some(r=>r.kind==='still-open'||r.kind==='one-sided'||r.kind==='large-opening'||r.kind==='large-flat'||r.kind==='open-walk');
  const touched=shells.length>1&&allClosed&&!own.length&&options.union?touchingShells(mesh.verts,mesh.faces,shellOf,Math.max(weldMm*10,diagonal*1e-5)):new Set<number>();
  if(between.length||touched.size){
   const overlapping=new Set([...between.flatMap(([i,j])=>[shellOf[i],shellOf[j]]),...touched]);
   const union=allClosed&&!own.length&&!conservative&&enabled('merged-shells')?options.union:undefined;
   const parts=shells.map(list=>{const faces=list.map(i=>mesh.faces[i]);return {list,faces,volume:signedVolume(mesh.verts,faces)};});
   const result=union?.(parts.map(({faces,volume})=>{const ids=new Map<number,number>(),positions:number[]=[],indices:number[]=[];for(const f of faces)for(let k=0;k<3;k++){const v=f[k] as number;let id=ids.get(v);if(id===undefined){id=ids.size;ids.set(v,id);positions.push(...mesh.verts[v]);}indices.push(id);}return {positions,indices,inward:volume<0};}));
   if(result&&result.indices.length){merged=result;changes.push({kind:'merged-shells',count:overlapping.size,volumeBeforeMm3:parts.reduce((s,p)=>s+p.volume,0),volumeAfterMm3:result.volume});}
   else if(between.length)refused.push({kind:'overlapping-shells',count:new Set(between.flatMap(([i,j])=>[shellOf[i],shellOf[j]])).size,at:round(centre(mesh.verts,mesh.faces[between[0][0]]))});
  }
  if(own.length){
   // Localized self-crossing inside a closed shell (P27): excise the crossing faces, cap the resulting
   // openings, re-orient, and accept only if the result is a valid closed solid with zero crossings.
   const crossingFaces=new Set(own.flatMap(([i,j])=>[i,j]));
   let resolvedSelf=false;
   if(enabled('resolved-self-crossing')&&enabled('closed-opening')&&enabled('turned-triangles')&&!conservative&&allClosed&&!merged&&crossingFaces.size<mesh.faces.length*0.25){
    const pruned:IndexedMesh={verts:mesh.verts,faces:mesh.faces.filter((_,i)=>!crossingFaces.has(i))};
    const tol=Math.max(weldMm*20,diagonal*1e-5);
    const recapped=capLoops(pruned,tol);
    if(!recapped.skipped){
     const reoriented=orientConsistently(recapped.faces);
     if(!reoriented.oneSided){
      const candidate:IndexedMesh={verts:recapped.verts,faces:reoriented.faces};
      const candStats=stats(candidate,weldMm,tol*5);
      if(candStats.closed&&candStats.volumeMm3>0&&crossings(candidate.verts,candidate.faces,1).length===0){
       mesh=candidate;
       changes.push({kind:'resolved-self-crossing',count:own.length,at:round(centre(recapped.verts,pruned.faces[0]??recapped.faces[0]))});
       resolvedSelf=true;
      }
     }
    }
   }
   if(!resolvedSelf)refused.push({kind:'crosses-itself',count:own.length,at:round(centre(mesh.verts,mesh.faces[own[0][0]]))});
  }
 }
 // Only the corners that triangles use, in the order they are first used.
 let out:{positions:number[];indices:number[]};
 if(merged)out=merged;
 else{const ids=new Map<number,number>(),positionsOut:number[]=[],indicesOut:number[]=[];for(const f of mesh.faces)for(let k=0;k<3;k++){const v=f[k] as number;let id=ids.get(v);if(id===undefined){id=ids.size;ids.set(v,id);positionsOut.push(...mesh.verts[v]);}indicesOut.push(id);}out={positions:positionsOut,indices:indicesOut};}
 if(!out.indices.length||out.positions.length>MAX_VERTICES*3)return {...settings,version:MESH_REPAIR_VERSION,positions:Array.from(positions),indices:Array.from(indices),changes:[],refused:[{kind:out.indices.length?'too-large':'empty',count:1}],before,after:before,solid:false};
 changes.sort((a,b)=>ORDER.indexOf(a.kind)-ORDER.indexOf(b.kind));
 const finalMesh:IndexedMesh={verts:Array.from({length:out.positions.length/3},(_,i)=>out.positions.slice(i*3,i*3+3)),faces:Array.from({length:out.indices.length/3},(_,i)=>[out.indices[i*3],out.indices[i*3+1],out.indices[i*3+2],'0'] as Face)};
 const after=changes.length?stats(finalMesh,weldMm,tol*5,options.marks):before;
 // Nothing changed: the file's own triangles stay, also their order.
 if(!changes.length)return {...settings,version:MESH_REPAIR_VERSION,positions:Array.from(positions),indices:Array.from(indices),changes,refused,before,after:before,solid:before.closed};
 return {...settings,version:MESH_REPAIR_VERSION,positions:out.positions,indices:out.indices,changes,refused,before,after,solid:after.closed};
}

/** Print screening uses the same settings, wall sampler and six orientations as
 * the Printability tool. Only the screening copy receives the body transform. */
export function repairMesh(positions:ArrayLike<number>,indices:ArrayLike<number>,options:MeshRepairInternalOptions={}):MeshRepairResult{
 const repaired=repairGeometry(positions,indices,options);
 const result=options.deviation?{...repaired,deviation:measureMeshDeviation({positions,indices},repaired,
  {perFace:options.marks,transform:options.print?.transform})}:repaired;
 if(!options.print||!result.solid||result.refused.length)return result;
 const {transform,minWallMm}=options.print;
 const points=new Float32Array(result.positions);
 if(transform)for(let i=0;i<points.length;i+=3){
  points.set(localToWorldPoint([result.positions[i],result.positions[i+1],result.positions[i+2]],transform),i);
 }
 const body={id:'mesh',name:'mesh',positions:points,indices:new Uint32Array(result.indices)};
 const [report]=checkPrintability([body],{minWallMm}).bodies;
 const best=report.orientations?.[0],current=report.current;
 if(!current||!best)return result;
 const {thresholdMm,thinnestMm,sampleCount,violations,truncated}=report.minWall;
 return {...result,print:{thresholdMm,thinnestMm,sampleCount,thinSpots:violations,truncated,
  unsupportedAreaMm2:current.unsupportedAreaMm2,fitsBed:current.fitsBed,bestAxis:best.label??'+z',
  bestUnsupportedAreaMm2:best.unsupportedAreaMm2,bestFitsBed:best.fitsBed}};
}
