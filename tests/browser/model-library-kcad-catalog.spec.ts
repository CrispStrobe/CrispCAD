// SPDX-License-Identifier: BSD-3-Clause
// The kernel lab catalog in the model library (docs/MODEL-LIBRARY.md, "Kernel lab catalog"), by touch on the
// `ipad` project: nothing of the catalog loads at startup or when the library opens; choosing the catalog in
// the type filter fetches the catalog file only; a kit filter fetches that kit's sprite; search narrows the kit; choosing a model fetches its kit bundle,
// shows its parameters and presets; inserting it adds editable CAD Script bodies with provenance. Then
// File › Import kernelCAD script… imports a .kcad.ts file the same way.
import {expect,test} from '@playwright/test';
import type {Locator} from '@playwright/test';
import {readFileSync} from 'node:fs';

test.use({serviceWorkers:'block'});

test('browse a catalog kit, search, insert a catalog model and import a .kcad.ts file',async({page},info)=>{
 test.setTimeout(600_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 const requests:string[]=[];page.on('request',request=>{const url=request.url();if(url.includes('kcad-catalog'))requests.push(url.replace(/^.*kcad-catalog\//,''));});
 await page.goto('/');
 const root=page.locator('#cad-root'),ready=()=>expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});
 await ready();
 expect(requests).toEqual([]);

 await press(page.locator('summary[aria-label="File menu"]'));
 await press(page.getByRole('button',{name:'Model library',exact:true}));
 const dialog=page.getByRole('dialog',{name:'Model library',exact:true});
 const filter=dialog.getByLabel('Model type',{exact:true});
 await expect(filter.locator('option[value="kcad"]')).toHaveCount(1,{timeout:60_000});
 await expect(dialog.locator('.model-library-card').first()).toBeVisible();
 expect(requests).toEqual([]);
 await filter.selectOption('kcad');
 await expect(filter.locator('option[value="kcad:standard-components"]')).toHaveCount(1,{timeout:60_000});
 expect(requests.some(name=>name.startsWith('catalog'))).toBe(true);
 expect(requests.some(name=>name.startsWith('kits/'))).toBe(false);
 // Touch-sized controls.
 if(touch)for(const control of [filter,dialog.getByLabel('Search models',{exact:true})])expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);

 await filter.selectOption('kcad:standard-components');
 const cards=dialog.locator('.model-library-card[data-kcad-model]');
 await expect(cards.first()).toBeVisible();
 expect(await cards.evaluateAll(list=>list.every(card=>(card as HTMLElement).dataset.kcadModel!.startsWith('standard-components/')))).toBe(true);
 await expect(cards.first().locator('.kcad-thumb[data-loaded]')).toHaveCount(1,{timeout:60_000});
 expect(requests.some(name=>name.startsWith('thumbs/standard-components'))).toBe(true);
 expect(requests.some(name=>name.startsWith('kits/'))).toBe(false);

 await dialog.getByLabel('Search models',{exact:true}).fill('joining plate');
 await expect(cards).toHaveCount(1);
 await press(cards.first());
 await expect(dialog.getByRole('heading',{name:'Flat joining plate'})).toBeVisible();
 const holes=dialog.locator('[data-kcad-param="holeCount"]');
 await expect(holes).toBeVisible({timeout:60_000});
 expect(requests.some(name=>name.startsWith('kits/standard-components'))).toBe(true);
 await holes.selectOption('five');
 if(touch)expect((await holes.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await expect(dialog.getByLabel('Preset',{exact:true})).toBeVisible();
 await expect(dialog.getByRole('link',{name:'Original source'})).toHaveAttribute('href',/github\.com\/CrispStrobe\/crispcad-kernel-lab\/blob\/[0-9a-f]{40}\/catalog\/kits\/standard-components\/flat-joining-plate\.kcad\.ts$/);
 const insert=dialog.getByRole('button',{name:'Insert editable CAD Script',exact:true});
 if(touch)expect((await insert.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await press(insert);
 await expect(dialog.getByRole('status',{name:'Model library status'})).toHaveText('Inserted 11 editable parts with provenance.',{timeout:120_000});
 await press(dialog.getByRole('button',{name:'Close model library'}));
 await ready();

 const document=await page.evaluate(()=>JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')!));
 const doc=document.document??document,nodes=Object.values(doc.nodes) as {kind:string;name:string;provenance?:string[];program?:{source:string}}[];
 const plate=nodes.find(node=>node.name==='Flat joining plate · plate')!;
 expect(plate.kind).toBe('code');expect(plate.program!.source).toContain('subtract(');
 expect(nodes.filter(node=>node.provenance?.length)).toHaveLength(11);
 expect(doc.provenance.records).toHaveLength(1);
 expect(doc.provenance.records[0].asset.licence.spdx).toBe('CC0-1.0');

 // File › Import kernelCAD script… with a .kcad.ts file.
 const source=readFileSync('tests/fixtures/kcad/reflector-board.kcad.ts');
 await press(page.locator('summary[aria-label="File menu"]'));
 const chooser=page.waitForEvent('filechooser');
 await press(page.getByRole('button',{name:'Import kernelCAD script…',exact:true}));
 await (await chooser).setFiles({name:'reflector-board.kcad.ts',mimeType:'text/plain',buffer:source});
 await ready();
 await expect.poll(async()=>{const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')!));const d=saved.document??saved;return (Object.values(d.nodes) as {name:string}[]).filter(node=>node.name.startsWith('Reflector board · ')).length;},{timeout:120_000}).toBe(5);
});
