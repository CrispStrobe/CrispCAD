// SPDX-License-Identifier: BSD-3-Clause
// The curves where two bodies cut through each other, with a bead along them; and the direction of a curve at a point, set
// with an icon and pulled by its arrow. By mouse on `chromium` and by finger on `ipad`.
import {expect,test} from '@playwright/test';
import type {Page,TestInfo} from '@playwright/test';
import {modelling,openModel} from './modelling-helpers.js';

test.use({actionTimeout:15_000});
const shot=(page:Page,info:TestInfo,name:string)=>page.screenshot({path:info.outputPath(name),timeout:90_000});
const command=async(page:Page,m:ReturnType<typeof modelling>,name:string)=>{await m.canvas.focus();await page.keyboard.press('Control+Shift+P');const palette=page.getByRole('dialog',{name:'Command palette'});await palette.getByRole('combobox').fill(name);await page.keyboard.press('Enter');};
type State={points:number;rules:number;picks:string[];ways:(number[]|null)[];settled:number[];wrong:string[];at:number[][]};
const state=async(page:Page)=>JSON.parse(await page.locator('[data-sketch]').first().getAttribute('data-sketch')??'{}') as State;
/** Where the points of the curve are in the view, in the order of the curve. */
const spots=async(page:Page)=>(JSON.parse(await page.locator('.curve-tool').first().getAttribute('data-spots')??'[]') as [number,number][]).map(([x,y])=>({x,y}));

test('two bodies meet in two rings, and a bead goes round both',async({page},info)=>{
 test.setTimeout(480_000);
 await openModel(page,session=>{const code=(source:string,name:string)=>{session.addCode({version:2,language:'brickwright-cad-script',parameters:{},source} as never,name);return session.state.selection[0];};const post=code('return move([0, 0, 20], cylinder(12, 40));','Post'),bar=code('return move([0, 0, 20], rotate([0, 90, 0], cylinder(7, 60)));','Bar');session.select([post,bar]);});
 const m=modelling(page,info);if(m.touch)for(const name of ['Objects','Properties'])await m.press(page.getByRole('button',{name,exact:true}));await command(page,m,'Curve where two bodies meet');
 const panel=page.getByRole('dialog',{name:'Curve where two bodies meet'});await expect(panel).toHaveAttribute('data-preview','shown',{timeout:90_000});await expect(panel).toHaveAttribute('data-parts','2');
 await expect(panel.getByLabel('First body')).toHaveValue(/.+/);expect(await panel.getByLabel('First body').inputValue()).not.toBe(await panel.getByLabel('Second body').inputValue());await shot(page,info,'1-rings.png');
 await m.press(panel.getByRole('button',{name:'Pipe along it'}));const sweep=page.getByRole('dialog',{name:'Sweep along path'});await expect(sweep).toHaveAttribute('data-preview','shown',{timeout:60_000});await sweep.getByLabel('Diameter (mm)').fill('2');await page.waitForTimeout(600);await shot(page,info,'2-bead.png');
 await m.press(sweep.getByRole('button',{name:'Create sweep'}));await expect(sweep).toBeHidden();await expect(page.getByText('4 bodies').first()).toBeVisible();await page.waitForTimeout(1200);await shot(page,info,'3-made.png');
});

test('the direction of a curve at a point is set with an icon, turned round and pulled',async({page},info)=>{
 test.setTimeout(480_000);
 await openModel(page,session=>{session.addSketch({kind:'space',id:'c',points:[{at:[0,0,0]},{at:[30,0,20],smooth:true},{at:[60,0,0]}]} as never,{name:'Bow'});session.select([]);});
 const m=modelling(page,info);if(m.touch)await m.press(page.getByRole('button',{name:'Properties',exact:true}));
 const group=page.getByText('Sketches · 1'),row=page.getByRole('button',{name:'Bow',exact:true});if(!await row.isVisible())await group.click();await m.press(row);if(m.touch)await m.press(page.getByRole('button',{name:'Objects',exact:true}));
 await expect.poll(async()=>(await state(page)).points).toBe(3);await page.waitForTimeout(500);
 const own=page.getByRole('toolbar',{name:'For the chosen point'});await m.tapAt((await spots(page))[0]);await expect.poll(async()=>(await state(page)).picks).toEqual(['p0']);
 await m.press(own.getByRole('button',{name:'Direction along Z',exact:true}));await expect.poll(async()=>(await state(page)).ways[0]).toEqual([0,0,1]);await expect(own.getByRole('button',{name:'Direction along Z',exact:true})).toHaveAttribute('aria-pressed','true');await shot(page,info,'1-up.png');
 await m.press(own.getByRole('button',{name:'The other way round'}));await expect.poll(async()=>(await state(page)).ways[0]).toEqual([0,0,-1]);await page.keyboard.press('Control+z');await expect.poll(async()=>(await state(page)).ways[0]).toEqual([0,0,1]);
 // Its arrow turns it; the point stays.
 if(!(await state(page)).picks.length)await m.tapAt((await spots(page))[0]);const box=(await m.canvas.boundingBox())!,tip=JSON.parse(await page.locator('.curve-tool').first().getAttribute('data-tip')??'null') as [number,number];expect(tip).toBeTruthy();
 await m.drag({x:box.x+tip[0],y:box.y+tip[1]},{x:box.x+tip[0]-45,y:box.y+tip[1]+20});await page.waitForTimeout(500);const s=await state(page),way=s.ways[0]!;expect(s.at[0]).toEqual([0,0,0]);expect(way[2]).toBeLessThan(.95);expect(Math.hypot(...way)).toBeCloseTo(1,3);await shot(page,info,'2-pulled.png');
 await m.press(own.getByRole('button',{name:'Take the direction off'}));await expect.poll(async()=>(await state(page)).ways[0]).toBe(null);
 // The middle point: made a corner, it loses its direction.
 await page.keyboard.press('Escape');await m.tapAt((await spots(page))[1]);await m.press(own.getByRole('button',{name:'Direction along Y',exact:true}));await expect.poll(async()=>Math.abs((await state(page)).ways[1]?.[1]??0)).toBe(1);await shot(page,info,'3-middle.png');
 await m.press(own.getByRole('button',{name:'Corner',exact:true}));await expect.poll(async()=>(await state(page)).ways[1]).toBe(null);await expect(own.getByRole('button',{name:'Direction along Y',exact:true})).toHaveCount(0);
});
