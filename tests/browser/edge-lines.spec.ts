// SPDX-License-Identifier: BSD-3-Clause
// Edges of a body chosen in the view carry a pipe: one line through space, with a bead along it. By mouse on `chromium`
// and by finger on `ipad`.
import {expect,test} from '@playwright/test';
import {addBlock,modelling,openModel} from './modelling-helpers.js';
import {saved} from './ui.js';

test.use({actionTimeout:15_000});
test('two edges that meet carry one pipe',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,session=>{addBlock(session,[40,20,10]);});const m=modelling(page,info),shot=(name:string)=>page.screenshot({path:info.outputPath(name),timeout:90_000});
 await m.goInside();
 // Of the four edges on top the two nearest the bottom of the view: they meet in the front corner.
 const top=(await m.edges()).filter(edge=>edge.visible).sort((a,b)=>a.y-b.y).slice(0,4).sort((a,b)=>b.y-a.y).slice(0,2);await m.chooseEdges(...top);
 const tool=m.bar.getByRole('button',{name:'Along edges',exact:true});await expect(tool).toBeVisible();await shot('1-chosen.png');await m.press(tool);
 const sweep=page.getByRole('dialog',{name:'Sweep along path'});await expect(sweep).toHaveAttribute('data-preview','shown',{timeout:90_000});await sweep.getByLabel('Diameter (mm)').fill('2');await page.waitForTimeout(600);await shot('2-pipe.png');
 await m.press(sweep.getByRole('button',{name:'Create sweep'}));await expect(sweep).toBeHidden();await expect(page.getByText('2 bodies').first()).toBeVisible();await page.waitForTimeout(800);await shot('3-made.png');
 await saved(page);const doc=await page.evaluate(()=>JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')!)) as {version:number;sketches:Record<string,{name:string;profile:{points:unknown[];along:{edges:unknown[]}}}>},[line]=Object.values(doc.sketches);
 expect(doc.version).toBe(105);expect(line.name).toBe('Edge of Block');expect(line.profile.points).toHaveLength(3);expect(line.profile.along.edges).toHaveLength(2);
});
