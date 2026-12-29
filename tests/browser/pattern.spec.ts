// SPDX-License-Identifier: BSD-3-Clause
import {expect,test} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {readPortableHistory} from '@brickwright/cad-history';
import {openModel,ready} from './modelling-helpers.js';
import {reveal} from './panels.js';
import {openSketchDialog} from './sketch-helpers.js';

test('pattern a sketch into a row and bolt circle, then Undo and reopen',async({page,hasTouch},info)=>{
 test.setTimeout(120_000);
 const press=(control:ReturnType<typeof page.getByRole>)=>hasTouch?control.tap():control.click();
 await page.goto('/');
 const ready=()=>expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
 await ready();
 const editMenu=page.locator('summary[aria-label="Edit menu"]');
 const pattern=editMenu.locator('..').getByRole('button',{name:'Pattern',exact:true});
 await expect(pattern).toBeHidden();
 await press(editMenu);
 await expect(pattern).toBeDisabled();
 await press(editMenu);
 await openSketchDialog(page);
 const sketch=page.getByRole('dialog',{name:'Sketch and extrusion'});
 await sketch.getByLabel('Profile',{exact:true}).selectOption('circle');
 await sketch.getByLabel('Sketch radius (mm)').fill('2');
 await sketch.getByLabel('Circle center X, Y (mm)').fill('14, 2');
 await press(sketch.getByRole('button',{name:'Create extrusion'}));
 await expect(sketch).toBeHidden();
 await ready();

 await press(editMenu);
 await press(pattern);
 const create=page.getByRole('region',{name:'Pattern body',exact:true});
 await expect(page.getByRole('dialog',{name:'Pattern body'})).toHaveCount(0);
 await create.getByLabel('Total instances').fill('2.5');await create.getByLabel('Total instances').blur();
 await expect(create).toContainText('whole number');
 await create.getByLabel('Total instances').fill('3');await create.getByLabel('Total instances').blur();
 const spacing=create.getByLabel('Spacing (mm)',{exact:true});
 await spacing.fill('12');await spacing.blur();
 await expect(create).toHaveAttribute('data-phase','exact',{timeout:60_000});
 await press(create.getByRole('button',{name:'Apply',exact:true}));
 await expect(create).toBeHidden();
 await ready();

 const edit=page.getByRole('button',{name:'Edit pattern',exact:true});
 await reveal(page,edit,'Properties');
 await press(edit);
 const tool=page.getByRole('region',{name:'Edit pattern',exact:true});
 const mode=tool.getByLabel('Pattern type');
 const axis=tool.getByRole('combobox',{name:'Pattern axis'});
 await mode.selectOption('circular');
 await expect(axis).toHaveValue('Z');
 await tool.getByLabel('Center X (mm)').fill('4');
 await tool.getByLabel('Center Y (mm)').fill('2');
 await tool.getByLabel('Total instances').fill('4');
 await mode.selectOption('linear');
 await expect(tool.getByLabel('Spacing (mm)',{exact:true})).toHaveValue('12');
 await mode.selectOption('circular');
 await expect(tool.getByLabel('Center X (mm)')).toHaveValue('4');
 await expect(tool).toHaveAttribute('data-phase','exact',{timeout:60_000});
 await press(tool.getByRole('button',{name:'Apply',exact:true}));
 await expect(tool).toBeHidden();
 await ready();
 await press(page.getByRole('button',{name:'Undo',exact:true}));
 await ready();
 await press(edit);
 await expect(mode).toHaveValue('linear');
 await expect(tool.getByLabel('Total instances')).toHaveValue('3');
 await press(tool.getByRole('button',{name:'Cancel',exact:true}));
 await press(page.getByRole('button',{name:'Redo',exact:true}));
 await ready();

 const [download]=await Promise.all([
  page.waitForEvent('download'),press(page.getByRole('button',{name:'Save project file',exact:true}))
 ]);
 const project=info.outputPath('bolt-circle.bcad');
 await download.saveAs(project);
 const history=await readPortableHistory(await readFile(project));
 const saved=history.readDocument(history.project.headId);
 const node=saved.nodes[saved.roots[0]];
 if(node.kind!=='pattern')throw Error('Expected a retained Pattern');
 expect(node.pattern).toEqual({mode:'circular',axis:'Z',count:4,center:[4,2],sweep:360});
 expect(saved.nodes[node.source].kind).toBe('extrusion');

 await press(page.getByRole('button',{name:'New project',exact:true}));
 await expect(page.getByTestId('object-name')).toHaveCount(0);
 const chooser=page.waitForEvent('filechooser');
 await press(page.getByRole('button',{name:'Open project',exact:true}));
 await (await chooser).setFiles(project);
 await ready();
 await press(page.getByTestId('object-name').filter({hasText:'Pattern of Extrusion'}));
 await reveal(page,edit,'Properties');
 await press(edit);
 await expect(mode).toHaveValue('circular');
 await expect(tool.getByLabel('Center X (mm)')).toHaveValue('4');
 await expect(tool.getByLabel('Total instances')).toHaveValue('4');
});

test('pattern a body on two axes, save the grid and Undo once',async({page,hasTouch},info)=>{
 test.setTimeout(120_000);
 const press=(control:ReturnType<typeof page.getByRole>)=>hasTouch?control.tap():control.click();
 await openModel(page,s=>{s.add({kind:'box',size:[4,6,8]},{name:'Block'});});
 const block=page.getByTestId('object-name').filter({hasText:/^Block$/});
 await press(block);
 const editMenu=page.locator('summary[aria-label="Edit menu"]');
 await press(editMenu);
 await press(editMenu.locator('..').getByRole('button',{name:'Pattern',exact:true}));
 const tool=page.getByRole('region',{name:'Pattern body',exact:true});
 const second=tool.getByRole('checkbox',{name:'Second direction'});
 const mode=tool.getByLabel('Pattern type');
 const axis=tool.getByLabel('Pattern axis');
 const axis2=tool.getByRole('combobox',{name:'Second axis',exact:true});
 const count2=tool.getByLabel('Second-axis instances');
 const spacing2=tool.getByLabel('Second-axis spacing (mm)',{exact:true});
 const spacing=tool.getByLabel('Spacing (mm)',{exact:true});
 await expect(second).not.toBeChecked();
 await expect(spacing2).toBeHidden();
 const toggle=second.locator('..');
 expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await press(toggle);
 await expect(second).toBeChecked();
 await expect(axis2).toHaveValue('Y');
 await expect(spacing2).toHaveValue('11');
 const count=tool.getByLabel('First-axis instances');
 await count.fill('33');await count.blur();
 await expect(tool).toContainText('at most 64 total instances');
 await count.fill('3');await count.blur();
 await count2.fill('3');await count2.blur();
 await spacing.fill('12');await spacing.blur();
 await spacing2.fill('-14 mm');await spacing2.blur();
 await axis.selectOption('Y');
 await expect(axis2).toHaveValue('X');
 await axis.selectOption('X');
 await mode.selectOption('circular');
 await expect(spacing2).toBeHidden();
 await mode.selectOption('linear');
 await expect(second).toBeChecked();
 await expect(axis2).toHaveValue('Y');
 await expect(spacing).toHaveValue('12');
 await expect(count2).toHaveValue('3');
 await expect(spacing2).toHaveValue('-14 mm');
 await expect(tool).toHaveAttribute('data-phase','exact',{timeout:60_000});
 await press(tool.getByRole('button',{name:'Apply',exact:true}));
 await expect(tool).toBeHidden();
 await ready(page);

 const [download]=await Promise.all([
  page.waitForEvent('download'),press(page.getByRole('button',{name:'Save project file',exact:true})),
 ]);
 const project=info.outputPath('grid.bcad');
 await download.saveAs(project);
 const history=await readPortableHistory(await readFile(project));
 const saved=history.readDocument(history.project.headId);
 expect(saved.version).toBe(115);
 const node=saved.nodes[saved.roots[0]];
 if(node.kind!=='pattern')throw Error('Expected a retained grid pattern');
 expect(node.pattern).toEqual({mode:'linear',axis:'X',count:3,spacing:12,axis2:'Y',count2:3,spacing2:'-14 mm'});
 expect(saved.nodes[node.source].kind).toBe('box');

 const edit=page.getByRole('button',{name:'Edit pattern',exact:true});
 await reveal(page,edit,'Properties');
 await press(edit);
 const edited=page.getByRole('region',{name:'Edit pattern',exact:true});
 await expect(edited.getByRole('checkbox',{name:'Second direction'})).toBeChecked();
 await expect(edited.getByLabel('Second-axis spacing (mm)',{exact:true})).toHaveValue('-14 mm');
 await press(edited.getByRole('button',{name:'Cancel',exact:true}));
 await press(page.getByRole('button',{name:'Undo',exact:true}));
 await ready(page);
 await expect(page.getByTestId('object-name')).toHaveCount(1);
 await expect(block).toBeVisible();
});

test('place a body at sketch points, edit the copy slots and Undo',async({page,hasTouch},info)=>{
 test.setTimeout(120_000);
 const press=(control:ReturnType<typeof page.getByRole>)=>hasTouch?control.tap():control.click();
 let sketchId:string;
 await openModel(page,s=>{
  s.add({kind:'box',size:[4,6,8]},{name:'Bracket',transform:{position:[9,7,5],rotation:[0,0,20],scale:[1,1,1]}});
  s.addSketch({kind:'drawing',id:'other',points:{e:[0,0],f:[20,20]},curves:[]},{name:'Other points'});
  sketchId=s.addSketch({kind:'drawing',id:'layout',points:{a:[10,11],b:[30,2],c:[60,14]},curves:[]},{name:'Mounting layout'});
 });
 await press(page.getByTestId('object-name').filter({hasText:/^Bracket$/}));
 const editMenu=page.locator('summary[aria-label="Edit menu"]');
 await press(editMenu);
 await press(editMenu.locator('..').getByRole('button',{name:'Pattern',exact:true}));
 const creating=page.getByRole('region',{name:'Pattern body',exact:true});
 const mode=(tool:typeof creating)=>tool.getByRole('combobox',{name:'Pattern type',exact:true});
 const point=(tool:typeof creating,name:string)=>tool.getByRole('checkbox',{name,exact:true});
 const apply=(tool:typeof creating)=>tool.getByRole('button',{name:'Apply',exact:true});

 await mode(creating).selectOption('points');
 const sketch=creating.getByRole('combobox',{name:'Sketch',exact:true});
 await sketch.selectOption({label:'Mounting layout'});
 await expect(creating).toContainText('Choose sketch points for the copies.');
 await expect(apply(creating)).toBeDisabled();
 await expect(creating.getByLabel('Total instances')).toBeHidden();
 await expect(creating.locator('.tool-panel-value')).toBeHidden();
 const b=point(creating,'b (30, 2)'),c=point(creating,'c (60, 14)');
 const bRow=b.locator('..');
 expect((await bRow.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await press(bRow);
 await expect(b).toBeChecked();
 await expect(creating).toContainText('Choose 2 to 64 sketch points for the copies');
 await press(c.locator('..'));
 await mode(creating).selectOption('linear');
 await mode(creating).selectOption('points');
 await expect(sketch.locator('option:checked')).toHaveText('Mounting layout');
 await expect(b).toBeChecked();
 await expect(c).toBeChecked();
 await expect(creating).toHaveAttribute('data-phase','exact',{timeout:60_000});
 await press(apply(creating));
 await expect(creating).toBeHidden();
 await ready(page);

 const edit=page.getByRole('button',{name:'Edit pattern',exact:true});
 await reveal(page,edit,'Properties');
 await press(edit);
 const editing=page.getByRole('region',{name:'Edit pattern',exact:true});
 await expect(mode(editing)).toHaveValue('points');
 const editedA=point(editing,'a (10, 11)'),editedB=point(editing,'b (30, 2)'),editedC=point(editing,'c (60, 14)');
 await expect(editedB).toBeChecked();
 await expect(editedC).toBeChecked();
 await press(editedA.locator('..'));
 await press(editedB.locator('..'));
 await expect(editing).toHaveAttribute('data-phase','exact',{timeout:60_000});
 await press(apply(editing));
 await expect(editing).toBeHidden();
 await ready(page);

 const [download]=await Promise.all([
  page.waitForEvent('download'),press(page.getByRole('button',{name:'Save project file',exact:true})),
 ]);
 const project=info.outputPath('sketch-points.bcad');
 await download.saveAs(project);
 const history=await readPortableHistory(await readFile(project));
 const saved=history.readDocument(history.project.headId),node=saved.nodes[saved.roots[0]];
 expect(saved.version).toBe(116);
 if(node.kind!=='pattern')throw Error('Expected a retained sketch-point pattern');
 expect(node.pattern).toEqual({mode:'points',sketch:sketchId!,points:[null,'c','a']});

 await press(page.getByRole('button',{name:'Undo',exact:true}));
 await ready(page);
 await reveal(page,edit,'Properties');
 await press(edit);
 await expect(editedA).not.toBeChecked();
 await expect(editedB).toBeChecked();
 await expect(editedC).toBeChecked();
 await press(editing.getByRole('button',{name:'Cancel',exact:true}));
});
