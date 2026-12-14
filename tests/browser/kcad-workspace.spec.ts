// SPDX-License-Identifier: BSD-3-Clause
import {test,expect} from '@playwright/test';
import type {Locator} from '@playwright/test';

test('write kernelCAD code with a live preview, update its parts, and confirm non-commercial use',async({page},info)=>{
 test.setTimeout(150_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 await page.goto('/');
 await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:120_000});
 const names=page.getByTestId('object-name'),palette=page.getByRole('dialog',{name:'Command palette'});
 const command=async(search:string,name:string)=>{await press(page.getByRole('button',{name:'Command palette',exact:true}));await palette.getByRole('combobox',{name:'Search CAD commands'}).fill(search);await press(palette.getByRole('option',{name}).first());};
 const before=await names.count();

 // From the CAD Script workspace, the language switch opens kernelCAD.
 await command('code workspace','Code workspace');
 await expect(page.getByRole('dialog',{name:'CAD code workspace'}).getByRole('button',{name:'Create code object'})).toBeInViewport({ratio:1});
 await page.getByRole('dialog',{name:'CAD code workspace'}).getByRole('combobox',{name:'Language'}).selectOption('kcad');
 const workspace=page.getByRole('dialog',{name:'kernelCAD script workspace'}),source=workspace.getByRole('textbox',{name:'kernelCAD source'}),status=workspace.getByRole('status');
 await expect(status).toContainText('Preview ready',{timeout:120_000});
 await expect(workspace).toContainText('2 parts');
 await expect(workspace.getByRole('img')).toBeVisible();
 await info.attach('workspace',{body:await page.screenshot({path:process.env.CAD_SHOTS?`${process.env.CAD_SHOTS}/kcad.png`:undefined}),contentType:'image/png'});

 // The footer with the main button stays in the window, however long the source is.
 for(const name of ['Create parts','Preview code'])await expect(workspace.getByRole('button',{name})).toBeInViewport({ratio:1});

 // A parameter field and the source both rebuild the preview; nothing is in the model yet.
 const volume=workspace.locator('.code-preview-pane > p'),first=await volume.textContent();
 await workspace.getByRole('spinbutton',{name:'Code parameter width'}).fill('80');
 await expect(volume).not.toHaveText(first!,{timeout:60_000});
 await expect(names).toHaveCount(before);
 await press(workspace.getByRole('button',{name:'Create parts'}));
 await expect(names).toHaveCount(before+2,{timeout:60_000});

 // Update replaces the same parts; a mistake is named with its line and changes nothing.
 await source.fill("return box(10, 10, 10);");
 await press(workspace.getByRole('button',{name:'Update parts'}));
 await expect(names).toHaveCount(before+1,{timeout:60_000});
 await source.fill("const a = 1;\nreturn bax(10, 10, 10);");
 await expect(status).toContainText(/Line 2, column 8: .*bax/,{timeout:60_000});
 await expect(names).toHaveCount(before+1);

 // A non-commercial licence asks first; declining creates nothing.
 await source.fill("meta({ title: 'Vase', author: 'Ada', license: 'CC-BY-NC-4.0' });\nreturn box(5, 5, 5);");
 await expect(status).toContainText('Preview ready',{timeout:60_000});
 const ask=page.getByRole('dialog',{name:'Non-commercial use only'});
 await press(workspace.getByRole('button',{name:'Update parts'}));
 await expect(ask).toContainText('Vase (CC-BY-NC-4.0)');
 for(const name of ['Cancel','My use is non-commercial'])if(touch)expect((await ask.getByRole('button',{name}).boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await press(ask.getByRole('button',{name:'Cancel'}));await expect(status).toContainText('Not created.');
 await press(workspace.getByRole('button',{name:'Update parts'}));await press(ask.getByRole('button',{name:'My use is non-commercial'}));
 await expect(status).toContainText('In the model',{timeout:60_000});
 await press(workspace.getByRole('button',{name:'Close code'}));

 // The licence is listed with the project.
 await press(page.locator('summary[aria-label="File menu"]'));await press(page.getByRole('button',{name:'Source and licence…',exact:true}));
 const licences=page.getByRole('dialog',{name:'Source and licence'});
 await expect(licences).toContainText('Vase · Ada · CC-BY-NC-4.0');await expect(licences).toContainText('Do not sell');
 await info.attach('licences',{body:await page.screenshot({path:process.env.CAD_SHOTS?`${process.env.CAD_SHOTS}/licences.png`:undefined}),contentType:'image/png'});
 await press(licences.getByRole('button',{name:'Close'}));

 // Exporting asks again, then writes one 3MF with the credits inside.
 await press(page.locator('summary[aria-label="File menu"]'));await press(page.getByRole('button',{name:'Export…',exact:true}));
 const exporting=page.getByRole('dialog',{name:'Export model'});
 await exporting.getByRole('combobox',{name:'Export format'}).selectOption('3mf');await expect(exporting).toContainText('Do not sell');
 await exporting.getByRole('textbox',{name:'Changes since insertion'}).fill('unchanged');
 await press(exporting.getByRole('button',{name:'Export',exact:true}));
 await expect(ask).toContainText('Vase (CC-BY-NC-4.0)');
 const download=page.waitForEvent('download');await press(ask.getByRole('button',{name:'My use is non-commercial'}));
 expect((await download).suggestedFilename()).toMatch(/\.3mf$/);await expect(exporting).toBeHidden();
});

test('a kernelCAD script with a fillet and a shell: the preview names the exact kernel, the part is an editable tree',async({page},info)=>{
 test.setTimeout(180_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 // The exact kernel is fetched when a script needs it, not before.
 const kernel:string[]=[];page.on('request',request=>{if(/smlib.*\.wasm/i.test(request.url()))kernel.push(request.url());});
 await page.goto('/');
 await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:120_000});
 const names=page.getByTestId('object-name'),before=await names.count();
 await press(page.getByRole('button',{name:'Command palette',exact:true}));
 await page.getByRole('combobox',{name:'Search CAD commands'}).fill('kernelCAD script');
 await press(page.getByRole('dialog',{name:'Command palette'}).getByRole('option',{name:/kernelCAD script/}).first());
 const workspace=page.getByRole('dialog',{name:'kernelCAD script workspace'}),source=workspace.getByRole('textbox',{name:'kernelCAD source'}),status=workspace.getByRole('status'),volume=workspace.locator('.code-preview-pane > p');
 await expect(status).toContainText('Preview ready',{timeout:120_000});
 const plain=kernel.length;expect(plain).toBe(0);
 await source.fill("return box(40, 30, 20).fillet(4, { parallel: 'z' }).shell(2, { face: 'top' }).color('#3478c8');");
 await expect(status).toContainText('Preview ready',{timeout:120_000});
 await expect(status).toContainText('2 fillets, chamfers or shells were computed by the exact kernel.');
 await expect(volume).toContainText('1 parts');
 expect(kernel.length).toBeGreaterThan(0);
 await info.attach('exact-preview',{body:await page.screenshot({path:process.env.CAD_SHOTS?`${process.env.CAD_SHOTS}/kcad-exact.png`:undefined}),contentType:'image/png'});
 await press(workspace.getByRole('button',{name:'Create parts'}));
 await expect(status).toContainText('In the model',{timeout:60_000});
 await expect(names).not.toHaveCount(before);
 await press(workspace.getByRole('button',{name:'Close code'}));
 await info.attach('exact-model',{body:await page.screenshot({path:process.env.CAD_SHOTS?`${process.env.CAD_SHOTS}/kcad-exact-model.png`:undefined}),contentType:'image/png'});
});
