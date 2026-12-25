// SPDX-License-Identifier: BSD-3-Clause
import {expect,test} from '@playwright/test';
import {toolbarButton,addShape,saved} from './ui.js';
import {reveal} from './panels.js';
const ready=async(page:any)=>{await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');await saved(page);};
test('Objects leaves the canvas usable; menus dismiss outside; history lives in the browser',async({page})=>{
 await page.goto('/');await ready(page);const canvas=page.getByTestId('cad-canvas');
 await page.getByRole('button',{name:'Objects',exact:true}).click();await expect(canvas).toBeVisible();const box=await canvas.boundingBox();expect(box!.width).toBeGreaterThan(250);expect(box!.height).toBeGreaterThan(200);
 await page.getByRole('button',{name:'Objects',exact:true}).click();await expect(page.locator('.browser-history').getByLabel('Model iteration')).toBeVisible();
 const edit=page.getByLabel('Edit menu',{exact:true}),paste=page.locator('.command-popup').getByRole('button',{name:'Paste',exact:true});await edit.click();await expect(paste).toBeVisible();await canvas.click({position:{x:200,y:180}});await expect(paste).toBeHidden();
 await page.getByLabel('File menu',{exact:true}).click();await page.getByRole('button',{name:'Project library',exact:true}).click();await expect(page.getByRole('dialog',{name:'Project library',exact:true})).toBeVisible();
});
test('loads a tested code example without changing the model, then places it on the workplane',async({page})=>{
 await page.goto('/');await ready(page);await toolbarButton(page,'Code');const panel=page.getByRole('dialog',{name:'Code object',exact:true});await expect(panel.getByLabel('Code examples').locator('option')).toHaveCount(38);await panel.getByLabel('Code examples').selectOption('sphere');await expect(page.getByTestId('object-name')).toHaveCount(0);await panel.getByRole('button',{name:'Create code object',exact:true}).click();await expect(panel).toBeHidden();await ready(page);const doc=await page.evaluate(()=>JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')!));expect(doc.nodes[doc.roots[0]].transform.position[2]).toBeCloseTo(12);
});
test('fine keyboard movement and numeric sizing produce sub-grid edits',async({page},info)=>{
 await page.goto('/');await ready(page);await addShape(page,'Box');await ready(page);// Copy, paste, duplicate and delete are in the bar at every width.
 await expect(page.getByRole('group',{name:'Selection actions'}).getByRole('button',{name:'Copy',exact:true}).locator('svg')).toHaveCount(1);await page.getByTestId('object-name').click();await page.keyboard.press('Shift+ArrowRight');await ready(page);const read=()=>page.evaluate(()=>{const d=JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')!);return d.nodes[d.roots[0]].transform;});expect((await read()).position[0]).toBeCloseTo(.1);
 await page.getByLabel('Fine adjustments',{exact:true}).check();await page.getByTestId('object-name').click();await page.keyboard.press('ArrowRight');await ready(page);expect((await read()).position[0]).toBeCloseTo(.2);
 const input=page.locator('.inspector').getByLabel('Scale X',{exact:true});await reveal(page,input,'Properties');await input.focus();const before=Number(await input.inputValue());await page.keyboard.press('Shift+ArrowUp');await ready(page);expect((await read()).scale[0]).toBeGreaterThan(before);expect((await read()).scale[0]-before).toBeLessThan(.1);
});
test('About includes provider, build details, local app artwork and offline font licences',async({page})=>{
 await page.goto('/');await ready(page);await page.getByLabel('Application menu',{exact:true}).click();await page.getByRole('button',{name:'About CrispCAD',exact:true}).click();const about=page.getByRole('dialog',{name:'About CrispCAD'});await expect(about.getByText('Source revision',{exact:true})).toBeVisible();await expect(about.getByText('Unavailable',{exact:true})).toHaveCount(0);await about.getByRole('tab',{name:'Provider (Impressum)',exact:true}).click();await expect(about.getByText('Christian Strobele',{exact:true})).toBeVisible();await about.getByRole('tab',{name:'Our apps',exact:true}).click();await expect(about.locator('article')).toHaveCount(19);await expect.poll(()=>about.locator('article img').first().evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true);await about.getByRole('tab',{name:'Licence texts',exact:true}).click();await about.getByText('Full third-party notices',{exact:true}).click();await expect(about.locator('pre').last()).toContainText('Droid');
});
test('Shift during object dragging gives one tenth the travel without disturbing selection',async({page})=>{
 await page.goto('/');await ready(page);await addShape(page,'Box');await ready(page);await page.getByLabel('View direction',{exact:true}).selectOption('top');await page.getByRole('button',{name:'Fit',exact:true}).click();const canvas=page.getByTestId('cad-canvas'),b=(await canvas.boundingBox())!,cx=b.x+b.width/2,cy=b.y+b.height/2;
 const x=()=>page.evaluate(()=>{const d=JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')!);return d.nodes[d.roots[0]].transform.position[0];});
 await page.mouse.move(cx,cy);await page.mouse.down();await page.keyboard.down('Shift');await page.mouse.move(cx+80,cy,{steps:8});await page.mouse.up();await page.keyboard.up('Shift');await ready(page);const fine=await x();expect(fine).toBeGreaterThan(0);await expect(canvas).toHaveAttribute('data-selected','1');await page.getByRole('button',{name:'Undo',exact:true}).click();await ready(page);expect(await x()).toBe(0);
 await page.mouse.move(cx,cy);await page.mouse.down();await page.mouse.move(cx+80,cy,{steps:8});await page.mouse.up();await ready(page);expect(Math.abs(await x()-fine*10)).toBeLessThanOrEqual(1);
});
test('Fine rotation uses the actual ring with degree resolution',async({page})=>{
 await page.goto('/');await ready(page);await addShape(page,'Box');await ready(page);await page.getByRole('button',{name:'Rotate',exact:true}).click();await page.getByLabel('Fine adjustments',{exact:true}).check();await page.getByLabel('View direction',{exact:true}).selectOption('top');await page.getByRole('button',{name:'Fit',exact:true}).click();await page.getByLabel('Show on-canvas parameters',{exact:true}).check();const canvas=page.getByTestId('cad-canvas'),b=(await canvas.boundingBox())!,cx=b.x+b.width/2,cy=b.y+b.height/2;let hit:{r:number;a:number}|undefined;
 for(let r=35;r<=150&&!hit;r+=5)for(const degrees of [35,45,55,125,135]){const a=degrees*Math.PI/180;await page.mouse.move(cx+Math.cos(a)*r,cy-Math.sin(a)*r);if(await canvas.getAttribute('data-transform-axis')==='Z'){hit={r,a};break;}}
 expect(hit).toBeDefined();await page.mouse.down();for(let i=1;i<=8;i++){const a=hit!.a+i*Math.PI/36;await page.mouse.move(cx+Math.cos(a)*hit!.r,cy-Math.sin(a)*hit!.r);}const angle=Math.abs(Number(await page.getByLabel('On-canvas Rotation Z',{exact:true}).inputValue()));expect(angle).toBeGreaterThan(0);expect(angle).toBeLessThan(15);expect(angle).toBeCloseTo(Math.round(angle),4);await page.mouse.up();await ready(page);
});
test('top toolbar scrolls cleanly without sticky Undo/Redo bleeding through or overlapping host actions',async({page},info)=>{
 await page.goto('/');await ready(page);
 const toolbar=page.locator('.toolbar'),hostActions=page.locator('.host-actions');
 const undo=page.locator('.toolbar-undo'),redo=page.locator('.toolbar-redo');
 const [tb,ha,ub,rb]=await Promise.all([toolbar.boundingBox(),hostActions.boundingBox(),undo.boundingBox(),redo.boundingBox()]);
 expect(tb!.x+tb!.width).toBeLessThanOrEqual(ha!.x+1);
 expect(ub!.x+ub!.width).toBeLessThanOrEqual(rb!.x+1);
 for(const btn of [undo,redo]){
  const style=await btn.evaluate(el=>{const s=getComputedStyle(el);return {opacity:s.opacity,bg:s.backgroundColor};});
  expect(style.opacity).toBe('1');
  expect(style.bg).not.toBe('rgba(0, 0, 0, 0)');
 }
 await page.screenshot({path:info.outputPath('toolbar-top.png')});
});
test('click-hold-drag-release in select mode commits movement reliably without snapping back',async({page})=>{
 await page.goto('/');await ready(page);await addShape(page,'Box');await ready(page);
 await page.getByLabel('View direction',{exact:true}).selectOption('top');
 await page.getByRole('button',{name:'Fit',exact:true}).click();
 const canvas=page.getByTestId('cad-canvas'),b=(await canvas.boundingBox())!,cx=b.x+b.width/2,cy=b.y+b.height/2;
 const pos=()=>page.evaluate(()=>{const d=JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')!);return d.nodes[d.roots[0]].transform.position as [number,number,number];});
 // First click-hold-drag-release (after a hold pause) moves the box and keeps it there.
 await page.mouse.move(cx,cy);await page.mouse.down();
 await page.waitForTimeout(250);
 await page.mouse.move(cx+60,cy-30,{steps:6});
 await page.mouse.up();await ready(page);
 const after1=await pos();
 // How many millimetres 60 px are depends on the size of the view.
 expect(after1[0]).toBeGreaterThan(3);
 expect(after1[1]).toBeGreaterThan(2);
 // Second drag immediately afterwards, releasing on the toolbar outside the canvas, still commits via window listener.
 await page.mouse.move(cx+60,cy-30);await page.mouse.down();
 await page.mouse.move(cx+90,cy-50,{steps:4});
 await page.mouse.move(b.x+20,Math.max(4,b.y-10));
 await page.mouse.up();await ready(page);
 const after2=await pos();
 expect(Math.hypot(after2[0]-after1[0],after2[1]-after1[1])).toBeGreaterThan(2);
});
test('narrow toolbar moves overflowing buttons into More (…) and restores them when widened',async({page})=>{
 await page.setViewportSize({width:1280,height:800});
 await page.goto('/');await ready(page);
 const more=page.locator('.more-tools');
 await expect(more).toHaveAttribute('data-overflow-count','0');
 await page.setViewportSize({width:640,height:800});
 await expect.poll(async()=>Number(await more.getAttribute('data-overflow-count')||'0')).toBeGreaterThan(0);
 await page.getByLabel('More tools',{exact:true}).click();
 await expect(page.locator('.more-overflow').getByRole('button',{name:'Parameters',exact:true})).toBeVisible();
 await page.getByLabel('More tools',{exact:true}).click();
 await page.setViewportSize({width:1280,height:800});
 await expect(more).toHaveAttribute('data-overflow-count','0');
});
// Without a keyboard these icons are the only quick way to get rid of a body.
for(const [width,height] of [[1280,800],[1194,834],[834,1194],[640,800]] as const)test(`a body is duplicated and deleted from the bar at ${width} px`,async({page},info)=>{
 await page.setViewportSize({width,height});await page.goto('/');await ready(page);const bar=page.getByRole('group',{name:'Selection actions'}),press=async(name:string)=>{const target=bar.getByRole('button',{name,exact:true});if(info.project.use.hasTouch)await target.tap();else await target.click();};
 await expect(bar.getByRole('button',{name:'Delete',exact:true})).toBeDisabled();await addShape(page,'Box');await ready(page);
 const names=['Copy','Paste','Duplicate','Delete'],bodies=()=>page.evaluate(()=>new Promise<number>(done=>setTimeout(()=>done(JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')!).roots.length),150)));
 for(const name of names){const target=bar.getByRole('button',{name,exact:true});await expect(target).toBeEnabled();
  // Whole, inside the window, and nothing lies over it.
  expect(await target.evaluate(node=>{const r=node.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.width>=28&&[[r.left+3,r.top+r.height/2],[r.right-3,r.top+r.height/2]].every(([x,y])=>node.contains((node.getRootNode() as ShadowRoot).elementFromPoint(x,y)));})).toBe(true);}
 await page.screenshot({path:info.outputPath(`bar-${width}.png`)});
 await press('Duplicate');await ready(page);expect(await bodies()).toBe(2);await press('Delete');await ready(page);expect(await bodies()).toBe(1);await page.getByRole('button',{name:'Undo',exact:true}).click();await ready(page);expect(await bodies()).toBe(2);
});
