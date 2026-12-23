// SPDX-License-Identifier: BSD-3-Clause
// Parameter sweep and Compare revisions by touch (run it on the `ipad` project): sweep a document
// parameter, preview a case in the 3D view without committing it, apply it as one history step, then
// compare the model with the Undo step before it and with a project file, and select a body from
// the comparison. `sweep` and `diff` in the terminal give the same answers.
import {expect,test} from '@playwright/test';
import type {Locator} from '@playwright/test';
import {createCadSession,serializeDocument} from '@brickwright/cad-core';

const STORAGE='brickwright-cad:standalone:v1';
const at=(position:[number,number,number])=>({position,rotation:[0,0,0] as [number,number,number],scale:[1,1,1] as [number,number,number]});

async function touchSized(controls:Locator[]){
 for(const control of controls)expect((await control.boundingBox())!.height,await control.evaluate(e=>e.outerHTML.slice(0,80))).toBeGreaterThanOrEqual(44);
}

test('sweep a parameter, preview and apply a case, and compare revisions',async({page},info)=>{
 test.setTimeout(600_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 // A 25 × 10 × 10 plate whose width is the parameter w, and a coded post beside it.
 const session=createCadSession();
 const plate=session.add({kind:'box',size:[25,10,10]},{name:'Plate',transform:at([0,0,5])});
 session.setParametric({version:1,parameters:{w:{expression:'25',unit:'mm'}},bindings:[{nodeId:plate,property:'width',expression:'w'}]});
 session.addCode({version:1,language:'brickwright-cad-script',parameters:{},source:'param h: mm = 10;\nreturn box(10, 10, h);'},'Post',{position:[40,0,0]});
 const seeded=serializeDocument(session.state.document);
 await page.addInitScript(([key,document])=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem(key,document);sessionStorage.setItem('seeded','1');}},[STORAGE,seeded] as const);
 const exactRequests:string[]=[];
 page.on('request',request=>{if(/\/assets\/exact\/|step-tessellator/i.test(request.url()))exactRequests.push(request.url());});
 await page.goto('/');
 const root=page.locator('#cad-root');
 await expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});
 const iterations=page.getByLabel('Model iteration',{exact:true}).locator('option');
 const before=await iterations.count();
 const palette=page.getByRole('dialog',{name:'Command palette'});
 const openPalette=async(search:string,option:string)=>{
  await page.getByTestId('cad-canvas').focus();await page.keyboard.press('Control+Shift+P');
  await palette.getByRole('combobox',{name:'Search CAD commands'}).fill(search);
  await press(palette.getByRole('option',{name:option}));
 };

 // Parameter sweep: w from 10 to 30 in 3 values.
 await openPalette('what-if','Parameter sweep');
 const sweep=page.getByRole('dialog',{name:'Parameter sweep'});
 await expect(sweep).toBeVisible();
 const parameter=sweep.getByRole('combobox',{name:'Parameter',exact:true});
 await expect(parameter.locator('option')).toHaveText(['w = 25 mm','Post · h = 10 mm']);
 await parameter.selectOption('w');
 const from=sweep.getByRole('spinbutton',{name:'From',exact:true}),to=sweep.getByRole('spinbutton',{name:'To',exact:true}),count=sweep.getByRole('spinbutton',{name:'Values in the range'});
 await from.fill('10');await to.fill('30');await count.fill('3');
 await expect(sweep.getByRole('spinbutton',{name:'From (second)'})).toBeHidden();
 await press(sweep.getByRole('button',{name:'Sweep',exact:true}));
 const rows=sweep.locator('table tbody tr');
 await expect(rows).toHaveCount(3,{timeout:120_000});
 await expect(sweep).toContainText('3 evaluations · 3 build · 0 fail');
 // Plate w × 10 × 10 plus the 1,000 mm³ post.
 await expect(rows.nth(0)).toContainText('2,000');
 await expect(rows.nth(2)).toContainText('4,000');
 const cases=sweep.locator('button.manufacturing-finding');
 await touchSized([parameter,from,to,count,sweep.getByRole('textbox',{name:'Or a list of values'}),sweep.getByRole('combobox',{name:'Second parameter'}),
  sweep.locator('.manufacturing-toggle').first(),cases.first(),sweep.getByRole('button',{name:'Sweep',exact:true}),sweep.getByRole('button',{name:'Close',exact:true})]);
 expect(await iterations.count()).toBe(before);

 // Tapping a case previews it in the view; the model is unchanged.
 await press(cases.nth(1));
 await expect(sweep).toBeHidden();
 const bar=page.getByRole('toolbar',{name:'Sweep preview'});
 await expect(bar).toBeVisible();
 await expect(bar).toContainText('2/3 · w = 20 mm · 3,000 mm³');
 await touchSized([bar.getByRole('button',{name:'Previous'}),bar.getByRole('button',{name:'Next'}),bar.getByRole('button',{name:'Back to table'}),bar.getByRole('button',{name:'Apply'}),bar.getByRole('button',{name:'Done'})]);
 await press(bar.getByRole('button',{name:'Next'}));
 await expect(bar).toContainText('3/3 · w = 30 mm');
 await press(bar.getByRole('button',{name:'Previous'}));
 await expect(bar).toContainText('2/3 · w = 20 mm');
 await expect(root).not.toHaveAttribute('data-state','error');
 expect(await iterations.count()).toBe(before);
 // Back to the table, then apply the case as one step.
 await press(bar.getByRole('button',{name:'Back to table'}));
 await expect(sweep).toBeVisible();
 await press(cases.nth(1));
 await press(bar.getByRole('button',{name:'Apply'}));
 await expect(bar).toBeHidden();
 await expect(iterations).toHaveCount(before+1,{timeout:60_000});
 await expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});

 // Compare revisions: the Undo step before the sweep.
 await openPalette('diff','Compare revisions');
 const compare=page.getByRole('dialog',{name:'Compare revisions'});
 const against=compare.getByRole('combobox',{name:'Compare with'});
 await expect(against.locator('option').first()).toHaveText('1 Undo steps ago (before Apply parameter sweep value)');
 await expect(compare).toContainText('0 added · 0 removed · 1 changed',{timeout:120_000});
 const parameters=compare.locator('table').first();
 await expect(parameters).toContainText('w');
 await expect(parameters).toContainText('25');
 await expect(parameters).toContainText('20');
 // Geometry: the plate shrank by 500 mm³; its row selects it.
 const geometry=compare.locator('table').last();
 await expect(geometry).toContainText('−500');
 const plateButton=geometry.getByRole('button',{name:'Plate'});
 await touchSized([against,compare.getByRole('button',{name:'Choose a project file…'}),compare.locator('.manufacturing-toggle').first(),plateButton,compare.getByRole('button',{name:'Compare',exact:true})]);
 // P5: Saved iterations of the standalone app appear in Compare revisions and diff against current model.
 const savedGroup=against.locator('optgroup[label="Saved iterations"] option');
 await expect(savedGroup.first()).toBeAttached({timeout:15_000});
 const oldestSavedValue=await savedGroup.last().getAttribute('value');
 expect(oldestSavedValue).toMatch(/^saved:/);
 await against.selectOption(oldestSavedValue!);
 await press(compare.getByRole('button',{name:'Compare',exact:true}));
 await expect(compare).toContainText('0 added · 0 removed · 1 changed',{timeout:120_000});
 await press(plateButton);
 await press(compare.getByRole('button',{name:'Close',exact:true}));
 await expect(page.locator('#cad-root')).not.toHaveAttribute('data-state','error');

 // A project file: the seeded model plus a body that is not in the current one.
 const other=createCadSession(JSON.parse(seeded));
 other.add({kind:'sphere',radius:4,segments:16},{name:'Ball',transform:at([0,30,4])});
 await openPalette('diff','Compare revisions');
 const chooser=page.waitForEvent('filechooser');
 await press(compare.getByRole('button',{name:'Choose a project file…'}));
 await (await chooser).setFiles({name:'other.json',mimeType:'application/json',buffer:Buffer.from(serializeDocument(other.state.document))});
 await expect(compare).toContainText('0 added · 1 removed · 1 changed',{timeout:120_000});
 await expect(compare).toContainText('− Ball · sphere');
 await expect(against).toHaveValue('file');
 await press(compare.getByRole('button',{name:'Close',exact:true}));

 // The same in the terminal.
 const region=page.getByRole('region',{name:'CAD terminal',exact:true});
 if(!await region.isVisible())await press(page.getByRole('button',{name:'Terminal',exact:true}));
 const input=region.getByRole('combobox',{name:'CAD command'}),entries=region.locator('.terminal-entry');
 await input.fill('sweep w 10,20');await input.press('Enter');
 await expect(entries.last()).toContainText('w = 10 mm: volume 2000 mm³',{timeout:120_000});
 await input.fill('diff undo 1');await input.press('Enter');
 await expect(entries.last()).toContainText('~ w: 25 → 20',{timeout:120_000});

 expect(await iterations.count()).toBe(before+1);
 expect(exactRequests).toEqual([]);
 await expect(root).not.toHaveAttribute('data-state','error');
});
