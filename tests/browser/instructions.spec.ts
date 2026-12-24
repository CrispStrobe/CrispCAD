// SPDX-License-Identifier: BSD-3-Clause
// P35: the Building instructions dialog. Seeded with the UNO case's three parts in three steps (base, board, lid):
// a step moved and joined, the picture of a step shown, a step's bodies shown in the model and put back as a new
// step, and the booklet exported as a PDF. Run on `chromium` and `ipad`.
import {expect,test} from '@playwright/test';
import {toolbarButton} from './ui.js';
import type {Locator} from '@playwright/test';
import {createCadSession,identityTransform,serializeDocument} from '@brickwright/cad-core';

const STORAGE='brickwright-cad:standalone:v1';
function seed(){
 const s=createCadSession(),at=(z:number)=>({...identityTransform(),position:[0,0,z] as [number,number,number]});
 const base=s.add({kind:'box',size:[87.8,71.8,19.2]},{name:'Base',transform:at(9.6)});
 const board=s.add({kind:'box',size:[68.6,53.3,1.6]},{name:'Board',transform:at(21)});
 const lid=s.add({kind:'box',size:[87.8,71.8,3]},{name:'Lid',transform:at(30)});
 s.setInstructions({version:1,steps:[{id:'s1',bodies:[base]},{id:'s2',bodies:[board]},{id:'s3',bodies:[lid]}]});
 return serializeDocument(s.state.document);
}

test('building instructions: steps moved, joined, shown and filled by hand, and the booklet exported',async({page},info)=>{
 test.setTimeout(240_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 await page.addInitScript(([key,value])=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem(key,value);sessionStorage.setItem('seeded','1');}},[STORAGE,seed()] as const);
 await page.goto('/');
 const root=page.locator('#cad-root');await expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});
 const open=async()=>{
  const palette=page.getByRole('dialog',{name:'Command palette'});
  await toolbarButton(page,'Command palette');
  await palette.getByRole('combobox',{name:'Search CAD commands'}).fill('booklet');
  await press(palette.getByRole('option',{name:'Building instructions',exact:true}));
 };
 await open();
 const dialog=page.getByRole('dialog',{name:'Building instructions'}),steps=dialog.getByRole('list',{name:'Building steps'}).locator('li'),status=dialog.getByRole('status');
 await expect(dialog.getByTestId('instructions-summary')).toHaveText('3 steps · 3 parts in 3 kinds');
 await expect(steps).toHaveCount(3);
 await expect(steps.nth(0)).toContainText('1 × Base');await expect(steps.nth(2)).toContainText('1 × Lid');
 // Every button and select is at least 44 px high.
 for(const control of await dialog.locator('button:visible, select:visible').all())expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);

 // The lid moves up one step, then back; base and board are joined.
 await press(dialog.getByRole('button',{name:'Move step 3 up'}));
 await expect(status).toHaveText('Step 3 is step 2 now.');await expect(steps.nth(1)).toContainText('1 × Lid');
 await press(dialog.getByRole('button',{name:'Move step 2 down'}));await expect(steps.nth(2)).toContainText('1 × Lid');
 await press(steps.nth(0).getByRole('button',{name:'Join with next'}));
 await expect(steps).toHaveCount(2);await expect(steps.nth(0)).toContainText('1 × Base, 1 × Board');

 // The picture of step 1: both parts new.
 await press(dialog.getByRole('button',{name:'Show the picture of step 1'}));
 await expect(status).toHaveText('Step 1: 2 new parts, highlighted',{timeout:60_000});
 await expect(dialog.getByRole('img',{name:'Step 1: 2 new parts, highlighted'})).toBeVisible();

 // Step 2 shown in the model (its lid selected), taken out and made a new step again.
 await press(steps.nth(1).getByRole('button',{name:'Show in the model'}));
 await expect(dialog).toBeHidden();
 await open();
 await expect(dialog.getByText('1 bodies selected in the model')).toBeVisible();
 await press(steps.nth(1).getByRole('button',{name:'Remove step 2'}));
 await expect(steps).toHaveCount(1);await expect(dialog.getByTestId('instructions-summary')).toContainText('1 bodies are in no step');
 await press(dialog.getByRole('button',{name:'New step from the selected bodies'}));
 await expect(steps).toHaveCount(2);await expect(status).toHaveText('New step 2 with 1 bodies.');

 // The booklet: cover, parts, two steps, credits.
 await dialog.locator('label',{hasText:'Language'}).locator('select').selectOption('de');
 const pending=page.waitForEvent('download');
 await press(dialog.getByRole('button',{name:'Export PDF'}));
 const download=await pending;
 expect(download.suggestedFilename()).toMatch(/\.pdf$/);
 const bytes=Buffer.concat(await (async()=>{const chunks:Buffer[]=[];for await(const c of await download.createReadStream())chunks.push(c as Buffer);return chunks;})());
 expect(bytes.subarray(0,8).toString('latin1')).toBe('%PDF-1.4');
 expect(bytes.toString('latin1').match(/\/Type \/Page /g)).toHaveLength(5);
 await expect(status).toHaveText('Booklet saved: 5 pages.');
});
