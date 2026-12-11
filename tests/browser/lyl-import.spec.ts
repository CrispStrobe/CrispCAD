// SPDX-License-Identifier: BSD-3-Clause
// Layerling project import in the editor, by touch on the `ipad` project (and by mouse on
// desktop): File › Import layerling project… (a 44 px target on touch) opens a picker for .lyl and
// .skf; a project written by tests/lyl-fixture-writer.ts comes in with its bodies, the status line
// reports what did not carry over, a broken file is refused through the terminal, and the import
// is one Undo step.
import {expect,test} from '@playwright/test';
import type {Locator} from '@playwright/test';
import {shape,writeLyl} from '../lyl-fixture-writer.js';

test('import a layerling project from the File menu, report what did not carry over, undo in one step',async({page},info)=>{
 test.setTimeout(300_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 await page.goto('/');
 const root=page.locator('#cad-root');
 await expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});
 const fileMenu=page.locator('summary[aria-label="File menu"]'),item=page.getByRole('button',{name:'Import layerling project…',exact:true});
 await press(fileMenu);
 await expect(item).toBeEnabled();
 if(touch){const box=(await item.boundingBox())!;expect(box.height).toBeGreaterThanOrEqual(44);}
 const lyl=writeLyl({name:'Desk tidy',roots:[
  {def:shape('box',{name:'Tray',color:'#3366cc',width:40,depth:30,height:6})},
  {def:shape('cylinder',{name:'Pen cup',color:'#cc6633',x:30,width:16,depth:16,height:40})},
  {def:shape('text',{name:'Label',text:'DESK'})}]});
 const chooser=page.waitForEvent('filechooser');
 await press(item);
 const picker=await chooser;
 expect(await picker.element().getAttribute('accept')).toBe('.lyl,.skf');
 await picker.setFiles({name:'desk.lyl',mimeType:'application/zip',buffer:Buffer.from(lyl)});
 await expect(page.getByTestId('object-name').filter({hasText:'Tray'})).toHaveCount(1,{timeout:120_000});
 await expect(page.getByTestId('object-name').filter({hasText:'Pen cup'})).toHaveCount(1);
 await expect(page.getByTestId('object-name')).toHaveCount(2);
 await expect(page.getByText(/Imported Desk tidy \(layerling format 2\): 2 bodies.*shape text \(1\): Label/)).toBeVisible();

 // A broken file through the terminal: refused as a whole, nothing added.
 const region=page.getByRole('region',{name:'CAD terminal',exact:true});
 if(!await region.isVisible())await press(page.getByRole('button',{name:'Terminal',exact:true}));
 const input=region.getByRole('combobox',{name:'CAD command'}),refused=page.waitForEvent('filechooser');
 await input.fill('import lyl');await input.press('Enter');
 await (await refused).setFiles({name:'broken.lyl',mimeType:'application/zip',buffer:Buffer.from('not a zip')});
 await expect(region.locator('.terminal-entry').last()).toContainText('not a ZIP archive',{timeout:60_000});
 await expect(page.getByTestId('object-name')).toHaveCount(2);

 // One Undo step removes the import.
 await press(page.getByRole('button',{name:'Undo',exact:true}));
 await expect(page.getByTestId('object-name')).toHaveCount(0);
});
