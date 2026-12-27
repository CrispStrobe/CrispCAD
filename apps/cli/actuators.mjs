// SPDX-License-Identifier: BSD-3-Clause
import {localToWorldPoint} from '@brickwright/cad-core';
import {Vector3} from 'three';
import {requireThat} from './assembly-script.mjs';
import {record,motionMatrix} from './motion-review.mjs';

const vector=(v,max)=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=max);
const fields=(v,allowed)=>record(v)&&Object.keys(v).every(k=>allowed.includes(k));

export function planActuation(doc,geometry,phases,motors,solverHz){
 const solids=new Set(geometry.bodies.filter(b=>!b.hole&&!b.reference).map(b=>b.id));
 const active=new Map();
 return phases.map((p,phase)=>{
  requireThat(record(p)&&Number.isFinite(p.seconds)&&record(p.motors??{}),'scenario-phase',{phase});
  const commands=new Map();
  for(const [id,cmd] of Object.entries(p.motors??{})){
   const j=motors.get(id);
   requireThat(j&&!commands.has(j.id),'scenario-joint',{phase,id});
   commands.set(j.id,cmd);
   if(cmd==='coast'){active.delete(j.id);continue;}
   const previous=active.get(j.id);
   active.set(j.id,cmd);
   if(cmd==='stop')continue;
   const hinge=j.kind==='hinge',target=hinge?'angle':'distance';
   requireThat(fields(cmd,['speed','effort','acceleration','moveSeconds','moveFrom',target])&&Number.isFinite(cmd.effort)&&
    cmd.effort>0&&cmd.effort<=(hinge?100:10000)&&
    (Object.hasOwn(cmd,'speed')!==Object.hasOwn(cmd,target)),'scenario-motor',{phase,id});
   if(cmd.moveSeconds!==undefined)requireThat(cmd.speed===undefined&&Number.isFinite(cmd.moveSeconds)&&
    cmd.moveSeconds>=1/solverHz&&cmd.moveSeconds<=60,'scenario-move-time',{phase,id});
   if(cmd.moveFrom!==undefined)requireThat(cmd.moveSeconds!==undefined&&
    (cmd.moveFrom==='measured'||(cmd.moveFrom==='target'&&Number.isFinite(previous?.[target]))),
    'scenario-move-from',{phase,id});
   if(cmd.acceleration!==undefined)requireThat(Number.isFinite(cmd.acceleration)&&cmd.acceleration>0&&
    Number.isFinite(cmd.speed),'scenario-acceleration',{phase,id});
   if(cmd.speed!==undefined){
    requireThat(Number.isFinite(cmd.speed)&&Math.abs(cmd.speed)<=(hinge?20*180/Math.PI:1000),'scenario-speed',{phase,id});
   }else{
    const value=cmd[target],scale=hinge?180/Math.PI:1;
    requireThat(Number.isFinite(value)&&Math.abs(value)<=(hinge?360:100000)&&
     (!j.limits||value>=j.limits[0]*scale-1e-7&&value<=j.limits[1]*scale+1e-7),'scenario-target',{phase,id,value});
   }
  }
  const {forces=[],effortLimits={}}=p;
  requireThat(Array.isArray(forces)&&forces.length<=32,'scenario-forces',{phase});
  const loads=forces.map((load,index)=>{
   requireThat(fields(load,['body','forceN','point','localPoint','fromN','rampSeconds','rampProfile'])&&solids.has(load.body)&&
    doc.nodes[load.body].physics?.motion!=='static'&&vector(load.forceN,20000)&&
    !(load.point!==undefined&&load.localPoint!==undefined)&&
    (load.point===undefined||vector(load.point,1e6))&&(load.localPoint===undefined||vector(load.localPoint,1e6)),
    'scenario-force',{phase,index});
   const transform=doc.nodes[load.body].transform;
   const point=load.point??localToWorldPoint(load.localPoint??[0,0,0],transform);
   const {body,forceN,fromN,rampSeconds,rampProfile}=load;
   if(fromN===undefined&&rampSeconds===undefined&&rampProfile===undefined)return {body,point,forceN};
   requireThat((rampProfile===undefined||rampProfile==='linear'||rampProfile==='smooth')&&
    vector(fromN,20000)&&Number.isFinite(rampSeconds)&&rampSeconds>=1/solverHz&&rampSeconds<=p.seconds,
    'scenario-force-ramp',{phase,index});
   return {body,point,forceN,fromN,rampSeconds,rampProfile};
  });
  requireThat(record(effortLimits),'scenario-effort-limits',{phase});
  for(const [id,limits] of Object.entries(effortLimits)){
   requireThat(active.has(id)&&fields(limits,['peak','rms','atLimitSeconds'])&&Object.keys(limits).length&&
    Object.values(limits).every(x=>Number.isFinite(x)&&x>=0),'scenario-effort-limit',{phase,id});
  }
  return {commands,loads,effortLimits};
 });
}

function smooth(u,scale=1){
 return scale*u*u*u*(10+u*(6*u-15));
}

// Mean fraction of the starting load remaining over this tick, including
// a ramp that ends partway through it. This preserves the total impulse.
function initialWeight(seconds,tick,hz,profile){
 const end=seconds*hz;
 if(tick>=end)return 0;
 const fraction=Math.min(1,end-tick);
 if(profile!=='smooth')return fraction*(end-tick-fraction/2)/end;
 // Three-point Gauss quadrature integrates the quintic exactly and
 // avoids subtracting nearly equal antiderivatives near the endpoints.
 const mid=(end-tick-fraction/2)/end,offset=Math.sqrt(3/5)*fraction/(2*end);
 return fraction*(5*smooth(mid-offset)+8*smooth(mid)+5*smooth(mid+offset))/18;
}

function stepForce({forceN,fromN,rampSeconds,rampProfile},tick,hz){
 if(!fromN)return forceN;
 const weight=initialWeight(rampSeconds,tick,hz,rampProfile);
 return weight?forceN.map((value,i)=>value+(fromN[i]-value)*weight):forceN;
}

function moveTarget(cmd,elapsed){
 const final=cmd.angle??cmd.distance;
 if(!cmd.moveSeconds||elapsed>=cmd.moveSeconds)return final;
 const u=Math.max(0,elapsed/cmd.moveSeconds);
 return cmd.origin+smooth(u,final-cmd.origin);
}

// Targets and speed ramps persist until replaced. External forces last
// exactly one phase and act at material points carried by the body.
export function actuators(world,joints,gravityRampSeconds){
 // Integrate the proportional response over one step with a midpoint
 // target. Sending the endpoint for the whole interval leads the motion.
 const hz=world.solverHz,moveGain=-Math.expm1(-12/hz)*hz;
 const speeds=new Map(),commands=new Map();
 function drive(j,speed,effort){
  if(j.kind==='slider')world.setSliderMotor(j.id,speed,effort);
  else world.setHingeMotor(j.id,speed*Math.PI/180,effort);
 }
 return function begin(plan,phase,start){
  for(const [id,cmd] of plan.commands){
   const hinge=joints.get(id).kind==='hinge';
   if(cmd==='coast'||cmd==='stop'){
    speeds.delete(id);
    if(hinge){
     if(cmd==='coast')world.coastHingeMotor(id);
     else world.stopHingeMotor(id);
    }else world.stopSliderMotor(id,cmd==='coast'?'coast':'brake');
    if(cmd==='coast')commands.delete(id);
    else commands.set(id,{effort:world.motorLimit(id)});
   }else{
    if(cmd.moveSeconds){
     // Restart at the last commanded position, including an incomplete move.
     // Resetting to measured travel removes any remaining servo error abruptly.
     const prior=commands.get(id);
     const origin=cmd.moveFrom==='target'?moveTarget(prior,start.time-(prior.startTime??0)):start.values[id];
     commands.set(id,{...cmd,origin,startTime:start.time});
    }else commands.set(id,cmd);
    if(cmd.speed===undefined)speeds.delete(id);
    else if(cmd.acceleration===undefined||speeds.get(id)===cmd.speed){
     speeds.set(id,cmd.speed);
     drive(joints.get(id),cmd.speed,cmd.effort);
    }
   }
  }
  let previous=start.values,ticks=0,appliedForcesN;
  const targets=new Map();
  const forceChecks=new Map(plan.loads.map(load=>[load.body,{body:load.body,linear:0,angular:0}]));
  const stats=new Map();
  for(const [id,cmd] of commands){
   const hinge=joints.get(id).kind==='hinge';
   stats.set(id,{unit:hinge?'N·m':'N',limit:cmd.effort,target:cmd.angle??cmd.distance,
    ...(cmd.moveSeconds?{origin:cmd.origin,startTime:cmd.startTime}:{}),
    peak:0,peakTime:start.time,rms:0,atLimitSeconds:0,deliveredJ:0,absorbedJ:0});
  }
  let gravityScale;
  function beforeStep(){
   if(gravityRampSeconds){
    gravityScale=phase===0?1-initialWeight(gravityRampSeconds,ticks,hz):1;
    world.setGravityScale(gravityScale);
   }
   for(const [id,cmd] of commands){
    const j=joints.get(id);
    if(cmd.angle!==undefined||cmd.distance!==undefined){
     const elapsed=start.time+(ticks+1)/hz-(cmd.startTime??0);
     targets.set(id,moveTarget(cmd,elapsed));
     const target=moveTarget(cmd,elapsed-.5/hz),gain=cmd.moveSeconds?moveGain:12;
     if(j.kind==='hinge')world.setHingeServo(id,target*Math.PI/180,cmd.effort,previous[id]*Math.PI/180,gain);
     else drive(j,Math.max(-1000,Math.min(1000,gain*(target-previous[id]))),cmd.effort);
    }else if(cmd.acceleration!==undefined){
     const current=speeds.get(id)??0,delta=cmd.speed-current,change=cmd.acceleration/hz;
     const speed=Math.abs(delta)<=change?cmd.speed:current+Math.sign(delta)*change;
     // Keep the requested endpoint for the next command, but apply the
     // interval mean, including any time spent at constant speed.
     const fraction=change>0?Math.min(1,Math.abs(delta)/change):0;
     drive(j,speed+.5*(current-speed)*fraction,cmd.effort);
     speeds.set(id,speed);
    }
   }
   if(plan.loads.length)appliedForcesN=[];
   for(const load of plan.loads){
    const {body,point}=load;
    const at=new Vector3(...point).applyMatrix4(motionMatrix(world,body));
    const force=stepForce(load,ticks,hz);
    world.applyForce(body,force,at.toArray());
    appliedForcesN.push([...force]);
   }
   for(const peak of forceChecks.values()){
    const ratios=world.forceStepRatios(peak.body);
    for(const axis of ['linear','angular']){
     requireThat(Number.isFinite(ratios[axis]),'simulation-force',{phase,body:peak.body});
     if(ratios[axis]>peak[axis]){
      peak[axis]=ratios[axis];
      peak[axis+'Time']=start.time+(ticks+1)/world.solverHz;
     }
    }
   }
  }
  function afterStep(reading){
   const efforts=[];
   for(const [id,r] of stats){
    const effort=world.motorEffort(id),abs=Math.abs(effort);
    requireThat(Number.isFinite(effort),'simulation-effort',{phase,id});
    efforts.push([id,effort]);
    if(abs>r.peak||ticks===0){r.peak=abs;r.peakTime=reading.time;}
    r.rms+=effort*effort;
    if(abs>=r.limit*.999)r.atLimitSeconds++;
    const delta=reading.values[id]-previous[id];
    const work=effort*delta*(joints.get(id).kind==='hinge'?Math.PI/180:.001);
    if(work>0)r.deliveredJ+=work;
    else r.absorbedJ-=work;
   }
   ticks++;
   previous=reading.values;
   if(gravityScale!==undefined)reading.gravityScale=gravityScale;
   if(appliedForcesN)reading.appliedForcesN=appliedForcesN;
   if(targets.size)reading.targets=Object.fromEntries(targets);
   if(efforts.length)reading.efforts=Object.fromEntries(efforts);
  }
  function finish(issues){
   for(const [id,r] of stats){
    r.rms=Math.sqrt(r.rms/ticks);
    r.atLimitSeconds/=world.solverHz;
    if(r.target!==undefined)r.finalError=r.target-previous[id];
    for(const [metric,limit] of Object.entries(Object.hasOwn(plan.effortLimits,id)?plan.effortLimits[id]:{})){
     if(r[metric]>limit)issues.push({code:'motor-effort',phase,id,metric,limit,actual:r[metric]});
    }
   }
   const loadVelocityRatios=[...forceChecks.values()];
   for(const peak of loadVelocityRatios)if(peak.linear>1||peak.angular>1)issues.push({code:'force-velocity-limit',phase,...peak});
   return {commandedSpeeds:Object.fromEntries(speeds),actuators:Object.fromEntries(stats),forces:plan.loads,loadVelocityRatios};
  }
  return {beforeStep,afterStep,finish};
 };
}
