// SPDX-License-Identifier: BSD-3-Clause
import {describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';

describe('Sketch Loft & Path Sweep (P44f)',()=>{
 it('lofts between two dissimilar closed sketches (rectangle to circle) and supports smoothLoft for 3+ sketches',async()=>{
  const kernel=await createGeometryKernel();
  const session=createCadSession();
  session.addSketch({kind:'rectangle',id:'r1',width:20,depth:20},{name:'BaseRect',plane:'XY'});
  session.addSketch({kind:'circle',id:'c1',radius:8,segments:24},{name:'MidCircle',plane:'XY'});
  session.addSketch({kind:'circle',id:'c2',radius:12,segments:24},{name:'TopCircle',plane:'XY'});
  const runner=createCommandRunner(session);
  const res=await runner.runAsync('loft BaseRect TopCircle --step 30 --name Transition');
  expect(res.output).toMatch(/Lofted 2 sketches into Transition/);
  const eval1=kernel.evaluate(session.state.document);
  expect(eval1.bodies).toHaveLength(1);
  expect(eval1.bodies[0].volume).toBeGreaterThan(8000);
  expect(eval1.bodies[0].bounds.max[2]-eval1.bodies[0].bounds.min[2]).toBeCloseTo(30,2);

  // 3-section smoothLoft
  const smooth=await runner.runAsync('loft BaseRect MidCircle TopCircle --heights 0,15,30 --smooth --name Vase');
  expect(smooth.output).toMatch(/Lofted 3 sketches into Vase/);
  expect(session.state.document.version).toBeGreaterThanOrEqual(43);
  const eval2=kernel.evaluate(session.state.document);
  expect(eval2.bodies.find(b=>b.name==='Vase')!.volume).toBeGreaterThan(7000);
 });

 it('sweeps a closed profile sketch along a curved XZ path sketch into a valid solid',async()=>{
  const kernel=await createGeometryKernel();
  const session=createCadSession();
  session.addSketch({kind:'circle',id:'prof',radius:4,segments:16},{name:'PipeProfile',plane:'XY'});
  session.addSketch({kind:'path',id:'rail',points:[[0,0],[15,0],[25,10],[35,20]]},{name:'PipeRail',plane:'XZ'});
  const runner=createCommandRunner(session);
  const res=await runner.runAsync('sweep-path PipeProfile PipeRail --steps 12 --name Elbow');
  expect(res.output).toMatch(/Swept PipeProfile along PipeRail into Elbow/);
  const evaluated=kernel.evaluate(session.state.document);
  expect(evaluated.bodies).toHaveLength(1);
  expect(evaluated.bodies[0].volume).toBeGreaterThan(1500);
 });
});
