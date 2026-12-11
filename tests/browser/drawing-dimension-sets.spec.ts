// SPDX-License-Identifier: BSD-3-Clause
// Ordinate and baseline dimension sets on a part sheet (document version 55; run it on the `ipad`
// project): made in the drawing dialog by tapping 44 px controls, saved byte for byte as the terminal
// command `drawing dimension "sheet" ordinate|baseline …` saves them, edited and removed in the
// dialog, following their anchors when the sketch changes and blocking export when one disappears.
import {expect,test} from '@playwright/test';
import type {Locator,Page} from '@playwright/test';
import {createCadSession,createDocument,drawingSourceFor,serializeDocument} from '@brickwright/cad-core';
import {reveal} from './panels.js';

const STORAGE='brickwright-cad:standalone:v1';
test.describe.configure({timeout:1_200_000});

function seed(){
 const s=createCadSession(createDocument('Dimension sets'));
 const part=s.addSketchExtrusion({kind:'region',id:'bracket',loops:[
  {kind:'outline',id:'outer',points:[[0,0],[40,0],[40,20],[0,20]]},
  {kind:'circle',id:'hole',center:[20,10],radius:4,segments:32},
 ]},{name:'Bracket'});
 s.saveDrawingSheet({title:'Bracket',source:drawingSourceFor(s.state.document,part)!,scale:'1:1',hiddenLines:true},undefined,'part');
 return serializeDocument(s.state.document);
}
const stored=(page:Page)=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)!),STORAGE);
async function terminal(page:Page,command:string,done:RegExp){
 const region=page.getByRole('region',{name:'CAD terminal',exact:true});
 if(!await region.isVisible())await page.getByRole('button',{name:'Terminal',exact:true}).click();
 const input=region.getByRole('combobox',{name:'CAD command'}),entries=region.locator('.terminal-entry'),before=await entries.count();
 await input.fill(command);await input.press('Enter');
 await expect.poll(async()=>(await entries.count())>before&&done.test((await entries.last().textContent())??''),{timeout:120_000}).toBe(true);
 return (await entries.last().textContent())??'';
}

test('dimension sets made in the drawing dialog match the terminal command and follow their anchors',async({page},info)=>{
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 const document=seed();
 await page.addInitScript(([key,value])=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem(key,value);sessionStorage.setItem('seeded','1');}},[STORAGE,document] as const);
 await page.goto('/');
 await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:120_000});
 const open=page.getByRole('button',{name:'Drawing: Bracket',exact:true});
 await reveal(page,open,'Objects');
 await press(open);
 const dialog=page.getByRole('dialog',{name:'Drawing sheet',exact:true});
 const preview=dialog.getByRole('img',{name:'Drawing preview'});
 const sets=dialog.locator('details.drawing-sets');
 await press(sets.locator('summary'));
 const add=sets.getByRole('button',{name:'Add dimension set',exact:true});
 await expect(add).toBeDisabled();
 await sets.getByLabel('Set type',{exact:true}).selectOption('ordinate');
 await sets.getByLabel('Set axis',{exact:true}).selectOption('x');
 await sets.getByLabel('Set origin anchor',{exact:true}).selectOption({label:'Lower-left profile bounds'});
 const hole=sets.getByRole('checkbox',{name:'Hole 1'}),right=sets.getByRole('checkbox',{name:'Lower-right profile bounds'});
 // The origin is not offered as an anchor to measure.
 await expect(sets.getByRole('checkbox',{name:'Lower-left profile bounds'})).toHaveCount(0);
 await press(hole);await press(right);
 await expect(preview.locator('.drawing-set-marker')).toHaveCount(3);
 // Touch targets: each anchor row, the selects, inputs and buttons are at least 44 px high.
 const controls=[hole.locator('xpath=..'),right.locator('xpath=..'),sets.getByLabel('Set type',{exact:true}),sets.getByLabel('Set origin anchor',{exact:true}),
  sets.getByLabel('Set position Y (mm)',{exact:true}),add,sets.getByRole('button',{name:'Pick set position',exact:true})];
 if(touch)for(const control of controls)expect((await control.boundingBox())!.height,await control.evaluate(e=>e.outerHTML.slice(0,80))).toBeGreaterThanOrEqual(44);
 // Tap the sheet for the position (paper 30, 150), then add.
 await press(sets.getByRole('button',{name:'Pick set position',exact:true}));
 await preview.scrollIntoViewIfNeeded();
 const point=await preview.evaluate(svg=>{const p=new DOMPoint(30,210-150).matrixTransform((svg as unknown as SVGSVGElement).getScreenCTM()!);return {x:p.x,y:p.y};});
 if(touch)await page.touchscreen.tap(point.x,point.y);else await page.mouse.click(point.x,point.y);
 const paperY=Number(await sets.getByLabel('Set position Y (mm)',{exact:true}).inputValue());
 expect(Math.abs(paperY-150)).toBeLessThan(.5);
 // Round the tapped place so the command can name it exactly.
 await sets.getByLabel('Set position X (mm)',{exact:true}).fill('30');
 await sets.getByLabel('Set position Y (mm)',{exact:true}).fill('150');
 await press(add);
 const ordinates=preview.locator('text[transform^="rotate(-90"]');
 await expect(ordinates).toHaveText(['0','20','40']);
 await expect(sets.getByRole('button',{name:'Edit dimension set 1',exact:true})).toBeVisible();
 await press(dialog.getByRole('button',{name:'Save drawing sheet',exact:true}));
 await expect(dialog).toBeHidden();
 const byDialog=await stored(page);
 expect(byDialog.version).toBe(55);
 const dialogSet=byDialog.drawings[0].dimensionSets[0];
 expect(Object.keys(dialogSet)).toEqual(['id','sketchId','kind','axis','origin','anchors','at']);

 // The same set by command: the same fields, order and values (only the id differs).
 expect(await terminal(page,'drawing dimension part ordinate x bounds:sw bounds:se circle:hole at 30,150',/Dimension set|Error|Choose/)).toBe('Dimension set 2 on Bracket.');
 const byCommand=(await stored(page)).drawings[0].dimensionSets[1];
 expect(JSON.stringify({...byCommand,id:dialogSet.id})).toBe(JSON.stringify(dialogSet));

 // Edit set 1 into a baseline set along Y, remove set 2, in the dialog.
 await press(open);
 await expect(ordinates).toHaveCount(6);
 if(!await sets.getAttribute('open'))await press(sets.locator('summary'));
 await press(sets.getByRole('button',{name:'Remove dimension set 2',exact:true}));
 await expect(ordinates).toHaveCount(3);
 await press(sets.getByRole('button',{name:'Edit dimension set 1',exact:true}));
 await sets.getByLabel('Set type',{exact:true}).selectOption('baseline');
 await sets.getByLabel('Set axis',{exact:true}).selectOption('y');
 await expect(sets.getByRole('checkbox',{name:'Hole 1'})).toBeChecked();
 await expect(sets.getByRole('checkbox',{name:'Lower-right profile bounds'})).toBeChecked();
 await press(sets.getByRole('checkbox',{name:'Upper-left profile bounds'}));
 // A baseline needs distance along its axis: the lower-right corner has none along Y.
 await press(sets.getByRole('button',{name:'Apply dimension set',exact:true}));
 await expect(dialog.getByRole('status',{name:'Drawing status'})).toHaveText('Choose point anchors, each at a measurable distance from the origin along the set axis.');
 await press(sets.getByRole('checkbox',{name:'Lower-right profile bounds'}));
 await sets.getByLabel('Set position X (mm)',{exact:true}).fill('120');
 await sets.getByLabel('Set position Y (mm)',{exact:true}).fill('100');
 await press(sets.getByRole('button',{name:'Apply dimension set',exact:true}));
 await expect(ordinates).toHaveText(['10','20']);
 await press(dialog.getByRole('button',{name:'Save drawing sheet',exact:true}));
 await expect(dialog).toBeHidden();
 const edited=(await stored(page)).drawings[0].dimensionSets;
 expect(edited).toEqual([{...dialogSet,kind:'baseline',axis:'y',anchors:['bounds:nw','circle:hole'],at:[120,100]}]);

 // The sketch changes: the set follows the hole; once the hole is gone, export is blocked.
 const editSketch=async(loops:string)=>{
  const body=page.getByRole('button',{name:'Extrusion',exact:true}).first();
  await reveal(page,body,'Objects');await press(body);
  const edit=page.getByRole('button',{name:'Edit sketch & extrusion',exact:true});
  await reveal(page,edit,'Properties');await press(edit);
  const sketch=page.getByRole('dialog',{name:'Sketch and extrusion'});
  await sketch.getByLabel('Region loops (mm)').fill(loops);
  await press(sketch.getByRole('button',{name:'Apply sketch changes',exact:true}));
  await expect(sketch).toBeHidden();
  await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready',{timeout:120_000});
 };
 await editSketch('0, 0 | 40, 0 | 40, 30 | 0, 30\nCIRCLE 20, 14, 4');
 await reveal(page,open,'Objects');await press(open);
 // An empty status line is hidden; read it anyway.
 const status=dialog.getByRole('status',{name:'Drawing status',includeHidden:true});
 const pdf=dialog.getByRole('button',{name:'Export drawing PDF',exact:true});
 // The set follows the moved hole and the taller outline.
 await expect(ordinates).toHaveText(['14','30'],{timeout:60_000});
 await expect(pdf).toBeEnabled();
 await press(dialog.getByRole('button',{name:'Close drawing',exact:true}));
 await expect(dialog).toBeHidden();
 // With the round hole replaced by a square one (a region keeps a hole), the set is marked and export is blocked.
 await editSketch('0, 0 | 40, 0 | 40, 30 | 0, 30\n16, 10 | 24, 10 | 24, 18 | 16, 18');
 await reveal(page,open,'Objects');await press(open);
 await expect(status).toHaveText('Repair or remove unavailable drawing dimensions before exporting.',{timeout:60_000});
 await expect(pdf).toBeDisabled();
 if(!await sets.getAttribute('open'))await press(sets.locator('summary'));
 await expect(sets.getByText('Anchor unavailable')).toBeVisible();
});
