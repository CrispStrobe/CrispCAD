// SPDX-License-Identifier: BSD-3-Clause
// STEP import of repeated parts as linked instances (handoff task 8, exact kernel 0.1.12): a part
// placed several times in a STEP assembly is imported once, as an exact body, with a linked
// instance (document version 51) per further occurrence, each where the file puts it; exporting
// the part and its instances writes the same product structure back.
import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,parseDocument,runStepImport,serializeDocument,setLocale} from '@brickwright/cad-core';
import type {CadDocument,ExactCommandHost} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createSmlibKernel} from '@crispcad/exact-kernel';
import type {ExactKernel,StepPlacement,Vec3} from '@crispcad/exact-kernel';

let exact:ExactBackend,manifold:Awaited<ReturnType<typeof createGeometryKernel>>,k:ExactKernel;
beforeAll(async()=>{
 [exact,manifold,k]=await Promise.all([createExactBackend(),createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')}),createSmlibKernel()]);
},120_000);
afterAll(()=>setLocale('en'));
const host:ExactCommandHost={run:async request=>runExactRequest(exact,request)};
const kernels=[exactKernelIdentity];

/** Rotation by `deg` about the unit axis along `axis` (Rodrigues), row-major. */
function turn(axis:Vec3,deg:number):StepPlacement['rotation']{
 const n=Math.hypot(...axis),[x,y,z]=axis.map(v=>v/n),a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a),C=1-c;
 return [[c+x*x*C,x*y*C-z*s,x*z*C+y*s],[y*x*C+z*s,c+y*y*C,y*z*C-x*s],[z*x*C-y*s,z*y*C+x*s,c+z*z*C]];
}
const placements:StepPlacement[]=[
 {rotation:[[1,0,0],[0,1,0],[0,0,1]],translation:[5,5,2]},
 {rotation:turn([0,0,1],90),translation:[30,5,2]},
 {rotation:turn([1,2,3],40),translation:[20,22,6]},
];
/** A STEP assembly: a plate, and one bolt (an off-centre cylinder with a flat) placed three times. */
function assembly(){
 return k.scope(()=>{
  const bolt=k.subtract(k.translate(k.cylinder(2,10),[0.5,0,5]),k.translate(k.box([2,6,4]),[2.3,0,8]));
  return k.exportStep([{solid:k.box([40,30,2]),name:'plate',placement:{rotation:placements[0].rotation,translation:[20,15,1]}},...placements.map((placement,i)=>({solid:bolt,name:`bolt_${i}`,placement,color:[.8,.3,.1] as const}))],{product:'kit'});
 });
}
/** What the kernel reads from a STEP file: each body's box, and which bodies repeat which. */
function read(text:string){
 return k.scope(()=>{
  const r=k.importStepBodies(text);
  return {boxes:r.bodies.map(b=>k.bbox(b.solid)),instanceOf:r.bodies.map(b=>b.instanceOf),names:r.bodies.map(b=>b.occurrence?.at(-1)?.instance),products:[...text.matchAll(/=PRODUCT\('((?:[^']|'')*)'/g)].map(m=>m[1])};
 });
}
const close=(a:readonly number[],b:readonly number[],eps=1e-6)=>a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<eps);

describe('STEP import of repeated parts',()=>{
 it('imports a repeated part once, with a linked instance per further occurrence where the file puts it',async()=>{
  const text=assembly(),file=read(text);
  expect(file.instanceOf).toEqual([null,null,1,1]);
  const session=createCadSession(undefined,{kernels});
  const done=await runStepImport(session,host,{name:'kit.step',bytes:new TextEncoder().encode(text)});
  const doc=session.state.document,[plate,bolt,second,third]=done.ids;
  expect(doc.version).toBeGreaterThanOrEqual(51);
  expect(done.ids.map(id=>doc.nodes[id].kind)).toEqual(['exact-body','exact-body','instance','instance']);
  for(const id of [second,third])expect(doc.nodes[id]).toMatchObject({kind:'instance',source:bolt,color:'#cc4d1a',transform:{scale:[1,1,1]}});
  expect(done.ids.map(id=>doc.nodes[id].name)).toEqual(['plate','bolt_0','bolt_1','bolt_2']);
  expect(doc.nodes[plate].kind).toBe('exact-body');
  expect(done.output).toContain('bolt_1 ('+second+'): linked instance of bolt_0 ('+bolt+'), the same part placed again');
  expect(done.output).toContain('2 of the bodies are further occurrences of repeated parts, imported as linked instances');
  // Each instance sits where the file puts its occurrence (Manifold, without the kernel).
  const bounds=new Map(manifold.evaluate(doc).bodies.map(b=>[b.id,b.bounds]));
  done.ids.forEach((id,i)=>{
   const got=bounds.get(id)!,want=file.boxes[i];
   expect(close(got.min,want.min,2e-2)&&close(got.max,want.max,2e-2),`${doc.nodes[id].name}: ${JSON.stringify(got)} vs ${JSON.stringify(want)}`).toBe(true);
  });
  // Saved and reopened unchanged.
  expect(parseDocument(serializeDocument(doc))).toEqual(doc);
 });

 it('exports the part and its instances as the same product structure',async()=>{
  const text=assembly(),file=read(text);
  const session=createCadSession(undefined,{kernels});
  await runStepImport(session,host,{name:'kit.step',bytes:new TextEncoder().encode(text)});
  const doc:CadDocument={...session.state.document,title:'kit'};
  const out=exact.exportStep(doc).step,again=read(out);
  expect(again.products).toEqual(file.products);
  expect(again.instanceOf).toEqual(file.instanceOf);
  expect(again.names).toEqual(file.names);
  again.boxes.forEach((box,i)=>expect(close(box.min,file.boxes[i].min)&&close(box.max,file.boxes[i].max)).toBe(true));
  expect(out.match(/=MANIFOLD_SOLID_BREP\(/g)).toHaveLength(2);
  // An instance exported without its part is written as a body of its own, as before.
  const lone=exact.exportStep(doc,[doc.roots[3]]).step;
  expect(lone.match(/=NEXT_ASSEMBLY_USAGE_OCCURRENCE\(/g)).toBeNull();
  expect(read(lone).boxes[0]).toEqual({min:expect.anything(),max:expect.anything()});
  expect(close(read(lone).boxes[0].min,file.boxes[3].min)).toBe(true);
 });

 it('refuses a copy that does not follow its part, and explains the import in German',async()=>{
  const session=createCadSession(undefined,{kernels});
  expect(()=>session.withKernel(exactKernelIdentity,()=>session.addExactBodies([{name:'x',copyOf:{source:0,transform:{position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]}}}]))).toThrow('A repeated part must follow the body it repeats.');
  setLocale('de');
  try{
   const done=await runStepImport(createCadSession(undefined,{kernels}),host,{name:'kit.step',bytes:new TextEncoder().encode(assembly())});
   expect(done.output).toContain('verknüpfte Instanz von bolt_0');
  }finally{setLocale('en');}
 });
});
