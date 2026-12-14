// SPDX-License-Identifier: BSD-3-Clause
// The official complete.zip of the LDraw.org Parts Library (about 130 MB, never in this repository) as
// a picked file: run with LDRAW_COMPLETE_ZIP=/path/to/complete.zip; skipped otherwise. A real file of
// that size is read in place, so memory and time stay small.
import {expect,test} from '@playwright/test';
import type {Locator} from '@playwright/test';

const library=process.env.LDRAW_COMPLETE_ZIP;
test('inserts 3001 and 2780 from the official complete.zip',async({page,context},info)=>{
 test.skip(!library,'set LDRAW_COMPLETE_ZIP to run');test.setTimeout(300_000);
 const press=async(target:Locator)=>info.project.use.hasTouch?target.tap():target.click();
 const outside:string[]=[];page.on('request',r=>{if(!/^(http:\/\/127\.0\.0\.1|blob:|data:)/.test(r.url()))outside.push(r.url());});
 await page.goto('/');await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:120_000});
 const devtools=await context.newCDPSession(page),heap=async()=>{await devtools.send('HeapProfiler.collectGarbage');const {usedSize,backingStorageSize=0}=await devtools.send('Runtime.getHeapUsage') as {usedSize:number;backingStorageSize?:number};return Math.round((usedSize+backingStorageSize)/1048576);};
 const before=await heap();
 await press(page.locator('summary[aria-label="File menu"]'));await press(page.getByRole('button',{name:'Insert LDraw part…',exact:true}));
 const dialog=page.locator('.ldraw-dialog'),chooser=page.waitForEvent('filechooser');await press(dialog.getByRole('button',{name:'Choose complete.zip…'}));
 let start=Date.now();await (await chooser).setFiles(library!);await expect(dialog).toContainText('In use: complete.zip',{timeout:120_000});const opened=Date.now()-start,times:number[]=[];
 for(const part of ['3001','2780']){
  start=Date.now();await dialog.getByRole('textbox',{name:'Part number'}).fill(part);await press(dialog.getByRole('button',{name:'Insert part'}));
  await expect(dialog).toContainText(`Imported ${part} (LDraw): 1 bodies`,{timeout:60_000});await expect(dialog).not.toContainText('do not close');times.push(Date.now()-start);
 }
 const after=await heap();console.log(`complete.zip opened in ${opened} ms; 3001 ${times[0]} ms, 2780 ${times[1]} ms; heap ${before} → ${after} MiB`);
 expect(after-before).toBeLessThan(80);expect(outside).toEqual([]);
 await press(dialog.getByRole('button',{name:'Close'}));await expect(page.getByTestId('object-name').filter({hasText:'Brick 2 x 4 (3001)'})).toHaveCount(1);
});
