// SPDX-License-Identifier: BSD-3-Clause
// Reported by the owner: a cube with a rounded top could not be bevelled at an upright edge, the edges could not be told
// apart, and the view stuttered while the tool was open.
import {expect,test} from '@playwright/test';
import {addBlock,modelling,openModel,ready} from './modelling-helpers.js';

test('edges carry their numbers, and an upright edge below a rounded top can be bevelled',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,session=>{addBlock(session,[40,40,40]);});
 const m=modelling(page,info);await m.press(page.getByTestId('object-name'));
 await m.run('fillet 3 "Block" --face +z',/Exact fillet/);await ready(page);
 const before=await m.volume('Fillet of Block');
 await m.goInside();
 // The upright edge at the front corner: the visible one that spans most of the picture from top to bottom.
 const seen=(await m.edges()).filter(edge=>edge.visible),upright=seen.sort((a,b)=>b.y-a.y);
 let panel=page.getByRole('region',{name:'Bevel edges'});
 await m.chooseEdges(upright[0]);await m.press(m.bar.getByRole('button',{name:'Bevel edges'}));
 await expect(panel).toBeVisible();
 await m.press(panel.getByText('More',{exact:true}));
 const numbers=page.locator('.edge-numbers span:visible');await expect(numbers.first()).toBeVisible();
 expect(await numbers.count()).toBeGreaterThanOrEqual(3);
 // The list, the chosen edges and the view use the same numbers.
 const list=panel.locator('.tool-panel-list label'),labels=await list.allTextContents(),straight=labels.flatMap((text,i)=>/straight, 37 mm/.test(text)?[i]:[]);
 expect(straight).toHaveLength(4);
 for(const box of await list.locator('input:checked').all())await box.uncheck();
 const chips=panel.getByRole('group',{name:'Chosen edges'});await expect(chips).toBeHidden();
 for(const i of straight)await list.nth(i).locator('input').check();
 await expect(chips.getByRole('button')).toHaveCount(4);
 const wanted=straight.map(i=>/Edge (\d+)/.exec(labels[i])![1]);
 for(const text of await page.locator('.edge-numbers span[data-chosen=true]').allTextContents())expect(wanted).toContain(text);
 // One is taken off again by its number.
 await m.press(chips.getByRole('button',{name:new RegExp(`Take off Edge ${wanted[3]}:`)}));await expect(chips.getByRole('button')).toHaveCount(3);
 await expect(panel).toHaveAttribute('data-phase','exact',{timeout:60_000});
 await page.screenshot({path:info.outputPath('numbers.png')});
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:60_000});await ready(page);
 await expect(page.locator('.edge-numbers')).toHaveCount(0);
 expect(await m.volume('Chamfer of Fillet of Block')).toBeLessThan(before);
});
