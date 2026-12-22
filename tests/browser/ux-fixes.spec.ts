// SPDX-License-Identifier: BSD-3-Clause
// Reported by the owner on a plain Cube: the proportions lock, two-finger panning, Undo from a field
// that keeps the focus, and a pattern whose copies started inside each other.
import {expect,test} from '@playwright/test';
import type {Page} from '@playwright/test';
import {serializeDocument} from '@brickwright/cad-core';
import {reveal} from './panels.js';
import {createPresetDocument} from '../../packages/editor/src/shapes.js';

const ready=(page:Page)=>expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:60_000});
const stored=(page:Page)=>page.evaluate(()=>JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')!));
const root=async(page:Page)=>{const doc=await stored(page);return doc.nodes[doc.roots[0]];};
async function cube(page:Page){
 test.setTimeout(150_000);
 const doc=serializeDocument(createPresetDocument('cube','Cube'));
 await page.addInitScript(doc=>{if(sessionStorage.getItem('seeded'))return;sessionStorage.setItem('seeded','1');localStorage.setItem('brickwright-cad:standalone:v1',doc);},doc);
 await page.goto('/');await ready(page);await page.getByTestId('object-name').click();
 await page.getByLabel('View direction',{exact:true}).selectOption('top');await page.getByTestId('cad-canvas').focus();await page.keyboard.press('f');
}

test('Keep proportions can be switched off on a Cube and back on',async({page})=>{
 await cube(page);
 const lock=page.getByRole('button',{name:'Keep proportions',exact:true}),x=page.getByLabel('Resize X (mm)',{exact:true}),y=page.getByLabel('Resize Y (mm)',{exact:true});
 await expect(lock).toHaveAttribute('aria-pressed','true');
 await lock.click();await expect(lock).toHaveAttribute('aria-pressed','false');await ready(page);
 const side=Number(await y.inputValue());
 // Properties change with it: a Box has a width, a depth and a height.
 const properties=page.locator('.inspector');await reveal(page,properties,'Properties');
 await expect(properties.getByLabel('Width (mm)',{exact:true})).toHaveValue(String(side));await expect(properties.getByLabel('Edge length (mm)',{exact:true})).toHaveCount(0);
 await x.fill(String(side*2));await x.press('Enter');await ready(page);
 await expect(x).toHaveValue(String(side*2));await expect(y).toHaveValue(String(side));
 await lock.click();await expect(lock).toHaveAttribute('aria-pressed','true');
 await x.fill(String(side));await x.press('Enter');await ready(page);await expect(y).toHaveValue(String(side/2));
});

test('Undo takes back the last value wherever the focus went, and typed text first',async({page})=>{
 await cube(page);
 const undo=()=>page.keyboard.press('ControlOrMeta+z'),scale=async()=>(await root(page)).transform.scale[0],x=page.getByLabel('Resize X (mm)',{exact:true}),side=await x.inputValue();
 // A field of the view is hidden during the rebuild, so the focus is nowhere afterwards.
 await x.fill('44');await x.dispatchEvent('change');await expect.poll(scale).not.toBe(1);await ready(page);
 await undo();await expect.poll(scale).toBe(1);await ready(page);await expect(x).toHaveValue(side);
 // Enter gives the keys back to the view.
 await x.fill('46');await x.press('Enter');await expect.poll(scale).not.toBe(1);await ready(page);await expect(page.getByTestId('cad-canvas')).toBeFocused();
 await undo();await expect.poll(scale).toBe(1);await ready(page);
 // Properties fields keep the focus after their value was applied.
 await reveal(page,page.locator('.inspector'),'Properties');
 const px=page.getByLabel('Position X',{exact:true}),position=async()=>(await root(page)).transform.position[0],before=await position();
 await px.fill('12');await px.dispatchEvent('change');await expect.poll(position).toBe(12);await ready(page);
 await undo();await expect.poll(position).toBe(before);await ready(page);
 // Text that was not applied yet is the text's own to undo: the model stays.
 await px.fill('13');await px.dispatchEvent('change');await expect.poll(position).toBe(13);await ready(page);
 await px.focus();await page.keyboard.type('9');await undo();await page.waitForTimeout(300);expect(await position()).toBe(13);
});

test('two fingers move the model along, and the setting reverses it',async({page})=>{
 await cube(page);
 const canvas=page.getByTestId('cad-canvas'),target=async()=>(await canvas.getAttribute('data-camera-target'))!.split(/[ ,]+/).map(Number);
 const left=()=>canvas.evaluate(el=>{const b=el.getBoundingClientRect();window.dispatchEvent(new CustomEvent('brickwright-camera-input',{detail:{kind:'wheel',x:b.x+b.width/2,y:b.y+b.height/2,deltaX:60,deltaY:0,deltaMode:0,precise:true,shiftKey:false,altKey:false,ctrlKey:false}}));});
 const settings=async(label:string,value:string)=>{await page.getByLabel('Application menu',{exact:true}).click();await page.getByRole('button',{name:'Settings…',exact:true}).click();const dialog=page.getByRole('dialog',{name:'Settings',exact:true});await dialog.getByLabel(label,{exact:true}).selectOption(value);await dialog.getByRole('button',{name:'Close',exact:true}).click();};
 await settings('Camera controls','fusion');
 const before=await target();await left();await expect.poll(async()=>(await target())[0]).toBeGreaterThan(before[0]); // camera right: model left
 await settings('Two-finger scrolling','true');
 const now=await target();await left();await expect.poll(async()=>(await target())[0]).toBeLessThan(now[0]);
 await page.reload();await ready(page);
 expect(await page.evaluate(()=>localStorage.getItem('brickwright-cad:view:reverse-scroll'))).toBe('true');
});

test('a new pattern keeps its copies apart and takes the gap between them',async({page})=>{
 await cube(page);const side=Number(await page.getByLabel('Resize X (mm)',{exact:true}).inputValue());
 await page.locator('summary[aria-label="Edit menu"]').click();await page.getByRole('button',{name:'Pattern',exact:true}).first().click();
 const tool=page.getByRole('region',{name:'Pattern body',exact:true}),spacing=tool.getByLabel('Spacing (mm)',{exact:true}),gap=tool.getByLabel('Gap between copies (mm)',{exact:true});
 await expect(spacing).toHaveValue(String(side+5));await expect(gap).toHaveValue('5');
 await gap.fill('2');await gap.blur();await expect(spacing).toHaveValue(String(side+2));await expect(gap).toHaveValue('2');
 await expect(tool).toHaveAttribute('data-phase','exact',{timeout:60_000});await tool.getByRole('button',{name:'Apply',exact:true}).click();await expect(tool).toBeHidden();await ready(page);
 expect((await root(page)).pattern).toMatchObject({mode:'linear',axis:'X',spacing:side+2,count:4});
});
