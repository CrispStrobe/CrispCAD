// SPDX-License-Identifier: BSD-3-Clause
// kernelCAD's sheetMetal().bend() as sheet metal. The reference values are kernelCAD's own (lab c8bface2, OpenCASCADE), measured
// on these scripts on 2026-12-14: volume and box of the bent part.
import {beforeAll,expect,it} from 'vitest';
import {importKernelCADFile,validateDocument} from '@brickwright/cad-core';
import type {ExactCommandHost} from '@brickwright/cad-core';
import {createExactBackend,runExactRequest,EXACT_LIMITS_DESKTOP} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';

let exact:ExactBackend,host:ExactCommandHost;
beforeAll(async()=>{exact=await createExactBackend();host={run:async request=>runExactRequest(exact,request,0,{limits:EXACT_LIMITS_DESKTOP})};},120_000);
const blank=`const p = path().moveTo(0,0).lineTo(100,0).lineTo(100,40).lineTo(0,40).close();
const s = sheetMetal(p, { thickness: 2, kFactor: 0.4 });
return `;
const convert=async(body:string)=>(await importKernelCADFile('part.kcad.ts',blank+body,{},{ownWork:true},host)).fragment;

it.each([
 ['the side with the shorter blank moves','s.bend({ atX: 25 }, 90, 2).bend({ atX: 75 }, 90, 2)',8050.265482457439,[23.199114857512853,0,0],[76.80088514248715,40,26.800885142487147]],
 ['along the other axis, down','s.bend({ atY: 30 }, -60, 2.5)',8041.887902047865,[0,0,-8.413869562351152],[100,36.3053003778184,2]],
 ['a line on a side that has moved','s.bend({ atX: 25 }, 90, 2).bend({ atX: 10 }, -70, 1.5)',8044.680428851054,[14.135477644889665,0,0],[100,40,21.62448580310043]],
 ['down, further down on that side, and up at the other end','s.bend({ atX: 75 }, -90, 2).bend({ atX: 88 }, -45, 2).bend({ atX: 20 }, 90, 2)',8062.831853071791,[18.199114857512853,0,-22.237531698537772],[76.80088514248715,40,21.800885142487147]],
 ['in the middle','s.bend({ atX: 50 }, 45, 2)',8012.566370614354,[0,0,0],[86.30670424113943,40,37.16362098277656]],
] as const)('bends as kernelCAD does: %s',async(_name,body,volume,min,max)=>{
 const doc=await convert(body);validateDocument(doc);expect(doc.version).toBe(61);
 const [part]=exact.measure(doc).bodies;
 expect(Math.abs(part.volume/volume-1)).toBeLessThan(1e-9);
 for(let i=0;i<3;i++){expect(part.bounds.min[i]).toBeCloseTo(min[i],6);expect(part.bounds.max[i]).toBeCloseTo(max[i],6);}
 const [flat]=exact.flatPatterns(doc,doc.roots,{}).bodies;
 expect([...flat.size].sort((a,b)=>b-a).map(v=>Number(v.toFixed(9)))).toEqual([100,40]);expect(flat.area).toBeCloseTo(4000,8);expect(flat.bends.every(b=>b.name&&b.kFactor===.4)).toBe(true);
},60_000);
it('keeps cuts after a bend, and refuses what it cannot place',async()=>{
 const doc=await convert('s.bend({ atX: 30 }, 90, 2).subtract(cylinder(20, 3).translate(70, 20, -5))');
 expect(Math.abs(exact.measure(doc).bodies[0].volume/7968.584073464104-1)).toBeLessThan(1e-9);
 await expect(convert("s.bend({ face: 'right' }, 90, 2)")).rejects.toThrow('{ atX } or { atY }');
 await expect(convert('s.bend({ atX: 30 }, 90, 2).bend({ atY: 10 }, 90, 2)')).rejects.toThrow('across an earlier bend');
 await expect(convert('box(10,10,10).bend({ atX: 5 }, 90, 2)')).rejects.toThrow('one sheetMetal() blank');
 await expect(convert('s.bend({ atX: 30 }, 90, 2).flattenPattern()')).rejects.toThrow('sheetmetal flat');
 await expect(importKernelCADFile('part.kcad.ts',blank+'s.bend({ atX: 30 }, 90, 2)',{},{ownWork:true})).rejects.toThrow();
},60_000);
