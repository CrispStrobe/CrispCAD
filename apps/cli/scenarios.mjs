// SPDX-License-Identifier: BSD-3-Clause
import {createPhysicsWorld,analyticContact,solverRates} from '@brickwright/cad-physics';
import {prepareCached} from './collision-cache.mjs';
import {requireThat} from './assembly-script.mjs';
import {planActuation,actuators} from './actuators.mjs';
import {record,reviewMotion} from './motion-review.mjs';

export function simulate(kernel,doc,geometry,scenario,options={}){
 return simulationRunner(kernel,doc,geometry,options)(scenario,options);
}

// Keep only the immutable, qualified shapes for the current model. Each run
// still creates a fresh world and verifies the hashes of the live inputs.
export function simulationRunner(kernel,doc,geometry,options={}){
 let preparation;
 return (scenario,run={})=>runScenario(kernel,doc,geometry,scenario,options,run,
  ()=>preparation??=prepareCached(doc,geometry,kernel,options.cache));
}

function comparisonLimits(base,limits){
 const channels=[],motors=[];
 requireThat(record(limits)&&Object.keys(limits).length,'scenario-convergence');
 for(const [metric,entries] of Object.entries(limits)){
  requireThat(['travel','peak','rms','effort','direction'].includes(metric)&&record(entries)&&Object.keys(entries).length,
   'scenario-convergence',{metric});
  for(const [id,limit] of Object.entries(entries)){
   requireThat(Number.isFinite(limit)&&limit>=0,'scenario-convergence',{metric,id});
   if(metric==='travel'){
    requireThat(Object.hasOwn(base.review.units,id),'scenario-convergence',{metric,id});
    channels.push({metric,id,limit,unit:base.review.units[id],delta:-1});
   }else{
    requireThat(base.plans.some(({commands})=>commands.has(id)&&commands.get(id)!=='coast'),
     'scenario-convergence',{metric,id});
    motors.push({metric,id,limit});
   }
  }
 }
 return {channels,motors};
}

// A motor reading is impulse / step duration. Match each signed primary
// reading to the two impulses covering exactly the same interval. Comparing
// just the last half-step aliases reversals and short torque spikes.
function intervalChecks(motors,steps,samples,hz){
 const checks=new Map();
 for(const {metric,id} of motors){
  if(metric!=='effort'&&metric!=='direction')continue;
  if(!checks.has(id))checks.set(id,{values:new Float64Array(samples),effort:[],direction:[]});
 }
 let phase=0,end=steps[0];
 return {
  record(sample,tick){
   for(const [id,c] of checks)c.values[tick]=sample.efforts?.[id]??NaN;
  },
  compare(first,last,tick){
   if(tick>end)end+=steps[++phase];
   for(const [id,c] of checks){
    const value=c.values[tick];
    if(Number.isNaN(value))continue; // motor coasting or not yet started
    const a=first.efforts[id],b=last.efforts[id],refined=(a+b)/2;
    const delta=Math.abs(value-refined);
    requireThat(Number.isFinite(delta),'convergence-samples');
    // A direction mismatch matters only if both readings clear the
    // requested noise floor. Keep the strongest such mismatch per phase.
    const opposed=value*refined<0?Math.min(Math.abs(value),Math.abs(refined)):0;
    const largestError=delta>(c.effort[phase]?.delta??-1);
    const strongestOpposition=opposed>(c.direction[phase]?.delta??0);
    if(largestError||strongestOpposition){
     const interval={from:(tick-1)/hz,time:last.time,value,refined,refinedSteps:[a,b]};
     if(largestError)c.effort[phase]={...interval,delta};
     if(strongestOpposition)c.direction[phase]={...interval,delta:opposed};
    }
   }
  },
  result(id,phase,metric){
   return checks.get(id)[metric][phase]??{delta:0};
  },
 };
}

// Build both plans before collision preparation so a rejected comparison
// cannot emit partial animation frames or leave an incomplete plot.
async function runScenario(kernel,doc,geometry,scenario,options,run,prepare){
 const base=planScenario(kernel,doc,geometry,scenario,run);
 const solve=(plan,hooks)=>solveScenario(doc,geometry,plan,options,hooks,prepare);
 const limits=scenario.convergence;
 if(limits===undefined)return solve(base,run);
 const solverHz=base.solverHz*2;
 requireThat(solverRates.includes(solverHz),'convergence-rate',{solverHz});
 const {channels,motors}=comparisonLimits(base,limits);
 const fine=planScenario(kernel,doc,geometry,{...scenario,solverHz},{traceEvery:12000});
 const samples=1+base.steps.reduce((n,count)=>n+count,0);
 const values=new Float64Array(channels.length*samples);
 const intervals=intervalChecks(motors,base.steps,samples,base.solverHz);
 let index=0,recorded=0,compared=0;
 const report=await solve(base,{...run,onSample(sample){
  for(const {id} of channels)values[index++]=sample.values[id];
  intervals.record(sample,recorded++);
  run.onSample?.(sample);
 }});
 // Compare every shared instant, independently of JSON trace decimation.
 // Only the primary run feeds external plot and animation callbacks.
 let tick=0,midpoint;
 const reference=await solve(fine,{onSample(sample){
  if(tick++%2){midpoint=sample;return;}
  if(compared)intervals.compare(midpoint,sample,compared);
  for(const [i,c] of channels.entries()){
   const value=values[compared*channels.length+i],refined=sample.values[c.id];
   const delta=Math.abs(value-refined);
   if(delta>c.delta)Object.assign(c,{delta,time:sample.time,value,refined});
  }
  compared++;
 }});
 requireThat(recorded===samples&&compared===samples&&index===values.length,'convergence-samples');
 const {motion,issues,passed,phases}=reference;
 // Compare phase statistics, since peaks can fall between shared times.
 const efforts=[];
 for(const [phase,p] of report.phases.entries()){
  for(const check of motors){
   const {id,metric}=check;
   if(!Object.hasOwn(p.actuators,id))continue;
   const primary=p.actuators[id],fine=phases[phase].actuators[id];
   const entry={...check,phase,unit:primary.unit};
   if(metric==='effort'||metric==='direction'){
    efforts.push({...entry,...intervals.result(id,phase,metric)});
   }else{
    const value=primary[metric],refined=fine[metric];
    if(metric==='peak')Object.assign(entry,{time:primary.peakTime,refinedTime:fine.peakTime});
    efforts.push({...entry,value,refined,delta:Math.abs(value-refined)});
   }
  }
 }
 report.convergence={solverHz,compared,channels,efforts,reference:{passed,issues,motion,phases}};
 if(!passed)report.issues.push({code:'refined-run-failed',solverHz,issues:issues.length});
 for(const c of [...channels,...efforts])if(c.delta>c.limit)report.issues.push({code:'step-sensitivity',...c});
 report.passed=!report.issues.length;
 return report;
}

function planScenario(kernel,doc,geometry,scenario,run){
 const phases=scenario?.phases;
 requireThat(Array.isArray(phases)&&phases.length&&phases.length<=100,'scenario-phases');
 const joints=new Map((doc.joints??[]).filter(j=>['slider','hinge'].includes(j.kind)).map(j=>[j.id,j]));
 const motors=new Map(joints);
 for(const j of joints.values())if(j.control&&!motors.has(j.control.port))motors.set(j.control.port,j);
 const {solverHz=200}=scenario;
 requireThat(solverRates.includes(solverHz),'scenario-rate',{solverHz});
 requireThat(scenario.smallRotations===undefined||typeof scenario.smallRotations==='boolean','scenario-small-rotations');
 const traceEvery=run.traceEvery??solverHz/10;
 requireThat(Number.isInteger(traceEvery)&&traceEvery>=1&&traceEvery<=12000,'trace-every');
 const plans=planActuation(doc,geometry,phases,motors,solverHz);
 const steps=phases.map(p=>Math.round(p.seconds*solverHz));
 requireThat(steps.every((n,i)=>n>=1&&Number.isFinite(n)&&Math.abs(n/solverHz-phases[i].seconds)<1e-8)&&steps.reduce((a,b)=>a+b,0)<=12000,'scenario-duration');
 const ramp=scenario.gravityRampSeconds;
 if(ramp!==undefined)requireThat(Number.isFinite(ramp)&&ramp>=1/solverHz&&ramp<=phases[0].seconds,'scenario-gravity-ramp');
 const review=reviewMotion(kernel,doc,geometry,scenario,steps,joints,solverHz);
 return {scenario,joints,steps,review,solverHz,plans,traceEvery};
}

async function solveScenario(doc,geometry,plan,options,run,prepare){
 const {scenario,joints,steps,review,solverHz,plans,traceEvery}=plan;
 const {phases}=scenario;
 const {prepared,stats}=await prepare();
 const collisions=geometry.bodies.filter(b=>prepared.has(b.id)).map(b=>{
  const c=prepared.get(b.id),analytic=options.analytic&&analyticContact(b,c);
  return {body:b.id,hulls:c.hulls.length,strategy:c.certificate.strategy,relativeError:c.certificate.relativeError,boundsErrorMm:c.certificate.boundsErrorMm,...(analytic?{analytic}:{} )};
 });
 const hulls=collisions.reduce((sum,c)=>sum+c.hulls,0);
 const world=await createPhysicsWorld(doc,geometry,prepared,{solverHz,fixBase:doc.simulation?.fixBase,analytic:options.analytic,gearIterations:scenario.gearIterations,jointIterations:scenario.jointIterations,smallRotations:scenario.smallRotations});
 let step=0;
 const total=steps.reduce((a,b)=>a+b,0);
 const results=[],issues=[],trace=[],angles=new Map(),travel=new Map();
 const begin=actuators(world,joints,scenario.gravityRampSeconds);
 try{
  for(const [id,j] of joints)if(j.kind==='hinge'){angles.set(id,world.hingeAngle(id));travel.set(id,0);}
  function sample(phase,within){
   const values=Object.fromEntries([...joints].map(([id,j])=>[id,j.kind==='hinge'?travel.get(id):world.sliderPosition(id)]));
   return review.observe(world,phase,step,within,values);
  }
  for(const [i,p] of phases.entries()){
   const start=sample(i,0);
   if(i===0&&scenario.gravityRampSeconds)start.gravityScale=0;
   if(i===0){trace.push(start);run.onSample?.(start);run.capture?.(world,step,total);}
   const controls=begin(plans[i],i,start);
   for(let n=1;n<=steps[i];n++){
    controls.beforeStep();
    world.step();
    step++;run.capture?.(world,step,total);
    for(const [id,prev] of angles){
     const angle=world.hingeAngle(id),d=angle-prev;
     travel.set(id,travel.get(id)+Math.atan2(Math.sin(d),Math.cos(d))*180/Math.PI);angles.set(id,angle);
    }
    const reading=sample(i,n);
    controls.afterStep(reading);
    run.onSample?.(reading);
    if(n%traceEvery===0||n===steps[i])trace.push(reading);
   }
   results.push({...trace.at(-1),...controls.finish(issues)});
  }
  const motion=review.finish(results,issues);
  if(scenario.smallRotations)motion.smallRotationSteps=world.smallRotationSteps;
  return {passed:!issues.length,issues,solverHz,gravityRampSeconds:scenario.gravityRampSeconds,gearIterations:scenario.gearIterations,jointIterations:scenario.jointIterations,phases:results,motion,trace,inertia:world.inertiaReport(),collisions,hulls,remaining:4096-hulls,cache:stats};
 }finally{world.dispose();}
}
