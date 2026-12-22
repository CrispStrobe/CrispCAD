// SPDX-License-Identifier: BSD-3-Clause
// The Rib dialog: a line above the floor of a tray becomes a wall in it, is refused on the wrong side, and can be edited.
import {expect,test} from '@playwright/test';
import {modelling,openModel,ready} from './modelling-helpers.js';

test('turn a line into a rib of a tray, then make it thicker',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,session=>{
  const id=session.addCode({version:2,language:'brickwright-cad-script',parameters:{},source:'return subtract(move([0, 0, 15], box(60, 40, 30)), move([0, 0, 23], box(54, 34, 40)));'},'Tray');
  session.addDatumPlane({name:'Level',base:'XY',offset:20});const [level]=Object.keys(session.state.document.datumPlanes!);
  session.addSketch({kind:'path',id:'line',points:[[-5,3],[5,3]]},{name:'Middle',plane:{datum:level}});session.select([id]);
 });
 const m=modelling(page,info),tray=60*40*30-54*34*27;
 await m.run('select "Tray"',/Select 1 object/);
 const open=async(name:string)=>{await m.canvas.focus();await page.keyboard.press('Control+Shift+P');const palette=page.getByRole('dialog',{name:'Command palette'});await palette.getByRole('combobox').fill(name);await page.keyboard.press('Enter');const dialog=page.getByRole('dialog',{name,exact:true});await expect(dialog).toBeVisible();return dialog;};
 const rib=await open('Rib');
 // The dialog proposes the side the body is on.
 await expect(rib.getByLabel(/^Line/)).toHaveValue(/.+/);await expect(rib.getByLabel('Grows').locator('option:checked')).toHaveText('Behind the sketch');
 await rib.getByLabel('Grows').selectOption('front');await m.press(rib.getByRole('button',{name:'Add rib'}));await expect(rib.getByRole('status')).toContainText('not closed in');
 await rib.getByLabel('Grows').selectOption('back');await m.press(rib.getByRole('button',{name:'Add rib'}));await expect(rib).toBeHidden();await ready(page);
 expect(await m.volume('Tray')).toBeCloseTo(tray+54*2*17,2);
 const edit=await open('Edit rib');await expect(edit.getByLabel('Thickness (mm)')).toHaveValue('2');
 await edit.getByLabel('Thickness (mm)').fill('3');await edit.getByLabel('Draft (°)').fill('2');
 await m.press(edit.getByRole('button',{name:'Apply rib changes'}));await expect(edit).toBeHidden();await ready(page);
 expect(await m.volume('Tray')).toBeCloseTo(tray+54*17*(3+17*Math.tan(Math.PI/90)),2);
 await m.press(page.getByRole('button',{name:'Undo',exact:true}));await ready(page);await m.press(page.getByRole('button',{name:'Undo',exact:true}));await ready(page);
 expect(await m.volume('Tray')).toBeCloseTo(tray,2);
});
