// SPDX-License-Identifier: BSD-3-Clause
// Sizes and rules of curves through space, chosen and typed in the view; saved curves in the view with their eye; a line
// laid over a gap in two parts. By mouse on `chromium` and by finger on `ipad`.
import {expect,test} from '@playwright/test';
import type {Page,TestInfo} from '@playwright/test';
import {modelling,openModel} from './modelling-helpers.js';

test.use({actionTimeout:15_000});
const shot=(page:Page,info:TestInfo,name:string)=>page.screenshot({path:info.outputPath(name),timeout:90_000});
const command=async(page:Page,m:ReturnType<typeof modelling>,name:string)=>{await m.canvas.focus();await page.keyboard.press('Control+Shift+P');const palette=page.getByRole('dialog',{name:'Command palette'});await palette.getByRole('combobox').fill(name);await page.keyboard.press('Enter');};
type State={points:number;rules:number;picks:string[];settled:number[];wrong:string[];at:number[][]};
const state=async(page:Page)=>JSON.parse(await page.locator('[data-sketch]').first().getAttribute('data-sketch')??'{}') as State;
/** Where the points of the curve are in the view, in the order of the curve. */
const spots=async(page:Page)=>(JSON.parse(await page.locator('.curve-tool').first().getAttribute('data-spots')??'[]') as [number,number][]).map(([x,y])=>({x,y}));
const long=(a:number[],b:number[])=>Math.hypot(...a.map((v,i)=>v-b[i]));

test('points and lines take sizes and rules, and pulling keeps them',async({page},info)=>{
 test.setTimeout(480_000);
 await openModel(page,session=>{session.addSketch({kind:'space',id:'c',points:[{at:[0,0,0]},{at:[2,1,30]},{at:[42,3,33]}]} as never,{name:'Run'});session.select([]);});
 const m=modelling(page,info);
 if(m.touch)await m.press(page.getByRole('button',{name:'Properties',exact:true}));
 // It is seen in the view although nothing is made of it; its eye hides it.
 await expect(m.canvas).toHaveAttribute('data-curves','1');await shot(page,info,'1-saved.png');
 const hide=page.getByRole('button',{name:'Hide Run'});if(!await hide.isVisible())await page.getByText('Sketches · 1').click();await m.press(hide);await expect(m.canvas).toHaveAttribute('data-curves','0');await m.press(page.getByRole('button',{name:'Show Run'}));await expect(m.canvas).toHaveAttribute('data-curves','1');
 await m.press(page.getByRole('button',{name:'Run',exact:true}));if(m.touch)await m.press(page.getByRole('button',{name:'Objects',exact:true}));
 await expect.poll(async()=>(await state(page)).points).toBe(3);await expect(m.canvas).toHaveAttribute('data-curves','0');
 // Large enough for a finger to meet the line and not the point at its end.
 if(m.touch)for(let i=0;i<4;i++)await m.press(page.getByRole('button',{name:'Zoom in',exact:true}));
 await page.waitForTimeout(500);
 const first=await spots(page),line=(a:number,b:number,s=.3)=>({x:first[a].x*(1-s)+first[b].x*s,y:first[a].y*(1-s)+first[b].y*s});
 const chosen=page.getByRole('toolbar',{name:'For what is chosen'}),live=page.locator('.sketch-live');
 // The first line stands along Z.
 await m.tapAt(line(0,1));await expect.poll(async()=>(await state(page)).picks).toEqual(['l0']);await shot(page,info,'2-line-chosen.png');await m.press(chosen.getByRole('button',{name:'Along Z',exact:true}));await expect.poll(async()=>(await state(page)).rules).toBe(1);
 let at=(await state(page)).at;expect(Math.hypot(at[0][0]-at[1][0],at[0][1]-at[1][1])).toBeLessThan(1e-6);
 // Its length is typed.
 await m.press(chosen.getByRole('button',{name:'Length (D)'}));await expect(live.getByRole('textbox')).toBeVisible();await live.getByRole('textbox').fill('40');await page.keyboard.press('Enter');await expect.poll(async()=>{const p=(await state(page)).at;return Math.round(long(p[0],p[1])*1e4)/1e4;}).toBe(40);
 await expect(page.locator('.curve-tool button.sketch-size')).toHaveText('40');await shot(page,info,'3-length.png');
 // A square corner, from both lines.
 await page.keyboard.press('Escape');await page.keyboard.press('Escape');expect((await state(page)).picks).toEqual([]);
 await page.keyboard.press('Control+z');await page.keyboard.press('Control+Shift+z');await expect.poll(async()=>(await state(page)).rules).toBe(2);
 const at0=await spots(page);await m.tapAt({x:at0[0].x*.7+at0[1].x*.3,y:at0[0].y*.7+at0[1].y*.3});await expect.poll(async()=>(await state(page)).picks).toEqual(['l0']);
 const second={x:at0[1].x*.3+at0[2].x*.7,y:at0[1].y*.3+at0[2].y*.7};if(m.touch)await m.tapAt(second);else{await page.keyboard.down('Shift');await m.tapAt(second);await page.keyboard.up('Shift');}
 await expect.poll(async()=>(await state(page)).picks).toEqual(['l0','l1']);await m.press(chosen.getByRole('button',{name:'Perpendicular',exact:true}));await expect.poll(async()=>(await state(page)).rules).toBe(3);at=(await state(page)).at;expect(Math.abs(at[1][2]-at[2][2])).toBeLessThan(1e-3);await shot(page,info,'4-square.png');
 // An angle there says nothing new.
 await m.press(chosen.getByRole('button',{name:'Angle',exact:true}));await expect(page.getByText('This already follows from the other rules.')).toBeVisible();expect((await state(page)).rules).toBe(3);
 // Pulling the last point keeps the length and the square corner.
 await page.keyboard.press('Escape');const box=(await m.canvas.boundingBox())!,marks=await spots(page),end=marks[2];await m.drag({x:box.x+end.x,y:box.y+end.y},{x:box.x+end.x+50,y:box.y+end.y+30});await page.waitForTimeout(800);
 const after=(await state(page)).at;expect((await state(page)).rules).toBe(3);expect(Math.hypot(after[0][0]-after[1][0],after[0][1]-after[1][1])).toBeLessThan(1e-4);expect(long(after[2],at[2])).toBeGreaterThan(1);expect(long(after[0],after[1])).toBeCloseTo(40,4);expect(Math.abs((after[1][2]-after[0][2])*(after[2][2]-after[1][2]))).toBeLessThan(1e-2);await shot(page,info,'5-pulled.png');
 // Saved, it shows in the view again.
 await m.press(page.getByRole('toolbar',{name:'Curve through space',exact:true}).getByRole('button',{name:'Save the curve'}));await expect(page.locator('.curve-tool')).toHaveCount(0);await expect(m.canvas).toHaveAttribute('data-curves','1');
});

test('a line over a gap is laid on in two parts, with a pipe along both',async({page},info)=>{
 test.setTimeout(480_000);
 await openModel(page,session=>{const body=session.addCode({version:2,language:'brickwright-cad-script',parameters:{},source:'return union(move([-20, 0, 0], extrudeProfile(20, rectangle2d(20, 30, true))), move([20, 0, 0], extrudeProfile(20, rectangle2d(20, 30, true))), extrudeProfile(3, rectangle2d(60, 10, true)));'} as never,'Fork');session.addSketch({kind:'path',id:'p',points:[[-40,10],[40,10]]} as never,{name:'Flat'});session.select([session.state.document.roots[0]]);void body;});
 const m=modelling(page,info);if(m.touch)for(const name of ['Objects','Properties'])await m.press(page.getByRole('button',{name,exact:true}));await command(page,m,'Lay a line onto a body');
 const panel=page.getByRole('dialog',{name:'Lay a line onto a body'});await expect(panel).toHaveAttribute('data-preview','shown',{timeout:90_000});await expect(panel).toHaveAttribute('data-parts','2');await shot(page,info,'1-parts.png');
 await m.press(panel.getByRole('button',{name:'Pipe along it'}));const sweep=page.getByRole('dialog',{name:'Sweep along path'});await expect(sweep).toHaveAttribute('data-preview','shown',{timeout:60_000});await sweep.getByLabel('Diameter (mm)').fill('4');await page.waitForTimeout(600);await shot(page,info,'2-pipes.png');
 await m.press(sweep.getByRole('button',{name:'Create sweep'}));await expect(sweep).toBeHidden();await expect(m.canvas).toHaveAttribute('data-curves','0');await page.waitForTimeout(1200);await shot(page,info,'3-made.png');
});
