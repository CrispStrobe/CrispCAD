// SPDX-License-Identifier: BSD-3-Clause
import {describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,extractPrismaticProfile,identityTransform} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';

describe('Prismatic triangle-mesh to exact solid converter (P44d)',()=>{
 it('converts a 5-pointed star triangle mesh into an editable extrusion solid that supports exact filleting',async()=>{
  const meshKernel=await createGeometryKernel();
  const exact=await createExactBackend({mesh:meshKernel});
  // Build a 5-pointed star mesh by evaluating an extruded star, then importing its triangles as a raw mesh node.
  const src=createCadSession();
  const pts:[number,number][]=[];
  for(let i=0;i<10;i++){
   const ang=(i*Math.PI)/5,r=i%2===0?20:9;
   pts.push([Number((Math.cos(ang)*r).toFixed(4)),Number((Math.sin(ang)*r).toFixed(4))]);
  }
  const sk=src.addSketch({kind:'outline',id:'star-p',points:pts},{plane:'XY',name:'Star'});
  src.extrudeSketch(sk,{distance:8,symmetric:false});
  const evaluated=meshKernel.evaluate(src.state.document).bodies[0];
  const origVolume=evaluated.volume;

  const session=createCadSession(undefined,{kernels:[exactKernelIdentity]});
  const meshId=session.add(
   {kind:'mesh',positions:Array.from(evaluated.positions),indices:Array.from(evaluated.indices)},
   {name:'Star component 1',transform:{...identityTransform(),position:[5,0,0]}},
  );
  const profile=extractPrismaticProfile(Array.from(evaluated.positions),Array.from(evaluated.indices));
  expect(profile.height).toBeCloseTo(8,3);
  expect(profile.outer.length).toBe(10);
  expect(profile.holes).toHaveLength(0);

  const runner=createCommandRunner(session,{exact:{run:async req=>runExactRequest(exact,req)}});
  const conv=await runner.runAsync('convert-solid "Star component 1"');
  expect(conv.output).toContain('Converted prismatic mesh Star component 1 into an editable solid');
  const rootId=session.state.document.roots[0];
  expect(rootId).not.toBe(meshId);
  expect(session.state.document.nodes[rootId].kind).toBe('extrusion');
  const convVol=meshKernel.evaluate(session.state.document).bodies[0].volume;
  expect(convVol).toBeCloseTo(origVolume,1);

  // Now exact Round (fillet) works on the converted Star!
  const filleted=await runner.runAsync('fillet 0.6 "Star component 1" --face top');
  expect(filleted.output).toMatch(/Fillet of Star component 1/);
  // Single Undo reverts fillet, second Undo reverts convert-solid back to mesh!
  session.undo();
  session.undo();
  expect(session.state.document.nodes[session.state.document.roots[0]].kind).toBe('mesh');
 },60_000);

 it('refuses a non-prismatic sphere mesh honestly',async()=>{
  const meshKernel=await createGeometryKernel();
  const src=createCadSession();
  src.add({kind:'sphere',radius:12,segments:16});
  const sphere=meshKernel.evaluate(src.state.document).bodies[0];
  expect(()=>extractPrismaticProfile(Array.from(sphere.positions),Array.from(sphere.indices))).toThrow(/not a flat Z-extrusion/);
 });
});
