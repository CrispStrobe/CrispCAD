// SPDX-License-Identifier: BSD-3-Clause
// Disagreements found by evaluating 283 converted scripts in kernelCAD itself (OpenCASCADE) on 2026-12-14.
// The expected volumes are kernelCAD's.
import {beforeAll,expect,it} from 'vitest';
import {readFile} from 'node:fs/promises';
import {importKernelCAD,kernelCADFragment} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
let evaluate:(script:string)=>ReturnType<Awaited<ReturnType<typeof createGeometryKernel>>['evaluate']>;
beforeAll(async()=>{const kernel=await createGeometryKernel({wasmBinary:await readFile('node_modules/manifold-3d/manifold.wasm')});evaluate=script=>kernel.evaluate(kernelCADFragment(importKernelCAD(script,{},{ownWork:true}),'x'));},60000);
it('places an assembly part by its at option and refuses connect',()=>{
 const [a,b]=evaluate("return assembly('a').part('a', box(4, 4, 4)).part('b', box(4, 4, 4), { at: [10, 0, 5] }).model();").bodies;
 expect(a.bounds.min).toEqual([0,0,0]);expect(b.bounds.min).toEqual([10,0,5]);
 expect(()=>importKernelCAD("return assembly('a').part('a', box(4, 4, 4), { connect: { connector: 'r' } }).model();",{},{ownWork:true})).toThrow(/part option connect/);
});
it("gives a spur gear kernelCAD's play when the script names none",()=>{
 const gear=(tail='')=>evaluate(`return spurGear({ module: 1.75, teeth: 20, faceWidth: 5${tail} });`).volume;
 expect(Math.abs(gear()/4697.157942577-1)).toBeLessThan(1e-3);expect(gear(', backlash: 0')).toBeGreaterThan(gear()*1.002);expect(gear(', backlash: 0.0875')).toBeCloseTo(gear(),6);
});
const arcs='path().moveTo(10, 0).threePointsArc(0, 10, 7.0710678118654755, 7.0710678118654755).threePointsArc(-10, 0, -7.0710678118654755, 7.0710678118654755).threePointsArc(0, -10, -7.0710678118654755, -7.0710678118654755).threePointsArc(10, 0, 7.0710678118654755, -7.0710678118654755).close()';
const square='path().moveTo(-5, -5).lineTo(5, -5).lineTo(5, 5).lineTo(-5, 5).close()',hexagon='path().moveTo(6, 0).lineTo(3, 5).lineTo(-3, 5).lineTo(-6, 0).lineTo(-3, -5).lineTo(3, -5).close()',d='path().moveTo(0, -8).lineTo(10, -8).threePointsArc(10, 8, 18, 0).lineTo(0, 8).close()';
// Our polygons lie inside the arcs: up to 0.7 % less, never more.
it.each([
 ['four arcs to a square, arc by side',arcs,square,5414.832],['a circle to a square, cut at its corners','path().circle(0, 0, 10)',square,5942.225],['four arcs to a hexagon',arcs,hexagon,5727.738],
 ['a D to a rectangle',d,'path().moveTo(1, -4).lineTo(12, -4).lineTo(12, 4).lineTo(1, 4).close()',4969.028],['a D to a hexagon beside it',d,hexagon,5048.041]
])('lofts %s',(_name,from,to,expected)=>{const ratio=evaluate(`return ${from}.loft(${to}, { spacing: 30 });`).volume/expected;expect(ratio).toBeLessThanOrEqual(1.0001);expect(ratio).toBeGreaterThan(.993);});
it('lofts smoothly through curved sections',()=>{expect(Math.abs(evaluate(`return ${arcs}.loft([${square}, ${arcs}], { spacing: 15 });`).volume/4503.547-1)).toBeLessThan(.007);});
