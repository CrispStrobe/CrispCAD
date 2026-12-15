// SPDX-License-Identifier: BSD-3-Clause
// Sheet metal, complete (P12c): the cut-out tool, and flanges that lie on each other in the flat marked red on the
// bent part, in the tool and with the flat pattern open. By mouse on `chromium` and by finger on `ipad`.
import {expect,test} from '@playwright/test';
import type {Page} from '@playwright/test';
import {modelling,openModel,ready} from './modelling-helpers.js';
import {reveal} from './panels.js';

const panelOf=(page:Page,name:string)=>page.getByRole('region',{name,exact:true});
const exact=(panel:ReturnType<typeof panelOf>)=>expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});
const RED='#e0483f';
async function menu(page:Page,m:ReturnType<typeof modelling>,label:string){
 // The menu may still be open from the last command: pressing its summary would close it.
 const summary=page.locator('summary[aria-label="Edit menu"]');
 if(!await summary.evaluate(node=>(node.parentElement as HTMLDetailsElement).open))await m.press(summary);
 // A menu item, not a body of that name in the Objects tree.
 await m.press(page.locator(`details[open] button[data-command][aria-label="${label}"]`).last());
}
async function apply(page:Page,m:ReturnType<typeof modelling>,panel:ReturnType<typeof panelOf>){const button=panel.getByRole('button',{name:'Apply'});await button.scrollIntoViewIfNeeded();await m.press(button);await expect(panel).toBeHidden({timeout:90_000});await ready(page);}

test('cut a hole with the cut-out tool, then change it to a rectangle',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,()=>{});const m=modelling(page,info);
 await m.run('sheetmetal plate 100x60x2 --radius 2',/Sheet/);await ready(page);
 await m.goInside();
 // The flat side in the middle was tapped: the bar offers Cut-out for it.
 await m.press(m.bar.getByRole('button',{name:'Cut-out',exact:true}));
 const panel=panelOf(page,'Cut-out');await exact(panel);
 await expect(panel.getByRole('combobox',{name:'Shape'})).toHaveValue('circle');
 const x=panel.getByRole('textbox',{name:'X on the sheet (mm)'});await x.fill('20');await x.press('Tab');await exact(panel);
 await m.canvas.focus();await page.keyboard.type('12');await page.keyboard.press('Enter');await exact(panel);
 await expect(page.getByRole('slider',{name:'Diameter'})).toHaveAttribute('aria-valuenow','12');
 await page.screenshot({path:info.outputPath('1-cut-out.png')});
 await apply(page,m,panel);
 expect(await m.volume('Cut-out')).toBeCloseTo(12000-Math.PI*36*2,2);
 // From the inspector: the same tool with its values; as a rectangle 10 × 6.
 await m.press(page.getByRole('button',{name:'Change cut-out'}));await exact(panel);
 await expect(panel.getByRole('textbox',{name:'X on the sheet (mm)'})).toHaveValue('20');
 await panel.getByRole('combobox',{name:'Shape'}).selectOption('rectangle');await exact(panel);
 // The tool opens again with Width as its value; the place stays.
 await expect(page.getByRole('slider',{name:'Width'})).toBeVisible();await expect(panel.getByRole('textbox',{name:'X on the sheet (mm)'})).toHaveValue('20');
 const height=panel.getByRole('textbox',{name:'Height'});await height.fill('6');await height.press('Tab');await exact(panel);
 const width=panel.getByRole('textbox',{name:'Width',exact:true});await width.fill('10');await width.press('Enter');await exact(panel);
 await page.screenshot({path:info.outputPath('2-rectangle.png')});
 await apply(page,m,panel);
 expect(await m.volume('Cut-out')).toBeCloseTo(12000-120,2);
});

test('flanges that lie on each other in the flat are red on the bent part',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,session=>{session.addSketch({kind:'outline',id:'u',points:[[0,0],[100,0],[100,60],[70,60],[70,24],[76,24],[76,18],[24,18],[24,24],[30,24],[30,60],[0,60]]} as never,{name:'U'});});
 const m=modelling(page,info);await m.run('sheetmetal plate 2 --sketch U --radius 3',/Sheet/);await ready(page);
 await m.goInside();await menu(page,m,'Flange');
 const panel=panelOf(page,'Flange');await expect(panel.getByRole('button',{name:'Apply'})).toBeVisible({timeout:60_000});
 // The two inner edges of the arms, 36 mm each, face each other. A finger may have chosen an edge when going in: off with it.
 const more=panel.locator('details.tool-panel-more');await m.press(more.locator('summary'));
 for(const box of await panel.locator('.tool-panel-list input:checked').all()){await box.scrollIntoViewIfNeeded();await m.press(box);}
 await expect(panel).toContainText('Tap the edges of the sheet',{timeout:60_000});
 for(const which of [0,1]){const box=panel.getByRole('checkbox',{name:/upper edge, 36 mm$/}).nth(which);await box.scrollIntoViewIfNeeded();await m.press(box);}
 await m.canvas.focus();await page.keyboard.type('30');await page.keyboard.press('Enter');await exact(panel);
 await expect(panel).toHaveAttribute('data-warning','');await expect(panel.getByRole('status')).toContainText('lie on each other in the flat');
 await expect(m.canvas).toHaveAttribute('data-finding-colour',RED);
 await page.screenshot({path:info.outputPath('1-overlap-in-tool.png')});
 await apply(page,m,panel);
 await menu(page,m,'Flat pattern');const flat=panelOf(page,'Flat pattern');
 await expect(flat).toHaveAttribute('data-state','ready',{timeout:60_000});
 await expect(flat.getByRole('alert')).toContainText('lie on each other in the flat');
 await expect(m.canvas).toHaveAttribute('data-finding-colour',RED);expect(Number(await m.canvas.getAttribute('data-finding'))).toBeGreaterThan(0);
 await expect(flat.getByRole('button',{name:'For cutting (DXF)'})).toBeDisabled();
 await page.screenshot({path:info.outputPath('2-overlap-flat.png')});
 // Undo: nothing overlaps, nothing is red.
 await m.press(page.getByRole('button',{name:'Undo',exact:true}));await ready(page);
 await expect(flat.getByRole('alert')).toBeHidden({timeout:60_000});await expect(m.canvas).not.toHaveAttribute('data-finding-colour',RED);
});

test('a hem on an edge with the tool, then rolled instead',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,()=>{});const m=modelling(page,info);
 await m.run('sheetmetal plate 100x60x2 --radius 2',/Sheet/);await ready(page);
 await m.goInside();await menu(page,m,'Hem');
 let panel=panelOf(page,'Hem');await expect(panel).toContainText('Tap the edges of the sheet that get a hem',{timeout:60_000});
 const more=panel.locator('details.tool-panel-more');await m.press(more.locator('summary'));
 const box=panel.getByRole('checkbox',{name:'Back, upper edge, 100 mm'});await box.scrollIntoViewIfNeeded();await m.press(box);
 await exact(panel);await expect(page.getByRole('slider',{name:'Length'})).toHaveAttribute('aria-valuenow','10');
 await expect(panel.getByRole('textbox',{name:'Gap'})).toHaveValue('1');
 await page.screenshot({path:info.outputPath('1-single-hem.png')});
 await apply(page,m,panel);
 // The reference value: 100 × 60 × 2, radius 2, K 0.44, single hem, gap 1, length 10.
 expect(await m.volume('Hem')).toBeCloseTo(13942.478,2);
 await m.press(page.getByRole('button',{name:'Change hem'}));panel=panelOf(page,'Hem');await exact(panel);
 await m.press(panel.getByRole('group',{name:'Kind of hem'}).getByRole('button',{name:'Rolled'}));
 panel=panelOf(page,'Hem');await expect(page.getByRole('slider',{name:'Inside radius'})).toBeVisible({timeout:60_000});
 const angle=panel.getByRole('textbox',{name:'Angle'});await angle.fill('180');await angle.press('Tab');
 await m.canvas.focus();await page.keyboard.type('3');await page.keyboard.press('Enter');await exact(panel);
 await page.screenshot({path:info.outputPath('2-rolled-hem.png')});
 await apply(page,m,panel);
 expect(await m.volume('Hem')).toBeCloseTo(13513.274,2);
});

test('a flange over part of an edge, from the Flange tool',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,()=>{});const m=modelling(page,info);
 await m.run('sheetmetal plate 100x60x2 --radius 2',/Sheet/);await ready(page);
 await m.goInside();await menu(page,m,'Flange');
 const panel=panelOf(page,'Flange');await expect(panel.getByRole('button',{name:'Apply'})).toBeVisible({timeout:60_000});
 const more=panel.locator('details.tool-panel-more');await m.press(more.locator('summary'));
 for(const box of await panel.locator('.tool-panel-list input:checked').all()){await box.scrollIntoViewIfNeeded();await m.press(box);}
 const box=panel.getByRole('checkbox',{name:'Back, upper edge, 100 mm'});await box.scrollIntoViewIfNeeded();await m.press(box);await exact(panel);
 for(const name of ['Free at the start (mm)','Free at the end (mm)']){const field=panel.getByRole('textbox',{name});await field.scrollIntoViewIfNeeded();await field.fill('30');await field.press('Tab');}
 await panel.getByRole('combobox',{name:'Relief beside the bend'}).selectOption('round');
 await exact(panel);await expect(page.getByRole('slider',{name:'Length'})).toHaveAttribute('aria-valuenow','20');
 await page.screenshot({path:info.outputPath('1-partial-flange.png')});
 await apply(page,m,panel);
 // 40 of the 100 mm bent; a notch 44 × 4 mm with round reliefs 2 mm wide and deep.
 expect(await m.volume('Flange')).toBeCloseTo(2*(6000-44*4-2*(2+Math.PI/2))+40*2*(16+Math.PI/2*3),2);
});

test('a corner relief from the Flange tool, the checked bend order, and the bend table on a drawing sheet',async({page},info)=>{
 test.setTimeout(600_000);
 await openModel(page,()=>{});const m=modelling(page,info);
 await m.run('sheetmetal plate 100x60x2 --radius 2',/Sheet/);await ready(page);
 async function flange(edge:string,more?:(panel:ReturnType<typeof panelOf>)=>Promise<void>){
  // The body is selected (first time: going in selects it); the menu opens the tool on it.
  if(!await m.canvas.getAttribute('data-selected'))await m.goInside();
  const panel=panelOf(page,'Flange');
  for(let attempt=0;attempt<4&&!await panel.isVisible();attempt++){await menu(page,m,'Flange');await panel.waitFor({timeout:15_000}).catch(()=>{});}
  await expect(panel.getByRole('button',{name:'Apply'})).toBeVisible({timeout:60_000});
  const details=panel.locator('details.tool-panel-more');if(await details.getAttribute('open')===null)await m.press(details.locator('summary'));
  for(const box of await panel.locator('.tool-panel-list input:checked').all()){await box.scrollIntoViewIfNeeded();await m.press(box);}
  const box=panel.getByRole('checkbox',{name:edge});await box.scrollIntoViewIfNeeded();await m.press(box);await exact(panel);
  await more?.(panel);return panel;
 }
 await apply(page,m,await flange('Right, upper edge, 60 mm'));
 // The second flange meets the first at the corner: a rectangular relief 3 mm from where the bend lines meet.
 const panel=await flange('Back, upper edge, 96 mm',async panel=>{
  await panel.getByRole('combobox',{name:'Corner relief',exact:true}).selectOption('rectangular');
  const size=panel.getByRole('textbox',{name:'Corner relief size (mm)'});await size.scrollIntoViewIfNeeded();await size.fill('3');await size.press('Tab');await exact(panel);
 });
 await page.screenshot({path:info.outputPath('1-corner-relief.png')});
 await apply(page,m,panel);
 const per=2*(20-4+Math.PI/2*3);
 // Both flanges are called Flange: the selected body is measured.
 const measured=Number(/volume ([\d.]+) mm³/.exec(await m.run('measure exact',/volume/))?.[1]);
 expect(measured).toBeCloseTo(2*96*56+(56+96)*per-(18+2*3*Math.PI/2*3*2),1);
 // The flat pattern: the order was checked, so it has steps.
 await menu(page,m,'Flat pattern');const flat=panelOf(page,'Flat pattern');await expect(flat).toHaveAttribute('data-state','ready',{timeout:60_000});
 await expect(flat.getByRole('columnheader',{name:'Step'})).toBeVisible();await expect(flat.locator('.flat-pattern-order')).toContainText('Bend order, checked: 1, 2');
 await page.screenshot({path:info.outputPath('2-flat-steps.png')});
 await m.press(flat.getByRole('button',{name:'Close flat pattern'}));
 // The bend table on an assembly sheet, a page after the views.
 await m.run('drawing new assembly title Bends bend-table on',/Bends|sheet/i);
 const open=page.getByRole('button',{name:'Drawing: Bends',exact:true});await reveal(page,open,'Objects');await m.press(open);
 const dialog=page.getByRole('dialog',{name:'Drawing sheet',exact:true});
 await expect(dialog.getByRole('checkbox',{name:'Bend table'})).toBeChecked({timeout:60_000});
 const pages=dialog.getByRole('combobox',{name:'Preview page'});await expect(pages.locator('option',{hasText:'Bend table 1 of 1'})).toHaveCount(1,{timeout:180_000});
 await pages.selectOption({label:'Bend table 1 of 1'});
 const preview=dialog.getByRole('img',{name:'Drawing preview'});await expect(preview).toContainText('Bend order, checked: 1, 2',{timeout:60_000});
 await page.screenshot({path:info.outputPath('3-bend-table.png')});
});
