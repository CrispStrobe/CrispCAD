// SPDX-License-Identifier: BSD-3-Clause
// A tablet held upright: the model has the whole width at first, one panel is open at a time, and turned to landscape both panels are back.
import {expect,test} from '@playwright/test';

test('held upright the panels start closed, open one at a time, and come back in landscape',async({page})=>{
 await page.setViewportSize({width:834,height:1194});await page.goto('/');const root=page.locator('#cad-root');await expect(root).toHaveAttribute('data-state','ready');
 const objects=page.getByRole('heading',{name:'Objects',exact:true}),properties=page.getByRole('heading',{name:'Properties',exact:true}),canvas=page.getByTestId('cad-canvas');
 const objectsToggle=page.getByRole('button',{name:'Objects',exact:true}),propertiesToggle=page.getByRole('button',{name:'Properties',exact:true});
 const width=async()=>(await canvas.boundingBox())!.width;
 await expect(objects).toBeHidden();await expect(properties).toBeHidden();await expect.poll(width).toBeGreaterThan(820);
 await objectsToggle.click();await expect(objects).toBeVisible();await expect(objectsToggle).toHaveAttribute('aria-pressed','true');
 await propertiesToggle.click();await expect(properties).toBeVisible();await expect(objects).toBeHidden();await expect(objectsToggle).toHaveAttribute('aria-pressed','false');
 await expect.poll(width).toBeGreaterThan(600);
 await page.setViewportSize({width:1194,height:834});await expect(objects).toBeVisible();await expect(properties).toBeVisible();
 await page.setViewportSize({width:834,height:1194});await expect(objects).toBeHidden();await expect(properties).toBeHidden();
 await page.setViewportSize({width:1194,height:834});await expect(objects).toBeVisible();await expect(properties).toBeVisible();
});

for(const width of [744,834])test(`the toolbar of a ${width} px wide tablet covers nothing and the project name is whole`,async({page})=>{
 await page.setViewportSize({width,height:1133});await page.goto('/');await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
 const covered=()=>page.locator('.toolbar').evaluate(bar=>{
  const undo=bar.querySelector('.toolbar-undo')!.getBoundingClientRect();
  return [...bar.querySelectorAll(':scope>button:not(.toolbar-undo):not(.toolbar-redo),:scope>.tool-group button')].filter(button=>{const box=button.getBoundingClientRect();return box.width>0&&box.left<undo.right-2&&box.right>undo.left+2;}).map(button=>button.getAttribute('aria-label'));
 });
 await expect.poll(covered).toEqual([]);
 const name=page.locator('.design-bar>input').first();await expect.poll(()=>name.evaluate((input:HTMLInputElement)=>input.scrollWidth-input.clientWidth)).toBeLessThanOrEqual(1);
});
