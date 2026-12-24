// SPDX-License-Identifier: BSD-3-Clause
// The UNO case in the editor: open its project, change one design parameter that drives both parts and the
// board, undo it, save, and reopen the saved file.
import {test,expect} from '@playwright/test';
import {toolbarButton} from './ui.js';
import type {Locator} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {appendPortableRevision} from '@brickwright/cad-history';
import {createCadSession,parseEditCommand} from '@brickwright/cad-core';

test('open the case, change the board fit, undo, save and reopen',async({page},info)=>{
 test.setTimeout(240_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 const session=createCadSession();
 for(const name of ['base','lid'])session.addCode({version:1,language:'brickwright-cad-script',source:await readFile(`examples/uno-r3-brick-case/${name}.cadcode`,'utf8'),parameters:{}},name,{position:[0,name==='lid'?90:0,0]});
 for(const line of ['board_fit 0.35 mm','drive "base" board_fit board_fit','drive "lid" board_fit board_fit'])parseEditCommand(session,'param',line).run(session);
 const file=Buffer.from(await appendPortableRevision(undefined,session.state.document,'UNO case'));
 await page.goto('/');const root=page.locator('#cad-root');await expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});
 const open=async(buffer:Buffer)=>{const chooser=page.waitForEvent('filechooser');await press(page.getByRole('button',{name:'Open project',exact:true}));await (await chooser).setFiles({name:'uno.bcad',mimeType:'application/octet-stream',buffer});};
 await open(file);await expect(page.getByTestId('object-name')).toHaveCount(2,{timeout:120_000});
 const stats=page.locator('.status .stats');await expect(stats).toContainText('2 bodies',{timeout:120_000});const before=await stats.textContent();

 await toolbarButton(page,'Command palette');const palette=page.getByRole('dialog',{name:'Command palette'});
 await palette.getByRole('combobox',{name:'Search CAD commands'}).fill('Parameters');await press(palette.getByRole('option',{name:'Parameters',exact:true}));
 const dialog=page.getByRole('dialog',{name:'Model parameters'});await expect(dialog.getByRole('combobox',{name:'Driven property'}).first()).toHaveValue('code:board_fit');
 await dialog.getByRole('textbox',{name:'Parameter expression'}).fill('0.6');await press(dialog.getByRole('button',{name:'Apply parameters'}));
 await expect(dialog.getByRole('status',{name:'Parameter status'})).toContainText('Parameters applied');await press(dialog.getByRole('button',{name:'Close parameters'}));
 await expect(stats).not.toHaveText(before!,{timeout:120_000});
 await press(page.getByRole('button',{name:'Undo',exact:true}));await expect(stats).toHaveText(before!,{timeout:120_000});
 await press(page.getByRole('button',{name:'Redo',exact:true}));await expect(stats).not.toHaveText(before!,{timeout:120_000});const changed=await stats.textContent();

 const download=page.waitForEvent('download');await press(page.getByRole('button',{name:'Save project file',exact:true}));const saved=await readFile((await (await download).path())!);
 await page.evaluate(()=>localStorage.clear());await page.reload();await expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});
 await open(saved);await expect(stats).toHaveText(changed!,{timeout:120_000});
});
