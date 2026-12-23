// SPDX-License-Identifier: BSD-3-Clause
// The bar of two chosen bodies: cutting with a body that stays, and splitting a body by another. By mouse on `chromium`
// and by finger on `ipad`.
import {expect,test} from '@playwright/test';
import type {Page} from '@playwright/test';
import {modelling,openModel} from './modelling-helpers.js';

test.use({actionTimeout:15_000});
const bodies=async(page:Page,count:number)=>expect(page.getByText(count===1?'1 body':`${count} bodies`).first()).toBeVisible({timeout:30_000});
test('the tool stays when asked, and a body is split by another',async({page},info)=>{
 test.setTimeout(480_000);
 await openModel(page,session=>{const place=(x:number)=>({transform:{position:[0,0,x] as [number,number,number],rotation:[0,0,0] as [number,number,number],scale:[1,1,1] as [number,number,number]}});const block=session.add({kind:'box',size:[40,40,20]},{name:'Block',...place(10)}),bar=session.add({kind:'box',size:[12,12,60]},{name:'Bar',...place(30)});void block;void bar;});
 const m=modelling(page,info);if(m.touch)await m.press(page.getByRole('button',{name:'Properties',exact:true}));
 // The first chosen is the one that is cut.
 const choose=async()=>{for(const name of ['Block','Bar']){const box=page.getByRole('checkbox',{name:new RegExp(`\\b${name}\\b`)}).first();if(await box.isChecked())await box.uncheck();}for(const name of ['Block','Bar'])await page.getByRole('checkbox',{name:new RegExp(`\\b${name}\\b`)}).first().check();};await choose();
 const bar=page.getByRole('toolbar',{name:'Body actions'}),act=(name:string)=>bar.getByRole('button',{name,exact:true});await expect(act('Keep the tool')).toHaveAttribute('aria-pressed','false');await bodies(page,2);
 await m.press(act('Split by body'));await bodies(page,2);await page.waitForTimeout(900);await page.screenshot({path:info.outputPath('1-split.png')});await page.keyboard.press('Control+z');await bodies(page,2);await choose();
 await m.press(act('Keep the tool'));await expect(act('Keep the tool')).toHaveAttribute('aria-pressed','true');await page.screenshot({path:info.outputPath('2-bar.png')});
 await m.press(act('Split by body'));await bodies(page,3);await page.keyboard.press('Control+z');await bodies(page,2);await choose();
 if(await act('Keep the tool').getAttribute('aria-pressed')!=='true')throw new Error('the switch was let go');
 await m.press(act('Subtract'));await bodies(page,2);await page.waitForTimeout(900);await page.screenshot({path:info.outputPath('3-cut.png')});
 await expect(page.getByRole('alert')).toHaveCount(0);
});
