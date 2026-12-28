// SPDX-License-Identifier: BSD-3-Clause
// Arrange on build plate panel (P50): pack bodies across plates, verify 44 px touch targets, download centered plate 3MF, apply & single Undo on `chromium` and `ipad`.
import {expect,test} from '@playwright/test';
import type {CadSession} from '@brickwright/cad-core';
import {openModel,ready} from './modelling-helpers.js';

const doc=(page:any)=>page.evaluate(()=>JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')!));

async function openArrangePanel(page:any,press:(l:any)=>Promise<void>){
 const palBtn=page.getByRole('button',{name:'Command palette',exact:true});
 if(await palBtn.isVisible()){
  await press(palBtn);
 }else{
  await press(page.getByLabel('More tools',{exact:true}));
  await press(page.getByRole('button',{name:'Command palette',exact:true}));
 }
 await page.keyboard.type('Arrange on build plate');
 await page.keyboard.press('Enter');
}

function threeParts(session:CadSession){
 session.add({kind:'box',size:[45,35,12]},{name:'PartA',transform:{position:[0,0,26],rotation:[0,0,0],scale:[1,1,1]}});
 session.add({kind:'box',size:[45,35,18]},{name:'PartB',transform:{position:[5,5,40],rotation:[0,0,0],scale:[1,1,1]}});
 session.add({kind:'box',size:[45,35,10]},{name:'PartC',transform:{position:[-5,-5,55],rotation:[0,0,0],scale:[1,1,1]}});
}

test('arranges multiple bodies across build plates, exports centered plate 3MF, and undoes in one step',async({page},info)=>{
 test.setTimeout(180_000);
 const touch=!!info.project.use.hasTouch,press=(l:any)=>touch?l.tap():l.click();
 await openModel(page,threeParts);
 const before=await doc(page);
 const posOf=(saved:any,name:string)=>{const id=saved.roots.find((r:string)=>saved.nodes[r].name===name);return saved.nodes[id].transform.position as [number,number,number];};
 expect(posOf(before,'PartA')[2]).toBe(26);

 await openArrangePanel(page,press);
 const panel=page.getByRole('region',{name:'Arrange on build plate',exact:true});
 await expect(panel).toBeVisible({timeout:30_000});
 await expect(panel).toContainText(/Arranged 3 bodies on 1 build plate/);
 await expect(page.locator('canvas[data-tool-preview=true]')).toHaveCount(1);

 // Shrink bed to 84 x 84 mm (76 x 76 usable) so 2 parts fit on plate 1 and 1 spills onto plate 2.
 const bedX=panel.getByLabel('Bed X',{exact:true});
 const bedY=panel.getByLabel('Bed Y',{exact:true});
 await bedX.fill('84');await bedY.fill('84');
 await expect(panel).toContainText(/Arranged 3 bodies on 2 build plates/);

 // Verify 44 px minimum touch target height on action buttons.
 const exportPlate1=panel.getByRole('button',{name:'Export plate 1 (.3mf)'});
 const applyBtn=panel.getByRole('button',{name:'Apply',exact:true});
 await expect(exportPlate1).toBeVisible();
 expect((await exportPlate1.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 expect((await applyBtn.boundingBox())!.height).toBeGreaterThanOrEqual(44);

 // Download plate 1 centered 3MF directly from the panel.
 const [download]=await Promise.all([page.waitForEvent('download'),press(exportPlate1)]);
 expect(download.suggestedFilename()).toMatch(/-plate-1\.3mf$/);
 await expect(panel).toContainText(/Exported plate 1 \(\.3mf\)/);

 // Apply arrangement and verify all 3 parts drop onto Z = 0, then single Undo restores original floating positions.
 await page.screenshot({path:info.outputPath('arrange-bed.png')});
 await press(applyBtn);await expect(panel).toBeHidden({timeout:30_000});await ready(page);
 const afterApply=await doc(page);
 expect(posOf(afterApply,'PartA')[2]).toBeCloseTo(6,3);
 expect(posOf(afterApply,'PartB')[2]).toBeCloseTo(9,3);
 expect(posOf(afterApply,'PartC')[2]).toBeCloseTo(5,3);

 await press(page.getByRole('button',{name:'Undo',exact:true}));await ready(page);
 const afterUndo=await doc(page);
 expect(posOf(afterUndo,'PartA')[2]).toBeCloseTo(26,3);
 expect(posOf(afterUndo,'PartB')[2]).toBeCloseTo(40,3);
 expect(posOf(afterUndo,'PartC')[2]).toBeCloseTo(55,3);
});
