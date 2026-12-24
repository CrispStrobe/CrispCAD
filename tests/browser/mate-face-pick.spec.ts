// SPDX-License-Identifier: BSD-3-Clause
// Mate faces picked by tapping them in the 3D view (run it on the `ipad` project, by touch): in the
// Mates tab, "Pick faces in the view" sets the dialog aside; a tap on the base's top face and one on
// the lid's underside (the lid starts upside down, so it faces up) fill the two face lists, and Add
// mate turns the lid over onto the base. A tap on the same body again changes its face; the lists stay
// usable as before.
import {expect,test} from '@playwright/test';
import {toolbarButton} from './ui.js';
import type {Locator,Page} from '@playwright/test';
import {createCadSession,createDocument,identityTransform,serializeDocument} from '@brickwright/cad-core';

const STORAGE='brickwright-cad:standalone:v1';
test.describe.configure({timeout:600_000});

function seed(){
 const s=createCadSession(createDocument('Pick test'));
 s.add({kind:'box',size:[40,40,10]},{name:'Base',transform:{...identityTransform(),position:[0,0,5]}});
 s.add({kind:'box',size:[30,30,4]},{name:'Lid',transform:{...identityTransform(),position:[50,0,25],rotation:[180,0,0]}});
 return serializeDocument(s.state.document);
}
const optionIndex=async(select:Locator,text:string)=>select.locator('option').evaluateAll((options,label)=>options.findIndex(o=>o.textContent!.includes(label as string)),text);
type Target={body:string;face:number;x:number;y:number};

test('a coincident mate from two taps on faces in the 3D view',async({page},info)=>{
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 await page.addInitScript(([key,document])=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem(key,document);sessionStorage.setItem('seeded','1');}},[STORAGE,seed()] as const);
 await page.goto('/');
 const root=page.locator('#cad-root');
 await expect(root).toHaveAttribute('data-state','ready',{timeout:180_000});
 const canvas=page.getByTestId('cad-canvas');
 const tapFace=async(page:Page,target:Target)=>{const box=(await canvas.boundingBox())!;const x=box.x+target.x,y=box.y+target.y;if(touch)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);};
 const targets=async()=>JSON.parse(await canvas.getAttribute('data-face-pick-targets')??'[]') as Target[];

 const palette=page.getByRole('dialog',{name:'Command palette'});
 await toolbarButton(page,'Command palette');
 await palette.getByRole('combobox',{name:'Search CAD commands'}).fill('groups');
 await press(palette.getByRole('option',{name:'Assembly',exact:true}));
 const dialog=page.getByRole('dialog',{name:'Assembly'}),status=dialog.locator('.assembly-status');
 await press(dialog.getByRole('tab',{name:'Mates'}));

 // The faces' numbers, to know which tap target is which face (the list and the targets share them).
 await press(dialog.getByRole('button',{name:'Load faces'}));
 await expect(status).toHaveText(/bodies: choose a face of each\./,{timeout:180_000});
 const firstBody=dialog.getByRole('combobox',{name:'First body'}),secondBody=dialog.getByRole('combobox',{name:'Second body'});
 const firstFace=dialog.getByRole('combobox',{name:'First face'}),secondFace=dialog.getByRole('combobox',{name:'Second face'});
 await firstBody.selectOption({label:'Base'});await secondBody.selectOption({label:'Base'});
 const baseTop=await optionIndex(firstFace,'↑ 0, 0, 1'),baseSide=await optionIndex(firstFace,'↑ 1, 0, 0');
 await secondBody.selectOption({label:'Lid'});
 const lidUp=await optionIndex(secondFace,'↑ 0, 0, 1');
 const ids={base:await firstBody.inputValue(),lid:await secondBody.inputValue()};
 expect(Math.min(baseTop,baseSide,lidUp)).toBeGreaterThanOrEqual(0);
 // Start from other choices, so the picks are what fills the lists.
 await firstBody.selectOption({label:'Lid'});await secondBody.selectOption({label:'Base'});

 const pick=dialog.getByRole('button',{name:'Pick faces in the view'});
 expect((await pick.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await press(pick);
 await expect(dialog).toBeHidden({timeout:180_000});
 const bar=page.getByRole('toolbar',{name:'Face picking'});
 await expect(bar).toContainText('Tap a face of the first body.');
 await expect(canvas).toHaveAttribute('data-face-pick','2');
 await expect.poll(async()=>(await targets()).length,{timeout:30_000}).toBeGreaterThan(2);
 const find=async(body:string,face:number)=>{const t=(await targets()).find(t=>t.body===body&&t.face===face);expect(t,`a tap target on face ${face+1} of ${body}`).toBeDefined();return t!;};

 // First the base's side, then its top instead (a second tap on the same body changes its face).
 await tapFace(page,await find(ids.base,baseSide));
 await expect(bar).toContainText(`First: Base, face ${baseSide+1} (plane). Now tap a face of another body.`);
 await tapFace(page,await find(ids.base,baseTop));
 await expect(bar).toContainText(`First: Base, face ${baseTop+1} (plane).`);
 // Then the lid's underside, which faces up.
 await tapFace(page,await find(ids.lid,lidUp));
 await expect(dialog).toBeVisible();
 await expect(bar).toHaveCount(0);
 await expect(canvas).not.toHaveAttribute('data-face-pick');
 await expect(status).toHaveText(`Picked Base, face ${baseTop+1} (plane) and Lid, face ${lidUp+1} (plane). Choose the kind of mate and add it.`);
 await expect(firstBody).toHaveValue(ids.base);await expect(secondBody).toHaveValue(ids.lid);
 await expect(firstFace.locator('option:checked')).toHaveText(new RegExp(`^${baseTop+1}: `));
 await expect(secondFace.locator('option:checked')).toHaveText(new RegExp(`^${lidUp+1}: `));

 // Coincident (the default kind): the lid turns over onto the base.
 await expect(dialog.getByRole('combobox',{name:'Mate',exact:true})).toHaveValue('coincident');
 await press(dialog.getByRole('button',{name:'Add mate'}));
 await expect(status).toContainText('1 mates hold; 1 bodies moved: Lid.',{timeout:180_000});
 await expect(dialog.locator('[data-mate]')).toContainText('Mate 1 (coincident): Base – Lid');

 // Escape ends picking and brings the dialog back with nothing chosen.
 await press(pick);
 await expect(bar).toBeVisible({timeout:180_000});
 await page.keyboard.press('Escape');
 await expect(dialog).toBeVisible();await expect(bar).toHaveCount(0);
 await expect(root).not.toHaveAttribute('data-state','error');
});
