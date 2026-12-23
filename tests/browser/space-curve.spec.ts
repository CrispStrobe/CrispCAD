// SPDX-License-Identifier: BSD-3-Clause
// Curves through space: points placed in the view, along axes and on a body, typed lengths, a pipe that follows, a line laid
// onto a round body. By mouse on `chromium` and by finger on `ipad`.
import {expect,test} from '@playwright/test';
import type {Page,TestInfo} from '@playwright/test';
import {modelling,openModel} from './modelling-helpers.js';

test.use({actionTimeout:12_000});
const shot=(page:Page,info:TestInfo,name:string)=>page.screenshot({path:info.outputPath(name)});
const room=async(page:Page,m:ReturnType<typeof modelling>)=>{if(m.touch)for(const name of ['Objects','Properties'])await m.press(page.getByRole('button',{name,exact:true}));};
const command=async(page:Page,m:ReturnType<typeof modelling>,name:string)=>{await m.canvas.focus();await page.keyboard.press('Control+Shift+P');const palette=page.getByRole('dialog',{name:'Command palette'});await palette.getByRole('combobox').fill(name);await page.keyboard.press('Enter');};
type State={tool:string;points:number;smooth:number;closed:boolean;chosen?:number;at:number[][]};
const state=async(page:Page)=>JSON.parse(await page.locator('[data-sketch]').first().getAttribute('data-sketch')??'{}') as State;
/** Middles of the point marks, in the view. */
const marks=async(page:Page,name='point')=>page.locator(`.curve-tool svg path.sketch-${name}`).first().evaluate(e=>[...(e.getAttribute('d')??'').matchAll(/M([-\d.]+) ([-\d.]+)a([\d.]+)/g)].map(m=>({x:Number(m[1])+Number(m[3]),y:Number(m[2])})));

test('a curve is placed in the view, typed, pulled, smoothed, and carries a pipe that follows it',async({page},info)=>{
 test.setTimeout(180_000);await openModel(page,()=>{});const m=modelling(page,info);await room(page,m);
 await command(page,m,'Curve through space');const tools=page.getByRole('toolbar',{name:'Curve through space',exact:true}),live=page.locator('.sketch-live');await expect(tools).toBeVisible();
 const box=(await m.canvas.boundingBox())!,mid={x:box.width/2,y:box.height/2},pull=(from:{x:number;y:number},x:number,y:number)=>m.drag({x:box.x+from.x,y:box.y+from.y},{x:box.x+from.x+x,y:box.y+from.y+y});
 await m.tapAt(mid);await expect.poll(async()=>(await state(page)).points).toBe(1);const [first]=(await state(page)).at;expect(first[2]).toBe(0);
 if(!m.touch){
  // Straight up from the point: the Z axis catches it, and a typed length sets how far.
  const [q]=await marks(page),p={x:box.x+q.x,y:box.y+q.y};await page.mouse.move(p.x,p.y-60,{steps:4});await expect(page.locator('.sketch-note')).toHaveText('along Z');await shot(page,info,'1-up.png');
  await page.keyboard.type('20');await page.keyboard.press('Enter');await expect.poll(async()=>(await state(page)).at[1]).toEqual([first[0],first[1],20]);
  await page.keyboard.press('x');await page.mouse.move(p.x+90,p.y-90,{steps:4});await expect(page.locator('.sketch-note')).toHaveText('along X');await page.mouse.down();await page.mouse.up();
  await expect.poll(async()=>(await state(page)).points).toBe(3);const at=(await state(page)).at[2];expect(at[2]).toBe(20);expect(at[1]).toBe(first[1]);
 }else{
  await m.tapAt({x:mid.x+70,y:mid.y});await page.waitForTimeout(400);await m.tapAt({x:mid.x+70,y:mid.y+90});await expect.poll(async()=>(await state(page)).points).toBe(3);
 }
 await m.press(tools.getByRole('button',{name:'Select and drag'}));await page.waitForTimeout(400);
 const spots=await marks(page);await m.tapAt(spots[1]);await expect.poll(async()=>(await state(page)).chosen).toBe(1);await shot(page,info,'2-chosen.png');
 await live.getByRole('textbox',{name:'Corner radius (mm)'}).fill('3');await page.keyboard.press('Enter');await expect.poll(async()=>(await page.locator('.curve-tool svg path.sketch-free').getAttribute('d'))!.split('L').length).toBeGreaterThan(6);
 const own=page.getByRole('toolbar',{name:'For the chosen point'});await m.press(own.getByRole('button',{name:'Smooth',exact:true}));await expect.poll(async()=>(await state(page)).smooth).toBe(1);
 // Its arrow up (the last line of Z) is pulled.
 const before=(await state(page)).at[1],tip=await page.locator('.curve-tool svg path.sketch-z').evaluate(e=>{const n=[...e.getAttribute('d')!.matchAll(/([-\d.]+) ([-\d.]+)/g)][1];return {x:Number(n[1]),y:Number(n[2])};});
 await pull(tip,0,-40);await expect.poll(async()=>(await state(page)).at[1][2]).toBeGreaterThan(before[2]+1);const pulled=(await state(page)).at[1];expect(pulled.slice(0,2)).toEqual(before.slice(0,2));
 await page.keyboard.press('Control+z');await expect.poll(async()=>(await state(page)).at[1]).toEqual(before);
 // The view turns when it is pulled beside the points.
 const was=(await marks(page))[0];await pull({x:box.width*.3,y:box.height*.75},60,20);await expect.poll(async()=>{const n=(await marks(page))[0];return Math.hypot(n.x-was.x,n.y-was.y);}).toBeGreaterThan(3);await shot(page,info,'3-smooth.png');
 await m.press(tools.getByRole('button',{name:'Pipe along it (Enter)'}));const panel=page.getByRole('dialog',{name:'Sweep along path'});await expect(panel).toHaveAttribute('data-preview','shown',{timeout:30_000});await panel.getByLabel('Diameter (mm)').fill('4');await page.waitForTimeout(600);await shot(page,info,'4-pipe-preview.png');
 await m.press(panel.getByRole('button',{name:'Create sweep'}));await expect(panel).toBeHidden();await page.waitForTimeout(1500);await shot(page,info,'5-pipe.png');
});

test('a line is laid onto a round body and becomes a bead',async({page},info)=>{
 test.setTimeout(240_000);
 await openModel(page,session=>{const rod=session.add({kind:'cylinder',radius:20,height:60,segments:96} as never);session.update(rod,{name:'Rod',transform:{position:[0,0,0],rotation:[90,0,0],scale:[1,1,1]}} as never);session.addSketch({kind:'path',id:'p',points:[[-15,-20],[15,20]]} as never,{name:'Flat'});session.select([rod]);});
 const m=modelling(page,info);await room(page,m);await command(page,m,'Lay a line onto a body');
 const panel=page.getByRole('dialog',{name:'Lay a line onto a body'});await expect(panel).toHaveAttribute('data-preview','shown',{timeout:90_000});await shot(page,info,'1-laid.png');
 await m.press(panel.getByRole('button',{name:'From the other side'}));await expect(panel).toHaveAttribute('data-preview','shown',{timeout:60_000});await m.press(panel.getByRole('button',{name:'From the other side'}));await expect(panel).toHaveAttribute('data-preview','shown',{timeout:60_000});
 await m.press(panel.getByRole('button',{name:'Pipe along it'}));const sweep=page.getByRole('dialog',{name:'Sweep along path'});await expect(sweep).toBeVisible({timeout:60_000});await expect(sweep).toHaveAttribute('data-preview','shown',{timeout:30_000});await sweep.getByLabel('Diameter (mm)').fill('3');
 await m.press(sweep.getByRole('button',{name:'Create sweep'}));await expect(sweep).toBeHidden();await page.waitForTimeout(1500);await shot(page,info,'2-bead.png');
});

test('the first point lands on the corner of a body, and Undo and closing keep the model as it was',async({page},info)=>{
 test.setTimeout(150_000);await openModel(page,session=>{session.add({kind:'box',size:[40,40,20]} as never,{transform:{position:[0,0,10],rotation:[0,0,0],scale:[1,1,1]}} as never);session.select([]);});
 const m=modelling(page,info);await room(page,m);await command(page,m,'Curve through space');const tools=page.getByRole('toolbar',{name:'Curve through space',exact:true});await expect(tools).toBeVisible();
 // The upper corner towards the eye: look for it from the middle of the view.
 const box=(await m.canvas.boundingBox())!,start={x:box.width/2,y:box.height/2};
 if(!m.touch){await page.mouse.move(box.x+start.x,box.y+start.y-10);await page.waitForTimeout(4000);}
 let hit:{x:number;y:number}|undefined;
 for(let dy=-60;dy<=60&&!hit;dy+=12)for(let dx=-24;dx<=24&&!hit;dx+=12){
  const at={x:start.x+dx,y:start.y+dy};
  if(m.touch){await m.tapAt(at);await expect.poll(async()=>(await state(page)).points,{timeout:30_000}).toBe(1).catch(()=>{});const p=(await state(page)).at[0];if(p&&p.map(Math.abs).join()==='20,20,20')hit=at;else{await page.keyboard.press('Control+z');await page.waitForTimeout(350);}}
  else{await page.mouse.move(box.x+at.x,box.y+at.y);await page.waitForTimeout(40);if(await page.locator('.sketch-note').isVisible()&&await page.locator('.sketch-note').textContent()==='corner'){
   await m.tapAt(at);const p=(await state(page)).at[0];expect(p.join()).not.toBe('-20,20,0');if(p[2]===20)hit=at;else await page.keyboard.press('Control+z');}}
 }
 expect(hit).toBeTruthy();expect((await state(page)).at[0].map(v=>Math.abs(v))).toEqual([20,20,20]);await shot(page,info,'1-corner.png');
 await page.keyboard.press('Control+z');await expect.poll(async()=>(await state(page)).points).toBe(0);
 await m.press(tools.getByRole('button',{name:'Leave without a change'}));await expect(tools).toBeHidden();await expect(page.getByText('Sketches · 1')).toHaveCount(0);
});
