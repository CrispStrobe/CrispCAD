// SPDX-License-Identifier: BSD-3-Clause
// P28: the Printer and fits panel. A stud names the fit "Brick stud". Adding the measured A1 printer gives it 4.9 mm; a test
// piece is added, the size that fits best is tapped, and the stud follows; Undo goes back. Run on `chromium` and `ipad`.
import {expect,test} from '@playwright/test';
import type {Locator} from '@playwright/test';
import {createCadSession,serializeDocument} from '@brickwright/cad-core';

const STORAGE='brickwright-cad:standalone:v1';
function seed(){
 const s=createCadSession();
 s.addCode({version:1,language:'brickwright-cad-script',parameters:{},source:'param d: mm = 4.9 fit "Brick stud";\nreturn cylinder(d / 2, 10, 64);'},'Stud');
 return serializeDocument(s.state.document);
}

test('printer and fits: add a printer, print a test piece, tap the best size; the stud follows',async({page},info)=>{
 test.setTimeout(240_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 await page.addInitScript(([key,value])=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem(key,value);sessionStorage.setItem('seeded','1');}},[STORAGE,seed()] as const);
 await page.goto('/');
 const root=page.locator('#cad-root'),ready=()=>expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});await ready();
 const panel=page.getByRole('region',{name:'Printer and fits'});
 if(!await panel.isVisible())await press(page.getByRole('button',{name:'Properties',exact:true}).last());
 await expect(panel).toBeVisible();
 const stud=panel.locator('li[data-fit="brick-stud"]');
 // No printer yet: the script's own 4.9 mm builds; the panel shows the assumed start value.
 await expect(stud).toContainText('Brick stud: 4.8 mm');await expect(stud).toContainText('assumed');
 await expect(page.getByText(/1 body · .* · 188\.\d mm³/)).toBeVisible();

 await press(panel.getByRole('button',{name:'Add printer'}));
 await panel.getByLabel('Name',{exact:true}).fill('My A1');
 await panel.getByLabel('Start from',{exact:true}).selectOption('bambu-a1-pla');
 await press(panel.getByRole('button',{name:'Add',exact:true}));
 await expect(panel.getByLabel('Printer profile')).toHaveValue(/.+/);
 await expect(stud).toContainText('Brick stud: 4.9 mm');await expect(stud).toContainText('measured 2026-12-14');

 await press(panel.getByRole('button',{name:'Print a test piece for Brick stud'}));
 await ready();
 const ask=panel.getByRole('group',{name:'Which one fits best: Brick stud'});
 await expect(ask).toBeVisible();
 for(const size of ['4.7 mm','4.8 mm','4.9 mm','5 mm','5.1 mm'])await expect(ask.getByRole('button',{name:`${size} fits best`})).toBeVisible();
 const box=(await ask.getByRole('button',{name:'5 mm fits best'}).boundingBox())!;expect(box.height).toBeGreaterThanOrEqual(touch?44:36);
 await page.screenshot({path:info.outputPath(`printer-test-piece-${info.project.name}.png`)});
 await press(ask.getByRole('button',{name:'5 mm fits best'}));
 await expect(ask).toBeHidden();
 await expect(stud).toContainText('Brick stud: 5 mm');await expect(stud).toContainText(/measured \d{4}-\d{2}-\d{2}/);
 await ready();
 await expect(page.getByText(/2 bodies · .* · \d[\d,]*\.\d mm³/)).toBeVisible();
 await panel.screenshot({path:info.outputPath(`printer-panel-${info.project.name}.png`)});
 // Undo goes back to the profile's 4.9 mm.
 await press(page.getByRole('button',{name:'Undo',exact:true}).first());
 await expect(stud).toContainText('Brick stud: 4.9 mm');
});
