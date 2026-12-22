// SPDX-License-Identifier: BSD-3-Clause
// The Screw thread and Spring dialogs: a threaded rod, the thread in a body where a face is tapped, and a tapered spring.
import {expect,test} from '@playwright/test';
import {addBlock,modelling,openModel,ready} from './modelling-helpers.js';

test('model a thread on a rod and in a block, then a spring',async({page},info)=>{
 test.setTimeout(420_000);
 await openModel(page,session=>{addBlock(session,[30,30,12]);});
 const m=modelling(page,info);
 const open=async(name:string)=>{await m.canvas.focus();await page.keyboard.press('Control+Shift+P');const palette=page.getByRole('dialog',{name:'Command palette'});await palette.getByRole('combobox').fill(name);await page.keyboard.press('Enter');const dialog=page.getByRole('dialog',{name,exact:true});await expect(dialog).toBeVisible();return dialog;};
 const placeAt=async(dialog:Awaited<ReturnType<typeof open>>,x:string)=>dialog.getByLabel('X',{exact:true}).locator('visible=true').fill(x);

 const thread=await open('Screw thread');
 await expect(thread.getByLabel('Diameter (mm)')).toBeHidden();
 await expect(thread.getByLabel('Pitch (mm)').locator('visible=true')).toHaveValue('1.25');
 await thread.getByLabel('Size').selectOption('M10');await thread.getByLabel('Pitch (mm)').locator('visible=true').selectOption('1.25');
 // A gap that leaves no thread is refused in the dialog.
 await thread.getByLabel('Gap for printing (mm)').fill('2');await placeAt(thread,'40');
 await m.press(thread.getByRole('button',{name:'Add thread'}));await expect(thread.getByRole('status')).toContainText('too little of this thread');
 await thread.getByLabel('Gap for printing (mm)').fill('0.1');
 await m.press(thread.getByRole('button',{name:'Add thread'}));await expect(thread).toBeHidden();await ready(page);
 const rod=await m.volume('Thread M10x1.25');expect(rod).toBeGreaterThan(Math.PI*4.13**2*20*.97);expect(rod).toBeLessThan(Math.PI*25*20);

 const inside=await open('Screw thread');
 await inside.getByRole('combobox',{name:'Thread',exact:true}).selectOption('internal');
 await m.press(inside.getByTestId('fastening-pick').locator('visible=true'));await expect(inside).toBeHidden();
 await m.run('top',/./).catch(()=>undefined);

 await m.tapAt(await m.centre());await expect(inside).toBeVisible();
 await expect(inside.locator('label:visible',{hasText:'Cut body'}).locator('option:checked')).toHaveText('Block');
 await m.press(inside.getByRole('button',{name:'Add thread'}));await expect(inside).toBeHidden();await ready(page);
 const cut=30*30*12-await m.volume('Block');expect(cut).toBeGreaterThan(Math.PI*3.32**2*12);expect(cut).toBeLessThan(Math.PI*4.4**2*12.5);
 await m.press(page.getByRole('button',{name:'Undo',exact:true}));await ready(page);
 expect(await m.volume('Block')).toBeCloseTo(30*30*12,1);

 const spring=await open('Spring');
 await placeAt(spring,'-40');await spring.getByLabel('Pitch (mm)').fill('1');
 await m.press(spring.getByRole('button',{name:'Add spring'}));await expect(spring.getByRole('status')).toContainText('would touch');
 await spring.getByLabel('Pitch (mm)').fill('4');await spring.getByLabel('Tapered').check();await spring.getByLabel('Radius at the end (mm)').fill('6');
 await m.press(spring.getByRole('button',{name:'Add spring'}));await expect(spring).toBeHidden();await ready(page);
 // Section × length of the helix, at a mean radius of 8.
 expect(await m.volume('Spring')/(Math.PI*6*Math.hypot(2*Math.PI*8,4))).toBeCloseTo(1,2);
});
