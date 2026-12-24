// SPDX-License-Identifier: BSD-3-Clause
import {describe,expect,it} from 'vitest';
import {bodySteps,changeStepWithKernel,checkDocument,createCadSession,createCommandRunner,documentAtStep,moveBodyStep,parseStepChange,stepChain,stepMarks,stepReach} from '@brickwright/cad-core';
import type {ExactCommandHost} from '@brickwright/cad-core';
import {EXACT_LIMITS_DESKTOP,createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import {createGeometryKernel} from '@brickwright/cad-geometry';

const backend=await createExactBackend(),mesh=await createGeometryKernel(),host:ExactCommandHost={run:async request=>runExactRequest(backend,request as never,0,{limits:EXACT_LIMITS_DESKTOP}) as never};
const volume=(session:ReturnType<typeof createCadSession>)=>backend.measure(session.state.document,[session.state.document.roots[0]]).bodies[0].volume;
/** A box, repeated, mirrored; placed and coloured; and a second body. */
function chain(){
 const session=createCadSession(),box=session.add({kind:'box',size:[10,10,10]},{name:'Block',color:'#ff0000'}),other=session.add({kind:'box',size:[5,5,5]},{name:'Other',transform:{position:[80,0,0],rotation:[0,0,0],scale:[1,1,1]}});
 const pattern=session.patternBody(box,{axis:'X',count:2,mode:'linear',spacing:15}),mirror=session.mirrorBody(pattern,{plane:'XY',offset:0});
 return {session,box,other,pattern,mirror};
}
describe('moving the steps of a body',()=>{
 it('knows the steps and how far each can be moved',()=>{
  const {session,box,other,pattern,mirror}=chain(),doc=session.state.document;
  expect(stepChain(doc,pattern)).toEqual([box,pattern,mirror]);
  expect(stepReach(doc,box)).toBeUndefined();expect(stepReach(doc,pattern)).toEqual({from:1,first:1,last:2});
  expect(stepMarks(doc,mirror).map(mark=>[mark.kind,mark.free])).toEqual([['box',false],['pattern',true],['mirror',true]]);
  expect(stepMarks(doc,other)).toEqual([]);expect(stepMarks(doc,pattern)).toEqual([]);
  const joined=session.combine('union',[mirror,other]) as unknown as string,after=session.state.document,root=after.roots[0];void joined;
  const top=session.mirrorBody(root,{plane:'YZ',offset:0}),marks=stepMarks(session.state.document,top);
  expect(marks.map(mark=>mark.kind)).toEqual(['box','pattern','mirror','union','mirror']);
  expect(stepReach(session.state.document,top)).toEqual({from:4,first:4,last:4});
  expect(()=>session.moveFeatureStep(top,2)).toThrow(/multi-input/);expect(()=>session.moveFeatureStep(pattern,3)).toThrow(/multi-input/);
 });
 it('leaves the body where it is, with its colour, joint, mate partners and copies',()=>{
  const {session,other,pattern,mirror}=chain();
  session.transform([{id:mirror,transform:{position:[0,40,0],rotation:[0,0,90],scale:[1,1,1]}}]);session.update(mirror,{color:'#00ff00',name:'Bracket'});
  session.addJoint('fixed',mirror,other,[0,40,0],[0,0,1]);session.addInstances(mirror,[{position:[0,0,60],rotation:[0,0,0]}]);
  const seen=()=>mesh.evaluate(session.state.document).bodies.map(body=>[body.color,body.bounds.min.map(v=>Math.round(v*1000)/1000),body.bounds.max.map(v=>Math.round(v*1000)/1000)]);
  const before=seen(),saved=JSON.stringify(session.state.document);
  session.moveFeatureStep(mirror,1);const doc=session.state.document;
  expect(seen()).toEqual(before);expect(doc.roots[0]).toBe(pattern);expect(doc.nodes[pattern].name).toBe('Bracket');expect(doc.joints![0].bodyA).toBe(pattern);
  expect(Object.values(doc.nodes).find(node=>node.kind==='instance')).toMatchObject({source:pattern});
  expect(()=>checkDocument(doc)).not.toThrow();
  session.undo();expect(JSON.stringify(session.state.document)).toBe(saved);
 });
 it('keeps numbers bound to the place of the body on the body',()=>{
  const {session,pattern,mirror}=chain();
  const set=(expression:string,nodeId:string)=>session.setParametric({version:1,parameters:{shift:{expression,unit:'mm'}},bindings:[{nodeId,property:'positionY',expression:'shift'}]});
  set('25',mirror);session.moveFeatureStep(mirror,1);
  expect(session.state.document.parametric!.bindings).toEqual([expect.objectContaining({nodeId:pattern,property:'positionY'})]);
  set('35',pattern);expect(mesh.evaluate(session.state.document).bodies[0].bounds.min[1]).toBeCloseTo(30,3);
 });
 it('moves across several steps at once and back',()=>{
  const {session,box,pattern,mirror}=chain(),last=session.mirrorBody(mirror,{plane:'XZ',offset:20});
  session.moveFeatureStep(last,1);expect(bodySteps(session.state.document,session.state.document.roots[0]).map(step=>step.id)).toEqual([box,last,pattern,mirror]);
  session.moveFeatureStep(last,3);expect(session.state.document.roots[0]).toBe(last);expect(stepChain(session.state.document,box)).toEqual([box,pattern,mirror,last]);
  for(const to of [3,0,4,-1,1.5])expect(()=>moveBodyStep(session.state.document,last,to)).toThrow();
  expect(()=>moveBodyStep(session.state.document,'nothing',1)).toThrow(/not found/);
 });
});
describe('looking back at a step',()=>{
 it('is a whole model of its own, whatever else holds or copies the body',()=>{
  const {session,box,other,pattern,mirror}=chain();
  session.addInstances(mirror,[{position:[0,0,60],rotation:[0,0,0]}]);session.addJoint('fixed',mirror,other,[0,0,0],[0,0,1]);
  const doc=session.state.document,saved=JSON.stringify(doc);
  for(const [step,volume] of [[box,1000],[pattern,2000],[mirror,2000]] as const){
   const seen=documentAtStep(doc,mirror,step).document;expect(()=>checkDocument(seen)).not.toThrow();expect(seen.nodes[mirror]===undefined).toBe(step!==mirror);
   const bodies=mesh.evaluate(seen).bodies;expect(bodies).toHaveLength(3);expect(bodies.filter(body=>Math.abs(body.volume-volume)<.01)).toHaveLength(2);
  }
  expect(JSON.stringify(doc)).toBe(saved);
 });
 it('leaves out the numbers of later steps',()=>{
  const {session,box,mirror}=chain();session.setParametric({version:1,parameters:{shift:{expression:'25',unit:'mm'}},bindings:[{nodeId:mirror,property:'positionY',expression:'shift'}]});
  const seen=documentAtStep(session.state.document,mirror,box).document;expect(seen.parametric!.bindings).toEqual([]);expect(()=>checkDocument(seen)).not.toThrow();
 });
});
describe('with the exact kernel',()=>{
 async function rounded(){
  const session=createCadSession(undefined,{kernels:[exactKernelIdentity]}),run=createCommandRunner(session,{exact:host});session.add({kind:'box',size:[20,20,20]},{name:'Block'});
  await run.runAsync('fillet 3 "Block"');const fillet=session.state.document.roots[0];
  const pattern=session.patternBody(fillet,{axis:'X',count:2,mode:'linear',spacing:15});return {session,run,fillet,pattern};
 }
 it('computes a rounding anew after what comes before it, in one Undo step',async()=>{
  const {session,fillet,pattern}=await rounded(),before=volume(session),saved=JSON.stringify(session.state.document);
  const done=await changeStepWithKernel(session,host,{step:fillet,to:2});
  expect(done).toMatchObject({root:fillet,invocation:`step move "${fillet}" to 3`});expect(session.state.document.roots[0]).toBe(fillet);
  // Two blocks that overlap, then rounded as one: fewer corners taken off than with each rounded by itself.
  const whole=35*20*20,now=volume(session);expect(now).toBeLessThan(whole);expect(now).toBeGreaterThan(before);
  expect((session.state.document.nodes[fillet] as {display?:unknown}).display).toBeTruthy();expect(session.state.document.nodes[pattern]).toMatchObject({kind:'pattern'});
  session.undo();expect(JSON.stringify(session.state.document)).toBe(saved);
 },60000);
 it('switches a step off and on, and what follows is computed with it',async()=>{
  const session=createCadSession(undefined,{kernels:[exactKernelIdentity]}),run=createCommandRunner(session,{exact:host});const box=session.add({kind:'box',size:[20,20,20]},{name:'Block'}),pattern=session.patternBody(box,{axis:'X',count:2,mode:'linear',spacing:15});
  await run.runAsync(`fillet 3 "${session.state.document.nodes[pattern].name}"`);const both=volume(session);
  expect((await run.runAsync(`step suppress ${pattern}`)).edited).toBe(true);const one=volume(session);expect(one).toBeLessThan(8000);expect(one).toBeGreaterThan(7000);
  await run.runAsync(`step unsuppress ${pattern}`);expect(volume(session)).toBeCloseTo(both,3);
 },60000);
 it('changes nothing when the body cannot be built that way, or no kernel is there',async()=>{
  const {session,fillet}=await rounded(),saved=JSON.stringify(session.state.document),failing:ExactCommandHost={run:async()=>{throw new Error('cannot be built');}};
  await expect(changeStepWithKernel(session,failing,{step:fillet,to:2})).rejects.toThrow('cannot be built');
  await expect(changeStepWithKernel(session,undefined,{step:fillet,to:2})).rejects.toThrow(/not available/);
  expect(JSON.stringify(session.state.document)).toBe(saved);
 },60000);
 it('reads the commands',async()=>{
  const {session,run,fillet,pattern}=await rounded();
  expect(parseStepChange(session,`move ${pattern} earlier`)).toEqual({step:pattern,to:1});expect(parseStepChange(session,`move ${fillet} to 3`)).toEqual({step:fillet,to:2});
  expect(parseStepChange(session,`suppress ${fillet}`)).toEqual({step:fillet,suppressed:true});expect(parseStepChange(session,'list')).toBeUndefined();expect(parseStepChange(session,`move ${fillet} sideways`)).toBeUndefined();
  await run.runAsync(`step move ${pattern} earlier`);expect(session.state.document.roots[0]).toBe(fillet);
  await expect(run.runAsync(`step move ${fillet} sideways`)).rejects.toThrow(/Usage/);
 },60000);
});
