// SPDX-License-Identifier: BSD-3-Clause
// Shared steps of the modelling-tool specs: a seeded model, taps by mouse or finger, the points the
// view publishes for edges and faces, and the terminal for exact measures.
import {expect} from '@playwright/test';
import type {Locator,Page,TestInfo} from '@playwright/test';
import {createCadSession,serializeDocument} from '@brickwright/cad-core';
import type {CadSession} from '@brickwright/cad-core';

export type EdgeTarget={index:number;x:number;y:number;picked:boolean;visible:boolean};
export type FaceTarget={face:number;x:number;y:number};
export async function openModel(page:Page,build:(session:CadSession)=>void,options:{light?:boolean}={}){
 const session=createCadSession();build(session);
 await page.addInitScript(([document,light])=>{
  if(sessionStorage.getItem('seeded'))return;sessionStorage.setItem('seeded','1');
  localStorage.setItem('brickwright-cad:standalone:v1',document as string);if(light)localStorage.setItem('brickwright-cad:view:color-mode','light');
 },[serializeDocument(session.state.document),!!options.light] as const);
 await page.goto('/');await ready(page);
}
export const ready=(page:Page)=>expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:120_000});
export const addBlock=(session:CadSession,size:[number,number,number]=[20,30,10])=>session.add({kind:'box',size},{name:'Block',transform:{position:[0,0,size[2]/2],rotation:[0,0,0],scale:[1,1,1]}});

export function modelling(page:Page,info:TestInfo){
 const touch=!!info.project.use.hasTouch,canvas=page.getByTestId('cad-canvas'),bar=page.getByRole('toolbar',{name:'Edges and faces'});
 const press=(target:Locator)=>touch?target.tap():target.click();
 const tapAt=async(at:{x:number;y:number})=>{const box=(await canvas.boundingBox())!;if(touch)await page.touchscreen.tap(box.x+at.x,box.y+at.y);else await page.mouse.click(box.x+at.x,box.y+at.y);};
 const edges=async()=>JSON.parse(await canvas.getAttribute('data-edge-pick-targets')??'[]') as EdgeTarget[];
 const faces=async()=>JSON.parse(await canvas.getAttribute('data-face-pick-targets')??'[]') as FaceTarget[];
 const centre=async()=>{const box=(await canvas.boundingBox())!;return {x:box.width/2,y:box.height/2};};
 async function run(command:string,done:RegExp){
  const region=page.getByRole('region',{name:'CAD terminal',exact:true}),toggle=page.getByRole('button',{name:'Terminal',exact:true});
  if(!await region.isVisible())await press(toggle);
  const input=region.getByRole('combobox',{name:'CAD command'}),entries=region.locator('.terminal-entry'),before=await entries.count();
  await input.fill(command);await input.press('Enter');
  await expect.poll(async()=>(await entries.count())>before&&done.test((await entries.last().textContent())??''),{timeout:120_000}).toBe(true);
  const text=(await entries.last().textContent())??'';await press(toggle);await expect(region).toBeHidden();return text;
 }
 return {touch,canvas,bar,press,tapAt,edges,faces,centre,run,
  volume:async(name:string)=>Number(/volume ([\d.]+) mm³/.exec(await run(`measure exact "${name}"`,/volume/))?.[1]),
  /** Press at a page position, move by steps and let go, with the mouse or one finger. `held` runs before letting go. */
  async drag(from:{x:number;y:number},to:{x:number;y:number},held?:()=>Promise<void>,steps=8){
   const at=(i:number)=>({x:from.x+(to.x-from.x)*i/steps,y:from.y+(to.y-from.y)*i/steps});
   if(!touch){
    await page.mouse.move(from.x,from.y);await page.mouse.down();
    for(let i=1;i<=steps;i++){const p=at(i);await page.mouse.move(p.x,p.y);}
    await held?.();await page.mouse.up();return;
   }
   const cdp=await page.context().newCDPSession(page),send=(type:'touchStart'|'touchMove'|'touchEnd',points:{x:number;y:number}[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
   await send('touchStart',[from]);
   for(let i=1;i<=steps;i++){await send('touchMove',[at(i)]);await page.waitForTimeout(16);}
   await held?.();await send('touchEnd',[]);await cdp.detach();
  },
  /** Inside a body: choose exactly these edges. */
  async chooseEdges(...wanted:EdgeTarget[]){
   // The view publishes its marks a moment after it draws.
   await page.waitForTimeout(300);
   const chosen=(await edges()).filter(edge=>edge.picked),kept=new Set(wanted.map(edge=>edge.index));
   for(const edge of chosen)if(!kept.has(edge.index))await tapAt(edge);
   for(const edge of wanted)if(!chosen.some(other=>other.index===edge.index))await tapAt(edge);
   await expect.poll(async()=>(await edges()).filter(edge=>edge.picked).map(edge=>edge.index).sort()).toEqual(wanted.map(edge=>edge.index).sort());
   await expect(bar).toContainText(wanted.length===1?/Edge, [\d.]+ mm/:`${wanted.length} edges`);
  },
  /** Select the body in the middle of the view and go into it with a second tap. */
  async goInside(){
   await press(page.getByRole('button',{name:'Fit',exact:true}));
   // Already selected, the first tap would go in and the second take the face off again.
   if(await canvas.getAttribute('data-selected')!=='1'){await tapAt(await centre());await expect(canvas).toHaveAttribute('data-selected','1');}
   await tapAt(await centre());
   await expect(canvas).toHaveAttribute('data-part-pick',/.+/,{timeout:120_000});
   await expect.poll(async()=>(await edges()).length,{timeout:30_000}).toBeGreaterThan(0);
  },
 };
}
