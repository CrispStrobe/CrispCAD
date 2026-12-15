// SPDX-License-Identifier: BSD-3-Clause
// Joints for printed parts (PLAN.md P37) on the tool base. A base with a lid on it: from the menu into the base, the face the
// lid lies on offers *Printed joint*; the tool finds the lid, shows the checks with their numbers and the play of the
// printer profile; the arrow pulls the arm's width; Apply makes one Undo step. A plate: a tap on its top offers *Printed
// joint*; *Print-in-place hinge* cuts it in two; *Test piece* adds the coupon; a tap on a knuckle opens the hinge again with
// Remove. By mouse on `chromium` and by finger on `ipad`.
import {expect,test} from '@playwright/test';
import type {Page,TestInfo} from '@playwright/test';
import {modelling,openModel,ready} from './modelling-helpers.js';
import {starterProfiles} from '@brickwright/cad-core';
import type {CadSession} from '@brickwright/cad-core';

const shot=(page:Page,info:TestInfo,name:string)=>page.screenshot({path:info.outputPath(name)});
const block=(s:CadSession,name:string,size:[number,number,number],z:number)=>s.add({kind:'box',size},{name,transform:{position:[0,0,z+size[2]/2],rotation:[0,0,0],scale:[1,1,1]}});
const profile=(s:CadSession)=>{const a1=starterProfiles('2026-12-15').find(p=>p.id==='bambu-a1-pla')!;s.addPrinterProfile({...a1,id:undefined});};

test('a snap fit between a base and its lid: checks with numbers, the arrow pulls the arm, one Undo step',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,s=>{block(s,'Base',[40,30,20],0);block(s,'Lid',[40,30,3],20);profile(s);});
 const m=modelling(page,info);
 // Enter goes into the selected base; the arrow keys go through its faces until the one the lid lies on (the tool finds
 // the lid there and measures it, so the check of the room for the hook appears).
 const panel=page.getByRole('region',{name:'Printed joint',exact:true}),entry=m.bar.getByRole('button',{name:'Printed joint',exact:true});
 await m.press(page.getByRole('button',{name:'Fit',exact:true}));
 let found=false;
 for(let i=0;i<6&&!found;i++){
  await m.canvas.focus();
  if(!await m.bar.isVisible()){await m.run('select "Base"',/./);await m.canvas.focus();await expect(m.canvas).toHaveAttribute('data-selected','1');await page.keyboard.press('Enter');await expect(m.canvas).toHaveAttribute('data-part-pick',/.+/,{timeout:120_000});await expect(m.bar).toBeVisible({timeout:60_000});}
  for(let k=0;k<=i;k++)await page.keyboard.press('ArrowDown');
  if(!await entry.isVisible())continue;
  if(m.touch)expect((await entry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await m.press(entry);await expect(panel).toBeVisible({timeout:60_000});
  found=(await panel.textContent()??'').includes('Room for the hook');
  if(!found){await m.press(panel.getByRole('button',{name:'Cancel'}));await expect(panel).toBeHidden();await page.keyboard.press('Escape');}
 }
 expect(found).toBe(true);
 await expect(panel).toContainText('Snap fit play: play 0.2 mm from the profile Bambu Lab A1 PLA (assumed)');
 await expect(panel).toContainText(/Bending strain of the arm: 0\.\d+ %/);
 await expect(page.getByRole('group',{name:'Kind of joint'}).getByRole('button')).toHaveCount(4);
 if(m.touch)for(const b of await page.getByRole('group',{name:'Kind of joint'}).getByRole('button').all())expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});
 await shot(page,info,'1-snap-tool.png');
 const knob=page.getByRole('slider',{name:'Arm width'});await expect(knob).toBeVisible();
 if(m.touch)expect(Math.min(...Object.values((await knob.boundingBox())!).slice(2))).toBeGreaterThanOrEqual(44);
 const box=(await knob.boundingBox())!,from={x:box.x+box.width/2,y:box.y+box.height/2},line=page.locator('.tool-handle-layer line');
 const [x1,y1,x2,y2]=await Promise.all(['x1','y1','x2','y2'].map(name=>line.getAttribute(name).then(Number)));
 const length=Math.hypot(x2-x1,y2-y1)||1,to={x:from.x+(x2-x1)/length*25,y:from.y+(y2-y1)/length*25};
 await m.drag(from,to,async()=>{await shot(page,info,'2-snap-pulling.png');});
 await expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});
 const width=Number(await panel.getByRole('textbox',{name:'Arm width',exact:true}).inputValue());
 expect(width).not.toBe(6);
 await shot(page,info,'3-snap-exact.png');
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 expect(await m.run('joint list',/Snap fit 1|No joints/)).toMatch(new RegExp(`Snap fit 1 · Snap fit · Base \\+ Lid · width ${String(width).replace('.','\\.')}`));
 await shot(page,info,'4-snap-applied.png');
 await m.press(page.getByRole('button',{name:'Undo',exact:true}));await ready(page);
 expect(await m.run('joint list',/joint|Snap/i)).toContain('No joints.');
});

test('a print-in-place hinge across a plate, its test piece, and opened again from a knuckle with Remove',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,s=>{block(s,'Plate',[60,40,4],0);profile(s);});
 const m=modelling(page,info);
 await m.goInside();
 const entry=m.bar.getByRole('button',{name:'Printed joint',exact:true});await expect(entry).toBeVisible({timeout:30_000});
 if(m.touch)expect((await entry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await m.press(entry);
 const tool=page.getByRole('region',{name:'Printed joint',exact:true});await expect(tool).toBeVisible({timeout:60_000});
 await m.press(page.getByRole('group',{name:'Kind of joint'}).getByRole('button',{name:'Print-in-place hinge'}));
 let panel=page.getByRole('region',{name:'Printed joint',exact:true});
 await expect(panel).toContainText('Print-in-place gap: play 0.3 mm from the profile Bambu Lab A1 PLA (assumed)');
 await expect(panel).toContainText(/ok · Knuckle length: [\d.]+ mm/);
 await expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});
 await shot(page,info,'1-hinge-tool.png');
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 expect(await m.run('joint list',/Print-in-place hinge 1|No joints/)).toMatch(/Print-in-place hinge 1 · Print-in-place hinge · Plate · thick 4/);
 await shot(page,info,'2-hinge-applied.png');
 // A face of the joint opens it again; Remove takes it away in one step.
 await m.goInside();
 await m.canvas.focus();
 const change=m.bar.getByRole('button',{name:'Change joint',exact:true});
 for(let i=0;i<60&&!await change.isVisible();i++)await page.keyboard.press('ArrowDown');
 await expect(change).toBeVisible();
 await m.press(change);panel=page.getByRole('region',{name:'Change Print-in-place hinge 1',exact:true});await expect(panel).toBeVisible({timeout:60_000});
 await expect(panel.getByRole('button',{name:'Remove'})).toBeVisible();
 await shot(page,info,'3-hinge-change.png');
 // The test piece: five plays around the profile's, as one more body.
 await m.press(panel.getByRole('button',{name:'Test piece'}));await ready(page);
 await expect(page.getByText('Test piece · Print-in-place hinge').first()).toBeVisible({timeout:60_000});
 await shot(page,info,'4-hinge-test-piece.png');
 expect(await m.run('joint remove "Print-in-place hinge 1"',/Removed|joint/)).toContain('Removed Print-in-place hinge 1');
 expect(await m.run('joint list',/joint|Snap|hinge/i)).toContain('No joints.');
});
