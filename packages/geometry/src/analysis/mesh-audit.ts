// SPDX-License-Identifier: BSD-3-Clause
// Audit the exact shared coordinates before any tolerance-based changes. A
// nearly collinear face can also be one of a pair of opposite duplicates.
import type {MeshRepairMark,MeshRepairMarks,Vec3} from '@brickwright/cad-core';
import type {Face,IndexedMesh} from '../ldraw/mesh.js';
import {normal} from '../ldraw/mesh.js';

export function rimPlane(points:number[][],tolerance:number){
 const centre=[0,1,2].map(j=>points.reduce((s,p)=>s+p[j],0)/points.length);
 const n=[0,0,0];
 for(let i=0;i<points.length;i++){
  const a=points[i],b=points[(i+1)%points.length];
  for(let j=0;j<3;j++){
   const k=(j+1)%3,l=(j+2)%3;
   n[j]+=(a[k]-b[k])*(a[l]+b[l]);
  }
 }
 const length=Math.hypot(...n);
 const flat=length>0&&points.every(p=>Math.abs(n.reduce((sum,v,j)=>sum+v*(p[j]-centre[j]),0))<length*tolerance);
 return {centre,flat};
}

// Use undirected boundary edges. A single backwards triangle must not
// introduce a spurious hole. Branched rims have no unique cap.
function holes(boundary:Map<number,number[]>,verts:number[][],tolerance:number){
 let planarHoles=0,nonPlanarHoles=0,irregularBoundaries=0;
 const visited=new Set<number>();
 for(const start of boundary.keys()){
  if(visited.has(start))continue;
  const component=[start];visited.add(start);
  for(const a of component)for(const b of boundary.get(a)!)if(!visited.has(b)){
   visited.add(b);component.push(b);
  }
  if(component.some(v=>boundary.get(v)!.length!==2)){irregularBoundaries++;continue;}
  let previous=-1,current=start;
  const points:number[][]=[];
  do{
   points.push(verts[current]);
   const [a,b]=boundary.get(current)!;
   const next=a===previous?b:a;previous=current;current=next;
  }while(current!==start);
  if(rimPlane(points,tolerance).flat)planarHoles++;else nonPlanarHoles++;
 }
 return {planarHoles,nonPlanarHoles,irregularBoundaries};
}

export function triangleHeight(verts:number[][],[a,b,c]:Face,area:number){
 const dist=(i:number,j:number)=>Math.hypot(verts[i][0]-verts[j][0],verts[i][1]-verts[j][1],verts[i][2]-verts[j][2]);
 return area?2*area/Math.max(dist(a,b),dist(b,c),dist(c,a)):0;
}

export function auditMesh({verts,faces}:IndexedMesh,weldMm:number,planeTolerance:number,collect:boolean,
 orient:(faces:Face[])=>{faces:Face[];turned:number}){
 const sides=new Map<string,[number,number]>();
 const groups=new Map<string,{first:number;even:number;odd:number}>();
 const marks:MeshRepairMarks={};
 const mark=(kind:MeshRepairMark,...ids:number[])=>{
  if(!collect)return;
  const lines=marks[kind]??=[];
  if(lines.length<512)lines.push(ids.map(i=>verts[i] as Vec3));
 };
 const outline=(kind:MeshRepairMark,[a,b,c]:Face)=>mark(kind,a,b,c,a);
 let degenerateTriangles=0,sliverTriangles=0,duplicateFaces=0,oppositePairs=0,areaMm2=0;
 for(const [i,face] of faces.entries()){
  const [a,b,c]=face;
  const area=normal([...verts[a],...verts[b],...verts[c]])?.[3]??0;
  areaMm2+=area;
  if(!area){degenerateTriangles++;outline('degenerateTriangles',face);}
  else if(triangleHeight(verts,face,area)<=weldMm){sliverTriangles++;outline('sliverTriangles',face);}
  if(a===b||b===c||c===a)continue;
  const key=[a,b,c].sort((x,y)=>x-y).join();
  const group=groups.get(key)??{first:i,even:0,odd:0};
  const seen=group.even+group.odd;
  if(seen===1){duplicateFaces++;outline('duplicateFaces',faces[group.first]);}
  if(seen){duplicateFaces++;outline('duplicateFaces',face);}
  if((a<b?1:0)+(b<c?1:0)+(c<a?1:0)===2)group.even++;else group.odd++;
  groups.set(key,group);
  for(const [p,q] of [[a,b],[b,c],[c,a]]){
   const edge=p<q?p+','+q:q+','+p;
   const uses=sides.get(edge)??[0,0];uses[p<q?0:1]++;sides.set(edge,uses);
  }
 }
 for(const g of groups.values())oppositePairs+=Math.min(g.even,g.odd);
 const boundary=new Map<number,number[]>();
 let openEdges=0,nonManifoldEdges=0,flippedEdges=0,inconsistentFaces=0;
 for(const [key,[x,y]] of sides){
  if(x===1&&y===1)continue;
  const [p,q]=key.split(',').map(Number);
  if(x+y===1){
   openEdges++;mark('openEdges',p,q);
   for(const [a,b] of [[p,q],[q,p]]){
    const list=boundary.get(a)??[];list.push(b);boundary.set(a,list);
   }
  }else if(x+y>2){nonManifoldEdges++;mark('nonManifoldEdges',p,q);}
  else{flippedEdges++;mark('flippedEdges',p,q);}
 }
 if(flippedEdges){
  const oriented=orient(faces);inconsistentFaces=oriented.turned;
  if(collect)oriented.faces.forEach((f,i)=>{if(f!==faces[i])outline('inconsistentFaces',f);});
 }
 return {openEdges,nonManifoldEdges,flippedEdges,inconsistentFaces,degenerateTriangles,areaMm2,
  duplicateFaces,oppositePairs,sliverTriangles,...holes(boundary,verts,planeTolerance),...(collect?{marks}:{})};
}
