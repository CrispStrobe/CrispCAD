// SPDX-License-Identifier: BSD-3-Clause
// Emboss and engrave (document version 95): tap the round wall of a cylinder, Sketch here, draw a rectangle and pull it out of
// the wall, rolled round it; a tap on the wall moves it, a switch pushes it straight on. Lettering is sunk into a cylinder.
// By mouse on `chromium` and by finger on `ipad`.
import {expect,test} from '@playwright/test';
import type {Page} from '@playwright/test';
import {SketchDraft,createCadSession,emptyDrawing,serializeDocument} from '@brickwright/cad-core';
import {sketchLetters} from '@brickwright/cad-geometry';
import {modelling,openModel,ready} from './modelling-helpers.js';

test.use({actionTimeout:12_000});
const panelOf=(page:Page)=>page.getByRole('region',{name:'Extrude or cut',exact:true});
const exact=(page:Page)=>expect(panelOf(page)).toHaveAttribute('data-phase','exact',{timeout:90_000});
const tools=(page:Page)=>page.getByRole('toolbar',{name:'Sketch',exact:true});
const cylinder={kind:'cylinder',radius:20,height:40,segments:64} as const,solid=Math.PI*400*40;

test('a rectangle is raised from the wall of a cylinder, moved round it, and pushed straight on',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,session=>{session.add(cylinder as never,{name:'Cup'});});
 const m=modelling(page,info),shot=(name:string)=>page.screenshot({path:info.outputPath(name)});
 await m.goInside();
 const here=m.bar.getByRole('button',{name:'Sketch here'}),c=await m.centre();
 if(!await here.isVisible())await m.tapAt({x:c.x,y:c.y+30});
 await expect(here).toBeVisible({timeout:60_000});await shot('1-wall.png');await m.press(here);
 await expect(tools(page)).toBeVisible();await m.press(tools(page).getByRole('button',{name:'Rectangle (R)'}));
 const box=(await m.canvas.boundingBox())!;await m.tapAt({x:c.x-30,y:c.y+20});
 if(m.touch)await m.tapAt({x:c.x+30,y:c.y-20});
 else{await page.mouse.move(box.x+c.x+30,box.y+c.y-20);await page.keyboard.type('12');await page.keyboard.press('Tab');await page.keyboard.type('6');await page.keyboard.press('Enter');}
 await expect.poll(async()=>JSON.parse(await page.locator('[data-sketch]').getAttribute('data-sketch')??'{}')).toMatchObject({curves:4,areas:1,open:0});
 await shot('2-sketch.png');
 await m.press(tools(page).getByRole('button',{name:'Extrude or cut (Enter)'}));
 const panel=panelOf(page);await exact(page);await expect(panel.getByRole('combobox',{name:'Into the face or out of it'})).toHaveValue('extrude');
 await m.canvas.focus();await page.keyboard.type('2');await page.keyboard.press('Enter');await exact(page);await shot('3-raised.png');
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 const added=await m.volume('Extrusion on Cup')-solid;if(m.touch)expect(added).toBeGreaterThan(10);else expect(added).toBeCloseTo(12*6*2*(1+2/40),2);
 await shot('4-applied.png');
 // Again: elsewhere on the wall, then straight on.
 await m.press(page.getByRole('button',{name:'Sketch: Sketch on face'}));await exact(page);
 await m.tapAt({x:c.x+60,y:c.y+60});await exact(page);await shot('5-moved.png');
 const straight=panel.getByRole('checkbox',{name:'Straight on, not rolled round'});await straight.check();await exact(page);await shot('6-straight.png');
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 const pushed=await m.volume('Extrusion on Cup')-solid;expect(pushed).toBeGreaterThan(added*.8);expect(pushed).toBeLessThan(added*1.2);expect(Math.abs(pushed-added)).toBeGreaterThan(1e-3);
});

test('lettering is sunk into a cylinder and rounds with it',async({page},info)=>{
 test.setTimeout(300_000);
 const session=createCadSession(),id=session.add(cylinder as never,{name:'Cup'}),draft=new SketchDraft(emptyDrawing('mark'));
 draft.text(draft.point([-11,-4]),{text:'Cup 8',font:'sans',size:8,angle:0},sketchLetters('Cup 8','sans'),Number);
 session.addFaceSketchFeature({source:id,sketch:{profile:draft.profile,plane:{face:`${id}:f0`,at:[0,-20,0]},name:'Mark'},settings:{operation:'cut',size:1}});
 // Not computed yet, so the editor opens with it out of date.
 await page.addInitScript(document=>{if(sessionStorage.getItem('seeded'))return;sessionStorage.setItem('seeded','1');localStorage.setItem('brickwright-cad:standalone:v1',document);},serializeDocument(session.state.document));
 await page.goto('/');await expect(page.locator('#cad-root')).toHaveAttribute('data-state',/ready|error/,{timeout:120_000});
 const m=modelling(page,info);await m.run('recompute exact all',/ecomputed|up to date/);await ready(page);await m.press(page.getByRole('button',{name:'Fit',exact:true}));await page.waitForTimeout(500);await page.screenshot({path:info.outputPath('7-lettering.png')});
 const cut=solid-await m.volume('Cut in Cup');expect(cut).toBeGreaterThan(30);expect(cut).toBeLessThan(120);
});

test('a circle is pushed onto a ball',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,session=>{session.add({kind:'sphere',radius:20,segments:64} as never,{name:'Ball'});});
 const m=modelling(page,info),shot=(name:string)=>page.screenshot({path:info.outputPath(name)});
 await m.tapAt(await m.centre());await expect(m.canvas).toHaveAttribute('data-selected','1');await m.tapAt(await m.centre());
 await expect(m.canvas).toHaveAttribute('data-part-pick',/.+/,{timeout:120_000});
 const here=m.bar.getByRole('button',{name:'Sketch here'});if(!await here.isVisible())await m.tapAt(await m.centre());
 await expect(here).toBeVisible({timeout:60_000});await m.press(here);await expect(tools(page)).toBeVisible();
 await m.canvas.focus();await page.keyboard.press('c');await page.keyboard.press('ArrowRight');await page.keyboard.press('Space');await page.keyboard.press('ArrowRight');await page.keyboard.type('8');await page.keyboard.press('Enter');
 await page.keyboard.press('Escape');await page.keyboard.press('Enter');
 const panel=panelOf(page);await exact(page);await expect(panel.getByRole('checkbox',{name:'Straight on, not rolled round'})).toBeHidden();await shot('8-ball.png');
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:90_000});await ready(page);await shot('9-ball.png');
 await expect(page.getByRole('button',{name:'Sketch: Sketch on face'})).toBeVisible();
});
