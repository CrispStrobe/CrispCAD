// SPDX-License-Identifier: BSD-3-Clause
// Soft shadows where bodies meet: there once the view stands still, gone while it turns, switched off in the settings.
import {expect,test} from '@playwright/test';
import {modelling,openModel} from './modelling-helpers.js';
const place=(x:number,y=0,z=0)=>({transform:{position:[x,y,z] as [number,number,number],rotation:[0,0,0] as [number,number,number],scale:[1,1,1] as [number,number,number]}});

test('corners get soft shadows once the view stands still',async({page},info)=>{
 test.setTimeout(150_000);const m=modelling(page,info);
 // Chosen, since they are off by themselves without a graphics chip, as here.
 await page.addInitScript(()=>{if(localStorage.getItem('brickwright-cad:view:soft-shadows')===null)localStorage.setItem('brickwright-cad:view:soft-shadows','true');});
 await openModel(page,session=>{
  session.add({kind:'box',size:[80,60,10]},{name:'Base',...place(0,0,5)});session.add({kind:'cylinder',radius:12,height:30,segments:64},{name:'Post',...place(-18,0,25)});
  const block=session.add({kind:'box',size:[24,40,24]},{name:'Block',...place(24,0,22)}),bore=session.add({kind:'cylinder',radius:7,height:60,segments:64},{name:'Bore',...place(24,0,22)});session.combine('subtract',[block,bore]);session.select([]);
 });
 const picture=()=>m.canvas.evaluate(node=>{const from=node as HTMLCanvasElement,to=document.createElement('canvas');to.width=from.width;to.height=from.height;const c=to.getContext('2d')!;c.drawImage(from,0,0);return Array.from(c.getImageData(0,0,to.width,to.height).data.filter((_,i)=>i%4===1));});
 const settled=()=>expect(m.canvas).toHaveAttribute('data-soft-shadows','true',{timeout:20_000});
 await settled();await page.screenshot({path:info.outputPath('on.png')});const on=await picture();
 const shadows=async(value:string)=>{await m.press(page.getByLabel('Application menu',{exact:true}));await m.press(page.getByRole('button',{name:'Settings…',exact:true}));const settings=page.getByRole('dialog',{name:'Settings'});await settings.getByLabel('Soft shadows').selectOption(value);await page.keyboard.press('Escape');await expect(settings).toBeHidden();};
 await shadows('false');await expect(m.canvas).toHaveAttribute('data-soft-shadows','false');await page.waitForTimeout(600);await expect(m.canvas).toHaveAttribute('data-soft-shadows','false');
 await page.screenshot({path:info.outputPath('off.png')});const off=await picture();
 // Only darker, clearly so in the corners, and nothing on most of the picture.
 expect(on).toHaveLength(off.length);const less=off.map((v,i)=>v-on[i]);expect(less.reduce((a,b)=>Math.min(a,b),0)).toBeGreaterThanOrEqual(-2);
 const changed=less.filter(v=>v>4).length/less.length;info.annotations.push({type:'changed',description:changed.toFixed(4)});expect(changed).toBeGreaterThan(.002);expect(changed).toBeLessThan(.2);expect(less.filter(v=>v>15).length/less.length,JSON.stringify([5,10,15,20,25,30].map(n=>less.filter(v=>v>n).length))).toBeGreaterThan(.0004);
 await shadows('true');await settled();
 // Turning the view takes them away at once; they come back at rest.
 await m.canvas.evaluate(async node=>{
  const canvas=node as HTMLElement,gone=new Promise<void>((resolve,reject)=>{new MutationObserver(()=>{if(canvas.dataset.softShadows==='false')resolve();}).observe(canvas,{attributeFilter:['data-soft-shadows']});setTimeout(()=>reject(new Error('the shadows stayed')),20_000);});
  canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:-120,bubbles:true,cancelable:true,clientX:400,clientY:400}));await gone;
 });
 await settled();await page.screenshot({path:info.outputPath('close.png')});
});
test('without a graphics chip and without a choice there are none, and the settings say so',async({page},info)=>{
 test.setTimeout(150_000);const m=modelling(page,info);
 await openModel(page,session=>{session.add({kind:'box',size:[80,60,10]},{name:'Base',...place(0,0,5)});session.add({kind:'cylinder',radius:12,height:30,segments:64},{name:'Post',...place(-18,0,25)});session.select([]);});
 const software=await page.evaluate(()=>{const gl=document.createElement('canvas').getContext('webgl2')!,names=gl.getExtension('WEBGL_debug_renderer_info');return /swiftshader|llvmpipe/i.test(String(gl.getParameter(names?names.UNMASKED_RENDERER_WEBGL:gl.RENDERER)));});
 test.skip(!software,'this browser has a graphics chip');
 await page.waitForTimeout(2000);await expect(m.canvas).toHaveAttribute('data-soft-shadows','false');
 await m.press(page.getByLabel('Application menu',{exact:true}));await m.press(page.getByRole('button',{name:'Settings…',exact:true}));
 const choice=page.getByRole('dialog',{name:'Settings'}).getByLabel('Soft shadows');await expect(choice).toHaveValue('false');
 await choice.selectOption('true');await expect(m.canvas).toHaveAttribute('data-soft-shadows','true',{timeout:30_000});
});
