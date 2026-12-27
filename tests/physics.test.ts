import {beforeAll,describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import initJolt from 'jolt-physics/debug-wasm-compat';
import {createPresetDocument} from '../packages/editor/src/shapes.js';
import {createCadSession,defaultGenerator,defaultCodeProgram,importOpenSCAD} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {createPhysicsShapeCache,createPhysicsWorld,prepareDocumentCollisions,preparePhysicsDocument,solidMassProperties} from '../packages/physics/src/index.js';
// Manifold/Jolt suite: under a loaded machine (load ~150) its tests and hooks ran up to ~10x
// their idle time, past vitest's 5 s / 10 s defaults. Explicit per-test timeouts below still win.
vi.setConfig({testTimeout:60_000,hookTimeout:120_000});
let kernel:GeometryKernel,J:Awaited<ReturnType<typeof initJolt>>;
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});J=await initJolt();});
describe('qualified Jolt physics boundary',()=>{
 it('retains the validated document and applies Fix base independently each run',async()=>{
  const doc=structuredClone(createPresetDocument('box')),id=doc.roots[0];
  doc.nodes[id].transform.position[2]=70;
  const geometry=kernel.evaluate(doc),prepared=await prepareDocumentCollisions(doc,geometry,kernel);
  const snapshot=preparePhysicsDocument(doc),shapeCache=createPhysicsShapeCache();
  doc.nodes[id].transform.position[2]=90;
  await expect(createPhysicsWorld(doc,geometry,prepared,{J})).rejects.toThrow('stale');
  let world=await createPhysicsWorld(snapshot,geometry,prepared,{J,shapeCache,fixBase:true});
  try{
   const initial=world.pose(id);
   world.step(.1);
   expect(world.pose(id)).toEqual(initial);
   world.dispose();
   world=await createPhysicsWorld(snapshot,geometry,prepared,{J,shapeCache,fixBase:false});
   expect(world.pose(id)).toEqual(initial);
   world.step(.1);
   expect(world.pose(id).positionMm[2]).toBeLessThan(initial.positionMm[2]);
  }finally{world.dispose();shapeCache.clear();}
 });
 it('reuses parked compounds and releases them without invalidating a live world',async()=>{
  const doc=structuredClone(createPresetDocument('box')),id=doc.roots[0];
  doc.nodes[id].transform.position[2]=70;
  const geometry=kernel.evaluate(doc),prepared=await prepareDocumentCollisions(doc,geometry,kernel);
  let compounds=0;
  const engine=Object.create(J);
  engine.StaticCompoundShapeSettings=new Proxy(J.StaticCompoundShapeSettings,{construct(target,args){
   compounds++;
   return Reflect.construct(target,args);
  }});
  const shapeCache=createPhysicsShapeCache();
  const options={J:engine,shapeCache};
  let world=await createPhysicsWorld(doc,geometry,prepared,options);
  try{
   const initial=world.pose(id);
   world.step(.1);
   const moved=world.pose(id);
   world.dispose();
   world=await createPhysicsWorld(doc,geometry,prepared,options);
   expect(compounds).toBe(1);
   expect(world.pose(id)).toEqual(initial);
   shapeCache.clear();
   world.step(.1);
   expect(world.pose(id)).toEqual(moved);
   world.dispose();
   world=await createPhysicsWorld(doc,geometry,prepared,options);
   expect(compounds).toBe(2);
   const replacement=await prepareDocumentCollisions(doc,geometry,kernel);
   world.dispose();
   world=await createPhysicsWorld(doc,geometry,replacement,options);
   expect(compounds).toBe(3);
   replacement.get(id)!.hulls[0].positions[0]+=1;
   await expect(createPhysicsWorld(doc,geometry,replacement,options)).rejects.toThrow('missing or stale');
   expect(compounds).toBe(3);
  }finally{world.dispose();shapeCache.clear();}
 });
 it('qualifies parametric extrusions and refuses old collision proofs after sketch recomputation',async()=>{
  const s=createCadSession();s.setParametric({version:1,parameters:{width:{expression:'20',unit:'mm'}},bindings:[]});const id=s.addSketchExtrusion({kind:'rectangle',id:'profile',width:'width',depth:10},{distance:'width / 2'});s.update(id,{transform:{position:[0,0,50],rotation:[0,0,0],scale:[1,1,1]}});
  const before=kernel.evaluate(s.state.document),old=await prepareDocumentCollisions(s.state.document,before,kernel);
  const p=structuredClone(s.state.document.parametric!);p.parameters.width.expression='40';s.setParametric(p);const result=kernel.evaluate(s.state.document);expect(solidMassProperties(result.bodies[0],1050).massKg).toBeCloseTo(.0084,10);
  await expect(createPhysicsWorld(s.state.document,result,old,{J})).rejects.toThrow();const prepared=await prepareDocumentCollisions(s.state.document,result,kernel),world=await createPhysicsWorld(s.state.document,result,prepared,{J});try{for(let i=0;i<200;i++)world.step();expect(world.geometryBoundsMm(id).min[2]).toBeGreaterThan(-.25);}finally{world.dispose();}
 });

 it('qualifies edited screw threads and a bent heart against their regenerated solids',async()=>{
  for(const preset of ['screw','heart'] as const){const recipe=defaultGenerator(preset)!;if(preset==='screw'){recipe.values.pitch=2.5;recipe.values.starts=2;recipe.values.hand=-1;}else recipe.values.bend=30;
   const doc=createPresetDocument(preset,'BW',{recipe});doc.nodes[doc.roots[0]].transform.position[2]=60;
   const result=kernel.evaluate(doc),prepared=await prepareDocumentCollisions(doc,result,kernel),world=await createPhysicsWorld(doc,result,prepared,{J,mode:'rigid-preview',ground:false});
   try{world.step(.1);expect(world.pose(doc.roots[0]).positionMm.every(Number.isFinite)).toBe(true);expect(prepared.get(doc.roots[0])!.certificate.relativeError).toBeLessThan(.02);}finally{world.dispose();}
  }
 },120_000);
 it('requires fresh collision qualification after a driving parameter changes',async()=>{
  const s=createCadSession(),id=s.add({kind:'box',size:[20,20,10]},{transform:{position:[0,0,50],rotation:[0,0,0],scale:[1,1,1]}});
  s.setParametric({version:1,parameters:{width:{expression:'20',unit:'mm'}},bindings:[{nodeId:id,property:'width',expression:'width'}]});
  const before=kernel.evaluate(s.state.document),old=await prepareDocumentCollisions(s.state.document,before,kernel);
  const d=structuredClone(s.state.document.parametric!);d.parameters.width.expression='40';s.setParametric(d);const result=kernel.evaluate(s.state.document);
  expect(solidMassProperties(result.bodies[0],1050).massKg).toBeCloseTo(.0084,10);
  await expect(createPhysicsWorld(s.state.document,before,old,{J})).rejects.toThrow('stale');
  await expect(createPhysicsWorld(s.state.document,result,old,{J})).rejects.toThrow();
  const prepared=await prepareDocumentCollisions(s.state.document,result,kernel),world=await createPhysicsWorld(s.state.document,result,prepared,{J});
  try{for(let i=0;i<200;i++)world.step();expect(world.geometryBoundsMm(id).min[2]).toBeGreaterThan(-.25);}finally{world.dispose();}
 });
 it('computes mass, center and inertia from actual solid geometry in SI units',()=>{
  const doc=structuredClone(createPresetDocument('box'));const node=doc.nodes[doc.roots[0]];if(node.kind!=='box')throw Error('fixture');node.size=[10,20,30];node.transform.position=[10000,-2000,45];const body=kernel.evaluate(doc).bodies[0],p=solidMassProperties(body,1050);expect(p.massKg).toBeCloseTo(.0063,10);[10,-2,.045].forEach((v,i)=>expect(p.centerM[i]).toBeCloseTo(v,10));expect(p.inertiaKgM2[0][0]).toBeCloseTo(.0063*(.02**2+.03**2)/12,12);expect(p.inertiaKgM2[0][1]).toBeCloseTo(0,12);
 });
 it('drops a box at 200 Hz onto the floor, refuses stale geometry and disposes on the debug build',async()=>{
  const doc=structuredClone(createPresetDocument('box'));doc.nodes[doc.roots[0]].transform.position[2]=70;const result=kernel.evaluate(doc),prepared=await prepareDocumentCollisions(doc,result,kernel);const world=await createPhysicsWorld(doc,result,prepared,{J});for(let i=0;i<200;i++)world.step();expect(world.pose(doc.roots[0]).positionMm[2]).toBeCloseTo(-60.02,1);expect(()=>world.step(.001)).toThrow('1/200');world.dispose();world.dispose();expect(()=>world.pose(doc.roots[0])).toThrow('disposed');doc.nodes[doc.roots[0]].transform.position[0]=10;await expect(createPhysicsWorld(doc,result,prepared,{J})).rejects.toThrow('stale');
 });
 it('preserves a tube bore in actual Jolt ray queries instead of filling it with a hull',async()=>{
  const doc=structuredClone(createPresetDocument('tube'));doc.nodes[doc.roots[0]].transform.position[2]=70;const result=kernel.evaluate(doc),prepared=await prepareDocumentCollisions(doc,result,kernel);expect(prepared.get(doc.roots[0])!.certificate.relativeError).toBeLessThan(.005);const world=await createPhysicsWorld(doc,result,prepared,{J,ground:false});try{expect(world.raycast([0,0,100],[0,0,40])).toBeNull();expect(world.raycast([30,1,70],[0,1,70])?.bodyId).toBe(doc.roots[0]);for(let i=0;i<20;i++)world.step();expect(world.pose(doc.roots[0]).positionMm[2]).toBeLessThan(0);}finally{world.dispose();}
 });
 it('builds an articulated hinge with separate bodies and keeps its pivot while rotating a leaf',async()=>{
  const doc=structuredClone(createPresetDocument('hinge'));
  for(const id of doc.roots)doc.nodes[id].transform.position[2]=70;
  doc.nodes[doc.roots[0]].physics!.motion='static';
  const leaf=doc.roots[1],joint=doc.joints![0].id;
  const result=kernel.evaluate(doc),prepared=await prepareDocumentCollisions(doc,result,kernel);
  const m=solidMassProperties(result.bodies.find(b=>b.id===leaf)!,doc.nodes[leaf].physics!.densityKgM3);
  const [x,y]=m.centerM,iz=m.inertiaKgM2[2][2];
  const world=await createPhysicsWorld(doc,result,prepared,{J,ground:false});
  try{
   // Spin with the centre initially at rest. The pin impulse conserves
   // angular momentum about Z but must accelerate the centre of mass.
   const projected=iz/(iz+m.massKg*(x*x+y*y));
   world.setAngularVelocity(leaf,[0,0,1]);
   world.step();
   expect(world.angularVelocity(leaf)[2]).toBeCloseTo(projected,4);
   for(let i=1;i<50;i++)world.step();
   const angle=world.hingeAngle(joint);
   expect(angle).toBeCloseTo(.25*projected,4);
   // Supplying the matching tangential velocity preserves the full spin.
   const c=Math.cos(angle),s=Math.sin(angle);
   world.setAngularVelocity(leaf,[0,0,1]);
   world.setLinearVelocity(leaf,[-1000*(s*x+c*y),1000*(c*x-s*y),0]);
   for(let i=0;i<50;i++)world.step();
   expect(world.hingeAngle(joint)-angle).toBeCloseTo(.25,3);
   expect(Math.abs(world.pose(leaf).positionMm[2])).toBeLessThan(.1);
  }finally{world.dispose();}
 });
 it('provides collision-ready coil geometry but refuses to claim an unconfigured elastic mechanism',async()=>{
  const doc=structuredClone(createPresetDocument('spring'));doc.nodes[doc.roots[0]].transform.position[2]=70;const result=kernel.evaluate(doc),prepared=await prepareDocumentCollisions(doc,result,kernel);expect(prepared.get(doc.roots[0])!.certificate.relativeError).toBeLessThan(.02);await expect(createPhysicsWorld(doc,result,prepared,{J})).rejects.toThrow('qualified mechanical model');const world=await createPhysicsWorld(doc,result,prepared,{J,mode:'rigid-preview',ground:false});try{world.step(.1);expect(world.pose(doc.roots[0]).positionMm[2]).toBeLessThan(-40);}finally{world.dispose();}
 });
 it('excludes ruler helpers and rejects malformed body metadata before native allocation',async()=>{
  const doc=createPresetDocument('ruler');const result=kernel.evaluate(doc);expect((await prepareDocumentCollisions(doc,result,kernel)).size).toBe(0);await expect(createPhysicsWorld(doc,result,new Map(),{J})).rejects.toThrow('no physical');
 });
});

it('keeps millimetre knurl tips above the floor and rejects tampered collider buffers',async()=>{
 const doc=structuredClone(createPresetDocument('knurl'));doc.nodes[doc.roots[0]].transform.position[2]=70;const result=kernel.evaluate(doc),prepared=await prepareDocumentCollisions(doc,result,kernel);const world=await createPhysicsWorld(doc,result,prepared,{J});try{for(let i=0;i<200;i++)world.step();expect(world.geometryBoundsMm(doc.roots[0]).min[2]).toBeGreaterThan(-.1);}finally{world.dispose();}
 const asset=prepared.get(doc.roots[0])!;expect(Object.isFrozen(asset.certificate)).toBe(true);asset.hulls[0].positions[0]+=1;await expect(createPhysicsWorld(doc,result,prepared,{J})).rejects.toThrow('missing or stale');
},120_000);


it('qualifies coded CSG against its actual mesh and requires fresh proof after local parameter edits',async()=>{
 const s=createCadSession(),id=s.addCode(defaultCodeProgram());s.update(id,{transform:{position:[0,0,60],rotation:[0,0,0],scale:[1,1,1]}});const original=kernel.evaluate(s.state.document),old=await prepareDocumentCollisions(s.state.document,original,kernel);const p=defaultCodeProgram();p.parameters.width='80';s.updateCode(id,p);const result=kernel.evaluate(s.state.document);expect(result.volume).toBeGreaterThan(original.volume);expect(solidMassProperties(result.bodies[0],1050).massKg).toBeCloseTo(result.volume*1050e-9,9);
 await expect(createPhysicsWorld(s.state.document,result,old,{J})).rejects.toThrow();const prepared=await prepareDocumentCollisions(s.state.document,result,kernel),world=await createPhysicsWorld(s.state.document,result,prepared,{J});try{for(let step=0;step<200;step++)world.step();expect(world.geometryBoundsMm(id).min[2]).toBeGreaterThan(-.25);}finally{world.dispose();}
},120_000);

it('qualifies imported taper/hull/control-flow solids with real mass and refuses stale collision certificates',async()=>{
 const s=createCadSession(),p=importOpenSCAD('height=12; hull(){for(i=[0:1])translate([i*5,0,0])cylinder(h=height,r1=5,r2=2,$fn=24); cube([3,3,3]);}'),id=s.addCode(p);s.update(id,{transform:{position:[0,0,60],rotation:[0,0,0],scale:[1,1,1]}});
 const original=kernel.evaluate(s.state.document),old=await prepareDocumentCollisions(s.state.document,original,kernel);p.parameters.height='20';s.updateCode(id,p);
 const changed=kernel.evaluate(s.state.document);expect(solidMassProperties(changed.bodies[0],1050).massKg).toBeCloseTo(changed.volume*1050e-9,9);await expect(createPhysicsWorld(s.state.document,changed,old,{J})).rejects.toThrow();
 const prepared=await prepareDocumentCollisions(s.state.document,changed,kernel),world=await createPhysicsWorld(s.state.document,changed,prepared,{J});try{for(let i=0;i<200;i++)world.step();expect(world.geometryBoundsMm(id).min[2]).toBeGreaterThan(-.25);}finally{world.dispose();}
},120_000);
it('qualifies imported profile holes and partial revolutions and preserves their empty space in Jolt',async()=>{
 for(const source of ['linear_extrude(10)difference(){square([20,20],true);circle(4,$fn=16);}','rotate_extrude(angle=180,$fn=24)translate([8,0])square([3,10]);']){
  const session=createCadSession(),id=session.addCode(importOpenSCAD(source)),doc=session.state.document,result=kernel.evaluate(doc),prepared=await prepareDocumentCollisions(doc,result,kernel);expect(prepared.get(id)!.certificate.relativeError).toBeLessThan(.02);
  const world=await createPhysicsWorld(doc,result,prepared,{J,ground:false});try{expect(world.raycast([0,0,20],[0,0,-5])).toBeNull();expect(world.raycast([9,1,20],[9,1,-5])?.bodyId).toBe(id);world.step();}finally{world.dispose();session.dispose();}
 }
});
it('qualifies imported font contours without filling their counter and invalidates stale colliders after a live size edit',async()=>{
 const session=createCadSession(),program=importOpenSCAD('size=10;linear_extrude(3)text("O",size=size,halign="center",valign="center");'),id=session.addCode(program),doc=session.state.document,result=kernel.evaluate(doc),prepared=await prepareDocumentCollisions(doc,result,kernel),world=await createPhysicsWorld(doc,result,prepared,{J,ground:false});
 try{expect(world.raycast([0,0,10],[0,0,-5])).toBeNull();const side=result.bodies[0].bounds.max[0]*.92;expect(world.raycast([side,0,10],[side,0,-5])?.bodyId).toBe(id);expect(solidMassProperties(result.bodies[0],1050).massKg).toBeCloseTo(result.volume*1050e-9,10);world.step();}finally{world.dispose();}
 program.parameters.size='20';session.updateCode(id,program);const changed=kernel.evaluate(session.state.document);await expect(createPhysicsWorld(session.state.document,changed,prepared,{J,ground:false})).rejects.toThrow();session.dispose();
});
it('keeps Solid/Hole Union cutouts empty in Jolt and never simulates a loose cutter',async()=>{
 const s=createCadSession(),a=s.add({kind:'box',size:[20,20,6]}),b=s.add({kind:'box',size:[6,6,12]});s.setRole('hole',[b]);let result=kernel.evaluate(s.state.document),prepared=await prepareDocumentCollisions(s.state.document,result,kernel);expect([...prepared.keys()]).toEqual([a]);const id=s.combine('union',[b,a]);result=kernel.evaluate(s.state.document);prepared=await prepareDocumentCollisions(s.state.document,result,kernel);const world=await createPhysicsWorld(s.state.document,result,prepared,{J,ground:false});try{expect(world.raycast([0,0,20],[0,0,-20])).toBeNull();expect(world.raycast([8,0,20],[8,0,-20])?.bodyId).toBe(id);}finally{world.dispose();s.dispose();}
});
it('keeps resized profile cutouts empty in Jolt and invalidates collision preparation after resizing',async()=>{
 const session=createCadSession(),program=importOpenSCAD('width=20;linear_extrude(2)resize([width,10])difference(){square([4,4]);translate([1,1])square([2,2]);}'),id=session.addCode(program),doc=session.state.document,result=kernel.evaluate(doc),prepared=await prepareDocumentCollisions(doc,result,kernel),world=await createPhysicsWorld(doc,result,prepared,{J,ground:false});
 try{expect(result.volume).toBeCloseTo(300);expect(solidMassProperties(result.bodies[0],1050).massKg).toBeCloseTo(.000315,10);expect(world.raycast([10,5,10],[10,5,-5])).toBeNull();expect(world.raycast([2,2,10],[2,2,-5])?.bodyId).toBe(id);}finally{world.dispose();}
 program.parameters.width='30';session.updateCode(id,program);const changed=kernel.evaluate(session.state.document);expect(changed.volume).toBeCloseTo(450);await expect(createPhysicsWorld(session.state.document,changed,prepared,{J,ground:false})).rejects.toThrow();session.dispose();
});
it('qualifies loft CSG cutouts in Jolt and invalidates colliders after a loft dimension edit',async()=>{
 const session=createCadSession(),program={version:1 as const,language:'brickwright-cad-script' as const,parameters:{},source:'param height: mm = 20;return subtract(loft([[[0,0,0],[10,0,0],[10,10,0],[0,10,0]],[[0,0,height],[10,0,height],[10,10,height],[0,10,height]]]),move([5,5,height/2],box(2,2,100)));'},id=session.addCode(program),result=kernel.evaluate(session.state.document),prepared=await prepareDocumentCollisions(session.state.document,result,kernel),world=await createPhysicsWorld(session.state.document,result,prepared,{J,ground:false});
 try{expect(result.volume).toBeCloseTo(1920);expect(solidMassProperties(result.bodies[0],1050).massKg).toBeCloseTo(.002016,10);expect(world.raycast([5,5,40],[5,5,-5])).toBeNull();expect(world.raycast([2,2,40],[2,2,-5])?.bodyId).toBe(id);}finally{world.dispose();}
 session.updateCode(id,{...program,parameters:{height:'30'}});const changed=kernel.evaluate(session.state.document);expect(changed.volume).toBeCloseTo(2880);await expect(createPhysicsWorld(session.state.document,changed,prepared,{J,ground:false})).rejects.toThrow();session.dispose();
});
it('keeps an elliptical taper bore open in real Jolt collision geometry',async()=>{
 const session=createCadSession(),program={version:1 as const,language:'brickwright-cad-script' as const,parameters:{},source:'return subtract(ellipticFrustum(5,3,2,4,12,24),cylinder(.8,30,24));'},id=session.addCode(program),result=kernel.evaluate(session.state.document),prepared=await prepareDocumentCollisions(session.state.document,result,kernel),world=await createPhysicsWorld(session.state.document,result,prepared,{J,ground:false});try{expect(world.raycast([0,0,20],[0,0,-20])).toBeNull();expect(world.raycast([1.5,0,20],[1.5,0,-20])?.bodyId).toBe(id);expect(solidMassProperties(result.bodies[0],1050).massKg).toBeCloseTo(result.volume*1050e-9,10);}finally{world.dispose();session.dispose();}
});
for(const preset of ['hex-head-screw','socket-head-screw','countersunk-screw','pan-head-screw'])it(`qualifies ${preset} without filling its drive recess`,async()=>{
 const doc=createPresetDocument(preset),id=doc.roots[0],recipe=doc.nodes[id].generator!,p=recipe.values,h=recipe.headStyle==='countersunk'?(p.headDiameter/2-p.diameter/2-p.threadDepth)/Math.tan(recipe.headAngle!*Math.PI/360):p.headHeight,result=kernel.evaluate(doc),prepared=await prepareDocumentCollisions(doc,result,kernel),world=await createPhysicsWorld(doc,result,prepared,{J,ground:false,mode:'rigid-preview'});try{const hit=world.raycast([0,0,h+2],[0,0,h-recipe.driveDepth!+.3]);if(recipe.driveStyle==='none')expect(hit?.bodyId).toBe(id);else expect(hit).toBeNull();expect(world.raycast([3.8,3.8,h+2],[3.8,3.8,.1])?.bodyId).toBe(id);expect(solidMassProperties(result.bodies[0],1050).massKg).toBeCloseTo(result.volume*1050e-9,10);}finally{world.dispose();}
},120_000);
it('keeps torus openings and rounded cap boundaries in real Jolt colliders',async()=>{
 for(const [source,miss,hit]of [
  ['return torus(6,1,16,24);',[[0,0,10],[0,0,-10]],[[6,0,10],[6,0,-10]]],
  ['return roundedCylinder(4,12,1,24);',[[3.9,0,7],[3.9,0,5.9]],[[0,0,7],[0,0,-7]]],
 ]as const){const s=createCadSession(),id=s.addCode({version:1,language:'brickwright-cad-script',parameters:{},source}),g=kernel.evaluate(s.state.document),proof=await prepareDocumentCollisions(s.state.document,g,kernel),world=await createPhysicsWorld(s.state.document,g,proof,{J,ground:false});try{const center=(g.bodies[0].bounds.min[2]+g.bodies[0].bounds.max[2])/2,toWorld=(p:readonly number[]):[number,number,number]=>[p[0],p[1],p[2]+center];expect(world.raycast(toWorld(miss[0]),toWorld(miss[1])),source).toBeNull();expect(world.raycast(toWorld(hit[0]),toWorld(hit[1]))?.bodyId,source).toBe(id);expect(solidMassProperties(g.bodies[0],1050).massKg).toBeCloseTo(g.volume*1050e-9,10);if(source.includes('roundedCylinder'))for(const x of [0,.1,1,2,3]){const seam=world.raycast([x,0,8],[x,0,-8]);expect(seam?.bodyId,'ray on shared hull bound').toBe(id);expect(seam!.fraction).toBeGreaterThan(.12);expect(seam!.fraction).toBeLessThan(.18);}}finally{world.dispose();s.dispose();}}
});
it('preserves angular taper boundaries and a bore in real Jolt geometry',async()=>{
 const s=createCadSession(),id=s.addCode({version:1,language:'brickwright-cad-script',parameters:{},source:'return subtract(ellipticFrustum(5,3,2,4,8,24,0,90),move([1,1,0],cylinder(.25,20,24)));'}),g=kernel.evaluate(s.state.document),proof=await prepareDocumentCollisions(s.state.document,g,kernel),world=await createPhysicsWorld(s.state.document,g,proof,{J,ground:false});try{expect(world.raycast([-1,1,10],[-1,1,-10])).toBeNull();expect(world.raycast([1,1,10],[1,1,-10])).toBeNull();expect(world.raycast([.5,.5,10],[.5,.5,-10])?.bodyId).toBe(id);expect(solidMassProperties(g.bodies[0],1050).massKg).toBeCloseTo(g.volume*1050e-9,10);}finally{world.dispose();s.dispose();}
});

it('qualifies the 32-sector angular bore without a lossy compound-mesh roundtrip',async()=>{
 const s=createCadSession();let world;try{const id=s.addCode({version:1,language:'brickwright-cad-script',parameters:{},source:'return subtract(ellipticFrustum(5,3,2,4,8,32,0,90),move([1,1,0],cylinder(.25,20,24)));'}),g=kernel.evaluate(s.state.document),proof=await prepareDocumentCollisions(s.state.document,g,kernel);expect(proof.get(id)!.certificate.relativeError).toBeLessThan(.02);world=await createPhysicsWorld(s.state.document,g,proof,{J,ground:false});expect(world.raycast([1,1,10],[1,1,-10])).toBeNull();expect(world.raycast([.5,.5,10],[.5,.5,-10])?.bodyId).toBe(id);}finally{world?.dispose();s.dispose();}
});

it('drives a hinge with finite torque, reverses, brakes and rejects invalid commands',async()=>{
 const doc=structuredClone(createPresetDocument('hinge'));for(const id of doc.roots)doc.nodes[id].transform.position[2]=70;doc.nodes[doc.roots[0]].physics!.motion='static';const before=JSON.stringify(doc),result=kernel.evaluate(doc),prepared=await prepareDocumentCollisions(doc,result,kernel),world=await createPhysicsWorld(doc,result,prepared,{J,ground:false});
 try{const id=doc.joints!.find(j=>j.kind==='hinge')!.id;world.setHingeMotor(id,1,.02);for(let i=0;i<40;i++)world.step();const a=world.hingeAngle(id);expect(Math.abs(a)).toBeGreaterThan(.05);world.setHingeMotor(id,-1,.02);for(let i=0;i<80;i++)world.step();expect(world.hingeAngle(id)*Math.sign(a)).toBeLessThan(0);world.stopHingeMotor(id);for(let i=0;i<40;i++)world.step();expect(Math.hypot(...world.angularVelocity(doc.roots[1]))).toBeLessThan(.2);expect(()=>world.setHingeMotor(id,NaN,.02)).toThrow();expect(()=>world.setHingeMotor(id,1,0)).toThrow();expect(()=>world.setHingeMotor('absent',1,.02)).toThrow();expect(JSON.stringify(doc)).toBe(before);}finally{world.dispose();}
});
