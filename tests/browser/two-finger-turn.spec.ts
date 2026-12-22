// SPDX-License-Identifier: BSD-3-Clause
// Two fingers twisted on the trackpad or the screen turn the view about the vertical, with the fingers; a two-finger swipe can
// be set to turn it as well.
import {expect,test} from '@playwright/test';
import type {Page} from '@playwright/test';
import {addBlock,modelling,openModel} from './modelling-helpers.js';

/** Where the camera stands around the vertical, in degrees, anticlockwise seen from above. */
const heading=(page:Page)=>page.getByTestId('cad-canvas').evaluate(el=>{const read=(v:string)=>v.match(/-?[\d.]+(?:e-?\d+)?/g)!.map(Number),p=read(el.dataset.cameraPosition!),t=read(el.dataset.cameraTarget!);return Math.atan2(p[1]-t[1],p[0]-t[0])*180/Math.PI;});
const turned=(from:number,to:number)=>((to-from+540)%360)-180;

test('twisting two fingers turns the view with them, and pinching alone does not',async({page},info)=>{
 await openModel(page,session=>{addBlock(session);});const m=modelling(page,info),box=(await m.canvas.boundingBox())!,x=box.x+box.width/2,y=box.y+box.height/2,before=await heading(page);
 // The Mac app sends the trackpad's twist like this. Clockwise fingers: the model goes clockwise, so the camera goes the other way.
 await page.evaluate(([x,y])=>window.dispatchEvent(new CustomEvent('brickwright-camera-input',{detail:{kind:'turn',degrees:30,x,y}})),[x,y]);
 await expect.poll(async()=>turned(before,await heading(page))).toBeCloseTo(30,0);
 if(!m.touch)return;
 const start=await heading(page),client=await page.context().newCDPSession(page);
 const fingers=(angle:number,apart:number)=>{const a=angle*Math.PI/180;return [0,Math.PI].map((side,id)=>({id,x:x+apart*Math.cos(a+side),y:y+apart*Math.sin(a+side)}));};
 const gesture=async(angle:number,to:number)=>{
  await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:fingers(0,80)});
  for(let i=1;i<=10;i++)await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:fingers(angle*i/10,80+(to-80)*i/10)});
  await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 };
 await gesture(4,120);expect(Math.abs(turned(start,await heading(page)))).toBeLessThan(.5);
 await gesture(48,80);await expect.poll(async()=>turned(start,await heading(page))).toBeCloseTo(40,0);
 await expect(m.canvas).toHaveAttribute('data-selected','0');
});

test('a two-finger swipe can turn the view instead of moving it, and the choice is kept',async({page},info)=>{
 await openModel(page,session=>{addBlock(session);});const m=modelling(page,info),swipe=async()=>{const box=(await m.canvas.boundingBox())!;await page.evaluate(([x,y])=>window.dispatchEvent(new CustomEvent('brickwright-camera-input',{detail:{kind:'wheel',x,y,deltaX:60,deltaY:0,deltaMode:0,precise:true,shiftKey:false,altKey:false,ctrlKey:false}})),[box.x+box.width/2,box.y+box.height/2]);};
 await page.evaluate(()=>localStorage.setItem('brickwright-cad:view:two-finger-swipe','orbit'));await page.reload();await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:60_000});
 await expect(page.getByLabel('Two-finger swipe',{exact:true})).toHaveValue('orbit');
 const from=await heading(page),target=await m.canvas.getAttribute('data-camera-target');await swipe();
 await expect.poll(async()=>Math.abs(turned(from,await heading(page)))).toBeGreaterThan(10);expect(await m.canvas.getAttribute('data-camera-target')).toBe(target);
});
