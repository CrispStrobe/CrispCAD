// SPDX-License-Identifier: BSD-3-Clause
import {pairKey} from '@brickwright/cad-core';
import {requireThat} from './assembly-script.mjs';
import {moved} from './mechanical-sweep.mjs';
import {excludesContact,fixedSurface,relativeChain,relativePose,segmentBounds} from './path-bounds.mjs';

const workLimit=100_000_000;
const exhausted=Symbol('work-limit');

export function refinementSettings(geometry,{budget=2048,tolerance=.001}){
 requireThat(Number.isInteger(budget)&&budget>=0&&budget<=10000&&Number.isFinite(tolerance)&&tolerance>0,'path-refinement');
 // Bound both the cached BVHs and the transient endpoint buffers.
 const solids=geometry.bodies.filter(b=>!b.hole&&!b.reference&&b.indices.length);
 const size=solids.reduce((sum,b)=>sum+b.indices.length+b.positions.length,0);
 requireThat(size<=900000,'path-mesh-budget',{entries:size,limit:900000});
 return {solids,budget,tolerance};
}

export function reviewIntervals(kernel,plan,report,{solids,budget,tolerance}){
 const {links,tracks,segments,steps,gapMm,valuesAt,pose}=plan;
 const {issues,minVolumeMm3}=report;
 const blocked=new Set(issues.map(hit=>pairKey(hit.a,hit.b)));
 const trees=new Map();
 let work=0,splits=0,probes=0,excluded=0,stationary=0;
 const charge=(amount=1)=>{if((work+=amount)>workLimit)throw exhausted;};
 const unresolved=[];
 function checkPair(first,second){
  const a=first.id,b=second.id;
  if(blocked.has(pairKey(a,b)))return;
  const [moving,fixed]=first.indices.length<=second.indices.length?[first,second]:[second,first];
  const chain=relativeChain(links,moving.id,fixed.id);
  if(!chain.length){stationary+=steps*segments;return;}
  let residual,probed=false;
  function uncertain(reason,from,to,travelMm){
   residual??={a,b,reason,from,to,travelMm,intervals:0};
   residual.intervals++;
   if(travelMm>residual.travelMm)Object.assign(residual,{reason,from,to,travelMm});
  }
  function probe(fraction){
   const {motion,values}=pose(fraction);
   const bodies=[first,second].map(body=>moved(body,motion.get(body.id)));
   probes++;probed=true;
   const r=kernel.interference(bodies,{minVolumeMm3,clearanceMm:gapMm});
   const hit=r.interfering[0]??r.closerThanClearance[0];
   if(!hit)return false;
   issues.push({code:r.interfering.length?'motion-interference':'motion-clearance',...hit,fraction,values,refined:true});
   return true;
  }
  for(let k=0;k<segments;k++){
   const {speed,acceleration}=segmentBounds(chain,tracks,k,moving);
   requireThat(Number.isFinite(speed)&&Number.isFinite(acceleration),'path-motion-range',{a,b});
   if(!speed){stationary+=steps;continue;}
   if(!trees.has(fixed))trees.set(fixed,fixedSurface(fixed,charge));
   const tree=trees.get(fixed);
   if(!tree){uncertain('incomplete-mesh',k/segments,(k+1)/segments,speed);continue;}
   const matrix=t=>relativePose(chain,valuesAt(t));
   // Work breadth first so a grazing endpoint cannot consume the whole
   // budget before a deeper clash in the same segment has been examined.
   let start=k/segments,m0=matrix(start);
   const queue=[];
   for(let i=1;i<=steps;i++){
    const end=(k+i/steps)/segments,m1=matrix(end);
    queue.push({start,end,m0,m1,depth:0});
    start=end;m0=m1;
   }
   for(const item of queue){
    const {start,end,m0,m1,depth}=item;
    const h=(end-start)*segments,travel=speed*h;
    // Linear interpolation error for a twice differentiable vertex path
    // is bounded by max |x''| h² / 8. This holds for whole turns too.
    const error=acceleration*h*h/8;
    if(excludesContact(moving,tree,m0,m1,gapMm+error+1e-6,charge)){excluded++;continue;}
    if(splits>=budget){uncertain('budget',start,end,travel);continue;}
    const mid=(start+end)/2;
    splits++;
    // Probe the first uncertain midpoint per pair. For later coarse
    // arcs a chord can cross the interior of a gear. Narrow those
    // intervals before paying for additional solid booleans.
    const stop=travel<=tolerance||depth>=24;
    if((!probed||error<=.05||stop||splits===budget)&&probe(mid))return;
    if(stop){uncertain(depth>=24?'depth':'tolerance',start,end,travel);continue;}
    const mm=matrix(mid);
    queue.push({start,end:mid,m0,m1:mm,depth:depth+1},{start:mid,end,m0:mm,m1,depth:depth+1});
   }
  }
  if(residual)unresolved.push(residual);
 }
 try{
  for(const [i,body] of solids.entries())for(const other of solids.slice(i+1))checkPair(body,other);
 }catch(e){
  if(e!==exhausted)throw e;
  unresolved.push({reason:'work-limit',workLimit});
 }
 for(const item of unresolved)issues.push({code:'path-unresolved',...item});
 const passed=!issues.length;
 return {...report,passed,continuous:passed,conclusive:!unresolved.length,
  refinement:{budget,tolerance,splits,probes,excluded,stationary,work,workLimit}};
}
