// SPDX-License-Identifier: BSD-3-Clause
// What a project looks like on this device (view-state.ts): hidden bodies, drawing style, saved views.
import {beforeEach,describe,expect,it,vi} from 'vitest';
import {createCadSession,createDocument} from '@brickwright/cad-core';
type Mod=typeof import('../packages/editor/src/view-state.js');
let store:Map<string,string>,v:Mod;
const camera={position:[0,-100,50] as [number,number,number],target:[0,0,0] as [number,number,number],orthographic:false,height:80,aspect:1.5};
const load=async()=>{vi.resetModules();v=await import('../packages/editor/src/view-state.js');};
const three=()=>{const s=createCadSession(createDocument());for(const name of ['A','B','C'])s.add({kind:'box',size:[5,5,5]},{name});return s;};
beforeEach(async()=>{
 store=new Map();vi.stubGlobal('localStorage',{getItem:(k:string)=>store.get(k)??null,setItem:(k:string,x:string)=>{store.set(k,x);},removeItem:(k:string)=>{store.delete(k);}});await load();
 return ()=>{vi.unstubAllGlobals();};
});
describe('hidden bodies',()=>{
 it('hides, shows and never touches the model',()=>{
  const s=three(),doc=s.state.document,before=JSON.stringify(doc),[a,b]=doc.roots;v.hideBodies(doc,[a]);v.hideBodies(doc,[b]);
  expect(v.hiddenBodies(doc)).toEqual([a,b]);v.hideBodies(doc,[a],false);expect(v.hiddenBodies(doc)).toEqual([b]);expect(v.bodyHidden(doc,b)).toBe(true);
  v.showAllBodies(doc);expect(v.hiddenBodies(doc)).toEqual([]);expect(JSON.stringify(s.state.document)).toBe(before);expect(store.size).toBe(0);
 });
 it('shows only the chosen ones, and all again the second time',()=>{
  const {document:doc}=three().state,[a,b,c]=doc.roots;v.isolateBodies(doc,[b]);expect(v.hiddenBodies(doc)).toEqual([a,c]);
  v.isolateBodies(doc,[a]);expect(v.hiddenBodies(doc)).toEqual([b,c]);v.isolateBodies(doc,[a]);expect(v.hiddenBodies(doc)).toEqual([]);
 });
 it('isolating the only body, or all of them, hides nothing',()=>{const {document:doc}=three().state;v.isolateBodies(doc,doc.roots);expect(v.hiddenBodies(doc)).toEqual([]);});
 it('bodies made later show',()=>{const s=three();v.isolateBodies(s.state.document,[s.state.document.roots[0]]);const id=s.add({kind:'box',size:[1,1,1]});expect(v.bodyHidden(s.state.document,id)).toBe(false);expect(v.hiddenBodies(s.state.document)).toHaveLength(2);});
 it('what went into another body does not count as hidden',()=>{const s=three(),[a,b]=s.state.document.roots;v.hideBodies(s.state.document,[a]);s.select([a,b]);s.combine('union');expect(v.hiddenBodies(s.state.document)).toEqual([]);});
 it('is kept per project over a new start',async()=>{const {document:doc}=three().state,other=three().state.document;v.hideBodies(doc,[doc.roots[1]]);await load();expect(v.hiddenBodies(doc)).toEqual([doc.roots[1]]);expect(v.hiddenBodies(other)).toEqual([]);});
});
describe('saved views',()=>{
 it('keeps camera, hidden bodies and style, and brings them back',async()=>{
  const {document:doc}=three().state,[a]=doc.roots;v.hideBodies(doc,[a]);v.setDisplayStyle(doc,'see-through');expect(v.saveView(doc,'  Inside ',camera)).toBe(true);
  v.showAllBodies(doc);v.setDisplayStyle(doc,'edges');await load();expect(v.recallView(doc,'Inside')?.camera).toEqual(camera);
  expect(v.hiddenBodies(doc)).toEqual([a]);expect(v.viewState(doc).style).toBe('see-through');expect(v.recallView(doc,'Nothing')).toBeUndefined();
 });
 it('replaces a view of the same name in its place and removes one',()=>{
  const {document:doc}=three().state;for(const n of ['One','Two'])v.saveView(doc,n,camera);v.saveView(doc,'One',{...camera,height:20});
  expect(v.viewState(doc).views.map(x=>[x.name,x.camera.height])).toEqual([['One',20],['Two',80]]);v.removeView(doc,'One');expect(v.viewState(doc).views.map(x=>x.name)).toEqual(['Two']);
 });
 it('finds a free name and refuses empty ones and too many',()=>{
  const {document:doc}=three().state;v.saveView(doc,'View 1',camera);expect(v.freeViewName(doc,'View')).toBe('View 2');expect(v.saveView(doc,'   ',camera)).toBe(false);
  for(let i=2;i<=v.MAX_SAVED_VIEWS;i++)expect(v.saveView(doc,`View ${i}`,camera)).toBe(true);expect(v.saveView(doc,'More',camera)).toBe(false);expect(v.saveView(doc,'View 3',camera)).toBe(true);
 });
 it('shows as much in a narrower view, and no less in a wider one',()=>{expect(v.heightFor(camera,.75)).toBeCloseTo(160);expect(v.heightFor(camera,3)).toBe(80);});
 it('keeps the active section plane with a saved view and omits it when off',async()=>{
  const {document:doc}=three().state;
  const cut={normal:[0,0,2] as [number,number,number],offset:12.5,showPlane:false};
  expect(v.saveView(doc,'Cut',camera,cut)).toBe(true);
  expect(v.saveView(doc,'Whole',camera,null)).toBe(true);
  await load();
  expect(v.recallView(doc,'Cut')?.section).toEqual({normal:[0,0,1],offset:12.5,showPlane:false});
  expect(v.recallView(doc,'Whole')?.section).toBeUndefined();
 });
});
describe('what was kept',()=>{
 it('leaves out what cannot be used',()=>{
  const good={name:'Good',camera,hidden:['x','x',3],style:'lines'};
  const withBadSection={name:'BadCut',camera,hidden:[],style:'edges',section:{normal:[0,0,0],offset:5}};
  const withGoodSection={name:'GoodCut',camera,hidden:[],style:'edges',section:{normal:[0,3,4],offset:-2}};
  expect(v.readViewState({hidden:['a',1,'a'],style:'neon',views:[good,good,withBadSection,withGoodSection,{name:'',camera},{name:'No camera'},{name:'Bad',camera:{...camera,height:0}},{name:'Inf',camera:{...camera,position:[0,0,null]}},{name:'Same place',camera:{...camera,position:[0,0,0]}},7]}))
   .toEqual({hidden:['a'],style:'edges',views:[{name:'Good',camera,hidden:['x'],style:'lines'},{name:'BadCut',camera,hidden:[],style:'edges'},{name:'GoodCut',camera,hidden:[],style:'edges',section:{normal:[0,0.6,0.8],offset:-2,showPlane:true}}]});
  for(const bad of [null,3,'x',[]])expect(v.readViewState(bad)).toEqual({hidden:[],style:'edges',views:[]});
 });
 it('works without a store, and with a broken one',async()=>{
  const {document:doc}=three().state;store.set(`crispcad.view.${doc.id}`,'{oops');expect(v.hiddenBodies(doc)).toEqual([]);
  vi.stubGlobal('localStorage',{getItem(){throw Error('no');},setItem(){throw Error('no');},removeItem(){throw Error('no');}});await load();v.hideBodies(doc,[doc.roots[0]]);expect(v.hiddenBodies(doc)).toHaveLength(1);
 });
});
