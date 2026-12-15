// SPDX-License-Identifier: BSD-3-Clause
// A sketch that reaches past its face (P40): by how much on which side, the parts outside, and their hatching.
import {expect,it} from 'vitest';
import {hatch,outsideParts,pastFace} from '@brickwright/cad-core';

const box={min:[-20,-15] as const,max:[20,15] as const};
const rect=(x0:number,y0:number,x1:number,y1:number):[number,number][]=>[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];

it('says by how much a sketch reaches past each side, largest first, and nothing for one inside',()=>{
 expect(pastFace([rect(-10,-20,0,-10)],box)).toEqual([{side:'lower',by:5}]);
 expect(pastFace([rect(15,10,30,18)],box)).toEqual([{side:'right',by:10},{side:'upper',by:3}]);
 expect(pastFace([rect(-5,-5,5,5)],box)).toEqual([]);
});
it('cuts out the parts outside and hatches them inside their outline',()=>{
 const parts=outsideParts(rect(-10,-20,0,-10),box);
 expect(parts).toHaveLength(1);
 const ys=parts[0].map(p=>p[1]);expect(Math.min(...ys)).toBe(-20);expect(Math.max(...ys)).toBe(-15);
 const lines=hatch(parts[0],1);expect(lines.length).toBeGreaterThan(5);
 for(const [a,b] of lines)for(const p of [a,b]){expect(p[1]).toBeGreaterThanOrEqual(-20-1e-9);expect(p[1]).toBeLessThanOrEqual(-15+1e-9);expect(p[0]).toBeGreaterThanOrEqual(-10-1e-9);expect(p[0]).toBeLessThanOrEqual(1e-9);}
 expect(outsideParts(rect(-5,-5,5,5),box)).toEqual([]);
});
