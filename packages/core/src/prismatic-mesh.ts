// SPDX-License-Identifier: BSD-3-Clause
// Prismatic triangle-mesh detector & 2D contour extractor (PLAN.md P44d).
// Recognizes Z-extruded imported triangle meshes (e.g. extruded logos, stars, brackets) and
// extracts their exact outer + hole 2D contours so they can be converted into editable
// sketch + extrusion solids that support exact Round, Bevel, Hollow, Hole, and STEP export.
import {t} from './i18n.js';

export interface PrismaticProfile {
 readonly zMin:number;
 readonly zMax:number;
 readonly height:number;
 /** CCW outer boundary loop in XY (mm). */
 readonly outer:readonly [number,number][];
 /** CW inner hole loops in XY (mm). */
 readonly holes:readonly (readonly [number,number][])[];
}

const QUANT=1e4;
const qKey=(x:number,y:number)=>`${Math.round(x*QUANT)},${Math.round(y*QUANT)}`;
const round6=(v:number)=>{const r=Math.round(v*1e6)/1e6;return Object.is(r,-0)?0:r;};

function signedArea(loop:readonly [number,number][]):number{
 let area=0;
 for(let i=0;i<loop.length;i++){
  const [x1,y1]=loop[i],[x2,y2]=loop[(i+1)%loop.length];
  area+=x1*y2-x2*y1;
 }
 return 0.5*area;
}

/** Remove collinear intermediate vertices along straight segments. */
function simplifyCollinear(loop:readonly [number,number][],eps=1e-3):[number,number][]{
 const pts=loop.map(([x,y]):[number,number]=>[round6(x),round6(y)]);
 let changed=true;
 while(changed&&pts.length>3){
  changed=false;
  for(let i=0;i<pts.length;i++){
   const prev=pts[(i-1+pts.length)%pts.length],curr=pts[i],next=pts[(i+1)%pts.length];
   const ux=next[0]-prev[0],uy=next[1]-prev[1],len=Math.hypot(ux,uy);
   if(len<1e-9){pts.splice(i,1);changed=true;break;}
   const dist=Math.abs((curr[0]-prev[0])*uy-(curr[1]-prev[1])*ux)/len;
   if(dist<=eps){pts.splice(i,1);changed=true;break;}
  }
 }
 return pts;
}

/** Detect whether a triangle mesh is a flat Z-prism and extract its exact 2D profile + Z height. */
export function extractPrismaticProfile(positions:readonly number[],indices:readonly number[]):PrismaticProfile{
 if(positions.length<12||indices.length<12||indices.length%3!==0)
  throw new Error(t('This mesh has too few triangles to convert to a solid.'));
 let zMin=Infinity,zMax=-Infinity;
 for(let i=2;i<positions.length;i+=3){
  const z=positions[i];
  if(z<zMin)zMin=z;
  if(z>zMax)zMax=z;
 }
 const height=zMax-zMin;
 if(!(height>=0.05&&height<=100000))
  throw new Error(t('This mesh is too flat or out of range to convert to an extrusion solid.'));
 const tol=Math.max(1e-3,height*1e-4);

 // Verify every non-degenerate triangle is a top cap, bottom cap, or vertical side wall,
 // while collecting directed half-edges on the top cap.
 const coords=new Map<string,[number,number]>();
 const halfEdges=new Map<string,number>();
 let topCount=0,bottomCount=0,sideCount=0;

 const addEdge=(u:string,v:string)=>{
  const rev=`${v}|${u}`;
  const revCount=halfEdges.get(rev)??0;
  if(revCount>0){
   if(revCount===1)halfEdges.delete(rev);else halfEdges.set(rev,revCount-1);
  }else{
   const fwd=`${u}|${v}`;
   halfEdges.set(fwd,(halfEdges.get(fwd)??0)+1);
  }
 };

 for(let tIdx=0;tIdx<indices.length;tIdx+=3){
  const ia=indices[tIdx]*3,ib=indices[tIdx+1]*3,ic=indices[tIdx+2]*3;
  const ax=positions[ia],ay=positions[ia+1],az=positions[ia+2];
  const bx=positions[ib],by=positions[ib+1],bz=positions[ib+2];
  const cx=positions[ic],cy=positions[ic+1],cz=positions[ic+2];
  const ux=bx-ax,uy=by-ay,uz=bz-az,vx=cx-ax,vy=cy-ay,vz=cz-az;
  const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
  const nLen=Math.hypot(nx,ny,nz);
  if(nLen<1e-10)continue;
  const nzu=nz/nLen;
  if(nzu>0.995&&Math.abs(az-zMax)<=tol&&Math.abs(bz-zMax)<=tol&&Math.abs(cz-zMax)<=tol){
   topCount++;
   const ka=qKey(ax,ay),kb=qKey(bx,by),kc=qKey(cx,cy);
   if(!coords.has(ka))coords.set(ka,[ax,ay]);
   if(!coords.has(kb))coords.set(kb,[bx,by]);
   if(!coords.has(kc))coords.set(kc,[cx,cy]);
   if(ka!==kb)addEdge(ka,kb);
   if(kb!==kc)addEdge(kb,kc);
   if(kc!==ka)addEdge(kc,ka);
  }else if(nzu<-0.995&&Math.abs(az-zMin)<=tol&&Math.abs(bz-zMin)<=tol&&Math.abs(cz-zMin)<=tol){
   bottomCount++;
  }else if(Math.abs(nzu)<0.02){
   sideCount++;
  }else{
   throw new Error(t('This mesh is not a flat Z-extrusion (prismatic shape) and cannot be converted automatically.'));
  }
 }
 if(!topCount||!bottomCount||!sideCount)
  throw new Error(t('This mesh is missing top, bottom, or side walls needed for prismatic conversion.'));

 // Chain unmatched directed half-edges into closed 2D loops.
 const nextByStart=new Map<string,string[]>();
 for(const [edge,count] of halfEdges){
  const [u,v]=edge.split('|');
  for(let k=0;k<count;k++){
   const list=nextByStart.get(u);
   if(list)list.push(v);else nextByStart.set(u,[v]);
  }
 }

 const loops:[number,number][][]=[];
 while(nextByStart.size){
  const start=nextByStart.keys().next().value!;
  const loopKeys:string[]=[start];
  let curr=start;
  for(let guard=0;guard<4096;guard++){
   const outs=nextByStart.get(curr);
   if(!outs||!outs.length)throw new Error(t('The mesh top boundary is not closed and cannot be converted to an extrusion solid.'));
   const nxt=outs.pop()!;
   if(!outs.length)nextByStart.delete(curr);
   if(nxt===start)break;
   loopKeys.push(nxt);
   curr=nxt;
  }
  if(loopKeys.length<3)continue;
  const pts=simplifyCollinear(loopKeys.map(k=>coords.get(k)!));
  if(pts.length>=3)loops.push(pts);
 }

 const outers=loops.filter(l=>signedArea(l)>1e-6);
 const holes=loops.filter(l=>signedArea(l)<-1e-6);
 if(outers.length!==1)
  throw new Error(t('Prismatic conversion currently supports meshes with a single outer contour.'));
 if(holes.length>15)
  throw new Error(t('Prismatic conversion supports at most 15 interior holes.'));
 if(outers[0].length>256||holes.some(h=>h.length>256))
  throw new Error(t('The extracted 2D contour exceeds 256 corners.'));

 return {zMin:round6(zMin),zMax:round6(zMax),height:round6(height),outer:outers[0],holes};
}

const prismatic=new WeakMap<readonly number[],boolean>();
/** Whether `extractPrismaticProfile` finds a sketch for this mesh: a straight extrusion along Z. */
export function isPrismaticMesh(positions:readonly number[],indices:readonly number[]):boolean{
 let known=prismatic.get(positions);
 if(known===undefined){try{extractPrismaticProfile(positions,indices);known=true;}catch{known=false;}prismatic.set(positions,known);}
 return known;
}
