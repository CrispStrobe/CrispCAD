// SPDX-License-Identifier: BSD-3-Clause
// The number of each edge a tool offers, at the edge in the 3D view: the same number the tool's list and its chosen edges
// show. Taps go through to the edge itself. While the view moves the numbers only follow; which of them can be seen is
// found out once it rests.

/** Room (px) a number keeps from the next one. Chosen edges come first where there is not enough. */
const APART=22,MOST=80;
export interface NumberedEdge {readonly points:readonly (readonly number[])[];/** Nothing for an edge that is not offered. */readonly number?:number}
/** A point on the line at a share of its length. The middle stays free: there sits the arrow. */
export function pointAlong(points:readonly (readonly number[])[],share:number):[number,number,number]{
 const lengths=points.slice(1).map((p,i)=>Math.hypot(...[0,1,2].map(k=>p[k]-points[i][k])));let rest=lengths.reduce((a,b)=>a+b,0)*share,i=0;
 while(i<lengths.length-1&&rest>lengths[i])rest-=lengths[i++];
 const a=points[i],b=points[Math.min(i+1,points.length-1)],t=lengths[i]?rest/lengths[i]:0;return [0,1,2].map(k=>a[k]+(b[k]-a[k])*t) as [number,number,number];
}
export function mountEdgeNumbers(parent:HTMLElement,edges:readonly NumberedEdge[]){
 const layer=document.createElement('div');layer.className='edge-numbers';layer.setAttribute('aria-hidden','true');parent.append(layer);
 const marks=edges.flatMap((edge,index)=>{
  if(edge.number===undefined)return [];
  const element=document.createElement('span');element.textContent=String(edge.number);element.hidden=true;layer.append(element);
  return [{index,element,at:pointAlong(edge.points,.3),seen:false}];
 });
 let picked:ReadonlySet<number>=new Set();
 return {
  marks,
  place(project:(point:readonly number[])=>readonly [number,number]|undefined){
   const placed:(readonly [number,number])[]=[];
   for(const mark of [...marks].sort((a,b)=>Number(picked.has(b.index))-Number(picked.has(a.index)))){
    const at=mark.seen&&placed.length<MOST?project(mark.at):undefined,free=!!at&&placed.every(p=>Math.hypot(p[0]-at[0],p[1]-at[1])>=APART);
    mark.element.hidden=!free;if(!free)continue;
    placed.push(at!);mark.element.style.transform=`translate(${at![0].toFixed(1)}px,${at![1].toFixed(1)}px) translate(-50%,-50%)`;
   }
  },
  paint(chosen:ReadonlySet<number>,failed=false){picked=chosen;layer.dataset.failed=String(failed);for(const {index,element} of marks)element.dataset.chosen=String(chosen.has(index));},
  dispose(){layer.remove();},
 };
}
export type EdgeNumbers=ReturnType<typeof mountEdgeNumbers>;
