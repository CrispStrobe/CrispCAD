// SPDX-License-Identifier: BSD-3-Clause
import {expect,test} from '@playwright/test';
import type {Locator} from '@playwright/test';
import {createCadSession,createDocument,serializeDocument} from '@brickwright/cad-core';
import {reveal} from './panels.js';

async function expectVisibleLines(canvas: Locator, mode: 'dark' | 'light') {
 // Read the rendered canvas with the workplane off so grid lines cannot satisfy the check.
 await expect.poll(() => canvas.evaluate((source: HTMLCanvasElement, theme) => {
  const copy = document.createElement('canvas');
  copy.width = source.width; copy.height = source.height;
  const ctx = copy.getContext('2d')!;
  ctx.drawImage(source, 0, 0);
  const {data} = ctx.getImageData(0, 0, copy.width, copy.height);
  let neutral = 0, amber = 0;
  for (let i = 0; i < data.length; i += 4) {
   const r = data[i], g = data[i + 1], b = data[i + 2];
   if (theme === 'dark') {
    if (r > 145 && r <= g && g <= b && b - r < 30) neutral++;
    if (r > 160 && r - g > 15 && g - b > 45) amber++;
   } else {
    if (r < 100 && r < g && g < b && b - r < 40) neutral++;
    if (r > 105 && r < 195 && r - g > 28 && g - b > 25) amber++;
   }
  }
  return {neutral: neutral > 60, selected: amber > 25};
 }, mode)).toEqual({neutral: true, selected: true});
}

// Unpressed icons inherit a transparent background. Check the paint behind them too.
async function expectContrast(control:Locator, minimum:number) {
 await expect(control).toBeVisible();
 const ratio=await control.evaluate(element=>{
  const luminance=(rgb:string)=>{
   const [r,g,b]=rgb.match(/[\d.]+/g)!.slice(0,3).map(x=>Number(x)/255)
    .map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
   return .2126*r+.7152*g+.0722*b;
  };
  let background=element;
  while(background.parentElement&&getComputedStyle(background).backgroundColor==='rgba(0, 0, 0, 0)')background=background.parentElement;
  const fg=luminance(getComputedStyle(element).color),bg=luminance(getComputedStyle(background).backgroundColor);
  return (Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05);
 });
 expect(ratio).toBeGreaterThanOrEqual(minimum);
}

test('bodies are hidden, shown alone and drawn see-through, and a saved view brings it all back',async({page,hasTouch},info)=>{
 test.setTimeout(150_000);
 const press=(control:ReturnType<typeof page.getByRole>)=>hasTouch?control.tap():control.click(),ready=()=>expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
 const session=createCadSession(createDocument());
 for(const [name,x,color] of [['Left',-40,'#e0483f'],['Middle',0,'#3fa0e0'],['Right',40,'#50b060']] as const)session.add({kind:'box',size:[20,20,20]},{name,color,transform:{position:[x,0,10],rotation:[0,0,0],scale:[1,1,1]}});
 await page.goto('/');await ready();const chooser=page.waitForEvent('filechooser');await press(page.getByRole('button',{name:'Open project',exact:true}));
 await (await chooser).setFiles({name:'three.json',mimeType:'application/json',buffer:Buffer.from(serializeDocument(session.state.document))});await ready();
 const canvas=page.locator('.viewport canvas[data-mode]'),chip=page.getByRole('button',{name:/^Show all \(/}),row=(name:string)=>page.getByTestId('object-name').filter({hasText:name});
 await expect(canvas).toHaveAttribute('data-hidden-bodies','0');await expect(chip).toBeHidden();
 // Hidden from the bar at the body, and shown again with the eye in the list.
 await reveal(page,row('Left'),'Objects');await ready();await press(row('Left'));const bar=page.getByRole('toolbar',{name:'Body actions'});
 await press(bar.getByRole('button',{name:'Hide',exact:true}));await expect(canvas).toHaveAttribute('data-hidden-bodies','1');await expect(chip).toHaveText('1');await expect(canvas).toHaveAttribute('data-selected','0');await expect(bar).toBeHidden();
 const eye=page.getByRole('button',{name:'Show Left',exact:true});await reveal(page,eye,'Objects');await press(eye);await expect(canvas).toHaveAttribute('data-hidden-bodies','0');
 // Alone.
 await reveal(page,row('Middle'),'Objects');await press(row('Middle'));await press(bar.getByRole('button',{name:'Show only this',exact:true}));
 await expect(canvas).toHaveAttribute('data-hidden-bodies','2');await expect(canvas).toHaveAttribute('data-selected','1');
 if (!hasTouch) {
  const controls = page.getByRole('toolbar',{name:'View controls'});
  await expect.poll(async () => {
   const viewBox = await controls.boundingBox(), bodyBox = await bar.boundingBox();
   return !!viewBox && !!bodyBox && Math.abs(viewBox.x - bodyBox.x) < 3 && bodyBox.y >= viewBox.y + viewBox.height;
  }).toBe(true);
 }
 // See-through, kept as a view.
 await press(page.getByRole('button',{name:'Views and display',exact:true}));const panel=page.getByRole('dialog',{name:'Views',exact:true});
 await press(panel.getByRole('button',{name:'See-through',exact:true}));await expect(canvas).toHaveAttribute('data-display-style','see-through');
 await page.getByRole('combobox',{name:'View direction'}).selectOption('front');await expect(canvas).toHaveAttribute('data-view','front');
 await panel.getByLabel('Name of the view').fill('Inside');await press(panel.getByRole('button',{name:'Save this view',exact:true}));await expect(panel.getByRole('listitem')).toHaveCount(1);
 await page.screenshot({path:info.outputPath('panel.png')});
 const panelBox = (await panel.boundingBox())!, canvasBox = (await canvas.boundingBox())!;
 expect(panelBox.width).toBeLessThan(260);
 expect(panelBox.x).toBeGreaterThanOrEqual(canvasBox.x + canvasBox.width);
 // Everything changes, and the view brings it back.
 await press(chip);await expect(canvas).toHaveAttribute('data-hidden-bodies','0');await press(panel.getByRole('button',{name:'With edges',exact:true}));
 await press(page.getByRole('button',{name:'Orthographic view',exact:true}));await expect(canvas).toHaveAttribute('data-projection','orthographic');await press(page.getByRole('button',{name:'Home',exact:true}));await expect(canvas).toHaveAttribute('data-view','iso');
 await page.screenshot({path:info.outputPath('all.png')});
 const workplane = page.getByRole('button',{name:'Show workplane',exact:true});
 await press(workplane);
 await press(panel.getByRole('button',{name:'Lines only',exact:true}));
 await expectVisibleLines(canvas, 'dark');
 await reveal(page,row('Right'),'Objects');await press(row('Right'));
 const checkControls=async()=>{
  await expectContrast(page.locator('.status-next-step'),4.5);
  await expectContrast(page.getByRole('button',{name:'Home',exact:true}),3);
  await expectContrast(panel.getByRole('button',{name:'See-through',exact:true}),3);
  await expectContrast(panel.getByRole('button',{name:'Lines only',exact:true}),3);
 };
 await checkControls();
 await expectVisibleLines(canvas, 'dark');
 await page.screenshot({path:info.outputPath('Lines only.png')});
 await press(page.getByLabel('Application menu',{exact:true}));
 await press(page.getByRole('button',{name:'Settings…',exact:true}));
 const settings = page.getByRole('dialog',{name:'Settings',exact:true});
 await settings.getByLabel('Color mode',{exact:true}).selectOption('light');
 await press(settings.getByRole('button',{name:'Close',exact:true}));
 await expect(canvas).toHaveAttribute('data-background-colour','#e7eef7');
 await checkControls();
 await expectVisibleLines(canvas, 'light');
 await page.screenshot({path:info.outputPath('Lines only (light).png')});
 await press(workplane);
 await press(panel.getByRole('button',{name:'Without edges',exact:true}));
 await page.screenshot({path:info.outputPath('Without edges.png')});
 await press(panel.getByRole('button',{name:'Inside',exact:true}));
 await expect(canvas).toHaveAttribute('data-hidden-bodies','2');await expect(canvas).toHaveAttribute('data-display-style','see-through');await expect(canvas).toHaveAttribute('data-projection','perspective');await expect(canvas).toHaveAttribute('data-view','front');
 // Camera, visibility and drawing style leave the model's undo stack empty.
 await expect(page.getByRole('button',{name:'Undo',exact:true})).toBeDisabled();
 await press(panel.getByRole('button',{name:'Delete Inside',exact:true}));await expect(panel.getByRole('listitem')).toHaveCount(0);await press(panel.getByRole('button',{name:'Close',exact:true}));await expect(panel).toBeHidden();
});

test('keys hide and show, and what is hidden is not selected with the rest',async({page,hasTouch})=>{
 test.skip(hasTouch,'Keyboard');const ready=()=>expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
 const session=createCadSession(createDocument());for(const name of ['One','Two','Three'])session.add({kind:'box',size:[10,10,10]},{name});
 await page.goto('/');await ready();const chooser=page.waitForEvent('filechooser');await page.getByRole('button',{name:'Open project',exact:true}).click();
 await (await chooser).setFiles({name:'k.json',mimeType:'application/json',buffer:Buffer.from(serializeDocument(session.state.document))});await ready();
 const canvas=page.locator('.viewport canvas[data-mode]');await page.getByTestId('object-name').filter({hasText:'One'}).click();
 await page.keyboard.press('Control+h');await expect(canvas).toHaveAttribute('data-hidden-bodies','1');
 await page.keyboard.press('Control+a');await expect(canvas).toHaveAttribute('data-selected','2');
 await page.keyboard.press('Control+Shift+h');await expect(canvas).toHaveAttribute('data-hidden-bodies','0');
 await page.getByTestId('object-name').filter({hasText:'Two'}).click();await page.keyboard.press('Shift+I');await expect(canvas).toHaveAttribute('data-hidden-bodies','2');
 await page.keyboard.press('Shift+I');await expect(canvas).toHaveAttribute('data-hidden-bodies','0');
});

test('saved views keep and restore the section plane',async({page,hasTouch})=>{
 test.setTimeout(120_000);
 const press=(control:ReturnType<typeof page.getByRole>)=>hasTouch?control.tap():control.click(),ready=()=>expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
 const session=createCadSession(createDocument());
 session.add({kind:'box',size:[30,30,30]},{name:'Block',transform:{position:[0,0,15],rotation:[0,0,0],scale:[1,1,1]}});
 await page.goto('/');await ready();const chooser=page.waitForEvent('filechooser');await press(page.getByRole('button',{name:'Open project',exact:true}));
 await (await chooser).setFiles({name:'cut.json',mimeType:'application/json',buffer:Buffer.from(serializeDocument(session.state.document))});await ready();
 const canvas=page.locator('.viewport canvas[data-mode]');
 // Save an uncut view first.
 await press(page.getByRole('button',{name:'Views and display',exact:true}));
 const views=page.getByRole('dialog',{name:'Views',exact:true});
 await views.getByLabel('Name of the view').fill('Whole');await press(views.getByRole('button',{name:'Save this view',exact:true}));
 // Open Section analysis via the Command palette, cut along X at 5 mm, and save as a second view.
 const palBtn=page.getByRole('button',{name:'Command palette',exact:true});
 if(await palBtn.isVisible())await press(palBtn);
 else{await press(page.getByLabel('More tools',{exact:true}));await press(page.getByRole('button',{name:'Command palette',exact:true}));}
 await page.keyboard.type('Section analysis');await page.keyboard.press('Enter');
 const section=page.getByRole('dialog',{name:'Section analysis',exact:true});
 await expect(section).toBeVisible();
 await press(section.getByRole('button',{name:'X',exact:true}));
 const offsetInput=section.getByRole('spinbutton',{name:'Offset (mm)',exact:true});
 await offsetInput.fill('5');await offsetInput.press('Enter');
 await expect.poll(async()=>JSON.parse((await canvas.getAttribute('data-section-plane'))||'null')).toEqual({normal:[1,0,0],offset:5});
 await views.getByLabel('Name of the view').fill('Half');await press(views.getByRole('button',{name:'Save this view',exact:true}));
 // Turn section analysis off, then recall Half and Whole to verify section plane restoration and clearing.
 await press(section.getByRole('button',{name:'Turn off',exact:true}));
 await expect(canvas).toHaveAttribute('data-section-plane','');
 await press(views.getByRole('button',{name:'Half',exact:true}));
 await expect.poll(async()=>JSON.parse((await canvas.getAttribute('data-section-plane'))||'null')).toEqual({normal:[1,0,0],offset:5});
 await press(views.getByRole('button',{name:'Whole',exact:true}));
 await expect(canvas).toHaveAttribute('data-section-plane','');
 // Saving and recalling views with section planes never dirties the undo stack.
 await expect(page.getByRole('button',{name:'Undo',exact:true})).toBeDisabled();
});
