// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Ported from CrispStrobe/crispcad-kernel-lab (kernelCAD upstream)
// src/kernel/backends/occt/drawingDimensionSets.ts at 57cf804f7 (`spreadOrdinateCoords`).
// Modified: renamed, the default pitch (4.5 mm) inlined, written in this repository's style.

/**
 * Spread sorted coordinates so neighbours are at least `pitch` apart, recentring each pushed cluster
 * on its original mean without moving into the cluster before it. Ported from kernelCAD upstream's
 * `spreadOrdinateCoords` (MIT).
 */
export function spreadOrdinateCoordinates(sorted:readonly number[],pitch=4.5):number[]{
 const count=sorted.length,out=[...sorted];
 for(let i=0;i<count;){
  let j=i;
  while(j+1<count&&out[j+1]<out[j]+pitch){out[j+1]=out[j]+pitch;j++;}
  if(j>i){
   let original=0,pushed=0;
   for(let k=i;k<=j;k++){original+=sorted[k];pushed+=out[k];}
   const shift=Math.max((original-pushed)/(j-i+1),i>0?out[i-1]+pitch-out[i]:-Infinity);
   for(let k=i;k<=j;k++)out[k]+=shift;
  }
  i=j+1;
 }
 return out;
}
