// SPDX-License-Identifier: BSD-3-Clause
// P34: the Requirements list in the side panel. Seeded with the UNO case's outline (87.8 × 71.8 mm) and a board 0.5 mm above
// it: "fits 88 × 72 mm" and "at least 0.2 mm between board and base" hold. A new requirement is added in the form, found
// broken (red box on the body), changed so that it holds, and removed. Run on `chromium` and `ipad`.
import {expect,test} from '@playwright/test';
import type {Locator} from '@playwright/test';
import {createCadSession,identityTransform,serializeDocument} from '@brickwright/cad-core';

const STORAGE='brickwright-cad:standalone:v1';
function seed(){
 const s=createCadSession(),at=(z:number)=>({...identityTransform(),position:[0,0,z] as [number,number,number]});
 const base=s.add({kind:'box',size:[87.8,71.8,19.2]},{name:'Base',transform:at(9.6)});
 const board=s.add({kind:'box',size:[68.6,53.3,1.6]},{name:'Board',transform:at(19.2+0.5+0.8)});
 s.addRequirement({kind:'size',axis:'x',bound:'max',value:88,body:base,note:'fits the drawer'});
 s.addRequirement({kind:'size',axis:'y',bound:'max',value:72,body:base});
 s.addRequirement({kind:'clearance',body:board,other:base,bound:'min',value:0.2});
 s.addCode({version:1,language:'brickwright-cad-script',source:'return subtract(box(20, 20, 5), cylinder(1.6, 10, 48));',parameters:{}},'Plate');
 s.transform([{id:s.state.document.roots.at(-1)!,transform:{...identityTransform(),position:[120,0,2.5]}}]);
 return {document:serializeDocument(s.state.document),base};
}

test('requirements in the side panel: checked after every change, added, found broken, changed and removed',async({page},info)=>{
 test.setTimeout(240_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 const {document,base}=seed();
 await page.addInitScript(([key,value])=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem(key,value);sessionStorage.setItem('seeded','1');}},[STORAGE,document] as const);
 await page.goto('/');
 const root=page.locator('#cad-root');await expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});
 const panel=page.getByRole('region',{name:'Requirements'});
 if(!await panel.isVisible())await press(page.getByRole('button',{name:'Properties',exact:true}).last());
 await expect(panel).toBeVisible();
 const rows=panel.locator('li.requirement');
 await expect(rows).toHaveCount(3);
 await expect(panel.getByRole('status')).toHaveText('All 3 hold',{timeout:60_000});
 await expect(rows.nth(0)).toContainText('Base: width (X) at most 88 mm (fits the drawer)');
 await expect(rows.nth(0)).toContainText('87.8 mm · holds · mesh');
 await expect(rows.nth(2)).toContainText('Clearance between Board and Base at least 0.2 mm');
 await expect(rows.nth(2)).toContainText('0.5 mm · holds · mesh');

 // Add one that the base breaks: at most 80 mm wide.
 await press(panel.getByRole('button',{name:'Add requirement'}));
 const form=panel.locator('form.requirements-form');
 await form.getByLabel('Body',{exact:true}).selectOption({label:'Base'});
 await form.getByLabel('Axis',{exact:true}).selectOption('x');
 await form.getByLabel('Value (mm)',{exact:true}).fill('80');
 await press(form.getByRole('button',{name:'Add',exact:true}));
 await expect(rows).toHaveCount(4);
 await expect(panel.getByRole('status')).toHaveText('1 of 4 broken',{timeout:60_000});
 await expect(rows.nth(3)).toHaveAttribute('data-state','broken');
 await expect(rows.nth(3)).toContainText('87.8 mm · broken · mesh');
 await expect(page.getByTestId('cad-canvas')).toHaveAttribute('data-requirement-broken',base);
 for(const button of [panel.getByRole('button',{name:'Edit requirement 4'}),panel.getByRole('button',{name:'Remove requirement 4'})]){const box=(await button.boundingBox())!;expect(box.height).toBeGreaterThanOrEqual(touch?44:36);}
 await page.screenshot({path:info.outputPath(`requirements-broken-${info.project.name}.png`)});
 await panel.screenshot({path:info.outputPath(`requirements-panel-${info.project.name}.png`)});

 // Change it so that it holds: the red box goes.
 await press(panel.getByRole('button',{name:'Edit requirement 4'}));
 await form.getByLabel('Value (mm)',{exact:true}).fill('90');
 await press(form.getByRole('button',{name:'Save',exact:true}));
 await expect(panel.getByRole('status')).toHaveText('All 4 hold',{timeout:60_000});
 await expect(page.getByTestId('cad-canvas')).toHaveAttribute('data-requirement-broken','');

 // Sideways: how far the board can move before it runs into the base (it does not, within 0.8 mm).
 await press(panel.getByRole('button',{name:'Add requirement'}));
 await form.getByLabel('Kind',{exact:true}).selectOption('clearance');
 await form.getByLabel('Body',{exact:true}).selectOption({label:'Board'});
 await form.getByLabel('to',{exact:true}).selectOption({label:'Base'});
 await form.getByLabel('Measured',{exact:true}).selectOption('xy');
 await form.getByLabel('Value (mm)',{exact:true}).fill('0.3');
 await press(form.getByRole('button',{name:'Add',exact:true}));
 await expect(rows.nth(4)).toContainText('Clearance of Board to Base sideways (X, Y) at least 0.3 mm');
 await expect(rows.nth(4)).toContainText('at least 0.8 mm · holds · mesh',{timeout:60_000});
 // A hole by the name of its face, found on the exact body.
 await press(panel.getByRole('button',{name:'Add requirement'}));
 await form.getByLabel('Kind',{exact:true}).selectOption('hole');
 await form.getByLabel('Body',{exact:true}).selectOption({label:'Plate'});
 await press(form.getByRole('button',{name:'Find holes'}));
 await expect(form.getByLabel('Hole',{exact:true})).toBeEnabled({timeout:120_000});
 await expect(form.getByLabel('Hole',{exact:true}).locator('option').first()).toContainText('Ø 3.2 mm');
 await form.getByLabel('Bound',{exact:true}).selectOption('max');
 await form.getByLabel('Value (mm)',{exact:true}).fill('3.3');
 await press(form.getByRole('button',{name:'Add',exact:true}));
 await expect(rows.nth(5)).toContainText('3.2 mm · holds · exact body',{timeout:120_000});
 await panel.screenshot({path:info.outputPath(`requirements-sideways-hole-${info.project.name}.png`)});
 for(const n of [6,5])await press(panel.getByRole('button',{name:`Remove requirement ${n}`}));
 await expect(rows).toHaveCount(4);

 // Remove it; Undo brings it back.
 await press(panel.getByRole('button',{name:'Remove requirement 4'}));
 await expect(rows).toHaveCount(3);
 await press(page.getByRole('button',{name:'Undo',exact:true}).first());
 await expect(rows).toHaveCount(4);
});
