// SPDX-License-Identifier: BSD-3-Clause
import {expect,test} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {strFromU8,unzipSync} from 'fflate';

// Two coloured tetrahedra as OBJ objects, colours from vertex colours (no MTL needed).
const tetra=(dx:number,rgb:string)=>[[0,0,0],[8,0,0],[0,8,0],[0,0,8]].map(([x,y,z])=>`v ${x+dx} ${y} ${z} ${rgb}`).join('\n');
const obj=`o Left\n${tetra(0,'1 0 0')}\nf 1 3 2\nf 1 2 4\nf 2 3 4\nf 1 4 3\no Right\n${tetra(20,'0 0 1')}\nf 5 7 6\nf 5 6 8\nf 6 7 8\nf 5 8 7\n`;

test('imports an OBJ as coloured bodies and exports OBJ and 3MF with touch-sized controls',async({page,hasTouch})=>{
 const press=(locator:ReturnType<typeof page.getByRole>)=>hasTouch?locator.tap():locator.click();
 const root=page.locator('#cad-root');
 await page.goto('/');await expect(root).toHaveAttribute('data-state','ready');
 await press(page.getByLabel('File menu',{exact:true}));
 const importItem=page.getByRole('button',{name:'Import mesh or STEP…',exact:true});
 if(hasTouch)expect((await importItem.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 const [picker]=await Promise.all([page.waitForEvent('filechooser'),press(importItem)]);
 await picker.setFiles({name:'pair.obj',mimeType:'model/obj',buffer:Buffer.from(obj)});
 await expect(page.getByTestId('object-name')).toHaveCount(2);
 await expect(page.getByTestId('object-name').filter({hasText:'Left'})).toHaveCount(1);
 await expect(root).toHaveAttribute('data-state','ready');

 const exportAs=async(format:string)=>{
  await press(page.getByLabel('File menu',{exact:true}));await press(page.getByRole('button',{name:'Export…',exact:true}));
  const dialog=page.getByRole('dialog',{name:'Export model',exact:true});
  await dialog.getByLabel('Export format',{exact:true}).selectOption(format);
  const run=dialog.getByRole('button',{name:'Export',exact:true});if(hasTouch)expect((await run.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const pending=page.waitForEvent('download');await press(run);const download=await pending;await expect(dialog).toBeHidden();
  return {name:download.suggestedFilename(),bytes:new Uint8Array(await readFile((await download.path())!))};
 };
 const zipped=await exportAs('obj');
 expect(zipped.name).toMatch(/\.obj\.zip$/);
 const files=unzipSync(zipped.bytes),names=Object.keys(files).sort();
 expect(names).toHaveLength(2);expect(names[1]).toMatch(/\.obj$/);expect(names[0]).toMatch(/\.mtl$/);
 const text=strFromU8(files[names[1]]);expect(text).toContain('o Left');expect(text).toContain('o Right');
 expect(strFromU8(files[names[0]])).toContain('newmtl color_ff0000');
 const three=await exportAs('3mf');
 expect(three.name).toMatch(/\.3mf$/);
 const model=strFromU8(unzipSync(three.bytes)['3D/3dmodel.model']);
 expect(model).toContain('displaycolor="#FF0000"');expect(model).toContain('displaycolor="#0000FF"');
});
