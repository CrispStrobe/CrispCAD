// SPDX-License-Identifier: BSD-3-Clause
// DWG export of a drawing sheet in the editor (run it on the `ipad` project): an exact assembly
// sheet with automatic dimensions exports as DWG from Export drawing, written in a worker, and
// reads back through acad-ts with the same entities as the DXF R2000 export of the same sheet.
import {readFileSync} from 'node:fs';
import {expect,test} from '@playwright/test';
import {DwgReader,DxfReader} from '@node-projects/acad-ts';
import {reveal} from './panels.js';
import {openSketchDialog} from './sketch-helpers.js';

type Read={entities:Iterable<{objectName:string}>};
const counts=(doc:Read)=>{const out:Record<string,number>={};for(const e of doc.entities)out[e.objectName]=(out[e.objectName]??0)+1;return out;};

test('an exact sheet exports as DWG with the DXF export\'s entities',async({page},info)=>{
 test.skip(!info.project.use.hasTouch,'A touch walkthrough: run on the ipad project.');
 test.setTimeout(300_000);
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');
 const root=page.locator('#cad-root'),ready=()=>expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});
 await ready();
 // A 40 × 30 × 10 plate with a Ø10 hole at (12, 15), as a sketch extrusion.
 await openSketchDialog(page);
 const sketch=page.getByRole('dialog',{name:'Sketch and extrusion'});
 await sketch.getByLabel('Profile',{exact:true}).selectOption('region');
 await sketch.getByLabel('Region loops (mm)').fill('0, 0 | 40, 0 | 40, 30 | 0, 30\nCIRCLE 12, 15, 5');
 await sketch.getByLabel('Extrusion distance (mm)',{exact:true}).fill('10');
 await sketch.getByRole('button',{name:'Create extrusion'}).tap();
 await ready();
 const open=page.getByRole('button',{name:'Create assembly drawing',exact:true});
 await reveal(page,open,'Objects');
 await open.tap();
 const dialog=page.getByRole('dialog',{name:'Drawing sheet',exact:true}),preview=dialog.getByRole('img',{name:'Drawing preview'});
 await dialog.getByLabel('Drawing scale').selectOption('1:1');
 await dialog.getByRole('checkbox',{name:'Exact edges (B-rep)'}).tap();
 await expect(preview).toContainText('Edges: exact B-rep (1 body)',{timeout:120_000});
 await expect(dialog.getByRole('checkbox',{name:'Automatic dimensions'})).toBeChecked();
 // Touch-sized, beside the other exports.
 const dwgButton=dialog.getByRole('button',{name:'Export drawing DWG'});
 const box=(await dwgButton.boundingBox())!;expect(box.height).toBeGreaterThanOrEqual(32);
 const [dwgDownload]=await Promise.all([page.waitForEvent('download',{timeout:60_000}),dwgButton.tap()]);
 expect(dwgDownload.suggestedFilename()).toMatch(/\.dwg$/);
 const dwgBytes=readFileSync((await dwgDownload.path())!);
 expect(dwgBytes.subarray(0,6).toString('latin1')).toBe('AC1032');
 await dialog.getByLabel('DXF version').selectOption('R2000');
 const [dxfDownload]=await Promise.all([page.waitForEvent('download'),dialog.getByRole('button',{name:'Export drawing DXF'}).tap()]);
 const dxfBytes=readFileSync((await dxfDownload.path())!);
 const dwg=counts(DwgReader.readFromStream(dwgBytes.buffer.slice(dwgBytes.byteOffset,dwgBytes.byteOffset+dwgBytes.byteLength)) as unknown as Read);
 const dxf=counts(DxfReader.readFromStream(new Uint8Array(dxfBytes)) as unknown as Read);
 expect(dwg).toEqual(dxf);
 expect(dwg.DIMENSION).toBeGreaterThanOrEqual(4);
 expect(dwg.CIRCLE).toBeGreaterThanOrEqual(1);
 await expect(dwgButton).toBeEnabled();
 await expect(root).not.toHaveAttribute('data-state','error');
 expect(errors).toEqual([]);
});
