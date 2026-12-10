// SPDX-License-Identifier: BSD-3-Clause
// IGES import as exact bodies in the editor, by touch on the `ipad` project (and by mouse on
// desktop): File › Import IGES as exact bodies… (a 44 px target on touch) fetches the exact kernel
// only then; the clean-room IGES reader's box (a 186 B-rep) becomes one exact body measured
// exactly; a file with only wireframe imports nothing and says why; the import is one Undo step.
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

test('import an IGES solid as an exact body from the File menu, refuse wireframe, undo in one step',async({page},info)=>{
 test.setTimeout(300_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 const requests:string[]=[];page.on('request',request=>requests.push(new URL(request.url()).pathname));
 await page.goto('/');
 const root=page.locator('#cad-root'),ready=()=>expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});
 await ready();
 const fileMenu=page.locator('summary[aria-label="File menu"]'),item=page.getByRole('button',{name:'Import IGES as exact bodies…',exact:true});
 await press(fileMenu);
 await expect(item).toBeEnabled();
 if(touch){const box=(await item.boundingBox())!;expect(box.height).toBeGreaterThanOrEqual(44);}
 expect(requests.filter(path=>path.includes('/assets/exact/'))).toEqual([]);
 const chooser=page.waitForEvent('filechooser');
 await press(item);
 const picker=await chooser;
 expect(await picker.element().getAttribute('accept')).toBe('.igs,.iges');
 await picker.setFiles({name:'box-brep.igs',mimeType:'model/iges',buffer:await readFile('tests/fixtures/iges/box-brep.igs')});
 await expect(page.getByTestId('object-name').filter({hasText:'BOX'})).toHaveCount(1,{timeout:120_000});
 await ready();
 expect(requests.some(path=>/\/assets\/exact\/smlibwasm-[^/]+\.wasm$/.test(path))).toBe(true);
 await expect(page.getByText(/from box-brep\.igs, body 1 of 1/)).toBeVisible();
 expect(await run(page,'measure exact all',/volume/)).toMatch(/volume 6000 mm³/);

 // Wireframe only: nothing is imported, and the terminal says why.
 const refused=page.waitForEvent('filechooser');
 const {region,input}=await terminal(page);
 await input.fill('import iges');await input.press('Enter');
 await (await refused).setFiles({name:'wireframe.igs',mimeType:'model/iges',buffer:await readFile('tests/fixtures/iges/wireframe.igs')});
 await expect(region.locator('.terminal-entry').last()).toContainText('holds no solid and no surfaces that close into one',{timeout:120_000});
 await expect(page.getByTestId('object-name')).toHaveCount(1);

 // One Undo step removes the import.
 await press(page.getByRole('button',{name:'Undo',exact:true}));
 await expect(page.getByTestId('object-name')).toHaveCount(0);
});
