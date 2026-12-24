// SPDX-License-Identifier: BSD-3-Clause
// Mate kinds of document version 53 in the Mates tab (run it on the `ipad` project, by touch): the lid
// is chosen under "Stays in place"; a distance limit of 2 to 6 mm then moves the base, not the lid;
// an angle mate tilts a plate 30° from the base; an edge-coincident mate (the lists show edges then)
// lays the plate's edge along the base's rim; a tangent mate lays a rod on the base. Each kind shows
// only the fields it needs (the mirror plane only for symmetric). Saved at version 53.
import {expect,test} from '@playwright/test';
import {toolbarButton} from './ui.js';
import type {Locator} from '@playwright/test';
import {createCadSession,createDocument,identityTransform,serializeDocument} from '@brickwright/cad-core';

const STORAGE='brickwright-cad:standalone:v1';
test.describe.configure({timeout:600_000});

function seed(){
 const s=createCadSession(createDocument('Mate kinds'));
 const place=(position:[number,number,number],rotation:[number,number,number]=[0,0,0])=>({...identityTransform(),position,rotation});
 s.add({kind:'box',size:[40,40,10]},{name:'Base',transform:place([0,0,5])});
 s.add({kind:'box',size:[30,30,4]},{name:'Lid',transform:place([0,0,30])});
 s.add({kind:'box',size:[10,10,2]},{name:'Plate',transform:place([60,0,1])});
 s.add({kind:'cylinder',radius:3,height:20,segments:48},{name:'Rod',transform:place([-60,0,10],[90,0,0])});
 return serializeDocument(s.state.document);
}
const optionIndex=async(select:Locator,text:string)=>select.locator('option').evaluateAll((options,label)=>options.findIndex(o=>o.textContent!.includes(label as string)),text);

test('angle, tangent and edge-coincident mates, a distance limit and a body that stays in place',async({page},info)=>{
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 await page.addInitScript(([key,document])=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem(key,document);sessionStorage.setItem('seeded','1');}},[STORAGE,seed()] as const);
 await page.goto('/');
 await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:180_000});
 const palette=page.getByRole('dialog',{name:'Command palette'});
 await toolbarButton(page,'Command palette');
 await palette.getByRole('combobox',{name:'Search CAD commands'}).fill('groups');
 await press(palette.getByRole('option',{name:'Assembly',exact:true}));
 const dialog=page.getByRole('dialog',{name:'Assembly'}),status=dialog.locator('.assembly-status');
 await press(dialog.getByRole('tab',{name:'Mates'}));

 // The lid stays in place from now on.
 const ground=dialog.getByRole('combobox',{name:'Stays in place'});
 expect((await ground.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await expect(ground.locator('option:checked')).toHaveText('First body of the first mate');
 await ground.selectOption({label:'Lid'});
 await expect(status).toHaveText('Lid stays in place when mates are solved.');

 const kind=dialog.getByRole('combobox',{name:'Mate',exact:true});
 const field=(name:string)=>dialog.getByRole('spinbutton',{name,exact:true});
 const load=async()=>{await press(dialog.getByRole('button',{name:'Load faces'}));await expect(status).toHaveText(/bodies: choose a face of each\./,{timeout:180_000});};
 const choose=async(side:'First'|'Second',body:string,option:string,what='face')=>{
  await dialog.getByRole('combobox',{name:`${side} body`}).selectOption({label:body});
  const list=dialog.getByRole('combobox',{name:`${side} ${what}`}),index=await optionIndex(list,option);
  expect(index,`${body}: an option with ${option}`).toBeGreaterThanOrEqual(0);
  await list.selectOption({index});
 };
 const add=async(expected:RegExp)=>{await press(dialog.getByRole('button',{name:'Add mate'}));await expect(status).toHaveText(expected,{timeout:180_000});};

 // Distance with a limit: only the least and greatest values show.
 await kind.selectOption('distance');
 await expect(field('Distance (mm)')).toBeVisible();await expect(field('Angle (°)')).toBeHidden();
 await expect(dialog.getByRole('combobox',{name:'Mirror plane body'})).toBeHidden();
 await press(dialog.getByRole('checkbox',{name:'Limit'}));
 await expect(field('Distance (mm)')).toBeHidden();
 await field('Least').fill('2');await field('Greatest').fill('6');
 await load();
 await choose('First','Base','↑ 0, 0, 1');await choose('Second','Lid','↑ 0, 0, -1');
 await add(/1 mates hold; 1 bodies moved: Base\.\s*Stayed in place: Lid\./);
 await expect(dialog.locator('[data-mate]')).toHaveText([/^Mate 1 \(distance\) 2–6 mm: Base – Lid/]);

 // Angle: 30° between the base's top and the plate's.
 await kind.selectOption('angle');
 await expect(field('Angle (°)')).toBeVisible();await expect(dialog.getByRole('checkbox',{name:'Aligned'})).toBeHidden();
 await field('Angle (°)').fill('30');
 await load();
 await choose('First','Base','↑ 0, 0, 1');await choose('Second','Plate','↑ 0, 0, 1');
 await add(/2 mates hold; \d bodies moved: [^\n]*Plate\./);

 // Edge-coincident: the lists hold edges now; a 10 mm edge of the plate along a 40 mm rim of the base.
 await kind.selectOption('edge-coincident');
 await expect(dialog.getByRole('combobox',{name:'First edge'})).toBeVisible();
 await expect(dialog.getByRole('combobox',{name:'First face'})).toHaveCount(0);
 await load();
 await choose('First','Base','line · 40 mm','edge');await choose('Second','Plate','line · 10 mm','edge');
 await add(/3 mates hold; \d bodies moved: [^\n]*Plate\./);

 // Symmetric asks for the mirror plane; tangent does not.
 await kind.selectOption('symmetric');
 await expect(dialog.getByRole('combobox',{name:'Mirror plane body'})).toBeVisible();
 await expect(dialog.getByRole('combobox',{name:'Mirror plane face'})).toBeVisible();
 await kind.selectOption('tangent');
 await expect(dialog.getByRole('combobox',{name:'Mirror plane body'})).toBeHidden();
 await load();
 await choose('First','Base','↑ 0, 0, 1');await choose('Second','Rod','cylinder');
 await add(/4 mates hold; \d bodies moved: [^\n]*Rod\./);
 await expect(dialog.locator('[data-mate]')).toHaveCount(4);
 await expect(dialog.locator('[data-mate]').nth(1)).toHaveText(/^Mate 2 \(angle\) 30°: Base – Plate/);

 // Saved at version 53 with the grounded lid; the lid never moved.
 const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),STORAGE);
 expect(saved.version).toBe(53);
 const lid=Object.values(saved.nodes as Record<string,{id:string;name:string;transform:{position:number[]}}>).find(n=>n.name==='Lid')!;
 expect(saved.assembly.grounded).toEqual([lid.id]);
 expect(lid.transform.position).toEqual([0,0,30]);
 expect(saved.assembly.mates.map((m:{kind:string})=>m.kind)).toEqual(['distance','angle','edge-coincident','tangent']);
});
