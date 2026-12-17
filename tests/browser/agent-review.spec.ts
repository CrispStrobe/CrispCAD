// SPDX-License-Identifier: BSD-3-Clause
// P16: an agent's change waits beside the model for Apply or Discard, with pictures, parts, volume and size before
// and after; nothing changes before Apply; the agent gets the outcome and the reason the user typed.
import {test,expect} from '@playwright/test';
import type {Locator,Page} from '@playwright/test';
import {createCadSession,serializeDocument} from '@brickwright/cad-core';
// @ts-expect-error plain JavaScript host
import {createCodeHost} from '../../apps/mcp/host.mjs';

async function connect(page:Page,press:(target:Locator)=>Promise<void>,address:string){
 await press(page.locator('summary[aria-label="File menu"]'));await press(page.getByRole('button',{name:'Connect to an agent…',exact:true}));
 const dialog=page.getByRole('dialog',{name:'Connect to an agent'});
 await expect(dialog.getByRole('checkbox',{name:'Apply the agent’s changes at once, without showing them first'})).not.toBeChecked();
 await dialog.getByRole('textbox',{name:'Connection address'}).fill(address);await press(dialog.getByRole('button',{name:'Connect',exact:true}));
 await expect(dialog.getByRole('status')).toContainText('Connected.',{timeout:30_000});await press(dialog.getByRole('button',{name:'Close'}));
}

test('the user sees an agent\'s change first: discard with a reason, apply, or let it apply at once',async({page},info)=>{
 test.setTimeout(240_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 const host=await createCodeHost();
 try{
  const {address}=await host.call('cad_live_session');
  await page.goto('/');await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:60_000});
  await connect(page,press,address);
  const names=page.getByTestId('object-name'),panel=page.getByRole('region',{name:'Change by the agent'});
  const before=await names.count();

  // 1. Discard with a reason: the model stays, the agent reads the reason.
  let {revision}=await host.call('cad_get_model');
  const first=host.call('cad_create_code_object',{source:'return box(20,10,5);',name:'Agent plate',expectedRevision:revision}).then(()=>'applied',(error:Error)=>error.message);
  await expect(panel).toBeVisible({timeout:60_000});
  await expect(panel.getByRole('status')).toContainText('Built. Look at it',{timeout:60_000});
  const lines=panel.getByRole('list',{name:'What changes'});
  await expect(lines).toContainText(`Parts: ${before} → ${before+1}`);await expect(lines).toContainText('Added: Agent plate');await expect(lines).toContainText('Size:');await expect(lines).toContainText('Volume:');
  await expect(panel.getByRole('img',{name:`After the change: ${before+1} parts`})).toBeVisible();
  await expect(names).toHaveCount(before);
  const reason=panel.getByRole('textbox',{name:'Reason for the agent (optional)'}),apply=panel.getByRole('button',{name:'Apply',exact:true}),discard=panel.getByRole('button',{name:'Discard',exact:true});
  if(touch)for(const target of [reason,apply,discard])expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.screenshot({path:info.outputPath('review.png')});
  await reason.fill('Make it 5 mm thinner');await press(discard);
  await expect(panel).toBeHidden();
  expect(await first).toBe('The user looked at this change and discarded it. Their reason: “Make it 5 mm thinner”. Nothing was changed.');
  await expect(names).toHaveCount(before);

  // 2. Apply: one Undo step, and the agent learns the user applied it.
  ({revision}=await host.call('cad_get_model'));
  const second=host.call('cad_create_code_object',{source:'return box(20,10,2);',name:'Agent plate',expectedRevision:revision});
  await expect(panel.getByRole('status')).toContainText('Built. Look at it',{timeout:60_000});
  await press(panel.getByRole('button',{name:'Apply',exact:true}));
  expect(await second).toMatchObject({live:{outcome:'applied',by:'user'}});
  await expect(names).toHaveCount(before+1,{timeout:60_000});
  await press(page.getByRole('button',{name:'Undo',exact:true}));await expect(names).toHaveCount(before);

  // 3. A change of the model here while the agent's change is shown: nothing of the agent's applies.
  ({revision}=await host.call('cad_get_model'));
  const third=host.call('cad_create_code_object',{source:'return box(3,3,3);',name:'Late',expectedRevision:revision}).then(()=>'applied',(error:Error)=>error.message);
  await expect(panel).toBeVisible({timeout:60_000});
  await press(page.getByRole('button',{name:'Redo',exact:true}));
  await expect(panel).toBeHidden();
  expect(await third).toMatch(/changed the model in the editor/);
  await expect(names).toHaveCount(before+1);

  // 4. The switch: from now on changes apply at once, and the agent sees that.
  ({revision}=await host.call('cad_get_model'));
  const fourth=host.call('cad_create_code_object',{source:'return box(4,4,4);',name:'Quick',expectedRevision:revision});
  await expect(panel).toBeVisible({timeout:60_000});
  await press(panel.getByRole('checkbox',{name:'Apply the agent’s changes at once, without showing them first'}));
  await expect(panel.getByRole('status')).toContainText('Built. Look at it',{timeout:60_000});await press(panel.getByRole('button',{name:'Apply',exact:true}));
  expect(await fourth).toMatchObject({live:{outcome:'applied',by:'user'}});
  expect(await host.call('cad_live_session')).toMatchObject({review:false});
  await expect(names).toHaveCount(before+2,{timeout:60_000});
  ({revision}=await host.call('cad_get_model'));
  expect(await host.call('cad_create_code_object',{source:'return box(5,5,5);',name:'Quicker',expectedRevision:revision})).toMatchObject({live:{outcome:'applied',by:'automatic'}});
  await expect(names).toHaveCount(before+3,{timeout:60_000});
 }finally{await host.dispose();}
});

test('in German: the change, its numbers and the buttons',async({page},info)=>{
 test.setTimeout(150_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 const host=await createCodeHost();
 try{
  const {address}=await host.call('cad_live_session');
  await page.addInitScript(()=>localStorage.setItem('brickwright-cad:locale','de'));
  await page.goto('/');await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:60_000});
  await press(page.locator('summary[aria-label="Menü Datei"]'));await press(page.getByRole('button',{name:'Mit einem Agenten verbinden …',exact:true}));
  const dialog=page.getByRole('dialog',{name:'Mit einem Agenten verbinden'});
  await dialog.getByRole('textbox',{name:'Verbindungsadresse'}).fill(address);await press(dialog.getByRole('button',{name:'Verbinden',exact:true}));
  await expect(dialog.getByRole('status')).toContainText('Verbunden.',{timeout:30_000});await press(dialog.getByRole('button',{name:'Schließen'}));
  const {revision}=await host.call('cad_get_model');
  const edit=host.call('cad_create_code_object',{source:'return box(20,10,5);',name:'Platte',expectedRevision:revision}).then(()=>'applied',(error:Error)=>error.message);
  const panel=page.getByRole('region',{name:'Änderung des Agenten'});
  await expect(panel.getByRole('status')).toContainText('Gebaut.',{timeout:60_000});
  await expect(panel.getByRole('list',{name:'Was sich ändert'})).toContainText('Teile: 0 → 1');await expect(panel).toContainText('Neu: Platte');
  await page.screenshot({path:info.outputPath('review-de.png')});
  await press(panel.getByRole('button',{name:'Verwerfen',exact:true}));
  expect(await edit).toMatch(/discarded it without a reason/);
 }finally{await host.dispose();}
});

test('large model (above 400,000 triangles) builds the agent preview only on request',async({page},info)=>{
 test.setTimeout(180_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 // 1 sphere (segments 160 => ~12,800 triangles) + 35 linked instances => >450,000 triangles, built quickly via instance reuse.
 const seed=createCadSession();
 const ball=seed.add({kind:'sphere',radius:10,segments:160},{name:'Ball',transform:{position:[0,0,10],rotation:[0,0,0],scale:[1,1,1]}});
 seed.addInstances(ball,Array.from({length:35},(_,i)=>({position:[((i+1)%6)*25,Math.floor((i+1)/6)*25,10] as [number,number,number],rotation:[0,0,0] as [number,number,number]})));
 const seeded=serializeDocument(seed.state.document);
 const host=await createCodeHost();
 try{
  const {address}=await host.call('cad_live_session');
  await page.addInitScript(doc=>{if(!sessionStorage.getItem('seeded-p16-large')){localStorage.setItem('brickwright-cad:standalone:v1',doc);sessionStorage.setItem('seeded-p16-large','1');}},seeded);
  await page.goto('/');await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:90_000});
  await connect(page,press,address);
  const {revision}=await host.call('cad_get_model');
  const change=host.call('cad_create_code_object',{source:'return box(10,10,10);',name:'Small peg',expectedRevision:revision});
  const panel=page.getByRole('region',{name:'Change by the agent'});
  await expect(panel).toBeVisible({timeout:60_000});
  await expect(panel.getByRole('status')).toContainText('A large model: the preview is built only when you ask.');
  const buildBtn=panel.getByRole('button',{name:'Build the preview',exact:true});
  await expect(buildBtn).toBeVisible();
  await press(buildBtn);
  await expect(panel.getByRole('status')).toContainText('Built. Look at it',{timeout:90_000});
  await press(panel.getByRole('button',{name:'Apply',exact:true}));
  expect(await change).toMatchObject({live:{outcome:'applied',by:'user'}});
 }finally{await host.dispose();}
});
