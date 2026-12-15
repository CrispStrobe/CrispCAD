// SPDX-License-Identifier: BSD-3-Clause
// P20: the three guided builds, done step by step with the editor's own session commands; each step's check
// must hold only after its action, and the finished parts must be what the guides promise.
import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,expect,it} from 'vitest';
import {FIRST_STEPS,createCadSession,firstOpenStep,firstStepsGuide,setLocale} from '@brickwright/cad-core';
import type {CadDocument,CadSession,FirstStepsGuide,SolidNode} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';

let kernel:GeometryKernel;
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});},120_000);
afterAll(()=>setLocale('en'));

/** Runs a guide: before each action its step is open, after it the step is done and the next one is open. */
function walk(guide:FirstStepsGuide,session:CadSession,actions:((s:CadSession)=>void)[]){
 const begin=session.state.document,starts:CadDocument[]=[];
 expect(actions).toHaveLength(guide.steps.length);
 actions.forEach((act,i)=>{
  starts[i]=session.state.document;
  const context=()=>({doc:session.state.document,selection:session.state.selection,begin,start:starts[i]});
  expect(guide.steps[i].done(context()),`${guide.id}/${guide.steps[i].id} before`).toBe(false);
  expect(guide.steps[i].text(context()).length).toBeGreaterThan(10);
  act(session);
  expect(guide.steps[i].done(context()),`${guide.id}/${guide.steps[i].id} after`).toBe(true);
  expect(firstOpenStep(guide,{doc:session.state.document,selection:[],begin},starts)).toBe(i+1);
 });
}
const roots=(s:CadSession)=>s.state.document.roots.map(id=>s.state.document.nodes[id]);
const newest=(s:CadSession,kind:SolidNode['kind'])=>roots(s).filter(n=>n.kind===kind).at(-1)!;
const at=(s:CadSession,id:string,position:[number,number,number])=>s.transform([{id,transform:{...structuredClone(s.state.document.nodes[id].transform),position}}]);
const volume=(s:CadSession)=>kernel.evaluate(s.state.document).volume;

it('has three guides, each with a few steps and texts in English and German',()=>{
 expect(FIRST_STEPS.map(g=>g.id)).toEqual(['box-with-hole','name-tag','brick-holder']);
 for(const g of FIRST_STEPS){expect(g.steps.length).toBeGreaterThanOrEqual(4);expect(g.steps.length).toBeLessThanOrEqual(8);}
 const session=createCadSession(),c={doc:session.state.document,selection:[],begin:session.state.document,start:session.state.document};
 setLocale('de');
 try{expect(firstStepsGuide('box-with-hole')!.steps[0].text(c)).toBe('Einen Quader hinzufügen: Formen öffnen und Quader wählen.');}finally{setLocale('en');}
});

it('a box with a hole: plate 40 × 30 × 10 with a hole of radius 4 through it',()=>{
 const session=createCadSession();
 walk(firstStepsGuide('box-with-hole')!,session,[
  s=>{s.add({kind:'box',size:[30,30,20]},{name:'Box',transform:{position:[0,0,10],rotation:[0,0,0],scale:[1,1,1]}});},
  s=>s.update(newest(s,'box').id,{size:[40,30,10]} as Partial<SolidNode>),
  s=>{s.add({kind:'cylinder',radius:10,height:30,segments:64},{name:'Cylinder',transform:{position:[12,0,15],rotation:[0,0,0],scale:[1,1,1]}});},
  s=>s.setRole('hole',[newest(s,'cylinder').id]),
  s=>{const c=newest(s,'cylinder');s.update(c.id,{radius:4} as Partial<SolidNode>);at(s,c.id,[0,0,15]);},
  s=>s.combine('union',s.state.document.roots),
 ]);
 // 40 × 30 × 10 less a 64-sided hole of radius 4 (the plate sits at z 5..15).
 expect(volume(session)).toBeGreaterThan(12000-Math.PI*16*10-5);expect(volume(session)).toBeLessThan(12000-Math.PI*16*10*0.98);
},60_000);

it('a name tag: the steps follow its text, its letters and its colour',()=>{
 // The tag's geometry is made by the editor; here a plain plate carries the same generator record.
 const session=createCadSession();let tag='';
 const setTag=(s:CadSession,text:string,textDepth:number,color?:string)=>{
  const d=structuredClone(s.state.document);d.version=Math.max(d.version,2) as CadDocument['version'];
  Object.assign(d.nodes[tag],{generator:{version:1,preset:'name-tag',font:'sans',values:{textHeight:9,textDepth,baseThickness:3,cornerRadius:3,padding:4,holeRadius:2},text}},color?{color}:{});
  s.replaceDocument(d,'Apply shape parameters');
 };
 walk(firstStepsGuide('name-tag')!,session,[
  s=>{tag=s.add({kind:'box',size:[60,20,3]},{name:'Name tag'});setTag(s,'BRICKWRIGHT',2);},
  s=>setTag(s,'ANNA',2),
  s=>setTag(s,'ANNA',3),
  s=>setTag(s,'ANNA',3,'#d94f70'),
 ]);
});

it('a holder for brick plates: 8 sockets of 4.9 mm, 2.2 mm deep, and a pen pocket',()=>{
 const session=createCadSession();
 walk(firstStepsGuide('brick-holder')!,session,[
  s=>{s.add({kind:'box',size:[30,30,20]},{name:'Box',transform:{position:[0,0,10],rotation:[0,0,0],scale:[1,1,1]}});},
  s=>s.update(newest(s,'box').id,{size:[31.8,15.8,30]} as Partial<SolidNode>),
  s=>{const id=s.add({kind:'cylinder',radius:2.45,height:4.4,segments:64},{name:'Socket',transform:{position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]}});s.setRole('hole',[id]);at(s,id,[-15.9+3.9,-7.9+3.9,-5]);},
  s=>{s.patternBody(newest(s,'cylinder').id,{mode:'linear',axis:'X',count:4,spacing:8});},
  s=>{s.patternBody(newest(s,'pattern').id,{mode:'linear',axis:'Y',count:2,spacing:8});},
  s=>{const id=s.add({kind:'cylinder',radius:5,height:50,segments:64},{name:'Pocket',transform:{position:[0,0,25],rotation:[0,0,0],scale:[1,1,1]}});s.setRole('hole',[id]);},
  s=>s.combine('union',s.state.document.roots),
 ]);
 const socket=Math.PI*2.45**2*2.2,pocket=Math.PI*25*25;
 const expected=31.8*15.8*30-8*socket-pocket;
 expect(volume(session)).toBeGreaterThan(expected-60);expect(volume(session)).toBeLessThan(expected+60);
},60_000);
