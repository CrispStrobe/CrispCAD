// SPDX-License-Identifier: BSD-3-Clause
// Measures of an evaluated model for the parameter sweep (one per case) and the revision diff (each
// state): volume, area and bounds per solid body, and optionally the interference and printability
// checks, in one evaluation beside the meshes.
import type {DesignMeasureRequest,DesignMeasurement} from '@brickwright/cad-core';
import type {BodyMesh} from '../kernel.js';
import {checkPrintability} from './printability.js';

type Interference=(bodies:readonly BodyMesh[],options:{clearanceMm?:number})=>NonNullable<DesignMeasurement['interference']>;
function area(body:BodyMesh){
 const P=body.positions,I=body.indices;let sum=0;
 for(let t=0;t<I.length;t+=3){
  const a=I[t]*3,b=I[t+1]*3,c=I[t+2]*3;
  const ux=P[b]-P[a],uy=P[b+1]-P[a+1],uz=P[b+2]-P[a+2],wx=P[c]-P[a],wy=P[c+1]-P[a+1],wz=P[c+2]-P[a+2];
  sum+=Math.hypot(uy*wz-uz*wy,uz*wx-ux*wz,ux*wy-uy*wx)/2;
 }
 return sum;
}
export function measureDesign(bodies:readonly BodyMesh[],request:DesignMeasureRequest,interference:Interference):DesignMeasurement{
 const solids=bodies.filter(b=>!b.reference&&!b.hole);
 const measured=solids.map(b=>({id:b.id,name:b.name,volumeMm3:b.volume,areaMm2:area(b),boundsMm:{min:[...b.bounds.min],max:[...b.bounds.max]}}));
 let clash:DesignMeasurement['interference'];
 if(request.interference){
  const found=interference(bodies,{...(request.interference.clearanceMm!==undefined?{clearanceMm:request.interference.clearanceMm}:{})});
  clash={interfering:found.interfering.map(({a,b,volumeMm3})=>({a,b,volumeMm3})),closerThanClearance:found.closerThanClearance.map(({a,b,gapMm})=>({a,b,gapMm}))};
 }
 // Requirements: the gap between named pairs, on the same solids (a hole cutter or reference counts as itself).
 const gaps=request.gaps?.flatMap(({a,b,searchMm})=>{
  const A=bodies.find(x=>x.id===a),B=bodies.find(x=>x.id===b);
  if(!A||!B||!A.indices.length||!B.indices.length)return [];
  const found=interference([{...A,reference:false,hole:false},{...B,reference:false,hole:false}],{clearanceMm:searchMm});
  const overlap=found.interfering.reduce((n,p)=>n+p.volumeMm3,0),near=found.closerThanClearance[0];
  return [{a,b,searchMm,overlapMm3:overlap,gapMm:overlap>0?0:near?(near.gapMm<1e-6?0:near.gapMm):null}];
 });
 return {bodies:measured,...(clash?{interference:clash}:{}),...(gaps?{gaps}:{}),...(request.printability?{printability:{issues:[...checkPrintability(bodies).issues]}}:{})};
}
