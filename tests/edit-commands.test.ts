// SPDX-License-Identifier: BSD-3-Clause
import {describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,findCommandSpec,runCommandScript,setLocale,t,EDIT_COMMANDS} from '@brickwright/cad-core';
import type {CadSession} from '@brickwright/cad-core';
import {createTerminalController} from '../packages/editor/src/terminal-controller.js';

const two=()=>{const session=createCadSession(),runner=createCommandRunner(session);runner.run('box 10,10,10');runner.run('cylinder 3 20 0,0,10');return {session,runner};};
const byName=(session:CadSession,name:string)=>session.state.document.roots.find(id=>session.state.document.nodes[id].name===name)!;

describe('edit commands in the registry',()=>{
 it('describes every edit command, typed, headless and editing',()=>{
  for(const name of EDIT_COMMANDS){
   const spec=findCommandSpec(name)!;
   expect(spec,name).toBeDefined();
   expect(spec.headless,name).toBe(true);expect(spec.terminal,name).toBe(true);
   // dependents only says what a delete would take along; distance measures, review checks.
   expect(spec.editsModel,name).toBe(!['dependents','distance','review'].includes(name));
   expect(spec.usage.startsWith(name),name).toBe(true);
  }
  expect(findCommandSpec('mirror')).toMatchObject({editorBridge:true,category:'feature',palette:{label:'Mirror body'}});
  expect(findCommandSpec('colour')?.name).toBe('color');expect(findCommandSpec('parameter')?.name).toBe('param');
 });
 it('combines, duplicates and deletes named bodies with the editor’s history entries',()=>{
  const {session,runner}=two();
  const subtract=runner.run('subtract "Box" "Cylinder"');
  expect(subtract.invocation).toMatch(/^subtract \S+ \S+$/);expect(subtract.output).toContain('Box, Cylinder');
  const node=session.state.document.nodes[session.state.document.roots[0]];
  expect(node).toMatchObject({kind:'boolean',operation:'subtract'});
  expect(session.history.past.at(-1)).toBe('Subtract (first selected is the base)');
  runner.run(`duplicate ${node.id}`);expect(session.state.document.roots).toHaveLength(2);expect(session.history.past.at(-1)).toBe('Duplicate');
  runner.run('delete all');expect(session.state.document.roots).toEqual([]);expect(session.history.past.at(-1)).toBe('Delete');
  // Without names they act on the selection, as before.
  expect(()=>runner.run('union')).toThrow(/at least two/);
 });
 it('mirrors and patterns a body, validating values before the commit',()=>{
  const {session,runner}=two(),box=byName(session,'Box');
  const mirror=runner.run('mirror "Box" yz 15');
  expect(mirror.invocation).toBe(`mirror ${box} yz 15`);
  const mirrored=session.state.document.nodes[session.state.document.roots[0]];
  expect(mirrored).toMatchObject({kind:'mirror',source:box,plane:'YZ',offset:15});expect(session.history.past.at(-1)).toBe('Mirror body');
  const revision=session.state.revision;
  expect(()=>runner.run('pattern "Cylinder" linear x 100 5')).toThrow(/2 to 64/);
  expect(()=>runner.run('pattern "Cylinder" spiral x 3 5')).toThrow(/Usage: pattern/);
  expect(session.state.revision).toBe(revision);
  runner.run('pattern "Cylinder" circular z 6 sweep 180 center 5,5');
  const pattern=session.state.document.nodes[session.state.document.roots[1]];
  expect(pattern).toMatchObject({kind:'pattern',pattern:{mode:'circular',axis:'Z',count:6,sweep:180,center:[5,5]}});
  expect(session.history.past.at(-1)).toBe('Pattern body');
 });
 it('revolves a sketch, renames, colours, applies a material and sets parameters',()=>{
  const session=createCadSession(),runner=createCommandRunner(session);
  runner.run('rect 5,0 15,20');
  const sketch=Object.values(session.state.document.sketches!)[0];
  expect(runner.run('revolve "Rectangle" 270').invocation).toBe(`revolve ${sketch.id} 270`);
  const revolution=session.state.document.nodes[session.state.document.roots[0]];
  expect(revolution).toMatchObject({kind:'revolution',sketchId:sketch.id,angle:270});expect(revolution).not.toHaveProperty('axisOffset');
  expect(()=>runner.run('revolve "Rectangle" 270 axis 10')).toThrow(/one side/);
  runner.run(`rename ${revolution.id} "Ring"`);expect(session.state.document.nodes[revolution.id].name).toBe('Ring');expect(session.history.past.at(-1)).toBe('Edit object');
  runner.run('color "Ring" #12AB34');expect(session.state.document.nodes[revolution.id].color).toBe('#12ab34');
  expect(()=>runner.run('color "Ring" red')).toThrow(/Usage: color/);
  runner.run('material "Ring" steel');expect(session.state.document.nodes[revolution.id].physics).toMatchObject({material:'steel',densityKgM3:7800});
  expect(session.history.past.at(-1)).toBe('Change physics material');
  expect(runner.run('param').output).toBe('The model has no named parameters.');
  expect(runner.run('param width 12').output).toBe('Parameter width = 12 (12 mm).');
  expect(runner.run('param depth "width * 2"').invocation).toBe('param depth "width * 2" mm');
  expect(runner.run('param').output).toContain('depth = width * 2  (24 mm)');
  expect(()=>runner.run('param bad "nope + 1"')).toThrow();
  runner.run('param delete depth');expect(Object.keys(session.state.document.parametric!.parameters)).toEqual(['width']);
  expect(session.history.past.at(-1)).toBe('Edit parameters');
 });
 it('drops bodies onto the workplane from evaluated bounds, in scripts and the GUI terminal',async()=>{
  const {session}=two(),cylinder=byName(session,'Cylinder');
  const host={bounds:async()=>[{id:cylinder,bounds:{min:[-3,-3,4],max:[3,3,16]}}]};
  expect(()=>createCommandRunner(session).run('drop "Cylinder"')).toThrow(/evaluated geometry/);
  const done=await runCommandScript(session,'drop "Cylinder"',{assembly:{...host,mechanism:async()=>{throw new Error('unused');}}});
  expect(done.edited).toBe(true);expect(session.state.document.nodes[cylinder].transform.position).toEqual([0,0,6]);
  // The GUI terminal routes typed edits to the same commands; without arguments the editor acts.
  const editor:string[]=[];
  const terminal=createTerminalController(session,{executeEditorCommand:command=>{editor.push(command);},openCodeWorkspace:()=>{}});
  await terminal.submit('mirror');expect(editor).toEqual(['mirror']);
  await terminal.submit('mirror "Box" xy');
  expect(session.state.document.nodes[session.state.document.roots[0]].kind).toBe('mirror');
  expect(terminal.exportJournal()).toContain('mirror');
  terminal.dispose();
 });
 it('has German messages',()=>{
  setLocale('de');
  try{
   const {runner}=two();
   expect(()=>runner.run('mirror "Box" sideways')).toThrow(/^Verwendung: mirror/);
   expect(t(findCommandSpec('rename')!.description)).toBe('Körper umbenennen');
  }finally{setLocale('en');}
 });
});

it('runs the typed edits over MCP cad_run_commands as one saved step',async()=>{
 const {createCodeHost}=await import('../apps/mcp/host.mjs');
 const host=await createCodeHost();
 try{
  const {revision}=await host.call('cad_get_model');
  const run=await host.call('cad_run_commands',{commands:'box 10,10,10 0,0,20\ncylinder 2 30 20,0,0\ndrop "Box" "Cylinder"\nmirror "Box" yz 5\ncolor "Cylinder" #336699\nparam gap 4',expectedRevision:revision});
  expect(run.committed).toBe(true);expect(run.revision).toBe(revision+1);
  expect(run.results.map((r:any)=>r.command)).toEqual(['box','cylinder','drop','mirror','color','param']);
  const boxes=run.geometry.bodies.map((b:any)=>b.boundsMm.min[2]);
  for(const z of boxes)expect(z).toBeCloseTo(0,6);
  expect(run.objects.map((o:any)=>o.kind)).toEqual(['mirror','cylinder']);
 }finally{await host.dispose();}
},180000);
