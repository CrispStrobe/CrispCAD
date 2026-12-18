// @vitest-environment happy-dom
// SPDX-License-Identifier: BSD-3-Clause
// Regression test for P9 (kcad-panel.ts): Update parts must replace the script's parts without
// duplicating them when a part was combined/filleted or when the project is reopened.
import {describe,expect,it,vi} from 'vitest';
import {createCadSession,parseDocument,serializeDocument,setLocale} from '@brickwright/cad-core';
import type {CadDocument} from '@brickwright/cad-core';
import {enclosingRoots,mountKcadPanel} from '../packages/editor/src/kcad-panel.js';

vi.mock('../packages/editor/src/shapes.js',()=>({evaluatedPreview:()=>'data:image/png;base64,'}));

const memoryStorage=()=>{
 const map=new Map<string,string>();
 return {getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);}};
};
const fakeEvaluate=async(doc:CadDocument)=>({
 bodies:doc.roots.map(id=>({id,name:doc.nodes[id].name,color:doc.nodes[id].color,positions:new Float32Array([0,0,0,1,0,0,0,1,0]),indices:new Uint32Array([0,1,2]),bounds:{min:[0,0,0] as [number,number,number],max:[1,1,1] as [number,number,number]},volume:100,triangleCount:1})),
 volume:doc.roots.length*100,
 bounds:{min:[0,0,0] as [number,number,number],max:[1,1,1] as [number,number,number]},
 warnings:[],
});

describe('kcad-panel Update parts (P9)',()=>{
 it('enclosingRoots traces parts wrapped in Booleans, exact features and mirrors without touching unrelated roots',()=>{
  const s=createCadSession();
  const a=s.add({kind:'box',size:[10,10,10]},{name:'PartA'});
  const b=s.add({kind:'box',size:[5,5,5]},{name:'Extra'});
  const unrelated=s.add({kind:'box',size:[4,4,4]},{name:'Other'});
  const combined=s.combine('union',[a,b]);
  expect(enclosingRoots(s.state.document,[a])).toEqual([combined]);
  expect(enclosingRoots(s.state.document,[a])).not.toContain(unrelated);
  const withExact=structuredClone(s.state.document);
  withExact.nodes['fillet-1']={id:'fillet-1',name:'Fillet of PartA',color:'#cccccc',transform:{position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]},kind:'exact-feature',featureVersion:1,operation:'fillet',source:combined,radius:1,edges:[0],display:{positions:[],indices:[]}} as never;
  withExact.roots=withExact.roots.map(r=>r===combined?'fillet-1':r);
  expect(enclosingRoots(withExact,[a])).toEqual(['fillet-1']);
  expect(enclosingRoots(withExact,[a])).not.toContain(unrelated);
 });

 it('replaces combined parts and remembers inserted parts across a reopened project without duplicating',async()=>{
  setLocale('en');
  const storage=memoryStorage();
  const session=createCadSession();
  const shell=document.createElement('div');document.body.append(shell);
  const host={
   evaluate:fakeEvaluate,
   withConfirmation:<T,>(action:(c:{nonCommercial?:boolean})=>Promise<T>)=>action({nonCommercial:true}),
   after:async()=>{},
   storage,
   openCadScript(){},
  };
  const panel=mountKcadPanel(shell,session,host);
  panel.open();
  const apply=shell.querySelector('button.primary') as HTMLButtonElement;
  await expect.poll(()=>!apply.disabled).toBe(true);
  expect(apply.textContent).toBe('Create parts');
  apply.click();
  await expect.poll(()=>session.state.document.roots.length).toBe(2);
  await expect.poll(()=>!apply.disabled).toBe(true);
  expect(apply.textContent).toBe('Update parts');

  // Combine one of the script's parts with another box (wrapping it in a Boolean root).
  const firstPart=session.state.document.roots[0];
  const extra=session.add({kind:'box',size:[5,5,5]},{name:'Boss'});
  session.combine('union',[firstPart,extra]);
  expect(session.state.document.roots.length).toBe(2);

  // Update must replace the wrapped Boolean root and the second part, leaving 2 roots (no duplicate).
  const revBeforeUpdate=session.state.revision;
  apply.click();
  await expect.poll(()=>session.state.revision).toBeGreaterThan(revBeforeUpdate);
  await expect.poll(()=>!apply.disabled).toBe(true);
  expect(session.state.document.roots.length).toBe(2);

  // Simulate reopening the saved project in a fresh session and fresh panel with the same storage.
  const saved=serializeDocument(session.state.document);
  panel.dispose();
  shell.remove();

  const reloaded=createCadSession(parseDocument(saved));
  const shell2=document.createElement('div');document.body.append(shell2);
  const panel2=mountKcadPanel(shell2,reloaded,host);
  panel2.open();
  const apply2=shell2.querySelector('button.primary') as HTMLButtonElement;
  await expect.poll(()=>!apply2.disabled).toBe(true);
  expect(apply2.textContent).toBe('Update parts');
  const revBeforeReopenedUpdate=reloaded.state.revision;
  apply2.click();
  await expect.poll(()=>reloaded.state.revision).toBeGreaterThan(revBeforeReopenedUpdate);
  await expect.poll(()=>!apply2.disabled).toBe(true);
  expect(reloaded.state.document.roots.length).toBe(2);

  panel2.dispose();
  shell2.remove();
 });
});
