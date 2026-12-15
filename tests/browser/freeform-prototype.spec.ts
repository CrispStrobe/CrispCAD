// SPDX-License-Identifier: BSD-3-Clause
// Freeform prototype (P12d): Exact › Freeform (Prototype) opens a cage beside the model. A ring, a point and an edge are
// chosen and moved, a line creased, a loop added, mirror used, and the exact solid added to the model as one Undo step;
// then a flat surface is domed, creased and thickened. By mouse on `chromium` and by finger on `ipad`. The screenshots
// of each step are what the owner looks at (FREEFORM_SHOTS=<dir> copies them there), with the measured preview speed.
import {expect,test} from '@playwright/test';
import type {Locator,Page,TestInfo} from '@playwright/test';
import {copyFile,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {modelling,openModel,ready} from './modelling-helpers.js';

const panelOf=(page:Page)=>page.getByRole('region',{name:'Freeform (prototype)',exact:true});
const exact=(panel:Locator)=>expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});
test.beforeEach(({page})=>{page.on('pageerror',error=>console.log('page error:',error.message));page.on('console',message=>{if(message.type()==='error')console.log('console error:',message.text());});});
async function menu(page:Page,m:ReturnType<typeof modelling>,label:string){
 const summary=page.locator('summary[aria-label="Edit menu"]');
 if(!await summary.evaluate(node=>(node.parentElement as HTMLDetailsElement).open))await m.press(summary);
 await m.press(page.locator(`details[open] button[data-command][aria-label="${label}"]`).last());
}
const middle=async(target:Locator)=>{const box=(await target.boundingBox())!;return {x:box.x+box.width/2,y:box.y+box.height/2};};
function shots(page:Page,info:TestInfo){
 let n=0;const taken:string[]=[];
 return {taken,async take(name:string){n++;const file=info.outputPath(`${String(n).padStart(2,'0')}-${name}.png`);await page.screenshot({path:file});taken.push(file);}};
}
async function keep(info:TestInfo,taken:readonly string[],speed:unknown){
 const into=process.env.FREEFORM_SHOTS;if(!into)return;
 const dir=join(into,info.project.name);await mkdir(dir,{recursive:true});
 for(const file of taken)await copyFile(file,join(dir,file.split('/').pop()!));
 await writeFile(join(dir,`speed-${info.title.replace(/\W+/g,'-')}.json`),JSON.stringify(speed,null,1));
}
const speedOf=async(panel:Locator)=>({previewMeanMs:Number(await panel.getAttribute('data-preview-ms')),previewMaxMs:Number(await panel.getAttribute('data-preview-max-ms')),frameMeanMs:Number(await panel.getAttribute('data-frame-ms')),updates:Number(await panel.getAttribute('data-updates')),exactMs:Number(await panel.getAttribute('data-exact-ms')),buildMs:Number(await panel.getAttribute('data-build-ms')),checkMs:Number(await panel.getAttribute('data-check-ms'))});

test('a box cage: ring, point and edge moved, a crease, a loop, mirror, then added to the model',async({page},info)=>{
 test.setTimeout(600_000);
 await openModel(page,session=>{session.add({kind:'box',size:[20,20,10]},{name:'Block',transform:{position:[60,0,5],rotation:[0,0,0],scale:[1,1,1]}});});
 const m=modelling(page,info),s=shots(page,info),layer=page.locator('.freeform-layer');
 await menu(page,m,'Freeform (Prototype)');
 const panel=panelOf(page);await exact(panel);
 await expect(panel).toContainText('Prototype');await expect(panel).toContainText('44000.0 mm³');
 await s.take('box-cage-exact');
 // The top face: the whole top ring; Size makes it smaller.
 await m.press(layer.locator('[data-ring="2"]'));
 await expect(panel).toContainText('The top face');
 const size=page.locator('.tool-handle-layer[data-axis=size] .tool-handle');await expect(size).toBeVisible();
 // Towards the ring's point (the dot the arrow's line starts at) makes the ring smaller.
 const from=await middle(size),dot=await middle(page.locator('.tool-handle-layer[data-axis=size] svg circle')),gap=Math.hypot(dot.x-from.x,dot.y-from.y)||1;
 await m.drag(from,{x:from.x+(dot.x-from.x)/gap*30,y:from.y+(dot.y-from.y)/gap*30},async()=>{await expect(panel).toHaveAttribute('data-phase','preview');await s.take('top-ring-smaller-preview');},10);
 await exact(panel);await s.take('top-ring-smaller-exact');
 // A point in the middle row, dragged sideways in the plane of the screen: the preview follows the finger.
 const point=layer.locator('[data-point="1,2"]');await m.press(point);await expect(panel).toContainText('Point: row 2 of 3, column 3 of 8.');
 const p=await middle(point);
 await m.drag(p,{x:p.x+50,y:p.y-10},async()=>{await s.take('point-drag-preview');},12);
 await exact(panel);await s.take('point-exact');
 // The arrows: Z lifts the point.
 const z=page.locator('.tool-handle-layer[data-axis=Z] .tool-handle');await expect(z).toBeVisible();
 const zFrom=await middle(z);await m.drag(zFrom,{x:zFrom.x,y:zFrom.y-30});await exact(panel);await s.take('point-z-arrow');
 // An upright edge: Crease makes a sharp edge along its whole line.
 const edge=layer.locator('[data-edge^="column:4:"]').first();await m.press(edge);
 await panel.getByRole('button',{name:'Crease',exact:true}).click();await exact(panel);
 await expect(panel).toContainText('(creased)');await s.take('crease');
 // A face: a new ring of points through it.
 const face=layer.locator('[data-face^="0,"]').first();await m.press(face);
 await m.press(panel.getByRole('button',{name:'Add a ring',exact:true}));await exact(panel);
 await expect(layer.locator('[data-point^="3,"]').first()).toBeAttached();await s.take('loop-added');
 // Mirror: the partner across the middle moves along.
 await m.press(panel.getByRole('checkbox',{name:/Mirror/}));
 const right=layer.locator('[data-point="1,3"]');await m.press(right);const r=await middle(right);
 await m.drag(r,{x:r.x+30,y:r.y},undefined,8);await exact(panel);await s.take('mirror');
 const speed=await speedOf(panel);console.log('freeform speed',info.project.name,JSON.stringify(speed));
 expect(speed.updates).toBeGreaterThan(10);
 // Added to the model: an exact body, one Undo step.
 await m.press(panel.getByRole('button',{name:'Add to model',exact:true}));await expect(panel).toBeHidden();await ready(page);
 await s.take('added-to-model');
 const measured=await m.run('measure exact Freeform',/volume/);expect(measured).toMatch(/volume [\d.]+ mm³/);
 const printable=await m.run('check printability',/Freeform|print/i);console.log('printability',printable.slice(0,400));
 await keep(info,s.taken,speed);
});

test('a flat surface: domed, creased and thickened into a printable solid',async({page},info)=>{
 test.setTimeout(600_000);
 await openModel(page,()=>{});
 const m=modelling(page,info),s=shots(page,info),layer=page.locator('.freeform-layer');
 await menu(page,m,'Freeform (Prototype)');
 const panel=panelOf(page);await exact(panel);
 await m.press(panel.getByRole('button',{name:'Flat surface',exact:true}));await exact(panel);
 await expect(panel).toContainText('4800.0 mm³');await s.take('flat-surface');
 // The four middle points up by the Z arrow: a dome.
 for(const at of ['1,1','1,2','2,1','2,2']){
  await m.press(layer.locator(`[data-point="${at}"]`));
  const z=page.locator('.tool-handle-layer[data-axis=Z] .tool-handle');const zFrom=await middle(z);
  await m.drag(zFrom,{x:zFrom.x,y:zFrom.y-35},at==='2,2'?async()=>{await s.take('dome-preview');}:undefined);await exact(panel);
 }
 await s.take('dome-exact');
 const edge=layer.locator('[data-edge^="column:1:"]').first();await m.press(edge);
 await panel.getByRole('button',{name:'Crease',exact:true}).click();await exact(panel);await s.take('dome-creased');
 const speed=await speedOf(panel);console.log('freeform speed',info.project.name,JSON.stringify(speed));
 await m.press(panel.getByRole('button',{name:'Add to model',exact:true}));await expect(panel).toBeHidden();await ready(page);
 await s.take('sheet-added');
 const measured=await m.run('measure exact Freeform',/volume/);expect(measured).toMatch(/volume [\d.]+ mm³/);
 await keep(info,s.taken,speed);
});
