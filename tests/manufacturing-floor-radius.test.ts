// SPDX-License-Identifier: BSD-3-Clause
// Check for manufacturing, CNC floor-to-wall radii against standard tools (task 9): a pocket's floor
// fillet must be a standard bull-nose corner radius or the tool's ball-nose radius. Also the pocket
// width measured wall to wall above floor fillets.
import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import {CAD_SCRIPT_REVISION,createCadSession,createCommandRunner,setLocale} from '@brickwright/cad-core';
import type {CadDocument,ExactCommandHost,ManufacturingCheck,ManufacturingSettings} from '@brickwright/cad-core';
import {checkManufacturing,createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {createExactBackend,EXACT_LIMITS_TABLET,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

vi.setConfig({testTimeout:120_000});
let exact:ExactBackend,manifold:GeometryKernel;
beforeAll(async()=>{
 [exact,manifold]=await Promise.all([createExactBackend(),createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')})]);
},120_000);
afterAll(()=>setLocale('en'));

/** A 43 × 33 pocket 10 deep with R4 corners; `floor` rounds its eight floor edges. */
async function pocket(floor?:number):Promise<CadDocument>{
 const session=createCadSession(undefined,{kernels:[exactKernelIdentity]});
 session.addCode({version:CAD_SCRIPT_REVISION,language:'brickwright-cad-script',source:'return subtract(box(70,50,20), extrudeProfile(11, offset2d(4, true, 32, rectangle2d(35,25,true))));',parameters:{}},'Block');
 if(floor!==undefined){
  const host:ExactCommandHost={run:async r=>runExactRequest(exact,r,0,{limits:EXACT_LIMITS_TABLET})};
  const runner=createCommandRunner(session,{exact:host});
  // The floor's edges, at z 0, numbered by `edges Block`.
  const listing=String((await runner.runAsync('edges Block')).output);
  const numbers=[...listing.matchAll(/^\s+(\d+): \w+ · [^[]*\[[^\]]*, 0\] – \[[^\]]*, 0\]$/gm)].map(x=>x[1]);
  expect(numbers).toHaveLength(8);
  expect((await runner.runAsync(`fillet ${floor} Block edges ${numbers.join(' ')}`)).ok).not.toBe(false);
 }
 return session.state.document;
}
function run(d:CadDocument,id:string,settings:Partial<ManufacturingSettings>={},exactModel=true):ManufacturingCheck{
 let drawing;
 if(exactModel){
  const result=runExactRequest(exact,{operation:'drawing',document:d,bodies:[]},0,{limits:EXACT_LIMITS_TABLET});
  if(result.operation!=='drawing')throw new Error('unexpected');
  drawing={bodies:result.bodies,failures:result.failures};
 }
 const report=checkManufacturing({meshes:manifold.evaluate(d).bodies,exact:drawing,kernel:'smlib-exact'},{process:'cnc',...settings});
 const found=report.bodies[0].checks.find(c=>c.id===id);
 if(!found)throw new Error(`no check ${id}`);
 return found;
}

it('passes a standard R2 floor fillet, and measures the pocket wall to wall above it',async()=>{
 const doc=await pocket(2);
 const floor=run(doc,'cnc.floor-radius');
 expect(floor.geometry).toBe('exact');
 expect(floor.status).toBe('pass');
 expect(floor.value).toBeCloseTo(2,6);
 expect(floor.summary).toBe('1 floor fillets (R2), each a standard bull-nose corner or the Ø6 ball-nose.');
 const width=run(doc,'cnc.pocket-width');
 expect(width.value).toBeCloseTo(33,6);
 // A Ø3 tool's ball-nose is R1.5: R2 needs a larger ball-nose or 3D finishing.
 const small=run(doc,'cnc.floor-radius',{toolDiameterMm:3});
 expect(small.status).toBe('warn');
 expect(small.findings).toHaveLength(1);
 expect(small.findings[0].text).toBe("Floor fillet R2 is larger than the Ø3 end mill's R1.5: a larger ball-nose, or 3D finishing in steps");
 expect(small.findings[0].faces!.length).toBeGreaterThanOrEqual(8);
 expect(small.findings[0].location[2]).toBeGreaterThan(0);
 expect(small.findings[0].location[2]).toBeLessThan(2);
});

it('warns of a radius no standard end mill has, and accepts the ball-nose radius',async()=>{
 const odd=run(await pocket(1.8),'cnc.floor-radius');
 expect(odd.status).toBe('warn');
 expect(odd.findings[0].text).toBe('Floor fillet R1.8 is not a standard corner radius (nearest R2): a special tool');
 expect(odd.summary).toBe('1 of 1 floor fillets need a special tool or 3D finishing (R1.8); use a standard corner radius up to R3.');
 // R1.8 is the Ø3.6 tool's ball-nose.
 expect(run(await pocket(1.8),'cnc.floor-radius',{toolDiameterMm:3.6}).status).toBe('pass');
});

it('passes sharp floors, and is not checked on a mesh',async()=>{
 const doc=await pocket();
 expect(run(doc,'cnc.floor-radius').summary).toBe('No floor fillets in the pockets: a flat end mill leaves a sharp edge at the floor.');
 expect(run(doc,'cnc.floor-radius',{},false).status).toBe('not-checked');
});
