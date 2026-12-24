// SPDX-License-Identifier: BSD-3-Clause
// The steps of a body as a row of icons at the bottom of the view: choose, drag to another place, switch off, and look back.
import {expect,test} from '@playwright/test';
import {modelling,openModel} from './modelling-helpers.js';

test('a step is dragged to another place, switched off and looked back at',async({page},info)=>{
 test.setTimeout(180_000);const m=modelling(page,info);
 await openModel(page,session=>{
  const box=session.add({kind:'box',size:[20,20,20]},{name:'Block'}),row=session.patternBody(box,{axis:'X',count:2,mode:'linear',spacing:15});
  session.select([row]);
 });
 const bar=page.getByRole('toolbar',{name:'Steps of the body'}),steps=bar.locator('.step-bar-step'),marker=bar.getByRole('slider');
 const ids=()=>steps.evaluateAll(all=>all.map(step=>(step as HTMLElement).title));
 await m.run('fillet 3 "Pattern of Block"',/Fillet|fillet/);
 await expect(steps).toHaveCount(3);expect((await ids()).map(text=>text.slice(0,9))).toEqual(['1. Block','2. Patter','3. Fillet'].map(text=>text.slice(0,9)));
 const middle=async(index:number)=>{const box=(await steps.nth(index).boundingBox())!;return {x:box.x+box.width/2,y:box.y+box.height/2};};
 await page.screenshot({path:info.outputPath('bar.png')});
 // The bar lies at the bottom, clear of the body and inside the view.
 const area=(await m.canvas.boundingBox())!,at=(await bar.boundingBox())!;expect(at.y).toBeGreaterThan(area.y+area.height*.7);expect(at.y+at.height).toBeLessThanOrEqual(area.y+area.height);expect(at.x).toBeGreaterThanOrEqual(area.x);expect(at.x+at.width).toBeLessThanOrEqual(area.x+area.width);
 // The rounding is dragged before the repeating: every block is rounded by itself.
 await m.press(steps.nth(2));const to=await middle(1);
 await m.drag(await middle(2),{x:to.x-12,y:to.y},async()=>{await page.screenshot({path:info.outputPath('dragging.png')});});
 await expect.poll(async()=>(await ids())[1],{timeout:60_000}).toMatch(/^2\. Fillet/);await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:60_000});
 // It cannot go before the block itself.
 await m.press(steps.nth(1));const first=await middle(0);await m.drag(await middle(1),{x:first.x-20,y:first.y});expect((await ids())[0]).toMatch(/^1\. Block/);expect((await ids())[1]).toMatch(/^2\. Fillet/);
 // Off and on.
 await m.press(steps.nth(2));await m.press(bar.getByRole('button',{name:'Switch this step off'}));await expect(steps.nth(2)).toHaveAttribute('data-off','',{timeout:60_000});
 await page.screenshot({path:info.outputPath('off.png')});
 await m.press(bar.getByRole('button',{name:'Switch this step on'}));await expect(steps.nth(2)).not.toHaveAttribute('data-off','',{timeout:60_000});
 const stats=page.locator('.stats'),size=async()=>Number(/([\d,.]+) mm³/.exec((await stats.textContent())??'')?.[1].replace(/,/g,''));await expect(page.locator('.error')).toBeHidden();
 // The marker dragged behind the first step shows the plain block; its End key shows everything again.
 const slider=(await marker.boundingBox())!;await m.drag({x:slider.x+slider.width/2,y:slider.y+slider.height/2},{x:(await middle(0)).x+12,y:slider.y+slider.height/2});
 await expect(marker).toHaveAttribute('aria-valuenow','1');await expect(page.locator('.rollback-bar')).toBeVisible();await expect(steps.nth(1)).toHaveAttribute('data-later','');
 await expect.poll(size,{timeout:60_000}).toBe(8000);await expect(page.locator('.error')).toBeHidden();
 await page.screenshot({path:info.outputPath('back.png')});
 await marker.press('End');await expect(marker).toHaveAttribute('aria-valuenow','3');await expect(page.locator('.rollback-bar')).toBeHidden();
 // The pencil opens the values of the rounding.
 await m.press(steps.nth(1));await m.press(bar.getByRole('button',{name:'Change this step'}));await expect(bar).toBeHidden({timeout:60_000});
});
