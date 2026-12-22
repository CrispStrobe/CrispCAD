// SPDX-License-Identifier: BSD-3-Clause
import {expect,test} from '@playwright/test';
import {addShape} from './ui.js';
import {reveal} from './panels.js';
const ready=async(page:any)=>expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
const doc=(page:any)=>page.evaluate(()=>JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')!));
test('compact properties retain accessible solid/hole, colour and numeric edits',async({page})=>{
 await page.goto('/');await ready(page);await addShape(page,'Box');await ready(page);const panel=page.locator('.inspector');await reveal(page,panel,'Properties');const style=(await panel.locator('.object-style').boundingBox())!,colour=(await panel.getByLabel('Color',{exact:true}).boundingBox())!,width=(await panel.getByLabel('Width (mm)',{exact:true}).boundingBox())!;expect(style.height).toBeLessThanOrEqual(40);expect(colour.width).toBeLessThanOrEqual(36);expect(colour.height).toBeLessThanOrEqual(36);expect(width.y-(await panel.boundingBox())!.y).toBeLessThan(310);await expect(panel.getByRole('button',{name:'Hole',exact:true}).locator('svg')).toBeVisible();
 await panel.getByRole('button',{name:'Hole',exact:true}).click();await ready(page);let d=await doc(page);expect(d.nodes[d.roots[0]].role).toBe('hole');await panel.getByRole('button',{name:'Solid',exact:true}).click();await ready(page);await panel.getByLabel('Color',{exact:true}).fill('#36a4dd');await ready(page);d=await doc(page);expect(d.nodes[d.roots[0]].color).toBe('#36a4dd');await panel.getByLabel('Position X',{exact:true}).fill('12.5');await panel.getByLabel('Position X',{exact:true}).press('Tab');await expect.poll(async()=>{d=await doc(page);return d.nodes[d.roots[0]].transform.position[0];}).toBe(12.5);await page.screenshot({path:`test-results/compact-properties-${test.info().project.name}.png`,fullPage:true});
});
test('shape thumbnails follow one compact control row; extras, lettering and docking remain usable',async({page})=>{
 // Thumbnails are drawn in software here, see editor.spec.ts.
 test.setTimeout(360_000);
 await page.goto('/');await ready(page);await page.getByRole('button',{name:'Shapes',exact:true}).click();const p=page.getByRole('dialog',{name:'Shape library',exact:true});const first=(await p.locator('.shape-card').first().boundingBox())!,box=(await p.boundingBox())!;expect(first.y-box.y).toBeLessThan(100);await expect(p.getByRole('status')).toBeHidden();await p.getByLabel('Show additional shapes',{exact:true}).check();await expect(p.getByRole('button',{name:'Add QR code',exact:true})).toHaveCount(1);await p.getByLabel('Show additional shapes',{exact:true}).uncheck();await p.getByLabel('Pin shape library',{exact:true}).click();await expect(p).toHaveClass(/docked/);expect((await p.locator('.shape-card').first().boundingBox())!.y-(await p.boundingBox())!.y).toBeLessThan(100);await page.screenshot({path:`test-results/compact-shapes-${test.info().project.name}.png`,fullPage:true});
});
