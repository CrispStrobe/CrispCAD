// SPDX-License-Identifier: BSD-3-Clause
// Licences of LDraw content by touch on the `ipad` project: a part under a -NC licence asks first and
// declining adds nothing; one that must not be passed on is refused with the reason; a 3MF exported
// with its credits brings them back, and the question with them (made-up parts: ldraw-fixture-writer.ts).
import {expect,test} from '@playwright/test';
import type {Locator} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {libraryFiles,libraryZip,licensedParts} from '../ldraw-fixture-writer.js';

test('asks before a non-commercial part, refuses a closed one, and reads the credits of its own 3MF back',async({page},info)=>{
 test.setTimeout(300_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 await page.goto('/');await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:120_000});
 const names=page.getByTestId('object-name'),fileMenu=page.locator('summary[aria-label="File menu"]'),item=async(name:string)=>{await press(fileMenu);await press(page.getByRole('button',{name,exact:true}));};
 const dialog=page.locator('.ldraw-dialog'),ask=page.getByRole('dialog',{name:'Non-commercial use only'}),confirm=ask.getByRole('button',{name:'My use is non-commercial'}),cancel=ask.getByRole('button',{name:'Cancel'});
 await item('Insert LDraw part…');
 const library=page.waitForEvent('filechooser');await press(dialog.getByRole('button',{name:'Choose complete.zip…'}));
 await (await library).setFiles({name:'complete.zip',mimeType:'application/zip',buffer:Buffer.from(libraryZip({...libraryFiles(),...licensedParts()}))});await expect(dialog).toContainText('In use: complete.zip');
 const number=dialog.getByRole('textbox',{name:'Part number'}),insert=dialog.getByRole('button',{name:'Insert part'});
 await number.fill('9204');await press(insert);await expect(dialog).toContainText('Not redistributable');await expect(names).toHaveCount(0);
 await press(dialog.getByText('Solid body (printed'));
 await number.fill('9202');await press(insert);await expect(ask).toContainText('Test 9202 (9202.dat) (CC-BY-NC-4.0)');
 if(touch)for(const button of [confirm,cancel])expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await press(cancel);await expect(dialog).toContainText('Not imported');await expect(names).toHaveCount(0);
 await press(insert);await press(confirm);await expect(dialog).toContainText('Imported 9202 (LDraw)',{timeout:60_000});await expect(names).toHaveCount(1);await press(dialog.getByRole('button',{name:'Close'}));

 await item('Export…');const exporting=page.getByRole('dialog',{name:'Export model'});await exporting.getByLabel('Export format',{exact:true}).selectOption('3mf');await exporting.getByLabel('Changes since insertion',{exact:true}).fill('unchanged');
 const download=page.waitForEvent('download');await press(exporting.getByRole('button',{name:'Export',exact:true}));await press(confirm);const bytes=await readFile((await (await download).path())!);
 for(const accept of [false,true]){
  await press(fileMenu);const chooser=page.waitForEvent('filechooser');await press(page.getByRole('button',{name:'Import mesh or STEP…',exact:true}));
  await (await chooser).setFiles({name:'again.3mf',mimeType:'model/3mf',buffer:bytes});await expect(ask).toContainText('CC-BY-NC-4.0');await press(accept?confirm:cancel);
  if(!accept){await expect(page.getByRole('status',{name:'Editor status'})).toContainText('Not imported');await expect(names).toHaveCount(1);}
 }
 await expect(names).toHaveCount(2,{timeout:60_000});await expect(page.getByRole('status',{name:'Editor status'})).toContainText('Credits of 1 sources were recorded again.');
});
