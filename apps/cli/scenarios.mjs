// SPDX-License-Identifier: BSD-3-Clause
import {createPhysicsWorld,analyticContact} from '@brickwright/cad-physics';
import {prepareCached} from './collision-cache.mjs';
import {requireThat} from './assembly-script.mjs';
import {Vector3,Quaternion} from 'three';

export async function simulate(kernel,doc,geometry,scenario,options={}){
 const phases=scenario?.phases;
 requireThat(Array.isArray(phases)&&phases.length&&phases.length<=100,'scenario-phases');
 const joints=new Map((doc.joints??[]).filter(j=>['slider','hinge'].includes(j.kind)).map(j=>[j.id,j]));
 const motors=new Map(joints);
 for(const j of joints.values())if(j.control&&!motors.has(j.control.port))motors.set(j.control.port,j);
 const steps=phases.map(p=>Math.round(p.seconds*200));
 requireThat(steps.every((n,i)=>n>=1&&Number.isFinite(n)&&Math.abs(n/200-phases[i].seconds)<1e-8)&&steps.reduce((a,b)=>a+b,0)<=12000,'scenario-duration');
 const {prepared,stats}=await prepareCached(doc,geometry,kernel,options.cache);
 const collisions=geometry.bodies.filter(b=>prepared.has(b.id)).map(b=>{
  const c=prepared.get(b.id),analytic=options.analytic&&analyticContact(b,c);
  return {body:b.id,hulls:c.hulls.length,strategy:c.certificate.strategy,relativeError:c.certificate.relativeError,boundsErrorMm:c.certificate.boundsErrorMm,...(analytic?{analytic}:{} )};
 });
 const hulls=collisions.reduce((sum,c)=>sum+c.hulls,0);
 const world=await createPhysicsWorld(doc,geometry,prepared,{fixBase:doc.simulation?.fixBase,analytic:options.analytic,gearIterations:scenario.gearIterations});
 let step=0;
 const total=steps.reduce((a,b)=>a+b,0);
 const results=[],issues=[],trace=[],angles=new Map(),travel=new Map();
 try{
  for(const [id,j] of joints)if(j.kind==='hinge'){angles.set(id,world.hingeAngle(id));travel.set(id,0);}
  function sample(){
   const values=Object.fromEntries([...joints].map(([id,j])=>[id,j.kind==='hinge'?travel.get(id):world.sliderPosition(id)]));
   for(const [id,probe] of Object.entries(scenario.probes??{})){
    requireThat(!Object.hasOwn(values,id)&&doc.roots.includes(probe.body)&&['x','y','z'].includes(probe.axis),'scenario-probe',{id});
    const pose=world.pose(probe.body),origin=probe.point??doc.nodes[probe.body].transform.position;
    const pos=new Vector3(...origin).applyQuaternion(new Quaternion(...pose.quaternion)).add(new Vector3(...pose.positionMm));
    values[id]=pos[probe.axis];
   }
   for(const [id,value] of Object.entries(values))requireThat(Number.isFinite(value),'simulation-nonfinite',{id,time:world.time});
   return {time:world.time,values};
  }
  trace.push(sample());options.capture?.(world,step,total);
  for(const [i,p] of phases.entries()){
   for(const [id,cmd] of Object.entries(p.motors??{})){
    const j=motors.get(id);
    requireThat(j,'scenario-joint',{id});
    if(cmd==='stop'){if(j.kind==='hinge')world.stopHingeMotor(j.id);else world.stopSliderMotor(j.id);continue;}
    requireThat(Number.isFinite(cmd.effort)&&cmd.effort>0&&Number.isFinite(cmd.speed??cmd.angle)&&!(cmd.speed!==undefined&&cmd.angle!==undefined),'scenario-motor',{id});
    if(j.kind==='slider'){requireThat(cmd.speed!==undefined,'slider-speed',{id});world.setSliderMotor(j.id,cmd.speed,cmd.effort);}
    else if(cmd.angle!==undefined)world.setHingeServo(j.id,cmd.angle*Math.PI/180,cmd.effort);
    else world.setHingeMotor(j.id,cmd.speed*Math.PI/180,cmd.effort);
   }
   for(let n=1;n<=steps[i];n++){
    world.step(.005);
    options.capture?.(world,++step,total);
    for(const [id,prev] of angles){
     const angle=world.hingeAngle(id),d=angle-prev;
     travel.set(id,travel.get(id)+Math.atan2(Math.sin(d),Math.cos(d))*180/Math.PI);angles.set(id,angle);
    }
    if(n%20===0||n===steps[i])trace.push(sample());
   }
   const end=trace.at(-1);
   results.push(end);
   for(const [id,range] of Object.entries(p.expect??{})){
    requireThat(Object.hasOwn(end.values,id)&&Array.isArray(range)&&range.length===2&&range.every(Number.isFinite)&&range[0]<=range[1],'scenario-expect',{id});
    const actual=end.values[id];
    if(actual<range[0]||actual>range[1])issues.push({code:'outside-range',phase:i,time:end.time,id,range,actual});
   }
  }
  return {passed:!issues.length,issues,gearIterations:scenario.gearIterations,phases:results,trace,collisions,hulls,remaining:4096-hulls,cache:stats};
 }finally{world.dispose();}
}
