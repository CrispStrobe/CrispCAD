// SPDX-License-Identifier: BSD-3-Clause
import {beforeAll,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {createGeometryKernel,type GeometryKernel} from '@brickwright/cad-geometry';
import {reviewAssembly} from '../apps/cli/assembly-script.mjs';
import {simulationRunner} from '../apps/cli/scenarios.mjs';
import {motionPlot} from '../apps/cli/motion-plot.mjs';

let kernel:GeometryKernel;
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});});
function rig(kind='hinge',spring?:{stiffness:number;damping:number}){
 const {doc,geometry}=reviewAssembly(kernel,{
  parts:{base:{shape:'box(5,5,5)',static:true},beam:{shape:'box(100,10,10)',at:[50,0,10]}},
  joints:{shaft:{kind,a:'base',b:'beam',axis:[0,0,1],at:[0,0,10],port:'A',spring}},
  simulation:{gravity:[0,0,0],ground:false,selfCollisions:false},
 });
 return simulationRunner(kernel,doc,geometry);
}
const tip={body:'beam',forceN:[0,-.2,0],localPoint:[50,0,0]};
const weight={body:'beam',forceN:[0,0,-2]};
const hold={shaft:{speed:0,effort:5}};

it('closes the angle loop every substep, carries it across phases and coasts on release',async()=>{
 const scenario={phases:[
  {seconds:.15,motors:{A:{angle:15,effort:.5}}},
  {seconds:.35,settle:{shaft:{range:[14.9,15.1],by:.3}}},
  {seconds:.05,motors:{shaft:'coast'}},
 ]};
 const r=await rig()(scenario,{traceEvery:100});
 expect(r.issues).toEqual([]);
 expect(r.phases[1].values.shaft).toBeCloseTo(15,1);
 expect(r.phases[1].settling[0].settledAfter).toBeGreaterThan(.1);
 expect(r.phases[1].actuators.shaft.finalError).toBeCloseTo(0,1);
 expect(r.phases[2].actuators).toEqual({});
 expect(r.phases[2].targets).toBeUndefined();
});

it('tracks an unwrapped target through 180 degrees and can stop a smooth move',async()=>{
 const run=rig();
 const r=await run({phases:[{seconds:1.35,motors:{A:{angle:210,effort:.5}}}]});
 expect(r.phases[0].values.shaft).toBeCloseTo(210,1);
 const phases=[{seconds:.1,motors:{A:{angle:20,effort:.5,moveSeconds:.4}}},{seconds:.1},{seconds:.1,motors:{shaft:'stop'}}];
 const stop=await run({phases});
 expect(stop.phases[0].targets.shaft).toBeCloseTo(2.0703125);
 expect(stop.phases[1].targets.shaft).toBeCloseTo(10);
 expect(stop.phases[2].targets).toBeUndefined();
 expect(stop.phases[2].actuators.shaft.limit).toBeCloseTo(.5);
});

it('measures a known moment at an offset, follows the material point and checks signed work',async()=>{
 const run=rig();
 const t=await run({jointIterations:120,phases:[
  {seconds:.1,motors:hold,forces:[tip]},
  {seconds:.5,motors:{A:{angle:90,effort:.5}}},
  {seconds:.15,forces:[tip]},
 ]});
 expect(t.issues).toEqual([]);
 expect(t.phases[0].actuators.shaft.rms).toBeCloseTo(.02,4);
 // The same downward force passes near the axis after a quarter turn.
 expect(t.phases[2].actuators.shaft.rms).toBeLessThan(.001);
 const slide=await rig('slider')({phases:[
  {seconds:.25,motors:{A:{speed:40,effort:10}},forces:[weight]},
  {seconds:.25,motors:{A:{speed:-40,effort:10}},forces:[weight]},
 ]});
 expect(slide.phases[0].actuators.shaft.unit).toBe('N');
 expect(slide.phases[0].actuators.shaft.deliveredJ).toBeCloseTo(.02,3);
 expect(slide.phases[1].actuators.shaft.absorbedJ).toBeCloseTo(.02,3);
});

it('accounts for a saturated hold even with sparse traces and clears loads at phase changes',async()=>{
 const run=rig('slider');
 const normal=await run({phases:[{seconds:.05,motors:hold,forces:[weight]},{seconds:.05}]});
 expect(normal.phases[0].actuators.shaft.rms).toBeCloseTo(2,2);
 expect(normal.phases[1].actuators.shaft.rms).toBeLessThan(.01);
 const r=await run({phases:[{seconds:.03,motors:{A:{distance:0,effort:1}},forces:[weight],
  effortLimits:{shaft:{peak:.9,rms:.8,atLimitSeconds:0}},settle:{shaft:{range:[-.01,.01],by:.02}}}]},{traceEvery:100});
 expect(r.trace).toHaveLength(2);
 expect(r.phases[0].actuators.shaft.atLimitSeconds).toBe(.03);
 expect(r.issues.map((i:{code:string})=>i.code)).toEqual(['motor-effort','motor-effort','motor-effort','late-settling']);
 expect(r.phases[0].settling[0].settledAfter).toBeNull();
});

it('preserves the static force law of passive springs under sustained load',async()=>{
 const linear=await rig('slider',{stiffness:1000,damping:5})({phases:[
  {seconds:.5,forces:[weight]},{seconds:.5},
 ]});
 expect(linear.phases[0].values.shaft).toBeCloseTo(-2,2);
 expect(linear.phases[1].values.shaft).toBeCloseTo(0,2);
 const angular=await rig('hinge',{stiffness:.1,damping:.002})({phases:[{seconds:.6,forces:[tip]}]});
 const a=angular.phases[0].values.shaft*Math.PI/180;
 expect(.1*a).toBeCloseTo(-.02*Math.cos(a),4);
});

it('restores passive stiffness without the drive cap after coasting',async()=>{
 const slider=await rig('slider',{stiffness:1000,damping:5})({phases:[
  {seconds:.05,motors:{A:{speed:0,effort:.1}}},
  {seconds:.5,motors:{A:'coast'},forces:[weight]},
 ]});
 expect(slider.phases[1].values.shaft).toBeCloseTo(-2,2);
 const hinge=await rig('hinge',{stiffness:.1,damping:.002})({phases:[
  {seconds:.05,motors:{A:{speed:0,effort:.001}}},
  {seconds:.6,motors:{A:'coast'},forces:[tip]},
  {seconds:.1,motors:{A:{speed:0,effort:.001}},forces:[tip]},
 ]});
 const a=hinge.phases[1].values.shaft*Math.PI/180;
 expect(.1*a).toBeCloseTo(-.02*Math.cos(a),4);
 expect(hinge.phases[2].actuators.shaft.peak).toBeCloseTo(.001,5);
});

it('detects native velocity clipping risk and rejects overflowing iteration overrides',async()=>{
 const run=rig();
 const clipped=await run({phases:[{seconds:.015,motors:hold,forces:[{...tip,forceN:[0,-2,0]}]}]});
 expect(clipped.issues).toMatchObject([{code:'force-velocity-limit',body:'beam',phase:0}]);
 expect(clipped.issues[0].angular).toBeGreaterThan(1);
 for(const key of ['gearIterations','jointIterations']){
  await expect(run({[key]:256,phases:[{seconds:.01}]})).rejects.toThrow(key);
 }
});

it('plots measured effort at solver resolution and reports settling after the last excursion',async()=>{
 const samples:unknown[]=[];
 const scenario={phases:[{seconds:.6,motors:{A:{distance:10,effort:4,moveSeconds:.1}},
  settle:{shaft:{range:[9.8,10.2],by:.1}}}]};
 const r=await rig('slider')(scenario,{traceEvery:100,onSample:(p:unknown)=>samples.push(p)});
 expect(r.issues).toMatchObject([{code:'late-settling',id:'shaft'}]);
 expect(r.phases[0].settling[0].settledAfter).toBeGreaterThan(.1);
 const svg=motionPlot('test',scenario,r,samples);
 expect(svg).toContain('shaft · N');
 expect(svg).toContain('stroke-dasharray="6 4"');
 expect([...svg.matchAll(/polyline points="([^"]+)/g)].at(-1)?.[1].split(' ')).toHaveLength(240);
});

it('rejects invalid loads, targets, effort checks and ambiguous commands before solving',async()=>{
 const run=rig();
 for(const entry of [{body:'missing'},{body:'base'},{point:[0,0,0]},{forceN:[1,2]},{units:'lb'}]){
  await expect(run({phases:[{seconds:.1,forces:[{...tip,...entry}]}]})).rejects.toThrow('scenario-force');
 }
 for(const cmd of [{angle:10,speed:5},{angle:370},{distance:2},{speed:4,moveSeconds:.1},{angle:1,acceleration:5}]){
  await expect(run({phases:[{seconds:.1,motors:{A:{...cmd,effort:1}}}]})).rejects.toThrow(/scenario-/);
 }
 await expect(run({phases:[{seconds:.1,effortLimits:{shaft:{peak:1}}}]})).rejects.toThrow('scenario-effort-limit');
 await expect(run({phases:[{seconds:.1,settle:{shaft:{range:[0,10],by:.2}}}]})).rejects.toThrow('scenario-settle');
});

it('uses the actual time step for clipping, force, mechanical work and time at the motor limit',async()=>{
 const run=rig('slider');
 for(const solverHz of [200,400,800,1600]){
  const r=await run({solverHz,phases:[
   {seconds:.25,motors:{A:{speed:40,effort:10}},forces:[weight]},
   {seconds:.03,motors:{A:{speed:0,effort:1}},forces:[weight]},
  ]});
  expect(r.motion.samples).toBe(1+Math.round(solverHz*.28));
  expect(r.phases[0].actuators.shaft.deliveredJ).toBeCloseTo(.02,3);
  expect(r.phases[1].actuators.shaft.atLimitSeconds).toBe(.03);
  expect(r.phases[1].actuators.shaft.rms).toBeCloseTo(1,4);
 }
 const lever=await rig()({solverHz:800,phases:[{seconds:.02,motors:hold,forces:[{...tip,forceN:[0,-2,0]}]}]});
 expect(lever.issues).toEqual([]);
 expect(lever.phases[0].loadVelocityRatios[0].angular).toBeCloseTo(.3,2);
 expect(lever.phases[0].actuators.shaft.rms).toBeCloseTo(.2,3);
});

it('checks each shared reading and phase effort even when the JSON trace omits the largest discrepancy',async()=>{
 const run=rig('slider'),samples:unknown[]=[];
 const scenario={solverHz:400,probes:{end:{body:'beam',axis:'z'}},
  convergence:{travel:{end:.001},peak:{shaft:.001},rms:{shaft:.001}},
  phases:[{seconds:.1,motors:{A:{distance:10,effort:10}}},{seconds:.9},{seconds:.01,motors:{A:'coast'}}]};
 const r=await run(scenario,{onSample:(s:unknown)=>samples.push(s),traceEvery:1000});
 expect(r.trace).toHaveLength(4);
 expect(r.passed).toBe(false);
 expect(r.convergence).toMatchObject({solverHz:800,compared:405,reference:{passed:true,motion:{samples:809}}});
 const diff=r.convergence.channels[0];
 expect(diff.unit).toBe('mm');
 expect(diff.delta).toBeGreaterThan(.001);
 expect(diff.time).toBeGreaterThan(0);
 expect(diff.time).toBeLessThan(.1);
 expect(r.convergence.efforts).toHaveLength(4);
 expect(r.convergence.efforts[0]).toMatchObject({metric:'peak',time:r.phases[0].actuators.shaft.peakTime,
  refinedTime:r.convergence.reference.phases[0].actuators.shaft.peakTime});
 expect(r.issues).toEqual(expect.arrayContaining([
  expect.objectContaining({code:'step-sensitivity',metric:'travel',id:'end'}),
  expect.objectContaining({code:'step-sensitivity',metric:'peak',phase:0,unit:'N'}),
 ]));
 const svg=motionPlot('delta',scenario,r,samples);
 expect(svg).toContain('Compared with 800 Hz');
 expect(svg).toContain('max Δ');
 expect(svg).toContain('Δ Peak');
});

it('keeps command ramps and settlement times in seconds across rates',async()=>{
 const run=rig('slider');
 const scenario={solverHz:800,convergence:{travel:{shaft:.1},rms:{shaft:.05}},
  phases:[{seconds:.05,motors:{A:{speed:40,acceleration:400,effort:5}}},
   {seconds:.05},{seconds:.75,motors:{A:{distance:6,moveSeconds:.2,effort:5}},
    settle:{shaft:{range:[5.95,6.05],by:.6}}}]};
 const r=await run(scenario);
 expect(r.issues).toEqual([]);
 for(const result of [r,r.convergence.reference]){
  expect(result.phases[0].commandedSpeeds.shaft).toBe(20);
  expect(result.phases[1].commandedSpeeds.shaft).toBe(40);
  expect(result.phases[2].settling[0].settledAfter).toBeGreaterThan(.3);
  expect(result.phases[2].settling[0].settledAfter).toBeLessThan(.6);
 }
});

it('integrates linear force ramps including fractional end ticks and release',async()=>{
 const run=rig('slider');
 for(const solverHz of [200,400,800]){
  const r=await run({solverHz,phases:[
   {seconds:.02,motors:hold,forces:[{...weight,fromN:[0,0,0],rampSeconds:.012}]},
   {seconds:.02,forces:[{...weight,forceN:[0,0,0],fromN:weight.forceN,rampSeconds:.012}]},
  ]},{traceEvery:1});
  const force=r.trace.slice(1).map((p:{efforts:{shaft:number}})=>p.efforts.shaft);
  const sum=(values:number[])=>values.reduce((a,b)=>a+b,0)/solverHz;
  expect(sum(force.slice(0,solverHz*.02))).toBeCloseTo(.028,5);
  expect(sum(force.slice(solverHz*.02))).toBeCloseTo(.012,5);
  // The held motor reaction includes small solver errors. Check the exact
  // command separately from the integrated reaction above.
  const applied=r.trace.slice(1).map((p:{appliedForcesN:number[][]})=>-p.appliedForcesN[0][2]);
  expect(applied[0]).toBeCloseTo(1/(solverHz*.012),10);
  expect(applied.at(-1)).toBeCloseTo(0,10);
  expect(sum(applied.slice(0,solverHz*.02))).toBeCloseTo(.028,10);
  expect(sum(applied.slice(solverHz*.02))).toBeCloseTo(.012,10);
 }
 for(const fields of [{fromN:[0,0,0]},{rampSeconds:.01},{fromN:[0,0],rampSeconds:.01},
  {fromN:[0,0,0],rampSeconds:.1},{fromN:[0,0,0],rampSeconds:.0001}]){
  await expect(run({phases:[{seconds:.02,forces:[{...weight,...fields}]}]})).rejects.toThrow('scenario-force-ramp');
 }
});

it('integrates a speed ramp through a phase boundary and its partial final step',async()=>{
 const run=rig('slider');
 for(const solverHz of [200,400,800]){
  const r=await run({solverHz,phases:[{seconds:.01,motors:{A:{speed:25,effort:5,acceleration:1000}}},{seconds:.09}]});
  expect(r.phases[0].commandedSpeeds.shaft).toBe(10);
  expect(r.phases[0].values.shaft).toBeCloseTo(.05,3);
  expect(r.phases[1].values.shaft).toBeCloseTo(25*(.1-.025/2),3);
 }
 const partial=await run({phases:[{seconds:.1,motors:{A:{speed:23,effort:5,acceleration:1000}}}]});
 expect(partial.phases[0].values.shaft).toBeCloseTo(23*(.1-.023/2),3);
});

it('keeps the smooth servo travel consistent across rates without changing target timestamps',async()=>{
 const scenario={solverHz:400,convergence:{travel:{shaft:.002}},phases:[
  {seconds:.175,motors:{A:{distance:24,moveSeconds:.35,effort:5}}},{seconds:.575},
 ]};
 const r=await rig('slider')(scenario);
 expect(r.issues).toEqual([]);
 expect(r.phases[0].targets.shaft).toBeCloseTo(12,6);
 expect(r.phases[1].targets.shaft).toBe(24);
 expect(r.convergence.channels[0].delta).toBeLessThan(.002);
});

it('compares measured rotation with the swept tip and catches an error absent at both trace endpoints',async()=>{
 const run=rig(),samples:unknown[]=[];
 const scenario={solverHz:400,jointIterations:120,probes:{
  tipX:{body:'beam',axis:'x',localPoint:[50,0,0]},tipY:{body:'beam',axis:'y',point:[100,0,10]},
 },relations:{
  tipX:{expression:'10 cm * cos(shaft)',tolerance:.03},
  tipY:{expression:'99 mm * sin(shaft)',tolerance:.1},
 },phases:[{seconds:.5,motors:{A:{speed:360,effort:1}}}]};
 const r=await run(scenario,{traceEvery:1000,onSample:(p:unknown)=>samples.push(p)});
 expect(r.trace).toHaveLength(2);
 for(const p of r.trace)expect(Math.abs(p.residuals.tipY)).toBeLessThan(.1);
 expect(r.issues).toMatchObject([{code:'motion-relation',id:'tipY',unit:'mm',phase:0}]);
 expect(r.issues[0].time).toBeCloseTo(.25,2);
 expect(r.issues[0].peak).toBeCloseTo(1,1);
 expect(r.motion.relations[0].peak).toBeLessThan(.03);
 const svg=motionPlot('travel',scenario,r,samples);
 expect(svg).toContain('Error · tipY');
 expect(svg).toContain('Tolerance ±0.1 mm');
});

it('validates relation units, unselected branches, input names and local coordinates',async()=>{
 const run=rig();
 const probes={tip:{body:'beam',axis:'y',localPoint:[50,0,0]}};
 const phases=[{seconds:.01}];
 for(const [expression,code] of [
  ['shaft','unit'],['1','unit'],['true','unit'],['shaft + 1 mm','expression'],
  ['true ? 0 mm : missing','input'],['tip','input'],['sqrt(-1) * 1 mm','expression'],
  ['sumRange(k,0,1,1,k)*1 mm',''],
 ]){
  await expect(run({probes,phases,relations:{tip:{expression,tolerance:.1}}})).rejects.toThrow('scenario-relation'+(code?'-'+code:''));
 }
 await expect(run({probes,phases,relations:{tip:{expression:'1 mm',tolerance:-1}}})).rejects.toThrow('scenario-relation');
 await expect(run({probes:{tip:{...probes.tip,point:[0,0,0]}},phases})).rejects.toThrow('scenario-probe');
});

it('matches signed motor impulses over the same interval across reversals, holds and coasting',async()=>{
 const run=rig('slider');
 const phases=[
  {seconds:.01},{seconds:.05,motors:{A:{distance:-10,effort:5}}},
  {seconds:.05},{seconds:.05,motors:{A:{distance:10,effort:5}}},
  {seconds:.01,motors:{A:'coast'}},{seconds:.01,motors:{A:'stop'}},
 ];
 const samples:{efforts:{shaft:number}}[]=[];
 const scenario={phases,convergence:{effort:{shaft:0}}};
 const r=await run(scenario,{onSample:(s:typeof samples[number])=>samples.push(s),traceEvery:100});
 const fine=await run({phases,solverHz:400},{traceEvery:1});
 expect(r.trace).toHaveLength(7);
 expect(r.convergence.efforts.map((c:{phase:number})=>c.phase)).toEqual([1,2,3,5]);
 expect(r.issues).toContainEqual(expect.objectContaining({code:'step-sensitivity',metric:'effort',unit:'N'}));
 for(const check of r.convergence.efforts){
  const first=Math.round(r.phases[check.phase-1].time*200)+1;
  const last=Math.round(r.phases[check.phase].time*200);
  let largest=-1;
  for(let n=first;n<=last;n++){
   const value=samples[n].efforts.shaft;
   const refinedSteps=[fine.trace[n*2-1].efforts.shaft,fine.trace[n*2].efforts.shaft];
   const refined=(refinedSteps[0]+refinedSteps[1])/2;
   largest=Math.max(largest,Math.abs(value-refined));
   if(n/200===check.time)expect(check).toMatchObject({from:(n-1)/200,value,refinedSteps,refined});
  }
  expect(check.time*200).toBeGreaterThanOrEqual(first);
  expect(check.time*200).toBeLessThanOrEqual(last);
  expect(check.delta).toBe(largest);
 }
 const svg=motionPlot('effort',scenario,r,samples);
 expect(svg).toContain('Step Δ');
 expect(svg).toContain('400 Hz mean');
 await expect(run({phases,convergence:{effort:{A:1}}})).rejects.toThrow('scenario-convergence');
});

it('transfers gravity over fractional steps, restores full load and leaves later worlds unchanged',async()=>{
 const {doc,geometry}=reviewAssembly(kernel,{
  parts:{base:{shape:'box(5,5,5)',static:true},beam:{shape:'box(10,10,10)',at:[0,0,10]}},
  joints:{shaft:{kind:'slider',a:'base',b:'beam',axis:[0,0,1],at:[0,0,10],port:'A'}},
  simulation:{gravity:[0,0,-10],ground:false,selfCollisions:false},
 });
 const run=simulationRunner(kernel,doc,geometry);
 const phases=[{seconds:.02,motors:hold,forces:[{...weight,forceN:[0,0,0]}]},{seconds:.02}];
 const baseline=await run({phases},{traceEvery:1});
 const full=baseline.phases[0].actuators.shaft.rms;
 expect(full).toBeGreaterThan(.005);
 for(const gravityRampSeconds of [.012,.02]){
  const r=await run({phases,gravityRampSeconds,convergence:{effort:{shaft:1e-6}}},{traceEvery:1});
  expect(r.issues).toEqual([]);
  expect(motionPlot('transfer',{phases,gravityRampSeconds},r,r.trace)).toContain('Gravity ramp '+gravityRampSeconds+' s');
  expect(r.trace[0].gravityScale).toBe(0);
  expect(r.trace[1].gravityScale).toBeCloseTo(.0025/gravityRampSeconds,10);
  expect(r.trace[5].gravityScale).toBe(1);
  let impulse=0;
  for(const p of r.trace.slice(1)){
   expect(p.efforts.shaft).toBeCloseTo(full*p.gravityScale,6);
   impulse+=p.efforts.shaft/200;
  }
  expect(impulse).toBeCloseTo(full*(.04-gravityRampSeconds/2),8);
  expect(r.phases[0].loadVelocityRatios[0].linear/baseline.phases[0].loadVelocityRatios[0].linear)
   .toBeCloseTo(r.trace[4].gravityScale,5);
 }
 const repeat=await run({phases},{traceEvery:1});
 expect(repeat.trace).toEqual(baseline.trace);
 for(const gravityRampSeconds of [0,.001,.025,null,'0.02',Infinity]){
  await expect(run({phases,gravityRampSeconds})).rejects.toThrow('scenario-gravity-ramp');
 }
});
