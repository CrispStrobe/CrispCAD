// SPDX-License-Identifier: BSD-3-Clause
// Choosing edges and faces of a body in the view, by mouse on `chromium`, by touch on `ipad`, and by
// keyboard: the second tap goes into the selected body, the bar offers what fits, dragging does not
// move the body there, and whole bodies are selected and moved as before.
import {expect,test} from '@playwright/test';
import {addBlock,modelling,openModel,ready} from './modelling-helpers.js';

test('a second tap chooses an edge or face and the bar offers the tools that fit',async({page},info)=>{
 test.setTimeout(300_000);
 const exact:string[]=[];page.on('request',request=>{if(request.url().includes('/assets/exact/')||request.url().includes('smlibwasm'))exact.push(request.url());});
 await openModel(page,session=>{addBlock(session);});
 const m=modelling(page,info);
 // The first tap selects the whole body and loads nothing.
 await m.tapAt(await m.centre());
 await expect(m.canvas).toHaveAttribute('data-selected','1');
 await expect(page.getByText('Tap the body again to choose an edge or a face.')).toBeVisible();
 expect(exact).toEqual([]);
 await m.goInside();
 // The middle of the view is a face: rounding its edges, bevelling them, or opening the body there.
 await expect(m.bar).toContainText('1 face');
 for(const name of ['Round edges','Bevel edges','Hollow'])await expect(m.bar.getByRole('button',{name})).toBeVisible();
 // An edge starts over with edges; a second one is added; tapped again it goes.
 const shown=(await m.edges()).filter(edge=>edge.visible);
 await m.tapAt(shown[0]);await expect(m.bar).toContainText(/Edge, [\d.]+ mm/);
 await expect(m.bar.getByRole('button',{name:'Hollow'})).toBeHidden();
 await m.tapAt(shown[1]);await expect(m.bar).toContainText('2 edges');
 await m.tapAt(shown[1]);await expect(m.bar).toContainText(/Edge, /);
 for(const button of await m.bar.getByRole('button').all())if(await button.isVisible())expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 // Beside the body: back to the whole body, which stays selected.
 await m.tapAt({x:30+60,y:(await m.centre()).y*1.5});
 await expect(m.bar).toBeHidden();await expect(m.canvas).toHaveAttribute('data-selected','1');
});

test('dragging moves the body from outside and turns the view from inside',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,session=>{addBlock(session);});
 const m=modelling(page,info);await m.goInside();
 const box=(await m.canvas.boundingBox())!,c=await m.centre(),x=page.getByRole('spinbutton',{name:'Position X'});
 const drag=()=>m.drag({x:box.x+c.x,y:box.y+c.y},{x:box.x+c.x+60,y:box.y+c.y+10});
 const camera=await m.canvas.getAttribute('data-camera-position');
 await drag();
 expect(await m.canvas.getAttribute('data-camera-position')).not.toBe(camera);
 await expect(x).toHaveValue('0');await expect(m.bar).toContainText('1 face');
 await page.keyboard.press('Escape');await expect(m.bar).toBeHidden();
 const turned=await m.canvas.getAttribute('data-camera-position');
 await drag();
 await expect(x).not.toHaveValue('0');expect(await m.canvas.getAttribute('data-camera-position')).toBe(turned);
});

test('the keyboard goes in, walks through edges and faces, and comes back',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,session=>{addBlock(session);});
 const m=modelling(page,info);await m.tapAt(await m.centre());await expect(m.canvas).toHaveAttribute('data-selected','1');
 await m.canvas.focus();await page.keyboard.press('Enter');
 await expect(m.bar).toContainText(/Edge, /,{timeout:120_000});
 await page.keyboard.press('Shift+ArrowRight');await expect(m.bar).toContainText('2 edges');
 await page.keyboard.press('ArrowDown');await expect(m.bar).toContainText('1 face');
 await page.keyboard.press('Enter');await expect(m.bar.getByRole('button',{name:'Sketch here'})).toBeFocused();
 await page.keyboard.press('ArrowRight');await expect(m.bar.getByRole('button',{name:'Put this face down'})).toBeFocused();
 await page.keyboard.press('Escape');await expect(m.bar).toBeHidden();
 await expect(m.canvas).toBeFocused();await expect(m.canvas).toHaveAttribute('data-selected','1');
});

test('the bar keeps clear of the body and docks when the body fills the view',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,session=>{addBlock(session);});
 const m=modelling(page,info);await m.goInside();
 const farther=page.getByRole('button',{name:'Zoom out',exact:true});
 for(let i=0;i<3;i++)await m.press(farther);
 const inBar=async()=>{
  const bar=(await m.bar.boundingBox())!,view=(await m.canvas.boundingBox())!;
  return (await m.edges()).filter(({x,y})=>x+view.x>bar.x&&x+view.x<bar.x+bar.width&&y+view.y>bar.y&&y+view.y<bar.y+bar.height).length;
 };
 await expect(m.bar).toHaveAttribute('data-side',/above|below|left|right/);
 await expect.poll(inBar).toBe(0);
 const view=(await m.canvas.boundingBox())!,bar=(await m.bar.boundingBox())!;
 expect(bar.x).toBeGreaterThanOrEqual(view.x);expect(bar.x+bar.width).toBeLessThanOrEqual(view.x+view.width);
 const closer=page.getByRole('button',{name:'Zoom in',exact:true});
 for(let i=0;i<8;i++)await m.press(closer);
 await expect(m.bar).toHaveAttribute('data-side','docked');
 await expect(page.getByRole('combobox',{name:'View direction'})).toBeHidden();
 await page.keyboard.press('Escape');
 await m.canvas.focus();await page.keyboard.press('Escape');
 await expect(page.getByRole('combobox',{name:'View direction'})).toBeVisible();
});

test('the bar opens the tool with the choice, and a tapped rounding opens its own values',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,session=>{addBlock(session);});
 const m=modelling(page,info);await m.goInside();
 const shown=(await m.edges()).filter(edge=>edge.visible);
 await m.chooseEdges(shown[0],shown[1]);
 await m.press(m.bar.getByRole('button',{name:'Bevel edges'}));
 const tool=page.getByRole('region',{name:'Bevel edges',exact:true});
 await expect(tool).toContainText('2 edges');await expect(m.bar).toBeHidden();
 await m.press(tool.getByRole('button',{name:'Cancel',exact:true}));await expect(tool).toBeHidden();
 // Round the top face's edges, then tap the round seen from above.
 await m.run('fillet 4 "Block" --face +z',/Exact fillet/);await ready(page);
 await page.getByRole('combobox',{name:'View direction'}).selectOption('top');
 await m.goInside();
 const sides=(await m.edges()).map(edge=>edge.x),left=Math.min(...sides),right=Math.max(...sides);
 await m.tapAt({x:left+(right-left)*.08,y:(await m.centre()).y});
 await expect(page.getByRole('region',{name:'Round edges',exact:true}).getByRole('textbox',{name:'Radius',exact:true})).toHaveValue('4',{timeout:60_000});
});

test('what lies behind one another is reached with Tab by mouse and from a list by a long press',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,session=>{addBlock(session,[40,30,20]);});
 const m=modelling(page,info);await m.goInside();
 const face=(await m.faces())[0],box=(await m.canvas.boundingBox())!,at={x:box.x+face.x,y:box.y+face.y};
 if(m.touch){
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[at]});await page.waitForTimeout(800);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  const list=page.getByRole('menu',{name:'What lies here'});await expect(list).toBeVisible();
  const entries=list.getByRole('menuitemcheckbox');expect(await entries.count()).toBeGreaterThanOrEqual(2);
  expect((await entries.first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // The last one lies furthest back: a face that no tap could reach from here.
  const name=(await entries.last().textContent())!;await entries.last().tap();await expect(list).toBeHidden();await expect(m.bar).toContainText(/\d faces?/);
  expect(name).toMatch(/^Face: /);
 }else{
  for(let i=0;i<3&&await m.bar.getAttribute('data-state')==='chosen';i++)await m.tapAt(face);
  await expect(m.bar).toHaveAttribute('data-state','empty');
  await page.mouse.click(at.x,at.y);await expect(m.bar).toContainText('1 face');
  await page.keyboard.press('Tab');await expect(m.bar).toContainText(/^Face: .+ · 2 of \d here, Tab: next/);
  await page.keyboard.press('Shift+Tab');await expect(m.bar).toContainText(/ · 1 of \d here/);
 }
});
