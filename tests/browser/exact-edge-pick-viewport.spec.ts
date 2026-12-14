// SPDX-License-Identifier: BSD-3-Clause
// Choosing edges for an exact bevel directly on the model, by touch on the `ipad` project and by mouse
// on `chromium`: taps toggle edges while the tool runs and the exact result follows; a hidden edge
// next to a visible one never takes the tap.
import {expect,test} from '@playwright/test';
import {addBlock,modelling,openModel,ready} from './modelling-helpers.js';

test('tap edges on the model while the tool runs and bevel them exactly',async({page},info)=>{
 test.setTimeout(600_000);
 await openModel(page,session=>{addBlock(session);});
 const m=modelling(page,info);await m.goInside();
 const tool=page.getByRole('region',{name:'Bevel edges',exact:true});
 // The two long edges of the top face that can be seen: 30 mm each.
 const shown=(await m.edges()).filter(edge=>edge.visible),long:typeof shown=[];
 for(const edge of shown){await m.chooseEdges(edge);if(/Edge, 30 mm/.test(await m.bar.innerText()))long.push(edge);}
 expect(long.length).toBeGreaterThanOrEqual(2);
 await m.chooseEdges(long[0]);await m.press(m.bar.getByRole('button',{name:'Bevel edges'}));
 await expect(tool).toContainText('Edge, 30 mm');await expect(tool).toHaveAttribute('data-phase','exact',{timeout:120_000});
 // Another edge joins while the exact result is shown; tapped again it leaves.
 await m.tapAt(long[1]);await expect(tool).toContainText('2 edges');
 await m.tapAt(long[1]);await expect(tool).toContainText('Edge, 30 mm');
 await m.tapAt(long[1]);await expect(tool).toContainText('2 edges');
 const width=tool.getByRole('textbox',{name:'Width',exact:true});await width.fill('2');await width.press('Enter');
 await expect(tool).toHaveAttribute('data-phase','exact',{timeout:120_000});
 await m.press(tool.getByRole('button',{name:'Apply'}));await expect(tool).toBeHidden({timeout:120_000});await ready(page);
 // Two parallel 30 mm edges bevelled by 2: 6000 − 2 · ½ · 2² · 30.
 expect(await m.volume('Chamfer of Block')).toBeCloseTo(5880,6);
});

test('a hidden edge next to a visible one never takes the tap, on the body or off its silhouette',async({page},info)=>{
 test.setTimeout(600_000);
 // A thin plate: in the default view the far bottom edges lie a few pixels from the top edges above them.
 await openModel(page,session=>{session.add({kind:'box',size:[40,30,.8]},{name:'Plate',transform:{position:[0,0,.4],rotation:[0,0,0],scale:[1,1,1]}});});
 const m=modelling(page,info);await m.goInside();await page.keyboard.press('Escape');
 await m.press(page.locator('summary[aria-label="Edit menu"]'));await m.press(page.getByRole('button',{name:'Round edges',exact:true}));
 const tool=page.getByRole('region',{name:'Round edges',exact:true});await expect(tool).toBeVisible({timeout:60_000});
 await expect.poll(async()=>(await m.edges()).length,{timeout:30_000}).toBe(12);
 const box=(await m.canvas.boundingBox())!,radius=m.touch?24:10,all=await m.edges();
 const inside=(t:typeof all[number])=>t.x>0&&t.y>0&&t.x<box.width&&t.y<box.height-100;
 const hidden=all.filter(t=>!t.visible&&inside(t)),shown=all.filter(t=>t.visible);
 expect(hidden.length).toBeGreaterThanOrEqual(3);
 // Hidden edges with a visible edge's midpoint within the tap radius: the case that used to pick the hidden one.
 const pairs=hidden.map(h=>({h,v:shown.filter(v=>Math.hypot(v.x-h.x,v.y-h.y)<radius-2).sort((a,b)=>Math.hypot(a.x-h.x,a.y-h.y)-Math.hypot(b.x-h.x,b.y-h.y))[0]})).filter(p=>p.v);
 expect(pairs.length).toBeGreaterThanOrEqual(1);
 for(const {h,v} of pairs){
  await m.tapAt(h);
  await expect.poll(async()=>(await m.edges()).filter(t=>t.picked).map(t=>t.index),{timeout:5_000}).toEqual([v.index]);
  // Tap the visible edge to clear the choice for the next pair.
  await m.tapAt(v);
  await expect.poll(async()=>(await m.edges()).filter(t=>t.picked).length,{timeout:5_000}).toBe(0);
 }
 // Wherever a hidden edge is tapped, only visible edges are ever chosen.
 for(const h of hidden){
  await m.tapAt(h);
  // The panel counts the choice at once, the view publishes its marks a moment later: wait until both agree.
  await page.waitForTimeout(300);
  const counted=async()=>{const text=await tool.locator('.tool-panel-choice p').innerText();return /^Edge, /.test(text)?1:Number(/^(\d+) edges/.exec(text)?.[1]??0);};
  await expect.poll(async()=>(await m.edges()).filter(t=>t.picked).length===await counted()).toBe(true);
  const picked=(await m.edges()).filter(t=>t.picked);
  expect(picked.every(t=>t.visible)).toBe(true);
  if(picked.length){
   await m.tapAt(h);
   await expect.poll(async()=>(await m.edges()).filter(t=>t.picked).length,{timeout:5_000}).toBe(0);
  }
 }
 await page.keyboard.press('Escape');
});
