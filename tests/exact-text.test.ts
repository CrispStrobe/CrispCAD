import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it} from 'vitest';
import {compileCode,createDocument} from '@brickwright/cad-core';
import type {CadDocument} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {createSmlibKernel} from '@crispcad/exact-kernel';
import type {ExactKernel} from '@crispcad/exact-kernel';
import {lowerCodeShape,lowerDocumentBody} from '@brickwright/cad-exact';
import {createPresetDocument} from '../packages/editor/src/shapes.js';

let kernel:ExactKernel,mesh:Awaited<ReturnType<typeof createGeometryKernel>>;
beforeAll(async()=>{[kernel,mesh]=await Promise.all([createSmlibKernel({}),createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')})]);},120_000);
const program=(source:string)=>({version:2 as const,language:'brickwright-cad-script' as const,source,parameters:{}});
/** The same script in both kernels. */
function both(source:string){
 const document={...createDocument(),version:42,roots:['a'],nodes:{a:{id:'a',name:'a',color:'#888888',kind:'code',program:program(source),transform:{position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]}}}} as unknown as CadDocument;
 const solid=lowerCodeShape(kernel,compileCode(program(source)).shape)!;
 return {solid,exact:kernel.volume(solid),mesh:mesh.evaluate(document).bodies[0].volume,edges:kernel.topology(solid).edges.length};
}
describe('lettering in the exact kernel',()=>{
 it.each(['4.8','8','®','Bä'])('builds “%s” with one edge per curve of the outline',text=>{
  const {exact,mesh,edges}=both(`return extrudeProfile(0.6, text2d(${JSON.stringify(text)}, 3, "sans", "center"));`);
  expect(Math.abs(exact/mesh-1)).toBeLessThan(2e-3);
  // As polylines “8” alone had 1389 edges.
  expect(edges).toBeLessThan(400);
 },60_000);
 it('joins letters that run into each other',()=>{
  const {exact,mesh}=both('return extrudeProfile(1, text2d("HH", 5, "sans", "left", "baseline", 0.6));');
  expect(Math.abs(exact/mesh-1)).toBeLessThan(1e-4);
 },60_000);
 it('gives a numbered test piece edges to round',()=>{
  const document=createPresetDocument('test-piece-brick-pin','',{}),solid=lowerDocumentBody(kernel,document,document.roots[0]);
  expect(kernel.topology(solid).edges.length).toBeGreaterThan(100);
 },120_000);
});
