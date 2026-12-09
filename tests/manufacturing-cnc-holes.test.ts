// SPDX-License-Identifier: BSD-3-Clause
// Check for manufacturing, CNC holes per tool (task 9): drilled below the end mill's diameter (at
// least the smallest drill, a standard drill size, at most 10 × as deep as wide), milled above it,
// and along a tool axis. Also the --min-drill option.
import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import {CAD_SCRIPT_REVISION,createCadSession,parseManufacturingCommand,resolveManufacturingSettings,setLocale} from '@brickwright/cad-core';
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

const session=(source:string)=>{
 const s=createCadSession(undefined,{kernels:[exactKernelIdentity]});
 s.addCode({version:CAD_SCRIPT_REVISION,language:'brickwright-cad-script',source,parameters:{}},'Plate');
 return s;
};
const drawing=(d:CadDocument):ExactDrawingData=>{
 const result=runExactRequest(exact,{operation:'drawing',document:d,bodies:[]},0,{limits:EXACT_LIMITS_TABLET});
 if(result.operation!=='drawing')throw new Error('unexpected');
 return {bodies:result.bodies,failures:result.failures};
};
const holes=(source:string,settings:Partial<ManufacturingSettings>={},exactModel=true):ManufacturingCheck=>{
 const d=session(source).state.document;
 const report=checkManufacturing({meshes:manifold.evaluate(d).bodies,exact:exactModel?drawing(d):undefined,kernel:'smlib-exact'},{process:'cnc',...settings});
 const found=report.bodies[0].checks.find(c=>c.id==='cnc.holes');
 if(!found)throw new Error('no hole check');
 return found;
};
/** A 60 × 40 × 10 plate with vertical through holes of the given diameters along x. */
const plate=(...diameters:number[])=>`return subtract(box(60,40,10)${diameters.map((d,i)=>`, move([${-22+12*i},0,0], cylinder(${d/2},20,48))`).join('')});`;

it('tells drilled from milled holes, and fails one below the smallest drill',()=>{
 const ok=holes(plate(3.3,5,10));
 expect(ok.findings.map(f=>f.text)).toEqual([]);
 expect(ok.geometry).toBe('exact');
 expect(ok.status).toBe('pass');
 expect(ok.summary).toBe('3 round holes: 2 drilled, 1 milled with the Ø6 end mill; the smallest Ø3.3.');
 const tiny=holes(plate(.8,5));
 expect(tiny.status).toBe('fail');
 expect(tiny.value).toBeCloseTo(.8,6);
 expect(tiny.limit).toBe(1);
 expect(tiny.findings.map(f=>f.text)).toEqual(['Hole Ø0.8 below the smallest drill Ø1']);
 expect(tiny.summary).toBe('1 of 2 round holes below the smallest drill Ø1 (smallest Ø0.8); enlarge them, or make them another way.');
 // With a Ø0.5 drill it can be drilled, but 10 mm is 12.5 × its diameter.
 expect(holes(plate(.8,5),{minDrillMm:.5}).findings.map(f=>f.text)).toEqual(['Hole Ø0.8 is 10 mm deep, 12.5 × its diameter: peck drilling or a long drill']);
});

it('warns of a non-standard drill size, a deep hole and a hole along no tool axis',()=>{
 const odd=holes(plate(3.25));
 expect(odd.status).toBe('warn');
 expect(odd.findings[0].text).toBe('Hole Ø3.25 is not a standard drill size (nearest Ø3.3): a special drill or a reamer');
 // Ø1 through 12 mm: 12 × its diameter.
 const deep=holes('return subtract(box(30,30,12), cylinder(0.5,20,48));');
 expect(deep.status).toBe('warn');
 expect(deep.findings[0].text).toBe('Hole Ø1 is 12 mm deep, 12 × its diameter: peck drilling or a long drill');
 const side=holes('return subtract(box(60,40,20), rotate([0,90,0], cylinder(2,80,48)));');
 expect(side.status).toBe('warn');
 expect(side.findings[0].text).toBe('Hole Ø4 along no tool axis (+z): another setup');
 // A Ø8 cross hole is milled from a +x setup.
 expect(holes('return subtract(box(60,40,20), rotate([0,90,0], cylinder(4,80,48)));',{approachAxes:['+z','+x']}).summary).toBe('1 round holes: 0 drilled, 1 milled with the Ø6 end mill; the smallest Ø8.');
});

it('passes a part without holes, is not checked on a mesh, and takes --min-drill',()=>{
 expect(holes('return box(20,20,20);').summary).toBe('No round holes.');
 expect(holes(plate(3),{},false).status).toBe('not-checked');
 expect(()=>resolveManufacturingSettings({minDrillMm:0})).toThrow('minDrillMm must be a positive number of millimetres.');
 const s=session('return box(20,20,20);');
 const parsed=parseManufacturingCommand(s,'cnc --min-drill 0.5');
 expect(parsed.settings.minDrillMm).toBe(.5);
 expect(parsed.invocation).toMatch(/^check cnc \S+ --min-drill 0\.5$/);
});
