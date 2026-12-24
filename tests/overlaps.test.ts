// SPDX-License-Identifier: BSD-3-Clause
import {beforeAll,describe,expect,it} from 'vitest';
import {billOfMaterials,bomMarkdown,createCadSession,createCommandRunner,mechanismPose,planMechanism} from '@brickwright/cad-core';
import type {AssemblyHost,Vec3} from '@brickwright/cad-core';
import {checkMechanism,createGeometryKernel,overlapsInPose} from '@brickwright/cad-geometry';

let mesh:Awaited<ReturnType<typeof createGeometryKernel>>;
beforeAll(async()=>{mesh=await createGeometryKernel();},60_000);
const at=(x:number,y=0,z=0)=>({transform:{position:[x,y,z] as Vec3,rotation:[0,0,0] as Vec3,scale:[1,1,1] as Vec3}});
/** The volume a closed set of triangles encloses. */
function enclosed(t:readonly number[]){let v=0;for(let i=0;i<t.length;i+=9)v+=t[i]*(t[i+4]*t[i+8]-t[i+5]*t[i+7])-t[i+1]*(t[i+3]*t[i+8]-t[i+5]*t[i+6])+t[i+2]*(t[i+3]*t[i+7]-t[i+4]*t[i+6]);return v/6;}
const range=(t:readonly number[],k:number)=>{const v=t.filter((_,i)=>i%3===k);return [Math.min(...v),Math.max(...v)].map(x=>+x.toFixed(3));};

describe('the solid two bodies share',()=>{
 it('comes with its triangles when asked for, and only then',()=>{
  const s=createCadSession();s.add({kind:'box',size:[10,10,10]},{name:'A'});s.add({kind:'box',size:[10,10,10]},{name:'B',...at(6,4)});s.add({kind:'box',size:[4,4,4]},{name:'Far',...at(60)});
  const {bodies}=mesh.evaluate(s.state.document),plain=mesh.interference(bodies),[pair,...more]=mesh.interference(bodies,{shapes:true}).interfering;
  expect(plain.interfering[0]).not.toHaveProperty('triangles');expect(more).toEqual([]);
  expect(pair.volumeMm3).toBeCloseTo(4*6*10,4);expect(enclosed(pair.triangles!)).toBeCloseTo(240,3);
  expect([range(pair.triangles!,0),range(pair.triangles!,1),range(pair.triangles!,2)]).toEqual([[1,5],[-1,5],[-5,5]]);
 });
});
describe('a joint on its slider',()=>{
 function arm(){
  const s=createCadSession(),base=s.add({kind:'cylinder',radius:5,height:6,segments:24},{name:'Base'}),lever=s.add({kind:'box',size:[40,6,6]},{name:'Arm',...at(20)}),post=s.add({kind:'box',size:[10,10,20]},{name:'Post',...at(0,30)});
  const joint=s.addJoint('hinge',base,lever,[0,0,0],[0,0,1],{limits:[0,Math.PI]});void joint;
  return {s,base,lever,post,doc:s.state.document,id:s.state.document.joints![0].id};
 }
 const pose=(a:ReturnType<typeof arm>,value:number)=>overlapsInPose((bodies,options)=>mesh.interference(bodies,options),a.doc,mesh.evaluate(a.doc),Object.fromEntries(mechanismPose(a.doc,planMechanism(a.doc,a.id,undefined),value)));
 it('shows what the arm runs into in that pose, not the joint it turns in',()=>{
  const a=arm();expect(pose(a,0).interfering).toEqual([]);
  const [hit,...more]=pose(a,90).interfering;expect(more).toEqual([]);expect(new Set([hit.a,hit.b])).toEqual(new Set([a.lever,a.post]));
  expect(hit.volumeMm3).toBeCloseTo(6*6*10,1);expect(range(hit.triangles!,1)).toEqual([25,35]);expect(range(hit.triangles!,0)).toEqual([-3,3]);
  expect(pose(a,170).interfering).toEqual([]);
 });
 it('agrees with the check over the whole range',()=>{
  const a=arm(),report=checkMechanism((bodies,options)=>mesh.interference(bodies,options),a.doc,mesh.evaluate(a.doc),{joint:a.id,steps:18}),[hit]=report.collisions;
  expect(report.collisions).toHaveLength(1);expect(pose(a,hit.firstAt+.5).interfering).toHaveLength(1);expect(pose(a,hit.firstAt-2).interfering).toEqual([]);expect(pose(a,hit.lastAt+2).interfering).toEqual([]);
 });
});
describe('the parts list',()=>{
 const host:AssemblyHost={bounds:async()=>[],mechanism:async()=>{throw new Error('not used');},volumes:async doc=>new Map(mesh.evaluate(doc).bodies.map(body=>[body.id,body.volume]))};
 function parts(){const s=createCadSession(),pin=s.add({kind:'box',size:[10,10,10]},{name:'Pin | long'});s.addInstances(pin,[{position:[20,0,0],rotation:[0,0,0]},{position:[40,0,0],rotation:[0,0,0]}]);s.add({kind:'box',size:[20,20,5]},{name:'Plate',...at(0,40)});return s;}
 it('is given as text, CSV and Markdown and changes nothing',async()=>{
  const s=parts(),run=createCommandRunner(s,{assembly:host}),before=s.state.revision;
  const text=await run.runAsync('bom'),csv=await run.runAsync('bom csv'),md=await run.runAsync('bom md');
  expect(text).toMatchObject({edited:false,command:'bom'});expect(text.output).toContain('3 × Pin');expect(csv.output!.split(/\r?\n/)[1]).toMatch(/^1,3,Pin \| long,/);
  const lines=md.output!.split('\n');expect(lines[0]).toBe('| No. | Quantity | Name | Material | Mass (g) | Total mass (g) | Group |');expect(lines[2]).toMatch(/^\| 1 \| 3 \| Pin \\\| long \|/);expect(lines[3]).toMatch(/^\| 2 \| 1 \| Plate \|/);
  // Every row has as many cells as the head, whatever the names hold.
  for(const line of lines.slice(0,4))expect(line.replace(/\\\|/g,'').split('|')).toHaveLength(9);
  expect(s.state.revision).toBe(before);await expect(run.runAsync('bom pdf')).rejects.toThrow(/Usage/);await expect(createCommandRunner(s).runAsync('bom')).rejects.toThrow(/evaluated geometry/);
 });
 it('says so when there is nothing to list',()=>{expect(bomMarkdown(billOfMaterials(createCadSession().state.document,new Map()))).toMatch(/empty/);});
});
