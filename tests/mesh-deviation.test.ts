// SPDX-License-Identifier: BSD-3-Clause
import {expect,it} from 'vitest';
import {measureMeshDeviation,repairMesh} from '@brickwright/cad-geometry';
import {deviationPreview} from '../packages/editor/src/repair-deviation.js';
import {cube,flipAll,indexed,without} from './mesh-repair-fixtures.js';

it('ignores triangle order, winding and multiplicity on the same surface',()=>{
 const part=cube(),other=flipAll([...part.slice(9),...part.slice(0,9),...part.slice(0,9)]);
 const result=measureMeshDeviation(indexed(part),indexed(other));
 expect(result).toEqual({maxMm:0,originalToRepaired:{maxMm:0,rmsMm:0,samples:84},repairedToOriginal:{maxMm:0,rmsMm:0,samples:91}});
});

it('finds a new cap in the reverse direction and highlights just its triangles',()=>{
 const open=indexed(without(cube(),[2,3]));
 const repaired=repairMesh(open.positions,open.indices,{deviation:true,marks:true});
 const delta=repaired.deviation!;
 expect(delta.originalToRepaired.maxMm).toBe(0);
 expect(delta.maxMm).toBe(5);
 const cap=delta.repairedToOriginal;
 expect(cap.worst?.point).toEqual([5,5,10]);
 expect(cap.rmsMm).toBeGreaterThan(0);
 expect(Array.from(cap.faceMm!).filter(Boolean)).toEqual([5,5,5,5]);
 const preview=deviationPreview(delta,false,repaired.positions,repaired.indices,p=>p)!;
 expect(preview.look).toBe('deviation');
 expect(preview.locators).toEqual([[5,5,10]]);
 expect(preview.positions.length).toBe(14*9);
 expect(preview.colors?.length).toBe(14*9);
 cap.faceMm!.forEach((mm,i)=>{
  for(let k=0;k<3;k++)expect(preview.colors![9*i+3*k]).toBe(mm?1:.03);
 });
 const removal=measureMeshDeviation(repaired,open);
 expect(removal.originalToRepaired.maxMm).toBe(5);
 expect(removal.repairedToOriginal.maxMm).toBe(0);
 expect(removal.originalToRepaired.faceMm).toBeUndefined();
});

it('measures distances in the placed model and records world-space sample points',()=>{
 const a=indexed(cube().slice(0,9)),b=indexed(cube(10,[0,0,2]).slice(0,9));
 const delta=measureMeshDeviation(a,b,{transform:{position:[7,1,3],rotation:[0,0,0],scale:[1,2,.25]}});
 expect(delta.maxMm).toBeCloseTo(.5);
 expect(delta.originalToRepaired.rmsMm).toBeCloseTo(.5);
 expect(delta.repairedToOriginal.worst?.point[2]).toBe(3.5);
 expect(delta.repairedToOriginal.worst?.nearest[2]).toBe(3);
});

it('distinguishes a missing target from zero distance and rejects corrupt data',()=>{
 const a=indexed(cube());
 for(const bad of [indexed([]),indexed(Array(9).fill(0))]){
  const delta=measureMeshDeviation(a,bad);
  expect(delta.maxMm).toBeNull();
  expect(delta.originalToRepaired).toEqual({maxMm:null,rmsMm:null,samples:0});
 }
 expect(()=>measureMeshDeviation(a,{...a,indices:[0,1,36]})).toThrow();
 expect(()=>measureMeshDeviation(a,indexed([NaN,...cube().slice(1)]))).toThrow();
});
