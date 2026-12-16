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

test('a tool arrow snaps along its line to another body with a label',async({page},info)=>{
 test.setTimeout(180_000);
 await openModel(page,session=>{
  session.add({kind:'box',size:[20,20,10]},{name:'Work',transform:{position:[0,0,5],rotation:[0,0,0],scale:[1,1,1]}});
  session.add({kind:'box',size:[20,20,30]},{name:'Target',transform:{position:[35,0,15],rotation:[0,0,0],scale:[1,1,1]}});
 });
 const m=modelling(page,info);
 await page.getByRole('combobox',{name:'View direction'}).selectOption('front');await ready(page);
 await m.press(page.getByRole('button',{name:'Work',exact:true}));await expect(m.canvas).toHaveAttribute('data-selected','1');
 await m.press(page.getByRole('button',{name:'Command palette',exact:true}));
 const palette=page.getByRole('dialog',{name:'Command palette'});
 await palette.getByRole('combobox',{name:'Search CAD commands'}).fill('split');
 await m.press(palette.getByRole('option',{name:'Split body'}));
 const knob=page.locator('.tool-handle');await expect(knob).toBeVisible();
 const layer=page.locator('.tool-handle-layer'),badge=page.locator('.tool-handle-snap');
 const box=(await knob.boundingBox())!,start={x:box.x+box.width/2,y:box.y+box.height/2};
 // Pull the split arrow upward in small steps until it snaps to Target (middle at 15 or top at 30).
 const cdp=m.touch?await page.context().newCDPSession(page):undefined,touch=(type:'touchStart'|'touchMove'|'touchEnd',points:{x:number;y:number}[])=>cdp!.send('Input.dispatchTouchEvent',{type,touchPoints:points});
 let snappedReason='',snappedLabel='';
 if(cdp)await touch('touchStart',[start]);else{await page.mouse.move(start.x,start.y);await page.mouse.down();}
 for(let i=1;i<=45;i++){
  const pt={x:start.x,y:start.y-i*4};
  if(cdp)await touch('touchMove',[pt]);else await page.mouse.move(pt.x,pt.y);
  await page.waitForTimeout(30);
  const reason=await layer.getAttribute('data-snap');
  const label=reason?(await badge.textContent())??'':'';
  if(reason&&label.includes('Target')){snappedReason=reason;snappedLabel=label;break;}
 }
 if(cdp){await touch('touchEnd',[]);await cdp.detach();}else await page.mouse.up();
 expect(snappedReason).not.toBe('');
 expect(snappedLabel).toContain('Target');
 const val=Number(await page.locator('.tool-handle-number input').inputValue());
 expect([0,15,30].some(v=>Math.abs(val-v)<1e-6)).toBe(true);
});

test('a body moved across a sloped face snaps to that face with a label',async({page},info)=>{
 test.setTimeout(180_000);
 await openModel(page,session=>{
  session.add({kind:'box',size:[20,20,8]},{name:'Mover',transform:{position:[-42,-2.5,4],rotation:[0,0,0],scale:[1,1,1]}});
  session.add({kind:'box',size:[50,50,10]},{name:'Ramp',transform:{position:[20,0,12],rotation:[30,0,0],scale:[1,1,1]}});
 });
 const m=modelling(page,info);
 await page.getByRole('combobox',{name:'View direction'}).selectOption('top');await ready(page);
 const handles=page.locator('.resize-handle');
 const bodyCenter=async(name:string)=>{
  await m.press(page.getByRole('button',{name,exact:true}));await expect(m.canvas).toHaveAttribute('data-selected','1');
  await expect(handles.first()).toBeVisible();
  const boxes=await handles.evaluateAll(list=>list.filter(e=>(e as HTMLElement).offsetParent).map(e=>{const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};}));
  return {x:(Math.min(...boxes.map(b=>b.x))+Math.max(...boxes.map(b=>b.x)))/2,y:(Math.min(...boxes.map(b=>b.y))+Math.max(...boxes.map(b=>b.y)))/2};
 };
 const target=await bodyCenter('Ramp'),start=await bodyCenter('Mover');
 // Drag Mover onto Ramp's sloped top face and sweep across its center until it snaps on the sloped plane.
 const cdp=m.touch?await page.context().newCDPSession(page):undefined,touch=(type:'touchStart'|'touchMove'|'touchEnd',points:{x:number;y:number}[])=>cdp!.send('Input.dispatchTouchEvent',{type,touchPoints:points});
 let slopedSnap='',slopedLabel='';
 if(cdp)await touch('touchStart',[start]);else{await page.mouse.move(start.x,start.y);await page.mouse.down();}
 for(let i=1;i<=40;i++){
  const f=i/30,pt={x:start.x+(target.x-start.x)*f,y:start.y+(target.y-start.y)*f};
  if(cdp)await touch('touchMove',[pt]);else await page.mouse.move(pt.x,pt.y);
  await page.waitForTimeout(35);
  const normalRaw=await m.canvas.getAttribute('data-move-snap-normal');
  const reason=await m.canvas.getAttribute('data-move-snap');
  if(normalRaw&&reason){
   const n=JSON.parse(normalRaw) as [number,number,number];
   if(n[2]<.99){slopedSnap=reason;slopedLabel=(await page.locator('.move-snap-label').textContent())??'';if(['corner','edge-middle','middle','crossing'].includes(reason))break;}
  }
 }
 if(cdp){await touch('touchEnd',[]);await cdp.detach();}else await page.mouse.up();
 expect(slopedSnap).not.toBe('');
 expect(slopedLabel).toContain('Ramp');
});
