// SPDX-License-Identifier: BSD-3-Clause
// Revolving about a construction line in a drawn sketch and revolving a closed sketch on a flat face (v118),
// verified on both desktop (`chromium`) and touch (`ipad`).
import {expect,test} from '@playwright/test';
import type {Page} from '@playwright/test';
import {addBlock,modelling,openModel,ready} from './modelling-helpers.js';

const panelOf=(page:Page,name:string)=>page.getByRole('region',{name,exact:true});
const exact=(panel:ReturnType<typeof panelOf>)=>expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});

function drawnRectWithHorizAxis(x0:number,x1:number,y0:number,y1:number,axisY:number){
 return {
  kind:'drawing' as const,
  id:'draw',
  points:{p0:[x0,y0] as [number,number],p1:[x1,y0] as [number,number],p2:[x1,y1] as [number,number],p3:[x0,y1] as [number,number],a0:[0,axisY] as [number,number],a1:[12,axisY] as [number,number]},
  curves:[
   {id:'c0',kind:'line' as const,from:'p0',to:'p1'},
   {id:'c1',kind:'line' as const,from:'p1',to:'p2'},
   {id:'c2',kind:'line' as const,from:'p2',to:'p3'},
   {id:'c3',kind:'line' as const,from:'p3',to:'p0'},
   {id:'axh',kind:'line' as const,from:'a0',to:'a1',construction:true as const},
  ],
 };
}

test('revolves a drawn sketch around its horizontal construction line and saves v118',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,session=>{
  session.addSketch(drawnRectWithHorizAxis(4,14,5,11,0),{name:'HorizAxis',plane:'XY'});
 });
 const m=modelling(page,info);
 await m.press(page.getByRole('button',{name:'Revolve sketch: HorizAxis'}));
 const panel=panelOf(page,'Revolve');
 await expect(panel).toBeVisible({timeout:90_000});
 const axisSelect=panel.getByRole('combobox',{name:'Revolve axis'});
 await expect(axisSelect).toBeVisible();
 await expect(axisSelect).toHaveValue('axh');
 await expect(axisSelect.locator('option')).toHaveText(['Construction line 1 (horizontal)','Profile edge (X = 4 mm)']);
 await exact(panel);
 await m.press(panel.getByRole('button',{name:'Apply'}));
 await expect(panel).toBeHidden({timeout:90_000});
 await ready(page);
 // Hollow cylinder: pi * (11^2 - 5^2) * 10 = 960 * pi ≈ 3015.93 mm³.
 expect(await m.volume('Revolution')).toBeCloseTo(Math.PI*(121-25)*10,0);
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')||'{}') as {version?:number;nodes?:Record<string,{kind?:string;axisCurve?:string}>});
 expect(saved.version).toBe(118);
 const rev=Object.values(saved.nodes??{}).find(n=>n.kind==='revolution');
 expect(rev?.axisCurve).toBe('axh');
});

test('revolves a closed sketch drawn on a flat face from the Sketches list and saves v118',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,session=>{
  const box=addBlock(session,[40,30,20]);
  session.addSketch(drawnRectWithHorizAxis(2,10,2,8,-2),{name:'FaceTurn',plane:{face:`${box}:f1`}});
 });
 const m=modelling(page,info);
 await m.press(page.getByRole('button',{name:'Revolve sketch',exact:true}));
 const panel=panelOf(page,'Revolve');
 await expect(panel).toBeVisible({timeout:90_000});
 await expect(panel.getByRole('button',{name:'Extrude instead'})).toHaveCount(0);
 const axisSelect=panel.getByRole('combobox',{name:'Revolve axis'});
 await expect(axisSelect).toBeVisible();
 await expect(axisSelect).toHaveValue('axh');
 await exact(panel);
 await m.press(panel.getByRole('button',{name:'Apply'}));
 await expect(panel).toBeHidden({timeout:90_000});
 await ready(page);
 // Hollow cylinder on top face: pi * (10^2 - 4^2) * 8 = 672 * pi ≈ 2111.15 mm³.
 expect(await m.volume('Revolution')).toBeCloseTo(Math.PI*(100-16)*8,0);
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')||'{}') as {version?:number;sketches?:Record<string,{plane?:{frame?:unknown}}>});
 expect(saved.version).toBe(118);
 const sk=Object.values(saved.sketches??{})[0];
 expect(sk?.plane?.frame).toBeDefined();
});
