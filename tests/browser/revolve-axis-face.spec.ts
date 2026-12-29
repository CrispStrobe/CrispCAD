// SPDX-License-Identifier: BSD-3-Clause
// Revolving about a construction line in a drawn sketch and revolving a closed sketch on a flat face (v118),
// verified on both desktop (`chromium`) and touch (`ipad`).
import {expect,test} from '@playwright/test';
import type {Page} from '@playwright/test';
import type {CadDocument} from '@brickwright/cad-core';
import {addBlock,modelling,openModel,ready} from './modelling-helpers.js';
import {reveal} from './panels.js';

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

test('revolves a flat-face sketch from the Sketches list and retains the axis and placement on edit',async({page},info)=>{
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
 const savedDocument=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')??'{}') as CadDocument);
 const saved=await savedDocument(),id=saved.roots.find(id=>saved.nodes[id].kind==='revolution')!,feature=saved.nodes[id];
 expect(saved.version).toBe(118);
 if(feature?.kind!=='revolution')throw Error('Expected the saved revolution');
 const sketch=saved.sketches![feature.sketchId];
 expect(sketch.plane).toMatchObject({frame:expect.any(Object)});

 await m.press(page.getByTestId('object-name').filter({hasText:'Revolution'}));
 const edit=page.getByRole('button',{name:'Edit sketch & revolution'});
 await reveal(page,edit,'Properties');
 await m.press(edit);
 const dialog=page.getByRole('dialog',{name:'Sketch and revolution'});
 const axis=dialog.getByRole('combobox',{name:'Revolve axis'}),axisMark=dialog.locator('.sketch-revolution-axis');
 await expect(axis).toHaveValue('axh');
 await axis.selectOption('');
 expect(await axisMark.getAttribute('x1')).toBe(await axisMark.getAttribute('x2'));
 await axis.selectOption('axh');
 expect(await axisMark.getAttribute('y1')).toBe(await axisMark.getAttribute('y2'));
 await dialog.getByLabel('Sweep angle (deg)').fill('120');
 await m.press(dialog.getByRole('button',{name:'Apply sketch changes'}));
 await expect(dialog).toBeHidden({timeout:90_000});
 await ready(page);
 const edited=await savedDocument();
 expect(edited.nodes[id]).toMatchObject({angle:120,axisCurve:'axh',sketchId:feature.sketchId});
 expect(edited.nodes[id]).not.toHaveProperty('axisOffset');
 expect(edited.sketches?.[feature.sketchId]).toEqual(sketch);
});

test('draws a closed sketch on a flat face and revolves it without saving the draft first',async({page},info)=>{
 test.setTimeout(240_000);
 await openModel(page,session=>{addBlock(session,[40,30,20]);});
 const m=modelling(page,info);
 await m.goInside();
 const here=m.bar.getByRole('button',{name:'Sketch here'});
 if(!await here.isVisible())await m.tapAt((await m.faces()).sort((a,b)=>a.y-b.y)[0]);
 await expect(here).toBeVisible({timeout:60_000});
 await m.press(here);
 const sketch=page.getByRole('toolbar',{name:'Sketch',exact:true});
 await m.press(sketch.getByRole('button',{name:'Rectangle (R)'}));
 const centre=await m.centre();
 await m.tapAt({x:centre.x-35,y:centre.y+30});
 await m.tapAt({x:centre.x+55,y:centre.y-35});
 await m.press(sketch.getByRole('button',{name:'Extrude or cut (Enter)'}));
 await m.press(panelOf(page,'Extrude or cut').getByRole('button',{name:'Revolve instead',exact:true}));
 const revolve=panelOf(page,'Revolve');
 await exact(revolve);
 await m.press(revolve.getByRole('button',{name:'Apply',exact:true}));
 await expect(revolve).toBeHidden({timeout:90_000});
 await ready(page);
 await expect(page.getByTestId('object-name')).toHaveText(['Block','Revolution']);
});
