// SPDX-License-Identifier: BSD-3-Clause
// What stays changeable in a drawn sketch: a pattern's count, a curve's handles, text, and lines on edges of the face,
// which follow the body. By mouse on `chromium` and by finger on `ipad`.
import {expect,test} from '@playwright/test';
import type {Page,TestInfo} from '@playwright/test';
import {addBlock,modelling,openModel,ready} from './modelling-helpers.js';
import {reveal} from './panels.js';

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

test('draw and save standalone sketch points',async({page},info)=>{
 test.setTimeout(120_000);
 const {m,tool,tap}=await onPlane(page,info);
 const sketchTools=tools(page),points=sketchTools.getByRole('button',{name:'Draw point',exact:true});
 const save=sketchTools.getByRole('button',{name:'Save the sketch',exact:true});
 await expect(save).toBeDisabled();
 if(m.touch){
  const box=(await points.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
 }
 await tool('Draw point');
 await tap(-50,30);
 await tap(65,-35);
 await expect.poll(()=>sketchOf(page)).toMatchObject({points:2,curves:0,areas:0});
 await expect(save).toBeEnabled();
 await expect(sketchTools.getByRole('button',{name:'Extrude (Enter)',exact:true})).toBeDisabled();
 await m.press(save);
 await expect(sketchTools).toBeHidden();
 const edit=page.getByRole('button',{name:'Edit sketch: Sketch',exact:true});
 await reveal(page,edit,'Objects');
 await m.press(edit);
 await expect.poll(()=>sketchOf(page)).toMatchObject({points:2,curves:0,areas:0});
});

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

test('the rim of another body is a line of a sketch on a plane, and follows that body',async({page},info)=>{
 test.setTimeout(200_000);await openModel(page,session=>{session.add({kind:'cylinder',radius:10,height:12,segments:64},{name:'Peg',transform:{position:[0,0,6],rotation:[0,0,0],scale:[1,1,1]}});});const m=modelling(page,info);await room(page,m);
 await m.run('param r 10 mm',/r/);await m.run('param drive Peg radius r',/r/);await ready(page);await m.press(page.getByRole('button',{name:'Sketch',exact:true}));await expect(tools(page)).toBeVisible();
 await m.press(tools(page).getByRole('button',{name:'Use edges of bodies'}));const c=await m.centre(),edge=()=>page.locator('.sketcher svg path.sketch-edge').getAttribute('d');
 // Coming to the body shows its rim; a finger does that with its tap, which misses the rim here.
 if(m.touch)await m.tapAt(c);else{const box=(await m.canvas.boundingBox())!;await page.mouse.move(box.x+c.x,box.y+c.y);}
 await expect.poll(edge,{timeout:60_000}).toBeTruthy();await page.waitForTimeout(700);await shot(page,info,'1-offered.png');
 const [x,y]=/M\s*([-\d.]+)[ ,]([-\d.]+)/.exec((await edge())!)!.slice(1).map(Number);await m.tapAt({x,y});
 await expect.poll(()=>sketchOf(page)).toMatchObject({curves:1,areas:1,made:1});await shot(page,info,'2-used.png');
 await m.press(tools(page).getByRole('button',{name:'Extrude (Enter)'}));const panel=page.getByRole('region',{name:'Extrude',exact:true});await expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 const size=async()=>{const s=await m.volume('Extrusion');return s;},first=await size();expect(first).toBeGreaterThan(0);
 await m.run('param r 14 mm',/r = 14|Recompute/);await ready(page);await expect.poll(async()=>(await size())/first,{timeout:60_000}).toBeCloseTo(1.96,1);await shot(page,info,'3-followed.png');
});

test('a line snaps to the corner of another body where the pointer rests, and closes no area with it',async({page},info)=>{
 test.setTimeout(200_000);await openModel(page,session=>{session.add({kind:'box',size:[20,20,10]},{name:'Block',transform:{position:[10,10,5],rotation:[0,0,0],scale:[1,1,1]}});});const m=modelling(page,info);await room(page,m);
 await m.press(page.getByRole('button',{name:'Sketch',exact:true}));await expect(tools(page)).toBeVisible();await m.press(tools(page).getByRole('button',{name:'Line (L); A: arc'}));
 const edge=()=>page.locator('.sketcher svg path.sketch-edge').getAttribute('d'),before=await edge(),box=(await m.canvas.boundingBox())!,c=await m.centre();
 // The block's corner is the middle of the view: a mouse comes to it from beside the block, a finger taps on the block.
 if(m.touch)await m.tapAt({x:c.x+30,y:c.y-30});else await page.mouse.move(box.x+c.x-4,box.y+c.y+4);
 await expect.poll(async()=>(await edge())?.length??0,{timeout:60_000}).toBeGreaterThan((before?.length??0)+20);await shot(page,info,'1-shown.png');
 if(m.touch)return;
 const corners=[...(await edge())!.matchAll(/([-\d.]+)[ ,]([-\d.]+)/g)].map(x=>x.slice(1).map(Number)),at=corners.reduce((best,p)=>p[0]>best[0]?p:best);
 await page.mouse.move(box.x+at[0]+4,box.y+at[1]+3,{steps:3});await expect(page.locator('.sketch-note')).toContainText('corner of Block');await shot(page,info,'2-corner.png');
 await expect.poll(()=>sketchOf(page)).toMatchObject({curves:0,areas:0});
});

test('a hole in a plate takes the rim of the peg above it',async({page},info)=>{
 test.setTimeout(200_000);await openModel(page,session=>{addBlock(session,[60,40,10]);session.add({kind:'cylinder',radius:6,height:8,segments:64},{name:'Peg',transform:{position:[18,0,30],rotation:[0,0,0],scale:[1,1,1]}});});const m=modelling(page,info);await room(page,m);
 await m.run(`select "Block"`,/./);await m.goInside();const here=m.bar.getByRole('button',{name:'Sketch here'});if(!await here.isVisible())await m.tapAt((await m.faces()).sort((a,b)=>a.y-b.y)[0]);
 await m.press(here);await expect(tools(page)).toBeVisible();await m.press(tools(page).getByRole('button',{name:'Use edges of bodies'}));await page.waitForTimeout(700);
 const edge=async()=>(await page.locator('.sketcher svg path.sketch-edge').getAttribute('d'))!,numbers=(d:string)=>[...d.matchAll(/([-\d.]+)[ ,]([-\d.]+)/g)].map(x=>x.slice(1).map(Number)),plate=await edge(),p=numbers(plate),x0=Math.min(...p.map(q=>q[0])),x1=Math.max(...p.map(q=>q[0])),y0=Math.min(...p.map(q=>q[1])),y1=Math.max(...p.map(q=>q[1])),k=Math.max(x1-x0,y1-y0)/60;
 // The view may be turned: the peg is 18 mm from the middle along the long side, on the one where a body is met.
 const wide=x1-x0>y1-y0,rim=()=>edge().then(d=>d.length>plate.length);
 for(const s of [1,-1]){const at={x:(x0+x1)/2+(wide?18*k*s:0),y:(y0+y1)/2+(wide?0:18*k*s)};if(m.touch)await m.tapAt(at);else{const box=(await m.canvas.boundingBox())!;await page.mouse.move(box.x+at.x,box.y+at.y);}await page.waitForTimeout(1500);if(await rim())break;}
 await expect.poll(rim,{timeout:60_000}).toBe(true);const ring=numbers((await edge()).slice(plate.length));await m.tapAt({x:ring[0][0],y:ring[0][1]});
 await expect.poll(()=>sketchOf(page)).toMatchObject({curves:1,areas:1,made:1});await shot(page,info,'1-rim.png');
 await m.press(tools(page).getByRole('button',{name:'Extrude or cut (Enter)'}));const panel=page.getByRole('region',{name:'Extrude or cut',exact:true});await expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});
 await panel.getByRole('checkbox',{name:'Through the whole body'}).check();await expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 expect(await m.volume('Cut in Block')).toBeCloseTo(24000-Math.PI*36*10,0);await shot(page,info,'2-hole.png');
});
