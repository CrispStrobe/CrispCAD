// SPDX-License-Identifier: BSD-3-Clause
// Distances and diameters on a part made only of CAD Script (document version 57; run it on the `ipad`
// project): placed in the drawing dialog by tapping edges and circles with 44 px controls, saved byte
// for byte as the terminal command `drawing dimension "sheet" …` saves them, replaced and removed in
// the dialog, and marked unavailable, with export blocked, when a parameter moves another hole into place.
import {expect,test} from '@playwright/test';
import type {Locator,Page} from '@playwright/test';
import {createCadSession,createDocument,serializeDocument} from '@brickwright/cad-core';
import {reveal} from './panels.js';
import {saved} from './ui.js';

const STORAGE='brickwright-cad:standalone:v1';
test.describe.configure({timeout:1_200_000});

/** A 60 × 30 × 8 plate, corner at the origin, with three recessed holes in a row. */
const source=(pitch:number,hole='2')=>`let cutter = union(cylinder(${hole},40,32),move([0,0,4],cylinder(2.6,2,32)));
return subtract(move([30,15,4],box(60,30,8)),repeat(3,[${pitch},0,0],move([10,15,4],cutter)));`;
function seed(pitch=10,drawings?:unknown,nodeId?:string,hole?:string){
 const s=createCadSession(createDocument('Feature dimensions'));
 const id=s.addCode({version:1,language:'brickwright-cad-script',source:source(pitch,hole),parameters:{}},'Plate');
 s.saveDrawingSheet({title:'Plate',scale:'1:1',hiddenLines:false,source:{kind:'assembly'},exactEdges:true},undefined,'plate');
 const text=serializeDocument(s.state.document);
 if(!drawings)return text;
 const doc=JSON.parse(text.split(id).join(nodeId!));doc.drawings=drawings;doc.version=59;
 return JSON.stringify(doc);
}
const stored=async(page:Page)=>{await saved(page);return page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),STORAGE);};
async function terminal(page:Page,command:string,done:RegExp){
 const region=page.getByRole('region',{name:'CAD terminal',exact:true});
 if(!await region.isVisible())await page.getByRole('button',{name:'Terminal',exact:true}).click();
 const input=region.getByRole('combobox',{name:'CAD command'}),entries=region.locator('.terminal-entry'),before=await entries.count();
 await input.fill(command);await input.press('Enter');
 await expect.poll(async()=>(await entries.count())>before&&done.test((await entries.last().textContent())??''),{timeout:120_000}).toBe(true);
 return (await entries.last().textContent())??'';
}

test('distances and diameters on a coded part, by touch and by command',async({page},info)=>{
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 await page.addInitScript(([key,value])=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem(key,value);sessionStorage.setItem('seeded','1');}},[STORAGE,seed()] as const);
 await page.goto('/');
 const ready=()=>expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:120_000});
 await ready();
 const open=page.getByRole('button',{name:'Drawing: Plate',exact:true});
 await reveal(page,open,'Objects');await press(open);
 const dialog=page.getByRole('dialog',{name:'Drawing sheet',exact:true}),preview=dialog.getByRole('img',{name:'Drawing preview'});
 await expect(preview).toContainText('Edges: exact B-rep (1 body)',{timeout:120_000});
 const panel=dialog.locator('details.drawing-features'),status=dialog.getByRole('status',{name:'Drawing status',includeHidden:true});
 await press(panel.locator('summary'));
 const type=panel.getByLabel('Model edge dimension type',{exact:true}),add=panel.getByRole('button',{name:'Add edge dimension',exact:true}),feature=panel.getByLabel('Selected feature',{exact:true});
 // The top view's corner is at (24, 75) on paper, at 1:1.
 const tap=async(x:number,y:number)=>{
  await preview.scrollIntoViewIfNeeded();
  const p=await preview.evaluate((svg,[x,y])=>{const q=new DOMPoint(x,210-y).matrixTransform((svg as unknown as SVGSVGElement).getScreenCTM()!);return {x:q.x,y:q.y};},[x,y]);
  if(touch)await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y);
 };
 const annotation=(text:string)=>preview.locator('text',{hasText:new RegExp(`^${text.replace('.','\\.')}$`)});

 // Horizontal distance between the first and third hole.
 await type.selectOption('linear-x');
 await press(add);
 await expect(status).toHaveText('Select the first edge or circle to measure from.');
 await tap(24+10,75+15+2.3);
 await expect(preview.locator('.drawing-model-edge-marker')).toHaveCount(1);
 // The bore and its recess lie under one tap: both are offered, and either can be chosen.
 await expect(feature).toBeVisible();
 const choices=await feature.locator('option').allTextContents();
 expect(choices.filter(text=>/^circle Ø(4|5\.2) at x 10, y 15/.test(text))).toHaveLength(2);
 await feature.selectOption({label:choices.find(text=>text.startsWith('circle Ø4 '))!});
 if(touch)for(const control of [type,add,feature,panel.locator('summary')])expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await tap(24+30,75+15+2.3);
 await expect(preview.locator('.drawing-model-edge-marker')).toHaveCount(2);
 await feature.selectOption({label:(await feature.locator('option').allTextContents()).find(text=>text.startsWith('circle Ø4 at x 30,'))!});
 await expect(status).toContainText('Pick where to place the distance.');
 await tap(60,120);
 await expect(annotation('20 mm')).toBeVisible();
 // The plate's height in the top view, between two edges, and a bore.
 await type.selectOption('linear-y');
 await press(add);await tap(24+50,75);await tap(24+50,75+30);await tap(94,90);
 await expect(annotation('30 mm')).toBeVisible();
 // Its text runs along the line, readable from the right.
 await expect(annotation('30 mm')).toHaveAttribute('transform',/^rotate\(-90 /);
 await type.selectOption('diameter');
 await press(add);await tap(24+20,75+15+2);
 await feature.selectOption({label:(await feature.locator('option').allTextContents()).find(text=>text.startsWith('circle Ø4 '))!});
 await tap(100,100);
 await expect(annotation('Ø4 mm')).toBeVisible();
 const edit=panel.getByRole('button',{name:'Edit distance 2 · Horizontal distance',exact:true});
 await expect(edit).toBeVisible();
 if(touch)for(const control of [edit,panel.getByRole('button',{name:'Remove edge dimension 2',exact:true})]){const box=(await control.boundingBox())!;expect(Math.min(box.height,box.width)).toBeGreaterThanOrEqual(44);}
 await press(dialog.getByRole('button',{name:'Save drawing sheet',exact:true}));
 await expect(dialog).toBeHidden();
 const byDialog=await stored(page),sheet=byDialog.drawings[0];
 expect(byDialog.version).toBe(59);
 expect(sheet.distanceDimensions).toHaveLength(2);

 // The same distance by command: the same fields, order and values (only the id differs).
 const [distance]=sheet.distanceDimensions,body=byDialog.roots[0];
 const anchors=await terminal(page,'drawing anchors plate view top kind circle near 30,15 limit 2',/circle:/);
 expect(anchors).toContain(`circle:${body}:top:30,15,`);
 const z=distance.from.curve.center[2];
 expect(await terminal(page,`drawing dimension plate linear-x circle:Plate:top:10,15,${z}:r2 circle:Plate:top:30,15,${z}:r2 at ${distance.at.join(',')}`,/Dimension|Error|Choose|not/)).toBe('Dimension 4 on Plate.');
 const byCommand=(await stored(page)).drawings[0].distanceDimensions[2];
 expect(JSON.stringify({...byCommand,id:distance.id})).toBe(JSON.stringify(distance));

 // Remove the copy in the dialog; export is possible.
 await reveal(page,open,'Objects');await press(open);
 await expect(annotation('20 mm')).toHaveCount(2,{timeout:120_000});
 const pdf=dialog.getByRole('button',{name:'Export drawing PDF',exact:true});
 await expect(pdf).toBeEnabled();
 if(!await panel.getAttribute('open'))await press(panel.locator('summary'));
 await press(panel.getByRole('button',{name:'Remove edge dimension 4',exact:true}));
 await expect(annotation('20 mm')).toHaveCount(1);
 await press(dialog.getByRole('button',{name:'Save drawing sheet',exact:true}));
 await expect(dialog).toBeHidden();

 // Twice the pitch, and the holes' call written differently: the second hole now lies where the third was, but
 // these are other faces than the ones dimensioned, so it is not taken for it.
 const drawings=(await stored(page)).drawings;
 await page.evaluate(([key,value])=>localStorage.setItem(key,value),[STORAGE,seed(20,drawings,body,'4/2')] as const);
 await page.reload();await ready();
 await reveal(page,open,'Objects');await press(open);
 await expect(status).toHaveText('Repair or remove unavailable drawing dimensions before exporting.',{timeout:120_000});
 await expect(annotation('20 mm')).toHaveCount(0);
 await expect(annotation('30 mm')).toBeVisible();
 await expect(pdf).toBeDisabled();
 if(!await panel.getAttribute('open'))await press(panel.locator('summary'));
 await expect(panel.getByText('Anchor unavailable').first()).toBeVisible();
});
