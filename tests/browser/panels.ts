// SPDX-License-Identifier: BSD-3-Clause
// Reveal a control in the Objects or Properties panel. Their toolbar buttons toggle: clicking one
// while the panel is already open (only its contents not yet drawn) closes it, and the control
// never appears. So open the panel only when its heading is not shown, and wait for the control.
import {expect} from '@playwright/test';
import type {Locator,Page} from '@playwright/test';

export async function reveal(page:Page,target:Locator,panel:'Objects'|'Properties',timeout=90_000){
 const heading=page.getByRole('heading',{name:panel,exact:true}),toggle=page.getByRole('button',{name:panel,exact:true});
 await expect.poll(async()=>{
  if(await target.isVisible())return true;
  if(!await heading.isVisible())await toggle.click();
  return false;
 },{timeout,intervals:[250,500,1000]}).toBe(true);
}
