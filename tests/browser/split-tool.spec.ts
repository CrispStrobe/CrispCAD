// SPDX-License-Identifier: BSD-3-Clause
// Split on a body of several pieces away from the origin: the wall, its cut and the range belong to that body, a plane beside
// it is refused before anything is saved, and afterwards the view works as before.
import {expect,test} from '@playwright/test';
import type {CadSession} from '@brickwright/cad-core';
import {modelling,openModel,ready} from './modelling-helpers.js';

const pose=(position:[number,number,number])=>({position,rotation:[0,0,0] as [number,number,number],scale:[1,1,1] as [number,number,number]});
/** Two rows of plates as one body, 40…130 mm along X and −110…−54 mm along Y. */
function plates(session:CadSession){
 const ids:string[]=[];for(let i=0;i<4;i++)for(const y of [-100,-64])ids.push(session.add({kind:'box',size:[20,20,8]},{name:'Plate',transform:pose([50+i*24,y,4])}));
 session.select(ids);session.combine('union');session.update(session.state.document.roots[0],{name:'Plates'});
}
const all=async(m:ReturnType<typeof modelling>)=>{await m.canvas.focus();await m.canvas.press('ControlOrMeta+a');await expect(m.canvas).toHaveAttribute('data-selected','1');};
test.setTimeout(120_000);

test('the plane starts in the middle of the body, stays on it, and the body is cut there',async({page},info)=>{
 await openModel(page,plates);const m=modelling(page,info),bar=page.getByRole('toolbar',{name:'Body actions'});
 await all(m);await m.press(bar.getByRole('button',{name:'Split',exact:true}));
 const split=page.getByRole('region',{name:'Split body',exact:true});await expect(split).toBeVisible();await expect(bar).toBeHidden();
 await expect(m.canvas).toHaveAttribute('data-axes','true');
 await m.press(split.getByRole('group',{name:'Cut across'}).getByRole('button',{name:/^Y/}));await expect(bar).toBeHidden();
 const place=split.getByLabel('Position on Y (mm)',{exact:true});await expect(place).toHaveValue('-82');
 // The wall is there at once and stays beside the exact result.
 await expect(m.canvas).toHaveAttribute('data-tool-preview','true');await expect(split).toHaveAttribute('data-phase','exact',{timeout:120_000});await expect(m.canvas).toHaveAttribute('data-tool-preview','true');
 await page.screenshot({path:`test-results/split-y-${info.project.name}.png`});
 // Beside the body there is nothing to cut.
 await place.fill('20');await place.press('Enter');await expect(split).toContainText('Enter a value from -110 to -54 mm.');
 await m.press(split.getByRole('group',{name:'Cut across'}).getByRole('button',{name:/^X/}));await expect(split.getByLabel('Position on X (mm)',{exact:true})).toHaveValue('86');
 const slider=page.getByRole('slider',{name:'Position on X (mm)'}),box=(await slider.boundingBox())!;
 await m.drag({x:box.x+22,y:box.y+22},{x:box.x+82,y:box.y+40});await expect(split.getByLabel('Position on X (mm)',{exact:true})).not.toHaveValue('86');
 await split.getByLabel('Position on X (mm)',{exact:true}).fill('74');await split.getByLabel('Position on X (mm)',{exact:true}).press('Enter');await expect(split).toHaveAttribute('data-phase','exact',{timeout:120_000});
 await page.screenshot({path:`test-results/split-x-${info.project.name}.png`});
 await m.press(split.getByRole('button',{name:'Apply',exact:true}));await expect(split).toBeHidden({timeout:120_000});await ready(page);
 // Two whole plates and two halves of 3200 mm³ each.
 expect(await m.volume('Plates (− side)')).toBeCloseTo(9600,0);
});

test('a plane that only touches is refused and not saved, and the view works again after it',async({page},info)=>{
 await openModel(page,plates);const m=modelling(page,info),bar=page.getByRole('toolbar',{name:'Body actions'}),split=page.getByRole('region',{name:'Split body',exact:true});
 await all(m);await m.press(bar.getByRole('button',{name:'Split',exact:true}));await expect(split).toHaveAttribute('data-phase','exact',{timeout:120_000});
 const place=split.getByLabel('Position on Z (mm)',{exact:true}),apply=split.getByRole('button',{name:'Apply',exact:true}),count=await page.getByLabel('Model iteration',{exact:true}).locator('option').count();
 // Applied at once, before the result could be there.
 await place.fill('8');await place.press('Enter');await apply.evaluate(button=>(button as HTMLButtonElement).click());
 await expect(split.getByRole('alert')).toContainText('The plane does not cut the body here. It reaches from 0 to 8 mm.',{timeout:120_000});
 expect(await page.getByLabel('Model iteration',{exact:true}).locator('option').count()).toBe(count);
 await m.press(split.getByRole('button',{name:'Cancel',exact:true}));await expect(split).toBeHidden();await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
 await expect(m.canvas).not.toHaveAttribute('data-axes','true');await expect(bar).toBeVisible();
 // × puts the bar away until something else is selected.
 await m.press(bar.getByRole('button',{name:'Close',exact:true}));await expect(bar).toBeHidden();await m.tapAt({x:(await m.centre()).x,y:40});await expect(m.canvas).toHaveAttribute('data-selected','0');await all(m);await expect(bar).toBeVisible();
});

test('a saved model that cannot be built leaves the camera and the selection working, and Undo is at hand',async({page},info)=>{
 await openModel(page,plates);const m=modelling(page,info);
 // The command does not look first: the split plane lies beside the body.
 await all(m);await m.run('split Plates y 40 positive',/./);
 const alert=page.locator('.error[role=alert]');await expect(alert).toContainText('Nothing of the body lies on the + side',{timeout:120_000});
 const from=await m.canvas.getAttribute('data-camera-position');
 const box=(await m.canvas.boundingBox())!;await page.evaluate(([x,y])=>window.dispatchEvent(new CustomEvent('brickwright-camera-input',{detail:{kind:'zoom',x,y,factor:1.2}})),[box.x+box.width/2,box.y+box.height/2]);
 await expect.poll(()=>m.canvas.getAttribute('data-camera-position')).not.toBe(from);
 await m.press(alert.getByRole('button',{name:'Undo',exact:true}));await ready(page);await expect(alert).toBeHidden();
 await all(m);await expect(m.canvas).toHaveAttribute('data-selected','1');
});
