// SPDX-License-Identifier: BSD-3-Clause
import {describe,expect,it} from 'vitest';
import {bodySteps,checkDocument,createCadSession,createCommandRunner,FEATURE_TIMELINE_DOCUMENT_VERSION} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {createExactBackend} from '@brickwright/cad-exact';

describe('Feature-Timeline Suppression & Reordering + Master-Sketch Projection (P44h, v84)',()=>{
 it('suppresses, unsuppresses, and reorders wrapper steps identically on Manifold and Exact kernels with v84 gating',async()=>{
  const manifold=await createGeometryKernel();
  const exact=await createExactBackend();
  const session=createCadSession();
  const runner=createCommandRunner(session);

  const boxId=session.add({kind:'box',size:[10,10,10]},{transform:{position:[15,0,0],rotation:[0,0,0],scale:[1,1,1]}});
  const patId=session.patternBody(boxId,{axis:'X',count:3,mode:'linear',spacing:15});
  const mirId=session.mirrorBody(patId,{plane:'YZ',offset:0});

  // Base chain: box (1000 mm³) -> pattern x3 (3000 mm³) -> mirror YZ (3000 mm³, mirrored to -X)
  expect(manifold.evaluate(session.state.document).bodies[0].volume).toBeCloseTo(3000,1);
  expect(exact.measure(session.state.document,[mirId]).bodies[0].volume).toBeCloseTo(3000,1);
  expect(manifold.evaluate(session.state.document).bodies[0].bounds.max[0]).toBeLessThan(0);

  // Suppress pattern -> volume drops to 1000 mm³ on both kernels!
  const sup=await runner.runAsync(`step suppress ${patId}`);
  expect(sup.output).toMatch(/Suppressed/);
  expect(session.state.document.version).toBeGreaterThanOrEqual(FEATURE_TIMELINE_DOCUMENT_VERSION);
  expect(manifold.evaluate(session.state.document).bodies[0].volume).toBeCloseTo(1000,1);
  expect(exact.measure(session.state.document,[mirId]).bodies[0].volume).toBeCloseTo(1000,1);
  expect(bodySteps(session.state.document,mirId).find(s=>s.id===patId)?.suppressed).toBe(true);

  // Version-84 gating
  expect(()=>checkDocument({...session.state.document,version:83})).toThrow(/84/);

  // Unsuppress pattern -> volume returns to 3000 mm³
  await runner.runAsync(`step unsuppress ${patId}`);
  expect(manifold.evaluate(session.state.document).bodies[0].volume).toBeCloseTo(3000,1);

  // Reorder: move mirror earlier (before pattern) -> mirror puts box at -15, then +X pattern places boxes at -15, 0, +15!
  const mov=await runner.runAsync(`step move ${mirId} earlier`);
  expect(mov.output).toMatch(/Moved feature step .* earlier/);
  const reorderedRoot=session.state.document.roots[0];
  expect(reorderedRoot).toBe(patId);
  const reorderedBox=manifold.evaluate(session.state.document).bodies[0].bounds;
  expect(reorderedBox.max[0]).toBeGreaterThan(10);
  expect(reorderedBox.min[0]).toBeLessThan(-10);

  // Undo restores original order
  session.undo();
  expect(session.state.document.roots[0]).toBe(mirId);
 });

 it('projects a master sketch onto a datum plane with clearance offset and supports shared master-sketch extrusions',async()=>{
  const manifold=await createGeometryKernel();
  const session=createCadSession();
  const runner=createCommandRunner(session);

  session.addSketch({kind:'rectangle',id:'m1',width:20,depth:10},{name:'MasterRect',plane:'XY'});
  await runner.runAsync('datum-plane add XY --offset 12 --name LidPlane');

  // Shared master-sketch extrusion
  const baseRes=await runner.runAsync('extrude-sketch MasterRect 10');
  expect(baseRes.output).toMatch(/Extruded shared sketch MasterRect/);

  // Project MasterRect onto LidPlane with +1 mm outward clearance offset (22 x 12) and extrude 4 mm -> 1056 mm³
  const projRes=await runner.runAsync('project-sketch MasterRect LidPlane --offset 1 --extrude 4 --name Lid');
  expect(projRes.output).toMatch(/Projected MasterRect and extruded/);

  const ev=manifold.evaluate(session.state.document);
  expect(ev.bodies).toHaveLength(2);
  const baseBody=ev.bodies[0],lidBody=ev.bodies[1];
  expect(baseBody.volume).toBeCloseTo(2000,1);
  expect(lidBody.volume).toBeCloseTo(22*12*4,1);
  expect(lidBody.bounds.min[2]).toBeCloseTo(12,2);
  expect(lidBody.bounds.max[2]).toBeCloseTo(16,2);
 });
});
