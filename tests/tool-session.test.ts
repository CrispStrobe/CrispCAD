// @vitest-environment happy-dom
// SPDX-License-Identifier: BSD-3-Clause
// What a running tool says when no value fits (packages/editor/src/tool-session.ts): always a reason and
// a way on, whichever tool it is. The tool and the kernel are stand-ins here.
import {afterEach,describe,expect,it} from 'vitest';
import {exactFeatureKey} from '@brickwright/cad-core';
import {createEditorSession} from '@brickwright/cad-editor';
import {mountToolSession} from '../packages/editor/dist/tool-session.js';
import {exactFeatureTool} from '../packages/editor/dist/exact-feature-tools.js';
import type {ToolModel} from '../packages/editor/dist/tool-session.js';

let tools:ReturnType<typeof mountToolSession>|undefined;
afterEach(()=>{tools?.dispose();document.body.replaceChildren();});
/** A tool on three edges; `works` says for which edges and value the command succeeds. */
function run(works:(edges:readonly number[],value:number)=>boolean,extra:Partial<ToolModel>={}){
 const session=createEditorSession();session.add({kind:'box',size:[10,10,10]},{name:'Block'});
 let chosen=[0,1,2];const attempt=async(edges:readonly number[],value:number)=>{if(!works(edges,value))throw new Error('no');};
 const main=document.createElement('div'),viewHost=document.createElement('div'),canvas=document.createElement('canvas');main.append(viewHost);viewHost.append(canvas);document.body.append(main);
 tools=mountToolSession({session,main,viewHost,shell:main,exact:()=>({run:async()=>{throw new Error('unused');}}),evaluate:async()=>({bodies:[]}) as never,show(){},
  view:{canvas,pickParts:()=>({setPicked(){},hit:()=>({}),under:()=>[],end(){}}),screenBox:()=>undefined,onDraw:()=>()=>{},project:()=>[10,10],scaleAt:()=>1,visible:()=>true,size:{width:400,height:300},fine:false,showPreview(){}}});
 tools.start({title:'Try',hint:'',icon:'',accepts:'edges',parts:{body:session.state.document.roots[0],edges:[],faces:[]},value:{label:'Size',unit:'mm',min:.01,max:100,initial:4},
  chosen:()=>({edges:chosen,faces:[]}),state:()=>chosen.join(),summary:()=>`${chosen.length} edges`,missing:()=>chosen.length?undefined:'Tap edges.',tap:()=>undefined,picks:()=>[0,1,2].map(index=>({index,label:`Edge ${index+1}`})),spots:()=>[],preview:()=>undefined,
  run:(_target,_host,value)=>attempt(chosen,Number(value)),single:(index,_target,_host,value)=>attempt([index],Number(value)),drop(indexes){chosen=chosen.filter(index=>!indexes.includes(index));},
  failure:(_error,value)=>({message:`${value} mm does not fit.`,smaller:true,detail:'kernel words'}),...extra});
 const panel=main.querySelector('.tool-panel') as HTMLElement,alert=panel.querySelector('[role=alert]') as HTMLElement;
 const buttons=()=>[...alert.querySelectorAll('button')].filter(button=>!button.hidden).map(button=>button.textContent);
 return {panel,alert,buttons,press:(text:string)=>([...alert.querySelectorAll('button')].find(button=>button.textContent===text) as HTMLButtonElement).click(),
  settled:()=>expect.poll(()=>panel.dataset.phase==='exact'||!alert.hidden&&buttons().length>0,{timeout:5000}).toBe(true)};
}
describe('a value that does not fit',()=>{
 it('offers the largest that fits',async()=>{
  const tool=run((_edges,value)=>value<=2.5);await tool.settled();
  expect(tool.buttons()).toHaveLength(1);const largest=Number(/Largest that fits: ([\d.]+) mm/.exec(tool.buttons()[0]!)![1]);expect(largest).toBeGreaterThan(2.4);expect(largest).toBeLessThanOrEqual(2.5);
  tool.press(tool.buttons()[0]!);await expect.poll(()=>tool.panel.dataset.phase).toBe('exact');
 });
 it('names the edge that stands in the way, and leaves it out',async()=>{
  const tool=run(edges=>!edges.includes(1));await tool.settled();
  expect(tool.alert.textContent).toContain('Edge 2 stands in the way: it does not work even alone.');expect(tool.buttons()).toEqual(['Leave out: Edge 2','Choose others']);
  tool.press('Leave out: Edge 2');await expect.poll(()=>tool.panel.dataset.phase).toBe('exact');expect(tool.panel.textContent).toContain('2 edges');
 });
 it('says when each works alone but not together',async()=>{
  const tool=run(edges=>edges.length<3);await tool.settled();
  expect(tool.alert.textContent).toContain('Each one works alone, but not all of them together.');expect(tool.buttons()).toEqual(['Leave out: Edge 3','Choose others']);
 });
 it('has a reason and a way on when nothing works at all',async()=>{
  const tool=run(()=>false);await tool.settled();
  expect(tool.alert.textContent).toContain('so it is not a matter of size.');expect(tool.alert.textContent).toContain('kernel words');expect(tool.buttons()).toEqual(['Choose others']);
  tool.press('Choose others');await expect.poll(()=>tool.panel.dataset.phase).toBe('choose');expect(tool.alert.hidden).toBe(true);
 });
 it('searches a tilt the other way by its size',async()=>{
  const tool=run((_edges,value)=>value>=-3,{value:{label:'Angle',unit:'°',min:-89,max:89,initial:-20}});await tool.settled();
  const largest=Number(/Largest that fits: (-[\d.]+)°/.exec(tool.buttons()[0]!)![1]);expect(largest).toBeLessThan(-2.9);expect(largest).toBeGreaterThanOrEqual(-3);
 });
 it('names the blocking edge when changing an existing fillet that fits nowhere (P39)',async()=>{
  const session=createEditorSession();
  const box=session.add({kind:'box',size:[20,20,20]},{name:'Block'});
  const ref0={faces:[`${box}:f0`,`${box}:f1`] as [string,string]},ref1={faces:[`${box}:f0`,`${box}:f2`] as [string,string]};
  const filletId='fillet-1';
  session.addExactFeatures([{id:filletId,source:box,settings:{operation:'fillet',size:1,edges:{references:[ref0,ref1]}}}]);
  const node=session.state.document.nodes[filletId] as Extract<typeof session.state.document.nodes[string],{kind:'exact-feature'}>;
  const parts={body:box,faces:[],edges:[
   {curve:'line',length:20,points:[[0,0,0],[20,0,0]],reference:ref0},
   {curve:'line',length:20,points:[[0,0,0],[0,20,0]],reference:ref1},
  ]} as never;
  const model=exactFeatureTool({doc:session.state.document,parts,operation:'fillet',edit:{node}});
  expect(typeof model.single).toBe('function');
  const kernel=session.kernels[0];
  const host={run:async(req:{operation:string;document:typeof session.state.document;bodies:string[]})=>{
   if(req.operation==='edge-names')return {operation:'edge-names',kernel,features:[]};
   const feat=req.document.nodes[filletId] as typeof node;
   const refs='references' in (feat.edges as object)?(feat.edges as {references:{faces:[string,string]}[]}).references:[];
   // Edge 2 (ref1) fails at every size; edge 1 (ref0) succeeds.
   if(refs.some(r=>r.faces[1]===`${box}:f2`))throw Object.assign(new Error('SMLib fillet failed'),{code:'kernel-failure'});
   return {operation:'feature-display',kernel,features:[{id:filletId,name:feat.name,volume:1000,area:600,boundingBox:{min:[0,0,0],max:[20,20,20]},display:{sourceKey:exactFeatureKey(req.document,filletId),positions:[0,0,0,1,0,0,0,1,0,0,0,1],indices:[0,2,1,0,1,3,1,2,3,2,0,3]}}]};
  }};
  const main=document.createElement('div'),viewHost=document.createElement('div'),canvas=document.createElement('canvas');main.append(viewHost);viewHost.append(canvas);document.body.append(main);
  tools=mountToolSession({session,main,viewHost,shell:main,exact:()=>host as never,evaluate:async()=>({bodies:[]}) as never,show(){},
   view:{canvas,pickParts:()=>({setPicked(){},hit:()=>({}),under:()=>[],end(){}}),screenBox:()=>undefined,onDraw:()=>()=>{},project:()=>[10,10],scaleAt:()=>1,visible:()=>true,size:{width:400,height:300},fine:false,showPreview(){}}});
  tools.start(model);
  const panel=main.querySelector('.tool-panel') as HTMLElement,alert=panel.querySelector('[role=alert]') as HTMLElement;
  await expect.poll(()=>!alert.hidden&&alert.textContent,{timeout:2000}).toContain('stands in the way');
  expect(alert.textContent).toContain('20 mm');
 });
});
