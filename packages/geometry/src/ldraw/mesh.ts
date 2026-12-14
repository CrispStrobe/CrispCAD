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
  for(const [,i,j] of pairs.sort((x,y)=>x[0]-y[0])){if(used.has(i)||used.has(j))continue;used.add(i);used.add(j);join(list[i],list[j]);}
 }
 const out=[...verts],ids=new Map<number,number>(),taken=new Set<number>();
 const id=(v:number,corner:number)=>{
  if(!split.has(v))return v;
  const root=find(corner);let known=ids.get(root);
  if(known===undefined){if(taken.has(v)){known=out.length;out.push([...verts[v]]);}else{known=v;taken.add(v);}ids.set(root,known);}
  return known;
 };
 return {verts:out,faces:faces.map(([a,b,c,col],f)=>[id(a,f*3),id(b,f*3+1),id(c,f*3+2),col])};
}
/** How to read open edges where more than one reading is possible. `across`: where several openings meet
 * in a vertex, turn across the opening to the nearest open edge (else take any). `rings`: a rim inside
 * another of the same plane, run the other way, bounds a ring with it (else each is capped alone). */
interface Reading {readonly across:boolean;readonly rings:boolean}
const READINGS:readonly Reading[]=[{across:true,rings:true},{across:false,rings:true},{across:true,rings:false},{across:false,rings:false}];
/** The closed loops of open edges, in the direction of their faces. A walk that comes back to one of its vertices is cut into simple loops there. `stray`
 * counts walks that do not close. */
function boundaryLoops({verts,faces}:IndexedMesh,across:boolean):{loops:number[][];colours:string[];stray:number}{
 type Open={p:number;q:number;face:number};
 const count=edgeCounts(faces),next=new Map<number,Open[]>();
 faces.forEach(([a,b,c],face)=>{for(const [p,q] of [[a,b],[b,c],[c,a]])if(count.get(edgeKey(p,q))===1){const list=next.get(p),edge={p,q,face};if(list)list.push(edge);else next.set(p,[edge]);}});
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
const MAX_CURVED_LOOP=160;
/** Triangles of the smallest area spanning a closed loop that need not be planar, over the loop's own
 * vertices (Barequet and Sharir's dynamic programme), so the part's extent cannot grow. Diagonals the
 * mesh already has as edges are avoided. Null when there is none. */
function minimalFill(loop:readonly number[],verts:readonly number[][],taken:(p:number,q:number)=>boolean):[number,number,number][]|null{
 const n=loop.length;if(n<3||n>MAX_CURVED_LOOP)return null;
 const P=loop.map(i=>verts[i]),cost=new Float64Array(n*n).fill(Infinity),split=new Int16Array(n*n).fill(-1);
 const usable=(i:number,k:number)=>k-i===1||i===0&&k===n-1||!taken(loop[i],loop[k]);
 for(let i=0;i+1<n;i++)cost[i*n+i+1]=0;
 for(let span=2;span<n;span++)for(let i=0;i+span<n;i++){
  const k=i+span;if(!usable(i,k))continue;
  for(let m=i+1;m<k;m++){
   const rest=cost[i*n+m]+cost[m*n+k];if(!(rest<cost[i*n+k]))continue;
   const area=normal([...P[i],...P[m],...P[k]])?.[3]??0;if(area<1e-9)continue;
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
  const slits=new Map<number,number[]>();
  for(const hole of order){
   const h=planes[hole],outer=order.find(i=>planes[i].len>h.len&&planes[i].u.reduce((s,x,k)=>s+x*h.u[k],0)<-0.999&&h.P.every(p=>planes[i].off(p)<tol*2)&&insidePolygon(h.P[0],planes[i].P,planes[i].u));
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
  const fill=clean?ears:minimalFill(loop,verts,taken);
  if(!fill){
   // Too long, or no free diagonals: a fan from the middle, where the rim goes around it once.
   if(!(len>0&&P.every((a,i)=>{const cr=normal([...cen,...a,...P[(i+1)%P.length]]);return !!cr&&cr[0]*u[0]+cr[1]*u[1]+cr[2]*u[2]>0.05;}))){skipped++;return;}
   const c=verts.length;verts.push(cen);filled.push(loop);add(loop.map((v,i)=>[c,loop[(i+1)%loop.length],v] as const),col);return;
  }
  filled.push(loop);add(fill.map(([a,b,d])=>[loop[a],loop[d],loop[b]] as const),col);
 });
 return {verts,faces,capped:caps.length,skipped,caps,loops:filled};
}
/** How often a closed mesh winds around a point (0 outside, 1 inside one shell, 2 inside two). */
function windingNumber({verts,faces}:IndexedMesh,p:readonly number[]){
 let sum=0;
 for(const [i,j,k] of faces){
  const a=verts[i],b=verts[j],c=verts[k],ax=a[0]-p[0],ay=a[1]-p[1],az=a[2]-p[2],bx=b[0]-p[0],by=b[1]-p[1],bz=b[2]-p[2],cx=c[0]-p[0],cy=c[1]-p[1],cz=c[2]-p[2];
  const la=Math.hypot(ax,ay,az),lb=Math.hypot(bx,by,bz),lc=Math.hypot(cx,cy,cz);
  sum+=Math.atan2(ax*(by*cz-bz*cy)-ay*(bx*cz-bz*cx)+az*(bx*cy-by*cx),la*lb*lc+(ax*bx+ay*by+az*bz)*lc+(bx*cx+by*cy+bz*cz)*la+(cx*ax+cy*ay+cz*az)*lb);
 }
 return sum/(2*Math.PI);
}
/** A cap that lies inside the part, or at most this far (mm) from a surface the file has, does not show. */
const HIDDEN_MM=0.1;
/** Whether a point lies within `far` of a triangle. */
function nearTriangle(p:readonly number[],a:readonly number[],b:readonly number[],c:readonly number[],far:number):boolean{
 const n=normal([...a,...b,...c]);if(!n)return false;
 const d=(p[0]-a[0])*n[0]+(p[1]-a[1])*n[1]+(p[2]-a[2])*n[2];if(Math.abs(d)>far)return false;
 const q=[p[0]-d*n[0],p[1]-d*n[1],p[2]-d*n[2]];
 for(const [s,e] of [[a,b],[b,c],[c,a]]){
  const x=e[0]-s[0],y=e[1]-s[1],z=e[2]-s[2],u=q[0]-s[0],v=q[1]-s[1],w=q[2]-s[2];
  if((y*w-z*v)*n[0]+(z*u-x*w)*n[1]+(x*v-y*u)*n[2]<-far*Math.hypot(x,y,z))return false;
 }
 return true;
}
/** Thinner than this (volume over area, mm) a closed surface is a sheet folded onto itself. */
const SHEET_MM=0.005;
/** The file's own faces must wind at least this much around the space just under a cap that shows. A
 * shape that only lacks its end gives about a half; a cap across a real opening (a tyre's bore, a
 * sleeve's end) gives about zero, because the space under it is outside the part. */
const FOUNDED=0.3;
/** Caps smaller than this share of the part's surface may stay all the same (reported as showing): a
 * slit a drawing left between two shapes should not cost the whole part its volume. */
const SLIGHT=0.0025;
/** Keeps the caps that belong to the part and takes the others back. A cap inside the part or on one of
 * its surfaces does not change the shape. One that shows stays only when the file's faces already
 * enclose the space under it; one that folds a lone flat side onto itself never stays. Rims left open
 * that way are joined in facing pairs (a web drawn as its two sides, a sleeve without its bore), if that
 * wall is founded; the rest stays open, and with it the part. `visible`: what still shows. */
function settleCaps(open:IndexedMesh,closed:ReturnType<typeof capLoops>):IndexedMesh&{capped:number;skipped:number;visible:{count:number;areaMm2:number};capsMm2:number}{
 const {verts,caps,loops}=closed,visible={count:0,areaMm2:0};let {faces,skipped}=closed;
 const own=open.faces,base:IndexedMesh={verts,faces:own};
 const total=own.reduce((s,[a,b,c])=>s+(normal([...verts[a],...verts[b],...verts[c]])?.[3]??0),0);
 /** The three largest triangles stand for a cap. */
 const judge=(list:readonly Face[],whole:IndexedMesh)=>{
  const tris=list.map(([a,b,c])=>({c:[0,1,2].map(i=>(verts[a][i]+verts[b][i]+verts[c][i])/3),n:normal([...verts[a],...verts[b],...verts[c]])})).flatMap(({c,n})=>n?[{c,n}]:[]).sort((a,b)=>b.n[3]-a.n[3]),some=tris.slice(0,3);
  const shows=some.some(({c,n})=>!own.some(([i,j,k])=>nearTriangle(c,verts[i],verts[j],verts[k],HIDDEN_MM))&&windingNumber(whole,c.map((x,i)=>x+n[i]*HIDDEN_MM))<=0.5);
  const area=tris.reduce((s,f)=>s+f.n[3],0);
  return {shows,founded:!shows||area<=SLIGHT*total||some.reduce((s,{c,n})=>s+windingNumber(base,c.map((x,i)=>x-n[i]*HIDDEN_MM)),0)>=FOUNDED*some.length,area};
 };
 const shown=(v:{shows:boolean;area:number})=>{if(v.shows){visible.count++;visible.areaMm2+=v.area;}};
 // Connected surfaces, caps included, and how thick each is.
 const parent=faces.map((_,i)=>i),find=(i:number):number=>{while(parent[i]!==i)i=parent[i]=parent[parent[i]];return i;},edges=new Map<string,number>();
 faces.forEach((f,i)=>{for(const [p,q] of [[f[0],f[1]],[f[1],f[2]],[f[2],f[0]]]){const key=edgeKey(p,q),other=edges.get(key);if(other===undefined)edges.set(key,i);else parent[find(i)]=find(other);}});
 const size=new Map<number,{volume:number;area:number}>();
 if(caps.length)faces.forEach(([a,b,c],i)=>{
  const root=find(i),o=verts[faces[root][0]],[u,v,w]=[a,b,c].map(k=>verts[k].map((x,axis)=>x-o[axis])),m=size.get(root)??{volume:0,area:0};
  m.volume+=(u[0]*(v[1]*w[2]-v[2]*w[1])-u[1]*(v[0]*w[2]-v[2]*w[0])+u[2]*(v[0]*w[1]-v[1]*w[0]))/6;m.area+=normal([...verts[a],...verts[b],...verts[c]])?.[3]??0;size.set(root,m);
 });
 /** Two rims of as many vertices: the turn of the second (run backwards) that lies nearest to the first. */
 const facing=(i:number,j:number):{b:number[];far:number}|undefined=>{
  const a=loops[i],n=a.length;if(loops[j].length!==n)return undefined;
  const back=[...loops[j]].reverse();let best:{b:number[];far:number}|undefined;
  for(let shift=0;shift<n;shift++){const b=a.map((_,k)=>back[(k+shift)%n]),far=a.reduce((s,v,k)=>s+Math.hypot(...verts[v].map((x,axis)=>x-verts[b[k]][axis])),0)/n;if(!best||far<best.far)best={b,far};}
  if(!best||best.far<=SHEET_MM)return undefined;
  // Facing rims are the same outline, moved: no point strays from the common offset.
  const {b,far}=best,offset=[0,1,2].map(axis=>a.reduce((s,v,k)=>s+verts[b[k]][axis]-verts[v][axis],0)/n);
  return a.every((v,k)=>Math.hypot(...offset.map((x,axis)=>verts[b[k]][axis]-verts[v][axis]-x))<=Math.max(0.02,0.05*far))?best:undefined;
 };
 const verdicts=caps.map(([from,to])=>{const {volume,area}=size.get(find(from))!;return Math.abs(volume)<SHEET_MM*area?undefined:judge(faces.slice(from,to),closed);});
 const refusal=verdicts.map(v=>!v?.founded),showing=verdicts.flatMap((v,i)=>v?.shows&&v.founded?[i]:[]);
 // Two facing caps that show would fill what lies between them: only if that is inside the part, not the
 // bore of a ring.
 for(const i of showing)for(const j of showing){
  if(j<=i||refusal[i]||refusal[j]||!facing(i,j))continue;
  const rim=[...loops[i],...loops[j]],middle=[0,1,2].map(axis=>rim.reduce((s,v)=>s+verts[v][axis],0)/rim.length);
  if(windingNumber(base,middle)<0.5)refusal[i]=refusal[j]=true;
 }
 const refused:number[]=[],kept:[number,number][]=[];
 caps.forEach((range,i)=>{if(refusal[i])refused.push(i);else{kept.push(range);shown(verdicts[i]!);}});
 let capped=kept.length;const capsMm2=visible.areaMm2;
 if(refused.length){
  const walls:{i:number;j:number;b:number[];far:number}[]=[];
  for(const i of refused)for(const j of refused){
   const best=j>i?facing(i,j):undefined;if(best)walls.push({i,j,...best});
  }
  const result=[...own,...kept.flatMap(([from,to])=>faces.slice(from,to))],done=new Set<number>();
  for(const {i,j,b} of walls.sort((x,y)=>x.far-y.far)){
   if(done.has(i)||done.has(j))continue;
   const a=loops[i],n=a.length,col=faces[caps[i][0]][3],wall=a.flatMap((v,k):Face[]=>{const l=(k+1)%n;return [[a[l],v,b[k],col],[a[l],b[k],b[l],col]];});
   if(wall.some(([p,q,r])=>p===q||q===r||p===r))continue;
   const verdict=judge(wall,{verts,faces:[...result,...wall]});if(!verdict.founded)continue;
   done.add(i);done.add(j);result.push(...wall);shown(verdict);capped++;
  }
  skipped+=refused.length-done.size;faces=result;
 }
 return {verts,faces,capped,skipped,visible,capsMm2};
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
/** The share of the surface that lies inside another shape of the same part. Parts are authored from
 * shapes that run into each other; the body keeps them all, so its volume counts such overlaps twice. */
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
/** Caps (not walls between facing rims) that show over more than this share of the surface must leave the part's inside as the file has it. */
const LARGE=0.02;
/** The share of the inside that closing a part changed: the winding number of the file's own faces against
 * the closed surface, at points spread evenly over the part's box. */
function changedShare(open:IndexedMesh,closed:IndexedMesh):number{
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const face of open.faces)for(let c=0;c<3;c++)for(let i=0;i<3;i++){const v=open.verts[face[c] as number][i];min[i]=Math.min(min[i],v);max[i]=Math.max(max[i],v);}
 let inside=0,changed=0;
 // An even three-dimensional sequence (powers of the plastic number's generalisation), the same every time.
 for(let n=1;n<=800;n++){
  const p=[0.8191725133961645,0.6710436067037893,0.5497004779019703].map((step,i)=>min[i]+((0.5+n*step)%1)*(max[i]-min[i]));
  const before=windingNumber(open,p)>0.5,after=windingNumber(closed,p)>0.5;
  if(before)inside++;if(before!==after)changed++;
 }
 return inside?changed/inside:changed?1:0;
}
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
 /** Share of the surface inside another shape of the part (its volume counts twice there). */
 overlap:number;colour:string;instance:number;name:string;report:MeshReport;turned:boolean}
/** Each part instance is welded, repaired and checked as its own shell; parts that touch or
 * interpenetrate (a head on its neck stud) stay separate shells. A closed shell that comes out
 * inside out is turned. With `placements`, further instances of a part in the same colour are copies of
 * the first, moved to their place (`shift`: what was added to the millimetre coordinates). */
export function buildShells(tris:readonly LdrawTriangle[],{names=new Map<number,string>(),base='model',weldMm=0.015,repair=true,placements,shift=[0,0,0]}:{names?:ReadonlyMap<number,string>;base?:string;weldMm?:number;repair?:boolean;placements?:FlattenState['placements'];shift?:readonly number[]}={}):Shell[]{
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
  let mesh=weld(group,weldMm),holes={capped:0,leftOpen:0},visible={count:0,areaMm2:0};
  if(repair){
   const open=separateTouchingEdges(repairTJunctions(mesh,5e-3));let best:{mesh:IndexedMesh;settled:ReturnType<typeof settleCaps>;open:boolean}|undefined;
   for(const reading of READINGS){
    const settled=settleCaps(open,capLoops(open,0.02,reading));
    // Caps can touch along an edge too.
    const closed=separateTouchingEdges({verts:settled.verts,faces:settled.faces}),result={mesh:closed,settled,open:!closedSurface(closed)};
    // Closed first, then the least that shows.
    if(!best||(result.open===best.open?result.open?settled.skipped<best.settled.skipped:settled.visible.areaMm2<best.settled.visible.areaMm2:best.open))best=result;
    if(!best.open&&!best.settled.visible.count)break;
   }
   const area=best!.mesh.faces.reduce((s,[a,b,c])=>s+(normal([...best!.mesh.verts[a],...best!.mesh.verts[b],...best!.mesh.verts[c]])?.[3]??0),0);
   // Closing must not change how the part looks: a real opening stays open, and the part a surface.
   if(!best!.open&&best!.settled.capsMm2>LARGE*area&&changedShare(open,best!.mesh)>0.04){mesh=open;holes={capped:0,leftOpen:best!.settled.capped};}
   else{mesh=best!.mesh;holes={capped:best!.settled.capped,leftOpen:best!.settled.skipped};visible=best!.settled.visible;}
  }
  let report=meshReport(mesh),turned=false;
  if(report.boundaryEdges===0&&report.nonManifoldEdges===0&&report.inconsistentlyOrientedEdges===0&&report.volume<0){
   mesh={verts:mesh.verts,faces:mesh.faces.map(([a,b,c,col])=>[a,c,b,col])};report=meshReport(mesh);turned=true;
  }
  const overlap=report.watertight?overlappingShare(mesh):0;
  // The dominant colour by area: the shell's colour.
  const area=new Map<string,number>();
  for(const [a,b,c,col] of mesh.faces){const n=normal([...mesh.verts[a],...mesh.verts[b],...mesh.verts[c]]);area.set(col,(area.get(col)??0)+(n?n[3]:0));}
  const colour=[...area].sort((x,y)=>y[1]-x[1])[0]?.[0]??'16';
  const shell={mesh,holes,visible,overlap,colour,instance,name:names.get(instance)??base,report,turned};
  if(key!==undefined&&!first)built.set(key,{shell,matrix:place!.matrix,triangles:group.length});
  return shell;
 });
}
