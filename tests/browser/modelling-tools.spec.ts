// SPDX-License-Identifier: BSD-3-Clause
// The modelling tools in the view: rounding by the arrow, a size that does not fit, hollowing from the
// menu with the keyboard alone, changing and removing an existing feature, leaving without a change.
// By mouse on `chromium` and by finger on `ipad`.
import {expect,test} from '@playwright/test';
import type {Page} from '@playwright/test';
import {addBlock,modelling,openModel,ready} from './modelling-helpers.js';

const panelOf=(page:Page,name:string)=>page.getByRole('region',{name,exact:true});
const exact=(panel:ReturnType<typeof panelOf>)=>expect(panel).toHaveAttribute('data-phase','exact',{timeout:60_000});
const undo=(page:Page)=>page.getByRole('button',{name:'Undo',exact:true});

test('pull the arrow to round two edges; the preview gives way to the exact result, and it is one Undo step',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,session=>{addBlock(session,[40,30,20]);});
 const m=modelling(page,info);await m.goInside();
 const along=(await m.edges()).filter(edge=>edge.visible);
 await m.chooseEdges(along[0]);await m.press(m.bar.getByRole('button',{name:'Round edges'}));
 const panel=panelOf(page,'Round edges'),arrow=page.getByRole('slider',{name:'Radius'});
 await expect(m.bar).toBeHidden();await exact(panel);await expect(panel).toContainText(/Edge, \d+ mm/);
 // A finger's width away from its edge, 44 px wide, and its number beside it.
 const box=(await arrow.boundingBox())!,number=(await page.locator('.tool-handle-number').boundingBox())!;
 expect(Math.min(box.width,box.height)).toBeGreaterThanOrEqual(44);
 expect(number.x>=box.x+box.width||number.x+number.width<=box.x||number.y>=box.y+box.height||number.y+number.height<=box.y).toBe(true);
 // Undo and Redo can be reached while the tool runs, however narrow the window is.
 for(const name of ['Undo','Redo'])expect(await page.getByRole('button',{name,exact:true}).evaluate(button=>{const box=button.getBoundingClientRect(),top=(button.getRootNode() as ShadowRoot).elementFromPoint(box.left+box.width/2,box.top+box.height/2);return !!top&&button.contains(top);})).toBe(true);
 const before=Number(await arrow.getAttribute('aria-valuenow')),start={x:box.x+box.width/2,y:box.y+box.height/2},view=(await m.canvas.boundingBox())!,c=await m.centre();
 const far=Math.hypot(view.x+c.x-start.x,view.y+c.y-start.y),to={x:start.x+(view.x+c.x-start.x)/far*70,y:start.y+(view.y+c.y-start.y)/far*70};
 await m.drag(start,to,async()=>{
  await expect(panel).toHaveAttribute('data-phase','preview');await expect(panel).toContainText('Quick preview');
  await expect(m.canvas).toHaveAttribute('data-tool-preview','true');
  expect(Number(await arrow.getAttribute('aria-valuenow'))).toBeGreaterThan(before);
 });
 await exact(panel);await expect(m.canvas).not.toHaveAttribute('data-tool-preview',/.*/);
 const radius=Number(await arrow.getAttribute('aria-valuenow')),length=Number(/Edge, ([\d.]+) mm/.exec(await panel.innerText())![1]);
 await m.press(panel.getByRole('button',{name:'Apply'}));
 await expect(panel).toBeHidden({timeout:60_000});await ready(page);
 expect(await m.volume('Fillet of Block')).toBeCloseTo(24000-(1-Math.PI/4)*radius*radius*length,3);
 await m.press(undo(page));await ready(page);
 await expect(page.getByTestId('object-name').or(page.locator('.node-row')).filter({hasText:'Fillet of Block'})).toHaveCount(0);
});

test('a size that does not fit is marked and the largest that fits is offered',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,session=>{addBlock(session,[40,30,20]);});
 const m=modelling(page,info);await m.goInside();
 const edge=(await m.edges()).find(edge=>edge.visible)!;
 await m.chooseEdges(edge);await m.press(m.bar.getByRole('button',{name:'Bevel edges'}));
 const panel=panelOf(page,'Bevel edges');await exact(panel);
 // A digit typed in the view goes into the number; the view does not turn.
 const camera=await m.canvas.getAttribute('data-camera-position');
 await m.canvas.focus();await page.keyboard.type('90');await page.keyboard.press('Enter');
 await expect(panel.getByRole('alert')).toContainText('A width of 90 mm does not fit at these edges.',{timeout:60_000});
 expect(await m.canvas.getAttribute('data-camera-position')).toBe(camera);
 // No preview of what cannot be: the last result that fitted is back.
 await expect(m.canvas).not.toHaveAttribute('data-tool-preview',/.*/);
 await expect(panel.getByRole('button',{name:'Apply'})).toBeDisabled();
 const fix=panel.getByRole('button',{name:/^Largest that fits: [\d.]+ mm$/});await expect(fix).toBeVisible({timeout:60_000});
 const largest=Number(/([\d.]+) mm/.exec((await fix.textContent())!)![1]);expect(largest).toBeGreaterThan(17);
 await m.press(fix);await exact(panel);await expect(panel.getByRole('textbox',{name:'Width'})).toHaveValue(String(largest));
 // Escape leaves the model as it was: no new Undo step.
 await m.canvas.focus();await page.keyboard.press('Escape');await expect(panel).toBeHidden();
 await expect(undo(page)).toBeDisabled();await ready(page);
});

test('hollow a body from the menu with the keyboard alone',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,session=>{addBlock(session,[40,30,20]);});
 const m=modelling(page,info);await m.tapAt(await m.centre());await expect(m.canvas).toHaveAttribute('data-selected','1');
 await page.locator('summary[aria-label="Edit menu"]').focus();await page.keyboard.press('Enter');
 await page.locator('summary[aria-label="Edit menu"]').locator('..').getByRole('button',{name:'Hollow',exact:true}).focus();await page.keyboard.press('Enter');
 const panel=panelOf(page,'Hollow');await expect(panel).toContainText('Tap the face that stays open.',{timeout:60_000});
 await expect(panel.getByRole('button',{name:'Apply'})).toBeDisabled();
 await panel.getByText('More',{exact:true}).focus();await page.keyboard.press('Enter');
 await panel.getByRole('checkbox',{name:'Top',exact:true}).focus();await page.keyboard.press('Space');
 await exact(panel);await expect(panel).toContainText('Open: Top');
 await m.canvas.focus();await page.keyboard.type('2');await page.keyboard.press('Enter');await exact(panel);
 await page.keyboard.press('Enter');await expect(panel).toBeHidden({timeout:60_000});await ready(page);
 expect(await m.volume('Shell of Block')).toBeCloseTo(24000-36*26*18,3);
});

test('tap a rounding to change it, keep the settings of a two-width bevel, and remove it again',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,session=>{addBlock(session,[40,30,20]);});
 const m=modelling(page,info);await m.tapAt(await m.centre());
 await m.run('chamfer 3 "Block" --face +z --distance2 6 --on +z',/Exact chamfer/);await ready(page);
 // From above without perspective: the bevel is the outer 3 mm of the 40 mm.
 await m.press(page.getByRole('button',{name:'Orthographic view',exact:true}));
 await page.getByRole('combobox',{name:'View direction'}).selectOption('top');await m.goInside();
 const sides=(await m.edges()).map(edge=>edge.x),left=Math.min(...sides),right=Math.max(...sides);
 await m.tapAt({x:left+(right-left)*.04,y:(await m.centre()).y});
 const panel=panelOf(page,'Bevel edges');await exact(panel);
 await expect(panel).toContainText('Edges of: Top');await expect(panel.getByRole('textbox',{name:'Width',exact:true})).toHaveValue('3');
 await m.press(panel.getByText('More',{exact:true}));
 await expect(panel.getByRole('combobox',{name:'Shape'})).toHaveValue('width');await expect(panel.getByRole('textbox',{name:'Second width (mm)'})).toHaveValue('6');
 const width=panel.getByRole('textbox',{name:'Width',exact:true});await width.fill('4');await width.press('Enter');await exact(panel);
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:60_000});await ready(page);
 // 4 mm in on the top, 6 mm down the sides: a frustum under the top face.
 const area=(inset:number)=>(40-2*inset)*(30-2*inset),cut=6*(area(0)-(area(0)+4*area(2)+area(4))/6);
 expect(await m.volume('Chamfer of Block')).toBeCloseTo(24000-cut,3);
 await m.press(page.getByRole('button',{name:'Change bevel'}));await exact(panel);
 await m.press(panel.getByRole('button',{name:'Remove'}));await expect(panel).toBeHidden({timeout:60_000});await ready(page);
 expect(await m.volume('Block')).toBeCloseTo(24000,6);
 await m.press(undo(page));await ready(page);expect(await m.volume('Chamfer of Block')).toBeCloseTo(24000-cut,3);
});

test('take a single edge off a finished rounding by tapping it there',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,session=>{addBlock(session,[40,30,20]);});
 const m=modelling(page,info);await m.tapAt(await m.centre());
 await m.run('fillet 3 "Block" --face +z',/Exact fillet/);await ready(page);
 await m.press(page.getByRole('button',{name:'Orthographic view',exact:true}));
 await page.getByRole('combobox',{name:'View direction'}).selectOption('top');await m.goInside();
 const sides=(await m.edges()).map(edge=>edge.x),left=Math.min(...sides),right=Math.max(...sides);
 await m.tapAt({x:left+(right-left)*.035,y:(await m.centre()).y});
 const panel=panelOf(page,'Round edges');await exact(panel);await expect(panel).toContainText('Edges of: Top');
 await m.press(panel.getByRole('button',{name:'Take off this edge · 3 stay'}));
 await expect(panel).toContainText('3 edges');await exact(panel);
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:60_000});await ready(page);
 const listed=await m.run('edges "Fillet of Block"',/edges/);
 // The short left side is sharp again: a straight edge of the block's full depth less the two rounds beside it.
 expect(listed).toMatch(/line · 30 mm/);expect(await m.volume('Fillet of Block')).toBeGreaterThan(24000-(1-Math.PI/4)*9*110-1);
});

test('the tools work in an embedded editor, in a sheet at the bottom, and leave the editor beside it alone',async({page},info)=>{
 test.setTimeout(300_000);
 const touch=!!info.project.use.hasTouch;
 await page.goto('/embedded.html');
 const left=page.locator('#left'),right=page.locator('#right'),canvas=left.getByTestId('cad-canvas');
 for(const editor of [left,right])await expect(editor).toHaveAttribute('data-state','ready',{timeout:120_000});
 const terminal=left.getByRole('region',{name:'CAD terminal',exact:true}),toggle=left.getByRole('button',{name:'Terminal',exact:true}),input=terminal.getByRole('combobox',{name:'CAD command'});
 await toggle.click();await input.fill('box 40,30,20 0,0,10');await input.press('Enter');await expect(left.locator('.node-row')).toHaveCount(1);await toggle.click();
 await expect(left).toHaveAttribute('data-state','ready',{timeout:60_000});
 const fit=left.getByRole('button',{name:'Fit',exact:true});await fit.click();
 const tap=async(x:number,y:number)=>{await canvas.scrollIntoViewIfNeeded();const box=(await canvas.boundingBox())!;if(touch)await page.touchscreen.tap(box.x+x,box.y+y);else await page.mouse.click(box.x+x,box.y+y);};
 const size=(await canvas.boundingBox())!;
 if(await canvas.getAttribute('data-selected')!=='1')await tap(size.width/2,size.height/2);
 await expect(canvas).toHaveAttribute('data-selected','1');await tap(size.width/2,size.height/2);
 await expect(canvas).toHaveAttribute('data-edge-pick-targets',/index/,{timeout:120_000});
 await left.getByRole('button',{name:'Round edges',exact:true}).last().click();
 const panel=left.getByRole('region',{name:'Round edges',exact:true});await expect(panel).toHaveAttribute('data-phase','exact',{timeout:120_000});
 const sheet=(await panel.boundingBox())!,host=(await left.boundingBox())!;
 // Below about 440 px the demo page's editor itself is wider than its panel.
 if(host.width>440){expect(sheet.x).toBeGreaterThanOrEqual(host.x-1);expect(sheet.x+sheet.width).toBeLessThanOrEqual(host.x+host.width+1);}
 if(host.width<=720)expect(sheet.height).toBeLessThanOrEqual(host.height*.5);
 await expect(right.locator('.tool-panel')).toHaveCount(0);
 await panel.getByRole('button',{name:'Apply'}).click();await expect(panel).toBeHidden({timeout:60_000});
 await expect(left.locator('.node-row').first()).toContainText('Fillet of');await expect(right.locator('.node-row')).toHaveCount(0);
});
