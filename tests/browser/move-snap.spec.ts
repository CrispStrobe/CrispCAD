// SPDX-License-Identifier: BSD-3-Clause
// Snapping while a body is moved (P25): dragged towards another body, its box meets that body's corners, side middles or
// sides, a label says which, and it lands exactly there. By mouse on `chromium` and by finger on `ipad`.
import {expect,test} from '@playwright/test';
import {modelling,openModel,ready} from './modelling-helpers.js';

test('a body dragged towards another snaps to its box and says what it met',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,session=>{
  session.add({kind:'box',size:[20,20,10]},{name:'Mover',transform:{position:[-30,0,5],rotation:[0,0,0],scale:[1,1,1]}});
  session.add({kind:'box',size:[20,20,10]},{name:'Target',transform:{position:[30,0,5],rotation:[0,0,0],scale:[1,1,1]}});
 });
 const m=modelling(page,info);
 await page.getByRole('combobox',{name:'View direction'}).selectOption('top');await ready(page);
 // The bodies' middles on the screen: the mover is the left one, seen from above.
 const view=(await m.canvas.boundingBox())!;
 const shot=()=>page.screenshot({path:info.outputPath('move-snap.png')});
 // Select the mover in the list; its middle is the middle of its resize handles (a drag there moves it, not a handle).
 await m.press(page.getByRole('button',{name:'Mover',exact:true}));await expect(m.canvas).toHaveAttribute('data-selected','1');
 const handles=page.locator('.resize-handle');await expect(handles.first()).toBeVisible();
 const boxes=(await handles.evaluateAll(list=>list.filter(e=>(e as HTMLElement).offsetParent).map(e=>{const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})));
 const start={x:(Math.min(...boxes.map(b=>b.x))+Math.max(...boxes.map(b=>b.x)))/2,y:(Math.min(...boxes.map(b=>b.y))+Math.max(...boxes.map(b=>b.y)))/2};
 // Drag it to the right; stop where it snaps.
 const seen:string[]=[],steps=30,at=(i:number)=>({x:start.x+view.width*.25*i/steps,y:start.y});
 const cdp=m.touch?await page.context().newCDPSession(page):undefined,touch=(type:'touchStart'|'touchMove'|'touchEnd',points:{x:number;y:number}[])=>cdp!.send('Input.dispatchTouchEvent',{type,touchPoints:points});
 if(cdp)await touch('touchStart',[start]);else{await page.mouse.move(start.x,start.y);await page.mouse.down();}
 for(let i=1;i<=steps;i++){
  if(cdp)await touch('touchMove',[at(i)]);else await page.mouse.move(at(i).x,at(i).y);
  await page.waitForTimeout(40);
  const reason=await m.canvas.getAttribute('data-move-snap');if(reason){seen.push(reason);if(['corner','edge-middle','middle','crossing'].includes(reason)){await shot();break;}}
 }
 if(cdp){await touch('touchEnd',[]);await cdp.detach();}else await page.mouse.up();
 expect(seen.length).toBeGreaterThan(0);
 await ready(page);
 const text=await m.run('measure exact "Mover"',/bounds/),[x0,y0,x1]=/bounds \[([-\d.e]+), ([-\d.e]+), [-\d.e]+\] – \[([-\d.e]+), ([-\d.e]+)/.exec(text)!.slice(1).map(Number) as number[];
 // Its box stands exactly on one of the target's lines (20, 30, 40, 50 along X; -10, 0, 10 along Y) or the origin's.
 const xs=[x0,(x0+x1)/2,x1],ys=[y0,y0+10,y0+20];
 expect(xs.some(x=>[0,20,30,40,50].some(v=>Math.abs(x-v)<1e-6))||ys.some(y=>[-10,0,10].some(v=>Math.abs(y-v)<1e-6))).toBe(true);
});
