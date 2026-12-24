// SPDX-License-Identifier: BSD-3-Clause
// Lofts closed into a ring (document version 104).
import {beforeAll,describe,expect,it} from 'vitest';
import {RING_LOFT_DOCUMENT_VERSION,createCadSession,createCommandRunner,createDocument,loftInvocation,loftKey,parseDocument,serializeDocument,staleExactFeatures} from '@brickwright/cad-core';
import type {CadDocument,ExactCommandHost,SketchProfile} from '@brickwright/cad-core';
import {EXACT_LIMITS_DESKTOP,createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createGeometryKernel} from '@brickwright/cad-geometry';

let exact:ExactBackend,host:ExactCommandHost,mesh:Awaited<ReturnType<typeof createGeometryKernel>>;
beforeAll(async()=>{exact=await createExactBackend();mesh=await createGeometryKernel();host={run:async request=>runExactRequest(exact,request as never,0,{limits:EXACT_LIMITS_DESKTOP}) as never};},120_000);
const circle=(radius:number,center:[number,number]):SketchProfile=>({kind:'circle',id:'c',radius,center,segments:64}) as SketchProfile;
const L=(x:number,out:number):SketchProfile=>({kind:'outline',id:'p',points:([[-2,-1.5],[2,-1.5],[2,-.5],[-1,-.5],[-1,1.5],[-2,1.5]] as const).map(([a,b])=>[x+a*out,b])}) as unknown as SketchProfile;
const around=[['East','XZ',10],['North','YZ',10],['West','XZ',-10],['South','YZ',-10]] as const;
/** Four sketches round Z at distance 10, on the XZ and YZ planes. */
function model(profile:(at:number,i:number)=>SketchProfile=at=>circle(2,[at,0])){
 const session=createCadSession(createDocument('Rings'),{kernels:[exactKernelIdentity]}),runner=createCommandRunner(session,{exact:host});
 around.forEach(([name,plane,at],i)=>session.addSketch(profile(at,i),{name,plane}));
 return {session,run:(line:string)=>runner.runAsync(line),last:()=>session.state.document.roots.at(-1)!,doc:()=>session.state.document};
}
const volume=(doc:CadDocument,id:string)=>exact.measure(doc,[id]).bodies[0].volume;
// A closed cubic through four points of a circle holds .970845 of its area (kernel: closed-loft.test.ts).
const torus=2*Math.PI**2*10*4*.970845;

describe('a loft closed into a ring',()=>{
 it('runs round without ends and is one body',async()=>{
  const {run,last,doc}=model();await run('loft-through East North West South --ring --name Bracelet');const id=last();
  expect(doc().version).toBe(RING_LOFT_DOCUMENT_VERSION);expect(doc().nodes[id]).toMatchObject({kind:'loft',ring:true,name:'Bracelet'});
  expect(volume(doc(),id)/torus).toBeCloseTo(1,4);expect(mesh.evaluate(doc()).bodies[0].volume/torus).toBeCloseTo(1,2);
  expect(exact.faces(doc(),[id]).bodies[0].faces.every(f=>f.surface!=='plane')).toBe(true);
 },120_000);
 it('keeps outlines with flat sides, smooth and straight',async()=>{
  // Area 6, its centre half a millimetre inside the circle.
  const pappus=2*Math.PI*(10*6-3),{run,last,doc}=model((at)=>L(at,Math.sign(at)));
  await run('loft-through East North West South --ring');expect(volume(doc(),last())/pappus).toBeCloseTo(.970845,2);
  await run('loft-through East North West South --ring --straight');
  // A square on its corner: 2 r^2 of area at distance r.
  expect(volume(doc(),last())).toBeCloseTo(4*(10*6-3),3);
 },120_000);
 it('gives its faces names of their own that stay when a size changes',async()=>{
  const {session,run,last,doc}=model((at)=>L(at,Math.sign(at)));
  for(const straight of [false,true]){
   await run(`loft-through East North West South --ring${straight?' --straight':''}`);const id=last(),names=()=>exact.faces(doc(),[id]).bodies[0].faces.map(f=>f.name).sort();
   const before=names();expect(before).toHaveLength(straight?24:6);expect(new Set(before).size).toBe(before.length);expect(before.every(name=>name&&!/(^|\.)w\d/.test(name))).toBe(true);
   const east=Object.values(doc().sketches!).find(s=>s.name==='East')!;session.updateSketch(east.id,{profile:L(10.5,1)});await run('recompute exact all');expect(names()).toEqual(before);
  }
 },120_000);
 it('follows its sketches',async()=>{
  const {session,run,last,doc}=model((at)=>L(at,Math.sign(at)));await run('loft-through East North West South --ring --straight');const id=last(),was=volume(doc(),id);
  const north=Object.values(doc().sketches!).find(s=>s.name==='North')!;session.updateSketch(north.id,{profile:L(12,1)});expect(staleExactFeatures(doc())).toEqual([id]);await run('recompute exact all');expect(volume(doc(),id)).toBeGreaterThan(was);
 },120_000);
 it('takes a round on every edge',async()=>{
  const {run,last,doc}=model((at)=>L(at,Math.sign(at)));await run('loft-through East North West South --ring');const full=volume(doc(),last());
  await run(`fillet 0.2 "${last()}"`);const now=volume(doc(),last());expect(now).toBeLessThan(full);expect(now/full).toBeGreaterThan(.97);
 },120_000);
 it('can be opened again and closed again, in one Undo step each',async()=>{
  const {session,run,last,doc}=model();await run('loft-through East North West South');const id=last(),open=volume(doc(),id),key=loftKey(doc(),id);
  await run(`loft-through edit ${id} East North West South --ring`);expect(volume(doc(),id)).toBeGreaterThan(open*1.2);expect(loftKey(doc(),id)).not.toBe(key);
  session.undo();expect(doc().nodes[id]).not.toHaveProperty('ring');expect(loftKey(doc(),id)).toBe(key);session.redo();
  await run(`loft-through edit ${id} East North West South`);expect(doc().nodes[id]).not.toHaveProperty('ring');expect(volume(doc(),id)).toBeCloseTo(open,6);
 },120_000);
 it('says what it cannot do and changes nothing',async()=>{
  const {run,doc}=model(),before=doc();
  await expect(run('loft-through East North --ring')).rejects.toThrow(/at least three sketches/);
  await expect(run('loft-through East North West South --ring --start 1')).rejects.toThrow(/has no ends/);
  await expect(run('loft-through East West North South --ring')).rejects.toThrow(/run through itself|same centre/);
  expect(doc()).toBe(before);
 },120_000);
 it('is saved and read back, and is nothing older versions know',async()=>{
  const {run,last,doc}=model();await run('loft-through East North West South --ring');const id=last(),node=doc().nodes[id];if(node.kind!=='loft')throw new Error('not a loft');
  expect(parseDocument(serializeDocument(doc())).nodes[id]).toEqual(node);
  expect(()=>parseDocument(JSON.stringify({...doc(),version:103}))).toThrow(/loft/);
  expect(loftInvocation(node)).toMatch(/--ring$/);
 },120_000);
});
