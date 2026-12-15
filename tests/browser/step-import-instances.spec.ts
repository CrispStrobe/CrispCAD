// SPDX-License-Identifier: BSD-3-Clause
// STEP import of repeated parts as linked instances (exact kernel 0.1.12), by touch on the iPad
// layout: a file with one bolt placed three times opens as one bolt and two linked instances of it,
// in one Undo step, and the instances measure like the part.
import {expect,test} from '@playwright/test';
import type {Page} from '@playwright/test';
import {createSmlibKernel} from '@crispcad/exact-kernel';
import {reveal} from './panels.js';

async function terminal(page:Page){
 const region=page.getByRole('region',{name:'CAD terminal',exact:true});
 if(!await region.isVisible())await page.getByRole('button',{name:'Terminal',exact:true}).tap();
 await expect(region).toBeVisible();
 return {region,input:region.getByRole('combobox',{name:'CAD command'})};
}
async function run(page:Page,command:string,done:RegExp){
 const {region,input}=await terminal(page),entries=region.locator('.terminal-entry'),before=await entries.count();
 await input.fill(command);await input.press('Enter');
 await expect.poll(async()=>(await entries.count())>before&&done.test((await entries.last().textContent())??''),{timeout:120_000}).toBe(true);
 return (await entries.last().textContent())??'';
}

test('a STEP file with a repeated part opens as the part and linked instances of it',async({page},info)=>{
 test.skip(!info.project.use.hasTouch,'A touch walkthrough: run on the ipad project.');
 test.setTimeout(420_000);
 // The file, written by the exact kernel in Node: a plate and one bolt placed three times.
 const k=await createSmlibKernel();
 const step=k.scope(()=>{
  const bolt=k.subtract(k.translate(k.cylinder(2,10),[0.5,0,5]),k.translate(k.box([2,6,4]),[2.3,0,8]));
  const place=(translation:[number,number,number])=>({rotation:[[1,0,0],[0,1,0],[0,0,1]] as [[number,number,number],[number,number,number],[number,number,number]],translation});
  return k.exportStep([{solid:k.box([40,30,2]),name:'plate',placement:place([20,15,1])},{solid:bolt,name:'bolt_0',placement:place([5,5,2])},{solid:bolt,name:'bolt_1',placement:place([20,5,2])},{solid:bolt,name:'bolt_2',placement:place([35,5,2])}],{product:'kit'});
 });
 await page.goto('/');
 const root=page.locator('#cad-root'),ready=()=>expect(root).toHaveAttribute('data-state','ready',{timeout:180_000});
 await ready();
 const iterations=await page.getByLabel('Model iteration',{exact:true}).locator('option').count();

 await page.getByLabel('File menu',{exact:true}).tap();
 const chooser=page.waitForEvent('filechooser');
 await page.getByRole('button',{name:'Import STEP as exact bodies…',exact:true}).tap();
 await (await chooser).setFiles({name:'kit.step',mimeType:'model/step',buffer:Buffer.from(step)});
 await page.getByRole('dialog',{name:'Import STEP file'}).getByRole('button',{name:'Import',exact:true}).tap();
 await expect(page.getByTestId('object-name').filter({hasText:/^bolt_\d$/})).toHaveCount(3,{timeout:180_000});
 await ready();
 // One Undo step for the whole import.
 expect(await page.getByLabel('Model iteration',{exact:true}).locator('option').count()).toBe(iterations+1);

 // bolt_0 is the part (an exact body from the file); bolt_2 is a linked instance of it.
 const name=(text:string)=>page.getByTestId('object-name').filter({hasText:new RegExp(`^${text}$`)});
 await reveal(page,name('bolt_0'),'Objects');
 await name('bolt_0').tap();
 await reveal(page,page.getByText(/Exact body \(STEP B-rep\) from kit\.step/),'Properties');
 await reveal(page,name('bolt_2'),'Objects');
 await name('bolt_2').tap();
 await reveal(page,page.getByText('Linked instance of bolt_0: edit the part to change every instance.',{exact:true}),'Properties');
 // The instances measure exactly like the part, where the file puts them.
 const measured=await run(page,'measure exact bolt_0 bolt_2',/volume/);
 const volumes=[...measured.matchAll(/volume ([\d.]+) mm³/g)].map(m=>m[1]);
 expect(volumes).toHaveLength(2);
 expect(volumes[0]).toBe(volumes[1]);
 await expect(root).not.toHaveAttribute('data-state','error');
});
