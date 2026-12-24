// SPDX-License-Identifier: BSD-3-Clause
// How deep two bodies go into each other, told from the solid they share.
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession} from '@brickwright/cad-core';
import type {Vec3} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {overlapDepth} from '../packages/geometry/src/analysis/overlap-depth.js';

let mesh:Awaited<ReturnType<typeof createGeometryKernel>>;
beforeAll(async()=>{mesh=await createGeometryKernel();},60_000);
const at=(position:Vec3,rotation:Vec3=[0,0,0])=>({transform:{position,rotation,scale:[1,1,1] as Vec3}});
type Session=ReturnType<typeof createCadSession>;
function depth(build:(s:Session)=>void){const s=createCadSession();build(s);const {interfering}=mesh.interference(mesh.evaluate(s.state.document).bodies,{shapes:true});return interfering.map(p=>p.depthMm!);}
const box=(size:Vec3)=>({kind:'box' as const,size}),rod=(radius:number,height:number)=>({kind:'cylinder' as const,radius,height,segments:96});

describe('the depth of an overlap',()=>{
 it('is how far a box stands in another, whichever way they are turned',()=>{
  for(const by of [1,.02,3]){
   const [d]=depth(s=>{s.add(box([20,20,20]),{name:'A'});s.add(box([20,20,20]),{name:'B',...at([20-by,0,0])});});
   expect(d).toBeGreaterThan(by*.99);expect(d).toBeLessThanOrEqual(by*1.0001);
  }
  // A turned slab: 2 mm thick, across all axes.
  const [slab]=depth(s=>{s.add(box([60,60,60]),{name:'A'});s.add(box([30,30,2]),{name:'B',...at([0,0,0],[20,35,50])});});expect(slab).toBeGreaterThan(1.97);expect(slab).toBeLessThanOrEqual(2.0001);
 });
 it('of a press fit is its allowance, not its length or its volume',()=>{
  // A pin of 5.05 mm in a hole of 5 mm: they share a tube 0.05 mm thick and 30 mm long.
  const s=createCadSession();s.add(rod(5.05,30),{name:'Pin'});const outer=s.add(rod(10,30),{name:'Outer'}),bore=s.add(rod(5,40),{name:'Bore'});s.combine('subtract',[outer,bore]);
  const {interfering:[pair]}=mesh.interference(mesh.evaluate(s.state.document).bodies,{shapes:true});
  expect(pair.volumeMm3).toBeGreaterThan(40);expect(pair.depthMm).toBeGreaterThan(.045);expect(pair.depthMm).toBeLessThan(.0501);
 });
 it('of a rod through a plate is the thinner of the two',()=>{
  const thin=depth(s=>{s.add(box([80,80,4]),{name:'Plate'});s.add(rod(10,60),{name:'Rod'});}),wide=depth(s=>{s.add(box([80,80,40]),{name:'Block'});s.add(rod(3,90),{name:'Rod'});});
  expect(thin[0]).toBeCloseTo(4,1);expect(thin[0]).toBeLessThanOrEqual(4.0001);expect(wide[0]).toBeGreaterThan(5.9);expect(wide[0]).toBeLessThanOrEqual(6.0001);
 });
 it('finds the middle of a cube and of a ball',()=>{
  const [cube]=depth(s=>{s.add(box([30,30,30]),{name:'A'});s.add(box([10,10,10]),{name:'B'});});expect(cube).toBeCloseTo(10,1);
  const [ball]=depth(s=>{s.add(box([30,30,30]),{name:'A'});s.add({kind:'sphere',radius:6,segments:64} as never,{name:'B'});});expect(ball).toBeGreaterThan(11.8);expect(ball).toBeLessThanOrEqual(12.0001);
 });
 it('is given only with the shapes, and nothing has no depth',()=>{
  const s=createCadSession();s.add(box([10,10,10]),{name:'A'});s.add(box([10,10,10]),{name:'B',...at([5,0,0])});const {bodies}=mesh.evaluate(s.state.document);
  expect(mesh.interference(bodies).interfering[0]).not.toHaveProperty('depthMm');const [only]=mesh.interference(bodies,{depth:true}).interfering;expect(only).not.toHaveProperty('triangles');expect(only.depthMm).toBeCloseTo(5,2);expect(overlapDepth([])).toBe(0);expect(overlapDepth(new Array(90).fill(1))).toBe(0);
 });
 it('takes little time, also for a finely divided shape',()=>{
  const s=createCadSession();s.add({kind:'sphere',radius:20,segments:128} as never,{name:'A'});s.add({kind:'sphere',radius:20,segments:128} as never,{name:'B',...at([30,0,0])});
  const {interfering:[pair]}=mesh.interference(mesh.evaluate(s.state.document).bodies,{shapes:true}),before=process.cpuUsage().user;const d=overlapDepth(pair.triangles!);
  expect((process.cpuUsage().user-before)/1000).toBeLessThan(400);expect(d).toBeGreaterThan(9.8);expect(d).toBeLessThanOrEqual(10.0001);
 });
});
