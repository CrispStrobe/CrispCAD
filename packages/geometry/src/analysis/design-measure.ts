// SPDX-License-Identifier: BSD-3-Clause
// Measures of an evaluated model for the parameter sweep (one per case) and the revision diff (each
// state): volume, area and bounds per solid body, and optionally the interference and printability
// checks, in one evaluation beside the meshes.
import type {DesignMeasureRequest,DesignMeasurement} from '@brickwright/cad-core';
import type {BodyMesh} from '../kernel.js';
import {checkPrintability} from './printability.js';

type Interference=(bodies:readonly BodyMesh[],options:{clearanceMm?:number;minVolumeMm3?:number})=>NonNullable<DesignMeasurement['interference']>;
function area(body:BodyMesh){
 const P=body.positions,I=body.indices;let sum=0;
 for(let t=0;t<I.length;t+=3){
  const a=I[t]*3,b=I[t+1]*3,c=I[t+2]*3;
  const ux=P[b]-P[a],uy=P[b+1]-P[a+1],uz=P[b+2]-P[a+2],wx=P[c]-P[a],wy=P[c+1]-P[a+1],wz=P[c+2]-P[a+2];
  sum+=Math.hypot(uy*wz-uz*wy,uz*wx-ux*wz,ux*wy-uy*wx)/2;
 }
 return sum;
}
/** Common volume below this is contact, not a collision (a board resting on its posts slides along them). */
const CONTACT_MM3=1e-3;
/**
 * How far `a` can move along ±axis (or ±X and ±Y for `xy`) before it runs into `b`, up to `search`: per way, one test at the
 * full distance, and only when that collides, halving the interval eight times (search / 256, about 0.003 mm for 0.8 mm).
 */
function travel(a:BodyMesh,whole:BodyMesh,direction:'x'|'y'|'z'|'xy',search:number,interference:Interference,clip?:Clip):{overlapMm3:number;gapMm:number|null;towards?:string}{
 // Only the part of the other body that the moving one can reach matters: clip it once to a box around the path (on
 // the UNO case this leaves the board's surroundings instead of the whole base with its 51 bores and 99 studs).
 const reach=(i:number)=>direction==='xy'?i<2:['x','y','z'].indexOf(direction)===i;
 const b=clip?.(whole,{min:a.bounds.min.map((v,i)=>v-(reach(i)?search:0)-.01),max:a.bounds.max.map((v,i)=>v+(reach(i)?search:0)+.01)})??(clip?undefined:whole);
 if(!b)return {overlapMm3:0,gapMm:null};
 const overlap=(by:readonly number[])=>{
  const moved=by.every(v=>v===0)?a:{...a,positions:Float32Array.from(a.positions,(v,i)=>v+by[i%3]),bounds:{min:a.bounds.min.map((v,i)=>v+by[i]),max:a.bounds.max.map((v,i)=>v+by[i])}};
  return interference([moved,b],{minVolumeMm3:CONTACT_MM3}).interfering.reduce((n,p)=>n+p.volumeMm3,0);
 };
 const atRest=overlap([0,0,0]);
 if(atRest>0)return {overlapMm3:atRest,gapMm:0};
 const axes=direction==='xy'?[0,1]:[['x','y','z'].indexOf(direction)];
 let best:number|null=null,towards:string|undefined;
 for(const axis of axes)for(const sign of [1,-1]){
  const along=(d:number)=>{const v=[0,0,0];v[axis]=sign*d;return v;};
  if(!(overlap(along(search))>0))continue;
  let free=0,hit=search;
  for(let i=0;i<8;i++){const mid=(free+hit)/2;if(overlap(along(mid))>0)hit=mid;else free=mid;}
  // Free for certain up to here: rounded down to 0.001 mm, never up.
  const sure=Math.floor(free*1000)/1000;
  if(best===null||sure<best){best=sure;towards=`${sign>0?'+':'-'}${'XYZ'[axis]}`;}
 }
 return {overlapMm3:0,gapMm:best,...(towards?{towards}:{})};
}
type Clip=(body:BodyMesh,box:{min:readonly number[];max:readonly number[]})=>BodyMesh|undefined;
export function measureDesign(bodies:readonly BodyMesh[],request:DesignMeasureRequest,interference:Interference,clip?:Clip):DesignMeasurement{
 const solids=bodies.filter(b=>!b.reference&&!b.hole);
 const measured=solids.map(b=>({id:b.id,name:b.name,volumeMm3:b.volume,areaMm2:area(b),boundsMm:{min:[...b.bounds.min],max:[...b.bounds.max]}}));
 let clash:DesignMeasurement['interference'];
 if(request.interference){
  const found=interference(bodies,{
   ...(request.interference.clearanceMm!==undefined?{clearanceMm:request.interference.clearanceMm}:{}),
   ...(request.interference.minVolumeMm3!==undefined?{minVolumeMm3:request.interference.minVolumeMm3}:{}),
  });
  clash={interfering:found.interfering.map(({a,b,volumeMm3})=>({a,b,volumeMm3})),closerThanClearance:found.closerThanClearance.map(({a,b,gapMm})=>({a,b,gapMm}))};
 }
 // Requirements: the gap between named pairs, on the same solids (a hole cutter or reference counts as itself).
 const gaps=request.gaps?.flatMap(({a,b,searchMm,direction})=>{
  const A=bodies.find(x=>x.id===a),B=bodies.find(x=>x.id===b);
  if(!A||!B||!A.indices.length||!B.indices.length)return [];
  const solidA={...A,reference:false,hole:false},solidB={...B,reference:false,hole:false};
  if(direction)return [{a,b,searchMm,direction,...travel(solidA,solidB,direction,searchMm,interference,clip)}];
  const found=interference([solidA,solidB],{clearanceMm:searchMm});
  const overlap=found.interfering.reduce((n,p)=>n+p.volumeMm3,0),near=found.closerThanClearance[0];
  return [{a,b,searchMm,overlapMm3:overlap,gapMm:overlap>0?0:near?(near.gapMm<1e-6?0:near.gapMm):null}];
 });
 return {bodies:measured,...(clash?{interference:clash}:{}),...(gaps?{gaps}:{}),...(request.printability?{printability:{issues:[...checkPrintability(bodies).issues]}}:{})};
}
