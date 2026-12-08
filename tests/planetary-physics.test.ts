// SPDX-License-Identifier: BSD-3-Clause
// A planetary set with a turning carrier simulated in Jolt: the carrier's own speed enters the
// mesh that holds the fixed member, so the sun and ring turn at the mechanism check's ratios.
import {beforeAll,describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {createCadSession,createPlanetaryDocument,defaultPartPhysics,defaultSimulationSettings,identityTransform,planetaryLayout,validateDocument} from '@brickwright/cad-core';
import type {CadDocument} from '@brickwright/cad-core';
import {createPhysicsWorld,prepareDocumentCollisions} from '@brickwright/cad-physics';
vi.setConfig({testTimeout:240_000,hookTimeout:120_000});
let kernel:Awaited<ReturnType<typeof createGeometryKernel>>;
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});});
const named=(doc:CadDocument,name:string)=>doc.roots.find(id=>doc.nodes[id].name===name)!;
// Turn of a body about world Z from its pose quaternion.
const yaw=(q:number[])=>2*Math.atan2(q[2],q[3]);
// Where a body's pose (motion from its rest pose) puts its rest point c.
const place=({positionMm:t,quaternion:[x,y,z,w]}:{positionMm:number[];quaternion:number[]},c:number[])=>{const uv=[y*c[2]-z*c[1],z*c[0]-x*c[2],x*c[1]-y*c[0]],uuv=[y*uv[2]-z*uv[1],z*uv[0]-x*uv[2],x*uv[1]-y*uv[0]];return c.map((v,i)=>v+2*(w*uv[i]+uuv[i])+t[i]);};
const step=(a:number,b:number)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));

describe('planetary set with a turning carrier',()=>{
 for(const fixed of ['ring','sun'] as const)it(`turns with the ${fixed} fixed at the mechanism check's ratios`,async()=>{
  const doc=createPlanetaryDocument({fixed}),speeds=planetaryLayout({fixed}).speeds,carrier=doc.joints!.find(j=>j.control?.port==='A')!;
  const ids={carrier:named(doc,'Carrier plate'),sun:named(doc,'Sun gear'),ring:named(doc,'Ring gear'),planet:named(doc,'Planet gear 1')};
  const geometry=kernel.evaluate(doc),prepared=await prepareDocumentCollisions(doc,geometry,kernel),world=await createPhysicsWorld(doc,geometry,prepared,{ground:false});
  try{
   const turned={carrier:0,sun:0,ring:0},last=Object.fromEntries(Object.entries(ids).map(([k,id])=>[k,yaw(world.pose(id).quaternion)]));
   const centre=doc.nodes[ids.planet].transform.position;let orbitError=0;
   for(let i=0;i<600;i++){
    world.setHingeMotor(carrier.id,2,.5);world.step(.005);
    for(const k of ['carrier','sun','ring'] as const){const now=yaw(world.pose(ids[k]).quaternion);turned[k]+=step(last[k],now);last[k]=now;}
    // Planet 1's centre stays on its circle about the sun, at the carrier's angle.
    const p=place(world.pose(ids.planet),centre),r=Math.hypot(p[0],p[1]);
    orbitError=Math.max(orbitError,Math.abs(r-Math.hypot(centre[0],centre[1])),Math.abs(step(Math.atan2(p[1],p[0]),turned.carrier+Math.atan2(centre[1],centre[0])))*r);
   }
   expect(turned.carrier).toBeGreaterThan(4);
   expect(turned.sun/turned.carrier).toBeCloseTo(speeds.sun,2);
   expect(turned.ring/turned.carrier).toBeCloseTo(speeds.ring,2);
   expect(orbitError).toBeLessThan(.1);
  }finally{world.dispose();}
 });
 // A plain rig: a block on a hinge on a turning arm, its hinge rate k × the arm's (k ≠ −1, so the
 // carrier term's sign matters): in the world the block turns at (1 + k) × the arm.
 for(const [label,k,reverse] of [['k = 1',1,false],['k = 1/2, meshed from the inner hinge',.5,true],['k = −3',-3,false]] as const)it(`couples a hinge on a turning arm, ${label}`,async()=>{
  const s=createCadSession(),settings=defaultSimulationSettings();settings.gravity=[0,0,0];s.setSimulation(settings);
  const frame=s.add({kind:'box',size:[20,20,4]},{name:'Frame',transform:{...identityTransform(),position:[0,0,-10]}});s.update(frame,{physics:{...defaultPartPhysics(),motion:'static'}});
  const arm=s.add({kind:'box',size:[60,10,4]},{name:'Arm',transform:{...identityTransform(),position:[20,0,-2]}});
  const block=s.add({kind:'box',size:[8,8,4]},{name:'Block',transform:{...identityTransform(),position:[40,0,4]}});
  const outer=s.addJoint('hinge',frame,arm,[0,0,0],[0,0,1]),inner=s.addJoint('hinge',arm,block,[40,0,2],[0,0,1]);
  if(reverse)s.meshGears(inner,outer,1/k);else s.meshGears(outer,inner,k);
  const doc=structuredClone(s.state.document);s.dispose();
  const geometry=kernel.evaluate(doc),prepared=await prepareDocumentCollisions(doc,geometry,kernel),world=await createPhysicsWorld(doc,geometry,prepared,{ground:false});
  try{let a0=yaw(world.pose(arm).quaternion),b0=yaw(world.pose(block).quaternion),da=0,db=0;
   for(let i=0;i<400;i++){world.setHingeMotor(outer,1.5,.2);world.step(.005);const a=yaw(world.pose(arm).quaternion),b=yaw(world.pose(block).quaternion);da+=step(a0,a);db+=step(b0,b);a0=a;b0=b;}
   expect(da).toBeGreaterThan(2);
   expect(db/da).toBeCloseTo(1+k,2);
  }finally{world.dispose();}
 });
 it('still refuses a turning carrier on a moving body',async()=>{
  const doc=structuredClone(createPlanetaryDocument({fixed:'ring'})) as CadDocument;
  doc.nodes[named(doc,'Frame')].physics!.motion='dynamic';
  const valid=validateDocument(doc),geometry=kernel.evaluate(valid),prepared=await prepareDocumentCollisions(valid,geometry,kernel);
  await expect(createPhysicsWorld(valid,geometry,prepared,{ground:false})).rejects.toThrow(/only when the carrier turns on a fixed body/);
 });
});
