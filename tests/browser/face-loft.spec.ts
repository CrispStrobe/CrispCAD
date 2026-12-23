// SPDX-License-Identifier: BSD-3-Clause
// A loft from a sketch on one body to a sketch on another, in the Loft panel; it follows when a body changes. By mouse on
// `chromium` and by finger on `ipad`.
import {expect,test} from '@playwright/test';
import {exactFaceName} from '@brickwright/cad-core';
import {modelling,openModel} from './modelling-helpers.js';

test.use({actionTimeout:15_000});
test('a loft grows from the face of one body to the face of another',async({page},info)=>{
 test.setTimeout(480_000);
 await openModel(page,session=>{
  const place=(x:number)=>({transform:{position:[x,0,20] as [number,number,number],rotation:[0,0,0] as [number,number,number],scale:[1,1,1] as [number,number,number]}});
  const a=session.add({kind:'box',size:[10,40,40]},{name:'Left',...place(-40)}),b=session.add({kind:'box',size:[10,40,40]},{name:'Right',...place(40)});
  session.addSketch({kind:'circle',id:'c',radius:6,segments:64},{name:'Out',plane:{face:exactFaceName(a,3)}});session.addSketch({kind:'circle',id:'c',radius:15,segments:64},{name:'In',plane:{face:exactFaceName(b,2)}});
 });
 const m=modelling(page,info);if(m.touch)for(const name of ['Objects','Properties'])await m.press(page.getByRole('button',{name,exact:true}));
 await m.canvas.focus();await page.keyboard.press('Control+Shift+P');await page.getByRole('dialog',{name:'Command palette'}).getByRole('combobox').fill('Loft…');await page.keyboard.press('Enter');
 const panel=page.getByRole('dialog',{name:'Loft',exact:true});await expect(panel.getByRole('listitem')).toHaveCount(2);await expect(panel).toHaveAttribute('data-preview','shown',{timeout:90_000});await expect(panel.getByRole('status')).toHaveText('');await page.screenshot({path:info.outputPath('1-panel.png')});
 await m.press(panel.getByRole('button',{name:'Create loft'}));await expect(panel).toBeHidden({timeout:60_000});
 const cone=(l:number)=>Math.PI*l/3*(36+90+225),before=await m.volume('Loft');expect(before/cone(70)).toBeGreaterThan(.98);expect(before/cone(70)).toBeLessThan(1.02);
 // The other body is moved away: the loft reaches after it.
 await m.run('select "Right"',/Select 1 object/);await m.run('move 0,0,0 20,0,0',/Transform selection/);
 await expect.poll(async()=>Math.round(100*await m.volume('Loft')/cone(90)),{timeout:90_000,intervals:[2000]}).toBe(100);await page.screenshot({path:info.outputPath('2-made.png')});
});
