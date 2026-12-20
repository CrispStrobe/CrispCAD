// SPDX-License-Identifier: BSD-3-Clause
// Pure alignment and distribution offset math for 2+ / 3+ top-level bodies (PLAN.md P44a).
export type AlignAxis='x'|'y'|'z';
export type AlignMode='min'|'center'|'max';
export type DistributeMode='gaps'|'centers';

export interface AlignBodyBox {
 readonly id:string;
 readonly min:readonly number[];
 readonly max:readonly number[];
}

export const axisIndex=(axis:AlignAxis):0|1|2=>axis==='x'?0:axis==='y'?1:2;

/** Per-body translation deltas along `axis` to align 2+ bodies to their collective min, center, or max. */
export function computeAlignOffsets(boxes:readonly AlignBodyBox[],axis:AlignAxis,mode:AlignMode):Map<string,number>{
 const offsets=new Map<string,number>();
 if(boxes.length<2)return offsets;
 const k=axisIndex(axis);
 let lo=Infinity,hi=-Infinity;
 for(const b of boxes){
  if(b.min[k]<lo)lo=b.min[k];
  if(b.max[k]>hi)hi=b.max[k];
 }
 const target=mode==='min'?lo:mode==='max'?hi:0.5*(lo+hi);
 for(const b of boxes){
  const ref=mode==='min'?b.min[k]:mode==='max'?b.max[k]:0.5*(b.min[k]+b.max[k]);
  offsets.set(b.id,target-ref);
 }
 return offsets;
}

/** Per-body translation deltas along `axis` to distribute 3+ bodies evenly (first and last stay fixed). */
export function computeDistributeOffsets(boxes:readonly AlignBodyBox[],axis:AlignAxis,mode:DistributeMode='gaps'):Map<string,number>{
 const offsets=new Map<string,number>();
 if(boxes.length<3)return offsets;
 const k=axisIndex(axis);
 const sorted=[...boxes].sort((a,b)=>(a.min[k]+a.max[k])-(b.min[k]+b.max[k]));
 const first=sorted[0],last=sorted[sorted.length-1];
 offsets.set(first.id,0);
 offsets.set(last.id,0);
 if(mode==='centers'){
  const c0=0.5*(first.min[k]+first.max[k]),c1=0.5*(last.min[k]+last.max[k]);
  const step=(c1-c0)/(sorted.length-1);
  for(let i=1;i<sorted.length-1;i++){
   const b=sorted[i],c=0.5*(b.min[k]+b.max[k]);
   offsets.set(b.id,(c0+i*step)-c);
  }
  return offsets;
 }
 // Equal gaps between adjacent bounding boxes.
 let middleWidth=0;
 for(let i=1;i<sorted.length-1;i++)middleWidth+=sorted[i].max[k]-sorted[i].min[k];
 const gap=(last.min[k]-first.max[k]-middleWidth)/(sorted.length-1);
 let cursor=first.max[k]+gap;
 for(let i=1;i<sorted.length-1;i++){
  const b=sorted[i];
  offsets.set(b.id,cursor-b.min[k]);
  cursor+=(b.max[k]-b.min[k])+gap;
 }
 return offsets;
}
