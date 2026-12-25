// SPDX-License-Identifier: BSD-3-Clause
// Domes and split faces by hand (P49): the height in the arrow, a face split from a side and one piece pulled, a face split along a sketch.
import {expect,test} from '@playwright/test';
import {addBlock,modelling,openModel,ready} from './modelling-helpers.js';

const block:[number,number,number]=[60,40,10];
async function start(page:import('@playwright/test').Page,info:import('@playwright/test').TestInfo){
 await openModel(page,session=>{addBlock(session,block);});const m=modelling(page,info);await m.goInside();
 const volume=async()=>Number(/volume ([\d.]+) mm³/.exec(await m.run('measure exact all',/volume/))![1]);
 const tool=async(name:string)=>{await m.press(m.bar.getByRole('button',{name,exact:true}));const panel=page.getByRole('region',{name,exact:true});await expect(panel).toBeVisible({timeout:60_000});await m.press(panel.getByRole('button',{name:'Clear'}));await m.press(panel.locator('summary',{hasText:'More'}));
  const row=(label:string|RegExp)=>m.press(panel.locator('.tool-panel-list label',{hasText:label}).first().getByRole('checkbox'));
  const value=async(label:string,text:string)=>{const box=panel.getByRole('textbox',{name:label});await box.fill(text);await box.press('Enter');await expect(panel).toHaveAttribute('data-phase','exact',{timeout:60_000});};
  const apply=async()=>{await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:60_000});await ready(page);};
  return {panel,row,value,apply};};
 return {m,volume,tool};
}
test('a face becomes a dome and a hollow, as one Undo step',async({page},info)=>{
 test.setTimeout(240_000);
 const {m,volume,tool}=await start(page,info),dome=await tool('Dome');
 await expect(dome.panel).toContainText('Tap the flat faces for a dome.');await dome.row(/^ ?Top/);
 await dome.value('Height','8');await page.screenshot({path:info.outputPath('dome.png')});
 await dome.value('Height','-5');await dome.value('Height','8');await dome.apply();
 expect(await volume()).toBeCloseTo(24000+8*2400*4/9,2);
 await m.press(page.getByRole('button',{name:'Undo',exact:true}));await ready(page);expect(await volume()).toBeCloseTo(24000,3);
});
test('a face is split from a side and one piece pulled',async({page},info)=>{
 test.setTimeout(240_000);
 const {m,volume,tool}=await start(page,info),split=await tool('Split face');
 await expect(split.panel).toContainText('Tap the face to split.');await split.row(/^ ?Top/);
 await expect(split.panel).toContainText('Tap a flat face beside it');await split.row(/^ ?Right/);
 // Halfway across at first.
 await expect(split.panel.getByRole('textbox',{name:'Distance from it'})).toHaveValue(/^30/);
 await split.value('Distance from it','20');await expect(m.canvas).toHaveAttribute('data-tool-preview','true');await page.screenshot({path:info.outputPath('split.png')});await split.apply();await page.screenshot({path:info.outputPath('applied.png')});
 expect(await volume()).toBeCloseTo(24000,3);
 const listed=await m.run('faces all',/:go\(/),piece=/(\S+:go\(\S+\))/.exec(listed)![1];
 await m.run(`offset-face 3 all --face ${piece}`,/exact volume/);await ready(page);expect(await volume()).toBeCloseTo(24000+3*1600,2);
 await page.screenshot({path:info.outputPath('pulled.png')});
});
test('a face is split along a sketch drawn on it',async({page},info)=>{
 test.setTimeout(300_000);
 const {m,volume}=await start(page,info),here=m.bar.getByRole('button',{name:'Sketch here'});
 if(!await here.isVisible()){const top=(await m.faces()).sort((a,b)=>a.y-b.y)[0];await m.tapAt(top);}
 await expect(here).toBeVisible({timeout:60_000});await m.press(here);
 const tools=page.getByRole('toolbar',{name:'Sketch',exact:true});await expect(tools).toBeVisible();await m.press(tools.getByRole('button',{name:'Rectangle (R)'}));
 const c=await m.centre();await m.tapAt({x:c.x-20,y:c.y+20});await m.tapAt({x:c.x+60,y:c.y-40});
 await expect.poll(async()=>JSON.parse(await page.locator('[data-sketch]').getAttribute('data-sketch')??'{}').areas).toBe(1);
 await m.press(tools.getByRole('button',{name:'Extrude or cut (Enter)'}));
 const panel=page.getByRole('region',{name:'Extrude or cut',exact:true});await expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});
 await panel.getByRole('combobox',{name:'Into the face or out of it'}).selectOption('mark');await expect(panel).toContainText('Top · face split');await expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});
 await expect(panel.getByRole('textbox',{name:'Distance'})).toBeHidden();await expect(m.canvas).toHaveAttribute('data-tool-preview','true');
 await page.screenshot({path:info.outputPath('mark.png')});
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 expect(await volume()).toBeCloseTo(24000,3);expect((await m.run('faces all',/:go\(/)).match(/:go\(/g)!.length).toBeGreaterThan(0);
 await page.screenshot({path:info.outputPath('mark-applied.png')});
});
