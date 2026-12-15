// SPDX-License-Identifier: BSD-3-Clause
// P20: the first guided build, done by hand on the real tools: the card says each step, points at its control,
// moves on when the model shows it, can be left and picked up again, and ends with Export.
import {test,expect} from '@playwright/test';
import type {Locator} from '@playwright/test';
import {addShape,clickTool} from './ui.js';
import {reveal} from './panels.js';

test('a newcomer builds a box with a hole with the guide',async({page},info)=>{
 test.setTimeout(240_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 await page.goto('/');await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:60_000});
 const ready=()=>expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:60_000});
 // Offered where a new model starts.
 await press(page.getByRole('button',{name:'First steps: three short guided builds'}));
 const card=page.getByRole('region',{name:'First steps'});await expect(card).toBeVisible();
 const choices=card.getByRole('listitem');await expect(choices).toHaveCount(3);
 if(touch)for(const b of await choices.all())expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await press(card.getByRole('listitem').filter({hasText:'A box with a hole'}));
 const text=card.locator('.first-steps-text'),progress=card.locator('.first-steps-progress');
 await expect(progress).toHaveText('Step 1 of 6');await expect(text).toHaveText('Add a box: open Shapes and choose Box.');
 const show=card.getByRole('button',{name:'Show me'});if(touch)expect((await show.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await press(show);await expect(page.getByRole('button',{name:'Shapes',exact:true})).toHaveAttribute('data-guide-target','');
 await page.screenshot({path:info.outputPath('step-1.png')});

 await addShape(page,'Box',touch);await ready();
 await expect(progress).toHaveText('Step 2 of 6');await expect(text).toContainText('Done.');
 const field=(label:string)=>page.getByLabel(label,{exact:true});
 await reveal(page,field('Width (mm)'),'Properties');
 for(const [label,value] of [['Width (mm)','40'],['Depth (mm)','30'],['Height (mm)','10']]){await field(label).fill(value);await field(label).press('Tab');await ready();}
 await expect(progress).toHaveText('Step 3 of 6');

 // Left halfway and picked up again from the File menu.
 await press(card.getByRole('button',{name:'Leave the guide'}));await expect(card).toBeHidden();
 await press(page.locator('summary[aria-label="File menu"]'));await press(page.getByRole('button',{name:'First steps…',exact:true}));
 await press(card.getByRole('button',{name:'Continue: A box with a hole, step 3 of 6'}));
 await expect(progress).toHaveText('Step 3 of 6');

 await addShape(page,'Cylinder',touch);await ready();
 await expect(progress).toHaveText('Step 4 of 6');
 await press(card.getByRole('button',{name:'Show me'}));await expect(page.getByTestId('role-hole')).toHaveAttribute('data-guide-target','');
 await press(page.getByTestId('role-hole'));await ready();
 await expect(progress).toHaveText('Step 5 of 6');await expect(text).toContainText('Radius 4, Position X 0 and Y 0');
 for(const [label,value] of [['Radius (mm)','4'],['Position X','0'],['Position Y','0']]){await field(label).fill(value);await field(label).press('Tab');await ready();}
 await expect(progress).toHaveText('Step 6 of 6');
 await reveal(page,page.getByLabel('Select Box',{exact:true}),'Objects');await page.getByLabel('Select Box',{exact:true}).check();
 await clickTool(page,'Union');await ready();
 await expect(card.locator('.first-steps-done')).toHaveText('Done!');
 await expect(card).toContainText('Your first part is ready');
 await expect(card.getByRole('button',{name:'Export…'})).toBeVisible();await expect(card.getByRole('button',{name:'Next: A name tag'})).toBeVisible();
 await page.screenshot({path:info.outputPath('done.png')});
 await press(card.getByRole('button',{name:'Export…'}));await expect(page.getByRole('dialog',{name:'Export model'})).toBeVisible();
});

test('in German, the guide speaks German and points at German controls',async({page},info)=>{
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 await page.addInitScript(()=>localStorage.setItem('brickwright-cad:locale','de'));
 await page.goto('/');await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:60_000});
 await press(page.getByRole('button',{name:'Erste Schritte: drei kurze Anleitungen'}));
 const card=page.getByRole('region',{name:'Erste Schritte'});
 await press(card.getByRole('listitem').filter({hasText:'Ein Halter für Bausteinplatten'}));
 await expect(card.locator('.first-steps-progress')).toHaveText('Schritt 1 von 7');
 await press(card.getByRole('button',{name:'Zeig es mir'}));await expect(page.getByRole('button',{name:'Formen',exact:true})).toHaveAttribute('data-guide-target','');
 await page.screenshot({path:info.outputPath('german.png')});
});

test('the name tag guide follows the shape\'s own settings',async({page},info)=>{
 test.setTimeout(180_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 const ready=()=>expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:60_000});
 await page.goto('/');await ready();
 await press(page.getByRole('button',{name:'First steps: three short guided builds'}));
 const card=page.getByRole('region',{name:'First steps'}),progress=card.locator('.first-steps-progress');
 await press(card.getByRole('listitem').filter({hasText:'A name tag'}));
 await addShape(page,'Name tag',touch);await ready();await expect(progress).toHaveText('Step 2 of 4');
 const field=(label:string)=>page.getByLabel(label,{exact:true}),apply=page.getByRole('button',{name:'Apply shape parameters'});
 await reveal(page,field('Text'),'Properties');
 await field('Text').fill('ANNA');await press(apply);await ready();await expect(progress).toHaveText('Step 3 of 4');
 await field('Raised text depth (mm)').fill('3');await press(apply);await ready();await expect(progress).toHaveText('Step 4 of 4');
 await field('Color').fill('#d94f70');await ready();
 await expect(card.locator('.first-steps-done')).toHaveText('Done!');
});
