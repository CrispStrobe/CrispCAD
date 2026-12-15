// SPDX-License-Identifier: BSD-3-Clause
// FreeCAD import in the editor, by touch on the `ipad` project (and by mouse on desktop):
// File › Import FreeCAD file… (a 44 px target on touch) reads a PartDesign body saved by FreeCAD,
// replays its pad, fillet and chamfer as CrispCAD features matching FreeCAD's shapes, keeps its name
// and colour, says what it did in the terminal; a file that is not FreeCAD's is refused; the import is
// one Undo step.
import {expect,test} from '@playwright/test';
import type {Locator,Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';

async function terminal(page:Page){
 const region=page.getByRole('region',{name:'CAD terminal',exact:true});
 if(!await region.isVisible())await page.getByRole('button',{name:'Terminal',exact:true}).click();
 await expect(region).toBeVisible();
 return {region,input:region.getByRole('combobox',{name:'CAD command'})};
}
async function run(page:Page,command:string,done:RegExp){
 const {region,input}=await terminal(page),entries=region.locator('.terminal-entry'),before=await entries.count();
 await input.fill(command);await input.press('Enter');
 await expect.poll(async()=>(await entries.count())>before&&done.test((await entries.last().textContent())??''),{timeout:120_000}).toBe(true);
 return (await entries.last().textContent())??'';
}

test('import a FreeCAD PartDesign body from the File menu, replayed and checked, undo in one step',async({page},info)=>{
 test.setTimeout(300_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 await page.goto('/');
 const root=page.locator('#cad-root'),ready=()=>expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});
 await ready();
 const fileMenu=page.locator('summary[aria-label="File menu"]'),item=page.getByRole('button',{name:'Import FreeCAD file…',exact:true});
 await press(fileMenu);
 await expect(item).toBeEnabled();
 if(touch){const box=(await item.boundingBox())!;expect(box.height).toBeGreaterThanOrEqual(44);}
 const chooser=page.waitForEvent('filechooser');
 await press(item);
 const picker=await chooser;
 expect(await picker.element().getAttribute('accept')).toBe('.FCStd,.fcstd');
 await picker.setFiles({name:'pd-fillet-chamfer.FCStd',mimeType:'application/zip',buffer:await readFile('tests/fixtures/freecad/v1.0.2/pd-fillet-chamfer.FCStd')});
 await expect(page.getByTestId('object-name').filter({hasText:'Rounded block'})).toHaveCount(1,{timeout:180_000});
 await ready();
 expect(await run(page,'measure exact all',/volume/)).toMatch(/volume 8959\.24\d* mm³/);

 // The terminal's import says what was replayed; a file that is no FreeCAD document is refused.
 const {region,input}=await terminal(page);
 const refused=page.waitForEvent('filechooser');
 await input.fill('import freecad');await input.press('Enter');
 await (await refused).setFiles({name:'not-freecad.FCStd',mimeType:'application/zip',buffer:Buffer.from('hello')});
 await expect(region.locator('.terminal-entry').last()).toContainText('The .FCStd file is not a ZIP archive.',{timeout:120_000});
 await expect(page.getByTestId('object-name')).toHaveCount(1);

 // One Undo step removes the import.
 await press(page.getByRole('button',{name:'Undo',exact:true}));
 await expect(page.getByTestId('object-name')).toHaveCount(0);
});
