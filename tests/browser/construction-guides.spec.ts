// SPDX-License-Identifier: BSD-3-Clause
// 3D tape-measure construction guides (PLAN.md P52, SketchUp parity):
// edge-offset guide lines, face-offset guide points, guide snapping, visibility toggle,
// and clear without adding dummy bodies or mutating model history, on `chromium` and `ipad`.
import {expect,test} from '@playwright/test';
import type {Page} from '@playwright/test';
import {addBlock,modelling,openModel} from './modelling-helpers.js';
import {toolbarButton} from './ui.js';

async function runPalette(page:Page,m:ReturnType<typeof modelling>,name:string){
 await toolbarButton(page,'Command palette');
 const palette=page.getByRole('dialog',{name:'Command palette'});
 await expect(palette).toBeVisible();
 const search=palette.getByRole('combobox',{name:'Search CAD commands'});
 await search.fill(name);
 const option=palette.getByRole('option',{name:new RegExp(name,'i')}).first();
 await expect(option).toBeVisible();
 await m.press(option);
}

test('creates edge-offset and face-offset construction guides, snaps to them, toggles visibility, and clears cleanly',async({page},info)=>{
 test.setTimeout(240_000);
 await openModel(page,session=>{addBlock(session,[40,30,20]);});
 const m=modelling(page,info);

 // Frame from Top view so the 40x30x20 block top face (Z = 20) sits cleanly under the viewport center.
 await runPalette(page,m,'Top view');
 await runPalette(page,m,'Fit');

 const before=await page.evaluate(()=>JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')||'{}') as {roots?:string[]});
 expect(before.roots?.length).toBe(1);

 // Open Tape measure & guides.
 await runPalette(page,m,'Measure distance');
 const dialog=page.getByRole('dialog',{name:'Measure distance (Ruler)'});
 await expect(dialog).toBeVisible();
 await expect(m.canvas).toHaveAttribute('data-guides-count','0');
 await expect(m.canvas).toHaveAttribute('data-guides-visible','true');

 const c=await m.centre();

 // 1) Offset edge mode: tap near an edge of the block's top face, offset 5 mm inward -> 1 construction guide line.
 await m.press(dialog.getByRole('button',{name:'Offset edge',exact:true}));
 await m.tapAt({x:c.x+24,y:c.y});
 await expect(dialog).toContainText(/Edge \(Block\)/);
 const offsetInput=dialog.getByRole('spinbutton',{name:'Offset (mm)'});
 await offsetInput.fill('5');
 await m.press(dialog.getByRole('button',{name:'Add offset guide line',exact:true}));
 await expect(m.canvas).toHaveAttribute('data-guides-count','1');
 await expect(dialog).toContainText(/Added offset guide line \(5 mm from edge\)/);

 // 2) Offset face mode: tap center of the block's top face (Z = 20), offset +10 mm -> guide point at Z = 30.
 await m.press(dialog.getByRole('button',{name:'Offset face',exact:true}));
 await m.tapAt(c);
 await expect(dialog).toContainText(/Face on Block/);
 await offsetInput.fill('10');
 await m.press(dialog.getByRole('button',{name:'Add offset guide point',exact:true}));
 await expect(m.canvas).toHaveAttribute('data-guides-count','2');
 await expect(dialog).toContainText(/30 mm\)\./);

 // 3) Measure mode: tapping at the center snaps to the face-offset guide point at Z = 30!
 await m.press(dialog.getByRole('button',{name:'Measure',exact:true}));
 await m.tapAt(c);
 await expect(m.canvas).toHaveAttribute('data-guide-snap','guide-point');
 await expect(dialog).toContainText(/Face offset 10 mm \(Block\)/);
 // Tap a second point on the workplane (upper-left, away from the right-docked panel) to complete the measurement and add a guide line.
 await m.tapAt({x:c.x-140,y:c.y-60});
 await expect(dialog).toContainText(/Distance:/);
 await m.press(dialog.getByRole('button',{name:'Add guide line',exact:true}));
 await expect(m.canvas).toHaveAttribute('data-guides-count','3');

 // 4) Toggle construction guides off and back on inside the panel.
 const showToggle=dialog.getByRole('checkbox',{name:'Show construction guides'});
 await showToggle.uncheck();
 await expect(m.canvas).toHaveAttribute('data-guides-visible','false');
 await expect(m.canvas).toHaveAttribute('data-guides-count','3');
 await showToggle.check();
 await expect(m.canvas).toHaveAttribute('data-guides-visible','true');

 // 5) Closing the dialog keeps construction guides visible; View / Command Palette toggles and clears them.
 await m.press(dialog.getByRole('button',{name:'Close',exact:true}));
 await expect(dialog).toBeHidden();
 await expect(m.canvas).toHaveAttribute('data-guides-count','3');
 await expect(m.canvas).toHaveAttribute('data-guides-visible','true');

 await runPalette(page,m,'Toggle construction guides');
 await expect(m.canvas).toHaveAttribute('data-guides-visible','false');
 await runPalette(page,m,'Clear construction guides');
 await expect(m.canvas).toHaveAttribute('data-guides-count','0');

 // Verify no dummy bodies or model history edits were added.
 const after=await page.evaluate(()=>JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')||'{}') as {roots?:string[]});
 expect(after.roots).toEqual(before.roots);
});
