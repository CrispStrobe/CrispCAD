// SPDX-License-Identifier: BSD-3-Clause
import {createPhysicsWorld,analyticContact} from '@brickwright/cad-physics';
import {prepareCached} from './collision-cache.mjs';
import {requireThat} from './assembly-script.mjs';
import {reviewMotion,record} from './motion-review.mjs';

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

async function runScenario(kernel,doc,geometry,scenario,options,run,prepare){
 const phases=scenario?.phases;
 requireThat(Array.isArray(phases)&&phases.length&&phases.length<=100,'scenario-phases');
 const joints=new Map((doc.joints??[]).filter(j=>['slider','hinge'].includes(j.kind)).map(j=>[j.id,j]));
 const motors=new Map(joints);
 for(const j of joints.values())if(j.control&&!motors.has(j.control.port))motors.set(j.control.port,j);
 const traceEvery=run.traceEvery??20;
 requireThat(Number.isInteger(traceEvery)&&traceEvery>=1&&traceEvery<=12000,'trace-every');
 for(const [phase,p] of phases.entries()){
  requireThat(record(p)&&Number.isFinite(p.seconds)&&record(p.motors??{}),'scenario-phase',{phase});
  const driven=new Set();
  for(const [id,cmd] of Object.entries(p.motors??{})){
   const j=motors.get(id);
   requireThat(j&&!driven.has(j.id),'scenario-joint',{phase,id});
   driven.add(j.id);
   if(cmd==='stop')continue;
   requireThat(record(cmd)&&Number.isFinite(cmd.effort)&&cmd.effort>0&&Number.isFinite(cmd.speed??cmd.angle)&&
    (cmd.speed===undefined||cmd.angle===undefined),'scenario-motor',{phase,id});
   requireThat(j.kind!=='slider'||cmd.speed!==undefined,'slider-speed',{phase,id});
   if(cmd.acceleration!==undefined){
    const limit=j.kind==='slider'?1000:20*180/Math.PI;
    requireThat(Number.isFinite(cmd.acceleration)&&cmd.acceleration>0&&Number.isFinite(cmd.speed)&&Math.abs(cmd.speed)<=limit,'scenario-acceleration',{phase,id});
   }
  }
 }
 const steps=phases.map(p=>Math.round(p.seconds*200));
 requireThat(steps.every((n,i)=>n>=1&&Number.isFinite(n)&&Math.abs(n/200-phases[i].seconds)<1e-8)&&steps.reduce((a,b)=>a+b,0)<=12000,'scenario-duration');
 const review=reviewMotion(kernel,doc,geometry,scenario,steps,joints);
 const {prepared,stats}=await prepare();
 const collisions=geometry.bodies.filter(b=>prepared.has(b.id)).map(b=>{
  const c=prepared.get(b.id),analytic=options.analytic&&analyticContact(b,c);
  return {body:b.id,hulls:c.hulls.length,strategy:c.certificate.strategy,relativeError:c.certificate.relativeError,boundsErrorMm:c.certificate.boundsErrorMm,...(analytic?{analytic}:{} )};
 });
 const hulls=collisions.reduce((sum,c)=>sum+c.hulls,0);
 const world=await createPhysicsWorld(doc,geometry,prepared,{fixBase:doc.simulation?.fixBase,analytic:options.analytic,gearIterations:scenario.gearIterations,jointIterations:scenario.jointIterations});
 let step=0;
 const total=steps.reduce((a,b)=>a+b,0);
 const results=[],issues=[],trace=[],angles=new Map(),travel=new Map();
 // Commanded speed is independent of measured travel. Carry unfinished
 // ramps through phase boundaries until explicitly changed or stopped.
 const speeds=new Map(),ramps=new Map();
 function drive(j,speed,effort){
  if(j.kind==='slider')world.setSliderMotor(j.id,speed,effort);
  else world.setHingeMotor(j.id,speed*Math.PI/180,effort);
  speeds.set(j.id,speed);
 }
 function advanceRamps(){
  for(const [id,{joint,cmd}] of ramps){
   const current=speeds.get(id)??0,delta=cmd.speed-current,change=cmd.acceleration/200;
   const complete=Math.abs(delta)<=change;
   drive(joint,complete?cmd.speed:current+Math.sign(delta)*change,cmd.effort);
   if(complete)ramps.delete(id);
  }
 }
 try{
  for(const [id,j] of joints)if(j.kind==='hinge'){angles.set(id,world.hingeAngle(id));travel.set(id,0);}
  function sample(phase,within){
   const values=Object.fromEntries([...joints].map(([id,j])=>[id,j.kind==='hinge'?travel.get(id):world.sliderPosition(id)]));
   return review.observe(world,phase,step,within,values);
  }
  for(const [i,p] of phases.entries()){
   const start=sample(i,0);
   if(i===0){trace.push(start);run.onSample?.(start);run.capture?.(world,step,total);}
   for(const [id,cmd] of Object.entries(p.motors??{})){
    const j=motors.get(id);
    ramps.delete(j.id);
    if(cmd==='stop'){
     speeds.delete(j.id);
     if(j.kind==='hinge')world.stopHingeMotor(j.id);
     else world.stopSliderMotor(j.id);
    }else if(cmd.angle!==undefined){
     speeds.delete(j.id);
     world.setHingeServo(j.id,cmd.angle*Math.PI/180,cmd.effort);
    }else if(cmd.acceleration!==undefined)ramps.set(j.id,{joint:j,cmd});
    else drive(j,cmd.speed,cmd.effort);
   }
   for(let n=1;n<=steps[i];n++){
    advanceRamps();
    world.step(.005);
    step++;run.capture?.(world,step,total);
    for(const [id,prev] of angles){
     const angle=world.hingeAngle(id),d=angle-prev;
     travel.set(id,travel.get(id)+Math.atan2(Math.sin(d),Math.cos(d))*180/Math.PI);angles.set(id,angle);
    }
    const reading=sample(i,n);
    run.onSample?.(reading);
    if(n%traceEvery===0||n===steps[i])trace.push(reading);
   }
   results.push({...trace.at(-1),commandedSpeeds:Object.fromEntries(speeds)});
  }
  const motion=review.finish(results,issues);
  return {passed:!issues.length,issues,gearIterations:scenario.gearIterations,jointIterations:scenario.jointIterations,phases:results,motion,trace,collisions,hulls,remaining:4096-hulls,cache:stats};
 }finally{world.dispose();}
}
