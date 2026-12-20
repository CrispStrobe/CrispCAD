// SPDX-License-Identifier: BSD-3-Clause
import {describe,expect,it} from 'vitest';
import {computeAlignOffsets,computeDistributeOffsets,createCadSession,createCommandRunner,identityTransform,measureBoxDistance,measurePointDistance} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';

describe('Align & Distribute (P44a)',()=>{
 it('computes exact min, center, and max alignment offsets',()=>{
  const boxes=[
   {id:'a',min:[0,0,0] as const,max:[10,10,10] as const},
   {id:'b',min:[20,5,4] as const,max:[40,15,24] as const},
  ];
  const minX=computeAlignOffsets(boxes,'x','min');
  expect(minX.get('a')).toBeCloseTo(0,9);
  expect(minX.get('b')).toBeCloseTo(-20,9);
  const centerX=computeAlignOffsets(boxes,'x','center');
  // Collective X range is [0, 40], center = 20. Box a center=5 (+15), box b center=30 (-10).
  expect(centerX.get('a')).toBeCloseTo(15,9);
  expect(centerX.get('b')).toBeCloseTo(-10,9);
  const maxZ=computeAlignOffsets(boxes,'z','max');
  expect(maxZ.get('a')).toBeCloseTo(14,9);
  expect(maxZ.get('b')).toBeCloseTo(0,9);
 });

 it('distributes 3+ bodies evenly by gaps or centers while keeping outer bodies fixed',()=>{
  const boxes=[
   {id:'left',min:[0,0,0] as const,max:[10,10,10] as const},
   {id:'mid',min:[12,0,0] as const,max:[22,10,10] as const},
   {id:'right',min:[50,0,0] as const,max:[60,10,10] as const},
  ];
  // Outer gap span: left.max=10 to right.min=50 -> 40 mm, mid width=10 -> 15 mm gap each side -> mid.min=25 (delta +13).
  const gaps=computeDistributeOffsets(boxes,'x','gaps');
  expect(gaps.get('left')).toBe(0);
  expect(gaps.get('mid')).toBeCloseTo(13,9);
  expect(gaps.get('right')).toBe(0);
  const centers=computeDistributeOffsets(boxes,'x','centers');
  expect(centers.get('left')).toBe(0);
  expect(centers.get('mid')).toBeCloseTo(13,9);
  expect(centers.get('right')).toBe(0);
 });

 it('runs align and distribute commands through CommandRunner in one Undo step each',async()=>{
  const kernel=await createGeometryKernel();
  const session=createCadSession();
  const a=session.add({kind:'box',size:[10,10,10]},{name:'A',transform:{...identityTransform(),position:[0,0,5]}});
  const b=session.add({kind:'box',size:[20,10,10]},{name:'B',transform:{...identityTransform(),position:[15,20,15]}});
  const c=session.add({kind:'box',size:[10,10,10]},{name:'C',transform:{...identityTransform(),position:[60,-10,5]}});
  const runner=createCommandRunner(session,{
   edit:{bounds:async doc=>kernel.evaluate(doc).bodies.map(body=>({id:body.id,bounds:body.bounds}))},
  });
  const aligned=await runner.runAsync('align z min A B C');
  expect(aligned.output).toMatch(/Aligned A, B, C on Z \(min\)/);
  const eval1=kernel.evaluate(session.state.document).bodies;
  expect(eval1.find(x=>x.id===b)!.bounds.min[2]).toBeCloseTo(0,5);
  // Distribute along X with equal gaps
  const dist=await runner.runAsync('distribute x gaps A B C');
  expect(dist.output).toMatch(/Distributed A, B, C along X \(gaps\)/);
  const eval2=kernel.evaluate(session.state.document).bodies;
  const bA=eval2.find(x=>x.id===a)!.bounds,bB=eval2.find(x=>x.id===b)!.bounds,bC=eval2.find(x=>x.id===c)!.bounds;
  expect(bB.min[0]-bA.max[0]).toBeCloseTo(bC.min[0]-bB.max[0],5);
  // Single Undo reverts distribute
  session.undo();
  expect(session.state.document.nodes[b].transform.position[0]).toBeCloseTo(15,5);
 });

 it('measures point-to-point and body-to-body distances (P44b)',async()=>{
  const m=measurePointDistance([0,0,0],[3,4,12]);
  expect(m.distance).toBeCloseTo(13,9);
  expect([m.dx,m.dy,m.dz]).toEqual([3,4,12]);
  const gap=measureBoxDistance({id:'a',min:[0,0,0],max:[10,10,10]},{id:'b',min:[20,0,0],max:[30,10,10]});
  expect(gap.distance).toBeCloseTo(20,9);
  expect(gap.clearance).toBeCloseTo(10,9);
  const kernel=await createGeometryKernel();
  const session=createCadSession();
  session.add({kind:'box',size:[10,10,10]},{name:'A',transform:{...identityTransform(),position:[0,0,5]}});
  session.add({kind:'box',size:[10,10,10]},{name:'B',transform:{...identityTransform(),position:[25,0,5]}});
  const runner=createCommandRunner(session,{
   edit:{bounds:async doc=>kernel.evaluate(doc).bodies.map(body=>({id:body.id,bounds:body.bounds}))},
  });
  const pts=await runner.runAsync('distance 0,0,0 3,4,0');
  expect(pts.output).toContain('Distance: 5 mm');
  const bodies=await runner.runAsync('distance A B');
  expect(bodies.output).toContain('center distance 25 mm');
  expect(bodies.output).toContain('box clearance 15 mm');
 });

 it('creates extruded 3D text via the text CLI command (P44c)',async()=>{
  const kernel=await createGeometryKernel();
  const session=createCadSession();
  const runner=createCommandRunner(session);
  const res=await runner.runAsync('text "CAD" 14 4 --font sans --name Logo');
  expect(res.output).toMatch(/Added 3D text Logo \(14 mm, height 4 mm, sans\)/);
  const evaluated=kernel.evaluate(session.state.document);
  expect(evaluated.bodies).toHaveLength(1);
  expect(evaluated.bodies[0].volume).toBeGreaterThan(50);
  expect(evaluated.bodies[0].bounds.max[2]-evaluated.bodies[0].bounds.min[2]).toBeCloseTo(4,3);
 });
});
