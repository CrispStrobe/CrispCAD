// SPDX-License-Identifier: BSD-3-Clause
// Filament and time (P38): the estimate against Bambu Studio's numbers for ten parts (tests/fixtures/print-estimate,
// sliced with its command line, read-only). The measured error is what the report shows as its range.
import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,estimateBody,DEFAULT_PRINT_ESTIMATE,PRINT_ESTIMATE_ERROR,setLocale} from '@brickwright/cad-core';
import type {PrintHost} from '@brickwright/cad-core';
import {createGeometryKernel,importSTL} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';

const folder='tests/fixtures/print-estimate/',slicer=JSON.parse(readFileSync(folder+'slicer-results.json','utf8'));
let kernel:GeometryKernel,host:PrintHost;
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});host={evaluate:async doc=>kernel.evaluate(doc)};setLocale('en');});

describe('estimate against the slicer',()=>{
 // The slicer's PLA is 1.26 g/cm³; its net extrusion (without the start sequence) is compared.
 const settings={...DEFAULT_PRINT_ESTIMATE,densityGcm3:1.26};
 const rows=slicer.parts.map((part:any)=>{const mesh=importSTL(new Uint8Array(readFileSync(folder+part.file)));return {part,estimate:estimateBody({id:part.name,...mesh},part.name,settings)};});
 it('weighs all ten parts within the error it states',()=>{
  const errors=rows.map(({part,estimate}:any)=>estimate.weightG/part.slicer.modelOnlyWeightG-1);
  for(const e of errors){expect(e).toBeGreaterThanOrEqual(PRINT_ESTIMATE_ERROR.weight.under-.005);expect(e).toBeLessThanOrEqual(PRINT_ESTIMATE_ERROR.weight.over+.005);}
  // The stated range is the measured one, not wider: the extremes are hit.
  expect(Math.min(...errors)).toBeLessThan(PRINT_ESTIMATE_ERROR.weight.under+.01);expect(Math.max(...errors)).toBeGreaterThan(PRINT_ESTIMATE_ERROR.weight.over-.01);
  // Every slicer weight lies inside the range shown.
  for(const {part,estimate} of rows){expect(part.slicer.modelOnlyWeightG).toBeGreaterThanOrEqual(estimate.weightRangeG[0]-.01);expect(part.slicer.modelOnlyWeightG).toBeLessThanOrEqual(estimate.weightRangeG[1]+.01);}
 });
 it('times all ten parts within the (much wider) error it states',()=>{
  for(const {part,estimate} of rows){const e=estimate.timeS/part.slicer.timeS-1;expect(e).toBeGreaterThan(-.25);expect(e).toBeLessThan(.4);}
  for(const {part,estimate} of rows){expect(part.slicer.timeS).toBeGreaterThanOrEqual(estimate.timeRangeS[0]*.98);expect(part.slicer.timeS).toBeLessThanOrEqual(estimate.timeRangeS[1]*1.02);}
 });
 it('is far below the solid weight for a hollow-printed cube, much closer for a 3 mm plate (mostly solid skin)',()=>{
  const cube=rows.find((r:any)=>r.part.name==='cube40')!.estimate,plate=rows.find((r:any)=>r.part.name==='plate80x60x3')!.estimate;
  expect(cube.extrudedMm3/cube.solidMm3).toBeLessThan(.35);expect(plate.extrudedMm3/plate.solidMm3).toBeGreaterThan(.55);
 });
});

describe('estimate, the command',()=>{
 it('reports weight, length and time with their ranges, and changes nothing',async()=>{
  const s=createCadSession();s.add({kind:'box',size:[20,20,20]},{name:'Cube',transform:{position:[0,0,10],rotation:[0,0,0],scale:[1,1,1]}});
  const before=s.state.revision,out=await createCommandRunner(s,{print:host}).runAsync('estimate');
  expect(out.edited).toBe(false);expect(s.state.revision).toBe(before);expect(out.invocation).toBe('estimate all');
  expect(out.output).toMatch(/^Filament and time: 2 walls, 15 % infill, 0\.2 mm layers, 5 top and 3 bottom layers, 1\.24 g\/cm³\n  Cube: 3\.\d g \(3\.\d to 3\.\d g\), 1\.\d\d m, about \d+ min \(\d+ min to \d+ min\); solid it would be 9\.9 g/);
  expect(out.output).toContain('Time is far less certain than weight');
  const dense=await createCommandRunner(s,{print:host}).runAsync('estimate Cube infill 100 walls 3');
  expect(dense.invocation).toBe('estimate Cube walls 3 infill 100');expect(dense.output).toMatch(/Cube: (9|10)\.\d g/);
  await expect(createCommandRunner(s,{print:host}).runAsync('estimate walls 1.5')).rejects.toThrow('walls must be a whole number between 1 and 10.');
 });
});
