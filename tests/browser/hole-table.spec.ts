// SPDX-License-Identifier: BSD-3-Clause
// The hole table on a drawing sheet (P49): ticked in the dialog, labels in the views, a page with the holes, saved with the sheet.
import {expect,test} from '@playwright/test';
import type {CadSession} from '@brickwright/cad-core';
import {modelling,openModel,ready} from './modelling-helpers.js';

function plate(session:CadSession){
 const at=(position:[number,number,number])=>({transform:{position,rotation:[0,0,0] as [number,number,number],scale:[1,1,1] as [number,number,number]}}),drill=(radius:number,x:number,y:number,z:number)=>session.add({kind:'cylinder',radius,height:30,segments:48},at([x,y,z]));
 session.combine('subtract',[session.add({kind:'box',size:[60,40,10]},at([0,0,5])),drill(3,-20,10,5),drill(3,20,10,5),drill(2,0,0,5),drill(5,0,0,22),drill(4,0,-12,21)]);
}
test('tick the hole table: labels in the view, a page with every hole, saved with the sheet',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,plate);const m=modelling(page,info);
 await m.run('drawing new assembly title Plate',/Plate|sheet/i);
 const open=page.getByRole('button',{name:'Drawing: Plate',exact:true});
 const show=async()=>{if(!await open.isVisible())await m.press(page.getByRole('button',{name:'Objects',exact:true}));await m.press(open);};
 await show();
 const dialog=page.getByRole('dialog',{name:'Drawing sheet',exact:true}),box=dialog.getByRole('checkbox',{name:'Hole table'}),preview=dialog.getByRole('img',{name:'Drawing preview'}),pages=dialog.getByRole('combobox',{name:'Preview page'});
 await expect(box).not.toBeChecked({timeout:60_000});await box.check();
 await expect(pages.locator('option',{hasText:'Hole table 1 of 1'})).toHaveCount(1,{timeout:120_000});
 for(const label of ['A1','B1','B2','C1'])await expect(preview.getByText(label,{exact:true})).toHaveCount(1);
 await page.screenshot({path:info.outputPath('views.png')});
 await pages.selectOption({label:'Hole table 1 of 1'});
 await expect(preview).toContainText('Ø4 · through · counterbore Ø10 × 3');await expect(preview).toContainText('Ø8 · 4 deep');await expect(preview).toContainText('Ø6 · through');
 await page.screenshot({path:info.outputPath('table.png')});
 await m.press(dialog.getByRole('button',{name:/^Save/}).first());await expect(dialog).toBeHidden({timeout:60_000});await ready(page);
 await show();await expect(box).toBeChecked({timeout:60_000});
});
