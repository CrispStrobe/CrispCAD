// SPDX-License-Identifier: BSD-3-Clause
import {describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,checkDocument,recomputeExactFeatures,staleExactFeatures,DATUM_AND_CODE_POSTOP_DOCUMENT_VERSION} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';

describe('Reusable Datum Planes & Declarative Code Exact Post-Ops (P44g, v83)',()=>{
 it('creates an offset/tilted datum plane, extrudes a sketch on it identically on both kernels, and gates v83',async()=>{
  const manifold=await createGeometryKernel();
  const exact=await createExactBackend();
  const session=createCadSession(undefined,{kernels:[exactKernelIdentity]});
  const runner=createCommandRunner(session);
  const addRes=await runner.runAsync('datum-plane add XY --offset 25 --tilt-x 15 --name AngledDeck');
  expect(addRes.output).toMatch(/Added datum plane AngledDeck/);
  const listRes=await runner.runAsync('datum-plane list');
  expect(listRes.output).toMatch(/AngledDeck/);
  const datumId=Object.keys(session.state.document.datumPlanes!)[0];
  expect(session.state.document.version).toBeGreaterThanOrEqual(DATUM_AND_CODE_POSTOP_DOCUMENT_VERSION);

  const bodyId=session.addSketchExtrusion({kind:'rectangle',id:'pad',width:20,depth:10},{name:'Pad',plane:{datum:datumId},distance:5});
  const mEval=manifold.evaluate(session.state.document);
  const eMeasure=exact.measure(session.state.document,[bodyId]);
  expect(mEval.bodies).toHaveLength(1);
  // Volume of 20 x 10 x 5 = 1000 mm³ on both kernels despite offset & tilt
  expect(mEval.bodies[0].volume).toBeCloseTo(1000,1);
  expect(eMeasure.bodies[0].volume).toBeCloseTo(1000,1);
  // Bounds must be elevated near Z = 25..30 (tilted by 15 deg around X)
  expect(mEval.bodies[0].bounds.min[2]).toBeGreaterThan(22);
  expect(Math.abs(mEval.bodies[0].bounds.max[2]-eMeasure.bodies[0].bounds.max[2])).toBeLessThan(0.05);

  // Refuses deleting a datum plane while a sketch uses it
  await expect(runner.runAsync('datum-plane delete AngledDeck')).rejects.toThrow(/used by sketch/);
  // Version-83 gating
  expect(()=>checkDocument({...session.state.document,version:82})).toThrow(/83/);
 });

 it('evaluates declarative fillet, chamfer, and shell inside CAD Script on the exact kernel and caches display for Manifold',async()=>{
  const manifold=await createGeometryKernel();
  const exact=await createExactBackend();
  const exactHost={run:async(req:Parameters<typeof runExactRequest>[1])=>runExactRequest(exact,req)};
  const session=createCadSession(undefined,{kernels:[exactKernelIdentity]});

  const codeId=session.addCode({
   version:2,
   language:'brickwright-cad-script',
   parameters:{},
   source:'return shell(2, fillet(2, box(40, 30, 20), "bottom"), "top");',
  },'ShelledBox');
  expect(session.state.document.version).toBeGreaterThanOrEqual(DATUM_AND_CODE_POSTOP_DOCUMENT_VERSION);
  expect(staleExactFeatures(session.state.document)).toEqual([codeId]);

  // Recompute exact display mesh so Manifold evaluator renders the exact B-rep
  await recomputeExactFeatures(session,exactHost,[codeId]);
  expect(staleExactFeatures(session.state.document)).toEqual([]);

  const mEval=manifold.evaluate(session.state.document);
  const eMeasure=exact.measure(session.state.document,[codeId]);
  expect(mEval.bodies).toHaveLength(1);
  // A 40x30x20 box (24,000 mm³) shelled to 2 mm walls has much smaller volume (~7,000-8,500 mm³)
  expect(eMeasure.bodies[0].volume).toBeGreaterThan(5000);
  expect(eMeasure.bodies[0].volume).toBeLessThan(12000);
  expect(Math.abs(mEval.bodies[0].volume-eMeasure.bodies[0].volume)/eMeasure.bodies[0].volume).toBeLessThan(0.02);

  // Also test chamfer on all edges
  const chamId=session.addCode({
   version:2,
   language:'brickwright-cad-script',
   parameters:{},
   source:'return chamfer(1.5, box(20, 20, 20));',
  },'ChamferedCube');
  const chamMeasure=exact.measure(session.state.document,[chamId]);
  expect(chamMeasure.bodies[0].volume).toBeLessThan(8000);
  expect(chamMeasure.bodies[0].volume).toBeGreaterThan(7500);

  // Version-83 gating
  expect(()=>checkDocument({...session.state.document,version:82})).toThrow(/83/);
 });
});
