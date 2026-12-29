// SPDX-License-Identifier: BSD-3-Clause
import {expect,test} from '@playwright/test';
import {addBlock,modelling,openModel,ready} from './modelling-helpers.js';
import {reveal} from './panels.js';

test('offset and pull makes a retained recess with one Undo step',async({page},info)=>{
 test.setTimeout(240_000);
 await openModel(page,session=>addBlock(session,[40,30,10]));
 const m=modelling(page,info),tool=page.getByRole('region',{name:'Offset and pull',exact:true});
 await m.run('select "Block"',/Select 1 object/);
 await m.press(page.locator('summary[aria-label="Edit menu"]'));
 await m.press(page.getByRole('button',{name:'Offset and pull',exact:true}));
 await expect(tool).toContainText('Tap a flat face to offset and pull.',{timeout:120_000});

 // Use the face list to nominate Top on both mouse and touch.
 const more=tool.locator('summary',{hasText:'More'});
 await m.press(more);
 const top=tool.locator('.tool-panel-list label').filter({hasText:/^\s*Top$/});
 if(m.touch)expect((await top.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await m.press(top);
 await expect(top.getByRole('checkbox')).toBeChecked();
 await m.press(more);

 const offset=tool.getByRole('textbox',{name:'Boundary offset (mm)',exact:true});
 const distance=tool.getByRole('textbox',{name:'Pull distance',exact:true});
 const apply=tool.getByRole('button',{name:'Apply',exact:true});
 if(m.touch){
  expect((await offset.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect((await apply.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 }
 await offset.fill('-3');await offset.press('Enter');
 await distance.fill('-4');await distance.press('Enter');
 await expect(tool).toHaveAttribute('data-phase','exact',{timeout:120_000});
 await m.press(apply);
 await expect(tool).toBeHidden({timeout:120_000});
 await ready(page);
 const volume=async()=>Number(/volume ([\d.]+) mm³/.exec(await m.run('measure exact all',/volume/))?.[1]);
 const area=(40-6)*(30-6),initial=40*30*10;
 expect(await volume()).toBeCloseTo(initial-area*4,3);

 // Reopen the retained step and turn the same boundary into a boss.
 const edit=page.getByRole('button',{name:'Change offset and pull',exact:true});
 await reveal(page,edit,'Properties');
 await m.press(edit);
 await expect(offset).toHaveValue('-3');
 await expect(distance).toHaveValue('-4');
 await distance.fill('2');await distance.press('Enter');
 await expect(tool).toHaveAttribute('data-phase','exact',{timeout:120_000});
 await m.press(apply);
 await expect(tool).toBeHidden({timeout:120_000});
 await ready(page);
 expect(await volume()).toBeCloseTo(initial+area*2,3);

 const undo=page.getByRole('button',{name:'Undo',exact:true});
 await m.press(undo);await ready(page);
 expect(await volume()).toBeCloseTo(initial-area*4,3);
 await m.press(undo);await ready(page);
 expect(await volume()).toBeCloseTo(initial,3);
});
