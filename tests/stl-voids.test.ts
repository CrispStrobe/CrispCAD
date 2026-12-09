// SPDX-License-Identifier: BSD-3-Clause
// STL import of sealed voids (kernelCAD upstream 606ce6f06 found the same case): a void is a shell
// inside another, facing inward. CrispCAD keeps one written that way, and turns one an exporter
// wrote facing outward, which would otherwise count as extra solid.
import {readFileSync} from 'node:fs';
import {beforeAll,expect,it} from 'vitest';
import {CAD_SCRIPT_REVISION,createCadSession,identityTransform} from '@brickwright/cad-core';
import {createGeometryKernel,exportSTL,importSTL} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';

let kernel:GeometryKernel;
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});});

const stl=(source:string)=>{
 const s=createCadSession();s.addCode({version:CAD_SCRIPT_REVISION,language:'brickwright-cad-script',source,parameters:{}},'Part');
 return exportSTL(kernel.evaluate(s.state.document).bodies);
};
const volume=(mesh:{positions:number[];indices:number[]})=>{
 const s=createCadSession();s.add({positions:mesh.positions,indices:mesh.indices,kind:'mesh',id:'m',name:'Mesh',color:'#ffffff',transform:identityTransform()} as never);
 return kernel.evaluate(s.state.document).volume;
};
/** The binary STL with the triangles whose corners all lie within `half` of the origin turned over. */
function flipInner(bytes:Uint8Array,half:number):Uint8Array{
 const out=bytes.slice(),view=new DataView(out.buffer),count=view.getUint32(80,true);
 for(let t=0;t<count;t++){
  const at=(k:number,c:number)=>view.getFloat32(84+t*50+12+12*k+4*c,true);
  if(![0,1,2].every(k=>[0,1,2].every(c=>Math.abs(at(k,c))<half)))continue;
  for(let c=0;c<3;c++){const b=at(1,c),d=at(2,c);view.setFloat32(84+t*50+24+4*c,d,true);view.setFloat32(84+t*50+36+4*c,b,true);}
 }
 return out;
}

it('keeps a sealed void written facing inward, and turns one written facing outward',()=>{
 const hollow=stl('return subtract(box(20,20,20), box(10,10,10));');
 const plain=importSTL(hollow);
 expect(plain.reoriented).toBeUndefined();
 expect(volume(plain)).toBeCloseTo(7000,6);
 const outward=importSTL(flipInner(hollow,6));
 expect(outward.reoriented).toBe(1);
 expect(volume(outward)).toBeCloseTo(7000,6);
});

it('takes a solid inside a void inside a solid by nesting, and leaves separate parts alone',()=>{
 // 30³ shell, 20³ void, 10³ island loose in the void: 27000 − 8000 + 1000.
 const nested=stl('return union(subtract(box(30,30,30), box(20,20,20)), box(10,10,10));');
 expect(volume(importSTL(nested))).toBeCloseTo(20000,6);
 // Every shell written facing outward: only the void's is turned.
 const outward=importSTL(flipInner(flipInner(nested,11),6));
 expect(outward.reoriented).toBe(1);
 expect(volume(outward)).toBeCloseTo(20000,6);
 const apart=importSTL(stl('return union(box(10,10,10), move([30,0,0], box(10,10,10)));'));
 expect(apart.reoriented).toBeUndefined();
 expect(volume(apart)).toBeCloseTo(2000,6);
});
