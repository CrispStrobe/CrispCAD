// @vitest-environment happy-dom
// SPDX-License-Identifier: BSD-3-Clause
// What a running tool says when no value fits (packages/editor/src/tool-session.ts): always a reason and
// a way on, whichever tool it is. The tool and the kernel are stand-ins here.
import {afterEach,describe,expect,it} from 'vitest';
import {createEditorSession} from '@brickwright/cad-editor';
import {mountToolSession} from '../packages/editor/dist/tool-session.js';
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
});
