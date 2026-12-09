// SPDX-License-Identifier: BSD-3-Clause
// Check for manufacturing, CNC pocket width against the tool (task 9): the end mill has to fit
// between a pocket's walls, islands included; holes through the floor are no obstacle.
import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import {CAD_SCRIPT_REVISION,createCadSession,setLocale} from '@brickwright/cad-core';
import type {CadDocument,ExactDrawingData,ManufacturingCheck,ManufacturingSettings} from '@brickwright/cad-core';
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

const doc=(source:string):CadDocument=>{
 const session=createCadSession(undefined,{kernels:[exactKernelIdentity]});
 session.addCode({version:CAD_SCRIPT_REVISION,language:'brickwright-cad-script',source,parameters:{}},'Part');
 return session.state.document;
};
const drawing=(d:CadDocument):ExactDrawingData=>{
 const result=runExactRequest(exact,{operation:'drawing',document:d,bodies:[]},0,{limits:EXACT_LIMITS_TABLET});
 if(result.operation!=='drawing')throw new Error('unexpected');
 return {bodies:result.bodies,failures:result.failures};
};
const width=(d:CadDocument,settings:Partial<ManufacturingSettings>,exactModel=true):ManufacturingCheck=>{
 const report=checkManufacturing({meshes:manifold.evaluate(d).bodies,exact:exactModel?drawing(d):undefined,kernel:'smlib-exact'},{process:'cnc',...settings});
 const found=report.bodies[0].checks.find(c=>c.id==='cnc.pocket-width');
 if(!found)throw new Error('no pocket width check');
 return found;
};

it('measures a square pocket wall to wall and fails a tool wider than it',()=>{
 const square=doc('return subtract(box(70,50,20), move([0,0,6], box(30,30,12)));');
 const fits=width(square,{toolDiameterMm:6});
 expect(fits.status).toBe('pass');
 expect(fits.value).toBeCloseTo(30,6);
 expect(fits.summary).toContain('1 pockets, the narrowest 30 mm (the Ø6 end mill fits)');
 const big=width(square,{toolDiameterMm:32});
 expect(big.status).toBe('fail');
 expect(big.findings).toHaveLength(1);
 expect(big.findings[0].text).toBe('Pocket 30 mm wide: narrower than the Ø32 end mill');
 expect(big.findings[0].location[2]).toBeCloseTo(0,6);
 expect(big.findings[0].mark.lines[0]).toHaveLength(6);
 // R2.5 corners (a 40 × 30 pocket): the corner arcs do not narrow it.
 const filleted=width(doc('return subtract(box(70,50,20), extrudeProfile(11, offset2d(2.5, true, 32, rectangle2d(35,25,true))));'),{toolDiameterMm:6});
 expect(filleted.status).toBe('pass');
 expect(filleted.value).toBeCloseTo(30,6);
});

it('finds a narrow slot, the gap round an island, and ignores a hole through the floor',()=>{
 const slot=width(doc('return subtract(box(70,50,20), move([0,0,6], box(40,4,12)));'),{toolDiameterMm:6});
 expect(slot.status).toBe('fail');
 expect(slot.value).toBeCloseTo(4,6);
 expect(slot.summary).toContain('1 of 1 pockets narrower than the Ø6 end mill, the narrowest 4 mm');
 // A 24 × 24 island in the 30 × 30 pocket leaves 3 mm all round.
 const island=width(doc('return union(subtract(box(70,50,20), move([0,0,6], box(30,30,12))), move([0,0,5], box(24,24,10)));'),{toolDiameterMm:6});
 expect(island.status).toBe('fail');
 expect(island.value).toBeCloseTo(3,6);
 const holed=width(doc('return subtract(box(70,50,20), move([0,0,6], box(30,30,12)), cylinder(3,40,48));'),{toolDiameterMm:6});
 expect(holed.status).toBe('pass');
 expect(holed.value).toBeCloseTo(30,6);
});

it('passes a part without pockets, and is not checked on a mesh',()=>{
 expect(width(doc('return box(20,20,20);'),{}).summary).toBe('No pockets along the tool axes.');
 const mesh=width(doc('return subtract(box(70,50,20), move([0,0,6], box(30,30,12)));'),{},false);
 expect(mesh.status).toBe('not-checked');
});
