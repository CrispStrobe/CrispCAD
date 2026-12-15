// SPDX-License-Identifier: BSD-3-Clause
// File › Import STEP with "Recognise features" (P36): the dialog after choosing the file, the list of what was
// recognised, the Parameters button that edits a hole's diameter, one Undo step; by mouse and by finger.
import {readFileSync} from 'node:fs';
import {expect,test} from '@playwright/test';

test('import a STEP part with its features recognised, see them listed and edit a hole\'s diameter',async({page},info)=>{
 test.setTimeout(300_000);
 const touch=!!info.project.use.hasTouch,press=async(target:ReturnType<typeof page.locator>)=>{if(touch)await target.tap();else await target.click();};
 await page.goto('/');
 const root=page.locator('#cad-root'),ready=()=>expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});
 await ready();
 const iterations=await page.getByLabel('Model iteration',{exact:true}).locator('option').count();

 await press(page.locator('summary[aria-label="File menu"]'));
 const chooser=page.waitForEvent('filechooser');
 await press(page.getByRole('button',{name:'Import STEP as exact bodies…',exact:true}));
 await (await chooser).setFiles({name:'lab-plate.step',mimeType:'model/step',buffer:readFileSync('tests/fixtures/step-features/lab-plate.step')});

 const dialog=page.getByRole('dialog',{name:'Import STEP file'});
 await expect(dialog).toContainText('lab-plate.step');
 const option=dialog.locator('.step-import-option');
 if(touch)expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await press(dialog.getByRole('checkbox',{name:'Recognise features'}));
 await page.screenshot({path:`test-results/step-features-dialog-${info.project.name}.png`});
 await press(dialog.getByRole('button',{name:'Import',exact:true}));

 // What was recognised, body by body.
 const results=dialog.getByRole('list',{name:'Recognised features'});
 await expect(results).toContainText('Hole: 4 × Ø6.6 mm, through · parameters hole1_d',{timeout:180_000});
 await expect(results).toContainText('rebuilt from features, matching the imported solid');
 await expect(results).toContainText('rounded corners R5 mm in the sketch');
 await ready();
 await page.screenshot({path:`test-results/step-features-result-${info.project.name}.png`});
 expect(await page.getByLabel('Model iteration',{exact:true}).locator('option').count()).toBe(iterations+1);
 const parametersButton=dialog.getByRole('button',{name:'Parameters…',exact:true});
 if(touch)for(const b of [parametersButton,dialog.getByRole('button',{name:'Close',exact:true})])expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);

 // The hole's diameter is a parameter: 8 mm instead of 6.6 mm.
 await press(parametersButton);
 const parameters=page.getByRole('dialog',{name:'Model parameters',exact:true});
 await expect(parameters).toBeVisible();
 const expression=parameters.getByLabel('Parameter expression',{exact:true}).first();
 await expect(expression).toHaveValue('6.6 mm');
 await expression.fill('8 mm');
 await press(parameters.getByRole('button',{name:'Apply parameters',exact:true}));
 await ready();
 await page.screenshot({path:`test-results/step-features-edited-${info.project.name}.png`});
 await press(parameters.getByRole('button',{name:'Close parameters',exact:true}));
 expect(await page.getByLabel('Model iteration',{exact:true}).locator('option').count()).toBe(iterations+2);
});
