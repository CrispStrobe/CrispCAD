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

// A step that cannot be done fails within a minute instead of waiting out the whole test.
test.use({actionTimeout:60_000});
const panelOf=(page:Page)=>page.getByRole('region',{name:'Freeform (prototype)',exact:true});
const exact=(panel:Locator)=>expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});
test.beforeEach(({page})=>{page.on('pageerror',error=>console.log('page error:',error.message));page.on('console',message=>{if(message.type()==='error')console.log('console error:',message.text());});});
async function menu(page:Page,m:ReturnType<typeof modelling>,label:string){
 const summary=page.locator('summary[aria-label="Edit menu"]');
 if(!await summary.evaluate(node=>(node.parentElement as HTMLDetailsElement).open))await m.press(summary);
 await m.press(page.locator(`details[open] button[data-command][aria-label="${label}"]`).last());
}
/** A point of the cage that no other target covers: `wanted` when it is free, else the free one nearest to it on the screen
 * (after a new ring, points of neighbouring rows can lie on each other from this side). */
async function freePoint(layer:Locator,wanted:string):Promise<Locator>{
 const found=await layer.evaluate((root,wanted)=>{
  const free=[...root.querySelectorAll<SVGCircleElement>('[data-point]')].map(c=>{const b=c.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;return {at:c.dataset.point!,x,y,free:(root.getRootNode() as Document|ShadowRoot).elementFromPoint(x,y)===c};});
  const own=free.find(p=>p.at===wanted)!;if(own?.free)return wanted;
  return free.filter(p=>p.free).sort((a,b)=>Math.hypot(a.x-own.x,a.y-own.y)-Math.hypot(b.x-own.x,b.y-own.y))[0]?.at??wanted;
 },wanted);
 return layer.locator(`[data-point="${found}"]`);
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
 await expect(panel).toContainText('Prototype');await expect(panel).toContainText('48000.0 mm³');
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
 const point=await freePoint(layer,'1,2');await m.press(point);await expect(panel).toContainText(/Point: row \d of 3, column \d of 8\./);
 const p=await middle(point);
 await m.drag(p,{x:p.x+50,y:p.y-10},async()=>{await s.take('point-drag-preview');},12);
 await exact(panel);await s.take('point-exact');
 // The arrows: Z lifts the point.
 const z=page.locator('.tool-handle-layer[data-axis=Z] .tool-handle');await expect(z).toBeVisible();
 const zFrom=await middle(z);await m.drag(zFrom,{x:zFrom.x,y:zFrom.y-30});await exact(panel);await s.take('point-z-arrow');
 // An upright corner edge starts creased (crisp box default): Make smooth uncreases it, Crease restores it.
 const edge=layer.locator('[data-edge^="column:4:"]').first();await m.press(edge);
 await expect(panel).toContainText('(creased)');
 await panel.getByRole('button',{name:'Make smooth',exact:true}).click();await exact(panel);
 await panel.getByRole('button',{name:'Crease',exact:true}).click();await exact(panel);
 await expect(panel).toContainText('(creased)');await s.take('crease');
 // Optional user setting: Combined manipulator switches between separate arrows and one compact gizmo.
 await m.press(panel.getByRole('checkbox',{name:'Combined manipulator',exact:true}));
 await expect(panel).toHaveAttribute('data-manipulator','combined');
 await expect(layer.locator('[data-gizmo="combined"]')).toBeVisible();
 await m.press(panel.getByRole('checkbox',{name:'Combined manipulator',exact:true}));
 await expect(panel).toHaveAttribute('data-manipulator','separate');
 // A face: a new ring of points through it.
 const face=layer.locator('[data-face^="0,"]').first();await m.press(face);
 await m.press(panel.getByRole('button',{name:'Add a ring',exact:true}));await exact(panel);
 await expect(layer.locator('[data-point^="3,"]').first()).toBeAttached();await s.take('loop-added');
 // Mirror: the partner across the middle moves along.
 await m.press(panel.getByRole('checkbox',{name:/Mirror/}));
 const right=await freePoint(layer,'1,3');await m.press(right);const r=await middle(right);
 await m.drag(r,{x:r.x+30,y:r.y},undefined,8);await exact(panel);await s.take('mirror');
 const speed=await speedOf(panel);console.log('freeform speed',info.project.name,JSON.stringify(speed));
 expect(speed.updates).toBeGreaterThan(10);
 // Added to the model: an exact body, one Undo step.
 await m.press(panel.getByRole('button',{name:'Add to model',exact:true}));await expect(panel).toBeHidden();await ready(page);
 await s.take('added-to-model');
 const measured=await m.run('measure exact Freeform',/volume/);expect(measured).toMatch(/volume [\d.]+ mm³/);
 const printable=await m.run('check fdm Freeform',/^(?!\s*›)[\s\S]*(Freeform|FDM)/);expect(printable).not.toMatch(/^Usage/);console.log('printability',printable.slice(0,400));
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
 // A middle point pulled up by its Z arrow shows the live preview; Undo takes it back. Then the four middle points go up by
 // 6 mm each, typed into the Z arrow's number: a dome. (At 10 mm the creased sheet's two layers are 10 % off the thickness and
 // the prototype refuses it, as it should; see docs/FREEFORM.md.)
 {
  await m.press(await freePoint(layer,'2,2'));
  const z=page.locator('.tool-handle-layer[data-axis=Z] .tool-handle');const zFrom=await middle(z);
  await m.drag(zFrom,{x:zFrom.x,y:zFrom.y-60},async()=>{await expect(panel).toHaveAttribute('data-phase','preview');await s.take('dome-preview');});await exact(panel);
  await m.press(panel.getByRole('button',{name:'Undo',exact:true}));await exact(panel);
 }
 for(const at of ['1,1','1,2','2,1','2,2']){
  await m.press(await freePoint(layer,at));await expect(panel).toContainText(/Point: row \d of 4, column \d of 4\./);
  const before=await panel.getAttribute('data-volume'),number=page.locator('.tool-handle-layer[data-axis=Z] input');
  await number.fill('6');await number.press('Enter');await expect(panel).not.toHaveAttribute('data-volume',before!,{timeout:90_000});await exact(panel);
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

test('P12d slice 2: start from selection, reach slider, curvature display and cage visibility toggle',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,s=>{s.add({kind:'box',size:[30,20,10]},{name:'Target',transform:{position:[15,10,5],rotation:[0,0,0],scale:[1,1,1]}});});
 const m=modelling(page,info),layer=page.locator('.freeform-layer');
 await m.run('select Target',/Select/);
 await menu(page,m,'Freeform (Prototype)');
 const panel=panelOf(page);await exact(panel);
 // From selection fits the 30 × 20 × 10 box (volume 6000 mm³).
 const fromSel=panel.getByRole('button',{name:'From selection',exact:true});
 await expect(fromSel).toBeEnabled();
 await m.press(fromSel);await exact(panel);
 await expect(panel).toContainText('6000.0 mm³');
 // Reach slider, Curvature display and Show cage toggle.
 const reach=panel.getByLabel('Reach',{exact:true});
 await reach.fill('2');await expect(panel).toHaveAttribute('data-reach','2');
 const curv=panel.getByLabel('Curvature',{exact:true});
 await m.press(curv);await expect(panel).toHaveAttribute('data-curvature','true');
 const showCage=panel.getByLabel('Show cage',{exact:true});
 await m.press(showCage);await expect(layer).toBeHidden();
 await m.press(showCage);await expect(layer).toBeVisible();
 await m.press(panel.getByRole('button',{name:'Cancel',exact:true}));
 await expect(panel).toBeHidden();
});
