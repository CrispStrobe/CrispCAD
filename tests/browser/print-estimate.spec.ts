// SPDX-License-Identifier: BSD-3-Clause
// Filament and time (P38) by hand: the panel beside the model, weight and time with their ranges, settings change it.
import {expect,test} from '@playwright/test';
import {openModel} from './modelling-helpers.js';

const shot=async(page:any,name:string)=>{if(process.env.CAD_SHOTS)await page.screenshot({path:`${process.env.CAD_SHOTS}/${name}-${test.info().project.name}.png`});};
test('Filament and time: weight and time with their measured ranges, far below the solid weight',async({page},info)=>{
 const touch=!!info.project.use.hasTouch,press=(l:any)=>touch?l.tap():l.click();
 await openModel(page,s=>{s.add({kind:'box',size:[40,40,40]},{name:'Cube',transform:{position:[0,0,20],rotation:[0,0,0],scale:[1,1,1]}});});
 await page.getByRole('button',{name:'Command palette',exact:true}).click();await page.keyboard.type('Filament and time');await page.keyboard.press('Enter');
 const panel=page.getByRole('region',{name:'Filament and time',exact:true});
 await expect(panel.locator('.estimate-results li')).toHaveCount(1);
 await expect(panel.locator('.estimate-results li')).toHaveText(/^Cube: 2\d\.\d g \(\d+(\.\d)? to \d+(\.\d)? g\), \d\.\d\d m, about \d+ min \(\d+ min to \d+ min\); solid it would be 79\.4 g$/);
 await expect(panel).toContainText('Time is far less certain than weight');
 const infill=panel.getByLabel('Infill (%)',{exact:true});expect((await infill.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await shot(page,'estimate-1-panel');
 await infill.fill('100');await infill.press('Enter');
 await expect(panel.locator('.estimate-results li')).toHaveText(/^Cube: (7\d|8\d)\.\d g/);
 const close=panel.getByRole('button',{name:'Close',exact:true});expect((await close.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await press(close);await expect(panel).toBeHidden();
});
