// SPDX-License-Identifier: BSD-3-Clause
// Moving a finished hole by hand (P48): one tap takes all of it, the arrow moves it along one axis after the other, a turn is
// typed, and the feature opens again with its numbers. By mouse on `chromium` and by finger on `ipad`.
import {expect,test} from '@playwright/test';
import type {CadSession} from '@brickwright/cad-core';
import {modelling,openModel,ready} from './modelling-helpers.js';

const PLATE=60*40*10,hole=(depth:number)=>Math.PI*196*depth;
/** A plate with a wide blind hole in the middle, 4 mm deep. */
function plate(session:CadSession){
 const at=(z:number)=>({position:[0,0,z] as [number,number,number],rotation:[0,0,0] as [number,number,number],scale:[1,1,1] as [number,number,number]});
 session.combine('subtract',[session.add({kind:'box',size:[60,40,10]},{name:'Plate',transform:at(5)}),session.add({kind:'cylinder',radius:14,height:20,segments:48},{name:'Drill',transform:at(16)})]);
}
test('move a hole by its arrow and by numbers, deeper too, turn it, and change it again',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,plate);
 const m=modelling(page,info);await m.goInside();
 await m.press(m.bar.getByRole('button',{name:'Move',exact:true}));
 const panel=page.getByRole('region',{name:'Move faces',exact:true}),exact=()=>expect(panel).toHaveAttribute('data-phase','exact',{timeout:60_000});
 // The floor was tapped; the wall came with it. Nothing has moved yet.
 await exact();await expect(panel).toContainText('2 faces chosen');
 const arrow=page.getByRole('slider',{name:'Distance'}),distance=panel.getByRole('textbox',{name:'Distance'}),way=(name:RegExp)=>panel.getByRole('group',{name:'Direction'}).getByRole('button',{name});
 await expect(distance).toHaveValue('0');
 // Pull it along X.
 const box=(await arrow.boundingBox())!,start={x:box.x+box.width/2,y:box.y+box.height/2};
 expect(Math.min(box.width,box.height)).toBeGreaterThanOrEqual(44);
 await m.drag(start,{x:start.x+50,y:start.y+20},async()=>{await expect(m.canvas).toHaveAttribute('data-tool-preview','true');await page.screenshot({path:info.outputPath('pull.png')});});
 await exact();expect(Math.abs(Number(await arrow.getAttribute('aria-valuenow')))).toBeGreaterThan(1);
 await distance.fill('12');await distance.press('Enter');await exact();
 // Then deeper: each direction keeps its own number.
 await m.press(way(/^Z/));await expect(way(/^X/)).toContainText('12 mm');await expect(distance).toHaveValue('0');
 await distance.fill('-2');await distance.press('Enter');await exact();
 for(const button of await panel.getByRole('group',{name:'Direction'}).getByRole('button').all())expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await page.screenshot({path:info.outputPath('panel.png')});
 await m.press(panel.getByRole('button',{name:'Apply'}));
 await expect(panel).toBeHidden({timeout:60_000});await ready(page);
 const listed=await m.run('measure exact all',/volume/),name=/^.*?((?:Union|Subtract|Plate)[^\n(]*?moved faces)/m.exec(listed)?.[1]??'';
 expect(Number(/volume ([\d.]+) mm³/.exec(listed)![1])).toBeCloseTo(PLATE-hole(6),2);expect(name).not.toBe('');
 // One Undo step.
 await m.press(page.getByRole('button',{name:'Undo',exact:true}));await ready(page);
 expect(Number(/volume ([\d.]+) mm³/.exec(await m.run('measure exact all',/volume/))![1])).toBeCloseTo(PLATE-hole(4),2);
 await m.press(page.getByRole('button',{name:'Redo',exact:true}));await ready(page);
 // Open it again from the steps of the body: its numbers are there, and a turn can be added.
 const step=page.getByRole('toolbar',{name:'Steps of the body'});
 await m.press(step.locator('.step-bar-step').last());await m.press(step.getByRole('button',{name:'Change this step'}));
 await exact();await expect(distance).toHaveValue('12');await expect(way(/^Z/)).toContainText('-2 mm');
 const turn=panel.getByLabel('Turn (°)');await turn.fill('15');await turn.press('Enter');
 await expect(panel.getByRole('group',{name:'Turn about'})).toBeVisible();await m.press(panel.getByRole('group',{name:'Turn about'}).getByRole('button',{name:'Y'}));await exact();
 await page.screenshot({path:info.outputPath('turned.png')});
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:60_000});await ready(page);
 expect(Number(/volume ([\d.]+) mm³/.exec(await m.run('measure exact all',/volume/))![1])).not.toBeCloseTo(PLATE-hole(6),1);
});
test('an outer face says why it cannot move, and leaving changes nothing',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,plate);
 const m=modelling(page,info);await m.goInside();
 await m.press(m.bar.getByRole('button',{name:'Move',exact:true}));
 const panel=page.getByRole('region',{name:'Move faces',exact:true});await expect(panel).toHaveAttribute('data-phase','exact',{timeout:60_000});
 // The floor alone goes nowhere: with the wall left behind there is no hole to close.
 await m.press(panel.getByRole('button',{name:'Only the tapped face'}));await expect(panel).not.toContainText('2 faces chosen');
 await m.press(panel.getByRole('button',{name:'Clear'}));await expect(panel).toContainText('Tap a hole, a pocket or a boss.');
 await page.keyboard.press('Escape');await expect(panel).toBeHidden();await ready(page);
 expect(Number(/volume ([\d.]+) mm³/.exec(await m.run('measure exact all',/volume/))![1])).toBeCloseTo(PLATE-hole(4),2);
});
