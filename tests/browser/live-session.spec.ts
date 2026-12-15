// SPDX-License-Identifier: BSD-3-Clause
import {test,expect} from '@playwright/test';
import type {Locator} from '@playwright/test';
// @ts-expect-error plain JavaScript host
import {createCodeHost} from '../../apps/mcp/host.mjs';

test('an agent works in the open editor: edits arrive as Undo steps, the user keeps the last word',async({page},info)=>{
 test.setTimeout(150_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 const host=await createCodeHost();
 try{
  const {address}=await host.call('cad_live_session');
  await page.goto('/');await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:60_000});
  const names=page.getByTestId('object-name');
  await press(page.locator('summary[aria-label="File menu"]'));await press(page.getByRole('button',{name:'Connect to an agent…',exact:true}));
  const dialog=page.getByRole('dialog',{name:'Connect to an agent'}),field=dialog.getByRole('textbox',{name:'Connection address'}),connect=dialog.getByRole('button',{name:'Connect',exact:true});
  if(touch)for(const target of [field,connect])expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await field.fill('https://example.org/#abc');await press(connect);await expect(dialog).toContainText('not a CrispCAD connection address');
  // Edits apply at once with this switch (P16 shows them first otherwise: agent-review.spec.ts).
  const atOnce=dialog.getByRole('checkbox',{name:'Apply the agent’s changes at once, without showing them first'});await press(atOnce);await expect(atOnce).toBeChecked();
  await field.fill(address);await press(connect);await expect(dialog.getByRole('status')).toContainText('Connected.',{timeout:30_000});
  expect(await host.call('cad_live_session')).toMatchObject({review:false});
  await press(dialog.getByRole('button',{name:'Close'}));await expect(page.getByRole('button',{name:'Agent connected'})).toBeVisible();

  const before=await names.count(),{revision}=await host.call('cad_get_model');
  expect(await host.call('cad_create_code_object',{source:'return box(20,10,5);',name:'From the agent',expectedRevision:revision})).toMatchObject({live:{outcome:'applied',by:'automatic'}});
  await expect(names).toHaveCount(before+1,{timeout:60_000});
  await press(page.getByRole('button',{name:'Undo',exact:true}));await expect(names).toHaveCount(before);
  await expect.poll(async()=>(await host.call('cad_get_model')).objects.length).toBe(before);

  // Closing the link from this side leaves the model alone and ends the agent's access to it.
  await press(page.getByRole('button',{name:'Agent connected'}));await press(dialog.getByRole('button',{name:'Disconnect'}));
  await expect(dialog).toContainText('The model stays as it is');await expect(names).toHaveCount(before);
 }finally{await host.dispose();}
});
