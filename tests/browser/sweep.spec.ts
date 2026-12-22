// SPDX-License-Identifier: BSD-3-Clause
// The Sweep along path panel: a round pipe needs only a path sketch, a profile sketch can twist.
import {expect,test} from '@playwright/test';
import {modelling,openModel,ready} from './modelling-helpers.js';

test('make a hollow pipe along a path sketch, then sweep a sketch along it',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,session=>{
  session.addSketch({kind:'path',id:'line',points:[[0,0],[0,50]]},{name:'Line',plane:'XZ'});
  session.addSketch({kind:'rectangle',id:'rect',width:6,depth:4},{name:'Flat',plane:'XY'});
 });
 const m=modelling(page,info),panel=page.getByRole('dialog',{name:'Sweep along path'});
 const open=async()=>{await m.canvas.focus();await page.keyboard.press('Control+Shift+P');const palette=page.getByRole('dialog',{name:'Command palette'});await palette.getByRole('combobox').fill('Sweep along path');await page.keyboard.press('Enter');await expect(panel).toBeVisible();};
 await open();
 await expect(panel.getByLabel('Profile')).toHaveValue('');await expect(panel.getByLabel('Path').locator('option:checked')).toHaveText('Line');
 await expect(panel.getByLabel('Twist (°)')).toBeHidden();
 await panel.getByLabel('Diameter (mm)').fill('10');await panel.getByLabel('Wall (mm)').fill('6');
 await m.press(panel.getByRole('button',{name:'Create sweep'}));await expect(panel).toContainText('thinner than half the diameter');
 await panel.getByLabel('Wall (mm)').fill('1');await m.press(panel.getByRole('button',{name:'Create sweep'}));
 await expect(panel).toBeHidden();await ready(page);
 expect(await m.volume('Pipe')).toBeCloseTo(Math.PI*9*50,-1);
 await open();await panel.getByLabel('Profile').selectOption({label:'Flat'});
 await expect(panel.getByLabel('Wall (mm)')).toBeHidden();await panel.getByLabel('Twist (°)').fill('90');
 await m.press(panel.getByRole('button',{name:'Create sweep'}));await expect(panel).toBeHidden();await ready(page);
 expect(await m.volume('Sweep')).toBeCloseTo(24*50,-1);
});
