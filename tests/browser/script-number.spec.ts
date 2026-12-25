// SPDX-License-Identifier: BSD-3-Clause
// Numbers inside a script body, changed from the view (PLAN.md P13): tap the top of a script plate, the bar offers
// "Height 20" (the parameter h); the arrow pulls it, the exact result shows, Apply changes only the digits of the script,
// one Undo step takes it back. A bore of the three holes says "It changes all 3" and takes a typed radius. On the UNO case
// base, the wall's pin hole offers "Hole Ø 5.1": pulled, the parameter pin_bore changes. A stud whose diameter names the
// printer fit "Brick stud", with a printer profile active: the arrow changes the fit in the profile (set by hand, with the
// date), the panel says that every part using it changes, and the script stays as it is. By mouse on `chromium` and by
// finger on `ipad`.
import {expect,test} from '@playwright/test';
import type {Page,TestInfo} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {modelling,openModel,ready} from './modelling-helpers.js';
import {starterProfiles} from '@brickwright/cad-core';

const PLATE=`param h: mm = 20;   // height
// The plate.
let plate = move([0, 0, h/2],
                 box(40, 30, h));      // keep this comment
let holes = move([-10,0,h/2], repeat(3,[10,0,0], cylinder( 2.5 , h*2)));
return subtract(plate, holes);
`;
const panelOf=(page:Page)=>page.getByRole('region',{name:'Number in the script',exact:true});
const exact=(panel:ReturnType<typeof panelOf>)=>expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});
const shot=(page:Page,info:TestInfo,name:string)=>page.screenshot({path:info.outputPath(name)});
const source=async(m:ReturnType<typeof modelling>,name:string)=>{
 const text=await m.run(`script-number list "${name}"`,/numbers/);return text;
};
/** Inside the body: the face under the tap that went in, else the faces one by one with the arrow keys, until the bar
 * offers `wanted`. */
async function faceOffering(page:Page,m:ReturnType<typeof modelling>,wanted:RegExp){
 await page.waitForTimeout(300);
 let entry=await offered(page,m,wanted);if(entry)return entry;
 await m.canvas.focus();await page.keyboard.press('ArrowRight');
 for(let i=0;i<40;i++){await page.keyboard.press('ArrowDown');entry=await offered(page,m,wanted);if(entry)return entry;}
 throw new Error(`No face offers ${wanted}`);
}
/** The one number of a face names the icon in the bar; several are in the list beside it, which stays open for the answer. */
async function offered(page:Page,m:ReturnType<typeof modelling>,wanted:RegExp){
 const single=m.bar.getByRole('button',{name:wanted}),several=m.bar.getByRole('button',{name:'Number in the script',exact:true});
 if(await single.isVisible())return single;
 if(!await several.isVisible())return undefined;
 await m.press(several);const items=page.getByRole('menuitem');await expect(items.first()).toBeVisible();
 const item=page.getByRole('menuitem',{name:wanted});if(await item.isVisible())return item;
 await page.keyboard.press('Escape');await expect(items).toHaveCount(0);await m.canvas.focus();return undefined;
}

test('pull the height of a script plate from its top, type the radius of its bores; one Undo step each',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,session=>{session.addCode({version:2,language:'brickwright-cad-script',parameters:{},source:PLATE},'Plate');});
 const m=modelling(page,info);
 await m.goInside();
 const height=await faceOffering(page,m,/^Height 20$/);
 if(m.touch)expect((await height.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await shot(page,info,'1-bar-offers-height.png');
 await m.press(height);
 const panel=panelOf(page);await expect(panel).toBeVisible();
 await expect(panel).toContainText('Changes the parameter h of the script.');
 await exact(panel);
 const knob=page.getByRole('slider',{name:'Height'});await expect(knob).toBeVisible();
 if(m.touch)expect(Math.min(...Object.values((await knob.boundingBox())!).slice(2))).toBeGreaterThanOrEqual(44);
 await shot(page,info,'2-tool.png');
 // Pull the arrow outward along its own direction.
 const box=(await knob.boundingBox())!,from={x:box.x+box.width/2,y:box.y+box.height/2},line=page.locator('.tool-handle-layer line');
 const [x1,y1,x2,y2]=await Promise.all(['x1','y1','x2','y2'].map(name=>line.getAttribute(name).then(Number)));
 const length=Math.hypot(x2-x1,y2-y1)||1,to={x:from.x+(x2-x1)/length*60,y:from.y+(y2-y1)/length*60};
 await m.drag(from,to,async()=>{await expect(panel).toHaveAttribute('data-phase','preview');await shot(page,info,'3-pulling.png');});
 await exact(panel);
 const pulled=Number(await panel.getByRole('textbox',{name:'Height',exact:true}).inputValue());
 expect(pulled).toBeGreaterThan(20);
 await shot(page,info,'4-exact.png');
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 // Only the digits of h changed; the comments and the line breaks are kept.
 const listed=await source(m,'Plate');expect(listed).toContain(`Height ${pulled} mm`);
 await m.run('script-number list "Plate"',/numbers/);
 // One Undo step takes it back.
 await m.press(page.getByRole('button',{name:'Undo',exact:true}));await ready(page);
 expect(await source(m,'Plate')).toContain('Height 20 mm');
 await m.press(page.getByRole('button',{name:'Redo',exact:true}));await ready(page);
 // A bore of the three holes: its radius, typed; the panel says all three change.
 await m.goInside();
 const radius=await faceOffering(page,m,/^Hole Radius 2\.5$/);
 await m.press(radius);await expect(panel).toBeVisible();await expect(panel).toContainText('It changes all 3.');
 await exact(panel);
 const input=panel.getByRole('textbox',{name:'Hole Radius',exact:true});await input.fill('3');await input.press('Enter');await exact(panel);
 await shot(page,info,'5-bores.png');
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 expect(await source(m,'Plate')).toMatch(/Radius 3 mm · cylinder/);
 // Computed numbers are listed with the reason; the number list switches the tool to another one.
 await m.goInside();
 await faceOffering(page,m,/^Hole Radius 3$/).then(entry=>m.press(entry));
 await panel.getByRole('combobox',{name:'Number'}).selectOption({label:'Position X -10'});
 await expect(page.getByRole('slider',{name:'Position X'})).toBeVisible();
 await m.press(panel.getByRole('button',{name:'Cancel'}));await expect(panel).toBeHidden();
});

test('the UNO case base: pull the wall’s pin hole, and pin_bore changes',async({page},info)=>{
 test.setTimeout(600_000);
 const base=readFileSync(new URL('../../examples/uno-r3-brick-case/base.cadcode',import.meta.url),'utf8');
 await openModel(page,session=>{session.addCode({version:2,language:'brickwright-cad-script',parameters:{},source:base},'Base');});
 const m=modelling(page,info);
 await m.goInside();
 // The faces in the order the kernel lists them; face 17 is a bore of a pin hole in the -X wall (tests/code-numbers.test.ts finds them by their numbers).
 await m.canvas.focus();await page.keyboard.press('ArrowRight');
 for(let i=0;i<17;i++)await page.keyboard.press('ArrowDown');
 await expect.poll(async()=>!!await offered(page,m,/^Hole Ø 5\.1$/),{timeout:60_000}).toBe(true);
 const bore=(await offered(page,m,/^Hole Ø 5\.1$/))!;
 await shot(page,info,'1-uno-bar.png');
 await m.press(bore);
 const panel=panelOf(page);await expect(panel).toBeVisible();await expect(panel).toContainText('Changes the parameter pin_bore of the script.');
 await expect(panel).toContainText('It changes all 51.');
 await exact(panel);
 const knob=page.getByRole('slider',{name:'Hole Ø'});await expect(knob).toBeVisible();
 // The checked range of pin_bore is 4.8 to 5.2 mm, a few pixels at this view: pulled a little with fine steps. Further, the
 // script's own check refuses it and the panel says so.
 await page.getByLabel('Fine adjustments',{exact:true}).check();
 const box=(await knob.boundingBox())!,from={x:box.x+box.width/2,y:box.y+box.height/2},line=page.locator('.tool-handle-layer line');
 const [x1,y1,x2,y2]=await Promise.all(['x1','y1','x2','y2'].map(name=>line.getAttribute(name).then(Number)));
 const length=Math.hypot(x2-x1,y2-y1)||1,to={x:from.x+(x2-x1)/length*3,y:from.y+(y2-y1)/length*3};
 await m.drag(from,to,undefined,2);
 await exact(panel);
 const pulled=Number(await panel.getByRole('textbox',{name:'Hole Ø',exact:true}).inputValue());
 expect(pulled).not.toBe(5.1);expect(pulled).toBeGreaterThanOrEqual(4.8);expect(pulled).toBeLessThanOrEqual(5.2);
 await shot(page,info,'2-uno-pulled.png');
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:120_000});await ready(page);
 const listed=await m.run('script-number list "Base"',/numbers/);
 expect(listed).toMatch(new RegExp(`change: @\\d+ "${String(pulled).replace('.','\\.')}" · parameter pin_bore`));
});

const STUDS=`param stud_diameter: mm = 4.9 fit "Brick stud";
let plate = move([0, 0, 1], box(40, 20, 2));
let studs = move([-8, 0, 2.9], repeat(2, [16, 0, 0], cylinder(stud_diameter / 2, 1.8, 64)));
return union(plate, studs);
`;
test('a stud bound to a printer fit: with a profile, the arrow changes the fit in the profile, for every part',async({page},info)=>{
 test.setTimeout(400_000);
 const today=new Date().toISOString().slice(0,10);
 await openModel(page,session=>{
  session.addCode({version:2,language:'brickwright-cad-script',parameters:{},source:STUDS},'Studs');
  const a1=starterProfiles(today).find(p=>p.id==='bambu-a1-pla')!;session.addPrinterProfile({...a1,id:undefined});
 });
 const m=modelling(page,info);
 await m.goInside();
 const stud=await faceOffering(page,m,/^Ø 4\.9$/);
 if(m.touch)expect((await stud.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await shot(page,info,'1-fit-bar.png');
 await m.press(stud);
 const panel=panelOf(page);await expect(panel).toBeVisible();
 await expect(panel).toContainText('Changes the fit Brick stud in the profile Bambu Lab A1 PLA: all parts using it change.');
 await exact(panel);
 const knob=page.getByRole('slider',{name:'Ø'});await expect(knob).toBeVisible();
 if(m.touch)expect(Math.min(...Object.values((await knob.boundingBox())!).slice(2))).toBeGreaterThanOrEqual(44);
 await shot(page,info,'2-fit-tool.png');
 const input=panel.getByRole('textbox',{name:'Ø',exact:true});await input.fill('5');await input.press('Enter');await exact(panel);
 await shot(page,info,'3-fit-exact.png');
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 // The profile holds the value, set by hand today; the script is the same (tests/code-numbers.test.ts: other bodies follow).
 expect(await m.run('printer list',/Brick stud/)).toContain(`Brick stud: 5 mm · set by hand ${today}`);
 const listed=await m.run('script-number list "Studs"',/numbers/);
 expect(listed).toContain('fit “Brick stud” in the profile Bambu Lab A1 PLA');
 expect(listed).toContain('change: fit:brick-stud "5"');
 await shot(page,info,'4-fit-applied.png');
 // One Undo step takes it back.
 await m.press(page.getByRole('button',{name:'Undo',exact:true}));await ready(page);
 expect(await m.run('printer list',/Brick stud/)).toMatch(/Brick stud: 4\.9 mm · measured 2026-12-14/);
});

const PROFILE_PLATE=`param h: mm = 10;
return extrudeProfile(h, rectangle2d(24, 14, true));
`;
test('P13b: design-parameter-driven script number and profile width arrow work from the view',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,session=>{
  const id=session.addCode({version:2,language:'brickwright-cad-script',parameters:{},source:PROFILE_PLATE},'Profile');
  session.setParametric({version:1,parameters:{plate_h:{expression:'18',unit:'mm'}},bindings:[{nodeId:id,property:'code:h',expression:'plate_h'}]});
 });
 const m=modelling(page,info);
 await m.goInside();
 const height=await faceOffering(page,m,/^Height 18$/);
 await m.press(height);
 const panel=panelOf(page);await expect(panel).toBeVisible();
 await expect(panel).toContainText('Changes the design parameter plate_h.');
 await exact(panel);
 await expect(page.getByRole('slider',{name:'Height'})).toBeVisible();
 // Switch to the profile's Rectangle width: it also gets a visible arrow in the 3D view.
 await panel.getByRole('combobox',{name:'Number'}).selectOption({label:'Rectangle width 24'});
 await expect(page.getByRole('slider',{name:'Rectangle width'})).toBeVisible();
 // Switch back to Height (driven by plate_h), change it to 22, apply, and verify one Undo step reverts plate_h.
 await panel.getByRole('combobox',{name:'Number'}).selectOption({label:'Height 18'});
 const input=panel.getByRole('textbox',{name:'Height',exact:true});await input.fill('22');await input.press('Enter');await exact(panel);
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:90_000});await ready(page);
 expect(await source(m,'Profile')).toContain('Height 22 mm');
 await m.press(page.getByRole('button',{name:'Undo',exact:true}));await ready(page);
 expect(await source(m,'Profile')).toContain('Height 18 mm');
});
