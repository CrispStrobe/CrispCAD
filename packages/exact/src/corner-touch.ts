// SPDX-License-Identifier: BSD-3-Clause
// Boxes joined into one body that touch along an edge only, as the dark squares of a QR code do. Along such an edge four
// faces meet, and that is the surface of no solid. The boxes of that layer are made larger by a ten-thousandth of a millimetre,
// so that they hold together; the model itself is not changed.
import {modelInputs} from '@brickwright/cad-core';
import type {CadDocument,SolidNode} from '@brickwright/cad-core';

/** How much larger, on each side (mm). */
export const CORNER_OVERLAP=1e-4;
export interface Box {id:string;lo:number[];hi:number[]}
type MeshNode=Extract<SolidNode,{kind:'mesh'}>;

/** The box a mesh is, in the frame of the union, or undefined for any other shape or a turned one. */
function boxOf(node:MeshNode):Box|undefined{
 const {transform:{position,rotation,scale},positions,indices}=node;if(positions.length>108||indices.length!==36||rotation.some(v=>v)||scale.some(v=>v!==1))return;
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];positions.forEach((v,i)=>{lo[i%3]=Math.min(lo[i%3],v);hi[i%3]=Math.max(hi[i%3],v);});
 const near=1e-6*Math.max(1,...hi.map((v,a)=>v-lo[a])),corners=new Set<string>();
 for(let i=0;i<positions.length;i+=3){let key='';for(let a=0;a<3;a++){const v=positions[i+a];if(Math.abs(v-lo[a])<=near)key+='0';else if(Math.abs(v-hi[a])<=near)key+='1';else return;}corners.add(key);}
 return corners.size===8?{id:node.id,lo:lo.map((v,a)=>v+position[a]),hi:hi.map((v,a)=>v+position[a])}:undefined;
}
const still=(node:SolidNode)=>node.transform.position.every(v=>!v)&&node.transform.rotation.every(v=>!v)&&node.transform.scale.every(v=>v===1);
/** What union `id` joins, through the unions within it that are not moved: its boxes, and all else. Undefined for other bodies. */
export function unionParts(doc:CadDocument,id:string):{boxes:Box[];others:string[]}|undefined{
 const top=doc.nodes[id];if(top.kind!=='boolean'||top.operation!=='union'||top.useHoleRoles)return;
 const boxes:Box[]=[],others:string[]=[],visit=(key:string)=>{
  const node=doc.nodes[key],box=node.kind==='mesh'&&!node.surface?boxOf(node):undefined;
  if(box)boxes.push(box);else if(node.kind==='boolean'&&node.operation==='union'&&!node.useHoleRoles&&still(node))node.inputs.forEach(visit);else others.push(key);
 };
 top.inputs.forEach(visit);return {boxes,others};
}
/** The document with the boxes of union `id` that touch at edges only made to overlap, or undefined when there are none. */
export function overlapCorners(doc:CadDocument,id:string):CadDocument|undefined{
 const boxes=unionParts(doc,id)?.boxes;if(!boxes||boxes.length<2)return;
 const near=1e-5,step=5e-4,filled=(p:readonly number[])=>boxes.some(({lo,hi})=>p.every((v,a)=>v>lo[a]&&v<hi[a]));
 // Layers with a touch: the axis of the edge and the extent along it.
 const layers:{axis:number;lo:number;hi:number}[]=[];
 for(let i=0;i<boxes.length;i++)for(let j=0;j<i;j++){
  const A=boxes[i],B=boxes[j],side=[0,1,2].map(a=>Math.abs(A.hi[a]-B.lo[a])<near?1:Math.abs(B.hi[a]-A.lo[a])<near?-1:A.hi[a]>B.lo[a]&&B.hi[a]>A.lo[a]?0:NaN);
  if(side.some(Number.isNaN)||side.filter(Boolean).length!==2)continue;
  const axis=side.indexOf(0),[u,v]=[(axis+1)%3,(axis+2)%3],from=Math.max(A.lo[axis],B.lo[axis]),to=Math.min(A.hi[axis],B.hi[axis]);
  if(to-from<near||layers.some(l=>l.axis===axis&&Math.abs(l.lo-A.lo[axis])<near&&Math.abs(l.hi-A.hi[axis])<near))continue;
  const at=[0,0,0];at[u]=side[u]>0?A.hi[u]:A.lo[u];at[v]=side[v]>0?A.hi[v]:A.lo[v];
  // Bare somewhere along the edge: nothing fills the two corners between the boxes.
  const bare=[.02,.5,.98].some(part=>[1,-1].every(way=>{const p=[...at];p[axis]=from+(to-from)*part;p[u]+=way*side[u]*step;p[v]-=way*side[v]*step;return !filled(p);}));
  if(bare)for(const box of [A,B])layers.push({axis,lo:box.lo[axis],hi:box.hi[axis]});
 }
 if(!layers.length)return;
 const nodes={...doc.nodes};
 for(const {id:key,lo,hi} of boxes){
  const grow=[0,1,2].map(a=>layers.some(l=>l.axis!==a&&Math.abs(l.lo-lo[l.axis])<near&&Math.abs(l.hi-hi[l.axis])<near));if(!grow.some(Boolean))continue;
  const node=nodes[key] as MeshNode,offset=node.transform.position;
  nodes[key]={...node,positions:node.positions.map((v,i)=>{const a=i%3,mid=(lo[a]+hi[a])/2-offset[a];return grow[a]?v+Math.sign(v-mid)*CORNER_OVERLAP:v;})};
 }
 return {...doc,nodes};
}
/** The document as the exact kernel builds body `id`: what the mesh kernel's body is compared with (cross-check.ts). */
export function withOverlaps(doc:CadDocument,id:string):CadDocument{
 let built=doc;const seen=new Set<string>(),visit=(key:string)=>{if(seen.has(key)||!built.nodes[key])return;seen.add(key);built=overlapCorners(built,key)??built;modelInputs(built.nodes[key]).forEach(visit);};
 visit(id);return built;
}
