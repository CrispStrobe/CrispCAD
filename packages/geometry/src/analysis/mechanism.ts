// SPDX-License-Identifier: BSD-3-Clause
// Mechanism check: sweeps one joint (and the gears it turns through gear meshes) through its range
// and measures every pair of bodies at each sampled pose with Manifold, so collisions and
// interference along the travel are found, not only at rest. Original code; the rules (rest pose
// kept apart from the sweep, jointed pairs exempt, sampled poses never claimed as continuous proof)
// follow the kernel lab's mechanism-validation guide. Bisecting the steps where a pair's overlap
// changes, and warning when a gear turns too far between samples, follow kernelCAD's swept-overlap
// refinement (src/kinematic/sweptOverlapRefine.ts, MIT, Copyright (c) 2026 Andrii Shylenko and
// kernelCAD contributors), reimplemented for this sweep.
import {MECHANISM_LIMITS,activeRoots,applyMotion,jointedPairs,pairKey,planMechanism,mechanismPose,suggestJointRangeFromReport,sweepValues,t} from '@brickwright/cad-core';
import type {CadDocument,MechanismCollision,MechanismReport,MechanismSettings} from '@brickwright/cad-core';
import type {BodyMesh,GeometryResult} from '../kernel.js';

type Interference=(bodies:readonly BodyMesh[],options:{minVolumeMm3?:number;clearanceMm?:number})=>{interfering:{a:string;b:string;volumeMm3:number}[];closerThanClearance:{a:string;b:string;gapMm:number}[]};

function moved(body:BodyMesh,motion:readonly number[]):BodyMesh{
 const positions=new Float32Array(body.positions.length),min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<positions.length;i+=3){
  const p=applyMotion(motion,[body.positions[i],body.positions[i+1],body.positions[i+2]]);
  for(let k=0;k<3;k++){positions[i+k]=p[k];if(p[k]<min[k])min[k]=p[k];if(p[k]>max[k])max[k]=p[k];}
 }
 return {...body,positions,bounds:{min,max}};
}

/** The solids that pairs of bodies share with the bodies moved as shown (`motions`: world motions by body). Pairs that a joint connects
 * are left out, as in the sweep: they touch by design. */
export function overlapsInPose<R extends {interfering:{a:string;b:string}[]}>(interference:(bodies:readonly BodyMesh[],options:{shapes:true;minVolumeMm3:number})=>R,doc:CadDocument,geometry:GeometryResult,motions:Readonly<Record<string,readonly number[]>>):R{
 const active=new Set(activeRoots(doc)),exempt=jointedPairs(doc);
 const bodies=geometry.bodies.filter(b=>active.has(b.id)&&!b.reference&&!b.hole&&b.indices.length).map(b=>motions[b.id]?moved(b,motions[b.id]):b);
 const result=interference(bodies,{shapes:true,minVolumeMm3:1e-3});
 return {...result,interfering:result.interfering.filter(pair=>!exempt.has(pairKey(pair.a,pair.b)))};
}
/**
 * Sweeps `settings.joint` through its range (its limits, a full turn for a hinge without limits,
 * or `settings.range`) in `settings.steps` steps. Pairs a joint connects are exempt (they touch by
 * design) unless the joint sets `collideConnected`. Reference helpers and hole bodies are not
 * checked. `interference` is the geometry kernel's pairwise Manifold intersection.
 */
export function checkMechanism(interference:Interference,doc:CadDocument,geometry:GeometryResult,settings:MechanismSettings,signal?:AbortSignal):MechanismReport{
 const plan=planMechanism(doc,settings.joint,settings.range);
 const active=new Set(activeRoots(doc));
 const bodies=geometry.bodies.filter(b=>active.has(b.id)&&!b.reference&&!b.hole&&b.indices.length);
 if(bodies.length>MECHANISM_LIMITS.maxBodies)throw new Error(t`The mechanism check is limited to ${MECHANISM_LIMITS.maxBodies} bodies`);
 const exempt=jointedPairs(doc),names=new Map(bodies.map(b=>[b.id,b.name]));
 const movingIds=new Set([...plan.moving,...plan.coupled.flatMap(c=>c.moving)]);
 // Only pairs with a moving body can change between poses; the rest are checked once, at rest.
 const values=sweepValues(plan.range,settings.steps??MECHANISM_LIMITS.defaultSteps);
 const collisions=new Map<string,MechanismCollision>(),near=new Map<string,MechanismReport['near'][number]>();
 let skipped=0;
 for(let i=0;i<bodies.length;i++)for(let j=i+1;j<bodies.length;j++)if(exempt.has(pairKey(bodies[i].id,bodies[j].id)))skipped++;
 const record=(value:number,rest:boolean,result:ReturnType<Interference>,onlyMoving:boolean)=>{
  for(const hit of result.interfering){
   const key=pairKey(hit.a,hit.b);if(exempt.has(key))continue;
   if(onlyMoving&&!movingIds.has(hit.a)&&!movingIds.has(hit.b))continue;
   const previous=collisions.get(key);
   if(previous){previous.firstAt=Math.min(previous.firstAt,value);previous.lastAt=Math.max(previous.lastAt,value);previous.poses++;previous.maxVolumeMm3=Math.max(previous.maxVolumeMm3,hit.volumeMm3);previous.atRest||=rest;}
   else collisions.set(key,{a:hit.a,b:hit.b,aName:names.get(hit.a)??hit.a,bName:names.get(hit.b)??hit.b,firstAt:value,lastAt:value,poses:1,maxVolumeMm3:hit.volumeMm3,atRest:rest});
  }
  for(const hit of result.closerThanClearance){
   const key=pairKey(hit.a,hit.b);if(exempt.has(key)||collisions.has(key))continue;
   if(onlyMoving&&!movingIds.has(hit.a)&&!movingIds.has(hit.b))continue;
   const previous=near.get(key);
   if(!previous||hit.gapMm<previous.gapMm)near.set(key,{a:hit.a,b:hit.b,aName:names.get(hit.a)??hit.a,bName:names.get(hit.b)??hit.b,at:value,gapMm:hit.gapMm});
  }
 };
 const options={minVolumeMm3:settings.minVolumeMm3??1e-3,...(settings.clearanceMm?{clearanceMm:settings.clearanceMm}:{})};
 // Rest pose: every pair.
 record(0,true,interference(bodies,options),false);
 // Per sample, the moving pairs that overlap (the rest pose is a sample only if the sweep has it).
 const overlapping:Set<string>[]=[];
 const byId=new Map(bodies.map(b=>[b.id,b]));
 for(const value of values){
  signal?.throwIfAborted();
  if(Math.abs(value)<1e-12){
   const at=new Set<string>();for(const c of collisions.values())if(c.atRest&&(movingIds.has(c.a)||movingIds.has(c.b)))at.add(pairKey(c.a,c.b));
   overlapping.push(at);continue;
  }
  const pose=mechanismPose(doc,plan,value);
  const posed=bodies.map(b=>{const m=pose.get(b.id);return m?moved(b,m):b;});
  const result=interference(posed,options);
  record(value,false,result,true);
  overlapping.push(new Set(result.interfering.map(h=>pairKey(h.a,h.b)).filter(k=>!exempt.has(k)&&collisions.has(k)&&(movingIds.has(collisions.get(k)!.a)||movingIds.has(collisions.get(k)!.b)))));
 }
 // Bisect each step where a pair starts or stops overlapping, measuring that pair alone.
 const rounds=MECHANISM_LIMITS.refineRounds;let refinementSamples=0,resolution=0;
 const overlapsAt=(a:string,b:string,value:number)=>{
  refinementSamples++;
  const pose=mechanismPose(doc,plan,value),pair=[byId.get(a)!,byId.get(b)!].map(body=>{const m=pose.get(body.id);return m?moved(body,m):body;});
  const hit=interference(pair,{minVolumeMm3:options.minVolumeMm3}).interfering[0];
  if(hit){const c=collisions.get(pairKey(a,b));if(c)c.maxVolumeMm3=Math.max(c.maxVolumeMm3,hit.volumeMm3);}
  return !!hit;
 };
 /** The value where the pair's state flips between samples i and i+1: the overlapping end of the final bracket. */
 const flip=(c:MechanismCollision,i:number)=>{
  let lo=values[i],hi=values[i+1];const loIn=overlapping[i].has(pairKey(c.a,c.b));
  if(refinementSamples+rounds>MECHANISM_LIMITS.maxRefinementSamples)return loIn?lo:hi;
  for(let k=0;k<rounds;k++){signal?.throwIfAborted();const mid=(lo+hi)/2;if(overlapsAt(c.a,c.b,mid)===loIn)lo=mid;else hi=mid;}
  resolution=Math.max(resolution,hi-lo);
  return loIn?lo:hi;
 };
 for(const c of collisions.values()){
  const key=pairKey(c.a,c.b),stretches:{from:number;to:number}[]=[];
  let open:number|undefined;
  for(let i=0;i<values.length;i++){
   const inside=overlapping[i]?.has(key)??false;
   if(inside&&open===undefined)open=i>0?flip(c,i-1):values[i];
   if(!inside&&open!==undefined){stretches.push({from:open,to:flip(c,i-1)});open=undefined;}
  }
  if(open!==undefined)stretches.push({from:open,to:values[values.length-1]});
  if(!stretches.length)continue;
  c.stretches=stretches;
  c.firstAt=Math.min(stretches[0].from,c.atRest?0:Infinity);c.lastAt=Math.max(stretches[stretches.length-1].to,c.atRest?0:-Infinity);
 }
 // A gear turned through meshes far between two samples can pass through another body unseen.
 const step=values.length>1?(plan.range[1]-plan.range[0])/(values.length-1):0;
 const coarse=plan.unit==='deg'?plan.coupled.map(g=>({joint:g.joint.id,name:names.get(g.joint.bodyB)??g.joint.bodyB,degreesPerStep:Math.abs(g.ratio*step)})).filter(g=>g.degreesPerStep>MECHANISM_LIMITS.coarseDegrees):[];
 const list=[...collisions.values()];
 for(const key of collisions.keys())near.delete(key);
 const report:MechanismReport={
  joint:plan.joint.id,jointName:`${plan.joint.kind} ${names.get(plan.joint.bodyA)??plan.joint.bodyA} – ${names.get(plan.joint.bodyB)??plan.joint.bodyB}`,
  unit:plan.unit,range:plan.range,samples:values.length,moving:plan.moving,
  coupled:plan.coupled.map(c=>({joint:c.joint.id,ratio:c.ratio})),
  collisions:list,near:[...near.values()],skippedPairs:skipped,clear:!list.length,
  refineRounds:rounds,resolution,refinementSamples,coarse,
 };
 report.suggestedRange=suggestJointRangeFromReport(report,settings.margin);
 return report;
}
