// SPDX-License-Identifier: BSD-3-Clause
// kernelCAD assembly conversion (P9): connector placement (`connect`), tree-FK mates (`revolute`,
// `prismatic`, `fastened`, `ball`) with zero and nonzero poses, and CrispCAD CadJoint mapping.
import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it} from 'vitest';
import {importKernelCADFile,validateDocument} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';

let kernel:GeometryKernel;
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});});

describe('kernelCAD assemblies: connect and mates (P9)',()=>{
 it('places parts chained by opts.connect within 1e-6 mm and emits fixed joints',async()=>{
  const source=`
   const arm = assembly('two-link connector arm');
   const base = arm.part('base', box(30, 30, 8), {
    at: [0, 0, 0],
    connectors: { shoulder: { origin: [15, 15, 8], axis: [0, 0, 1] } },
   });
   const link = arm.part('link', box(80, 10, 6), {
    connectors: {
     root: { origin: [0, 5, 0], axis: [0, 0, 1] },
     wrist: { origin: [80, 5, 6], axis: [0, 0, 1] },
    },
    connect: { connector: 'root', to: base.connector('shoulder'), name: 'shoulder-fixed' },
   });
   const tool = arm.part('tool', cylinder(12, 5), {
    connectors: { mount: { origin: [0, 0, 0], axis: [0, 0, 1] } },
    connect: { connector: 'mount', to: link.connector('wrist'), name: 'wrist-fixed' },
   });
   arm.connect('tool-inspection', link.connector('wrist'), tool.connector('mount'));
   return arm.model();
  `;
  const {fragment}=await importKernelCADFile('two-link.kcad.ts',source,{},{ownWork:true});
  validateDocument(fragment);
  expect(fragment.roots).toHaveLength(3);
  expect(fragment.joints).toHaveLength(2);
  expect(fragment.joints!.map(j=>j.kind)).toEqual(['fixed','fixed']);
  expect(fragment.joints![0].anchorA).toEqual([15,15,8]);
  expect(fragment.joints![1].anchorA).toEqual([95,15,14]);

  const evalRes=kernel.evaluate(fragment);
  const byName=(suffix:string)=>evalRes.bodies.find(b=>b.name.endsWith(suffix))!;
  const baseB=byName('base'),linkB=byName('link'),toolB=byName('tool');
  expect(baseB.bounds.min).toEqual([0,0,0]);
  expect(baseB.bounds.max).toEqual([30,30,8]);
  // link placed at [15, 10, 8], size [80, 10, 6] => [15..95, 10..20, 8..14]
  for(let i=0;i<3;i++){
   expect(Math.abs(linkB.bounds.min[i]-[15,10,8][i])).toBeLessThan(1e-6);
   expect(Math.abs(linkB.bounds.max[i]-[95,20,14][i])).toBeLessThan(1e-6);
  }
  // tool cylinder(12, 5) placed at [95, 15, 14] => [90..100, 10..20, 14..26]
  for(let i=0;i<3;i++){
   expect(Math.abs(toolB.bounds.min[i]-[90,10,14][i])).toBeLessThan(1e-4);
   expect(Math.abs(toolB.bounds.max[i]-[100,20,26][i])).toBeLessThan(1e-4);
  }
 });

 it('places mated parts at zero pose and maps revolute limits to a CrispCAD hinge joint',async()=>{
  const source=`
   const arm = assembly('two-link-usd-arm');
   const base = arm.part('base', box(40, 40, 20, true).translate(0, 0, 10));
   const link1 = arm.part('link1', box(20, 20, 100, true).translate(0, 0, 50));
   base.connector('shoulder', { type: 'axis', origin: { kind: 'vec3', value: [0, 0, 20] }, axis: [0, 0, 1] });
   link1.connector('shoulder', { type: 'axis', origin: { kind: 'vec3', value: [0, 0, 0] }, axis: [0, 0, 1] });
   arm.mate('shoulder', 'base.shoulder', 'link1.shoulder', 'revolute', { limitsDeg: [-90, 90] });
   return arm.model();
  `;
  const {fragment}=await importKernelCADFile('usd-arm.kcad.ts',source,{},{ownWork:true});
  validateDocument(fragment);
  expect(fragment.joints).toHaveLength(1);
  expect(fragment.joints![0]).toMatchObject({kind:'hinge',anchorA:[0,0,20],anchorB:[0,0,20],axisA:[0,0,1],axisB:[0,0,1]});
  expect(fragment.joints![0].limits![0]).toBeCloseTo(-Math.PI/2,9);
  expect(fragment.joints![0].limits![1]).toBeCloseTo(Math.PI/2,9);

  const evalRes=kernel.evaluate(fragment);
  const link1=evalRes.bodies.find(b=>b.name.endsWith('link1'))!;
  for(let i=0;i<3;i++){
   expect(Math.abs(link1.bounds.min[i]-[-10,-10,20][i])).toBeLessThan(1e-6);
   expect(Math.abs(link1.bounds.max[i]-[10,10,120][i])).toBeLessThan(1e-6);
  }
 });

 it('solves a nonzero revolute mate pose and a prismatic slider with limitsMm',async()=>{
  const hingeSource=`
   const arm = assembly('hinge');
   const base = arm.part('base', box(60, 40, 8));
   const lid = arm.part('lid', box(56, 30, 4));
   base.connector('hinge-axis', { type: 'axis', origin: { kind: 'vec3', value: [4, 3, 12] }, axis: [1, 0, 0] });
   lid.connector('hinge-axis', { type: 'axis', origin: { kind: 'vec3', value: [0, 2, 2] }, axis: [1, 0, 0] });
   arm.mate('lid', 'base.hinge-axis', 'lid.hinge-axis', 'revolute', { pose: 90, limitsDeg: [0, 110] });
   return arm.model();
  `;
  const hinge=await importKernelCADFile('hinge.kcad.ts',hingeSource,{},{ownWork:true});
  validateDocument(hinge.fragment);
  const lidBody=kernel.evaluate(hinge.fragment).bodies.find(b=>b.name.endsWith('lid'))!;
  expect(lidBody.volume).toBeCloseTo(56*30*4,3);
  // Lid [0..56, 0..30, 0..4] shifted by [0,-2,-2] -> [0..56, -2..28, -2..2],
  // rotated +90 deg around X -> [0..56, -2..2, -2..28], then +[4,3,12] -> [4..60, 1..5, 10..40].
  for(let i=0;i<3;i++){
   expect(Math.abs(lidBody.bounds.min[i]-[4,1,10][i])).toBeLessThan(1e-5);
   expect(Math.abs(lidBody.bounds.max[i]-[60,5,40][i])).toBeLessThan(1e-5);
  }

  const sliderSource=`
   const rail = assembly('slider');
   const track = rail.part('track', box(100, 10, 5));
   const carriage = rail.part('carriage', box(20, 10, 10));
   track.connector('slide', { type: 'axis', origin: { kind: 'vec3', value: [10, 5, 5] }, axis: [1, 0, 0] });
   carriage.connector('slide', { type: 'axis', origin: { kind: 'vec3', value: [10, 5, 0] }, axis: [1, 0, 0] });
   rail.mate('stroke', 'track.slide', 'carriage.slide', 'prismatic', { pose: 25, limitsMm: [0, 60] });
   return rail.model();
  `;
  const slider=await importKernelCADFile('slider.kcad.ts',sliderSource,{},{ownWork:true});
  validateDocument(slider.fragment);
  expect(slider.fragment.version).toBeGreaterThanOrEqual(8);
  expect(slider.fragment.joints![0]).toMatchObject({kind:'slider',limits:[0,60]});
  const carriage=kernel.evaluate(slider.fragment).bodies.find(b=>b.name.endsWith('carriage'))!;
  for(let i=0;i<3;i++){
   expect(Math.abs(carriage.bounds.min[i]-[25,0,5][i])).toBeLessThan(1e-6);
   expect(Math.abs(carriage.bounds.max[i]-[45,10,15][i])).toBeLessThan(1e-6);
  }
 });

 it('refuses conflicting at+connect and unclosable closed mate loops',async()=>{
  await expect(importKernelCADFile('bad.kcad.ts',`
   const a = assembly('a');
   const p1 = a.part('p1', box(10,10,10), { connectors: { c: { origin: [10,0,0] } } });
   a.part('p2', box(10,10,10), { at: [1,0,0], connectors: { c: { origin: [0,0,0] } }, connect: { connector: 'c', to: p1.connector('c') } });
   return a.model();
  `,{},{ownWork:true})).rejects.toThrow(/at and connect/i);

  // p1.c2 is 10 mm from c1 while p2.c2 is 15 mm from c1: geometrically impossible to close.
  await expect(importKernelCADFile('loop.kcad.ts',`
   const a = assembly('loop');
   const p1 = a.part('p1', box(10,10,10));
   const p2 = a.part('p2', box(15,10,10));
   p1.connector('c1', { type: 'axis', origin: { kind: 'vec3', value: [0,0,0] }, axis: [0,0,1] })
     .connector('c2', { type: 'axis', origin: { kind: 'vec3', value: [10,0,0] }, axis: [0,0,1] });
   p2.connector('c1', { type: 'axis', origin: { kind: 'vec3', value: [0,0,0] }, axis: [0,0,1] })
     .connector('c2', { type: 'axis', origin: { kind: 'vec3', value: [15,0,0] }, axis: [0,0,1] });
   a.mate('m1', 'p1.c1', 'p2.c1', 'revolute', { pose: 0 });
   a.mate('m2', 'p1.c2', 'p2.c2', 'revolute');
   return a.model();
  `,{},{ownWork:true})).rejects.toThrow(/closed mate loop/i);
 });

 it('solves closed kinematic mate loops (4-bar linkage and slider-crank, PLAN.md P9)',async()=>{
  // 4-bar parallelogram: ground 100 mm, crank 40 mm at 60 deg, passive coupler 100 mm, passive rocker 40 mm.
  const fourBar=`
   const m = assembly('four-bar');
   const base = m.part('base', box(100, 10, 4));
   const crank = m.part('crank', box(40, 6, 4));
   const coupler = m.part('coupler', box(100, 6, 4));
   const rocker = m.part('rocker', box(40, 6, 4));
   base.connector('A', { type: 'axis', origin: { kind: 'vec3', value: [0, 5, 4] }, axis: [0, 0, 1] })
       .connector('D', { type: 'axis', origin: { kind: 'vec3', value: [100, 5, 4] }, axis: [0, 0, 1] });
   crank.connector('A', { type: 'axis', origin: { kind: 'vec3', value: [0, 3, 0] }, axis: [0, 0, 1] })
        .connector('B', { type: 'axis', origin: { kind: 'vec3', value: [40, 3, 4] }, axis: [0, 0, 1] });
   coupler.connector('B', { type: 'axis', origin: { kind: 'vec3', value: [0, 3, 0] }, axis: [0, 0, 1] })
          .connector('C', { type: 'axis', origin: { kind: 'vec3', value: [100, 3, 0] }, axis: [0, 0, 1] });
   rocker.connector('C', { type: 'axis', origin: { kind: 'vec3', value: [40, 3, 4] }, axis: [0, 0, 1] })
         .connector('D', { type: 'axis', origin: { kind: 'vec3', value: [0, 3, 0] }, axis: [0, 0, 1] });
   m.mate('jA', 'base.A', 'crank.A', 'revolute', { pose: 60 });
   m.mate('jB', 'crank.B', 'coupler.B', 'revolute');
   m.mate('jC', 'coupler.C', 'rocker.C', 'revolute');
   m.mate('jD', 'base.D', 'rocker.D', 'revolute');
   return m.model();
  `;
  const res=await importKernelCADFile('four-bar.kcad.ts',fourBar,{},{ownWork:true});
  validateDocument(res.fragment);
  expect(res.fragment.joints).toHaveLength(4);
  const [,jB,jC]=res.fragment.joints!;
  // Crank tip B at (20, 5 + 40*sin(60°)) = (20, 39.6410), coupler end C at (120, 39.6410) for parallelogram.
  expect(jB.anchorA[0]).toBeCloseTo(20,3);
  expect(jB.anchorA[1]).toBeCloseTo(5+40*Math.sin(Math.PI/3),3);
  // Distance from C to D (100, 5) must equal rocker length 40 mm.
  expect(Math.hypot(jC.anchorA[0]-100,jC.anchorA[1]-5)).toBeCloseTo(40,3);
  // Distance from B to C must equal coupler length 100 mm.
  expect(Math.hypot(jC.anchorA[0]-jB.anchorA[0],jC.anchorA[1]-jB.anchorA[1])).toBeCloseTo(100,3);

  // Slider-crank: crank 30 mm at 90 deg, conrod 50 mm, piston sliding on +X rail -> wrist pin at x = 40 mm.
  const sliderCrank=`
   const m = assembly('slider-crank');
   const base = m.part('base', box(100, 10, 4));
   const crank = m.part('crank', box(30, 6, 4));
   const rod = m.part('rod', box(50, 6, 4));
   const piston = m.part('piston', box(10, 10, 4));
   base.connector('O', { type: 'axis', origin: { kind: 'vec3', value: [0, 5, 4] }, axis: [0, 0, 1] })
       .connector('rail', { type: 'axis', origin: { kind: 'vec3', value: [0, 5, 4] }, axis: [1, 0, 0] });
   crank.connector('O', { type: 'axis', origin: { kind: 'vec3', value: [0, 3, 0] }, axis: [0, 0, 1] })
        .connector('P', { type: 'axis', origin: { kind: 'vec3', value: [30, 3, 0] }, axis: [0, 0, 1] });
   rod.connector('P', { type: 'axis', origin: { kind: 'vec3', value: [0, 3, 0] }, axis: [0, 0, 1] })
      .connector('S', { type: 'axis', origin: { kind: 'vec3', value: [50, 3, 0] }, axis: [0, 0, 1] });
   piston.connector('rail', { type: 'axis', origin: { kind: 'vec3', value: [5, 5, 0] }, axis: [1, 0, 0] })
         .connector('wrist', { type: 'axis', origin: { kind: 'vec3', value: [5, 5, 0] }, axis: [0, 0, 1] });
   m.mate('crank-pin', 'base.O', 'crank.O', 'revolute', { pose: 90 });
   m.mate('rod-pin', 'crank.P', 'rod.P', 'revolute');
   m.mate('wrist-pin', 'rod.S', 'piston.wrist', 'revolute');
   m.mate('piston-slide', 'base.rail', 'piston.rail', 'prismatic', { limitsMm: [0, 90] });
   return m.model();
  `;
  const sc=await importKernelCADFile('slider-crank.kcad.ts',sliderCrank,{},{ownWork:true});
  validateDocument(sc.fragment);
  expect(sc.fragment.joints).toHaveLength(4);
  const wristJoint=sc.fragment.joints![2];
  // Wrist pin must lie on the rail at y = 5, x = sqrt(50^2 - 30^2) = 40 mm.
  expect(wristJoint.anchorA[0]).toBeCloseTo(40,3);
  expect(wristJoint.anchorA[1]).toBeCloseTo(5,3);
 });

 it('resolves canonical face topology connector origins and refuses arbitrary feature refs',async()=>{
  const source=`
   const stack = assembly('stack');
   const base = stack.part('base', box(40, 20, 10), {
     connectors: { top: { origin: '@kc[base/face/top]' } }
   });
   stack.part('cap', box(20, 10, 6), {
     connectors: { bottom: { origin: { kind: 'topology', ref: 'bottom' } } },
     connect: { connector: 'bottom', to: base.connector('top') }
   });
   return stack.model();
  `;
  const res=await importKernelCADFile('stack.kcad.ts',source,{},{ownWork:true});
  validateDocument(res.fragment);
  const cap=kernel.evaluate(res.fragment).bodies.find(b=>b.name.endsWith('cap'))!;
  // Base [0..40, 0..20, 0..10] top centre is (20, 10, 10); cap [0..20, 0..10, 0..6] bottom centre is (10, 5, 0)
  // -> cap shifts by (10, 5, 10) to [10..30, 5..15, 10..16].
  for(let i=0;i<3;i++){
   expect(Math.abs(cap.bounds.min[i]-[10,5,10][i])).toBeLessThan(1e-6);
   expect(Math.abs(cap.bounds.max[i]-[30,15,16][i])).toBeLessThan(1e-6);
  }
  await expect(importKernelCADFile('bad-topo.kcad.ts',`
   const a = assembly('a');
   a.part('p1', box(10, 10, 10), { connectors: { hole: { origin: '@kc[hole1/face/wall]' } } });
   return a.model();
  `,{},{ownWork:true})).rejects.toThrow(/topology connector origin/i);
 });
});
