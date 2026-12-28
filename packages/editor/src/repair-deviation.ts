// SPDX-License-Identifier: BSD-3-Clause
import type {MeshDeviation,Vec3} from '@brickwright/cad-core';
import type {ToolPreview} from './tool-preview.js';

// Linear RGB. Give each triangle a single colour so that a new cap does
// not bleed onto neighbouring surfaces through shared vertices.
export function deviationPreview(report:MeshDeviation,source:boolean,positions:readonly number[],indices:readonly number[],world:(p:Vec3)=>Vec3):ToolPreview|undefined{
 const side=source?report.originalToRepaired:report.repairedToOriginal;
 if(!side.faceMm||report.maxMm===null||side.faceMm.length!==indices.length/3)return;
 const scale=Math.max(report.maxMm,.001);
 const points:number[]=[],triangles:number[]=[],colors:number[]=[];
 for(let i=0;i<indices.length;i+=3){
  const u=Math.min(1,side.faceMm[i/3]/scale);
  const color=u<.5?[.03+1.94*u,.19+1.1*u,.52-u]:[1,.74-1.42*(u-.5),.02];
  for(let k=0;k<3;k++){
   const j=indices[i+k]*3;
   points.push(...world([positions[j],positions[j+1],positions[j+2]]));
   colors.push(...color);triangles.push(i+k);
  }
 }
 return {positions:points,indices:triangles,colors,look:'deviation',lines:[],
  locators:side.worst?[side.worst.point]:[]};
}
