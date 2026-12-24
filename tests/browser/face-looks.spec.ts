// SPDX-License-Identifier: BSD-3-Clause
// Colour and finish: of a face chosen in the view, which stays with it when the body changes, and of the whole body from
// Properties. By mouse on `chromium` and by finger on `ipad`.
import {expect,test} from '@playwright/test';
import {addBlock,modelling,openModel} from './modelling-helpers.js';

test.use({actionTimeout:15_000});
test('a face gets a colour and a finish, keeps them when the body grows, and the body becomes metal and glass',async({page},info)=>{
 test.setTimeout(300_000);await openModel(page,session=>{addBlock(session,[40,40,20]);});const m=modelling(page,info),shot=(name:string)=>page.screenshot({path:info.outputPath(name)});
 if(m.touch)for(const name of ['Objects','Properties'])await m.press(page.getByRole('button',{name,exact:true}));
 await m.press(page.getByRole('button',{name:'Fit',exact:true}));await page.waitForTimeout(500);
 const at=await m.centre(),top={x:at.x,y:at.y-30};await m.tapAt(top);await expect(m.canvas).toHaveAttribute('data-selected','1');await m.tapAt(top);await expect(m.bar).toHaveAttribute('data-state','chosen',{timeout:60_000});await expect(m.bar).toContainText('1 face');
 await m.press(m.bar.getByRole('button',{name:'Colour and finish'}));const panel=page.getByRole('dialog',{name:'Colour and finish'});await expect(panel).toBeVisible();await expect(panel.getByRole('button',{name:'Glass'})).toBeHidden();
 const clear=async()=>{const p=(await panel.boundingBox())!,c=(await m.canvas.boundingBox())!;expect(p.x+p.width).toBeLessThanOrEqual(c.x+c.width);expect(p.y+p.height).toBeLessThanOrEqual(c.y+c.height);expect(p.width).toBeLessThan(c.width*.25);};await clear();
 await m.press(panel.getByRole('button',{name:'Red'}));await expect(m.canvas).toHaveAttribute('data-face-looks','2',{timeout:60_000});await expect(panel.getByRole('button',{name:'Red'})).toHaveAttribute('aria-pressed','true');
 await m.press(panel.getByRole('button',{name:'Gloss'}));await expect(panel.getByRole('button',{name:'Gloss'})).toHaveAttribute('aria-pressed','true');await expect(m.canvas).toHaveAttribute('data-face-looks','2');await page.waitForTimeout(400);await shot('1-face.png');
 await m.press(panel.getByRole('button',{name:'Close'}));await expect(panel).toBeHidden();
 // The body grows and gets rounds: the red face is still one flat face on top.
 const sharp=await m.volume('Block');await m.run('fillet 3 "Block"',/volume|mm³|Fillet of/i);await expect(m.canvas).toHaveAttribute('data-selected','1');expect(await m.volume('Fillet of Block')).toBeLessThan(sharp-100);await expect(m.canvas).toHaveAttribute('data-face-looks','2',{timeout:60_000});await page.waitForTimeout(400);await shot('2-rounded.png');
 if(m.touch)await m.press(page.getByRole('button',{name:'Properties',exact:true}));
 const row=page.locator('.object-style');await m.press(row.getByRole('button',{name:'Colour and finish'}));await expect(panel.getByRole('button',{name:'Glass'})).toBeVisible();
 await m.press(panel.getByRole('button',{name:'Metal'}));await page.waitForTimeout(500);await shot('3-metal.png');await m.press(panel.getByRole('button',{name:'Glass'}));await page.waitForTimeout(500);await shot('4-glass.png');
 await m.press(panel.getByRole('button',{name:'Take away colours and finish'}));await expect(m.canvas).toHaveAttribute('data-face-looks','0');await expect(panel.getByRole('button',{name:'Satin'})).toHaveAttribute('aria-pressed','true');
 await m.press(panel.getByRole('button',{name:'Close'}));await m.press(page.getByRole('button',{name:'Undo',exact:true}));await expect(m.canvas).toHaveAttribute('data-face-looks','2',{timeout:60_000});
});

test('the finishes on round bodies',async({page},info)=>{
 test.setTimeout(200_000);const kinds=['satin','matt','gloss','metal','glass'] as const;
 await openModel(page,session=>{kinds.forEach((finish,i)=>{for(const [k,color] of ['#4f93ee','#e0483f'].entries()){const id=session.add({kind:'sphere',radius:12,segments:64},{name:`${finish} ${k}`,color,transform:{position:[(i-2)*30,k*30,12],rotation:[0,0,0],scale:[1,1,1]}});session.dressBodies({finish},[id]);}});session.select([]);});
 const m=modelling(page,info);await m.press(page.getByRole('button',{name:'Fit',exact:true}));await page.waitForTimeout(800);await page.screenshot({path:info.outputPath('5-finishes.png')});
 // Metal and gloss mirror their surroundings, glass lets the ground through: no two rows look the same.
 await expect(m.canvas).toHaveAttribute('data-face-looks','0');
});
