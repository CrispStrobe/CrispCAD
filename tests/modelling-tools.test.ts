// SPDX-License-Identifier: BSD-3-Clause
// What the modelling tools run on the exact kernel: the tool's own command on a copy and on the model,
// settings kept through a change, features above a changed or removed one, and the typed value.
import {describe,expect,it} from 'vitest';
import {createInThreadExactHost} from '@brickwright/cad-exact';
import {createCadSession,createCommandRunner,editExactFeatureWithKernel,parseExactFeatureCommand,removeExactFeatureWithKernel,runExactFeatureCommand,staleExactFeatures} from '@brickwright/cad-core';
import type {CadSession,ExactCommandHost} from '@brickwright/cad-core';
import {createEditorSession} from '@brickwright/cad-editor';
import {readBodyParts} from '../packages/editor/dist/body-parts.js';
import {sizeFailure} from '../packages/editor/dist/exact-feature-tools.js';
import {asModelBodies,createResultCache,readToolValue} from '../packages/editor/dist/tool-session.js';

const kernel=createInThreadExactHost(),signal=new AbortController().signal;
const block=()=>{const session=createEditorSession();return {session,id:session.add({kind:'box',size:[40,30,20]},{name:'Block',transform:{position:[0,0,10],rotation:[0,0,0],scale:[1,1,1]}})};};
const run=(session:CadSession,name:string,tail:string)=>runExactFeatureCommand(session,kernel,parseExactFeatureCommand(session,name,tail));
const volume=async(session:CadSession)=>{const result=await kernel.run({operation:'measure',document:session.state.document,bodies:[session.state.document.roots[0]]});return result.operation==='measure'?result.bodies[0].volume:NaN;};

describe('modelling tools',()=>{
 it('computes a result once for showing and applying it',async()=>{
  const {session,id}=block();let runs=0;
  const host:ExactCommandHost=createResultCache({run:(request,stop)=>{runs++;return kernel.run(request,stop);}});
  const command=(target:CadSession)=>runExactFeatureCommand(target,host,{operation:'fillet',settings:{operation:'fillet',size:3,edges:'all'},bodies:[id],invocation:''},{signal});
  const copy=createCadSession(session.state.document,{kernels:session.kernels});await command(copy);await command(session);
  expect(runs).toBe(1);expect(session.state.document.roots).toHaveLength(1);
  // The copy's new body stands for the model's body on the screen.
  const before=block().session.state.document,shown=asModelBodies({bodies:[{id:copy.state.document.roots[0]}]} as never,copy.state.document,{...before,roots:[id],nodes:{[id]:before.nodes[before.roots[0]]}} as never);
  expect(shown.bodies[0].id).toBe(id);
 },120_000);

 it('changes a feature under another one in one step, and removes it again',async()=>{
  const {session,id}=block();
  await run(session,'chamfer',`3 ${id} --face -z`);const bevel=session.state.document.roots[0];
  await run(session,'fillet',`2 ${bevel} --face +z`);const round=session.state.document.roots[0];
  const history=session.history.past.length,plain=await volume(session);
  await editExactFeatureWithKernel(session,kernel,bevel,{operation:'chamfer',size:5,edges:{faceNormal:[0,0,-1],outermost:true}});
  expect(session.history.past.length).toBe(history+1);expect(staleExactFeatures(session.state.document)).toEqual([]);
  expect(await volume(session)).toBeLessThan(plain);
  session.undo();expect(await volume(session)).toBeCloseTo(plain,6);session.redo();
  await removeExactFeatureWithKernel(session,kernel,bevel);
  expect(session.state.document.nodes[bevel]).toBeUndefined();expect(session.state.document.roots).toEqual([round]);expect(staleExactFeatures(session.state.document)).toEqual([]);
  const reference=block();await run(reference.session,'fillet',`2 ${reference.id} --face +z`);
  expect(await volume(session)).toBeCloseTo(await volume(reference.session),6);
 },180_000);

 it('leaves the body where the removed feature was moved to',async()=>{
  const {session,id}=block();await run(session,'shell',`2 ${id} --open +z`);
  session.transform([{id:session.state.document.roots[0],transform:{position:[10,20,30],rotation:[0,0,90],scale:[1,1,1]}}]);
  const listed=async()=>{const parts=await readBodyParts(kernel,session.state.document,session.state.document.roots[0]),p=parts.edges.flatMap(edge=>edge.points);return [0,1,2].flatMap(i=>[Math.min(...p.map(v=>v[i])),Math.max(...p.map(v=>v[i]))]);};
  const before=await listed();await removeExactFeatureWithKernel(session,kernel,session.state.document.roots[0]);
  expect(session.state.document.roots).toEqual([id]);(await listed()).forEach((v,i)=>expect(v).toBeCloseTo(before[i],6));
  session.undo();expect(session.state.document.nodes[session.state.document.roots[0]].kind).toBe('exact-feature');
 },120_000);

 it('removes a feature by command, named or selected, in the terminal, MCP and scripts alike',async()=>{
  const {session,id}=block();await run(session,'fillet',`2 ${id} --face +z`);
  const runner=createCommandRunner(session,{exact:kernel}),name=session.state.document.nodes[session.state.document.roots[0]].name;
  await expect(runner.runAsync('remove-feature Block')).rejects.toThrow('Name one exact feature');
  const done=await runner.runAsync(`remove-feature "${name}"`);
  expect(done).toMatchObject({command:'remove-feature',edited:true});expect(done.output).toContain('is as it was before');expect(session.state.document.roots).toEqual([id]);
 },120_000);

 it('says in plain words that a size does not fit, with the limit the kernel names',async()=>{
  const {session,id}=block();
  const error=await run(session,'fillet',`25 ${id} --face +z`).then(()=>undefined,e=>e);
  expect(sizeFailure(error,25,'fillet')).toMatchObject({message:'A radius of 25 mm does not fit at these edges.',smaller:true,limit:20,detail:expect.stringMatching(/^fillet: the radius is too large/)});
  expect(sizeFailure(new Error('No kernel'),1,'fillet')).toEqual({message:'No kernel',smaller:false});
 },120_000);

 it('reads numbers, formulas and parameters',()=>{
  const {session}=block(),doc=session.state.document;
  expect(readToolValue('2,5',doc,'mm',.01,100)).toBe(2.5);expect(readToolValue(' 3 ',doc,'mm',.01,100)).toBe(3);expect(readToolValue('2*3 mm',doc,'mm',.01,100)).toBe('2*3 mm');
  for(const bad of ['','abc','0','101'])expect(()=>readToolValue(bad,doc,'mm',.01,100),bad).toThrow();
 });
});
