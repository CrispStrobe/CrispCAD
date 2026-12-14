// SPDX-License-Identifier: BSD-3-Clause
// LDraw in the editor, by touch on the `ipad` project: File › Import LDraw model… asks for the library
// only when the model needs one, takes a picked complete.zip (made up: tests/ldraw-fixture-writer.ts)
// and adds the parts in one step; File › Insert LDraw part… adds a reference; the online library is
// contacted only after its button is pressed; Export writes a .dat.
import {expect,test} from '@playwright/test';
import type {Locator} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {libraryZip,model} from '../ldraw-fixture-writer.js';

test('import a model, insert a library part, export a part, and no network before it is allowed',async({page},info)=>{
 test.setTimeout(300_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 const sized=async(target:Locator)=>{if(touch)expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);};
 const mirrored:string[]=[];
 await page.route('https://crispstrobe.github.io/**',route=>{mirrored.push(route.request().url());return route.fulfill({status:503,body:'',headers:{'access-control-allow-origin':'*'}});});
 await page.goto('/');
 const root=page.locator('#cad-root'),names=page.getByTestId('object-name');
 await expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});
 const fileMenu=page.locator('summary[aria-label="File menu"]'),importItem=page.getByRole('button',{name:'Import LDraw model…',exact:true}),partItem=page.getByRole('button',{name:'Insert LDraw part…',exact:true});
 await press(fileMenu);await sized(importItem);await sized(partItem);
 const chooser=page.waitForEvent('filechooser');await press(importItem);const picker=await chooser;
 expect(await picker.element().getAttribute('accept')).toBe('.ldr,.mpd,.dat');
 await picker.setFiles({name:'model.ldr',mimeType:'text/plain',buffer:Buffer.from(model())});

 // No library yet: the dialog names the missing files and offers the sources.
 const dialog=page.locator('.ldraw-dialog'),zip=dialog.getByRole('button',{name:'Choose complete.zip…'}),online=dialog.getByRole('button',{name:'Use the online library'});
 await expect(dialog).toBeVisible();await expect(dialog).toContainText('9001.dat');await sized(zip);await sized(online);
 expect(mirrored).toEqual([]);
 await press(online);await expect(dialog).toContainText('HTTP 503');expect(mirrored.length).toBeGreaterThan(0);
 const zipChooser=page.waitForEvent('filechooser');await press(zip);
 await (await zipChooser).setFiles({name:'complete.zip',mimeType:'application/zip',buffer:Buffer.from(libraryZip())});
 await expect(dialog).toBeHidden();await expect(names).toHaveCount(3,{timeout:120_000});
 await expect(page.getByText(/Imported model \(LDraw\): 3 bodies from 2 parts.*Part Maker/)).toBeVisible();

 // A part by number, as a reference, with the library already chosen.
 await press(fileMenu);await press(partItem);
 await expect(dialog).toContainText('In use: complete.zip');
 const number=dialog.getByRole('textbox',{name:'Part number'}),insert=dialog.getByRole('button',{name:'Insert part'});
 await sized(number);await sized(insert);
 await number.fill('1234');await press(insert);await expect(dialog).toContainText('Part 1234 is not in the LDraw library');
 await number.fill('9001');await press(insert);await expect(dialog).toContainText('Imported 9001 (LDraw): 1 bodies',{timeout:60_000});
 await press(dialog.getByRole('button',{name:'Close'}));await expect(names).toHaveCount(4);
 await press(page.getByRole('button',{name:'Undo',exact:true}));await expect(names).toHaveCount(3);

 // Export the solid bodies as one .dat, credits inside.
 await press(fileMenu);await press(page.getByRole('button',{name:'Export…',exact:true}));
 const exportDialog=page.getByRole('dialog',{name:'Export model'});
 await exportDialog.getByRole('combobox',{name:'Export format'}).selectOption('ldraw');
 const download=page.waitForEvent('download');await press(exportDialog.getByRole('button',{name:'Export',exact:true}));
 const file=await download,text=await readFile((await file.path())!,'utf8');
 expect(file.suggestedFilename()).toMatch(/\.dat$/);expect(text).toContain('0 BFC CERTIFY CCW');expect(text).toContain('Prim Maker');

 // One Undo step removes the import.
 await press(page.getByRole('button',{name:'Undo',exact:true}));await expect(names).toHaveCount(0);
});
