// SPDX-License-Identifier: BSD-3-Clause
// P17: before a delete that takes more along (here the two parts of a union and a connector), the editor names it in one
// sentence and offers Delete or Cancel. Cancel keeps everything; Delete removes it; Undo brings it all back. A body
// nothing depends on is deleted without a question. Run on `chromium` and `ipad`.
import {expect,test} from '@playwright/test';
import type {Locator,Page} from '@playwright/test';
import {createCadSession,identityTransform,serializeDocument} from '@brickwright/cad-core';

const STORAGE='brickwright-cad:standalone:v1';
function seed(){
 const s=createCadSession(),at=(x:number,z=0)=>({...identityTransform(),position:[x,0,z] as [number,number,number]});
 const a=s.add({kind:'box',size:[40,30,10]},{name:'Plate',transform:at(0,5)}),b=s.add({kind:'box',size:[10,10,20]},{name:'Post',transform:at(0,15)});
 s.combine('union',[a,b]);s.update(s.state.document.roots[0],{name:'Base'});
 const lid=s.add({kind:'box',size:[40,30,4]},{name:'Lid',transform:at(0,40)});
 s.addJoint('fixed',s.state.document.roots[0],lid,[0,0,30],[0,0,1]);
 s.add({kind:'sphere',radius:5,segments:24},{name:'Knob',transform:at(60,5)});
 return serializeDocument(s.state.document);
}
async function terminal(page:Page){
 const region=page.getByRole('region',{name:/^(CAD terminal|CAD-Terminal)$/});
 if(!await region.isVisible())await page.getByRole('button',{name:'Terminal',exact:true}).click();
 await expect(region).toBeVisible();
 return {region,input:region.getByRole('combobox')};
}
async function run(page:Page,command:string,done:RegExp){
 const {region,input}=await terminal(page),entries=region.locator('.terminal-entry'),before=await entries.count();
 await input.fill(command);await input.press('Enter');
 await expect.poll(async()=>(await entries.count())>before&&done.test((await entries.last().textContent())??''),{timeout:60_000}).toBe(true);
 return (await entries.last().textContent())??'';
}

test('a delete that takes more along asks first, with Delete or Cancel; Undo brings it back',async({page},info)=>{
 test.setTimeout(180_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 await page.addInitScript(([key,document])=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem(key,document);sessionStorage.setItem('seeded','1');}},[STORAGE,seed()] as const);
 await page.goto('/');
 const root=page.locator('#cad-root'),ready=()=>expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});
 await ready();
 const editMenu=page.locator('summary[aria-label="Edit menu"]'),item=(name:string)=>page.locator('details.command-menu[open] .command-popup').getByRole('button',{name,exact:true});
 const question=page.getByRole('dialog',{name:'Delete Base?'});

 // Cancel keeps everything.
 await run(page,'select Base',/Select 1 object/);
 await press(editMenu);await press(item('Delete'));
 await expect(question).toBeVisible();
 await expect(question).toContainText('2 parts and 1 connector go too.');
 await expect(question).toContainText('Undo brings it all back.');
 const [cancel,remove]=[question.getByRole('button',{name:'Cancel'}),question.getByRole('button',{name:'Delete'})];
 for(const button of [cancel,remove]){const box=(await button.boundingBox())!;expect(box.height).toBeGreaterThanOrEqual(44);}
 await page.screenshot({path:info.outputPath(`delete-question-${info.project.name}.png`)});
 await press(cancel);
 await expect(question).toBeHidden();
 expect(await run(page,'list',/Base/)).toMatch(/Lid/);

 // Delete removes the body with its parts and the connector.
 await press(editMenu);await press(item('Delete'));
 await expect(question).toBeVisible();
 await press(remove);
 await expect(question).toBeHidden();
 await ready();
 expect(await run(page,'list',/Lid/)).not.toMatch(/Base/);

 // Undo brings it all back, the connector too.
 await press(page.getByRole('button',{name:'Undo',exact:true}).first());
 await ready();
 expect(await run(page,'dependents Base',/Deleting Base/)).toMatch(/2 parts and 1 connector go too\./);

 // A body nothing depends on is deleted without a question.
 await run(page,'select Knob',/Select 1 object/);
 await press(editMenu);await press(item('Delete'));
 await ready();
 await expect(page.locator('dialog.delete-question[open]')).toHaveCount(0);
 expect(await run(page,'list',/Base/)).not.toMatch(/Knob/);
});

test('the question in German',async({page},info)=>{
 test.setTimeout(180_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 await page.addInitScript(([key,document])=>{localStorage.setItem('brickwright-cad:locale','de');if(!sessionStorage.getItem('seeded')){localStorage.setItem(key,document);sessionStorage.setItem('seeded','1');}},[STORAGE,seed()] as const);
 await page.goto('/');
 await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:120_000});
 await run(page,'select Base',/1/);
 await press(page.locator('summary[aria-label="Menü Bearbeiten"]'));
 await press(page.locator('details.command-menu[open] .command-popup').getByRole('button',{name:'Löschen',exact:true}));
 const question=page.getByRole('dialog',{name:'Base löschen?'});
 await expect(question).toContainText('2 Teile und 1 Verbindung gehen mit.');
 await page.screenshot({path:info.outputPath(`delete-question-de-${info.project.name}.png`)});
 await press(question.getByRole('button',{name:'Abbrechen'}));
 await expect(question).toBeHidden();
});
