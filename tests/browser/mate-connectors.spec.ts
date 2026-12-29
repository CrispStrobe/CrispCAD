// SPDX-License-Identifier: BSD-3-Clause
import {expect,test} from '@playwright/test';
import {modelling,openModel} from './modelling-helpers.js';
import {toolbarButton} from './ui.js';

test('named exact connectors drive revolute and slider previews without saving their poses',async({page},info)=>{
 test.setTimeout(400_000);
 const m=modelling(page,info);
 await openModel(page,session=>{
  const box=(name:string,size:[number,number,number],position:[number,number,number])=>
   session.add({kind:'box',size},{name,transform:{position,rotation:[0,0,0],scale:[1,1,1]}});
  box('Base',[40,40,10],[0,0,-5]);
  box('Arm',[16,4,4],[0,0,2]);
  box('Revolute stop',[3,3,3],[0,6,2]);
  box('Slider stop',[3,3,3],[5,0,10]);
 });
 const openAssembly=async()=>{
  await toolbarButton(page,'Command palette');
  const palette=page.getByRole('dialog',{name:'Command palette'});
  await palette.getByRole('combobox',{name:'Search CAD commands'}).fill('groups');
  await m.press(palette.getByRole('option',{name:'Assembly',exact:true}));
 };
 await openAssembly();
 const assembly=page.getByRole('dialog',{name:'Assembly'});
 const tab=(name:string)=>m.press(assembly.getByRole('tab',{name,exact:true}));
 const number=(name:string)=>assembly.getByRole('spinbutton',{name,exact:true});
 const status=assembly.locator('.assembly-status');
 await tab('Mate connectors');
 const component=assembly.getByRole('combobox',{name:'Connector body'});
 const anchor=assembly.getByRole('combobox',{name:'Exact anchor'});
 const type=assembly.getByRole('combobox',{name:'Anchor type'});
 const connectorName=assembly.getByRole('textbox',{name:'Connector name'});
 const create=assembly.getByRole('button',{name:'Add mate connector'});
 expect((await create.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 const chooseAnchor=async(text:string)=>{
  const match=anchor.locator('option').filter({hasText:text}).first();
  await expect(match).toBeAttached({timeout:60_000});
  await anchor.selectOption((await match.getAttribute('value'))!);
 };
 const makeConnector=async(owner:string,name:string,label:string,edge=false,offset=0)=>{
  await component.selectOption({label:owner});
  await type.selectOption(edge?'edge':'face');
  await m.press(assembly.getByRole('button',{name:'Load anchors'}));
  await chooseAnchor(label);
  await connectorName.fill(name);
  if(offset)await number('Offset Z (mm)').fill(String(offset));
  await m.press(create);
  await expect(status).toHaveText(`Saved mate connector ${name}.`);
 };
 await makeConnector('Base','Base pivot','↑ 0, 0, 1');
 await makeConnector('Arm','Arm pivot','↑ 0, 0, 1',false,-4);
 await makeConnector('Base','Rim datum','line · 40 mm',true);
 const rim=assembly.locator('[data-connector]').filter({hasText:'Rim datum'});
 await m.press(rim.getByRole('button',{name:'Edit'}));
 await expect(type).toHaveValue('edge');
 await expect(anchor).toBeEnabled({timeout:60_000});
 await connectorName.fill('Edge datum');
 await number('Rotation X (°)').fill('15');
 await m.press(assembly.getByRole('button',{name:'Save',exact:true}));
 await expect(status).toHaveText('Saved mate connector Edge datum.');
 const edge=assembly.locator('[data-connector]').filter({hasText:'Edge datum'});
 await m.press(edge.getByRole('button',{name:'Edit'}));
 await expect(number('Rotation X (°)')).toHaveValue('15');
 await m.press(assembly.getByRole('button',{name:'Cancel',exact:true}));
 await m.press(edge.getByRole('button',{name:'Delete'}));
 await expect(edge).toHaveCount(0);

 const bar=page.getByRole('toolbar',{name:'Assembly presentation'});
 const slider=bar.getByRole('slider');
 const saved=()=>page.evaluate(()=>localStorage.getItem('brickwright-cad:standalone:v1')!);
 async function preview(kind:'revolute'|'slider',unit:'°'|'mm',end:string,readout:string,stop:string){
  await tab('Mates');
  await assembly.getByRole('combobox',{name:'Mate',exact:true}).selectOption(kind);
  await assembly.getByRole('combobox',{name:'First body'}).selectOption({label:'Base'});
  await assembly.getByRole('combobox',{name:'Second body'}).selectOption({label:'Arm'});
  await expect(assembly.getByRole('combobox',{name:'First connector'}).locator('option:checked')).toHaveText('Base pivot');
  await expect(assembly.getByRole('combobox',{name:'Second connector'}).locator('option:checked')).toHaveText('Arm pivot');
  await number(`Least (${unit})`).fill('0');
  await number(`Greatest (${unit})`).fill(end);
  await m.press(assembly.getByRole('button',{name:'Add mate'}));
  const row=assembly.locator('[data-mate]');
  await expect(row).toContainText('Base pivot – Arm pivot',{timeout:60_000});
  await expect.poll(async()=>JSON.parse(await saved()).assembly?.mates?.[0]?.kind).toBe(kind);
  const original=await saved();
  await m.press(row.getByRole('button',{name:'Move on a slider'}));
  await expect(bar).toHaveAttribute('data-mode','mate',{timeout:60_000});
  await expect(bar).toHaveAttribute('data-checked','true',{timeout:60_000});
  await expect(bar).toHaveAttribute('data-overlaps','0');
  const track=(await slider.boundingBox())!;
  expect(track.height).toBeGreaterThanOrEqual(44);
  const endOfTrack={x:track.x+track.width-2,y:track.y+track.height/2};
  if(m.touch)await page.touchscreen.tap(endOfTrack.x,endOfTrack.y);
  else await page.mouse.click(endOfTrack.x,endOfTrack.y);
  await expect(bar).toContainText(readout);
  await expect(bar).toHaveAttribute('data-checked','true',{timeout:60_000});
  await expect(bar).toHaveAttribute('data-overlaps','1');
  await expect(bar.getByRole('button',{name:'Show where parts overlap'})).toHaveAttribute('title',new RegExp(stop));
  await expect(m.canvas).toHaveAttribute('data-finding',/^[1-9]/);
  await page.screenshot({path:info.outputPath(`${kind}-overlap.png`)});
  expect(await saved()).toBe(original);
  await m.press(bar.getByRole('button',{name:'Back to assembly'}));
  await expect(bar).toBeHidden();
  await expect(m.canvas).not.toHaveAttribute('data-finding',/./);
  expect(await saved()).toBe(original);
 }
 await preview('revolute','°','90','90.0°','Revolute stop');
 await m.press(assembly.locator('[data-mate]').getByRole('button',{name:'Delete'}));
 await expect(assembly.locator('[data-mate]')).toHaveCount(0);
 await preview('slider','mm','8','8.00 mm','Slider stop');
 await expect.poll(async()=>JSON.parse(await saved()).version).toBe(119);
});
