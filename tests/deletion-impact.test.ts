// SPDX-License-Identifier: BSD-3-Clause
// P17: before a delete, name what goes with the bodies or breaks: "The rounding and 2 mates go too." The same sentence
// in the editor's question, the delete and dependents commands, and the MCP/CLI refusal; German and English.
import {afterEach,describe,expect,it} from 'vitest';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCadSession,createCommandRunner,deletionImpact,drawingSourceFor,identityTransform,setLocale,validateDocument} from '@brickwright/cad-core';
import type {CadDocument} from '@brickwright/cad-core';
import {exactKernelIdentity} from '@brickwright/cad-exact/identity';
import {createCodeHost} from '../apps/mcp/host.mjs';

afterEach(()=>{setLocale('en');});
const at=(x:number,y=0,z=0)=>({...identityTransform(),position:[x,y,z] as [number,number,number]});
/** A rounded base with two mates and a connector to a lid, and a loose knob. */
function rig(){
 const s=createCadSession(undefined,{kernels:[exactKernelIdentity]});
 const box=s.add({kind:'box',size:[40,30,10]},{name:'Box',transform:at(0)});
 const [base]=s.addExactFeatures([{source:box,settings:{operation:'fillet',size:2,edges:'all'}}]);
 s.update(base,{name:'Base'});
 const lid=s.add({kind:'box',size:[40,30,4]},{name:'Lid',transform:at(0,0,20)});
 const knob=s.add({kind:'sphere',radius:5,segments:24},{name:'Knob',transform:at(80)});
 s.addJoint('hinge',base,lid,[0,0,10],[0,0,1]);
 const doc:CadDocument={...structuredClone(s.state.document),version:Math.max(53,s.state.document.version) as CadDocument['version'],assembly:{version:1,mates:[
  {id:'m1',kind:'coincident',a:{body:base,face:`${base}:f1`},b:{body:lid,face:`${lid}:f0`}},
  {id:'m2',kind:'distance',distance:2,a:{body:base,face:`${base}:f2`},b:{body:lid,face:`${lid}:f3`}},
 ]}};
 s.dispose();
 return {doc:validateDocument(doc),base,lid,knob};
}

describe('what goes with a deleted body',()=>{
 it('names the rounding, the mates and the connector, and nothing for a loose body',()=>{
  const {doc,base,knob}=rig();
  const impact=deletionImpact(doc,[base]);
  expect(impact.bodies).toEqual([{id:base,name:'Base'}]);
  expect(impact.goes).toEqual([{kind:'rounding',count:1},{kind:'mate',count:2},{kind:'connector',count:1}]);
  expect(impact.sentence).toBe('The rounding, 2 mates and 1 connector go too.');
  expect(deletionImpact(doc,[knob]).sentence).toBe('');
  // Nothing changed in the model.
  expect(doc.roots).toContain(base);
 });
 it('says it in German too',()=>{
  const {doc,base}=rig();setLocale('de');
  expect(deletionImpact(doc,[base]).sentence).toBe('Die Rundung, 2 Verknüpfungen und 1 Verbindung gehen mit.');
 });
 it('names the parts of a combination, a hole, and one thing alone in the singular',()=>{
  const s=createCadSession();
  const a=s.add({kind:'box',size:[20,20,20]},{name:'A'}),b=s.add({kind:'box',size:[10,10,30]},{name:'B',transform:at(15)});
  const cut=s.add({kind:'cylinder',radius:2,height:40,segments:24},{name:'Cutter',transform:at(5,5)});
  s.setRole('hole',[cut]);
  s.combine('union',[a,b,cut]);
  const id=s.state.document.roots[0];
  expect(deletionImpact(s.state.document,[id]).sentence).toBe('The hole and 2 parts go too.');
  const t=createCadSession(),one=t.add({kind:'box',size:[5,5,5]},{name:'One'}),two=t.add({kind:'box',size:[5,5,5]},{name:'Two',transform:at(20)});
  t.addJoint('fixed',one,two,[10,0,0],[0,0,1]);
  expect(deletionImpact(t.state.document,[one]).sentence).toBe('1 connector goes too.');
 });
 it('names a drawing sheet that shows the body; the delete still goes through',()=>{
  const s=createCadSession();
  const id=s.addSketchExtrusion({kind:'region',id:'plate',loops:[{kind:'outline',id:'boundary',points:[[0,0],[40,0],[40,30],[0,30]]},{kind:'circle',id:'hole',center:[20,15],radius:3,segments:24}]},{name:'Plate',distance:6});
  s.saveDrawingSheet({title:'Plate sheet',source:drawingSourceFor(s.state.document,id)!,scale:'1:1',hiddenLines:true});
  const impact=deletionImpact(s.state.document,[id]);
  expect(impact.drawings).toEqual([{id:s.state.document.drawings![0].id,title:'Plate sheet'}]);
  expect(impact.sentence).toMatch(/The drawing sheet “Plate sheet” shows it and has to be fixed\./);
  s.remove([id]);expect(s.state.document.roots).toEqual([]);
 });
 it('names linked instances that stay as copies',()=>{
  const s=createCadSession();
  const part=s.add({kind:'box',size:[10,10,10]},{name:'Part'});
  s.addInstances(part,[{position:[20,0,0],rotation:[0,0,0]},{position:[40,0,0],rotation:[0,0,0]}]);
  const impact=deletionImpact(s.state.document,[part]);
  expect(impact.instances).toHaveLength(2);
  expect(impact.sentence).toBe('Its 2 linked instances stay, as independent copies.');
 });
});

describe('the commands',()=>{
 it('dependents names it without a change; delete names it in its answer; Undo brings it all back',()=>{
  const {doc}=rig(),s=createCadSession(doc),runner=createCommandRunner(s),revision=s.state.revision;
  expect(runner.run('dependents Base').output).toBe('Deleting Base: The rounding, 2 mates and 1 connector go too.');
  expect(runner.run('dependents Knob').output).toBe('Deleting Knob takes nothing else along.');
  expect(s.state.revision).toBe(revision);
  expect(runner.run('delete Base').output).toBe('Deleted Base. The rounding, 2 mates and 1 connector go too.');
  expect(s.state.document.assembly?.mates).toBeUndefined();expect(s.state.document.joints??[]).toHaveLength(0);
  s.undo();
  expect(s.state.document.assembly?.mates).toHaveLength(2);expect(s.state.document.joints).toHaveLength(1);
 });
});

describe('over MCP and the CLI',()=>{
 it('the refusal of a delete names what goes with the body',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'cad-p17-'));
  const host=await createCodeHost({project:join(folder,'project.bcad')});
  try{
   const a=await host.call('cad_create_code_object',{source:'return box(40, 30, 10);',name:'Base',expectedRevision:(await host.call('cad_get_model')).revision});
   const b=await host.call('cad_create_code_object',{source:'return move([0, 0, 20], box(40, 30, 4));',name:'Lid',expectedRevision:a.revision});
   await host.call('cad_run_commands',{commands:'select Base Lid\nunion',expectedRevision:b.revision});
   const model=await host.call('cad_get_model'),id=model.objects[0].id;
   const dependents=await host.call('cad_run_commands',{commands:`dependents ${id}`,expectedRevision:model.revision});
   expect(JSON.stringify(dependents)).toMatch(/2 parts go too/);
   await expect(host.call('cad_run_commands',{commands:`delete ${id}`,expectedRevision:model.revision})).rejects.toThrow(/is gone\. 2 parts go too\. Nothing was changed\./);
  }finally{await host.dispose();await rm(folder,{recursive:true,force:true});}
 },60_000);
});

describe('when what goes along cannot be worked out',()=>{
 it('still asks, saying so (P34 follow-up)',async()=>{
  const {unknownDeletionImpact}=await import('@brickwright/cad-core');
  const s=createCadSession(),id=s.add({kind:'box',size:[5,5,5]},{name:'Lonely'});
  const impact=unknownDeletionImpact(s.state.document,[id],new Error('the model did not build'));
  expect(impact.bodies).toEqual([{id,name:'Lonely'}]);
  expect(impact.sentence).toBe('What else goes with it could not be worked out (the model did not build).');
 });
});
