// SPDX-License-Identifier: BSD-3-Clause
// What stays changeable in a drawn sketch: a pattern's count, a curve's handles, text, and lines on edges of the face,
// which follow the body. By mouse on `chromium` and by finger on `ipad`.
import {expect,test} from '@playwright/test';
import type {Page,TestInfo} from '@playwright/test';
import {addBlock,modelling,openModel,ready} from './modelling-helpers.js';

test.use({actionTimeout:12_000});
const shot=(page:Page,info:TestInfo,name:string)=>page.screenshot({path:info.outputPath(name)});
const sketchOf=async(page:Page)=>JSON.parse(await page.locator('[data-sketch]').getAttribute('data-sketch')??'{}') as {curves:number;points:number;areas:number;made:number;open:number};
const tools=(page:Page)=>page.getByRole('toolbar',{name:'Sketch',exact:true});
const field=(page:Page,name:string|RegExp)=>page.locator('.sketch-live').getByRole('textbox',{name});
/** On a narrow screen: the lists beside the view away, so that the bars do not cover the drawing. */
const room=async(page:Page,m:ReturnType<typeof modelling>)=>{if(m.touch)for(const name of ['Objects','Properties'])await m.press(page.getByRole('button',{name,exact:true}));};
const onPlane=async(page:Page,info:TestInfo)=>{
 await openModel(page,()=>{});const m=modelling(page,info);await room(page,m);await m.press(page.getByRole('button',{name:'Sketch',exact:true}));await expect(tools(page)).toBeVisible();
 const box=(await m.canvas.boundingBox())!,c=await m.centre();
 return {m,c,tool:(name:string)=>m.press(tools(page).getByRole('button',{name,exact:true})),tap:(x:number,y:number)=>m.tapAt({x:c.x+x,y:c.y+y}),at:(x:number,y:number)=>({x:box.x+c.x+x,y:box.y+c.y+y})};
};

test('a pattern keeps its count changeable, and is taken apart when wanted',async({page},info)=>{
 test.setTimeout(150_000);const {m,tool,tap}=await onPlane(page,info);
 await tool('Circle (C)');await tap(-50,40);await tap(-35,40);await expect.poll(()=>sketchOf(page)).toMatchObject({curves:1,areas:1});
 await page.keyboard.press('Escape');await page.keyboard.press('Escape');await tap(-35,40);await tool('Pattern');
 await m.press(page.getByRole('button',{name:'In rows',exact:true}));
 await field(page,'Count').fill('4');await field(page,'Count').press('Enter');
 await expect.poll(()=>sketchOf(page)).toMatchObject({curves:4,areas:4,made:1});await shot(page,info,'1-pattern.png');
 await m.press(page.getByRole('button',{name:'× 4',exact:true}));await shot(page,info,'2-pattern-open.png');
 await field(page,'Count').fill('6');await field(page,'Count').press('Enter');
 await expect.poll(()=>sketchOf(page)).toMatchObject({curves:6,made:1});await expect(page.getByRole('button',{name:'× 6',exact:true})).toBeVisible();
 await m.press(page.getByRole('button',{name:'Take apart into lines'}));await expect.poll(()=>sketchOf(page)).toMatchObject({curves:6,made:0});
 await page.keyboard.press('ControlOrMeta+z');await expect.poll(()=>sketchOf(page)).toMatchObject({made:1});
});

test('a curve has handles to pull',async({page},info)=>{
 test.setTimeout(150_000);const {m,tool,tap,at}=await onPlane(page,info);
 await tool('Curve through points');await tap(-60,20);await page.waitForTimeout(400);await tap(20,-60);await page.waitForTimeout(400);await tap(120,20);await m.press(page.locator('.sketch-live').getByRole('button',{name:'Apply'}));
 await expect.poll(()=>sketchOf(page)).toMatchObject({made:1,open:2});await page.keyboard.press('Escape');await page.keyboard.press('Escape');
 await tap(20,-60);await page.waitForTimeout(300);await shot(page,info,'1-handles.png');
 const path=()=>page.locator('.sketcher svg path').evaluateAll(list=>list.map(p=>p.getAttribute('d')).join('|'));
 const grip=await page.locator('.sketcher svg path.sketch-box').getAttribute('d');expect(grip).toBeTruthy();
 // The end of a handle: the second point of a drawn handle line.
 const ends=[...grip!.matchAll(/M\s*([-\d.]+)[ ,]([-\d.]+)\s*L\s*([-\d.]+)[ ,]([-\d.]+)/g)].map(x=>x.slice(1).map(Number));expect(ends.length).toBeGreaterThan(1);
 const box=(await m.canvas.boundingBox())!,e=ends.find(e=>Math.abs(e[1]-ends[0][1])<200)!,before=await path();
 await m.drag({x:box.x+e[2],y:box.y+e[3]},{x:box.x+e[2]+20,y:box.y+e[3]-50});await page.waitForTimeout(300);expect(await path()).not.toBe(before);await shot(page,info,'2-pulled.png');void at;
});

test('text is typed, placed and changed',async({page},info)=>{
 test.setTimeout(150_000);const {m,tool,tap}=await onPlane(page,info);
 await tool('Text');await field(page,'Text').fill('Bo');await tap(-50,30);
 await expect.poll(()=>sketchOf(page)).toMatchObject({made:1,areas:2});await shot(page,info,'1-text.png');
 await m.press(page.getByRole('button',{name:'Change the text'}));await field(page,'Text').fill('CAD');await field(page,'Text').press('Enter');
 await expect.poll(()=>sketchOf(page)).toMatchObject({made:1,areas:3});await shot(page,info,'2-changed.png');
 await m.press(tools(page).getByRole('button',{name:'Extrude (Enter)'}));const panel=page.getByRole('region',{name:'Extrude',exact:true});await expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:90_000});await ready(page);await shot(page,info,'3-body.png');
});

test('text put on a circle runs round it, on either side, and is straight when wanted',async({page},info)=>{
 test.setTimeout(150_000);const {m,tool,tap}=await onPlane(page,info);
 await tool('Circle (C)');await tap(0,20);await tap(90,20);await expect.poll(()=>sketchOf(page)).toMatchObject({curves:1});await page.keyboard.press('Escape');
 await tool('Text');await field(page,'Text').fill('Brick');await tap(0,-70);await expect.poll(()=>sketchOf(page)).toMatchObject({made:1});await page.waitForTimeout(400);await shot(page,info,'1-round.png');
 const letters=()=>page.locator('.sketcher svg path').evaluateAll(list=>list.map(p=>p.getAttribute('d')).join('|')),round=await letters();
 const live=page.locator('.sketch-live'),change=()=>m.press(page.getByRole('button',{name:'Change the text'}));
 await change();const follow=live.getByRole('button',{name:'Follow the line it is put on'}),side=live.getByRole('button',{name:'On the other side of the line'});await expect(follow).toHaveAttribute('aria-pressed','true');await expect(field(page,/^Angle/)).toHaveCount(0);
 await m.press(side);await m.press(live.getByRole('button',{name:'Apply'}));await page.waitForTimeout(400);await shot(page,info,'2-inside.png');const inside=await letters();expect(inside).not.toBe(round);
 await change();await m.press(live.getByRole('button',{name:'Follow the line it is put on'}));await expect(field(page,/^Angle/)).toHaveCount(1);await m.press(live.getByRole('button',{name:'Apply'}));await page.waitForTimeout(400);await shot(page,info,'3-straight.png');expect(await letters()).not.toBe(inside);
});

test('lines on edges of the face follow the body',async({page},info)=>{
 test.setTimeout(200_000);await openModel(page,session=>{addBlock(session,[40,30,20]);});const m=modelling(page,info);await room(page,m);
 await m.tapAt(await m.centre());await m.run('param w 40 mm',/w/);await m.run('param drive Block width w',/w/);await ready(page);await m.goInside();
 const here=m.bar.getByRole('button',{name:'Sketch here'});if(!await here.isVisible())await m.tapAt((await m.faces()).sort((a,b)=>a.y-b.y)[0]);
 await m.press(here);await expect(tools(page)).toBeVisible();await m.press(tools(page).getByRole('button',{name:'Use edges of the body'}));await page.waitForTimeout(700);
 const beside=await page.locator('.sketcher svg path.sketch-edge').getAttribute('d'),box=(await m.canvas.boundingBox())!;void box;
 const ends=[...(beside??'').matchAll(/M\s*([-\d.]+)[ ,]([-\d.]+)\s*L\s*([-\d.]+)[ ,]([-\d.]+)/g)].map(x=>x.slice(1).map(Number));expect(ends.length).toBeGreaterThanOrEqual(4);
 for(const e of ends.slice(0,4)){await m.tapAt({x:(e[0]+e[2])/2,y:(e[1]+e[3])/2});await page.waitForTimeout(400);}
 await expect.poll(()=>sketchOf(page)).toMatchObject({curves:4,areas:1,made:1});await shot(page,info,'1-edges.png');
 await m.press(tools(page).getByRole('button',{name:'Extrude or cut (Enter)'}));const panel=page.getByRole('region',{name:'Extrude or cut',exact:true});await expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});
 await panel.getByRole('combobox',{name:'Into the face or out of it'}).selectOption('extrude');await expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});
 await m.canvas.focus();await page.keyboard.type('6');await page.keyboard.press('Enter');await expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:90_000});await ready(page);expect(await m.volume('Extrusion on Block')).toBeCloseTo(40*30*26,2);
 await m.run('param w 60 mm',/w = 60|Recompute/);await ready(page);await expect.poll(async()=>m.volume('Extrusion on Block'),{timeout:60_000}).toBeCloseTo(60*30*26,2);await shot(page,info,'2-wider.png');
});
