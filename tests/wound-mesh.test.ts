// SPDX-License-Identifier: BSD-3-Clause
// Screws, threads, springs and bent tubes of the shape library as exact solids that take a Round and a Bevel.
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,meshForm,meshSolidRefusal,screwRecipe,screwVariant,standardPart,woundForm} from '@brickwright/cad-core';
import type {CadDocument,ExactCommandHost,GeneratorRecipe} from '@brickwright/cad-core';
import {EXACT_LIMITS_DESKTOP,createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {chamferEdges} from '../packages/exact/src/edge-bevel.js';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {createPresetDocument} from '../packages/editor/src/shapes.js';

let exact:ExactBackend,host:ExactCommandHost,mesh:Awaited<ReturnType<typeof createGeometryKernel>>;
beforeAll(async()=>{exact=await createExactBackend();mesh=await createGeometryKernel();host={run:async request=>runExactRequest(exact,request as never,0,{limits:EXACT_LIMITS_DESKTOP}) as never};},120_000);
const part=(preset:string,recipe?:GeneratorRecipe):CadDocument=>createPresetDocument(preset as never,'Part',recipe?{recipe}:undefined);
const wounds=(doc:CadDocument)=>Object.values(doc.nodes).flatMap(node=>{if(node.kind!=='mesh')return [];const form=meshForm(node.positions,node.indices);return form.kind==='wound'?[form]:[];});
const volume=(doc:CadDocument)=>exact.measure(doc,[doc.roots[0]]).bodies[0].volume;
/** The mesh with every point moved, as a body placed or mirrored would have it. */
const moved=(positions:readonly number[],f:(p:[number,number,number])=>number[])=>{const out:number[]=[];for(let i=0;i<positions.length;i+=3)out.push(...f([positions[i],positions[i+1],positions[i+2]]));return out;};

describe('what a wound mesh stands for',()=>{
 it('is read from the points of a spring',()=>{
  const [form]=wounds(part('spring'));expect(form).toMatchObject({kind:'wound',left:false});
  expect(form.radius).toBeCloseTo(10,3);expect(form.pitch).toBeCloseTo(40/6,3);expect(form.turns).toBeCloseTo(6,4);expect(form.section).toMatchObject({sides:12});expect((form.section as {wire:number}).wire).toBeCloseTo(1.4,3);
 });
 it('is read from a thread ridge, right and left, up and down',()=>{
  const node=Object.values(part('thread').nodes).find(n=>n.kind==='mesh'&&woundForm(n.positions,n.indices)) as {positions:number[];indices:number[]};
  const form=woundForm(node.positions,node.indices)!;expect(form.pitch).toBeCloseTo(2,4);expect(form.turns).toBeCloseTo(10,4);expect(form.left).toBe(false);
  // Turned over about X it is the same thread from the other end; mirrored it is a left-handed one.
  const over=woundForm(moved(node.positions,([x,y,z])=>[x,-y,-z]),node.indices)!;expect(over.left).toBe(false);expect(over.pitch).toBeCloseTo(2,4);expect(over.base).toBeCloseTo(-20,3);
  const flipped=node.indices.flatMap((_,i,all)=>i%3?[]:[all[i],all[i+2],all[i+1]]),left=woundForm(moved(node.positions,([x,y,z])=>[-x,y,z]),flipped)!;expect(left.left).toBe(true);expect(left.start).toBeCloseTo(Math.PI,4);
 });
 it('is nothing where one point is out of line, the mesh is inside out or off its axis',()=>{
  const node=Object.values(part('spring').nodes).find(n=>n.kind==='mesh') as {positions:number[];indices:number[]};
  const bent=[...node.positions];bent[3*500]+=.05;expect(woundForm(bent,node.indices)).toBeUndefined();
  expect(woundForm(node.positions,[...node.indices].reverse())).toBeUndefined();expect(woundForm(moved(node.positions,([x,y,z])=>[x+3,y,z]),node.indices)).toBeUndefined();
 });
});
describe('library parts as exact solids',()=>{
 it.each([['thread'],['spring'],['bent-tube'],['screw']])('%s is exact and as large as its mesh',preset=>{
  const doc=part(preset),[body]=mesh.evaluate(doc).bodies;expect(meshSolidRefusal(doc,doc.roots[0])).toBeUndefined();expect(wounds(doc)).toHaveLength(1);
  const now=volume(doc);expect(now).toBeGreaterThan(body.volume);expect(now/body.volume).toBeLessThan(preset==='spring'?1.06:1.01);
 },120_000);
 it('a spring is its wire times its length, a tube its ring times its bend',()=>{
  const wire=1.4,turn=Math.hypot(2*Math.PI*10,40/6);expect(volume(part('spring'))/(Math.PI*wire**2*turn*6)).toBeCloseTo(1,3);
  // Outside 10 mm, wall 2 mm, a quarter bend of 20 mm.
  expect(volume(part('bent-tube'))).toBeCloseTo(Math.PI*(25-9)*20*Math.PI/2,2);
 },120_000);
 it('standard screws of the usual sizes are exact',()=>{
  for(const [family,thread,length] of [['socket-head','M5',16],['hex-bolt','M8',20],['set-screw','M6',10]] as const){const doc=part('screw',screwRecipe(standardPart(family,thread,length))!);expect(meshSolidRefusal(doc,doc.roots[0])).toBeUndefined();expect(volume(doc)/mesh.evaluate(doc).bodies[0].volume).toBeCloseTo(1,2);}
 },180_000);
});
describe('Round and Bevel on them',()=>{
 /** The rim of the wire's first end: the edges no further from where it starts than the wire is thick. */
 const end=(edges:readonly {number:number;points:readonly (readonly number[])[]}[])=>edges.filter(e=>e.points.every(p=>Math.hypot(p[0]-10,p[1],p[2])<1.6)).map(e=>e.number);
 async function on(doc:CadDocument,command:(name:string,edges:readonly {number:number;points:readonly (readonly number[])[]}[])=>string){
  const session=createCadSession(doc,{kernels:[exactKernelIdentity]}),id=session.state.document.roots[0],before=volume(session.state.document),run=createCommandRunner(session,{exact:host});
  const edges=exact.edges(session.state.document,[id]).bodies[0].edges as never;await run.runAsync(command(id,edges));
  const now=session.state.document;expect(now.nodes[now.roots[0]].kind).toBe('exact-feature');return {before,after:volume(now),shown:mesh.evaluate(now).bodies[0].volume};
 }
 it('bevels the head of a hexagon screw',async()=>{const r=await on(part('screw',screwVariant('hex-head-screw')),id=>`chamfer 0.4 "${id}" --face +z`);expect(r.after).toBeLessThan(r.before);expect(r.after).toBeGreaterThan(r.before*.97);expect(r.shown/r.after).toBeCloseTo(1,1);},120_000);
 it.each(['bent-tube','spring'])('bevels and rounds the end of a %s',async preset=>{for(const command of ['chamfer','fillet']){const r=await on(part(preset),(id,edges)=>preset==='spring'?`${command} 0.3 "${id}" edges ${end(edges).join(' ')}`:`${command} 0.3 "${id}" --face -y`);expect(r.after).toBeLessThan(r.before);expect(r.after).toBeGreaterThan(r.before*.99);}},120_000);
 it('bevels the end of a thread with a turned cut, deeper with more',async()=>{
  const lost:number[]=[];for(const size of [.3,1.5]){const r=await on(part('thread'),id=>`chamfer ${size} "${id}" --face +z`);lost.push(r.before-r.after);expect(r.after).toBeGreaterThan(r.before*.98);}
  expect(lost[0]).toBeGreaterThan(.05);expect(lost[1]).toBeCloseTo(11.12,1);
 },120_000);
 it('rounds the end of a thread, deeper with more, up to its other end',async()=>{
  const lost:number[]=[];for(const [size,face] of [[.3,'+z'],[1,'+z'],[1,'-z']] as const){const r=await on(part('thread'),id=>`fillet ${size} "${id}" --face ${face}`);lost.push(r.before-r.after);expect(r.shown/r.after).toBeCloseTo(1,1);}
  expect(lost[0]).toBeCloseTo(.021,2);expect(lost[1]).toBeCloseTo(.754,1);expect(lost[2]).toBeCloseTo(lost[1],1);
 },120_000);
 it('does not turn the end of a flat cam with a spiral outline',async()=>{
  const {createSmlibKernel}=await import('@crispcad/exact-kernel'),k=await createSmlibKernel(),n=48;
  const spiral=Array.from({length:n+1},(_,i):[number,number]=>{const a=Math.PI*i/n,r=10+2*i/n;return [r*Math.cos(a),r*Math.sin(a)];}),lower=Array.from({length:n-1},(_,i):[number,number]=>{const a=Math.PI*(1+(i+1)/n);return [-1+11*Math.cos(a),11*Math.sin(a)];});
  const cam=k.extrude(k.profile.polygon([[...spiral,...lower]]),5),{edges}=k.topology(cam),top=edges.flatMap((e,i)=>e.points.every(p=>Math.abs(p[2]-5)<1e-6)?[i]:[]);
  // Every edge gets its bevel all round, not only what sticks out furthest.
  expect(k.volume(cam)-k.volume(chamferEdges(k,cam,.3,{edgeIndices:top}))).toBeGreaterThan(2.5);
 },120_000);
});
