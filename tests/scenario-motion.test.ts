// SPDX-License-Identifier: BSD-3-Clause
import {beforeAll,afterAll,it,expect} from 'vitest';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {reviewAssembly} from '../apps/cli/assembly-script.mjs';
import {engineering} from '../apps/cli/engineering.mjs';
import {reviewMotion} from '../apps/cli/motion-review.mjs';
import {simulationRunner} from '../apps/cli/scenarios.mjs';

let kernel:GeometryKernel;
const dir=mkdtempSync(join(tmpdir(),'crispcad-motion-'));
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});});
afterAll(()=>rmSync(dir,{recursive:true,force:true}));

// The prismatic joint itself holds the moving part and the obstacle together.
// Internal contact is deliberately off in the solver. Mesh review must still
// see the crossing, including when both trace endpoints are clear.
const rig={
 format:'crispcad-assembly/1',title:'Slide <test> & calibration',
 parts:{stop:{shape:'box(1,3,3)',static:true,at:[5,0,0]},block:{shape:'box(1,2,2)'}},
 joints:{slide:{kind:'slider',a:'stop',b:'block',at:[0,0,0],axis:[1,0,0],port:'A'}},
 simulation:{gravity:[0,0,0],ground:false,selfCollisions:false},
};
const slide={seconds:.1,motors:{A:{speed:100,effort:10}},expect:{slide:[9.8,10.2]}};

it('finds transient overlap in a directly connected pair, with a timestamp and an independent trace rate',async()=>{
 const src=join(dir,'slide.cadcode'),plot=join(dir,'motion.svg');
 writeFileSync(src,JSON.stringify({...rig,scenarios:{cross:{phases:[slide]}}}));
 const r=await engineering(['clearance',src,'--scenario','cross','--every','1','--trace-every','100','--plot',plot]);
 expect(r).toMatchObject({passed:false,motion:{samples:21,clearance:{pairs:1,samples:21,continuous:false}}});
 expect(r.trace).toHaveLength(2);
 expect(r.issues).toHaveLength(1);
 expect(r.issues[0]).toMatchObject({code:'motion-interference',a:'stop',b:'block',phase:0});
 expect(r.issues[0].time).toBeCloseTo(.05,3);
 expect(r.issues[0].volumeMm3).toBeGreaterThan(3.9);
 const svg=readFileSync(plot,'utf8');
 expect(svg).toContain('Slide &lt;test&gt; &amp; calibration');
 expect(svg.match(/polyline points="([^"]+)/)?.[1].split(' ')).toHaveLength(21);
 expect(r.motion.peakAnchor[0].errorMm).toBeLessThan(.001);
});

it('checks extrema at solver frequency including shared phase boundaries and starts each world at rest',async()=>{
 const {doc,geometry}=reviewAssembly(kernel,rig);
 const run=simulationRunner(kernel,doc,geometry);
 const back={seconds:.1,motors:{slide:{speed:-100,effort:10}},expect:{slide:[-.2,.2]},during:{tip:[0,10.7]}};
 const scenario={phases:[slide,back],probes:{tip:{body:'block',point:[1,0,0],axis:'x'}}};
 const r=await run(scenario,{traceEvery:1});
 expect(r.motion.samples).toBe(41);
 expect(r.trace).toHaveLength(41);
 expect(r.issues).toMatchObject([{code:'motion-range',id:'tip',time:.1,phase:1}]);
 expect(r.motion.ranges[1].tip.max).toBeCloseTo(11,2);
 const second=await run({phases:[slide]});
 expect(second.trace[0].values.slide).toBeCloseTo(0);
 expect(second.passed).toBe(true);
});

it('separates axial slider travel from lateral drift and reports sub-threshold gaps',()=>{
 const {doc,geometry}=reviewAssembly(kernel,rig);
 const review=reviewMotion(kernel,doc,geometry,{phases:[{}],clearance:{gapMm:.2},maxAnchorErrorMm:.05},[1],new Map([['slide',doc.joints[0]]]));
 function world(x:number,y:number){
  return {pose:(id:string)=>({positionMm:id==='stop'?[0,0,0]:[x,y,0],quaternion:[0,0,0,1]})};
 }
 review.observe(world(0,0),0,0,0,{slide:0});
 const end=review.observe(world(3.9,.2),0,1,1,{slide:3.9});
 const issues:unknown[]=[];
 review.finish([end],issues);
 expect(issues).toMatchObject([{code:'anchor-drift',id:'slide',errorMm:.2},{code:'motion-clearance',a:'stop',b:'block'}]);
});

it('measures maximum gear phase error even when the final ratio recovers',()=>{
 const {doc,geometry}=reviewAssembly(kernel,{parts:{base:rig.parts.stop,a:{shape:'box(1,1,1)'},b:{shape:'box(2,1,1)'}},
  joints:{first:{kind:'hinge',a:'base',b:'a',mesh:{joint:'second',ratio:-2}},second:{kind:'hinge',a:'base',b:'b'}}});
 const review=reviewMotion(kernel,doc,geometry,{phases:[{}],maxGearErrorDeg:.5},[2],new Map(doc.joints.map((j:{id:string})=>[j.id,j])));
 const world={pose:()=>({positionMm:[0,0,0],quaternion:[0,0,0,1]})};
 review.observe(world,0,0,0,{first:0,second:0});
 review.observe(world,0,1,1,{first:1,second:-1});
 const end=review.observe(world,0,2,2,{first:2,second:-4});
 const issues:unknown[]=[];
 review.finish([end],issues);
 expect(issues).toMatchObject([{code:'gear-drift',time:.005,errorDeg:1}]);
});

it('rejects invalid checks, probe points, duplicate port commands and ambiguous clearance modes',async()=>{
 const {doc,geometry}=reviewAssembly(kernel,rig);
 const run=simulationRunner(kernel,doc,geometry);
 await expect(run({phases:[{...slide,during:{bogus:[0,10]}}]})).rejects.toThrow('scenario-during');
 await expect(run({phases:[slide],probes:{tip:{body:'block',axis:'z',point:[0]}}})).rejects.toThrow('scenario-probe');
 await expect(run({phases:[{...slide,motors:{...slide.motors,slide:'stop'}}]})).rejects.toThrow('scenario-joint');
 await expect(run({phases:[slide],clearance:{every:0}})).rejects.toThrow('scenario-clearance');
 await expect(engineering(['clearance','x.bcad','--scenario','run','--sweep-all'])).rejects.toThrow('unexpected-option');
});

it('carries acceleration limits across phases, resolves port aliases and brakes on stop',async()=>{
 const {doc,geometry}=reviewAssembly(kernel,rig);
 const run=simulationRunner(kernel,doc,geometry);
 const motor={speed:100,acceleration:1000,effort:10};
 const r=await run({phases:[
  {seconds:.02,motors:{A:motor}},{seconds:.02},
  {seconds:.05,motors:{slide:{...motor,speed:-50}}},
  {seconds:.01,motors:{A:'stop'}},
 ]});
 expect(r.phases.map((p:{commandedSpeeds:{slide:number}})=>p.commandedSpeeds.slide)).toEqual([20,40,-10,undefined]);
 await expect(run({phases:[{seconds:.1,motors:{A:{...motor,acceleration:-1}}}]})).rejects.toThrow('scenario-acceleration');
});

it('checks for collisions also at the intermediate instants in a refined run',async()=>{
 const {doc,geometry}=reviewAssembly(kernel,{
  ...rig,parts:{...rig.parts,stop:{...rig.parts.stop,at:[2.5,0,0]}},
 });
 const run=simulationRunner(kernel,doc,geometry);
 const samples:number[]=[],frames:number[]=[];
 const r=await run({phases:[{seconds:.005,motors:{A:{speed:1000,effort:10}}}],
  clearance:{every:1},convergence:{travel:{slide:.01}}},
  {onSample:(s:{time:number})=>samples.push(s.time),capture:(_:unknown,n:number)=>frames.push(n)});
 expect(samples).toEqual([0,.005]);
 expect(frames).toEqual([0,1]);
 expect(r.motion.clearance.samples).toBe(2);
 expect(r.passed).toBe(false);
 expect(r.issues).toMatchObject([{code:'refined-run-failed',solverHz:400}]);
 expect(r.convergence.reference.motion.clearance.samples).toBe(3);
 expect(r.convergence.reference.issues).toMatchObject([{code:'motion-interference',time:.0025}]);
});

it('honours the CLI rate override for trace, mesh timing and plots without changing phase durations',async()=>{
 const src=join(dir,'refine.cadcode'),plot=join(dir,'refine.svg');
 writeFileSync(src,JSON.stringify({...rig,scenarios:{cross:{solverHz:400,phases:[slide]}}}));
 const r=await engineering(['clearance',src,'--scenario','cross','--solver-hz','800','--every','4','--plot',plot]);
 expect(r.solverHz).toBe(800);
 expect(r.motion.samples).toBe(81);
 expect(r.motion.clearance.samples).toBe(21);
 expect(r.trace.map((p:{time:number})=>p.time)).toEqual([0,.1]);
 expect(r.issues[0].time).toBeCloseTo(.05,3);
 const svg=readFileSync(plot,'utf8');
 expect(svg).toContain('800 Hz');
 expect(svg.match(/polyline points="([^"]+)/)?.[1].split(' ')).toHaveLength(81);
 await expect(engineering(['simulate',src,'--scenario','cross','--solver-hz','500'])).rejects.toThrow('scenario-rate');
});

it('rejects invalid rate comparisons before emitting any externally visible samples',async()=>{
 const {doc,geometry}=reviewAssembly(kernel,rig);
 const run=simulationRunner(kernel,doc,geometry);
 const scenario={phases:[slide],convergence:{travel:{slide:.01}}};
 const seen:unknown[]=[],hooks={onSample:(s:unknown)=>seen.push(s)};
 for(const convergence of [{},{peak:{A:1}},{travel:{x:1}},{travel:{slide:-1}},{peak:{}},{foo:{slide:1}}]){
  await expect(run({...scenario,convergence},hooks)).rejects.toThrow('scenario-convergence');
 }
 await expect(run({...scenario,solverHz:1600},hooks)).rejects.toThrow('convergence-rate');
 await expect(run({...scenario,solverHz:800,phases:[{seconds:8}]},hooks)).rejects.toThrow('scenario-duration');
 await expect(run({...scenario,solverHz:400,phases:[{seconds:.003}]},hooks)).rejects.toThrow('scenario-duration');
 expect(seen).toEqual([]);
});
