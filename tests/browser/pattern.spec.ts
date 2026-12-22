// SPDX-License-Identifier: BSD-3-Clause
import {expect,test} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {readPortableHistory} from '@brickwright/cad-history';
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
