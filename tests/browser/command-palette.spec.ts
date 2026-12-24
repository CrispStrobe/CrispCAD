// SPDX-License-Identifier: BSD-3-Clause
import {expect,test} from '@playwright/test';
import {toolbarButton} from './ui.js';

test('search, navigate and execute CAD commands with selection-aware results',async({page,hasTouch})=>{
 const press=(control:ReturnType<typeof page.getByRole>)=>hasTouch?control.tap():control.click();
 await page.goto('/');
 await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
 const button=page.getByRole('button',{name:'Command palette',exact:true});
 const dialog=page.getByRole('dialog',{name:'Command palette'});
 const search=dialog.getByRole('combobox',{name:'Search CAD commands'});
 await toolbarButton(page,'Command palette');
 await expect(search).toBeFocused();
 await search.fill('bolt circle');
 await expect(dialog.getByRole('status')).toHaveText('No available commands match');
 await search.fill('shaft');
 await expect(dialog.getByRole('option')).toHaveText('Revolve');
 await page.keyboard.press('Enter');
 const revolution=page.getByRole('dialog',{name:'Sketch and revolution'});
 await expect(revolution).toBeVisible();
 await revolution.getByLabel('Sketch width (mm)').fill('8');
 await press(revolution.getByRole('button',{name:'Create revolution'}));
 await expect(revolution).toBeHidden();
 await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');

 // On narrow screens the button is in the … menu, closed by now.
 const opener=await button.isVisible()?button:page.getByTestId('cad-canvas');await opener.focus();
 await page.keyboard.press('Control+Shift+P');
 await expect(search).toBeFocused();
 await search.fill('bolt circle');
 const pattern=dialog.getByRole('option',{name:'Pattern body'});
 await expect(pattern).toBeVisible();
 await press(pattern);
 await expect(page.getByRole('region',{name:'Pattern body',exact:true})).toBeVisible();
 await press(page.getByRole('region',{name:'Pattern body',exact:true}).getByRole('button',{name:'Cancel',exact:true}));

 await toolbarButton(page,'Command palette');
 await search.fill('view');
 const options=dialog.getByRole('option');
 for(const name of ['Top view','Front view','Right view','Back view','Left view','Bottom view'])await expect(dialog.getByRole('option',{name,exact:true})).toBeVisible();
 await page.keyboard.press('ArrowDown');
 await expect(options.nth(1)).toHaveAttribute('aria-selected','true');
 await page.keyboard.press('Enter');
 await expect(dialog).toBeHidden();

 await toolbarButton(page,'Command palette');
 await page.keyboard.press('Escape');
 await expect(dialog).toBeHidden();
 await expect(await button.isVisible()?button:page.getByTestId('cad-canvas')).toBeFocused();
 await page.keyboard.press('Control+k');
 await expect(page.getByLabel('Search shapes',{exact:true})).toBeFocused();
});

test('find localized CAD commands by German task names',async({page,hasTouch})=>{
 const press=(control:ReturnType<typeof page.getByRole>)=>hasTouch?control.tap():control.click();
 await page.addInitScript(()=>localStorage.setItem('brickwright-cad:locale','de'));
 await page.goto('/');
 await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
 await toolbarButton(page,'Befehlspalette','Weitere Werkzeuge');
 const dialog=page.getByRole('dialog',{name:'Befehlspalette'});
 await dialog.getByRole('combobox',{name:'CAD-Befehle suchen'}).fill('welle');
 await press(dialog.getByRole('option',{name:'Drehen',exact:true}));
 await expect(page.getByRole('dialog',{name:'Skizze und Drehkörper'})).toBeVisible();
});

test('find commands by their terminal aliases',async({page,hasTouch})=>{
 const press=(control:ReturnType<typeof page.getByRole>)=>hasTouch?control.tap():control.click();
 await page.goto('/');
 await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
 const button=page.getByRole('button',{name:'Command palette',exact:true});
 const dialog=page.getByRole('dialog',{name:'Command palette'});
 const search=dialog.getByRole('combobox',{name:'Search CAD commands'});
 await toolbarButton(page,'Command palette');
 await search.fill('zoom');
 await expect(dialog.getByRole('option')).toHaveText(['Fit']);
 await search.fill('dup');
 await expect(dialog.getByRole('status')).toHaveText('No available commands match');
 await press(dialog.getByRole('button',{name:'Close command palette'}));
 await expect(dialog).toBeHidden();
 await page.getByRole('button',{name:'Terminal',exact:true}).click();
 const input=page.getByRole('region',{name:'CAD terminal',exact:true}).getByRole('combobox',{name:'CAD command'});
 await input.fill('box 10,10,10 0,0,5');await input.press('Enter');
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')!).roots.length)).toBe(1);
 await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
 await toolbarButton(page,'Command palette');
 await search.fill('erase');
 await expect(dialog.getByRole('option')).toHaveText(['Delete']);
 await page.keyboard.press('Enter');
 await expect(dialog).toBeHidden();
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')!).roots.length)).toBe(0);
});

test('find tools by the names other apps use, with the name shown (P22)',async({page,hasTouch},info)=>{
 const press=(control:ReturnType<typeof page.getByRole>)=>hasTouch?control.tap():control.click();
 await page.goto('/');
 await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
 await toolbarButton(page,'Command palette');
 const dialog=page.getByRole('dialog',{name:'Command palette'}),search=dialog.getByRole('combobox',{name:'Search CAD commands'}),options=dialog.getByRole('option');
 await search.fill('push/pull');
 await expect(options.first()).toHaveText('Sketch & extrude · push/pull');
 await page.screenshot({path:info.outputPath(`palette-push-pull-${info.project.name}.png`)});
 // Fusion's word in German too.
 await search.fill('Drücken/Ziehen');
 await expect(options.first()).toHaveText('Sketch & extrude · Drücken/Ziehen');
 await search.fill('hole tool');
 await expect(options.first()).toHaveText('Standard hole · hole tool');
 await press(options.first());
 await expect(dialog).toBeHidden();
});
