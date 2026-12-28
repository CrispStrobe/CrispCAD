// SPDX-License-Identifier: BSD-3-Clause
// The two bars in the view (icons only, docked at any side), what a body cannot take, and the design inputs.
import {expect,test} from '@playwright/test';
import type {Page} from '@playwright/test';
import {addShape} from './ui.js';
import {reveal} from './panels.js';
import {modelling} from './modelling-helpers.js';

const start=async(page:Page,shape:string)=>{await page.goto('/');await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');await addShape(page,shape);await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');};
const bars=(page:Page)=>({view:page.getByRole('toolbar',{name:'View controls'}),body:page.getByRole('toolbar',{name:'Body actions'})});
test.setTimeout(150_000);

test('the actions stand under the view controls as icons and move to any side',async({page},info)=>{
 await start(page,'Box');const {view,body}=bars(page),host=page.locator('.viewport').first();await expect(body).toBeVisible();
 const v=(await view.boundingBox())!,b=(await body.boundingBox())!;
 // Under each other where there is room, else side by side: every button can be seen.
 expect(Math.abs(v.x-b.x)<3&&b.y>=v.y+v.height||Math.abs(v.y-b.y)<3&&b.x>=v.x+v.width).toBe(true);expect(await body.evaluate(e=>e.scrollHeight-e.clientHeight)).toBeLessThan(2);
 await expect(body.getByRole('button',{name:'Round',exact:true})).toHaveText('');await expect(body.getByRole('button',{name:'Repair mesh'})).toHaveCount(0);
 await page.screenshot({path:`test-results/bars-left-${info.project.name}.png`});
 const area=(await host.boundingBox())!,grip=(await body.getByRole('button',{name:'Move this bar to another side'}).boundingBox())!;
 await page.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2);await page.mouse.down();await page.mouse.move(area.x+area.width/2,area.y+area.height-30,{steps:6});await page.mouse.up();
 await expect(body).toHaveAttribute('data-dock','bottom');const low=(await body.boundingBox())!;expect(low.width).toBeGreaterThan(low.height);
 await view.getByRole('button',{name:'Move this bar to another side'}).press('ArrowUp');await expect(view).toHaveAttribute('data-dock','top');
 await page.screenshot({path:`test-results/bars-moved-${info.project.name}.png`});
 // A preference of this browser: still there after a reload.
 await page.reload();await expect(view).toHaveAttribute('data-dock','top');await expect(page.locator('.body-bar')).toHaveAttribute('data-dock','bottom');
});

test('the bar for a chosen face is the same: icons only, in the same place, with a grip',async({page},info)=>{
 await start(page,'Box');const {view,body}=bars(page),part=page.getByRole('toolbar',{name:'Edges and faces'}),canvas=page.getByTestId('cad-canvas');
 await canvas.focus();await page.keyboard.press('Enter');await expect(part).toHaveAttribute('data-state','chosen',{timeout:90_000});await page.keyboard.press('ArrowDown');
 await expect(part.getByRole('button',{name:'Sketch here',exact:true})).toHaveText('');await expect(body).toBeHidden();
 const dock=page.locator('.bar-dock[data-side=left]');
 // The face bar is longer than the body bar. At 720 px even the compact stack cannot fit.
 const beside=async()=>{
  const v=(await view.boundingBox())!,box=(await part.boundingBox())!;
  expect(box.width).toBeLessThan(70);
  return box.x>=v.x+v.width&&Math.abs(box.y-v.y)<3;
 };
 await expect.poll(beside).toBe(true);
 await expect(dock).toHaveAttribute('data-beside','');
 if(!info.project.use.hasTouch){
  await page.setViewportSize({width:1280,height:1200});
  await expect.poll(async()=>{
   const v=(await view.boundingBox())!,box=(await part.boundingBox())!;
   return Math.abs(box.x-v.x)<3&&box.y>=v.y+v.height;
  }).toBe(true);
  await expect(dock).not.toHaveAttribute('data-beside','');
  await page.setViewportSize({width:1280,height:720});
  await expect.poll(beside).toBe(true);
 }
 await part.getByRole('button',{name:'Move this bar to another side'}).press('ArrowRight');await expect(part).toHaveAttribute('data-dock','right');
 await page.keyboard.press('Escape');await expect(page.locator('.body-bar')).toHaveAttribute('data-dock','right');
});

test('a Dovetail, a spring, a nut and a knurled grip take a round',async({page},info)=>{
 await start(page,'Dovetail');const {body}=bars(page),m=modelling(page,info),round=body.getByRole('button',{name:'Round',exact:true});
 await expect(round).toHaveAttribute('aria-disabled','false');await expect(body.getByRole('button',{name:'Repair mesh'})).toHaveCount(0);
 await m.press(round);await expect(page.locator('.main[data-tool]')).toBeVisible({timeout:90_000});await page.screenshot({path:`test-results/dovetail-round-${info.project.name}.png`});
 await page.keyboard.press('Escape');
 await start(page,'Spring');await expect(round).toHaveAttribute('aria-disabled','false');
 for(const name of ['Knurl','Nut']){await start(page,name);await expect(round).toHaveAttribute('aria-disabled','false');}
 if(info.project.use.hasTouch)return;
 await page.getByRole('button',{name:'Terminal',exact:true}).click();const input=page.getByRole('region',{name:'CAD terminal',exact:true}).getByRole('combobox',{name:'CAD command'});
 const saved=()=>page.evaluate(()=>{const d=JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')!),n=d.nodes[d.roots.at(-1)];return `${n.name} ${n.kind} ${n.id}`;});
 await expect.poll(saved).toMatch(/^Nut boolean /);await input.fill(`chamfer 0.6 "${(await saved()).split(' ').at(-1)}" --face z`);await input.press('Enter');await expect.poll(saved,{timeout:90_000}).toMatch(/ exact-feature /);
 await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');await page.waitForTimeout(500);await page.screenshot({path:`test-results/nut-bevel-${info.project.name}.png`});
});

test('a heart has one smooth side round each half, and its whole front takes a round',async({page},info)=>{
 await start(page,'Heart');const {body}=bars(page),m=modelling(page,info);
 await m.press(body.getByRole('button',{name:'Round',exact:true}));const tool=page.locator('.main[data-tool]');await expect(tool).toBeVisible({timeout:90_000});await page.waitForTimeout(1500);
 await page.screenshot({path:`test-results/heart-edges-${info.project.name}.png`});await page.keyboard.press('Escape');await expect(tool).toHaveCount(0);
 if(info.project.use.hasTouch)return;
 await page.getByRole('button',{name:'Terminal',exact:true}).click();const input=page.getByRole('region',{name:'CAD terminal',exact:true}).getByRole('combobox',{name:'CAD command'});
 const saved=()=>page.evaluate(()=>{const d=JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')!),n=d.nodes[d.roots[0]];return `${d.roots.length} ${n.kind} ${n.id}`;});
 await expect.poll(saved).toMatch(/^1 mesh /);await input.fill(`fillet 1 "${(await saved()).split(' ')[2]}" --face z`);await input.press('Enter');await expect.poll(saved,{timeout:90_000}).toMatch(/^1 exact-feature /);
 await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');await page.waitForTimeout(500);await page.screenshot({path:`test-results/heart-round-${info.project.name}.png`});
});

test('design inputs show a value once, change by dragging and in another unit',async({page},info)=>{
 await start(page,'L bracket');const width=page.getByLabel('Parameter width (mm)',{exact:true});await reveal(page,width,'Properties');await expect(width).toHaveValue('40');
 const depth=page.locator('.design-input').nth(1),a=(await page.locator('.design-input').nth(0).boundingBox())!,b=(await depth.boundingBox())!;expect(Math.abs(a.y-b.y)).toBeLessThan(2);
 await page.screenshot({path:`test-results/design-inputs-${info.project.name}.png`});
 await width.scrollIntoViewIfNeeded();const box=(await width.boundingBox())!;await page.mouse.move(box.x+10,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+50,box.y+box.height/2,{steps:8});await page.mouse.up();
 await expect(width).toHaveValue('45');await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
 await page.getByLabel('Unit of width',{exact:true}).selectOption('cm');await expect(width).toHaveValue('4.5');
 // One step back each.
 const undo=page.getByRole('button',{name:'Undo',exact:true});await undo.click();await expect(width).toHaveValue('45');await undo.click();await expect(width).toHaveValue('40');
});
