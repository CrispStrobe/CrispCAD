// SPDX-License-Identifier: BSD-3-Clause
// The direct menu entries for the document version 51/52 features (editor-menu.ts), by touch on the
// `ipad` project: Linked copy places a linked instance of the selection, Mates… opens the Assembly
// dialog on its Mates tab, and Add datum… / Add tolerance frame… (disabled until an exact assembly
// sheet exists) open that sheet already picking a face or edge. The File menu still scrolls to its
// last item on the iPad viewport with the extra entries.
import {expect,test} from '@playwright/test';
import type {Locator,Page} from '@playwright/test';
import {openSketchDialog} from './sketch-helpers.js';

async function run(page:Page,command:string,done:RegExp){
 const region=page.getByRole('region',{name:'CAD terminal',exact:true});
 if(!await region.isVisible())await page.getByRole('button',{name:'Terminal',exact:true}).click();
 const input=region.getByRole('combobox',{name:'CAD command'}),entries=region.locator('.terminal-entry'),before=await entries.count();
 await input.fill(command);await input.press('Enter');
 await expect.poll(async()=>(await entries.count())>before&&done.test((await entries.last().textContent())??''),{timeout:120_000}).toBe(true);
 await page.getByRole('button',{name:'Terminal',exact:true}).click();
}

test('mates, linked copies, datums and tolerance frames run from the menus',async({page},info)=>{
 test.setTimeout(600_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 await page.goto('/');
 const root=page.locator('#cad-root'),ready=()=>expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});
 await ready();
 const fileMenu=page.locator('summary[aria-label="File menu"]'),editMenu=page.locator('summary[aria-label="Edit menu"]');
 const item=(name:string)=>page.getByRole('button',{name,exact:true});

 // A 40 × 30 × 10 plate with a Ø10 hole (as in drawing-gdt.spec.ts, so its faces sit at known paper points).
 await openSketchDialog(page);
 const sketch=page.getByRole('dialog',{name:'Sketch and extrusion'});
 await sketch.getByLabel('Profile',{exact:true}).selectOption('region');
 await sketch.getByLabel('Region loops (mm)').fill('0, 0 | 40, 0 | 40, 30 | 0, 30\nCIRCLE 12, 15, 5');
 await sketch.getByLabel('Extrusion distance (mm)',{exact:true}).fill('10');
 await sketch.getByRole('button',{name:'Create extrusion'}).click();
 await ready();

 // The File menu fits the viewport and scrolls to its last item.
 await press(fileMenu);
 const popup=page.locator('details.command-menu[open] .command-popup');
 // Positioned on opening: capped to the viewport, scrolling inside.
 await expect.poll(()=>popup.evaluate(e=>getComputedStyle(e).overflowY)).toBe('auto');
 const fit=await popup.evaluate(e=>({bottom:e.getBoundingClientRect().bottom,viewport:document.documentElement.clientHeight}));
 expect(fit.bottom).toBeLessThanOrEqual(fit.viewport);
 const last=popup.locator('button').last();
 await last.scrollIntoViewIfNeeded();await expect(last).toBeInViewport();
 // No exact sheet yet: datums and tolerance frames are disabled.
 await expect(item('Add datum…')).toBeDisabled();await expect(item('Add tolerance frame…')).toBeDisabled();
 await press(fileMenu);

 // Linked copy: needs one selected body (the new extrusion is selected).
 await press(editMenu);await press(item('Deselect'));
 await press(editMenu);await expect(item('Linked copy')).toBeDisabled();await press(editMenu);
 await run(page,'select all',/Select 1 object/);
 await press(editMenu);await press(item('Linked copy'));
 await ready();
 await run(page,'list',/ instance\b/);

 // Mates…: the Assembly dialog on its Mates tab.
 await press(editMenu);await press(item('Mates…'));
 const assembly=page.getByRole('dialog',{name:'Assembly'});
 await expect(assembly.getByRole('tab',{name:'Mates',exact:true})).toHaveAttribute('aria-selected','true');
 await press(assembly.getByRole('button',{name:'Close',exact:true}));
 // Back to the one plate, so the sheet below has its known layout.
 await press(page.getByRole('button',{name:'Undo',exact:true}));await ready();

 // An exact assembly sheet, saved.
 await press(fileMenu);await press(item('Assembly drawing from exact edges…'));
 const dialog=page.getByRole('dialog',{name:'Drawing sheet',exact:true}),preview=dialog.getByRole('img',{name:'Drawing preview'});
 await dialog.getByLabel('Drawing scale').selectOption('1:1');
 await expect(preview).toContainText('Edges: exact B-rep (1 body)',{timeout:120_000});
 await press(dialog.getByRole('button',{name:'Save drawing sheet'}));
 await expect(dialog).toBeHidden();

 // Add datum…: the sheet opens with the datum panel open and picking.
 await press(fileMenu);await press(item('Add datum…'));
 const gdt=dialog.locator('details.drawing-gdt');
 await expect(gdt).toHaveAttribute('open','',{timeout:120_000});
 await expect(gdt.getByRole('button',{name:'Cancel placing'})).toHaveAttribute('aria-pressed','true');
 await expect(gdt.getByLabel('Symbol')).toHaveValue('datum');
 await expect(dialog.getByText('Tap a face or edge in a drawing view.')).toBeVisible();
 const screen=(x:number,y:number)=>preview.evaluate((svg,[px,py])=>{
  const point=new DOMPoint(px,210-py).matrixTransform((svg as unknown as SVGSVGElement).getScreenCTM()!);
  return {x:point.x,y:point.y};
 },[x,y] as const);
 const tap=async(x:number,y:number)=>{const p=await screen(x,y);if(touch)await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y);};
 await preview.scrollIntoViewIfNeeded();
 await tap(44,57.2);
 await expect(preview.locator('.drawing-gdt-marker')).toHaveCount(1);
 await tap(44,72);
 await expect(gdt.getByRole('button',{name:'Datum A',exact:true})).toBeVisible({timeout:60_000});
 await press(dialog.getByRole('button',{name:'Save drawing sheet'}));
 await expect(dialog).toBeHidden();

 // Add tolerance frame…: picking, with Tolerance frame chosen.
 await press(fileMenu);await press(item('Add tolerance frame…'));
 await expect(gdt.getByRole('button',{name:'Cancel placing'})).toBeVisible({timeout:120_000});
 await expect(gdt.getByLabel('Symbol')).toHaveValue('tolerance');
 await expect(gdt.getByRole('button',{name:'Datum A',exact:true})).toBeVisible();
 await expect(root).not.toHaveAttribute('data-state','error');
});
