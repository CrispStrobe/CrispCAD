// SPDX-License-Identifier: BSD-3-Clause
// Sketch on a face (P14): tap the top of a box, Sketch here, draw a rectangle on that face with the view turned to it,
// then cut it in with the arrow and its number. The pocket stays on the top when the box grows. A second spec does the
// same from the menu with the keyboard alone and extrudes outward. By mouse on `chromium` and by finger on `ipad`.
import {expect,test} from '@playwright/test';
import type {Page} from '@playwright/test';
import {addBlock,modelling,openModel,ready} from './modelling-helpers.js';

const panelOf=(page:Page,name:string)=>page.getByRole('region',{name,exact:true});
const exact=(panel:ReturnType<typeof panelOf>)=>expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});
const shot=(page:Page,info:import('@playwright/test').TestInfo,name:string)=>page.screenshot({path:info.outputPath(name)});

test('tap the top, sketch there, cut a pocket with the arrow; it stays on the top as the box grows',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,session=>{addBlock(session,[40,30,20]);});
 const m=modelling(page,info);
 // The height is a parameter, so that the box can grow later.
 await m.tapAt(await m.centre());await m.run('param h 20 mm',/h/);await m.run('param drive Block height h',/h/);await ready(page);
 await m.goInside();
 // The top is the face highest up in the view; a tap on it chooses it (the tap that went in may have met an edge).
 const here=m.bar.getByRole('button',{name:'Sketch here'});
 if(!await here.isVisible()){const top=(await m.faces()).sort((a,b)=>a.y-b.y)[0];await m.tapAt(top);}
 await expect(here).toBeVisible({timeout:60_000});
 expect((await here.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await shot(page,info,'1-face-chosen.png');
 const camera=await m.canvas.getAttribute('data-camera-position');
 await m.press(here);
 const dialog=page.getByRole('dialog',{name:'Sketch and extrusion'});
 await expect(dialog).toBeVisible();await expect(dialog).toContainText('On the face: Top');
 // The view turned to look at the face.
 await expect.poll(()=>m.canvas.getAttribute('data-camera-position')).not.toBe(camera);
 await dialog.getByRole('textbox',{name:'Sketch width (mm)'}).fill('10');await dialog.getByRole('textbox',{name:'Sketch depth (mm)'}).fill('6');
 await shot(page,info,'2-sketch-on-face.png');
 const next=dialog.getByRole('button',{name:'Next: extrude or cut'});if(m.touch)expect((await next.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await m.press(next);await expect(dialog).toBeHidden();
 const panel=panelOf(page,'Extrude or cut'),arrow=page.getByRole('slider',{name:'Distance'});
 await exact(panel);await expect(panel).toContainText('Top · cut');
 const box=(await arrow.boundingBox())!;expect(Math.min(box.width,box.height)).toBeGreaterThanOrEqual(44);
 await shot(page,info,'3-cut-tool.png');
 // Type the depth into the view: 4 mm.
 await m.canvas.focus();await page.keyboard.type('4');await page.keyboard.press('Enter');await exact(panel);
 await shot(page,info,'4-cut-exact.png');
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 expect(await m.volume('Cut in Block')).toBeCloseTo(24000-240,3);
 // One Undo step takes the sketch and the pocket away; Redo brings both back.
 await m.press(page.getByRole('button',{name:'Undo',exact:true}));await ready(page);expect(await m.volume('Block')).toBeCloseTo(24000,3);
 await m.press(page.getByRole('button',{name:'Redo',exact:true}));await ready(page);expect(await m.volume('Cut in Block')).toBeCloseTo(24000-240,3);
 // The box grows to 40 mm high; the pocket goes up with the top (recomputed on the exact kernel).
 await m.run('param h 40 mm',/h = 40|Recompute/);await ready(page);
 await expect.poll(async()=>await m.volume('Cut in Block'),{timeout:120_000}).toBeCloseTo(48000-240,3);
 const frame=await m.run('face-sketch frame "Cut in Block" --face top',/0, 0 at/);
 expect(frame).toMatch(/0, 0 at \[0, 0, \d+(\.\d+)?\]/);
 await shot(page,info,'5-grown.png');
});

test('from the menu with the keyboard alone: a face, the sketch, and a boss pulled outward',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,session=>{addBlock(session,[40,30,20]);});
 const m=modelling(page,info);await m.tapAt(await m.centre());await expect(m.canvas).toHaveAttribute('data-selected','1');
 await page.locator('summary[aria-label="Edit menu"]').focus();await page.keyboard.press('Enter');
 await page.getByRole('button',{name:'Sketch on a face',exact:true}).focus();await page.keyboard.press('Enter');
 await expect(m.canvas).toHaveAttribute('data-part-pick',/.+/,{timeout:120_000});
 // Up and down step through the faces; Enter goes to the first tool in the bar, Sketch here.
 await m.canvas.focus();await page.keyboard.press('ArrowUp');
 const here=m.bar.getByRole('button',{name:'Sketch here'});await expect(here).toBeVisible({timeout:30_000});
 await page.keyboard.press('Enter');await expect(here).toBeFocused();await page.keyboard.press('Enter');
 const dialog=page.getByRole('dialog',{name:'Sketch and extrusion'});await expect(dialog).toBeVisible();
 await expect(dialog).toContainText('On the face:');
 await dialog.getByRole('combobox',{name:'Profile'}).selectOption('circle');
 const radius=dialog.getByRole('textbox',{name:'Sketch radius (mm)'});await radius.focus();await radius.fill('4');
 await dialog.getByRole('button',{name:'Next: extrude or cut'}).focus();await page.keyboard.press('Enter');
 const panel=panelOf(page,'Extrude or cut');await exact(panel);
 await panel.getByRole('combobox',{name:'Into the face or out of it'}).selectOption('extrude');await exact(panel);
 await shot(page,info,'6-boss-tool.png');
 await m.canvas.focus();await page.keyboard.type('3');await page.keyboard.press('Enter');await exact(panel);
 await page.keyboard.press('Enter');await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 expect(await m.volume('Extrusion on Block')).toBeCloseTo(24000+Math.PI*16*3,2);
});
