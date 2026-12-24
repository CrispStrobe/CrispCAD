// SPDX-License-Identifier: BSD-3-Clause
// The Loft panel: sketches in order, a guide curve drawn from outline to outline, the preview, changing it later.
// By mouse on `chromium` and by finger on `ipad`.
import {expect,test} from '@playwright/test';
import type {Page,TestInfo} from '@playwright/test';
import {SketchDraft,emptyDrawing} from '@brickwright/cad-core';
import {modelling,openModel,ready} from './modelling-helpers.js';

test.use({actionTimeout:12_000});
const shot=(page:Page,info:TestInfo,name:string)=>page.screenshot({path:info.outputPath(name)});
const room=async(page:Page,m:ReturnType<typeof modelling>)=>{if(m.touch)for(const name of ['Objects','Properties'])await m.press(page.getByRole('button',{name,exact:true}));};
const command=async(page:Page,m:ReturnType<typeof modelling>,name:string)=>{await m.canvas.focus();await page.keyboard.press('Control+Shift+P');const palette=page.getByRole('dialog',{name:'Command palette'});await palette.getByRole('combobox').fill(name);await page.keyboard.press('Enter');};

test('a loft through two sketches follows a guide curve drawn from one to the other',async({page},info)=>{
 test.setTimeout(180_000);
 await openModel(page,session=>{
  session.addDatumPlane({name:'Up',base:'XY',offset:30});const datum=Object.keys(session.state.document.datumPlanes!)[0];
  session.addSketch({kind:'circle',id:'a',radius:12,segments:64},{name:'Low',plane:'XY'});const high=new SketchDraft(emptyDrawing('b'));high.circle(high.point([0,0]),8);session.addSketch(high.profile,{name:'High',plane:{datum}});
 });
 const m=modelling(page,info);await room(page,m);
 // The guide, on the plane from the side: from the point where Low crosses it to the one of High.
 const tools=page.getByRole('toolbar',{name:'Sketch',exact:true});
 await m.press(page.getByRole('button',{name:'Sketch',exact:true}));await expect(tools).toBeVisible();
 await m.press(tools.getByRole('button',{name:'Choose the plane'}));await m.press(page.locator('.sketch-flyout').getByRole('button',{name:'XZ',exact:true}));
 const marks=async()=>{const d=await page.locator('.sketcher svg path.sketch-edge').getAttribute('d')??'';const ends=[...d.matchAll(/M\s*([-\d.]+)[ ,]([-\d.]+)\s*L\s*([-\d.]+)[ ,]([-\d.]+)/g)].map(x=>x.slice(1).map(Number));return ends.filter((_,i)=>i%2===0).map(e=>({x:(e[0]+e[2])/2,y:(e[1]+e[3])/2}));};
 await expect.poll(async()=>(await marks()).length).toBe(4);await page.waitForTimeout(500);await shot(page,info,'1-crossings.png');
 const right=(await marks()).sort((a,b)=>b.x-a.x).slice(0,2).sort((a,b)=>b.y-a.y);
 await m.press(tools.getByRole('button',{name:'Curve through points'}));
 await m.tapAt(right[0]);await page.waitForTimeout(400);await m.tapAt({x:right[0].x+50,y:(right[0].y+right[1].y)/2});await page.waitForTimeout(400);await m.tapAt(right[1]);
 await m.press(page.locator('.sketch-live').getByRole('button',{name:'Apply'}));await shot(page,info,'2-guide.png');
 await m.press(tools.getByRole('button',{name:'Save the sketch'}));await expect(tools).toBeHidden();
 await command(page,m,'Loft…');const panel=page.getByRole('dialog',{name:'Loft',exact:true});await expect(panel).toBeVisible();
 await expect(panel.getByRole('listitem')).toHaveCount(2);await expect(panel).toHaveAttribute('data-preview','shown',{timeout:60_000});await shot(page,info,'3-plain.png');
 await m.press(panel.getByRole('group',{name:'Guide curves'}).getByRole('button').first());
 await expect(panel).not.toHaveAttribute('data-preview','shown');await expect(panel).toHaveAttribute('data-preview','shown',{timeout:60_000});await expect(panel.getByRole('status')).toHaveText('');await shot(page,info,'4-guided.png');
 await m.press(panel.getByRole('button',{name:'Create loft'}));await expect(panel).toBeHidden({timeout:60_000});
 const guided=await m.volume('Loft');expect(guided).toBeGreaterThan(10_200);
 // Changed later: without the guide, square to both sketches.
 await m.press(page.getByRole('button',{name:'Fit',exact:true}));await page.waitForTimeout(500);await m.tapAt(await m.centre());await expect(m.canvas).toHaveAttribute('data-selected','1');if(m.touch)await m.press(page.getByRole('button',{name:'Properties',exact:true}));
 await m.run('move 0,0,0 0,0,5',/Transform selection/);await m.press(page.getByRole('button',{name:'Edit loft',exact:true}));const edit=page.getByRole('dialog',{name:'Edit loft'});await expect(edit).toBeVisible();
 await m.press(edit.getByRole('group',{name:'Guide curves'}).getByRole('button').first());await m.press(edit.getByRole('button',{name:'Square at the start'}));await expect(edit).toHaveAttribute('data-preview','shown',{timeout:60_000});await shot(page,info,'5-edit.png');
 await m.press(edit.getByRole('button',{name:'Apply',exact:true}));await expect(edit).toBeHidden({timeout:60_000});
 const square=await m.volume('Loft');expect(square).toBeLessThan(guided);
 // A sketch changes, and the loft is rebuilt by itself.
 await m.run('draw-sketch "High" size 20 @8,0',/⌀ 20/);await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:60_000});await page.waitForTimeout(3000);await shot(page,info,'6-rebuilt.png');
 expect(await m.volume('Loft')).toBeGreaterThan(square*1.05);
});

test('four sketches round a middle close into a ring',async({page},info)=>{
 test.setTimeout(180_000);
 await openModel(page,session=>{for(const [name,plane,x] of [['East','XZ',30],['North','YZ',30],['West','XZ',-30],['South','YZ',-30]] as const)session.addSketch({kind:'circle',id:'c',radius:6,segments:64,center:[x,0]},{name,plane});});
 const m=modelling(page,info);await room(page,m);
 await command(page,m,'Loft…');const panel=page.getByRole('dialog',{name:'Loft',exact:true});await expect(panel).toBeVisible();await expect(panel.getByRole('listitem')).toHaveCount(4);
 const ring=panel.getByRole('button',{name:'Closed ring'}),ends=panel.getByRole('button',{name:'Square at the start'});await expect(ring).toHaveAttribute('aria-pressed','false');await expect(ends).toBeVisible();
 await m.press(ring);await expect(ring).toHaveAttribute('aria-pressed','true');await expect(ends).toBeHidden();
 await expect(panel).toHaveAttribute('data-preview','shown',{timeout:60_000});await expect(panel.getByRole('status')).toHaveText('');await shot(page,info,'ring.png');
 await m.press(panel.getByRole('button',{name:'Create loft'}));await expect(panel).toBeHidden({timeout:60_000});
 // A torus of 30 and 6, as a closed cubic through four points runs (.970845 of it).
 const volume=await m.volume('Loft'),torus=2*Math.PI**2*30*36*.970845;expect(Math.abs(volume/torus-1)).toBeLessThan(.02);await shot(page,info,'made.png');
});

test('a straight ring takes a round on every edge',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,session=>{([['East','XZ',10],['North','YZ',10],['West','XZ',-10],['South','YZ',-10]] as const).forEach(([name,plane,at])=>session.addSketch({kind:'outline',id:'p',points:[[at-2,-1.5],[at+2,-1.5],[at+2,1.5],[at-2,1.5]]} as never,{name,plane}));});
 await page.getByRole('button',{name:'Terminal',exact:true}).click();const input=page.getByRole('region',{name:'CAD terminal',exact:true}).getByRole('combobox',{name:'CAD command'});
 const saved=()=>page.evaluate(()=>{const d=JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')!);return d.roots.map((id:string)=>d.nodes[id].kind+' '+id);});
 await input.fill('loft-through East North West South --ring --straight');await input.press('Enter');await expect.poll(async()=>(await saved())[0]??'',{timeout:120_000}).toMatch(/^loft /);
 await input.fill(`fillet 0.4 "${(await saved())[0].slice(5)}"`);await input.press('Enter');await expect.poll(async()=>(await saved())[0],{timeout:120_000}).toMatch(/^exact-feature /);
 await ready(page);await page.waitForTimeout(500);await page.screenshot({path:info.outputPath('ring-round.png')});
});
