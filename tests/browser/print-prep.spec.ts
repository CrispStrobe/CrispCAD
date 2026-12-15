// SPDX-License-Identifier: BSD-3-Clause
// Ready to print (P29) by hand: put a face on the bed by tapping it, split a long part to fit the bed with pins, and the
// first-layer bevel in the export dialog. Mouse, finger and keyboard.
import {expect,test} from '@playwright/test';
import {openModel,ready} from './modelling-helpers.js';

const doc=(page:any)=>page.evaluate(()=>JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')!));
const shot=async(page:any,name:string)=>{if(process.env.CAD_SHOTS)await page.screenshot({path:`${process.env.CAD_SHOTS}/${name}-${test.info().project.name}.png`});};
const palette=async(page:any,text:string)=>{await page.getByRole('button',{name:'Command palette',exact:true}).click();await page.keyboard.type(text);await page.keyboard.press('Enter');};

test('Put a face on the bed: tap a face of the selected body, one Undo step',async({page},info)=>{
 const touch=!!info.project.use.hasTouch;
 await openModel(page,s=>{s.add({kind:'box',size:[20,30,10]},{name:'Block',transform:{position:[0,0,20],rotation:[30,0,0],scale:[1,1,1]}});});
 await page.getByTestId('object-name').filter({hasText:'Block'}).click();
 await page.getByRole('button',{name:'Fit',exact:true}).click();await page.waitForTimeout(800);
 await palette(page,'Put a face on the bed');
 await expect(page.getByText('Tap the face that should lie on the bed. Escape cancels.')).toBeVisible();
 // The middle of the view is on the body (it was framed): tap there.
 const canvas=page.getByTestId('cad-canvas'),box=(await canvas.boundingBox())!;
 if(touch)await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);else await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
 await expect(page.getByText(/Block lies on the bed with (200|300|600) mm²\./)).toBeVisible();await ready(page);
 await shot(page,'layflat-1-done');
 const saved=await doc(page),t=saved.nodes[saved.roots[0]].transform;
 expect(t.rotation).not.toEqual([30,0,0]);
 await page.getByRole('button',{name:'Undo',exact:true}).click();await ready(page);
 expect((await doc(page)).nodes[saved.roots[0]].transform.rotation).toEqual([30,0,0]);
});

test('Split to fit the bed: the plan beside the model, pins at the joint, Apply as one Undo step',async({page},info)=>{
 const touch=!!info.project.use.hasTouch,press=(l:any)=>touch?l.tap():l.click();
 await openModel(page,s=>{s.add({kind:'box',size:[400,100,20]},{name:'Shelf',transform:{position:[0,0,10],rotation:[0,0,0],scale:[1,1,1]}});});
 await press(page.getByTestId('object-name').filter({hasText:'Shelf'}));
 await palette(page,'Split to fit the bed');
 const panel=page.getByRole('region',{name:'Split to fit the bed',exact:true});
 await expect(panel).toBeVisible();
 await expect(panel).toContainText('Shelf (400 × 100 × 20 mm) in 2 pieces for a 220 × 220 × 250 mm bed:');
 await expect(panel.locator('.fit-bed-plan li').filter({hasText:/Joint of pieces 1 and 2 at x = 0: 3 pins at/})).toHaveCount(1);
 await expect(page.locator('canvas[data-tool-preview=true]')).toHaveCount(1);
 for(const name of ['Bed X','Pin diameter (mm)','Clearance on the diameter (mm)'])expect((await panel.getByLabel(name,{exact:true}).boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await panel.getByLabel('Bed X',{exact:true}).fill('150');
 await expect(panel).toContainText('in 3 pieces for a 150 × 220 × 250 mm bed:');
 await shot(page,'fitbed-1-panel');
 const apply=panel.getByRole('button',{name:'Apply',exact:true});expect((await apply.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await press(apply);await expect(panel).toBeHidden();await ready(page);
 const saved=await doc(page),names=saved.roots.map((id:string)=>saved.nodes[id].name);
 expect(names.filter((n:string)=>n.startsWith('Shelf, piece'))).toEqual(['Shelf, piece 1 of 3','Shelf, piece 2 of 3','Shelf, piece 3 of 3']);
 expect(names.filter((n:string)=>n.startsWith('Pin '))).toHaveLength(6);
 await shot(page,'fitbed-2-done');
 await page.getByRole('button',{name:'Undo',exact:true}).click();await ready(page);
 expect((await doc(page)).roots).toHaveLength(1);
});

test('Split to fit the bed by keyboard: Escape leaves, Enter applies',async({page})=>{
 await openModel(page,s=>{s.add({kind:'box',size:[300,40,20]},{name:'Bar',transform:{position:[0,0,10],rotation:[0,0,0],scale:[1,1,1]}});});
 await page.getByTestId('object-name').filter({hasText:'Bar'}).click();
 const before=await doc(page),panel=page.getByRole('region',{name:'Split to fit the bed',exact:true});
 await palette(page,'Split to fit the bed');await expect(panel).toContainText('in 2 pieces');
 await page.keyboard.press('Escape');await expect(panel).toBeHidden();expect(await doc(page)).toEqual(before);
 await palette(page,'Split to fit the bed');await expect(panel).toContainText('in 2 pieces');
 await expect(panel.getByLabel('Bed X',{exact:true})).toBeFocused();
 await page.keyboard.press('Enter');await expect(panel).toBeHidden();await ready(page);
 expect((await doc(page)).roots.length).toBeGreaterThan(2);
});

test('the export dialog offers a first-layer bevel for STL and 3MF',async({page},info)=>{
 const touch=!!info.project.use.hasTouch,press=(l:any)=>touch?l.tap():l.click();
 await openModel(page,s=>{s.add({kind:'box',size:[20,20,20]},{name:'Cube'});});
 await press(page.getByLabel('File menu',{exact:true}));await press(page.getByRole('button',{name:'Export…',exact:true}));
 const dialog=page.getByRole('dialog',{name:'Export model',exact:true}),check=dialog.getByLabel('Bevel the first layer',{exact:true}),size=dialog.getByLabel('First-layer bevel (mm)',{exact:true});
 await expect(check).toBeVisible();await expect(size).toBeDisabled();
 expect((await dialog.locator('.export-bevel').boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await press(check);await expect(size).toBeEnabled();await expect(size).toHaveValue('0.4');
 await shot(page,'bevel-1-export');
 await dialog.getByLabel('Export format',{exact:true}).selectOption('obj');await expect(check).toBeHidden();
 await dialog.getByLabel('Export format',{exact:true}).selectOption('3mf');await expect(check).toBeVisible();
 const pending=page.waitForEvent('download');await press(dialog.getByRole('button',{name:'Export',exact:true}));
 expect((await pending).suggestedFilename()).toMatch(/\.3mf$/);
});
