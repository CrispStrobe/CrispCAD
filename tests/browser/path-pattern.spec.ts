// SPDX-License-Identifier: BSD-3-Clause
import {expect,test} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {createCadSession,createDocument,serializeDocument} from '@brickwright/cad-core';
import {readPortableHistory} from '@brickwright/cad-history';
import {reveal} from './panels.js';

test('a body is repeated along a curve, evenly or at a distance, and edited again',async({page,hasTouch},info)=>{
 test.setTimeout(150_000);
 const press=(control:ReturnType<typeof page.getByRole>)=>hasTouch?control.tap():control.click(),ready=()=>expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
 const session=createCadSession(createDocument());session.add({kind:'box',size:[4,8,12]},{name:'Post',transform:{position:[60,40,6],rotation:[0,0,0],scale:[1,1,1]}});
 session.addSketch({kind:'space',id:'c',points:[{at:[0,0,0]},{at:[60,0,0],radius:15},{at:[60,40,0]}]},{name:'Way'});session.addSketch({kind:'circle',id:'r',radius:200,segments:64},{name:'Far ring'});
 await page.goto('/');await ready();
 const chooser=page.waitForEvent('filechooser');await press(page.getByRole('button',{name:'Open project',exact:true}));
 await (await chooser).setFiles({name:'way.json',mimeType:'application/json',buffer:Buffer.from(serializeDocument(session.state.document))});await ready();
 await press(page.getByTestId('object-name').filter({hasText:'Post'}));
 const canvas=page.locator('.viewport canvas[data-mode]'),status=page.getByRole('status',{name:'Editor status',exact:true});
 // Zoom tightly onto Post first so pattern copies along Way land outside the current view.
 await press(page.getByRole('button',{name:'Fit',exact:true}));
 const zoomedIn=Number(await canvas.getAttribute('data-camera-zoom'));
 const menu=page.locator('summary[aria-label="Edit menu"]');await press(menu);await press(menu.locator('..').getByRole('button',{name:'Pattern',exact:true}));
 const tool=page.getByRole('region',{name:'Pattern body',exact:true});await tool.getByLabel('Pattern type').selectOption('path');
 // The nearest line, from the end where the body stands.
 await expect(tool.getByRole('combobox',{name:'Line',exact:true}).locator('option:checked')).toHaveText('Way');await expect(tool.getByLabel('From the other end')).toBeChecked();
 await expect(tool.getByLabel('Spacing (mm)',{exact:true})).toBeHidden();await expect(tool).toHaveAttribute('data-phase','exact',{timeout:60_000});
 // Evenly spaced along a line has no drag arrow, and the view zooms out to show copies that landed outside it.
 await expect(status).not.toContainText('Drag the arrow');
 await expect.poll(async()=>Number(await canvas.getAttribute('data-camera-zoom'))).toBeGreaterThan(zoomedIn*1.5);
 await page.screenshot({path:info.outputPath('along.png')});
 await tool.getByRole('combobox',{name:'Copies',exact:true}).selectOption('distance');const spacing=tool.getByLabel('Spacing (mm)',{exact:true});await expect(spacing).toBeVisible();
 await expect(status).toContainText('Drag the arrow');
 await spacing.fill('90');await spacing.blur();await expect(tool).toContainText('4 copies 90 mm apart need 270 mm');
 await spacing.fill('20');await spacing.blur();await tool.getByLabel('Turn with the line').uncheck();await expect(tool).toHaveAttribute('data-phase','exact',{timeout:60_000});
 await press(tool.getByRole('button',{name:'Apply',exact:true}));await expect(tool).toBeHidden();await ready();
 const edit=page.getByRole('button',{name:'Edit pattern',exact:true});await reveal(page,edit,'Properties');await press(edit);
 const again=page.getByRole('region',{name:'Edit pattern',exact:true});await expect(again.getByLabel('Pattern type')).toHaveValue('path');await expect(again.getByLabel('Spacing (mm)',{exact:true})).toHaveValue('20');
 await expect(again.getByLabel('Turn with the line')).not.toBeChecked();await again.getByRole('combobox',{name:'Copies',exact:true}).selectOption('even');await again.getByLabel('Total instances').fill('6');await again.getByLabel('Total instances').blur();
 await expect(again).toHaveAttribute('data-phase','exact',{timeout:60_000});await page.screenshot({path:info.outputPath('edited.png')});
 await press(again.getByRole('button',{name:'Apply',exact:true}));await expect(again).toBeHidden();await ready();
 const [download]=await Promise.all([page.waitForEvent('download'),press(page.getByRole('button',{name:'Save project file',exact:true}))]);const file=info.outputPath('way.bcad');await download.saveAs(file);
 const history=await readPortableHistory(await readFile(file)),saved=history.readDocument(history.project.headId),node=saved.nodes[saved.roots[0]];if(node.kind!=='pattern')throw Error('Expected a pattern');
 expect(node.pattern).toEqual({mode:'path',path:Object.values(saved.sketches!).find(s=>s.name==='Way')!.id,count:6,reverse:true,fixed:true});
});

test('without a line it says what is missing',async({page,hasTouch})=>{
 const press=(control:ReturnType<typeof page.getByRole>)=>hasTouch?control.tap():control.click();
 await page.goto('/');await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
 const chooser=page.waitForEvent('filechooser');await press(page.getByRole('button',{name:'Open project',exact:true}));
 const session=createCadSession(createDocument());session.add({kind:'box',size:[4,8,12]},{name:'Post'});await (await chooser).setFiles({name:'post.json',mimeType:'application/json',buffer:Buffer.from(serializeDocument(session.state.document))});
 await press(page.getByTestId('object-name').filter({hasText:'Post'}));
 const menu=page.locator('summary[aria-label="Edit menu"]');await press(menu);await press(menu.locator('..').getByRole('button',{name:'Pattern',exact:true}));
 const tool=page.getByRole('region',{name:'Pattern body',exact:true});await tool.getByLabel('Pattern type').selectOption('path');
 await expect(tool).toContainText('Draw a line first');await expect(tool.getByRole('button',{name:'Apply',exact:true})).toBeDisabled();
 await tool.getByLabel('Pattern type').selectOption('linear');await expect(tool.getByLabel('Spacing (mm)',{exact:true})).toBeVisible();
});

test('patterns a body and builds a pipe along a line drawn on a flat face of a body',async({page,hasTouch},info)=>{
 test.setTimeout(150_000);
 const press=(control:ReturnType<typeof page.getByRole>)=>hasTouch?control.tap():control.click(),ready=()=>expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
 const session=createCadSession(createDocument());
 const plate=session.add({kind:'box',size:[60,40,12]},{name:'Plate',transform:{position:[0,0,6],rotation:[0,0,0],scale:[1,1,1]}});
 session.add({kind:'box',size:[4,4,8]},{name:'Pin',transform:{position:[-20,0,16],rotation:[0,0,0],scale:[1,1,1]}});
 const face=`${plate}:f1`;
 const railId=session.addSketch({kind:'drawing',id:'frail',points:{a:[-20,0],b:[20,0]},curves:[{id:'c1',kind:'line',from:'a',to:'b'}]},{name:'FaceRail',plane:{face}});
 await page.goto('/');await ready();
 const chooser=page.waitForEvent('filechooser');await press(page.getByRole('button',{name:'Open project',exact:true}));
 await (await chooser).setFiles({name:'face-way.json',mimeType:'application/json',buffer:Buffer.from(serializeDocument(session.state.document))});await ready();

 // 1) Pattern Pin along FaceRail (drawn on top face of Plate).
 await press(page.getByTestId('object-name').filter({hasText:'Pin'}));
 const editMenu=page.locator('summary[aria-label="Edit menu"]');await press(editMenu);await press(editMenu.locator('..').getByRole('button',{name:'Pattern',exact:true}));
 const tool=page.getByRole('region',{name:'Pattern body',exact:true});
 await expect(tool).toBeVisible({timeout:60_000});
 await tool.getByLabel('Pattern type').selectOption('path');
 await expect(tool.getByRole('combobox',{name:'Line',exact:true}).locator('option:checked')).toHaveText('FaceRail');
 await expect(tool).toHaveAttribute('data-phase','exact',{timeout:60_000});
 await press(tool.getByRole('button',{name:'Apply',exact:true}));
 await expect(tool).toBeHidden();await ready();

 // 2) Build a pipe along the same face sketch via the Pipe along it action in Sketches.
 const pipeBtn=page.getByRole('button',{name:'Pipe along it',exact:true});
 await reveal(page,pipeBtn,'Objects');
 await press(pipeBtn);
 const sweep=page.getByRole('dialog',{name:'Sweep along path',exact:true});
 await expect(sweep).toBeVisible();
 await expect(sweep.getByLabel('Path')).toHaveValue(railId);
 await sweep.getByLabel('Diameter (mm)').fill('4');
 await expect(sweep).toHaveAttribute('data-preview','shown',{timeout:60_000});
 await press(sweep.getByRole('button',{name:'Create sweep',exact:true}));
 await expect(sweep).toBeHidden();await ready();

 // 3) Save project and confirm v113 face frame, pattern, and pipe all persisted cleanly.
 const [download]=await Promise.all([page.waitForEvent('download'),press(page.getByRole('button',{name:'Save project file',exact:true}))]);
 const file=info.outputPath('face-way.bcad');await download.saveAs(file);
 const history=await readPortableHistory(await readFile(file)),saved=history.readDocument(history.project.headId);
 expect(saved.version).toBe(113);
 const savedSketch=Object.values(saved.sketches!).find(s=>s.name==='FaceRail')!;
 expect(savedSketch.plane).toMatchObject({face,frame:{body:plate}});
 expect(Object.values(saved.nodes).some(n=>n.kind==='pattern'&&n.pattern.mode==='path'&&n.pattern.path===savedSketch.id)).toBe(true);
 expect(Object.values(saved.nodes).some(n=>n.kind==='code'&&n.sweep?.path===savedSketch.id)).toBe(true);
});
