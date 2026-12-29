// SPDX-License-Identifier: BSD-3-Clause
import {readFileSync,writeFileSync} from 'node:fs';
import {basename} from 'node:path';
import {motionMatrix} from '../../apps/cli/motion-review.mjs';
import {simulationRunner} from '../../apps/cli/scenarios.mjs';
import {studio} from '../../apps/cli/studio.mjs';

// The reference part gives a loose payload or moving tip a useful context
// when a scalar probe fails. A joint or clash already supplies both IDs.
export const robotCycleParts = new Map([
 ['robot-titan-vise', ['workpiece', 'rotary-bed']],
 ['robot-cyclone-sorter', ['puck-1', 'paddle']],
 ['robot-quasar-press', ['blank', 'dial-plate']],
 ['robot-atlas-forklift', ['pallet-crate', 'forks']],
 ['robot-hermes-crane', ['crate', 'spreader']],
 ['robot-kestrel-arm', ['boom', 'turret']],
]);

function failureDetails(issue,run,solverHz,doc,scenario,context){
 const joint=doc.joints.find(j=>j.id===issue.id);
 const body=issue.body??scenario.probes?.[issue.id]?.body;
 const parts=issue.a?[issue.a,issue.b]:joint?[joint.bodyA,joint.bodyB]:
  body?[body,context.find(id=>id!==body)]:context;
 const phaseEnd=run.phases[issue.phase]?.time;
 const time=issue.time??(issue.lastOutside===undefined?undefined:
  phaseEnd-scenario.phases[issue.phase].seconds+issue.lastOutside);
 let unit=issue.unit??run.motion.units[issue.id];
 let error=issue.delta??issue.peak;
 if(Number.isFinite(issue.errorMm)){unit='mm';error=issue.errorMm;}
 if(Number.isFinite(issue.errorDeg)){unit='deg';error=issue.errorDeg;}
 if(issue.code==='motor-effort')unit=issue.metric==='atLimitSeconds'?'s':run.phases[issue.phase].actuators[issue.id].unit;
 if(issue.code==='late-settling'){unit='s';error=(issue.settledAfter??scenario.phases[issue.phase].seconds)-issue.by;}
 if(issue.code!=='late-settling'&&Number.isFinite(issue.actual)){
  if(issue.range)error=Math.max(issue.range[0]-issue.actual,issue.actual-issue.range[1],0);
  else if(Number.isFinite(issue.limit))error=issue.actual-issue.limit;
 }
 return {...issue,solverHz,parts,time,unit,error,phaseName:scenario.phases[issue.phase]?.name,poseTime:time??phaseEnd};
}

async function renderFailures(run,scenario,solverHz,doc,geometry,failures,base){
 const frames=new Map();
 for(const failure of failures){
  if(failure.solverHz!==solverHz||!Number.isFinite(failure.poseTime))continue;
  const tick=Math.round(failure.poseTime*solverHz);
  const path=base+`.${solverHz}hz-step-${tick}.png`;
  frames.set(tick,{path});
  failure.render=basename(path);
 }
 if(!frames.size)return;
 // Keep only the failing poses, with the original rate and motor commands.
 await run({...scenario,solverHz,convergence:undefined},{capture(world,step){
  const frame=frames.get(step);
  if(!frame)return;
  frame.motion=new Map(geometry.bodies.filter(b=>!b.hole&&!b.reference)
   .map(b=>[b.id,motionMatrix(world,b.id)]));
 }});
 for(const {path,motion} of frames.values()){
  if(!motion)throw new Error('Missing robot cycle failure pose for '+basename(path));
  writeFileSync(path,await studio(doc,geometry,{motion,size:550}));
 }
}

export async function reviewRobotCycle(id,kernel,doc,geometry,base){
 const scenario=JSON.parse(readFileSync(new URL(`../../examples/robot-cycles/${id}.json`,import.meta.url)));
 const context=robotCycleParts.get(id);
 if(!context.every(part=>geometry.bodies.some(b=>b.id===part))){
  throw new Error('Invalid robot cycle part IDs for '+id);
 }
 const run=simulationRunner(kernel,doc,geometry);
 const report=await run(scenario);
 const {solverHz,convergence}=report;
 const failures=report.issues.filter(i=>i.code!=='refined-run-failed')
  .map(i=>failureDetails(i,report,solverHz,doc,scenario,context));
 const rates=[solverHz];
 if(convergence){
  rates.push(convergence.solverHz);
  for(const issue of convergence.reference.issues){
   failures.push(failureDetails(issue,convergence.reference,convergence.solverHz,doc,scenario,context));
  }
 }
 if(base)for(const hz of rates)await renderFailures(run,scenario,hz,doc,geometry,failures,base);
 return {passed:report.passed,rates,failures,report};
}
