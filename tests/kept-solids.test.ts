// SPDX-License-Identifier: BSD-3-Clause
// Solids kept between requests give the same results as solids built anew, and only while nothing under them changed.
import {beforeAll,describe,expect,it} from 'vitest';
import {createDocument} from '@brickwright/cad-core';
import type {CadDocument,SolidNode} from '@brickwright/cad-core';
import {createSmlibKernel,ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel} from '@crispcad/exact-kernel';
import {keepSolids} from '../packages/exact/src/kept-solids.js';
import {createBrepCache} from '../packages/exact/src/step-import.js';
import {faceNotes,lowerDocumentNode} from '../packages/exact/src/lower-document.js';

const still=()=>({position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]});
const node=(id:string,rest:object)=>({id,name:id,color:'#888888',transform:still(),...rest}) as unknown as SolidNode;
function plate():CadDocument{
 const doc=createDocument('Kept');doc.nodes={a:node('a',{kind:'box',size:[10,10,4]}),b:node('b',{kind:'cylinder',radius:2,height:20}),u:node('u',{kind:'boolean',operation:'subtract',inputs:['a','b']})};doc.roots=['u'];return doc;
}
const beveled=(size=.5):CadDocument=>{const doc=plate();doc.nodes.f=node('f',{kind:'exact-feature',featureVersion:1,operation:'chamfer',source:'u',size,edges:{faceNormal:[0,0,1]}});doc.roots=['f'];return doc;};
let raw:ExactKernel;
beforeAll(async()=>{raw=await createSmlibKernel({});},120_000);
/** A fresh cache that keeps everything (`worth` ms or more), and how often each kernel step ran. */
function setup(worth=0){
 const count:Record<string,number>={},count1=(name:string)=>{count[name]=(count[name]??0)+1;},own:Record<string,PropertyDescriptor>={};
 for(const name of ['subtract','union','chamfer','topology'] as const)own[name]={value:(...args:unknown[])=>{count1(name);return (raw[name] as (...a:unknown[])=>unknown)(...args);},enumerable:true,configurable:true,writable:true};
 const {kernel,kept}=keepSolids(Object.create(raw,own) as ExactKernel,worth),breps=createBrepCache(kernel,undefined,kept);
 const request=(doc:CadDocument,id=doc.roots[0],named=false)=>kernel.scope(()=>{const notes=faceNotes(),solid=lowerDocumentNode(kernel,doc,id,{named,breps,notes});return {volume:kernel.volume(solid),names:kernel.topology(solid).faces.map(face=>face.name??''),notes};});
 return {kernel,kept,breps,request,count};
}
const alone=(doc:CadDocument,id=doc.roots[0],named=false)=>raw.scope(()=>{const notes=faceNotes(),solid=lowerDocumentNode(raw,doc,id,{named,notes});return {volume:raw.volume(solid),names:raw.topology(solid).faces.map(face=>face.name??''),notes};});

describe('solids kept between requests',()=>{
 it('a solid whose faces were named is not read again, and what is known of it is what the kernel says',()=>{
  const {kernel,count}=setup();
  raw.scope(()=>{
   const ball=raw.subtract(raw.box([10,10,10]),raw.translate(raw.sphere(4),[5,5,5])),bent=raw.sweep(raw.profile.circle(1),{start:[0,0,0],segments:[{kind:'line',to:[0,0,5]},{kind:'arc',via:[5-5*Math.SQRT1_2,0,5+5*Math.SQRT1_2],to:[5,0,10]}]},{anchor:'origin'});
   for(const solid of [raw.box([1,2,3]),ball,raw.fillet(raw.box([10,10,10]),1),bent]){
    const total=raw.topology(solid).faces.length,all=Array.from({length:total},(_,i)=>`face:${i}`),some=all.map((name,i)=>i%3===0?'':i%3===1?null:`other:${i}`);
    kernel.topology(solid);kernel.volume(solid);kernel.bbox(solid);const before=count.topology;
    const named=kernel.nameFaces(solid,all),again=kernel.nameFaces(named,some);
    for(const one of [named,again]){expect(kernel.topology(one)).toEqual(raw.topology(one));expect(kernel.volume(one)).toBeCloseTo(raw.volume(one),9);const box=kernel.bbox(one),own=raw.bbox(one);for(const side of ['min','max'] as const)for(const axis of [0,1,2])expect(box[side][axis]).toBeCloseTo(own[side][axis],9);}
    expect(count.topology).toBe(before);expect(kernel.topology(solid).faces.map(face=>face.name)).toEqual(raw.topology(solid).faces.map(face=>face.name));
   }
  });
 });
 it('are used again, with the same volume, names and notes as built anew',()=>{
  const {request,count}=setup(),doc=plate(),first=request(doc,'u',true),again=request(structuredClone(doc),'u',true),fresh=alone(doc,'u',true);
  expect(count.subtract).toBe(1);expect(again.volume).toBe(first.volume);expect(again.volume).toBeCloseTo(fresh.volume,9);
  expect([...again.names].sort()).toEqual([...fresh.names].sort());expect(again.notes.unsteady).toBe(fresh.notes.unsteady);
  expect([...again.notes.origins].sort()).toEqual([...fresh.notes.origins].sort());expect([...again.notes.old].sort()).toEqual([...fresh.notes.old].sort());
 });
 it('serve without names when they were built with them, and keep their names',()=>{
  const {request,count}=setup(),doc=plate();request(doc,'u',true);
  expect(request(doc,'u',false).names.every(name=>!name)).toBe(true);expect(request(doc,'u',true).names.every(Boolean)).toBe(true);expect(count.subtract).toBe(1);
 });
 it('are built anew when a part, its place or the joining changes, but not for another body or name',()=>{
  const {request,count}=setup(),doc=plate();request(doc);let built=1;
  for(const change of [(d:CadDocument)=>{(d.nodes.b as {radius:number}).radius=3;},(d:CadDocument)=>{d.nodes.b.transform.position=[1,0,0];},(d:CadDocument)=>{(d.nodes.a as unknown as {size:number[]}).size=[12,10,4];}]){
   const next=plate();change(next);expect(request(next).volume).toBeCloseTo(alone(next).volume,9);expect(count.subtract).toBe(++built);
  }
  const more=plate();more.nodes.other=node('other',{kind:'box',size:[1,1,1]});more.roots.push('other');request(more,'u');expect(count.subtract).toBe(built);
 });
 it('move with the body: its own place is part of what is kept',()=>{
  const {request}=setup(),doc=beveled(),there=beveled();there.nodes.u.transform.rotation=[90,0,0];
  expect(request(doc).volume).toBeCloseTo(alone(doc).volume,9);expect(request(there).volume).toBeCloseTo(alone(there).volume,9);
 });
 it('hold a finished step as well, whatever its drawing says, and the body below another size',()=>{
  const {request,count}=setup(),doc=beveled(),first=request(doc);
  const shown=beveled();(shown.nodes.f as unknown as {display:object}).display={positions:[0,0,0],indices:[],sourceKey:'x'};
  expect(request(shown).volume).toBe(first.volume);expect(count.chamfer).toBe(1);
  const wider=beveled(1);expect(request(wider).volume).toBeCloseTo(alone(wider).volume,9);expect(count.chamfer).toBe(2);expect(count.subtract).toBe(1);
 });
 it('leave out a step that something is joined to: the mesh kernel needs its drawing',()=>{
  const {request,count}=setup(),doc=beveled();doc.nodes.c=node('c',{kind:'box',size:[2,2,30]});doc.nodes.j=node('j',{kind:'boolean',operation:'union',inputs:['f','c']});doc.roots=['j'];
  request(doc);request(doc);expect(count.chamfer).toBe(2);expect(count.union).toBe(2);expect(count.subtract).toBe(1);
 });
 it('leave out documents that count faces as before version 59: the kernel’s order decides what they mean',()=>{
  const {request,kept}=setup(),doc=plate();doc.nodes.a=node('a',{kind:'code',program:{version:1,language:'brickwright-cad-script',parameters:{},source:'return box(10, 10, 4);'}});
  const old=structuredClone(doc) as CadDocument&{metadata?:object};old.metadata={face:'a:f2'};request(old);expect(kept.size).toBe(0);request(doc);expect(kept.size).toBeGreaterThan(0);
 });
 it('are few: old ones go, and nothing is kept that was quick or of a request that failed',()=>{
  const {request,kept,kernel,breps}=setup();
  for(let i=0;i<9;i++){const doc=plate();(doc.nodes.b as {radius:number}).radius=1+i*.2;request(doc);}
  expect(kept.size).toBe(6);kept.clear();expect(kept.size).toBe(0);
  expect(()=>kernel.scope(()=>{lowerDocumentNode(kernel,plate(),'u',{breps});throw new ExactKernelError('kernel-failure','x');})).toThrow('x');expect(kept.size).toBe(0);
  expect(request(plate()).volume).toBeCloseTo(alone(plate()).volume,9);
  const quick=setup(1e9);quick.request(plate());expect(quick.kept.size).toBe(0);
 });
 it('free what they held: no handles stay behind',()=>{
  const {request,kept}=setup();raw.scope(()=>0);const before=raw.memory().handles;request(beveled(),'f',true);request(beveled(1),'f');expect(kept.size).toBeGreaterThan(1);kept.clear();expect(raw.memory().handles).toBe(before);
 });
 it('read the faces of one solid once',()=>{
  const {kernel,count}=setup();kernel.scope(()=>{const box=kernel.box([1,2,3]);expect(kernel.topology(box)).toBe(kernel.topology(box));});expect(count.topology).toBe(1);
 });
});
