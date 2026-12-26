// SPDX-License-Identifier: BSD-3-Clause
import {beforeAll,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {createDocument,identityTransform,jointAtWorldFrame,defaultPartPhysics} from '@brickwright/cad-core';
import type {CadDocument,Vec3} from '@brickwright/cad-core';
import {mechanical,poseAt} from '../apps/cli/mechanical.mjs';

let kernel:GeometryKernel;
beforeAll(async()=>{
  kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});
},60000);
function box(doc:CadDocument,id:string,position:Vec3,size:Vec3) {
  doc.nodes[id]={id,name:id,kind:'box',size,color:'#43a284',transform:{...identityTransform(),position}};
  doc.roots.push(id);
}
function machine() {
  const doc=createDocument('Slide');doc.version=8;
  box(doc,'base',[0,0,1],[6,6,2]);
  box(doc,'slide',[0,0,4],[.1,1,1]);
  doc.joints=[{...jointAtWorldFrame(doc,'slider','base','slide',[0,0,4],[1,0,0],{limits:[0,12]}),id:'slideX',control:{port:'A'}}];
  return doc;
}

it('finds an obstruction entirely between requested samples and reports an unresolved sweep when out of probes',async()=>{
  const doc=machine();
  box(doc,'stop',[3,0,4],[.15,1,1]);
  const geometry=kernel.evaluate(doc),initial=structuredClone(doc);
  const review=await mechanical(kernel,doc,geometry,{sweepAll:true,steps:1});
  expect(review.passed).toBe(false);
  expect(review.sweeps[0].samples).toBe(2);
  expect(review.sweeps[0].probes).toBeGreaterThan(1);
  expect(review.sweeps[0].collisions[0]).toMatchObject({a:'slide',b:'stop',at:3});
  expect(review.measurements.constraints.unsupported).toEqual(['stop']);
  expect(review.measurements.constraints.degreesOfFreedom).toBe(7);
  const short=await mechanical(kernel,doc,geometry,{sweepAll:true,steps:1,checks:{budget:0}});
  expect(short.conclusive).toBe(false);
  expect(short.sweeps[0].exhausted).toBe(true);
  expect(doc).toEqual(initial);
});

it('catches a clearance breach without an overlap, and excludes only explicit exceptions',async()=>{
  const doc=machine();
  box(doc,'near',[3,1.1,4],[.3,1,1]);
  const geometry=kernel.evaluate(doc);
  const review=await mechanical(kernel,doc,geometry,{sweepAll:true,steps:2,clearance:.2});
  expect(review.sweeps[0].near[0].gapMm).toBeCloseTo(.1,5);
  expect(review.sweeps[0].collisions).toEqual([]);
  const ignored=await mechanical(kernel,doc,geometry,{sweepAll:true,steps:2,clearance:.2,checks:{ignorePairs:[['near','slide']]}});
  expect(ignored.sweeps[0].near).toEqual([]);
});

it('checks assembly order and the full driver envelope at the fastener head',async()=>{
  const doc=machine();
  box(doc,'wall',[3,0,4],[.15,1,1]);
  const geometry=kernel.evaluate(doc),checks={
    access:[{body:'base',axis:[0,0,1],point:[0,0,2],radius:1,length:5}],
    sequence:[{body:'slide',axis:[1,0,0],distance:12}],
  };
  const report=await mechanical(kernel,doc,geometry,{checks,steps:1});
  expect(report.measurements.sequence[0].collisions[0]).toMatchObject({b:'wall'});
  expect(report.measurements.access[0].blocked[0]).toMatchObject({body:'slide'});
  checks.sequence.push({body:'wall',axis:[0,1,0],distance:5});
  const reordered=await mechanical(kernel,doc,geometry,{checks,steps:1});
  expect(reordered.measurements.sequence[0].collisions).toEqual([]);
});

it('follows mass overrides and attached payloads and finds a tipping limit on an otherwise clear slide',async()=>{
  const doc=machine();doc.version=78;
  doc.nodes.base.physics={...defaultPartPhysics(),massOverride:{massKg:1,centerOfMassMm:[0,0,0]}};
  const geometry=kernel.evaluate(doc);
  const result=await mechanical(kernel,doc,geometry,{sweepAll:true,steps:4,checks:{
    minMargin:0,loads:[{body:'slide',point:[0,0,5],massKg:1}],supports:['base'],
  }});
  expect(result.measurements.massKg).toBeCloseTo(2,5);
  expect(result.measurements.constraints.undrivenDegreesOfFreedom).toBe(0);
  expect(result.measurements.stability.marginMm).toBeCloseTo(3);
  expect(result.sweeps[0].stability.at(-1).marginMm).toBeCloseTo(-3);
  expect(result.issues).toContainEqual(expect.objectContaining({code:'TIPPING_MARGIN',joint:'slideX',at:12,severity:'error'}));
});

it('measures bore engagement, radial gap and shaft eccentricity on the evaluated surfaces',async()=>{
  const doc=createDocument('Shaft');doc.version=8;
  for (const [id,source] of [['pin','return cylinder(2,20,48);'],['bearing','return subtract(cylinder(4,8,48),cylinder(2.5,12,48));']]) {
    doc.roots.push(id);
    doc.nodes[id]={id,name:id,kind:'code',program:{version:1,language:'brickwright-cad-script',parameters:{},source},color:'#136998',transform:identityTransform()};
  }
  doc.joints=[{...jointAtWorldFrame(doc,'hinge','pin','bearing',[0,0,0],[0,0,1]),id:'turn'}];
  const checks={fits:[{shaft:'pin',bearing:'bearing',point:[0,0,0],axis:[0,0,1],minEngagement:7.9,clearance:.35}]};
  const fit=await mechanical(kernel,doc,kernel.evaluate(doc),{checks});
  expect(fit.passed).toBe(true);
  expect(fit.measurements.fits[0].engagementMm).toBeCloseTo(8);
  expect(fit.measurements.fits[0].minRadialGapMm).toBeCloseTo(.5,5);
  doc.nodes.pin.transform.position[0]=.2;
  const off=await mechanical(kernel,doc,kernel.evaluate(doc),{checks});
  expect(off.measurements.fits[0].estimatedOffsetMm).toBeCloseTo(.2,5);
  for (const code of ['JOINT_OFFSET','RADIAL_CLEARANCE','SHAFT_ALIGNMENT']) {
    expect(off.issues).toContainEqual(expect.objectContaining({code}));
  }
});

it('moves the hinged subtree in degrees and respects geared limits without rewriting the source',async()=>{
  const doc=machine();
  box(doc,'wheel',[8,0,5],[2,2,2]);
  box(doc,'tool',[1,0,4],[1,1,1]);
  doc.joints=[
    {...jointAtWorldFrame(doc,'hinge','base','slide',[0,0,4],[0,0,1]),id:'a',gearMesh:{joint:'b',ratio:-.5}},
    {...jointAtWorldFrame(doc,'hinge','base','wheel',[8,0,5],[0,0,1],{limits:[-Math.PI/4,Math.PI/4]}),id:'b'},
    {...jointAtWorldFrame(doc,'fixed','slide','tool',[0,0,4],[0,0,1]),id:'c'},
  ];
  const posed=poseAt(doc,'a',90);
  expect(posed.nodes.tool.transform.position).toEqual([0,1,4]);
  expect(posed.nodes.wheel.transform.rotation[2]).toBeCloseTo(-45);
  expect(doc.nodes.tool.transform.position).toEqual([1,0,4]);
  expect(()=>poseAt(doc,'a',91)).toThrow('JOINT_LIMIT_EXCEEDED');
  const report=await mechanical(kernel,doc,kernel.evaluate(doc),{joint:'a',steps:2,checks:{ranges:{a:[0,100]}}});
  expect(report.issues).toContainEqual(expect.objectContaining({code:'JOINT_LIMIT_EXCEEDED',joint:'b'}));
});

it('refuses stale geometry and malformed checks rather than assigning a pass',async()=>{
  const doc=machine(),geometry=kernel.evaluate(doc);
  await expect(mechanical(kernel,doc,geometry,{checks:{access:[{body:'unknown'}]}})).rejects.toThrow('INVALID_MECHANICAL_CHECK');
  doc.nodes.slide.transform.position[0]=16;
  await expect(mechanical(kernel,doc,geometry)).rejects.toThrow('INVALID_MECHANICAL_CHECK');
});

it('separates solver travel limits from actual contact with a stop',async()=>{
  const doc=machine();
  box(doc,'end',[12.55,0,4],[1,1,1]);
  const checks={stops:[{joint:'slideX',a:'slide',b:'end',at:'max'}]};
  const result=await mechanical(kernel,doc,kernel.evaluate(doc),{checks});
  expect(result.measurements.stops[0].gapMm).toBeCloseTo(0,5);
  doc.nodes.end.transform.position[0]+=1;
  const missing=await mechanical(kernel,doc,kernel.evaluate(doc),{checks});
  expect(missing.issues).toContainEqual(expect.objectContaining({code:'STOP_MISSING',joint:'slideX'}));
});

it('requires a support polygon when a minimum margin is requested',async()=>{
  const doc=machine(),geometry=kernel.evaluate(doc);
  const review=await mechanical(kernel,doc,geometry,{checks:{floor:-5,minMargin:1}});
  expect(review.passed).toBe(false);
  expect(review.issues).toContainEqual(expect.objectContaining({code:'NO_SUPPORT_POLYGON',severity:'error'}));
});
