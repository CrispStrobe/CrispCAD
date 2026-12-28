// SPDX-License-Identifier: BSD-3-Clause
// P28: the Printer panel (its own place beside Parameters since 2026-12-15). A stud names the fit "Brick stud". Adding the
// measured A1 printer gives it 4.9 mm; a test piece is inserted from the shape library ("Test pieces"), the size that fits best
// is picked in the fit's row, and the stud follows; Undo goes back. Run on `chromium` and `ipad`.
import {expect,test} from '@playwright/test';
import type {Locator} from '@playwright/test';
import {createCadSession,serializeDocument} from '@brickwright/cad-core';

const STORAGE='brickwright-cad:standalone:v1';
function seed(){
 const s=createCadSession();
 s.addCode({version:1,language:'brickwright-cad-script',parameters:{},source:'param d: mm = 4.9 fit "Brick stud";\nreturn cylinder(d / 2, 10, 64);'},'Stud');
 return serializeDocument(s.state.document);
}

test('printer: add a printer, insert a test piece from the shape library, pick the best size; the stud follows',async({page},info)=>{
 test.setTimeout(240_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 await page.addInitScript(([key,value])=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem(key,value);sessionStorage.setItem('seeded','1');}},[STORAGE,seed()] as const);
 await page.goto('/');
 const root=page.locator('#cad-root'),ready=()=>expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});await ready();
 // Printer sits under the More tools (…) overflow menu, not a part of Properties.
 await expect(page.getByRole('combobox',{name:'Printer profile'})).toHaveCount(0);
 await press(page.getByLabel('More tools',{exact:true}));
 const printer=page.getByRole('button',{name:'Printer',exact:true});
 await press(printer);
 const panel=page.getByRole('dialog',{name:'Printer'});
 await expect(panel).toBeVisible();
 const stud=panel.locator('tr[data-fit="brick-stud"]'),unmeasured=stud.getByRole('img',{name:'Not measured yet'});
 // No printer yet: the script's own 4.9 mm builds; the table shows the start value with a hollow dot, no "assumed" or "peg".
 await expect(stud).toContainText('4.8 mm');await expect(unmeasured).toBeVisible();
 await expect(panel).not.toContainText(/assumed|\bpeg\b|\bhole\b/);
 await expect(page.getByText(/1 body · .* · 188\.\d mm³/)).toBeVisible();

 await press(panel.getByRole('button',{name:'Add printer'}));
 await panel.getByLabel('Name',{exact:true}).fill('My A1');
 await panel.getByLabel('Start from',{exact:true}).selectOption('bambu-a1-pla');
 await press(panel.getByRole('button',{name:'Add',exact:true}));
 await expect(panel.getByLabel('Printer profile',{exact:true})).toHaveValue(/.+/);
 await expect(stud).toContainText('4.9 mm');await expect(unmeasured).toHaveCount(0);
 await press(panel.getByRole('button',{name:'Close printer'}));await expect(panel).toBeHidden();

 // The test piece is a card of the shape library, made around the active profile's value.
 await press(page.getByRole('button',{name:'Shapes',exact:true}));
 const library=page.getByRole('dialog',{name:'Shape library',exact:true});
 await library.getByLabel('Search shapes',{exact:true}).fill('test piece');
 await expect(library.getByText(/^Test pieces · \d+$/)).toBeVisible();
 await press(library.getByRole('button',{name:'Add Brick stud'}));
 await expect(library).toBeHidden({timeout:60_000});
 await ready();
 await expect(page.getByText(/2 bodies · .* · \d[\d,]*\.\d mm³/)).toBeVisible();

 await press(page.getByLabel('More tools',{exact:true}));await press(printer);await expect(panel).toBeVisible();
 const best=panel.getByLabel('Best size: Brick stud');
 await expect(best.locator('option')).toHaveText(['–','4.7','4.8','4.9','5','5.1']);
 const box=(await best.boundingBox())!;expect(box.height).toBeGreaterThanOrEqual(touch?44:36);
 await page.screenshot({path:info.outputPath(`printer-panel-${info.project.name}.png`)});
 await best.selectOption('5');
 await expect(stud).toContainText('5 mm');await expect(stud).toHaveAttribute('data-state','measured');
 await ready();
 // Undo goes back to the profile's 4.9 mm.
 await press(panel.getByRole('button',{name:'Close printer'}));
 await press(page.getByRole('button',{name:'Undo',exact:true}).first());
 await press(page.getByLabel('More tools',{exact:true}));
 await press(printer);
 await expect(stud).toContainText('4.9 mm');
});

test('slicer: open Slice and print from More tools, slice a body, and preview layers',async({page},info)=>{
 test.setTimeout(180_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 await page.addInitScript(([key,value])=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem(key,value);sessionStorage.setItem('seeded','1');}},[STORAGE,seed()] as const);
 await page.goto('/');
 const root=page.locator('#cad-root'),ready=()=>expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});await ready();
 await press(page.getByLabel('More tools',{exact:true}));
 await press(page.getByRole('button',{name:'Slice and print',exact:true}));
 const dialog=page.getByRole('region',{name:'Slice and print'});
 await expect(dialog).toBeVisible();
 const sliceBtn=dialog.getByRole('button',{name:'Slice',exact:true});
 const box=(await sliceBtn.boundingBox())!;expect(box.height).toBeGreaterThanOrEqual(44);
 await press(sliceBtn);
 await expect(dialog).toContainText(/50 layers/,{timeout:60_000});
 await expect(dialog.getByRole('button',{name:'Download G-code',exact:true})).toBeEnabled();
 const slider=dialog.getByLabel('Preview layer',{exact:true});
 await expect(slider).toBeVisible();
 await slider.fill('25');
 await expect(dialog).toContainText('25 / 50');
 // Switch to the lazy MIT Kiri:Moto engine with gyroid infill and Bambu A1 preset.
 await dialog.getByLabel('Slicer engine',{exact:true}).selectOption('kiri');
 await dialog.getByLabel('Printer preset',{exact:true}).selectOption('bambu-a1');
 await dialog.getByLabel('Infill pattern',{exact:true}).selectOption('gyroid');
 await press(sliceBtn);
 await expect(dialog).toContainText(/\d+ layers · \d+\.\d g/,{timeout:60_000});
 await expect(dialog.getByRole('button',{name:'Download G-code',exact:true})).toBeEnabled();
 await press(dialog.getByRole('button',{name:'Close',exact:true}));
 await expect(dialog).toBeHidden();
});

test('slicer: a Bambu Lab printer gets only G-code made for it, and "started" is the printer\'s word',async({page},info)=>{
 test.setTimeout(180_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 await page.addInitScript(([key,value])=>{
  if(!sessionStorage.getItem('seeded')){localStorage.setItem(key,value);sessionStorage.setItem('seeded','1');}
  // Stands for the Mac app: the page asks it, it asks the printer.
  const w=window as unknown as {brickwrightDesktop:boolean;sent:Record<string,string>[];answer:{started:boolean;note:string}|string;webkit:unknown;serial:string};
  w.brickwrightDesktop=true;w.sent=[];w.serial='01P00A000000001';w.answer={started:false,note:''};
  w.webkit={messageHandlers:{cadHost:{postMessage:async(body:Record<string,string>)=>{
   if(body.action==='bambu-lan-serial'){if(w.serial==='off')throw new Error('No printer found at this address');return {serial:w.serial};}
   if(body.action!=='bambu-lan-print')return null;
   w.sent.push({...body,data:atob(body.data)});if(typeof w.answer==='string')throw new Error(w.answer);return {filename:body.name,...w.answer};}}}};
 },[STORAGE,seed()] as const);
 await page.goto('/');
 const root=page.locator('#cad-root');await expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});
 await press(page.getByLabel('More tools',{exact:true}));
 await press(page.getByRole('button',{name:'Slice and print',exact:true}));
 const dialog=page.getByRole('region',{name:'Slice and print'}),status=dialog.locator('.slicer-status'),slice=dialog.getByRole('button',{name:'Slice',exact:true}),send=dialog.getByRole('button',{name:'Send G-code to printer',exact:true});
 const sent=()=>page.evaluate(()=>(window as unknown as {sent:Record<string,string>[]}).sent),answer=(value:unknown)=>page.evaluate(v=>{(window as unknown as {answer:unknown}).answer=v;},value);
 await press(dialog.getByText('Send to LAN printer',{exact:true}));
 await dialog.getByLabel('Printer server',{exact:true}).selectOption('bambu-lan');
 await dialog.getByLabel('Printer URL',{exact:true}).fill('192.168.1.50');
 await dialog.getByLabel('Printer API key',{exact:true}).fill('12345678');
 await press(slice);await expect(status).toContainText(/50 layers/,{timeout:60_000});
 await press(send);await expect(status).toHaveText('Slice for this printer first: Kiri:Moto with a Bambu Lab preset.');
 await dialog.getByLabel('Slicer engine',{exact:true}).selectOption('kiri');
 await dialog.getByLabel('Printer preset',{exact:true}).selectOption('bambu-a1');
 // Choosing the preset is not enough: the G-code at hand is still the old one.
 await press(send);await expect(status).toHaveText('Slice for this printer first: Kiri:Moto with a Bambu Lab preset.');
 await press(slice);await expect(status).toContainText(/\d+ layers · \d+\.\d g/,{timeout:60_000});
 const serial=dialog.getByLabel('Printer serial number',{exact:true});
 const own=(value:string)=>page.evaluate(v=>{(window as unknown as {serial:string}).serial=v;},value);
 // The printer says which model it is; nobody types a number.
 await expect(serial).toBeHidden();await press(send);await expect(status).toHaveText('This G-code is not for a Bambu Lab P1S.');
 await own('off');await press(send);await expect(status).toHaveText('No printer found at this address');
 expect(await sent()).toHaveLength(0);
 await own('03900A000000001');await press(send);await expect(status).toContainText(/^Uploaded .*\.gcode\.3mf to printer\.$/);
 const [first]=await sent();expect(first).toMatchObject({host:'192.168.1.50',accessCode:'12345678',serial:'03900A000000001',startPrint:'0'});expect(first.data).toMatch(/^PK[\s\S]*Metadata\/plate_1\.gcode/);
 await dialog.getByLabel('Start print immediately').check();
 await answer({started:false,note:'unconfirmed'});await press(send);await expect(status).toContainText('did not confirm the start');
 await answer({started:false,note:'not allowed'});await press(send);await expect(status).toContainText('did not start it (not allowed)');
 await answer({started:true,note:''});await press(send);await expect(status).toContainText('started print');
 await answer('The printer did not accept the access code (530 Login incorrect.)');await press(send);await expect(status).toHaveText('The printer did not accept the access code (530 Login incorrect.)');
 expect((await sent()).map(item=>item.startPrint)).toEqual(['0','1','1','1','1']);
 // One that names no number is asked for it, and only to start.
 await own('');await answer({started:true,note:''});await press(send);await expect(status).toHaveText('Enter the printer serial number to start the print');await expect(serial).toBeVisible();
 await serial.fill('03900A000000009');await press(send);await expect(status).toContainText('started print');expect((await sent()).at(-1)).toMatchObject({serial:'03900A000000009'});
});

test('slicer refuses a skirt-only job and leaves no downloadable preview',async({page,hasTouch})=>{
 const press=(target:Locator)=>hasTouch?target.tap():target.click();
 const session=createCadSession();
 session.add({kind:'box',size:[10,.4,4]},{name:'Thin upright sheet'});
 await page.addInitScript(([key,value])=>localStorage.setItem(key,value),[STORAGE,serializeDocument(session.state.document)] as const);
 await page.goto('/');
 await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:120_000});
 await press(page.getByLabel('More tools',{exact:true}));
 await press(page.getByRole('button',{name:'Slice and print',exact:true}));
 const dialog=page.getByRole('region',{name:'Slice and print'});
 await dialog.getByLabel('Slicer engine',{exact:true}).selectOption('builtin');
 await press(dialog.getByRole('button',{name:'Slice',exact:true}));
 await expect(dialog.locator('.slicer-status')).toContainText('No model toolpaths',{timeout:60_000});
 await expect(dialog.getByRole('button',{name:'Download G-code',exact:true})).toBeDisabled();
 await expect(dialog.getByLabel('Preview layer',{exact:true})).toBeHidden();
});
