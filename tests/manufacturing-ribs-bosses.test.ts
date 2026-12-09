// SPDX-License-Identifier: BSD-3-Clause
// Check for manufacturing, injection moulding ribs and bosses (task 9): rib and boss walls at most
// 0.6 × the wall they stand on, ribs at most 3 × as tall, solid bosses cored out.
import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import {CAD_SCRIPT_REVISION,createCadSession,setLocale} from '@brickwright/cad-core';
import type {CadDocument,ExactDrawingData,ManufacturingCheck} from '@brickwright/cad-core';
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
 const s=createCadSession(undefined,{kernels:[exactKernelIdentity]});
 s.addCode({version:CAD_SCRIPT_REVISION,language:'brickwright-cad-script',source,parameters:{}},'Housing');
 return s.state.document;
};
const drawing=(d:CadDocument):ExactDrawingData=>{
 const result=runExactRequest(exact,{operation:'drawing',document:d,bodies:[]},0,{limits:EXACT_LIMITS_TABLET});
 if(result.operation!=='drawing')throw new Error('unexpected');
 return {bodies:result.bodies,failures:result.failures};
};
const ribs=(source:string,exactModel=true):ManufacturingCheck=>{
 const d=doc(source);
 const report=checkManufacturing({meshes:manifold.evaluate(d).bodies,exact:exactModel?drawing(d):undefined,kernel:'smlib-exact'},{process:'molding'});
 const found=report.bodies[0].checks.find(c=>c.id==='mold.ribs');
 if(!found)throw new Error(`no rib check: ${report.bodies[0].checks.map(c=>c.id)}`);
 return found;
};
/** An 80 × 60 plate 3 mm thick (top at z 1.5) with what stands on it. */
const plate=(...parts:string[])=>parts.length?`return union(box(80,60,3)${parts.map(p=>', '+p).join('')});`:'return box(80,60,3);';
const rib=(thickness:number,height:number,y=0)=>`move([0,${y},${1.5+height/2}], box(60,${thickness},${height}))`;

it('passes ribs of 0.6 × the wall and a cored boss, and warns of a thick rib',()=>{
 const good=ribs(plate(rib(1.8,8,-15),'subtract(move([20,15,6.5], cylinder(4,10,48)), move([20,15,7], cylinder(2.5,12,48)))'));
 expect(good.findings.map(f=>f.text)).toEqual([]);
 expect(good.status).toBe('pass');
 expect(good.summary).toBe('1 ribs and 1 bosses, each wall at most 0.6 × the wall it stands on and each rib at most 3 × as tall.');
 const thick=ribs(plate(rib(3,8)));
 expect(thick.status).toBe('warn');
 expect(thick.findings.map(f=>f.text)).toEqual(['Rib 3 mm thick on a 3 mm wall: 1 × the wall, above 0.6 ×; it leaves a sink mark opposite']);
 expect(thick.findings[0].location[2]).toBeGreaterThan(1.5);
});

it('warns of a tall rib and a solid boss',()=>{
 const tall=ribs(plate(rib(1.5,12)));
 expect(tall.findings.map(f=>f.text)).toEqual(['Rib 12 mm tall on a 3 mm wall: 4 × the wall, above 3 ×; it is hard to fill and to eject']);
 const solid=ribs(plate('move([0,0,6.5], cylinder(3,10,48))'));
 expect(solid.findings.map(f=>f.text)).toEqual(['Solid boss Ø6 on a 3 mm wall: a thick section; core it out to a wall of at most 1.8 mm']);
 const thickBoss=ribs(plate('subtract(move([0,0,6.5], cylinder(5,10,48)), move([0,0,7], cylinder(2,12,48)))'));
 expect(thickBoss.findings.map(f=>f.text)).toEqual(['Boss Ø10 with a 3 mm wall on a 3 mm wall: above 0.6 ×; it leaves a sink mark opposite']);
});

it('passes a plain plate, and is not checked on a mesh',()=>{
 expect(ribs(plate()).summary).toBe('No ribs or bosses.');
 expect(ribs(plate(rib(1.8,8)),false).status).toBe('not-checked');
});
