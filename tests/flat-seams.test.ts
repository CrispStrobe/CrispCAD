// SPDX-License-Identifier: BSD-3-Clause
// Rounds and bevels over faces that lie side by side in one plane: straight lofts, open and as a ring.
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,createDocument} from '@brickwright/cad-core';
import type {CadDocument,ExactCommandHost,SketchProfile} from '@brickwright/cad-core';
import {EXACT_LIMITS_DESKTOP,createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createSmlibKernel} from '@crispcad/exact-kernel';
import type {ExactKernel} from '@crispcad/exact-kernel';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {flatSeams,overFlatSeams} from '../packages/exact/src/flat-seams.js';

let exact:ExactBackend,host:ExactCommandHost,mesh:Awaited<ReturnType<typeof createGeometryKernel>>,k:ExactKernel;
beforeAll(async()=>{exact=await createExactBackend();mesh=await createGeometryKernel();k=await createSmlibKernel();host={run:async request=>runExactRequest(exact,request as never,0,{limits:EXACT_LIMITS_DESKTOP}) as never};},120_000);
const outline=(points:readonly (readonly [number,number])[],x:number,out:number,up=0):SketchProfile=>({kind:'outline',id:'p',points:points.map(([a,b])=>[x+a*out,b+up])}) as unknown as SketchProfile;
const box=[[-2,-1.5],[2,-1.5],[2,1.5],[-2,1.5]] as const,L=[[-2,-1.5],[2,-1.5],[2,-.5],[-1,-.5],[-1,1.5],[-2,1.5]] as const;
function loft(points:readonly (readonly [number,number])[],tilt=0){
 const session=createCadSession(createDocument('Loft'),{kernels:[exactKernelIdentity]}),runner=createCommandRunner(session,{exact:host});
 ([['East','XZ',10],['North','YZ',10],['West','XZ',-10],['South','YZ',-10]] as const).forEach(([name,plane,at],i)=>session.addSketch(outline(points,at,Math.sign(at),i%2*tilt),{name,plane}));
 return {session,run:(line:string)=>runner.runAsync(line),last:()=>session.state.document.roots.at(-1)!,doc:()=>session.state.document};
}
const volume=(doc:CadDocument,id:string)=>exact.measure(doc,[id]).bodies[0].volume;

describe('a straight loft',()=>{
 it.each([['box ring',box,1.931],['L ring',L,1.926],['box',box,undefined],['L',L,undefined]] as const)('%s takes a round on every edge',async(name,points,lost)=>{
  const {run,last,doc}=loft(points);await run('loft-through East North West South --straight'+(name.endsWith('ring')?' --ring':''));const before=volume(doc(),last());
  await run(`fillet 0.2 "${last()}"`);const id=last(),now=volume(doc(),id);
  if(lost)expect(before-now).toBeCloseTo(lost,1);else{expect(before-now).toBeGreaterThan(.5);expect(before-now).toBeLessThan(3);}
  expect(mesh.evaluate(doc()).bodies.find(b=>b.id===id)!.volume/now).toBeCloseTo(1,2);
 },180_000);
 it('takes a bevel on every edge too',async()=>{
  const {run,last,doc}=loft(box);await run('loft-through East North West South --straight --ring');const before=volume(doc(),last());
  await run(`chamfer 0.2 "${last()}"`);const now=volume(doc(),last());expect(now).toBeLessThan(before);expect(now).toBeGreaterThan(before*.97);
 },180_000);
});
describe('flat seams',()=>{
 const ring=(tilt=0)=>k.loft([0,1,2,3].map(i=>{const c=[1,0,-1,0][i],s=[0,1,0,-1][i];return {profile:k.profile.polygon([box.map(([x,y]):[number,number]=>[x,y+i%2*tilt])]),at:[10*c,10*s,0],normal:[-s,c,0],xAxis:[c,s,0]};}),{ruled:true,closed:true});
 it('are found only between flat faces in one plane',()=>{
  expect(flatSeams(k.topology(ring()))!.size).toBe(8);expect(flatSeams(k.topology(k.box([1,2,3])))).toBeUndefined();expect(flatSeams(k.topology(k.cylinder(2,3)))).toBeUndefined();expect(flatSeams(k.topology(ring(.5)))).toBeUndefined();
 });
 it('go only where the direct way fails, and chosen edges and names go along',()=>{
  const bodies:number[]=[],topology=k.topology(ring()),seams=flatSeams(topology)!,source=k.nameFaces(ring(),topology.faces.map((_,i)=>'f'+i));
  overFlatSeams(k,source,'all',solid=>{bodies.push(k.topology(solid).faces.length);return solid;});expect(bodies).toEqual([16]);
  const sharp=topology.edges.flatMap((_,i)=>seams.has(i)?[]:[i]);let chosen:unknown,names:(string|null)[]=[];
  const failing=(edges:number[])=>overFlatSeams(k,source,{edgeIndices:edges},(solid,choice)=>{if(k.topology(solid).faces.length===16)return k.fillet(solid,50,'all');chosen=choice;names=k.topology(solid).faces.map(f=>f.name);return solid;});
  failing(sharp);expect((chosen as {edgeIndices:number[]}).edgeIndices).toHaveLength(24);
  expect(names).toHaveLength(10);expect(names.every(name=>/^f\d+$/.test(name??''))).toBe(true);expect(new Set(names).size).toBe(10);
  failing(sharp.slice(0,1));expect((chosen as {edgeIndices:number[]}).edgeIndices).toHaveLength(1);
  // Without a way that works, the kernel's own reason is told.
  expect(()=>failing([...seams])).toThrow(/radius/);
 },60_000);
});
