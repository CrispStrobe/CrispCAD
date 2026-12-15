// SPDX-License-Identifier: BSD-3-Clause
// Sketch on a face, in the view (P14, P40): tap the top of a box, Sketch here, draw on the face itself with its outline
// and 0, 0 shown, drag the middle onto the middle of an edge (it snaps and says so), type the sizes, then cut it in with
// the arrow. No window covers the model. The pocket stays on the top when the box grows. From the menu with the
// keyboard alone, a circle pulled outward. A pocket whose face is gone opens with "Choose another face", and a tap on
// another face repairs it. By mouse on `chromium` and by finger on `ipad`.
import {expect,test} from '@playwright/test';
import type {Page,TestInfo} from '@playwright/test';
import {createCadSession,serializeDocument} from '@brickwright/cad-core';
import {addBlock,modelling,openModel,ready} from './modelling-helpers.js';

const panelOf=(page:Page,name:string)=>page.getByRole('region',{name,exact:true});
const exact=(panel:ReturnType<typeof panelOf>)=>expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});
const shot=(page:Page,info:TestInfo,name:string)=>page.screenshot({path:info.outputPath(name)});
type Target={reason:string;x:number;y:number};
const targets=async(page:Page)=>JSON.parse(await page.locator('.face-sketch-layer').getAttribute('data-targets')??'[]') as Target[];

test('tap the top, sketch on it in the view, snap to an edge, cut a pocket; it stays on the top as the box grows',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,session=>{addBlock(session,[40,30,20]);});
 const m=modelling(page,info);
 // The height is a parameter, so that the box can grow later.
 await m.tapAt(await m.centre());await m.run('param h 20 mm',/h/);await m.run('param drive Block height h',/h/);await ready(page);
 await m.goInside();
 // The top is the face highest up in the view; a tap on it chooses it (the tap that went in may have met an edge).
 const here=m.bar.getByRole('button',{name:'Sketch here'});
 if(!await here.isVisible()){const top=(await m.faces()).sort((a,b)=>a.y-b.y)[0];await m.tapAt(top);}
 await expect(here).toBeVisible({timeout:60_000});
 if(m.touch)expect((await here.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await shot(page,info,'1-face-chosen.png');
 await m.press(here);
 // The sketch is drawn in the view: a panel beside it, no window over the model.
 const sketch=panelOf(page,'Sketch on the face');await expect(sketch).toBeVisible();await expect(sketch).toContainText('On the face: Top');
 await expect(page.getByRole('dialog')).toHaveCount(0);
 const middle=page.getByRole('button',{name:'Middle of the sketch'}),corner=page.getByRole('button',{name:'Corner of the rectangle'});
 await expect(middle).toBeVisible();await expect(corner).toBeVisible();
 for(const handle of [middle,corner])expect(Math.min(...Object.values((await handle.boundingBox())!).slice(2))).toBeGreaterThanOrEqual(44);
 await shot(page,info,'2-sketch-in-view.png');
 // Drag the middle onto the middle of an edge: it snaps there and says so.
 const view=(await m.canvas.boundingBox())!,box=(await middle.boundingBox())!,from={x:box.x+box.width/2,y:box.y+box.height/2};
 const edge=(await targets(page)).filter(target=>target.reason==='edge-middle').sort((a,b)=>b.y-a.y)[0];
 const to={x:view.x+edge.x+3,y:view.y+edge.y-2};
 await m.drag(from,to,async()=>{await expect(page.locator('.face-sketch-snap')).toHaveText('middle of the edge');await shot(page,info,'3-snapped.png');});
 const y=Number(await sketch.getByRole('textbox',{name:'Middle Y (mm)'}).inputValue());expect(Math.abs(y)).toBe(15);
 // Half of it now lies past the face: allowed, drawn hatched, and said in the panel.
 await expect(sketch).toContainText(/5 mm past the (lower|upper) edge: this makes a notch\./);
 await expect(sketch).toHaveAttribute('data-past',/lower|upper/);
 expect(await sketch.getByRole('textbox',{name:'Middle X (mm)'}).inputValue()).toBe('0');
 // 5 mm from the face's left and lower edges, typed (as a finger or the keyboard does it).
 for(const [name,value] of [['Width (mm)','10'],['Height (mm)','6'],['From the left edge (mm)','5'],['From the lower edge (mm)','5']] as const){const input=sketch.getByRole('textbox',{name});await input.fill(value);await input.press('Tab');}
 await expect(sketch).toContainText('Rectangle 10 × 6 mm, middle at -10, -7');
 await shot(page,info,'3b-five-from-the-edges.png');
 const next=sketch.getByRole('button',{name:'Next: extrude or cut'});if(m.touch)expect((await next.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await m.press(next);await expect(sketch).toBeHidden();
 const panel=panelOf(page,'Extrude or cut');
 await exact(panel);await expect(panel).toContainText('Top · cut');
 await shot(page,info,'4-cut-tool.png');
 await m.canvas.focus();await page.keyboard.type('4');await page.keyboard.press('Enter');await exact(panel);
 await shot(page,info,'5-cut-exact.png');
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 expect(await m.volume('Cut in Block')).toBeCloseTo(24000-240,3);
 // One Undo step takes the sketch and the pocket away; Redo brings both back.
 await m.press(page.getByRole('button',{name:'Undo',exact:true}));await ready(page);expect(await m.volume('Block')).toBeCloseTo(24000,3);
 await m.press(page.getByRole('button',{name:'Redo',exact:true}));await ready(page);expect(await m.volume('Cut in Block')).toBeCloseTo(24000-240,3);
 // The box grows to 40 mm high; the pocket goes up with the top (recomputed on the exact kernel).
 await m.run('param h 40 mm',/h = 40|Recompute/);await ready(page);
 await expect.poll(async()=>await m.volume('Cut in Block'),{timeout:120_000}).toBeCloseTo(48000-240,3);
 await shot(page,info,'6-grown.png');
});

test('from the menu with the keyboard alone: a face, a circle on it, moved by arrow keys, and pulled outward',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,session=>{addBlock(session,[40,30,20]);});
 const m=modelling(page,info);await m.tapAt(await m.centre());await expect(m.canvas).toHaveAttribute('data-selected','1');
 await page.locator('summary[aria-label="Edit menu"]').focus();await page.keyboard.press('Enter');
 await page.getByRole('button',{name:'Sketch on a face',exact:true}).focus();await page.keyboard.press('Enter');
 await expect(m.canvas).toHaveAttribute('data-part-pick',/.+/,{timeout:120_000});
 await m.canvas.focus();await page.keyboard.press('ArrowUp');
 const here=m.bar.getByRole('button',{name:'Sketch here'});await expect(here).toBeVisible({timeout:30_000});
 await page.keyboard.press('Enter');await expect(here).toBeFocused();await page.keyboard.press('Enter');
 const sketch=panelOf(page,'Sketch on the face');await expect(sketch).toBeVisible();await expect(sketch).toContainText('On the face:');
 await sketch.getByRole('combobox',{name:'Shape'}).focus();await sketch.getByRole('combobox',{name:'Shape'}).selectOption('circle');
 const diameter=sketch.getByRole('textbox',{name:'Diameter (mm)'});await diameter.focus();await diameter.fill('8');await page.keyboard.press('Tab');
 const x=Number(await sketch.getByRole('textbox',{name:'Middle X (mm)'}).inputValue());
 await page.getByRole('button',{name:'Middle of the sketch'}).focus();await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight');
 await expect(sketch.getByRole('textbox',{name:'Middle X (mm)'})).toHaveValue(String(x+1));
 // 4 mm from the right edge, typed: the circle's middle is 4 + 4 mm in from it.
 const right=sketch.getByRole('textbox',{name:'From the right edge (mm)'});await right.focus();await right.fill('4');await page.keyboard.press('Tab');
 // Left, the diameter and right add up to the face's width (a side of the 40 × 30 × 20 box).
 const left=Number(await sketch.getByRole('textbox',{name:'From the left edge (mm)'}).inputValue());expect([20,30,40]).toContain(left+8+4);
 await shot(page,info,'7-circle-in-view.png');
 await sketch.getByRole('button',{name:'Next: extrude or cut'}).focus();await page.keyboard.press('Enter');
 const panel=panelOf(page,'Extrude or cut');await exact(panel);
 await panel.getByRole('combobox',{name:'Into the face or out of it'}).selectOption('extrude');await exact(panel);
 await m.canvas.focus();await page.keyboard.type('3');await page.keyboard.press('Enter');await exact(panel);
 await shot(page,info,'8-boss-tool.png');
 await page.keyboard.press('Enter');await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 expect(await m.volume('Extrusion on Block')).toBeCloseTo(24000+Math.PI*16*3,2);
});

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
 await expect(panel).toContainText(/The face Block face 10 is gone\. Choose another face: tap a flat face\./,{timeout:120_000});
 await expect(panel.getByRole('button',{name:'Apply'})).toBeDisabled();
 await shot(page,info,'9-face-gone.png');
 const top=(await m.faces()).sort((a,b)=>a.y-b.y)[0];await m.tapAt(top);
 await exact(panel);await shot(page,info,'10-repaired.png');
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 expect(await m.volume('Cut in Block')).toBeCloseTo(24000-180,3);
});
