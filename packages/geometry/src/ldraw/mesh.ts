// SPDX-License-Identifier: BSD-3-Clause
// LDraw triangles to closed shells: LDraw space to millimetres (Z up), welding, T-junction repair,
// capping planar holes (studs standing on a face that is not cut out), and the topology checks
// that decide whether a shell is a closed solid.
//
// Adapted from ldraw-stl (https://github.com/CrispStrobe/ldraw-stl, src/core/mesh.mjs at defa2e2) by
// its author, CrispStrobe, the sole copyright holder, who contributes this adaptation to CrispCAD
// under BSD-3-Clause (ldraw-stl itself is published under MPL-2.0). See THIRD-PARTY-NOTICES.md and
// docs/LDRAW.md. Changes: TypeScript, shells that come out inside out are turned (and counted).
import {MM_PER_LDU,motionBetween} from './parse.js';
import {DIRECTIONS,InsideQuery} from './inside.js';
import {lookChange} from './look.js';
import type {LookChange} from './look.js';
import type {FlattenState,LdrawTriangle} from './parse.js';

export type Face=[number,number,number,string];
export interface IndexedMesh {verts:number[][];faces:Face[]}

/** LDraw is −Y up; CrispCAD is Z up, in mm. (x, y, z) → (x, z, −y) is a proper rotation, so the
 * winding (and the outward normals) stay. */
export function toPrintSpace(tris:readonly LdrawTriangle[],scale=1):LdrawTriangle[]{
 const k=MM_PER_LDU*scale;
 return tris.map(({c,v,p})=>{
  const o=new Array<number>(9);
  for(let i=0;i<3;i++){o[i*3]=v[i*3]*k;o[i*3+1]=v[i*3+2]*k;o[i*3+2]=-v[i*3+1]*k;}
  return {c,v:o,p};
 });
}
export function bounds(tris:readonly {v:number[]}[]){
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const {v} of tris)for(let i=0;i<9;i++){min[i%3]=Math.min(min[i%3],v[i]);max[i%3]=Math.max(max[i%3],v[i]);}
 return {min,max,size:max.map((x,i)=>x-min[i])};
}
export function normal(v:readonly number[]):[number,number,number,number]|null{
 const ux=v[3]-v[0],uy=v[4]-v[1],uz=v[5]-v[2],wx=v[6]-v[0],wy=v[7]-v[1],wz=v[8]-v[2];
 const nx=uy*wz-uz*wy,ny=uz*wx-ux*wz,nz=ux*wy-uy*wx,len=Math.hypot(nx,ny,nz);
 return len===0?null:[nx/len,ny/len,nz/len,len/2];
}
/** Welds vertices closer than `eps` (bucketed on an eps grid, matched against the 27 neighbouring
 * cells, so float noise across a cell border still welds); drops degenerate triangles. */
export function weld(tris:readonly {c:string;v:number[]}[],eps:number):IndexedMesh{
 const grid=new Map<string,number[]>(),verts:number[][]=[],faces:Face[]=[];
 const id=(x:number,y:number,z:number)=>{
  const gx=Math.round(x/eps),gy=Math.round(y/eps),gz=Math.round(z/eps);
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++){
   const cell=grid.get(`${gx+dx},${gy+dy},${gz+dz}`);if(!cell)continue;
   for(const i of cell){const v=verts[i];if(Math.abs(v[0]-x)<=eps&&Math.abs(v[1]-y)<=eps&&Math.abs(v[2]-z)<=eps)return i;}
  }
  const i=verts.length;verts.push([x,y,z]);
  const key=`${gx},${gy},${gz}`;let cell=grid.get(key);if(!cell)grid.set(key,cell=[]);cell.push(i);
  return i;
 };
 for(const tri of tris){
  const a=id(tri.v[0],tri.v[1],tri.v[2]),b=id(tri.v[3],tri.v[4],tri.v[5]),c=id(tri.v[6],tri.v[7],tri.v[8]);
  if(a===b||b===c||a===c)continue;
  faces.push([a,b,c,tri.c]);
 }
 return {verts,faces};
}
const edgeKey=(p:number,q:number)=>p<q?`${p},${q}`:`${q},${p}`;
function edgeCounts(faces:readonly Face[]){
 const count=new Map<string,number>();
 for(const [a,b,c] of faces)for(const [p,q] of [[a,b],[b,c],[c,a]])count.set(edgeKey(p,q),(count.get(edgeKey(p,q))??0)+1);
 return count;
}
/** LDraw meshes are full of T-junctions: a vertex of one primitive on the edge of a neighbouring
 * triangle leaves open edges. Each open edge is split at every open vertex lying on it (a fan from
 * the opposite corner) until nothing changes. */
export function repairTJunctions(mesh:IndexedMesh,eps:number):IndexedMesh{
 const {verts}=mesh;let faces=mesh.faces;
 for(let pass=0;pass<8;pass++){
  const count=edgeCounts(faces),open=(p:number,q:number)=>count.get(edgeKey(p,q))===1;
  const boundary=new Set<number>();
  for(const [k,n] of count)if(n===1)for(const i of k.split(','))boundary.add(+i);
  // Open vertices on a coarse grid, so each edge only looks at vertices near it.
  const cell=2,grid=new Map<string,number[]>();
  for(const i of boundary){const k=verts[i].map(x=>Math.floor(x/cell)).join(',');let list=grid.get(k);if(!list)grid.set(k,list=[]);list.push(i);}
  const near=(P:number[],Q:number[]):Iterable<number>=>{
   const lo=[0,1,2].map(k=>Math.floor((Math.min(P[k],Q[k])-eps)/cell)),hi=[0,1,2].map(k=>Math.floor((Math.max(P[k],Q[k])+eps)/cell));
   if((hi[0]-lo[0]+1)*(hi[1]-lo[1]+1)*(hi[2]-lo[2]+1)>grid.size)return boundary;
   const out:number[]=[];
   for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++){const c=grid.get(`${x},${y},${z}`);if(c)out.push(...c);}
   return out;
  };
  const onEdge=(p:number,q:number)=>{
   const P=verts[p],Q=verts[q],d=[Q[0]-P[0],Q[1]-P[1],Q[2]-P[2]],len2=d[0]*d[0]+d[1]*d[1]+d[2]*d[2],hits:[number,number][]=[];
   for(const i of near(P,Q)){
    if(i===p||i===q)continue;
    const V=verts[i],w=[V[0]-P[0],V[1]-P[1],V[2]-P[2]],s=(w[0]*d[0]+w[1]*d[1]+w[2]*d[2])/len2;
    if(s<=1e-6||s>=1-1e-6)continue;
    const e=[w[0]-s*d[0],w[1]-s*d[1],w[2]-s*d[2]];
    if(e[0]*e[0]+e[1]*e[1]+e[2]*e[2]<eps*eps)hits.push([s,i]);
   }
   return hits.sort((x,y)=>x[0]-y[0]).map(h=>h[1]);
  };
  let changed=0;const next:Face[]=[];
  for(const f of faces){
   const [a,b,c,col]=f;let split:[number,number,number,number[]]|null=null;
   for(const [p,q,r] of [[a,b,c],[b,c,a],[c,a,b]]){if(!open(p,q))continue;const mids=onEdge(p,q);if(mids.length){split=[p,q,r,mids];break;}}
   if(!split){next.push(f);continue;}
   const [p,q,r,mids]=split,chain=[p,...mids,q];
   for(let i=0;i+1<chain.length;i++)next.push([chain[i],chain[i+1],r,col]);
   changed++;
  }
  faces=next;
  if(!changed)break;
 }
 return {verts,faces};
}
/** Parts are authored from shapes that touch along an edge, which then has more than two faces. The
 * faces around such an edge are paired across the solid wedge between them, and its vertices are
 * separated where the pairs part, so each shape keeps its own closed surface. Positions do not change. */
export function separateTouchingEdges(mesh:IndexedMesh):IndexedMesh{
 type Side={face:number;at:number;forward:boolean};
 const {verts,faces}=mesh,edges=new Map<string,Side[]>(),corner=(face:number,at:number)=>faces[face][at%3] as number;
 faces.forEach((_,face)=>{for(let at=0;at<3;at++){const key=edgeKey(corner(face,at),corner(face,at+1)),side={face,at,forward:corner(face,at)<corner(face,at+1)},list=edges.get(key);if(list)list.push(side);else edges.set(key,[side]);}});
 const contested=[...edges.values()].filter(l=>l.length>2||l.length===2&&l[0].forward===l[1].forward);
 if(!contested.length)return mesh;
 const split=new Set(contested.flatMap(([{face,at}])=>[corner(face,at),corner(face,at+1)]));
 // Corners of faces (3 per face) that stay one vertex.
 const parent=Array.from({length:faces.length*3},(_,i)=>i),find=(i:number):number=>{while(parent[i]!==i)i=parent[i]=parent[parent[i]];return i;};
 const join=(a:Side,b:Side)=>{// a runs p→q, b runs q→p
  parent[find(a.face*3+a.at)]=find(b.face*3+(b.at+1)%3);parent[find(a.face*3+(a.at+1)%3)]=find(b.face*3+b.at);
 };
 const paired:[Side,Side][]=[];
 const sub=(a:readonly number[],b:readonly number[])=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
 for(const list of edges.values()){
  if(list.length===2&&list[0].forward!==list[1].forward){join(list[0],list[1]);continue;}
  if(list.length<2)continue;
  const [first]=list,o=verts[corner(first.face,first.at)],e=sub(verts[corner(first.face,first.at+1)],o),ee=dot(e,e);
  const frames=list.map(({face,at})=>{const f=faces[face],w=sub(verts[corner(face,at+2)],o),k=dot(w,e)/ee,d=w.map((x,i)=>x-k*e[i]),n=normal([...verts[f[0]],...verts[f[1]],...verts[f[2]]])??[0,0,1,0],l=Math.hypot(d[0],d[1],d[2])||1;return {d:d.map(x=>x/l),n};});
  // Turning from one face into the solid (against its normal), the first opposite face closes the wedge.
  const pairs:[number,number,number][]=[];
  list.forEach((a,i)=>{if(!a.forward)return;list.forEach((b,j)=>{if(b.forward)return;const turn=Math.atan2(-dot(frames[j].d,frames[i].n),dot(frames[j].d,frames[i].d));pairs.push([turn>1e-6?turn:turn+2*Math.PI,i,j]);});});
  const used=new Set<number>();
  for(const [,i,j] of pairs.sort((x,y)=>x[0]-y[0])){if(used.has(i)||used.has(j))continue;used.add(i);used.add(j);join(list[i],list[j]);paired.push([list[i],list[j]]);}
 }
 const out=[...verts],ids=new Map<number,number>(),taken=new Set<number>();
 const id=(v:number,corner:number)=>{
  if(!split.has(v))return v;
  const root=find(corner);let known=ids.get(root);
  if(known===undefined){if(taken.has(v)){known=out.length;out.push([...verts[v]]);}else{known=v;taken.add(v);}ids.set(root,known);}
  return known;
 };
 const result:Face[]=faces.map(([a,b,c,col],f)=>[id(a,f*3),id(b,f*3+1),id(c,f*3+2),col]);
 // Two shapes can stay joined at both ends of the edge they touch in. Each further pair then gets a point
 // of its own in the middle of the edge, so that every edge has two faces.
 const seen=new Set<string>(),parts=new Map<number,Face[]>();
 for(const [a,b] of paired){
  const p=result[a.face][a.at] as number,q=result[a.face][(a.at+1)%3] as number,key=edgeKey(p,q);
  if(!seen.has(key)){seen.add(key);continue;}
  const m=out.length;out.push(out[p].map((x,i)=>(x+out[q][i])/2));
  for(const [face,from,to] of [[a.face,p,q],[b.face,q,p]]){
   const list=parts.get(face)??[result[face]],at=list.findIndex(f=>[0,1,2].some(k=>f[k]===from&&f[(k+1)%3]===to));if(at<0)continue;
   const f=list[at],k=[0,1,2].find(k=>f[k]===from&&f[(k+1)%3]===to)!,apex=f[(k+2)%3] as number;
   list.splice(at,1,[from,m,apex,f[3]],[m,to,apex,f[3]]);parts.set(face,list);
  }
 }
 if(!parts.size)return {verts:out,faces:result};
 // Pieces of a face go to the end: the order of the other faces stays.
 return {verts:out,faces:[...result.map((f,i)=>parts.get(i)?.[0]??f),...[...parts.values()].flatMap(list=>list.slice(1))]};
}
/** How to read open edges where more than one reading is possible. `across`: where several openings meet
 * in a vertex, turn across the opening to the nearest open edge (else take any). `rings`: a rim inside
 * another of the same plane, run the other way, bounds a ring with it (else each is capped alone). */
interface Reading {readonly across:boolean;readonly rings:boolean}
/** With more rims than this left open, another reading would not close the part. */
const MANY_OPEN=30;
const READINGS:readonly Reading[]=[{across:true,rings:true},{across:false,rings:true},{across:true,rings:false},{across:false,rings:false}];
/** The closed loops of open edges, in the direction of their faces. A walk that comes back to one of its vertices is cut into simple loops there. `stray`
 * counts walks that do not close. */
function boundaryLoops({verts,faces}:IndexedMesh,across:boolean):{loops:number[][];colours:string[];stray:number}{
 type Open={p:number;q:number;face:number};
 // An edge is open in the direction more of its faces run, once for each face without a counterpart.
 const sides=new Map<string,Open[][]>(),next=new Map<number,Open[]>();
 faces.forEach(([a,b,c],face)=>{for(const [p,q] of [[a,b],[b,c],[c,a]]){const key=edgeKey(p,q);let both=sides.get(key);if(!both)sides.set(key,both=[[],[]]);both[p<q?0:1].push({p,q,face});}});
 for(const [one,other] of sides.values())for(const edge of one.length>other.length?one.slice(other.length):other.slice(one.length)){const list=next.get(edge.p);if(list)list.push(edge);else next.set(edge.p,[edge]);}
 const take=(from:Open|undefined,at:number):Open|undefined=>{
  const list=next.get(at);if(!list?.length)return undefined;
  let best=list.length-1;
  if(across&&from&&list.length>1){
   const o=verts[at],d=verts[from.p].map((x,i)=>x-o[i]),[a,b,c]=faces[from.face],n=normal([...verts[a],...verts[b],...verts[c]])??[0,0,1,0];
   const e=[n[1]*d[2]-n[2]*d[1],n[2]*d[0]-n[0]*d[2],n[0]*d[1]-n[1]*d[0]];let least=Infinity;
   list.forEach(({q},k)=>{const x=verts[q].map((v,i)=>v-o[i]),turn=Math.atan2(e[0]*x[0]+e[1]*x[1]+e[2]*x[2],d[0]*x[0]+d[1]*x[1]+d[2]*x[2]),angle=turn>=-1e-9?turn:turn+2*Math.PI;if(angle<least){least=angle;best=k;}});
  }
  return list.splice(best,1)[0];
 };
 const loops:number[][]=[],colours:string[]=[];let stray=0;
 for(const start of next.keys())while(next.get(start)!.length){
  const path=[start],walked:Open[]=[],at=new Map([[start,0]]);
  for(;;){
   const edge=take(walked[walked.length-1],path[path.length-1]);
   if(!edge){if(path.length>1)stray++;break;}
   walked.push(edge);const seen=at.get(edge.q);
   if(seen===undefined){at.set(edge.q,path.length);path.push(edge.q);continue;}
   // Back at a vertex of this walk: what lies between is a simple loop.
   const loop=path.splice(seen+1);loops.push([edge.q,...loop]);colours.push(faces[walked[seen].face][3]);walked.length=seen;for(const v of loop)at.delete(v);
   if(path.length===1)break;
  }
 }
 return {loops,colours,stray};
}
/** Whether a point of a polygon's plane (normal u) lies inside it. */
function insidePolygon(p:readonly number[],P:readonly (readonly number[])[],u:readonly number[]):boolean{
 let turn=0;// the angle the outline turns around the point
 for(let i=0;i<P.length;i++){
  const a=P[i].map((x,k)=>x-p[k]),b=P[(i+1)%P.length].map((x,k)=>x-p[k]);
  turn+=Math.atan2((a[1]*b[2]-a[2]*b[1])*u[0]+(a[2]*b[0]-a[0]*b[2])*u[1]+(a[0]*b[1]-a[1]*b[0])*u[2],a[0]*b[0]+a[1]*b[1]+a[2]*b[2]);
 }
 return Math.abs(turn)>Math.PI;
}
/** Largest loop filled without a plane (the search grows with the cube of its length). */
const MAX_CURVED_LOOP=320;
/** Triangles of the smallest area spanning a closed loop that need not be planar, over the loop's own
 * vertices (Barequet and Sharir's dynamic programme), so the part's extent cannot grow. Diagonals the
 * mesh already has as edges are avoided. Null when there is none. */
function minimalFill(loop:readonly number[],verts:readonly number[][],taken:(p:number,q:number)=>boolean,flat=false):[number,number,number][]|null{
 const n=loop.length;if(n<3||n>MAX_CURVED_LOOP)return null;
 const P=loop.map(i=>verts[i]),cost=new Float64Array(n*n).fill(Infinity),split=new Int16Array(n*n).fill(-1);
 const usable=(i:number,k:number)=>k-i===1||i===0&&k===n-1||!taken(loop[i],loop[k]);
 for(let i=0;i+1<n;i++)cost[i*n+i+1]=0;
 for(let span=2;span<n;span++)for(let i=0;i+span<n;i++){
  const k=i+span;if(!usable(i,k))continue;
  for(let m=i+1;m<k;m++){
   const rest=cost[i*n+m]+cost[m*n+k];if(!(rest<cost[i*n+k]))continue;
   const area=normal([...P[i],...P[m],...P[k]])?.[3]??0;if(area<1e-9&&!flat)continue;
   if(rest+area<cost[i*n+k]){cost[i*n+k]=rest+area;split[i*n+k]=m;}
  }
 }
 if(!Number.isFinite(cost[n-1]))return null;
 const out:[number,number,number][]=[],stack:[number,number][]=[[0,n-1]];
 while(stack.length){const [i,k]=stack.pop()!;if(k-i<2)continue;const m=split[i*n+k];out.push([i,m,k]);stack.push([i,m],[m,k]);}
 return out;
}
/** Closes what T-junction repair leaves open, mostly studs, tubes, pins and ribs standing on a face
 * that is not cut out underneath. A planar loop that is star-shaped from its centroid gets a fan,
 * other flat loops are ear-clipped, loops that are not planar (a rib on a round pin) get the smallest
 * surface over their own vertices. Caps are wound against the rim; none reaches outside the loop's
 * extent. The returned `caps` are the face ranges added, one per loop. */
export function capLoops(mesh:IndexedMesh,tol:number,reading:Reading=READINGS[0]):IndexedMesh&{capped:number;skipped:number;caps:[number,number][];loops:number[][]}{
 const filled:number[][]=[];
 const verts=[...mesh.verts],faces=[...mesh.faces],{loops,colours,stray}=boundaryLoops({verts,faces},reading.across),caps:[number,number][]=[];
 const edges=new Set(edgeCounts(faces).keys()),taken=(p:number,q:number)=>edges.has(edgeKey(p,q));
 let skipped=stray;
 const add=(list:readonly (readonly [number,number,number])[],col:string)=>{
  caps.push([faces.length,faces.length+list.length]);
  for(const [a,b,c] of list){faces.push([a,b,c,col]);for(const [p,q] of [[a,b],[b,c],[c,a]])edges.add(edgeKey(p,q));}
 };
 const plane=(loop:readonly number[])=>{
  const P=loop.map(i=>verts[i]),cen=[0,1,2].map(k=>P.reduce((s,p)=>s+p[k],0)/P.length),n=[0,0,0];
  for(let i=0;i<P.length;i++){// Newell normal of the rim
   const a=P[i],b=P[(i+1)%P.length];
   n[0]+=(a[1]-b[1])*(a[2]+b[2]);n[1]+=(a[2]-b[2])*(a[0]+b[0]);n[2]+=(a[0]-b[0])*(a[1]+b[1]);
  }
  const len=Math.hypot(n[0],n[1],n[2]),u=n.map(x=>x/(len||1)),off=(p:readonly number[])=>Math.abs((p[0]-cen[0])*u[0]+(p[1]-cen[1])*u[1]+(p[2]-cen[2])*u[2]);
  return {P,cen,len,u,off,flat:len>0&&P.every(p=>off(p)<tol)};
 };
 // Rings: each inner rim is cut into the outer one along a slit, so one outline bounds the ring.
 const inner=new Set<number>();
 if(reading.rings){
  const planes=loops.map(plane),order=loops.map((_,i)=>i).filter(i=>planes[i].flat).sort((a,b)=>planes[a].len-planes[b].len);
  const loopBoxes=loops.map(loop=>{const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(const v of loop)for(let k=0;k<3;k++){const x=verts[v][k];if(x<min[k])min[k]=x;if(x>max[k])max[k]=x;}return {min,max};});
  const slits=new Map<number,number[]>();
  const margin=tol*2;
  for(let pos=0;pos<order.length;pos++){
   const hole=order[pos],h=planes[hole],hb=loopBoxes[hole];
   let outer:number|undefined;
   for(let k=pos+1;k<order.length;k++){
    const i=order[k];
    if(planes[i].len<=h.len)continue;
    const ob=loopBoxes[i];
    if(hb.min[0]<ob.min[0]-margin||hb.max[0]>ob.max[0]+margin||hb.min[1]<ob.min[1]-margin||hb.max[1]>ob.max[1]+margin||hb.min[2]<ob.min[2]-margin||hb.max[2]>ob.max[2]+margin)continue;
    if(planes[i].u[0]*h.u[0]+planes[i].u[1]*h.u[1]+planes[i].u[2]*h.u[2]<-0.999&&h.P.every(p=>planes[i].off(p)<margin)&&insidePolygon(h.P[0],planes[i].P,planes[i].u)){outer=i;break;}
   }
   if(outer!==undefined){const list=slits.get(outer);if(list)list.push(hole);else slits.set(outer,[hole]);inner.add(hole);}
  }
  for(const [outer,holes] of slits){
   if(inner.has(outer)){holes.forEach(h=>inner.delete(h));continue;}
   let rim=loops[outer];
   for(const hole of holes){
    let best=[0,0],least=Infinity;
    rim.forEach((v,a)=>loops[hole].forEach((w,b)=>{const d=Math.hypot(...verts[v].map((x,k)=>x-verts[w][k]));if(d<least){least=d;best=[a,b];}}));
    const [a,b]=best,h=loops[hole];
    rim=[...rim.slice(0,a+1),...h.slice(b),...h.slice(0,b+1),...rim.slice(a)];
   }
   const ears=earClip(rim.map(i=>verts[i]),planes[outer].u);
   if(!ears){holes.forEach(h=>inner.delete(h));continue;}
   filled.push(loops[outer]);add(ears.map(([a,b,d])=>[rim[a],rim[d],rim[b]] as const),colours[outer]);inner.add(outer);
  }
 }
 loops.forEach((loop,index)=>{
  if(inner.has(index))return;
  const col=colours[index];
  if(loop.length<3){skipped++;return;}
  const {P,cen,len,u,off,flat}=plane(loop);
  const star=flat&&P.every((a,i)=>{const cr=normal([...cen,...a,...P[(i+1)%P.length]]);return !!cr&&cr[0]*u[0]+cr[1]*u[1]+cr[2]*u[2]>0.5;});
  if(star){const c=verts.length;verts.push(cen);filled.push(loop);add(loop.map((v,i)=>[c,loop[(i+1)%loop.length],v] as const),col);return;}
  // Not star-shaped (an L-shaped cut-out, an angled tile end): ear-clip the flattened loop.
  const ears=len>0&&P.every(p=>off(p)<tol*5)?earClip(P,u):null,clean=ears?.every(([a,b,d])=>[[a,b],[b,d],[d,a]].every(([i,k])=>Math.abs(i-k)===1||Math.abs(i-k)===loop.length-1||!taken(loop[i],loop[k])));
  // Diagonals that coincide with an edge of the mesh are a last resort: separateTouchingEdges untangles them.
  const fill=clean?ears:minimalFill(loop,verts,taken)??ears??minimalFill(loop,verts,()=>false)??minimalFill(loop,verts,()=>false,true);
  if(!fill){
   // Too long, or no free diagonals: a fan from the middle, where the rim goes around it once.
   if(!(len>0&&P.every((a,i)=>{const cr=normal([...cen,...a,...P[(i+1)%P.length]]);return !!cr&&cr[0]*u[0]+cr[1]*u[1]+cr[2]*u[2]>0.05;}))){skipped++;return;}
   const c=verts.length;verts.push(cen);filled.push(loop);add(loop.map((v,i)=>[c,loop[(i+1)%loop.length],v] as const),col);return;
  }
  filled.push(loop);add(fill.map(([a,b,d])=>[loop[a],loop[d],loop[b]] as const),col);
 });
 return {verts,faces,capped:caps.length,skipped,caps,loops:filled};
}
/** Queries are prepared once per list of faces (which does not change afterwards). */
const queries=new WeakMap<readonly Face[],InsideQuery>();
function query(mesh:IndexedMesh):InsideQuery{let q=queries.get(mesh.faces);if(!q)queries.set(mesh.faces,q=new InsideQuery(mesh));return q;}
/** How often a closed mesh winds around a point (0 outside, 1 inside one shell, 2 inside two). */
const windingNumber=(mesh:IndexedMesh,p:readonly number[])=>query(mesh).winding(p);
/** A cap that lies inside the part, or at most this far (mm) from a surface the file has, does not show. */
const HIDDEN_MM=0.1;
/** Thinner than this (volume over area, mm) a closed surface is a sheet folded onto itself. */
const SHEET_MM=0.005;
/** A hole smaller than this (mm²) may be closed all the same. */
const TINY_MM2=0.05;
/** The largest distance (mm) from a vertex of one rim to the other rim's outline. */
function apart(a:readonly number[],b:readonly number[],verts:readonly number[][]):number{
 let most=0;
 for(const v of a){
  const p=verts[v];let least=Infinity;
  b.forEach((w,k)=>{const s=verts[w],e=verts[b[(k+1)%b.length]],d=e.map((x,i)=>x-s[i]),l=d[0]*d[0]+d[1]*d[1]+d[2]*d[2],t=l?Math.max(0,Math.min(1,((p[0]-s[0])*d[0]+(p[1]-s[1])*d[1]+(p[2]-s[2])*d[2])/l)):0;least=Math.min(least,Math.hypot(...p.map((x,i)=>x-s[i]-t*d[i])));});
  most=Math.max(most,least);
 }
 return most;
}
/** Whether no part of a lid shows: each triangle, at several places, lies on one of the part's surfaces or
 * faces into `body`. */
function lidHidden(tris:readonly (readonly number[])[],verts:number[][],own:readonly Face[],body:IndexedMesh):boolean{
 return body.faces.length>0&&tris.every(v=>{
  const m=normal(v);if(!m||m[3]<1e-6)return true;
  return [[1/3,1/3,1/3],[0.6,0.2,0.2],[0.2,0.6,0.2],[0.2,0.2,0.6],[0.06,0.47,0.47],[0.47,0.06,0.47],[0.47,0.47,0.06]].every(([x,y,z])=>{
   const c=[0,1,2].map(k=>v[k]*x+v[k+3]*y+v[k+6]*z);
   return windingNumber(body,c.map((t,k)=>t+m[k]*HIDDEN_MM))>0.5||query({verts,faces:own as Face[]}).near(c,HIDDEN_MM);
  });
 });
}
/** A lid over a rim as a fan from one point inside `body`, no triangle of which shows; null when no point on
 * the line through the rim's middle does. */
function sunkenLid(loop:readonly number[],verts:number[][],own:readonly Face[],body:IndexedMesh,col:string):Face[]|null{
 const n=loop.length;if(n<4||n>MAX_CURVED_LOOP||!body.faces.length)return null;
 const P=loop.map(v=>verts[v]),cen=[0,1,2].map(k=>P.reduce((s,p)=>s+p[k],0)/n),u=[0,0,0];
 for(let i=0;i<n;i++){const a=P[i],b=P[(i+1)%n];u[0]+=(a[1]-b[1])*(a[2]+b[2]);u[1]+=(a[2]-b[2])*(a[0]+b[0]);u[2]+=(a[0]-b[0])*(a[1]+b[1]);}
 const l=Math.hypot(u[0],u[1],u[2]);if(!l)return null;
 const size=Math.max(...P.map(p=>Math.hypot(...p.map((x,k)=>x-cen[k]))));
 // Near the rim's plane first, then further to either side, at most as far as the rim is wide.
 for(let step=0;step<=20;step++)for(const side of step?[1,-1]:[1]){
  const apex=cen.map((x,k)=>x+u[k]/l*side*step*0.05*size);
  if(windingNumber(body,apex)<0.5||!lidHidden(P.map((a,i)=>[...apex,...P[(i+1)%n],...a]),verts,own,body))continue;
  const id=verts.length;verts.push(apex);
  return loop.map((v,i)=>[id,loop[(i+1)%n],v,col]);
 }
 return null;
}
/** A band between two rims that run opposite ways, with any number of points each: from the nearest pair on,
 * always along the shorter diagonal. Null when they are further apart than `far` somewhere. */
function band(a:readonly number[],b:readonly number[],verts:readonly number[][],far:number,col:string):Face[]|null{
 const n=a.length,back=[...b].reverse(),m=back.length,d=(i:number,j:number)=>Math.hypot(...verts[a[i%n]].map((x,k)=>x-verts[back[j%m]][k]));
 if(apart(a,b,verts)>far||apart(b,a,verts)>far)return null;
 let first=0,start=0,least=Infinity;
 for(let i=0;i<n;i++)for(let j=0;j<m;j++)if(d(i,j)<least){least=d(i,j);first=i;start=j;}
 const faces:Face[]=[];let i=0,j=0;
 while(i<n||j<m){
  const along=j>=m||i<n&&d(first+i+1,start+j)<=d(first+i,start+j+1),p=a[(first+i)%n],q=back[(start+j)%m];
  if(along){faces.push([a[(first+i+1)%n],p,q,col]);i++;}else{faces.push([p,q,back[(start+j+1)%m],col]);j++;}
 }
 // Where the rims share a point, the triangle there is none.
 const kept=faces.filter(([p,q,r])=>p!==q&&q!==r&&p!==r);return kept.length?kept:null;
}
/** The wall of a tube whose end is closed as a ring is at most this thick (mm). */
const TUBE_WALL_MM=2.5;
/** Concentric wheel and gear rims (e.g. hub to rim flange) may bridge up to this radial gap (mm). */
const WHEEL_RING_MM=12;
/** Facets that belong to nothing and are narrower than this (mm) are left out. */
const SLIVER_MM=0.1;
/** Free flat sheets get this thickness (mm), so that they can be a solid; the report names them. */
export const SHEET_THICKNESS_MM=0.2;
/** Keeps the caps that belong to the part and takes the others back. A cap inside the part or on one of
 * its surfaces does not change the shape. One that shows stays only when the file's faces already
 * enclose the space under it; one that folds a lone flat side onto itself never stays. Rims left open
 * that way are joined in facing pairs (a web drawn as its two sides, a sleeve without its bore), if that
 * wall is founded; the rest stays open, and with it the part. `visible`: what still shows. */
function settleCaps(open:IndexedMesh,closed:ReturnType<typeof capLoops>,forbidden:ReadonlySet<number>,memo:Map<string,Verdict>):IndexedMesh&{/** The cap a face belongs to, where one does. */capOf:ReadonlyMap<Face,number>;/** A cap was taken back because it would cover something one can see. */covers:boolean;capped:number;skipped:number;visible:{count:number;areaMm2:number};capsMm2:number;unseenMm2:number;sheets:Sheets}{
 const sheets:Sheets={dropped:0,thickened:0,areaMm2:0,from:Infinity};
 const {verts,caps,loops}=closed,visible={count:0,areaMm2:0};let {faces,skipped}=closed;const all=faces;
 const own=open.faces,base:IndexedMesh={verts,faces:own};
 /** The largest triangles stand for a cap. From each, every line of sight that the file's faces leave free
  * is followed outwards and, the other way, to what lies behind the cap: the front of a face or open air is
  * something a person sees there, and the cap would cover it; the back of a face is a side the author
  * left out. `others`: lists of caps the part has besides the file's faces (winding numbers add up, so
  * each list is prepared once). */
 const judge=(list:readonly Face[],...others:Face[][]):Verdict=>{
  const tris=list.map(([a,b,c])=>({c:[0,1,2].map(i=>(verts[a][i]+verts[b][i]+verts[c][i])/3),n:normal([...verts[a],...verts[b],...verts[c]])})).flatMap(({c,n})=>n?[{c,n}]:[]).sort((a,b)=>b.n[3]-a.n[3]),area=tris.reduce((s,f)=>s+f.n[3],0);
  let free=0,covering=0,shows=false;
  for(const {c,n} of tris.slice(0,loops.length>200?4:8)){
   if(query(base).near(c,HIDDEN_MM))continue;
   const front=c.map((x,i)=>x+n[i]*HIDDEN_MM);
   const inside=windingNumber(base,front);
   // Deep in another shape of the part: no line of sight leads there.
   if(inside>0.9)continue;
   if(others.reduce((s,faces)=>s+windingNumber({verts,faces},front),inside)<=0.5)shows=true;
   for(const d of DIRECTIONS){
    const slope=d[0]*n[0]+d[1]*n[1]+d[2]*n[2];if(slope<0.15||query(base).ray(front,d,true))continue;
    free++;
    const behind=query(base).ray(c,d.map(x=>-x));
    if(!behind||!behind.back&&behind.far*slope>HIDDEN_MM*2)covering++;
   }
  }
  const seen=free>0;
  return {shows:shows||seen,seen,founded:covering<=0.1*free||area<=TINY_MM2,area};
 };
 let unseenMm2=0;
 const shown=(v:Verdict)=>{if(v.seen){visible.count++;visible.areaMm2+=v.area;}else if(v.shows)unseenMm2+=v.area;};
 // Connected surfaces, caps included, and how thick each is.
 const parent=faces.map((_,i)=>i),find=(i:number):number=>{while(parent[i]!==i)i=parent[i]=parent[parent[i]];return i;},edges=new Map<string,number>();
 faces.forEach((f,i)=>{for(const [p,q] of [[f[0],f[1]],[f[1],f[2]],[f[2],f[0]]]){const key=edgeKey(p,q),other=edges.get(key);if(other===undefined)edges.set(key,i);else parent[find(i)]=find(other);}});
 const size=new Map<number,{volume:number;area:number}>();
 if(caps.length)faces.forEach(([a,b,c],i)=>{
  const root=find(i),o=verts[faces[root][0]],[u,v,w]=[a,b,c].map(k=>verts[k].map((x,axis)=>x-o[axis])),m=size.get(root)??{volume:0,area:0};
  m.volume+=(u[0]*(v[1]*w[2]-v[2]*w[1])-u[1]*(v[0]*w[2]-v[2]*w[0])+u[2]*(v[0]*w[1]-v[1]*w[0]))/6;m.area+=normal([...verts[a],...verts[b],...verts[c]])?.[3]??0;size.set(root,m);
 });
 const boxes=loops.map(loop=>{const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(const v of loop)for(let k=0;k<3;k++){min[k]=Math.min(min[k],verts[v][k]);max[k]=Math.max(max[k],verts[v][k]);}return {min,max};});
 /** Two rims of as many vertices: the turn of the second (run backwards) that lies nearest to the first. */
 const facing=(i:number,j:number):{b:number[];far:number}|undefined=>{
  const a=loops[i],n=a.length;if(loops[j].length!==n)return undefined;
  // Cheap first: boxes of nearly one size, or one around the other at a tube's thickness.
  const [p,q]=[boxes[i],boxes[j]];if([0,1,2].some(k=>Math.abs(p.max[k]-p.min[k]-q.max[k]+q.min[k])>2*TUBE_WALL_MM+0.1))return undefined;
  if([0,1,2].some(k=>Math.abs(p.max[k]-p.min[k]-q.max[k]+q.min[k])>0.1)&&[0,1,2].some(k=>Math.abs(p.max[k]-q.max[k])>TUBE_WALL_MM+0.1||Math.abs(p.min[k]-q.min[k])>TUBE_WALL_MM+0.1))return undefined;
  const back=[...loops[j]].reverse();let best:{b:number[];far:number}|undefined;
  for(let shift=0;shift<n;shift++){const b=a.map((_,k)=>back[(k+shift)%n]),far=a.reduce((s,v,k)=>s+Math.hypot(...verts[v].map((x,axis)=>x-verts[b[k]][axis])),0)/n;if(!best||far<best.far)best={b,far};}
  if(!best||best.far<=SHEET_MM)return undefined;
  // Facing rims are the same outline, moved: no point strays from the common offset. The two rims of a
  // tube's end lie one in the other at a constant distance, also where the end is cut at a slant.
  const {b,far}=best,offset=[0,1,2].map(axis=>a.reduce((s,v,k)=>s+verts[b[k]][axis]-verts[v][axis],0)/n),stray=Math.max(0.02,0.05*far);
  const moved=a.every((v,k)=>Math.hypot(...offset.map((x,axis)=>verts[b[k]][axis]-verts[v][axis]-x))<=stray);
  const around=!moved&&far<=TUBE_WALL_MM&&a.every((v,k)=>Math.abs(Math.hypot(...verts[v].map((x,axis)=>x-verts[b[k]][axis]))-far)<=Math.max(0.05,0.15*far));
  return moved||around?best:undefined;
 };
 const lids=caps.map(([from,to])=>faces.slice(from,to));
 const allLids=lids.flat();
 // The same rim comes back in other readings and attempts: its verdict stays.
 const remembered=(i:number,find:()=>Verdict)=>{const key=loops[i].join();let v=memo.get(key);if(!v)memo.set(key,v=find());return v;};
 const verdicts=caps.map(([from],i)=>{const {volume,area}=size.get(find(from))!;return Math.abs(volume)<SHEET_MM*area?undefined:remembered(i,()=>judge(lids[i],allLids));});
 // A shape that stands on a round one (a pin on a tube) has a rim bent around it. The smallest surface then
 // cuts through the round one's bore; a lid with its middle inside the material does not. Inside counts only
 // in shapes that are closed for certain, or two such lids would hide each other: rims are settled in
 // turn, and a shape joins the certain ones when all its rims are.
 const bent=new Set(lids.flatMap((lid,i)=>{const n=lid.map(([a,b,c])=>normal([...verts[a],...verts[b],...verts[c]])).filter(x=>!!x);return verdicts[i]&&(verdicts[i]!.seen||forbidden.has(i))&&n.some(x=>x[0]*n[0][0]+x[1]*n[0][1]+x[2]*n[0][2]<0.999)?[i]:[];}));
 const sunk=new Set<number>(),roots=caps.map(([from])=>find(from)),rootOf=faces.map((_,i)=>find(i));
 for(let progress=bent.size>0;progress;){
  progress=false;
  const open=new Set([...bent].map(i=>roots[i])),certain:Face[]=[];
  faces.forEach((f,i)=>{if(i<own.length&&!open.has(rootOf[i]))certain.push(f);});lids.forEach((lid,i)=>{if(!open.has(roots[i]))certain.push(...lid);});
  const body:IndexedMesh={verts,faces:certain};
  for(const i of [...bent]){
   const tris=lids[i].map(f=>[0,1,2].flatMap(k=>verts[f[k] as number]));
   const lid=!forbidden.has(i)&&lidHidden(tris,verts,own,body)?lids[i]:sunkenLid(loops[i],verts,own,body,lids[i][0][3]);
   if(lid){lids[i]=lid;verdicts[i]={shows:false,seen:false,founded:true,area:0};bent.delete(i);sunk.add(i);progress=true;}
  }
 }
 // What is left is judged against the part as a whole, lids included.
 const lidsNow=lids.flat();for(const i of bent)verdicts[i]=judge(lids[i],lidsNow);
 const refusal=verdicts.map((v,i)=>!v?.founded||forbidden.has(i)&&!sunk.has(i));
 const refused:number[]=[],kept:Face[][]=[],capOf=new Map<Face,number>();
 caps.forEach((_,i)=>{if(refusal[i])refused.push(i);else{kept.push(lids[i]);for(const f of lids[i])capOf.set(f,i);shown(verdicts[i]!);}});
 const closedBy=new Set<number>();
 // A wall on top of the file's own one would only fold a sleeve onto itself.
 const shapes=new Map<number,IndexedMesh>(),ownByRoot=new Map<number,Face[]>();
 if(refused.length){for(let k=0;k<own.length;k++){const r=rootOf[k],list=ownByRoot.get(r);if(list)list.push(own[k]);else ownByRoot.set(r,[own[k]]);}}
 const thin=(list:readonly Face[])=>{
  const o=verts[list[0][0]];let volume=0,area=0;
  for(const [a,b,c] of list){const [u,v,w]=[a,b,c].map(k=>verts[k].map((x,axis)=>x-o[axis]));volume+=(u[0]*(v[1]*w[2]-v[2]*w[1])-u[1]*(v[0]*w[2]-v[2]*w[0])+u[2]*(v[0]*w[1]-v[1]*w[0]))/6;area+=normal([...u,...v,...w])?.[3]??0;}
  return Math.abs(volume)<SHEET_MM*area;
 };
 const folds=(i:number,j:number,wall:readonly Face[],narrow=false)=>{
  if(roots[i]!==roots[j])return false;
  const rootFaces=ownByRoot.get(roots[i])??[];
  // A narrow ring on the shape's own face closes a slit; it folds only a shape that is all sheet.
  if(narrow&&!thin([...rootFaces,...lids.flatMap((lid,k)=>k!==i&&k!==j&&roots[k]===roots[i]?lid:[]),...wall]))return false;
  let shape=shapes.get(roots[i]);if(!shape)shapes.set(roots[i],shape={verts,faces:rootFaces});
  return wall.every(([p,q,r])=>query(shape).near([0,1,2].map(k=>(verts[p][k]+verts[q][k]+verts[r][k])/3),HIDDEN_MM));
 };
 let capped=kept.length;const capsMm2=visible.areaMm2;
 if(refused.length){
  const walls:{i:number;j:number;b:number[];far:number}[]=[];
  // Slivers are left out later on; a wall between two of them would be a bar through the part.
  const sliver=(i:number)=>{const l=loops[i],around=l.reduce((s,v,k)=>s+Math.hypot(...verts[v].map((x,axis)=>x-verts[l[(k+1)%l.length]][axis])),0),area=lids[i].reduce((s,[a,b,c])=>s+(normal([...verts[a],...verts[b],...verts[c]])?.[3]??0),0);return area<around/2*SLIVER_MM;};
  // Precompute sliver status and group by vertex count so large rim counts (e.g. u9221) stay fast.
  const byLen=new Map<number,number[]>();
  for(const i of refused){if(sliver(i))continue;const n=loops[i].length,list=byLen.get(n);if(list)list.push(i);else byLen.set(n,[i]);}
  for(const group of byLen.values()){
   for(let a=0;a<group.length;a++)for(let b=a+1;b<group.length;b++){
    const i=group[a],j=group[b],best=facing(i,j);if(best)walls.push({i,j,...best});
   }
  }
  // A tube's end cut at a slant or by a curve: a ring between its two rims, not a lid over the bore.
  // Sweep along min[0] to avoid O(R * N) scans when a part has hundreds of rims.
  const done=closedBy,rings:Face[]=[];
  const byMinX=caps.map((_,j)=>j).filter(j=>!!verdicts[j]).sort((a,b)=>boxes[a].min[0]-boxes[b].min[0]);
  const lowerBoundX=(target:number)=>{let lo=0,hi=byMinX.length;while(lo<hi){const mid=(lo+hi)>>1;if(boxes[byMinX[mid]].min[0]<target)lo=mid+1;else hi=mid;}return lo;};
  for(const i of refused){
   if(done.has(i)||!verdicts[i])continue;
   const bi=boxes[i];
   for(let pos=lowerBoundX(bi.min[0]-TUBE_WALL_MM);pos<byMinX.length;pos++){
    const j=byMinX[pos],bj=boxes[j];
    if(bj.min[0]>bi.min[0]+TUBE_WALL_MM)break;
    if(j===i||done.has(j))continue;
    if(Math.abs(bi.max[0]-bj.max[0])>TUBE_WALL_MM||Math.abs(bi.min[1]-bj.min[1])>TUBE_WALL_MM||Math.abs(bi.max[1]-bj.max[1])>TUBE_WALL_MM||Math.abs(bi.min[2]-bj.min[2])>TUBE_WALL_MM||Math.abs(bi.max[2]-bj.max[2])>TUBE_WALL_MM)continue;
    const ring=band(loops[i],loops[j],verts,TUBE_WALL_MM,all[caps[i][0]][3]);if(!ring||folds(i,j,ring,true))continue;
    const verdict=judge(ring,allLids,ring);
    if(!verdict.founded)continue;
    const at=kept.indexOf(lids[j]);if(at>=0){kept.splice(at,1);const v=verdicts[j]!;if(v.seen){visible.count--;visible.areaMm2-=v.area;}else if(v.shows)unseenMm2-=v.area;}
    done.add(i);done.add(j);rings.push(...ring);shown(verdict);break;
   }
  }
  // Concentric wheel/gear gaps: a remaining refused rim paired with a coaxial rim (refused or kept)
  // with opposite winding and a radial flange gap up to WHEEL_RING_MM (e.g. wheels 3739 and differential 6573).
  const openRefused=refused.filter(i=>!done.has(i)&&!!verdicts[i]);
  if(openRefused.length){
   const rimInfo=new Map<number,{cen:[number,number,number];u:[number,number,number]}>();
   for(let idx=0;idx<caps.length;idx++){
    if(done.has(idx)||!verdicts[idx])continue;
    const l=loops[idx],P=l.map(v=>verts[v]),cen:[number,number,number]=[0,0,0],n:[number,number,number]=[0,0,0];
    for(let k=0;k<P.length;k++){const a=P[k],b=P[(k+1)%P.length];cen[0]+=a[0];cen[1]+=a[1];cen[2]+=a[2];n[0]+=(a[1]-b[1])*(a[2]+b[2]);n[1]+=(a[2]-b[2])*(a[0]+b[0]);n[2]+=(a[0]-b[0])*(a[1]+b[1]);}
    cen[0]/=P.length;cen[1]/=P.length;cen[2]/=P.length;
    const len=Math.hypot(n[0],n[1],n[2]);if(len>1e-9)rimInfo.set(idx,{cen,u:[n[0]/len,n[1]/len,n[2]/len]});
   }
   for(const i of openRefused){
    const ri=rimInfo.get(i);if(done.has(i)||!ri)continue;
    for(const [j,rj] of rimInfo){
     if(j===i||done.has(j))continue;
     if(ri.u[0]*rj.u[0]+ri.u[1]*rj.u[1]+ri.u[2]*rj.u[2]>-0.99)continue;
     const dc=[ri.cen[0]-rj.cen[0],ri.cen[1]-rj.cen[1],ri.cen[2]-rj.cen[2]];
     const axial=Math.abs(dc[0]*ri.u[0]+dc[1]*ri.u[1]+dc[2]*ri.u[2]);
     if(axial>0.5||Math.hypot(dc[0],dc[1],dc[2])>0.5)continue;
     const ring=band(loops[i],loops[j],verts,WHEEL_RING_MM,all[caps[i][0]][3]);if(!ring||folds(i,j,ring,true))continue;
     const verdict=judge(ring,allLids,ring);
     if(!verdict.founded)continue;
     const at=kept.indexOf(lids[j]);if(at>=0){kept.splice(at,1);const v=verdicts[j]!;if(v.seen){visible.count--;visible.areaMm2-=v.area;}else if(v.shows)unseenMm2-=v.area;}
     done.add(i);done.add(j);rings.push(...ring);shown(verdict);break;
    }
   }
  }
  const result=[...own,...kept.flat(),...rings];
  for(const {i,j,b} of walls.sort((x,y)=>x.far-y.far)){
   if(done.has(i)||done.has(j))continue;
   const a=loops[i],n=a.length,col=all[caps[i][0]][3],wall=a.flatMap((v,k):Face[]=>{const l=(k+1)%n;return [[a[l],v,b[k],col],[a[l],b[k],b[l],col]];});
   if(wall.some(([p,q,r])=>p===q||q===r||p===r))continue;
   if(folds(i,j,wall))continue;
   const verdict=judge(wall,allLids,wall);if(!verdict.founded)continue;
   done.add(i);done.add(j);result.push(...wall);shown(verdict);capped++;
  }
  skipped+=refused.filter(i=>!done.has(i)).length;faces=result;
 }else faces=[...own,...kept.flat()];
 if(refused.length){
  const lone=new Map<number,number[]>();
  for(const i of refused)if(!closedBy.has(i)&&!verdicts[i]){const root=find(caps[i][0]),list=lone.get(root);if(list)list.push(i);else lone.set(root,[i]);}
  if(lone.size){const settled=settleSheets(verts,faces,own.length,find,lone);faces=settled.faces;sheets.dropped=settled.dropped;sheets.thickened=settled.thickened;sheets.areaMm2=settled.areaMm2;sheets.from=settled.from;skipped-=[...lone.values()].reduce((n,l)=>n+l.length,0);}
 }
 return {verts,faces,capped,skipped,visible,capsMm2,unseenMm2,sheets,capOf,covers:refused.some(i=>!!verdicts[i]&&!closedBy.has(i))};
}
/** What closing a rim means: it shows in some space, someone can see it, the file supports it. */
interface Verdict {shows:boolean;seen:boolean;founded:boolean;area:number}
/** What became of flat facets that are attached to nothing. */
interface Sheets {dropped:number;thickened:number;areaMm2:number;/** Faces from here on belong to thickened sheets. */from:number}
/** Flat facets attached to nothing else. Inside the part or on one of its surfaces they show nothing new
 * and are left out, as are slivers; one that stands free is a sheet (a pane, a flag) and gets a thickness. */
function settleSheets(verts:number[][],faces:readonly Face[],ownCount:number,find:(i:number)=>number,lone:ReadonlyMap<number,readonly number[]>):{faces:Face[];dropped:number;thickened:number;areaMm2:number;from:number}{
 const members=new Map<number,Face[]>(),rest:Face[]=[];
 faces.forEach((f,i)=>{const root=i<ownCount?find(i):-1;if(lone.has(root)){const list=members.get(root);if(list)list.push(f);else members.set(root,[f]);}else rest.push(f);});
 const body:IndexedMesh={verts,faces:rest},out=[...rest];let dropped=0,thickened=0,areaMm2=0;
 for(const list of members.values()){
  const tris=list.map(([a,b,c])=>({c:[0,1,2].map(i=>(verts[a][i]+verts[b][i]+verts[c][i])/3),n:normal([...verts[a],...verts[b],...verts[c]])})).flatMap(({c,n})=>n?[{c,n}]:[]).sort((x,y)=>y.n[3]-x.n[3]),area=tris.reduce((s,x)=>s+x.n[3],0);
  const count=edgeCounts(list),rim=[...count].filter(([,n])=>n===1).reduce((s,[key])=>{const [p,q]=key.split(',').map(Number);return s+Math.hypot(...verts[p].map((x,i)=>x-verts[q][i]));},0);
  if(!tris.length||area<rim/2*SLIVER_MM){dropped++;continue;}
  const sides=tris.slice(0,8).map(({c,n})=>({near:query(body).near(c,HIDDEN_MM),front:windingNumber(body,c.map((x,i)=>x+n[i]*HIDDEN_MM)),back:windingNumber(body,c.map((x,i)=>x-n[i]*HIDDEN_MM))}));
  if(sides.every(s=>s.near||s.front>0.5&&s.back>0.5)){dropped++;continue;}
  // Behind its face, or in front where the part is there: the outside stays where the file has it.
  const n=tris[0].n,toward=sides.reduce((s,x)=>s+x.front-x.back,0)>0.5*sides.length?1:-1,ids=new Map<number,number>();
  const moved=(v:number)=>{let id=ids.get(v);if(id===undefined){id=verts.length;verts.push(verts[v].map((x,i)=>x+toward*n[i]*SHEET_THICKNESS_MM));ids.set(v,id);}return id;};
  // The face that keeps its place looks away from the new one.
  for(const [a,b,c,col] of list){const back:Face=[moved(a),moved(c),moved(b),col];if(toward<0)out.push([a,b,c,col],back);else out.push([a,c,b,col],[back[0],back[2],back[1],col]);}
  for(const [a,b,c,col] of list)for(const [p,q] of [[a,b],[b,c],[c,a]])if(count.get(edgeKey(p,q))===1){
   const [P,Q]=[moved(p),moved(q)];if(toward<0)out.push([q,p,P,col],[q,P,Q,col]);else out.push([p,q,Q,col],[p,Q,P,col]);
  }
  thickened++;areaMm2+=area;
 }
 return {faces:out,dropped,thickened,areaMm2,from:rest.length};
}
/** Triangulates a simple polygon (counter-clockwise about u) by ear clipping; null when it is not
 * simple enough. */
function earClip(P:readonly number[][],u:readonly number[]):[number,number,number][]|null{
 const a=Math.abs(u[0])<0.9?[1,0,0]:[0,1,0];
 let e1=[u[1]*a[2]-u[2]*a[1],u[2]*a[0]-u[0]*a[2],u[0]*a[1]-u[1]*a[0]];
 const l=Math.hypot(e1[0],e1[1],e1[2]);e1=e1.map(x=>x/l);
 const e2=[u[1]*e1[2]-u[2]*e1[1],u[2]*e1[0]-u[0]*e1[2],u[0]*e1[1]-u[1]*e1[0]];
 const pts=P.map(p=>[p[0]*e1[0]+p[1]*e1[1]+p[2]*e1[2],p[0]*e2[0]+p[1]*e2[1]+p[2]*e2[2]]);
 const cross=(o:number[],p:number[],q:number[])=>(p[0]-o[0])*(q[1]-o[1])-(p[1]-o[1])*(q[0]-o[0]);
 const idx=pts.map((_,i)=>i),out:[number,number,number][]=[];
 let guard=idx.length*idx.length;
 while(idx.length>3&&guard-->0){
  let clipped=false;
  for(let k=0;k<idx.length;k++){
   const i0=idx[(k+idx.length-1)%idx.length],i1=idx[k],i2=idx[(k+1)%idx.length],[p0,p1,p2]=[pts[i0],pts[i1],pts[i2]];
   if(cross(p0,p1,p2)<=1e-12)continue;// reflex or degenerate corner
   const same=(q:number[],p:number[])=>q[0]===p[0]&&q[1]===p[1];
   const inside=idx.some(j=>{if(j===i0||j===i1||j===i2)return false;const q=pts[j];if(same(q,p0)||same(q,p1)||same(q,p2))return false;return cross(p0,p1,q)>=0&&cross(p1,p2,q)>=0&&cross(p2,p0,q)>=0;});
   if(inside)continue;
   out.push([i0,i1,i2]);idx.splice(k,1);clipped=true;break;
  }
  if(!clipped)return null;
 }
 if(idx.length===3){if(cross(pts[idx[0]],pts[idx[1]],pts[idx[2]])<=1e-12)return null;out.push([idx[0],idx[1],idx[2]]);}
 return out.length===P.length-2?out:null;
}
/** The share of the volume that is counted twice. Parts are authored from shapes that run into each other;
 * the body keeps them all. Measured at points spread evenly over the part's box, so to about half a percent. */
function doubledShare(mesh:IndexedMesh,volume:number):number{
 if(!overlappingShare(mesh))return 0;
 const {min,max}=extent(mesh),box=(max[0]-min[0])*(max[1]-min[1])*(max[2]-min[2]),points=4000;let twice=0;
 // An even three-dimensional sequence (powers of the plastic number's generalisation), the same every time.
 for(let n=1;n<=points;n++){const w=windingNumber(mesh,[0.8191725133961645,0.6710436067037893,0.5497004779019703].map((step,i)=>min[i]+((0.5+n*step)%1)*(max[i]-min[i])));if(w>1.5)twice+=Math.round(w)-1;}
 return volume>0?twice/points*box/volume:0;
}
/** The share of the surface that lies inside another shape of the same part. */
function overlappingShare(mesh:IndexedMesh):number{
 const areas=mesh.faces.map(([a,b,c])=>normal([...mesh.verts[a],...mesh.verts[b],...mesh.verts[c]])),total=areas.reduce((s,n)=>s+(n?n[3]:0),0);
 if(!total)return 0;
 // Evenly by area: 120 places on the surface.
 const places=120;let at=0,next=total/places/2,inside=0;
 mesh.faces.forEach(([a,b,c],i)=>{
  const n=areas[i];if(!n)return;at+=n[3];if(at<next)return;
  const hits=Math.floor((at-next)/(total/places))+1;next+=hits*total/places;
  // A little below the surface: once inside its own shape, twice where another shape is there too.
  const p=[0,1,2].map(k=>(mesh.verts[a][k]+mesh.verts[b][k]+mesh.verts[c][k])/3-n[k]*HIDDEN_MM);
  if(windingNumber(mesh,p)>1.5)inside+=hits;
 });
 return inside/places;
}
/** The box around a mesh's faces (vertices no face uses do not count). */
function extent({verts,faces}:IndexedMesh){
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const face of faces)for(let c=0;c<3;c++)for(let i=0;i<3;i++){const v=verts[face[c] as number][i];min[i]=Math.min(min[i],v);max[i]=Math.max(max[i],v);}
 return {min,max};
}
/** A repaired part may differ from its file in at most this share of its picture, from any side. */
export const SAME_LOOK=0.002;
/** Every edge has two faces, one in each direction. */
function closedSurface({faces}:IndexedMesh):boolean{
 const sides=new Map<string,number>();
 for(const [a,b,c] of faces)for(const [p,q] of [[a,b],[b,c],[c,a]]){const key=edgeKey(p,q),had=sides.get(key)??0,side=p<q?1:2;if(had&side)return false;sides.set(key,had|side);}
 return [...sides.values()].every(v=>v===3);
}
export interface MeshReport {volume:number;triangles:number;vertices:number;edges:number;boundaryEdges:number;nonManifoldEdges:number;inconsistentlyOrientedEdges:number;watertight:boolean;sizeMm:number[]}
export function meshReport({verts,faces}:IndexedMesh):MeshReport{
 const undirected=edgeCounts(faces),directed=new Map<string,number>();
 for(const [a,b,c] of faces)for(const [p,q] of [[a,b],[b,c],[c,a]])directed.set(`${p},${q}`,(directed.get(`${p},${q}`)??0)+1);
 let boundary=0,nonManifold=0,flipped=0;
 for(const n of undirected.values()){if(n===1)boundary++;else if(n>2)nonManifold++;}
 for(const n of directed.values())if(n>1)flipped++;
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const v of verts)for(let i=0;i<3;i++){min[i]=Math.min(min[i],v[i]);max[i]=Math.max(max[i],v[i]);}
 let volume=0,area=0;// signed: positive for a closed shell whose normals point outwards; a folded sheet has none
 for(const [a,b,c] of faces){const [p,q,r]=[verts[a],verts[b],verts[c]];area+=normal([...p,...q,...r])?.[3]??0;volume+=(p[0]*(q[1]*r[2]-q[2]*r[1])-p[1]*(q[0]*r[2]-q[2]*r[0])+p[2]*(q[0]*r[1]-q[1]*r[0]))/6;}
 return {volume,triangles:faces.length,vertices:verts.length,edges:undirected.size,boundaryEdges:boundary,nonManifoldEdges:nonManifold,inconsistentlyOrientedEdges:flipped,
  watertight:boundary===0&&nonManifold===0&&flipped===0&&volume>SHEET_MM*area,sizeMm:max.map((x,i)=>+(x-min[i]).toFixed(2))};
}
export interface Shell {mesh:IndexedMesh;holes:{capped:number;leftOpen:number};
 /** Caps that show on the outside, where the file leaves a hole. */
 visible:{count:number;areaMm2:number};
 /** What closing the part took, when it closed. */
 repair?:{readonly look:LookChange;readonly unseenMm2:number;readonly sheets:Sheets};
 /** Why it did not close: `opening`: every way to close it would cover something a person sees;
  * `unclosed`: its rims do not bound a surface. */
 reason?:'opening'|'unclosed';
 /** Share of the volume that counts twice, because the part is drawn from shapes that overlap. */
 doubled:number;colour:string;instance:number;name:string;report:MeshReport;turned:boolean}
/** Each part instance is welded, repaired and checked as its own shell; parts that touch or
 * interpenetrate (a head on its neck stud) stay separate shells. A closed shell that comes out
 * inside out is turned. With `placements`, further instances of a part in the same colour are copies of
 * the first, moved to their place (`shift`: what was added to the millimetre coordinates). */
export function buildShells(tris:readonly LdrawTriangle[],{names=new Map<number,string>(),base='model',weldMm=0.015,repair:mend=true,placements,shift=[0,0,0]}:{names?:ReadonlyMap<number,string>;base?:string;weldMm?:number;repair?:boolean;placements?:FlattenState['placements'];shift?:readonly number[]}={}):Shell[]{
 const groups=new Map<number,LdrawTriangle[]>(),built=new Map<string,{shell:Shell;matrix:readonly number[];triangles:number}>();
 for(const tri of tris){let g=groups.get(tri.p);if(!g)groups.set(tri.p,g=[]);g.push(tri);}
 return [...groups].map(([instance,group]):Shell=>{
  const place=placements?.get(instance),key=place&&`${names.get(instance)?.toLowerCase()} ${place.colour}`,first=key===undefined?undefined:built.get(key);
  if(first&&first.triangles===group.length){
   const motion=motionBetween(first.matrix,place!.matrix);
   if(motion){
    // Millimetres, Z up → LDU, moved, and back.
    const k=MM_PER_LDU,verts=first.shell.mesh.verts.map(v=>{
     const x=(v[0]-shift[0])/k,y=-(v[2]-shift[2])/k,z=(v[1]-shift[1])/k;
     const [a,b,c]=[0,4,8].map(r=>motion[r]*x+motion[r+1]*y+motion[r+2]*z+motion[r+3]);
     return [a*k+shift[0],c*k+shift[1],-b*k+shift[2]];
    });
    const mesh={verts,faces:first.shell.mesh.faces};return {...first.shell,mesh,instance,report:meshReport(mesh)};
   }
  }
  let mesh=weld(group,weldMm),holes={capped:0,leftOpen:0},visible={count:0,areaMm2:0},reason:Shell['reason'],repair:Shell['repair'];
  if(mend){
   const open=separateTouchingEdges(repairTJunctions(mesh,5e-3)),before=extent(open);
   let best:{mesh:IndexedMesh;settled:ReturnType<typeof settleCaps>;look:LookChange}|undefined,changes=false,hopeless=false;const tried=new Set<string>(),memo=new Map<string,Verdict>();
   for(const reading of READINGS){
    const caps=capLoops(open,0.02,reading),forbidden=new Set<number>(),same=caps.loops.map(l=>l.join()).join(';')+caps.skipped;
    // Most parts have rims that read one way only.
    if(tried.has(same))continue;tried.add(same);
    // A lid that covers something in the picture is taken back, and the rest tried again without it.
    for(let attempt=0;attempt<5;attempt++){
     const settled=settleCaps(open,{...caps,verts:[...caps.verts]},forbidden,memo);
     // Caps can touch along an edge too. The faces keep their order.
     const closed=separateTouchingEdges({verts:settled.verts,faces:settled.faces});
     if(!closedSurface(closed)){if(settled.covers)changes=true;hopeless=settled.skipped>MANY_OPEN;break;}
     // The size stays: nothing that reaches furthest may have been left out, and only a thickened sheet may add.
     const after=extent(closed),slack=0.02+(settled.sheets.thickened?SHEET_THICKNESS_MM:0);
     const resized=[0,1,2].some(k=>before.min[k]-after.min[k]>slack||after.max[k]-before.max[k]>slack||after.min[k]-before.min[k]>0.02||before.max[k]-after.max[k]>0.02);
     // And the look: a part whose openings a person would miss stays a surface.
     const look=lookChange(open,closed,settled.sheets.from);
     if(resized||look.shape>SAME_LOOK){
      changes=true;const known=forbidden.size;
      for(const f of look.covering){const cap=settled.capOf.get(settled.faces[f]);if(cap!==undefined)forbidden.add(cap);}
      if(forbidden.size>known)continue;
      break;
     }
     if(!best||look.shape+look.unfinished<best.look.shape+best.look.unfinished)best={mesh:closed,settled,look};
     break;
    }
    if(hopeless||best&&!best.look.shape&&!best.look.unfinished)break;
   }
   if(best){const {settled,look}=best;mesh=best.mesh;holes={capped:settled.capped,leftOpen:0};visible=settled.visible;repair={look,unseenMm2:settled.unseenMm2,sheets:settled.sheets};}
   else{mesh=open;if(!closedSurface(open))reason=changes?'opening':'unclosed';}
  }
  let report=meshReport(mesh),turned=false;
  if(report.boundaryEdges===0&&report.nonManifoldEdges===0&&report.inconsistentlyOrientedEdges===0&&report.volume<0){
   mesh={verts:mesh.verts,faces:mesh.faces.map(([a,b,c,col])=>[a,c,b,col])};report=meshReport(mesh);turned=true;
  }
  const doubled=report.watertight?doubledShare(mesh,report.volume):0;
  // The dominant colour by area: the shell's colour.
  const area=new Map<string,number>();
  for(const [a,b,c,col] of mesh.faces){const n=normal([...mesh.verts[a],...mesh.verts[b],...mesh.verts[c]]);area.set(col,(area.get(col)??0)+(n?n[3]:0));}
  const colour=[...area].sort((x,y)=>y[1]-x[1])[0]?.[0]??'16';
  const shell:Shell={mesh,holes,visible,doubled,...(repair?{repair}:{}),...(reason&&!report.watertight?{reason}:{}),colour,instance,name:names.get(instance)??base,report,turned};
  if(key!==undefined&&!first)built.set(key,{shell,matrix:place!.matrix,triangles:group.length});
  return shell;
 });
}
