// SPDX-License-Identifier: BSD-3-Clause
// P21: an agent asks by pointing. The user taps a face or edges for it, declines with a note, or chooses one of
// the agent's variants from their pictures; the agent gets stable names or the choice.
import {test,expect} from '@playwright/test';
import type {Locator,Page} from '@playwright/test';
import {addBlock,modelling,openModel} from './modelling-helpers.js';
// @ts-expect-error plain JavaScript host
import {createCodeHost} from '../../apps/mcp/host.mjs';

async function connect(page:Page,press:(target:Locator)=>Promise<void>,address:string){
 await press(page.locator('summary[aria-label="File menu"]'));await press(page.getByRole('button',{name:'Connect to an agent…',exact:true}));
 const dialog=page.getByRole('dialog',{name:'Connect to an agent'});
 await dialog.getByRole('textbox',{name:'Connection address'}).fill(address);await press(dialog.getByRole('button',{name:'Connect',exact:true}));
 await expect(dialog.getByRole('status')).toContainText('Connected.',{timeout:30_000});await press(dialog.getByRole('button',{name:'Close'}));
}

test('the agent asks which face and which edges, and offers variants to choose from',async({page},info)=>{
 test.setTimeout(300_000);
 const m=modelling(page,info),{press}=m;
 await openModel(page,s=>{addBlock(s);s.addSketch({kind:'circle',id:'c1',radius:10,segments:32},{name:'Base sketch'});});
 const host=await createCodeHost();
 try{
  const {address}=await host.call('cad_live_session');await connect(page,press,address);
  const card=page.getByRole('region',{name:'Question from the agent'});

  // Which face? The user goes into the body and taps the top.
  const face=host.call('cad_ask_user',{question:'Which face gets the label?',pick:'faces',body:'Block'});
  await expect(card).toBeVisible({timeout:30_000});await expect(card).toContainText('Which face gets the label?');
  const send=card.getByRole('button',{name:'Send'});await expect(send).toBeDisabled();
  if(m.touch)for(const b of [send,card.getByRole('button',{name:'I won’t answer'})])expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await m.goInside();
  await expect(card).toContainText('Chosen: 1 face of Block');
  await page.screenshot({path:info.outputPath('pick-face.png')});
  await press(send);await expect(card).toBeHidden();
  const faceAnswer=await face;
  expect(faceAnswer).toMatchObject({answered:true,picked:{body:{name:'Block'}}});
  expect(faceAnswer.picked.faces).toHaveLength(1);expect(faceAnswer.picked.faces[0].name).toMatch(/:f\d+$/);

  // Which edges? Two of them; the answer carries references the fillet command takes.
  const edges=host.call('cad_ask_user',{question:'Which edges should be rounded?',pick:'edges',min:2,max:2,body:'Block'});
  await expect(card).toContainText('Choose 2 edges');
  const all=await m.edges(),visible=all.filter(e=>e.visible);
  await m.chooseEdges(visible[0],visible[1]);
  await expect(card).toContainText('Chosen: 2 edges of Block');await press(card.getByRole('button',{name:'Send'}));
  const edgeAnswer=await edges;expect(edgeAnswer.picked.edges).toHaveLength(2);expect(edgeAnswer.picked.edges[0].reference).toMatch(/\+/);

  // Declined, with a note.
  const declined=host.call('cad_ask_user',{question:'Which body is the lid?',pick:'bodies'}).then(()=>'answered',(e:Error)=>e.message);
  await expect(card).toBeVisible();await card.getByRole('textbox',{name:'Note for the agent (optional)'}).fill('There is no lid yet');
  await press(card.getByRole('button',{name:'I won’t answer'}));
  expect(await declined).toBe('The user did not answer. Their reason: “There is no lid yet”.');

  // Variants: a picture of each; the chosen one applies at once, as one Undo step.
  const names=page.getByTestId('object-name'),before=await names.count();
  const {revision}=await host.call('cad_get_model');
  const chosen=host.call('cad_ask_user',{question:'Where should the tab go?',expectedRevision:revision,variants:[{label:'Right',commands:'box 6,6,6 40,0,3'},{label:'Left',commands:'box 6,6,6 -40,0,3'}]});
  const panel=page.getByRole('region',{name:'Question from the agent'});
  await expect(panel.getByRole('img',{name:'Left'})).toBeVisible({timeout:60_000});
  await expect(panel.getByRole('list',{name:'What Left changes'})).toContainText('Added:');
  await expect(panel).not.toContainText('Building the variants',{timeout:60_000});
  await expect(panel.getByRole('list',{name:'What Left changes'})).toContainText('Parts: 1 → 2');
  await page.screenshot({path:info.outputPath('variants.png')});
  await press(panel.getByRole('button',{name:'Choose 2: Left'}));
  expect(await chosen).toMatchObject({committed:true,chosen:{index:2,label:'Left'}});
  await expect(names).toHaveCount(before+1,{timeout:60_000});
  await expect(page.getByRole('region',{name:'Change by the agent'})).toHaveCount(0);
  await press(page.getByRole('button',{name:'Undo',exact:true}));await expect(names).toHaveCount(before);

  // P21 follow-up: pick points in the view, pick a sketch, and choose between CAD Script variants.
  const pts=host.call('cad_ask_user',{question:'Where should the pin sit?',pick:'points',min:1,max:2});
  await expect(card).toContainText('Where should the pin sit?');
  const box=await page.getByTestId('cad-canvas').boundingBox();
  await page.mouse.click(box!.x+box!.width*0.5,box!.y+box!.height*0.5);
  await expect(card).toContainText('Chosen: (',{timeout:10_000});
  await press(card.getByRole('button',{name:'Send'}));
  const ptAnswer=await pts;
  expect(ptAnswer.answered).toBe(true);expect(ptAnswer.picked.points).toHaveLength(1);
  expect(ptAnswer.picked.points[0].point).toHaveLength(3);

  // Pick a sketch from the model's sketches.
  const sk=host.call('cad_ask_user',{question:'Which sketch should be extruded?',pick:'sketch'});
  await expect(card).toContainText('Which sketch should be extruded?');
  const skBtn=card.getByRole('button',{name:/Base sketch/});
  if(m.touch)expect((await skBtn.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await press(skBtn);
  await expect(card).toContainText('Chosen: Base sketch');
  await press(card.getByRole('button',{name:'Send'}));
  const skAnswer=await sk;
  expect(skAnswer.answered).toBe(true);expect(skAnswer.picked.sketches).toHaveLength(1);
  expect(skAnswer.picked.sketches[0]).toMatchObject({name:'Base sketch',plane:'XY'});

  // Script variants: each given as CAD Script instead of terminal commands.
  const {revision:rev2}=await host.call('cad_get_model');
  const scriptChoice=host.call('cad_ask_user',{question:'Which scripted boss?',expectedRevision:rev2,variants:[{label:'Round boss',script:'return cylinder(6, 12);'},{label:'Tall boss',script:'return cylinder(4, 22);'}]});
  await expect(panel.getByRole('img',{name:'Tall boss'})).toBeVisible({timeout:60_000});
  await expect(panel).not.toContainText('Building the variants',{timeout:60_000});
  await press(panel.getByRole('button',{name:'Choose 2: Tall boss'}));
  expect(await scriptChoice).toMatchObject({committed:true,chosen:{index:2,label:'Tall boss'}});
  await expect(names).toHaveCount(before+1,{timeout:60_000});
  await press(page.getByRole('button',{name:'Undo',exact:true}));await expect(names).toHaveCount(before);
 }finally{await host.dispose();}
});
