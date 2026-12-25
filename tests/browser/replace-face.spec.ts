// SPDX-License-Identifier: BSD-3-Clause
// Replace a face by hand (P49): tap the face, then the one where it shall end. By mouse on `chromium`, by finger on `ipad`.
import {expect,test} from '@playwright/test';
import type {CadSession} from '@brickwright/cad-core';
import {modelling,openModel,ready} from './modelling-helpers.js';

/** A plate with a step on its left. */
function stepped(session:CadSession){
 const block=(size:[number,number,number],position:[number,number,number])=>session.add({kind:'box',size},{transform:{position,rotation:[0,0,0],scale:[1,1,1]}});
 session.combine('union',[block([60,40,10],[0,0,5]),block([20,40,8],[-20,0,14])]);
}
test('a face ends at another one, then beyond it, as one Undo step',async({page},info)=>{
 test.setTimeout(240_000);
 await openModel(page,stepped);
 const m=modelling(page,info);await m.goInside();
 const replace=m.bar.getByRole('button',{name:'Replace face',exact:true}),panel=page.getByRole('region',{name:'Replace face',exact:true}),list=panel.locator('.tool-panel-list');
 const volume=async()=>Number(/volume ([\d.]+) mm³/.exec(await m.run('measure exact all',/volume/))![1]);
 await m.press(replace);await expect(panel).toBeVisible({timeout:60_000});
 // From nothing, and by the list, so that it does not hang on where the view shows the two tops.
 await m.press(panel.getByRole('button',{name:'Clear'}));await expect(panel).toContainText('Tap the flat face to replace.');
 await m.press(panel.locator('summary',{hasText:'More'}));
 const tops=list.locator('label',{hasText:/^ ?Top/});expect(await tops.count()).toBeGreaterThan(0);
 const targets=await m.faces(),labels=await list.locator('label').allTextContents();expect(labels.length).toBeGreaterThanOrEqual(8);expect(targets.length).toBeGreaterThan(0);
 // The right side, then the left one is parallel: the plate becomes as thin as said.
 await m.press(list.locator('label',{hasText:'Right'}).first().getByRole('checkbox'));await expect(panel).toContainText('Tap the face where it shall end.');
 await m.press(list.locator('label',{hasText:'Left'}).first().getByRole('checkbox'));
 const distance=panel.getByRole('textbox',{name:'Beyond it'});await distance.fill('75');await distance.press('Enter');
 await expect(panel).toHaveAttribute('data-phase','exact',{timeout:60_000});
 await page.screenshot({path:info.outputPath('replace.png')});
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:60_000});await ready(page);
 expect(await volume()).toBeCloseTo(75*40*10+20*40*8,3);
 await m.press(page.getByRole('button',{name:'Undo',exact:true}));await ready(page);
 expect(await volume()).toBeCloseTo(60*40*10+20*40*8,3);
});
