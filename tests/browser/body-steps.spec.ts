// SPDX-License-Identifier: BSD-3-Clause
// Change an earlier step (P19): numbered trunk + indented Boolean branch in the Objects tree,
// view-only "Go back to here" with "After this point" and "Back to the end" on chromium and ipad.
import {expect,test} from '@playwright/test';
import {openModel} from './modelling-helpers.js';
import {reveal} from './panels.js';

test('P19: body steps show trunk and branch, and Go back to here rolls back the view and returns',async({page,hasTouch})=>{
 const press=async(control:ReturnType<typeof page.getByRole>)=>{
  if(hasTouch){await control.scrollIntoViewIfNeeded();await control.tap();}
  else await control.click();
 };
 await openModel(page,session=>{
  const base=session.add({kind:'box',size:[30,20,10]},{name:'Base'});
  const cutter=session.add({kind:'cylinder',radius:4,height:14,segments:24},{name:'Cutter'});
  session.combine('subtract',[base,cutter]);
 });
 // Open Objects panel and expand Steps · 2
 const stepsSummary=page.getByText('Steps · 2',{exact:true});
 await reveal(page,stepsSummary,'Objects');
 await press(stepsSummary);
 const steps=page.getByTestId('body-step');
 // Trunk has 1. Base, 2. Subtract, and indented branch has 1. Cutter
 await expect(steps).toHaveCount(3);
 await expect(steps.nth(0)).toContainText('1. Base');
 await expect(steps.nth(1)).toContainText('2. Subtract');
 await expect(steps.nth(2)).toContainText('1. Cutter');

 // Click "Go back to here" on step 1 (Base)
 await press(page.getByRole('button',{name:'Go back to here',exact:true}));
 await expect(page.locator('.rollback-bar')).toBeVisible();
 await expect(page.locator('.rollback-bar')).toContainText('Rolled back to Base');
 await expect(page.locator('[data-after-rollback="true"]')).toBeVisible();
 await expect(page.locator('[data-after-rollback="true"]')).toContainText('After this point');

 // Click "Back to the end" on the banner
 await press(page.locator('.rollback-bar').getByRole('button',{name:'Back to the end',exact:true}));
 await expect(page.locator('.rollback-bar')).toBeHidden();
 await expect(page.locator('[data-after-rollback="true"]')).toHaveCount(0);
});
