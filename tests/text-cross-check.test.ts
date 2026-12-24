// SPDX-License-Identifier: BSD-3-Clause
// Lettering in a script has exact edges: the check against the mesh kernel knows what the straight sides of its letters lose.
import {beforeAll,describe,expect,it,vi} from 'vitest';
vi.setConfig({testTimeout:120_000});
import {createCadSession} from '@brickwright/cad-core';
import {createGeometryKernel,textProfileOutlines} from '@brickwright/cad-geometry';
import {createExactBackend} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {textOutlineLoss} from '../packages/geometry/src/font-profile.js';

let exact:ExactBackend;
beforeAll(async()=>{exact=await createExactBackend({mesh:await createGeometryKernel()});},120_000);
const script=(source:string)=>{const s=createCadSession();s.addCode({version:1,language:'brickwright-cad-script',parameters:{},source},'Text');return s.state.document;};
const text=(value:string,curveSteps:number,font:'sans'|'serif'|'mono'='sans')=>({kind:'text',text:value,font,size:10,spacing:1,halign:'left',valign:'baseline',curveSteps}) as const;
const area=(points:readonly (readonly [number,number])[])=>points.reduce((sum,[x,y],i)=>{const [u,v]=points[(i+1)%points.length];return sum+(x*v-u*y)/2;},0);

describe('lettering against the mesh kernel',()=>{
 it.each([['CrispCAD',2,10],['O',2,10],['Bä',.6,3],['8',1,40]] as const)('“%s” is measured, not refused',(value,height,size)=>{
  const doc=script(`return extrudeProfile(${height}, text2d(${JSON.stringify(value)}, ${size}, "sans", "center"));`);
  expect(exact.measure(doc).bodies[0].volume).toBeGreaterThan(0);expect(exact.edges(doc,[...doc.roots]).bodies[0].edges.length).toBeGreaterThan(3);
 });
 it('also cut into a plate',()=>{
  expect(exact.measure(script('return subtract(box(40, 16, 4), move([0, 0, 1], extrudeProfile(3, text2d("OCD", 10, "sans", "center", "center"))));')).bodies[0].volume).toBeLessThan(2560);
 });
 it.each(['sans','serif','mono'] as const)('the loss covers what is lost, and not much more (%s)',font=>{
  for(const steps of [2,4,8])for(const letter of 'OCS8eg'){
   const p=text(letter,steps,font),fine=textProfileOutlines(text(letter,64,font)).flat(),coarse=textProfileOutlines(p).flat(),lost=coarse.reduce((sum,{points},i)=>sum+Math.abs(area(fine[i].points)-area(points)),0),{area:most,sag}=textOutlineLoss(p);
   expect(most).toBeGreaterThanOrEqual(lost);if(letter==='O')expect(most).toBeLessThan(lost*2.5);expect(sag).toBeGreaterThan(0);expect(sag).toBeLessThan(.5);
  }
 });
 it('straight letters lose nothing',()=>{expect(textOutlineLoss(text('HELI',4))).toEqual({area:0,sag:0});});
});
