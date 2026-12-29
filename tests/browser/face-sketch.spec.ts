// SPDX-License-Identifier: BSD-3-Clause
// The sketcher, on a face and on a plane: tap the top of a box, Sketch here, draw a rectangle with typed sizes and cut it
// in with the arrow; it stays on the top as the box grows, and its size is changed later by a tap on it. With the keyboard
// alone, a circle pulled outward. On a plane, a closed chain of lines becomes a body. A pocket whose face is gone opens
// with "Choose another face". By mouse on `chromium` and by finger on `ipad`.
import {expect,test} from '@playwright/test';
import type {Page,TestInfo} from '@playwright/test';
import {createCadSession,serializeDocument} from '@brickwright/cad-core';
import {addBlock,modelling,openModel,ready} from './modelling-helpers.js';

const panelOf=(page:Page,name:string)=>page.getByRole('region',{name,exact:true});
const exact=(panel:ReturnType<typeof panelOf>)=>expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});
const shot=(page:Page,info:TestInfo,name:string)=>page.screenshot({path:info.outputPath(name)});
const sketchOf=async(page:Page)=>JSON.parse(await page.locator('[data-sketch]').getAttribute('data-sketch')??'{}') as {tool:string;curves:number;areas:number;of:number;open:number};
const tools=(page:Page)=>page.getByRole('toolbar',{name:'Sketch',exact:true});
const field=(page:Page,name:string)=>page.locator('.sketch-live').getByRole('textbox',{name});

test('tap the top, draw a rectangle with typed sizes, cut it in; it stays on the top, and its size changes with a tap',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,session=>{addBlock(session,[40,30,20]);});
 const m=modelling(page,info);
 await m.tapAt(await m.centre());await m.run('param h 20 mm',/h/);await m.run('param drive Block height h',/h/);await ready(page);
 await m.goInside();
 const here=m.bar.getByRole('button',{name:'Sketch here'});
 if(!await here.isVisible()){const top=(await m.faces()).sort((a,b)=>a.y-b.y)[0];await m.tapAt(top);}
 await expect(here).toBeVisible({timeout:60_000});await m.press(here);
 // In the view: a bar of icons, no window over the model.
 await expect(tools(page)).toBeVisible();await expect(page.getByRole('dialog')).toHaveCount(0);
 await m.press(tools(page).getByRole('button',{name:'Rectangle (R)'}));
 const c=await m.centre();await m.tapAt({x:c.x-20,y:c.y+20});
 // By finger there is no pointer to follow: a second tap, then the sizes. By mouse they are typed on the way.
 if(!m.touch){await page.mouse.move(...await at(page,c.x+30,c.y-20));await page.keyboard.type('10');await page.keyboard.press('Tab');await page.keyboard.type('6');await page.keyboard.press('Enter');}
 else{await m.tapAt({x:c.x+60,y:c.y-40});await expect.poll(async()=>(await sketchOf(page)).curves).toBe(4);}
 await expect.poll(async()=>await sketchOf(page)).toMatchObject({curves:4,areas:1,open:0});
 await shot(page,info,'1-rectangle.png');
 await m.press(tools(page).getByRole('button',{name:'Extrude or cut (Enter)'}));
 const panel=panelOf(page,'Extrude or cut');await exact(panel);await expect(panel).toContainText('Top · cut');
 await m.canvas.focus();await page.keyboard.type('4');await page.keyboard.press('Enter');await exact(panel);
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 const cut=24000-await m.volume('Cut in Block');if(!m.touch)expect(cut).toBeCloseTo(240,3);else expect(cut).toBeGreaterThan(10);
 await m.press(page.getByRole('button',{name:'Undo',exact:true}));await ready(page);expect(await m.volume('Block')).toBeCloseTo(24000,3);
 await m.press(page.getByRole('button',{name:'Redo',exact:true}));await ready(page);expect(24000-await m.volume('Cut in Block')).toBeCloseTo(cut,3);
 await m.run('param h 40 mm',/h = 40|Recompute/);await ready(page);
 await expect.poll(async()=>48000-await m.volume('Cut in Block'),{timeout:120_000}).toBeCloseTo(cut,3);
 await shot(page,info,'2-grown.png');
});

test('with the keyboard alone: a face, a circle on it, pulled outward',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,session=>{addBlock(session,[40,30,20]);});
 const m=modelling(page,info);await m.tapAt(await m.centre());await expect(m.canvas).toHaveAttribute('data-selected','1');
 await page.locator('summary[aria-label="Edit menu"]').focus();await page.keyboard.press('Enter');
 await page.getByRole('button',{name:'Sketch on a face',exact:true}).focus();await page.keyboard.press('Enter');
 await expect(m.canvas).toHaveAttribute('data-part-pick',/.+/,{timeout:120_000});
 await m.canvas.focus();await page.keyboard.press('ArrowUp');
 const here=m.bar.getByRole('button',{name:'Sketch here'});await expect(here).toBeVisible({timeout:30_000});
 await page.keyboard.press('Enter');await expect(here).toBeFocused();await page.keyboard.press('Enter');
 await expect(tools(page)).toBeVisible();await m.canvas.focus();
 await page.keyboard.press('c');await page.keyboard.press('ArrowRight');await page.keyboard.press('Space');await page.keyboard.press('ArrowRight');
 await page.keyboard.type('8');await page.keyboard.press('Enter');
 await expect.poll(async()=>await sketchOf(page)).toMatchObject({curves:1,areas:1});
 await expect(page.getByRole('button',{name:'⌀ 8'})).toBeVisible();
 // Escape leaves the tool, Enter goes on.
 await page.keyboard.press('Escape');await page.keyboard.press('Enter');
 const panel=panelOf(page,'Extrude or cut');await exact(panel);
 await panel.getByRole('combobox',{name:'Into the face or out of it'}).selectOption('extrude');await exact(panel);
 await m.canvas.focus();await page.keyboard.type('3');await page.keyboard.press('Enter');await exact(panel);
 await page.keyboard.press('Enter');await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 expect(await m.volume('Extrusion on Block')).toBeCloseTo(24000+Math.PI*16*3,2);
});

test('on a plane: a chain of lines closes into an area, becomes a body, and a tap on a size changes it',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,()=>{});
 const m=modelling(page,info);await m.press(page.getByRole('button',{name:'Sketch',exact:true}));await expect(tools(page)).toBeVisible();
 await m.press(tools(page).getByRole('button',{name:'Line (L); A: arc'}));
 const c=await m.centre(),corners:[number,number][]=[[-60,60],[60,60],[60,-40],[-60,-40],[-60,60]];
 for(const [x,y] of corners){await m.tapAt({x:c.x+x,y:c.y+y});await page.waitForTimeout(80);}
 await expect.poll(async()=>await sketchOf(page)).toMatchObject({curves:4,areas:1,open:0});
 // A size: the tool, a line, a number.
 await page.keyboard.press('Escape');await m.press(tools(page).getByRole('button',{name:'Set a size (D)'}));await m.tapAt({x:c.x+20,y:c.y+60});
 const size=field(page,'');await size.first().fill('30');await size.first().press('Enter');
 const label=page.getByRole('button',{name:'30',exact:true});await expect(label).toBeVisible();
 await m.press(label);await size.first().fill('20');await size.first().press('Enter');await expect(page.getByRole('button',{name:'20',exact:true})).toBeVisible();
 await shot(page,info,'3-plane.png');
 await m.press(tools(page).getByRole('button',{name:'Extrude (Enter)'}));
 const panel=panelOf(page,'Extrude');await exact(panel);await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 await shot(page,info,'4-body.png');
});
const at=async(page:Page,x:number,y:number):Promise<[number,number]>=>{const box=(await page.getByTestId('cad-canvas').boundingBox())!;return [box.x+x,box.y+y];};

test('a pocket whose face is gone says so and is repaired by tapping another face',async({page},info)=>{
 test.setTimeout(400_000);
 // A cut whose sketch names a face the box does not have (as after a change that took the face away).
 // It cannot be built, so the editor opens with it out of date rather than ready.
 const session=createCadSession(),box=addBlock(session,[40,30,20]);
 session.addFaceSketchFeature({source:box,sketch:{profile:{kind:'rectangle',id:'pocket',width:10,depth:6},plane:{face:`${box}:f9`},name:'Pocket'},settings:{operation:'cut',size:3}});
 await page.addInitScript(document=>{if(sessionStorage.getItem('seeded'))return;sessionStorage.setItem('seeded','1');localStorage.setItem('brickwright-cad:standalone:v1',document);},serializeDocument(session.state.document));
 await page.goto('/');await expect(page.locator('#cad-root')).toHaveAttribute('data-state',/ready|error/,{timeout:120_000});
 const m=modelling(page,info);
 await m.press(page.getByRole('button',{name:'Sketch: Pocket'}));
 const panel=panelOf(page,'Extrude or cut');
 await expect(panel).toContainText(/The face Block face 10 is gone\. Choose another face: tap a face\./,{timeout:120_000});
 await expect(panel.getByRole('button',{name:'Apply'})).toBeDisabled();
 await shot(page,info,'9-face-gone.png');
 const top=(await m.faces()).sort((a,b)=>a.y-b.y)[0];await m.tapAt(top);
 await exact(panel);await shot(page,info,'10-repaired.png');
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 expect(await m.volume('Cut in Block')).toBeCloseTo(24000-180,3);
});

test('cuts a pocket up to the bottom face with a floor offset and saves v114',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,session=>{
  const box=addBlock(session,[40,30,20]);
  session.addSketch({kind:'rectangle',id:'r',width:10,depth:10},{name:'PocketSketch',plane:{face:`${box}:f1`}});
 });
 const m=modelling(page,info);
 await m.press(page.getByRole('button',{name:'Extrude or cut: PocketSketch'}));
 const panel=panelOf(page,'Extrude or cut');
 await expect(panel).toBeVisible({timeout:90_000});
 await exact(panel);
 // Select Bottom as End at face and set Offset from face (mm) to -2 (leaving 2 mm floor -> 18 mm cut).
 const endSelect=panel.getByRole('combobox',{name:'End at face'});
 await expect(endSelect).toBeVisible();
 await endSelect.selectOption({label:'Bottom'});
 const offset=panel.getByRole('textbox',{name:'Offset from face (mm)'});
 await expect(offset).toBeVisible();
 await offset.fill('-2');
 await offset.blur();
 await expect(panel).toContainText('cut up to Bottom');
 await exact(panel);
 await m.press(panel.getByRole('button',{name:'Apply'}));
 await expect(panel).toBeHidden({timeout:90_000});
 await ready(page);
 // 40*30*20 - 10*10*18 = 24000 - 1800 = 22200 mm³.
 expect(await m.volume('Cut in Block')).toBeCloseTo(22200,1);
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')||'{}') as {version?:number});
 expect(saved.version).toBe(114);
});
