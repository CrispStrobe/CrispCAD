// SPDX-License-Identifier: BSD-3-Clause
// Sheet metal in the editor: a plate, a flange by arrow and fields, the flat pattern beside the model with
// linked selection and the DXF for cutting, a bend at a line, changing one by tapping it.
// By mouse on `chromium` and by finger on `ipad`.
import {readFile} from 'node:fs/promises';
import {expect,test} from '@playwright/test';
import type {Page} from '@playwright/test';
import {modelling,openModel,ready} from './modelling-helpers.js';

const panelOf=(page:Page,name:string)=>page.getByRole('region',{name,exact:true});
const exact=(panel:ReturnType<typeof panelOf>)=>expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});
async function menu(page:Page,m:ReturnType<typeof modelling>,label:string){await m.press(page.locator('summary[aria-label="Edit menu"]'));await m.press(page.getByRole('button',{name:label,exact:true}).last());}
async function plate(page:Page,m:ReturnType<typeof modelling>){
 await menu(page,m,'Sheet');const panel=panelOf(page,'Sheet');
 await expect(panel).toContainText('inside radius 2 mm',{timeout:60_000});
 await panel.getByRole('textbox',{name:'Thickness (mm)'}).fill('2');await panel.getByRole('combobox',{name:'Material'}).selectOption('steel');
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:120_000});await ready(page);
}
/** Choose edges from the list under More, by their length. */
async function listEdge(page:Page,m:ReturnType<typeof modelling>,panel:ReturnType<typeof panelOf>,length:number,which=0){
 const more=panel.locator('details.tool-panel-more');if(await more.getAttribute('open')===null)await m.press(more.locator('summary'));
 const box=panel.getByRole('checkbox',{name:new RegExp(`upper edge, ${length} mm$`)}).nth(which);await box.scrollIntoViewIfNeeded();await m.press(box);
}

test('a plate, a flange, the flat pattern beside it and the DXF for cutting',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,()=>{});const m=modelling(page,info);await plate(page,m);
 await page.screenshot({path:info.outputPath('1-plate.png')});
 await m.goInside();await menu(page,m,'Flange');
 const panel=panelOf(page,'Flange');await expect(panel).toContainText('Tap the edges of the sheet',{timeout:60_000});
 await expect(panel.getByRole('button',{name:'Apply'})).toBeDisabled();
 await listEdge(page,m,panel,100);await exact(panel);
 await expect(panel).toContainText('outside size stays');await expect(panel).toContainText('The sheet is cut 4 mm shorter');await expect(panel.getByRole('combobox',{name:'Bends',exact:true})).toHaveValue('up');
 await m.canvas.focus();await page.keyboard.type('30');await page.keyboard.press('Enter');await exact(panel);
 await page.screenshot({path:info.outputPath('2-flange.png')});
 const apply=panel.getByRole('button',{name:'Apply'});await apply.scrollIntoViewIfNeeded();await m.press(apply);await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 // The flat pattern: 60 − 4 + 30 − 4 + 4.524 on the short side.
 await menu(page,m,'Flat pattern');const flat=panelOf(page,'Flat pattern');
 await expect(flat).toHaveAttribute('data-state','ready',{timeout:60_000});await expect(flat).toContainText('100 × 86.524 mm, 2 mm thick');
 const row=flat.getByRole('row').filter({hasText:'Flange'});await expect(row).toContainText('90°');await expect(row).toContainText('0.44');
 await m.press(row.getByRole('button'));await expect(flat.locator('g[data-bend="0"]')).toHaveAttribute('data-chosen','');
 await page.screenshot({path:info.outputPath('3-flat.png')});
 // The model stays in view beside it.
 const view=(await m.canvas.boundingBox())!;expect(Math.min(view.width,view.height)).toBeGreaterThan(300);
 await expect(flat.getByRole('button',{name:'For cutting (DXF)'})).toBeInViewport({ratio:1});
 const [download]=await Promise.all([page.waitForEvent('download'),m.press(flat.getByRole('button',{name:'For cutting (DXF)'}))]);
 const dxf=await readFile((await download.path())!,'utf8');expect(dxf).toContain('OUTLINE');expect(dxf.slice(dxf.indexOf('ENTITIES'))).not.toContain('BEND_UP');
 // It follows the model: Undo takes the flange away.
 await m.press(page.getByRole('button',{name:'Undo',exact:true}));await ready(page);await expect(flat).toContainText('100 × 60 mm',{timeout:60_000});
});

test('fold the plate at a line, then change the bend',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,()=>{});const m=modelling(page,info);await plate(page,m);
 await m.goInside();
 // The face in the middle was tapped: the bar offers Bend for it.
 await m.press(m.bar.getByRole('button',{name:'Bend',exact:true}));
 const panel=panelOf(page,'Bend');await exact(panel);await expect(panel).toContainText('Line at X 0');
 const at=panel.getByRole('textbox',{name:'At X (mm)'});await at.fill('20');await at.press('Tab');await expect(panel).toContainText('Line at X 20');await exact(panel);
 await page.screenshot({path:info.outputPath('1-bend.png')});
 await m.press(panel.getByRole('button',{name:'Other side moves'}));await exact(panel);await m.press(panel.getByRole('button',{name:'Other side moves'}));await exact(panel);
 const apply=panel.getByRole('button',{name:'Apply'});await apply.scrollIntoViewIfNeeded();await m.press(apply);await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 expect(await m.volume('Bend')).toBeCloseTo(12022.619,2);
 // From the inspector or by tapping the round: the same tool with its values.
 await m.press(page.getByRole('button',{name:'Change bend'}));await exact(panel);
 await expect(panel.getByRole('textbox',{name:'Angle',exact:true})).toHaveValue('90');
 await m.canvas.focus();await page.keyboard.type('45');await page.keyboard.press('Enter');await exact(panel);await page.keyboard.press('Enter');await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 expect(await m.volume('Bend')).toBeCloseTo(12011.310,2);
 await m.press(page.getByRole('button',{name:'Change bend'}));await exact(panel);const remove=panel.getByRole('button',{name:'Remove'});await remove.scrollIntoViewIfNeeded();await m.press(remove);
 await expect(panel).toBeHidden({timeout:90_000});await ready(page);expect(await m.volume('Sheet')).toBeCloseTo(12000,3);
});

test('pull the arrow to change the length of a flange',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,()=>{});const m=modelling(page,info);await plate(page,m);await m.goInside();await menu(page,m,'Flange');
 const panel=panelOf(page,'Flange');await listEdge(page,m,panel,100,1);await exact(panel);
 const arrow=page.getByRole('slider',{name:'Length'}),before=Number(await arrow.getAttribute('aria-valuenow')),box=(await arrow.boundingBox())!,start={x:box.x+box.width/2,y:box.y+box.height/2};
 expect(Math.min(box.width,box.height)).toBeGreaterThanOrEqual(44);
 const way=await page.locator('.tool-handle-layer line').evaluate(line=>{const [x1,y1,x2,y2]=['x1','y1','x2','y2'].map(key=>Number(line.getAttribute(key))),length=Math.hypot(x2-x1,y2-y1)||1;return {x:(x2-x1)/length*12,y:(y2-y1)/length*12};});
 await m.drag(start,{x:start.x+way.x,y:start.y+way.y},async()=>{await expect(m.canvas).toHaveAttribute('data-tool-preview','true');});
 await expect(panel).toHaveAttribute('data-phase',/exact|failed/,{timeout:90_000});const now=Number(await arrow.getAttribute('aria-valuenow'));if(await panel.getAttribute('data-phase')==='failed')throw new Error(`${now}: ${await panel.getByRole('alert').innerText()}`);expect(now).not.toBe(before);
 await m.canvas.focus();await page.keyboard.press('Escape');await expect(panel).toBeHidden();
});

test('turn a flange with the arrow; past 0 it goes to the other side of the sheet',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,()=>{});const m=modelling(page,info);await plate(page,m);await m.goInside();await menu(page,m,'Flange');
 let panel=panelOf(page,'Flange');await listEdge(page,m,panel,100);await exact(panel);
 await m.press(panel.getByRole('group',{name:'The arrow changes'}).getByRole('button',{name:'Angle'}));
 panel=panelOf(page,'Flange');await exact(panel);const arrow=page.getByRole('slider',{name:'Angle'});await expect(arrow).toHaveAttribute('aria-valuenow','90');
 await expect(panel.getByRole('textbox',{name:'Length'})).toHaveValue('20');
 const box=(await arrow.boundingBox())!,start={x:box.x+box.width/2,y:box.y+box.height/2};
 const way=await page.locator('.tool-handle-layer line').evaluate(line=>{const [x1,y1,x2,y2]=['x1','y1','x2','y2'].map(key=>Number(line.getAttribute(key))),length=Math.hypot(x2-x1,y2-y1)||1;return {x:(x2-x1)/length*40,y:(y2-y1)/length*40};});
 await m.drag(start,{x:start.x+way.x,y:start.y+way.y});await exact(panel);expect(Number(await arrow.getAttribute('aria-valuenow'))).not.toBe(90);
 const typed=panel.getByRole('textbox',{name:'Angle',exact:true});await typed.fill('-90');await typed.press('Enter');await exact(panel);
 await page.screenshot({path:info.outputPath('turned.png'),scale:'css'});
 const apply=panel.getByRole('button',{name:'Apply'});await apply.scrollIntoViewIfNeeded();await m.press(apply);await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 const text=await m.run('measure exact "Flange"',/volume/);expect(text).toMatch(/bounds \[-?[\d.]+, -?[\d.]+, -18\]/);
});

test('says at the place what does not work, and Escape leaves the model as it was',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,()=>{});const m=modelling(page,info);await plate(page,m);await m.goInside();await menu(page,m,'Flange');
 const panel=panelOf(page,'Flange');await listEdge(page,m,panel,100);await exact(panel);
 await m.canvas.focus();await page.keyboard.type('3');await page.keyboard.press('Enter');
 await expect(panel.getByRole('alert')).toContainText('must be longer than 4 mm',{timeout:60_000});await expect(panel.getByRole('button',{name:'Apply'})).toBeDisabled();
 await m.canvas.focus();await page.keyboard.press('Escape');await expect(panel).toBeHidden();await ready(page);
 expect(await m.volume('Sheet')).toBeCloseTo(12000,3);
});
