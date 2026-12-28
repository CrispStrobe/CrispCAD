// SPDX-License-Identifier: BSD-3-Clause
// Repair mesh (P27) by hand: an open STL comes in as a reference, its bar offers Repair mesh, the panel beside the
// model lists every change, Apply makes it a printable body in one Undo step. Mouse, finger and keyboard.
import {expect,test} from '@playwright/test';
import {toolbarButton} from './ui.js';
import {asciiSTL,cube,flip,without} from '../mesh-repair-fixtures.js';

const ready=async(page:any)=>expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:120_000});
const doc=(page:any)=>page.evaluate(()=>JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')!));
const shot=async(page:any,name:string)=>{if(process.env.CAD_SHOTS)await page.screenshot({path:`${process.env.CAD_SHOTS}/${name}-${test.info().project.name}.png`});};

test('repairs an open STL with flipped faces into a printable body, one Undo step',async({page,hasTouch})=>{
 const press=(locator:any)=>hasTouch?locator.tap():locator.click();
 await page.goto('/');await ready(page);
 await press(page.getByLabel('File menu',{exact:true}));
 const [picker]=await Promise.all([page.waitForEvent('filechooser'),press(page.getByRole('button',{name:'Import mesh or STEP…',exact:true}))]);
 await picker.setFiles({name:'open box.stl',mimeType:'model/stl',buffer:Buffer.from(asciiSTL(flip(without(cube(20),[2,3]),[0])))});
 await ready(page);
 await expect(page.getByTestId('object-name').filter({hasText:'open box'})).toHaveCount(1);
 let saved=await doc(page);const id=saved.roots[0];
 expect(saved.nodes[id]).toMatchObject({kind:'mesh',reference:true,surface:true});
 await press(page.getByTestId('object-name').filter({hasText:'open box'}));
 const bar=page.locator('.mesh-bar');
 await expect(bar).toBeVisible();await expect(bar).toContainText('Mesh from a file, 4 open edges: not a closed solid, so it is shown and not printed.');
 const repair=bar.getByRole('button',{name:'Repair mesh',exact:true});
 const box=(await repair.boundingBox())!;expect(box.height).toBeGreaterThanOrEqual(44);
 await shot(page,'repair-1-bar');
 await press(repair);
 const panel=page.getByRole('region',{name:'Repair mesh',exact:true});
 await expect(panel).toBeVisible();
 await expect(panel.locator('.repair-changes li')).toHaveText(['Turned 1 triangle that faced the wrong way against its neighbours near 13.3, 6.7, 0.','Closed a flat opening of 400 mm² (4 edges) near 10, 10, 20.']);
 await expect(panel).toContainText('Afterwards: a closed solid of 8000 mm³ that can be printed.');
 await expect(page.locator('canvas[data-tool-preview=true]')).toHaveCount(1);
 await shot(page,'repair-2-panel');
 const apply=panel.getByRole('button',{name:'Apply',exact:true});expect((await apply.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await press(apply);
 await expect(panel).toBeHidden();await ready(page);
 saved=await doc(page);
 expect(saved.nodes[id].reference).toBeUndefined();expect(saved.nodes[id].surface).toBeUndefined();expect(saved.nodes[id].indices.length/3).toBe(14);
 await press(page.getByTestId('object-name').filter({hasText:'open box'}));
 // A closed solid has nothing left to repair.
 await expect(bar).toBeHidden();
 await shot(page,'repair-3-done');
 // One Undo step brings the open mesh back.
 await press(page.getByRole('button',{name:'Undo',exact:true}));await ready(page);
 saved=await doc(page);expect(saved.nodes[id]).toMatchObject({reference:true,surface:true});expect(saved.nodes[id].indices.length/3).toBe(10);
});

test('Repair mesh by keyboard: the menu command, Escape leaves without a change, Enter applies',async({page})=>{
 await page.goto('/');await ready(page);
 await page.getByLabel('File menu',{exact:true}).click();
 const [picker]=await Promise.all([page.waitForEvent('filechooser'),page.getByRole('button',{name:'Import mesh or STEP…',exact:true}).click()]);
 await picker.setFiles({name:'holes.stl',mimeType:'model/stl',buffer:Buffer.from(asciiSTL(without(cube(10),[2,3,8])))});
 await ready(page);
 await page.getByTestId('object-name').filter({hasText:'holes'}).click();
 const before=(await doc(page));
 const panel=page.getByRole('region',{name:'Repair mesh',exact:true});
 await toolbarButton(page,'Command palette');
 await page.keyboard.type('Repair mesh');await page.keyboard.press('Enter');
 await expect(panel).toBeVisible();await expect(panel.locator('.repair-changes li')).toHaveCount(2);
 await page.keyboard.press('Escape');await expect(panel).toBeHidden();
 expect(await doc(page)).toEqual(before);
 await toolbarButton(page,'Command palette');
 await page.keyboard.type('Repair mesh');await page.keyboard.press('Enter');
 await expect(panel.locator('.repair-changes li')).toHaveCount(2);
 await expect(panel.getByRole('button',{name:'Apply',exact:true})).toBeFocused();
 await page.keyboard.press('Enter');await expect(panel).toBeHidden();await ready(page);
 const after=await doc(page);expect(after.nodes[after.roots[0]].reference).toBeUndefined();
});

test('reviews defect locations and keeps only one of two patches without changing the saved mesh until Apply',async({page,hasTouch})=>{
 const press=(locator:any)=>hasTouch?locator.tap():locator.click();
 await page.goto('/');await ready(page);
 await press(page.getByLabel('File menu',{exact:true}));
 const [picker]=await Promise.all([page.waitForEvent('filechooser'),press(page.getByRole('button',{name:'Import mesh or STEP…',exact:true}))]);
 await picker.setFiles({name:'two holes.stl',mimeType:'model/stl',buffer:Buffer.from(asciiSTL(without(cube(),[0,1,2,3])))});
 await ready(page);
 await press(page.getByTestId('object-name').filter({hasText:'two holes'}));
 const original=await doc(page),id=original.roots[0];
 await press(page.locator('.mesh-bar').getByRole('button',{name:'Repair mesh'}));
 const panel=page.locator('.repair-panel'),apply=panel.getByRole('button',{name:'Apply',exact:true});
 await expect(panel).toHaveAttribute('data-phase','preview');
 await expect(panel.getByText(/^Thinnest sample .* mm across \d+ rays\.$/)).toBeVisible();
 const canvas=page.getByTestId('cad-canvas');
 const camera=()=>canvas.evaluate(({dataset:d})=>({
  projection:d.projection,
  position:JSON.parse(d.cameraPosition!).map((x:number)=>x.toFixed(5)),
  target:JSON.parse(d.cameraTarget!).map((x:number)=>x.toFixed(5)),
  zoom:Number(d.cameraZoom).toFixed(5),
 }));
 const before=await camera();
 const heat=panel.locator('[data-side=repaired]'),back=panel.getByRole('button',{name:'Return to view',exact:true});
 await expect(heat).toContainText('5 mm');
 await press(heat);
 await expect(heat).toHaveAttribute('aria-pressed','true');
 await expect(back).toBeVisible();
 await expect.poll(camera).not.toEqual(before);
 await shot(page,'repair-deviation');
 await press(back);
 await expect(heat).toHaveAttribute('aria-pressed','false');
 await expect.poll(camera).toEqual(before);
 await press(panel.locator('[data-mark=openEdges]'));
 await expect(panel).toContainText('Location 1 of 8');
 await press(panel.getByRole('button',{name:'Previous',exact:true}));
 await expect(panel).toContainText('Location 8 of 8');
 await press(panel.getByRole('button',{name:'Next',exact:true}));
 await expect(panel).toContainText('Location 1 of 8');
 await expect(panel.getByRole('button',{name:'Original',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('canvas[data-tool-preview=true]')).toHaveCount(1);
 await press(panel.getByRole('button',{name:'Preview',exact:true}));
 await expect.poll(camera).toEqual(before);
 const mode=panel.getByLabel('Repair mode');
 await mode.selectOption('conservative');await expect(panel).toHaveAttribute('data-phase','nothing');
 await expect(apply).toBeDisabled();
 await mode.selectOption('standard');await expect(panel).toHaveAttribute('data-phase','preview');
 await press(panel.locator('[data-fix=cap-0]'));
 await expect(panel.locator('.repair-after')).toContainText('4 open edges');
 await expect(panel.locator('.repair-changes input:checked')).toHaveCount(1);
 expect(await doc(page)).toEqual(original);
 await press(apply);await expect(panel).toBeHidden();await ready(page);
 const part=(await doc(page)).nodes[id];expect(part.surface).toBe(true);expect(part.indices.length/3).toBe(12);
 await press(page.getByRole('button',{name:'Undo',exact:true}));await ready(page);
 expect((await doc(page)).nodes[id]).toEqual(original.nodes[id]);
});
