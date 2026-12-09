// SPDX-License-Identifier: BSD-3-Clause
// A datum placed by terminal command on a saved exact sheet (run it on the `ipad` project): the
// dialog draws it, and the same datum placed again by tapping the face and the position the command
// chose saves the same face, view and place. Then a tolerance frame by command, and both removed.
import {expect,test} from '@playwright/test';
import type {Locator,Page} from '@playwright/test';
import {createCadSession,createDocument,identityTransform,serializeDocument} from '@brickwright/cad-core';

const STORAGE='brickwright-cad:standalone:v1';
test.describe.configure({timeout:1_200_000});

let plate='';
function seed(){
 const s=createCadSession(createDocument('GD&T by command'));
 plate=s.add({kind:'box',size:[80,50,10]},{name:'Plate',transform:identityTransform()});
 s.saveDrawingSheet({title:'Plate',source:{kind:'assembly'},scale:'1:1',hiddenLines:true,exactEdges:true});
 return serializeDocument(s.state.document);
}
async function terminal(page:Page){
 const region=page.getByRole('region',{name:'CAD terminal',exact:true});
 if(!await region.isVisible())await page.getByRole('button',{name:'Terminal',exact:true}).click();
 await expect(region).toBeVisible();
 return {region,input:region.getByRole('combobox',{name:'CAD command'})};
}
async function run(page:Page,command:string,done:RegExp){
 const {region,input}=await terminal(page),entries=region.locator('.terminal-entry'),before=await entries.count();
 await input.fill(command);await input.press('Enter');
 await expect.poll(async()=>(await entries.count())>before&&done.test((await entries.last().textContent())??''),{timeout:360_000}).toBe(true);
 return (await entries.last().textContent())??'';
}
const listed=(text:string)=>{
 const match=/Datum A · (.+?) · (\w+ view) at ([\d.]+), ([\d.]+)\s+(\S+)/.exec(text);
 if(!match)throw new Error('no datum A in '+text);
 return {label:match[1],view:match[2],at:[Number(match[3]),Number(match[4])],target:match[5]};
};

test('a datum placed in the terminal matches one placed in the drawing dialog',async({page},info)=>{
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 const document=seed();
 await page.addInitScript(([key,value])=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem(key,value);sessionStorage.setItem('seeded','1');}},[STORAGE,document] as const);
 await page.goto('/');
 const root=page.locator('#cad-root');
 await expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});

 // The top face, chosen view and place from the command.
 const output=await run(page,`datum Plate A ${plate}:f1`,/^Datum A on |Error|not /);
 expect(output).toMatch(/^Datum A on Plate face \d+, Front view at [\d.]+, [\d.]+ \(Plate\)\.$/);
 const byCommand=listed(await run(page,'datum Plate',/Datum A/));
 expect(byCommand.target).toBe(`${plate}:f1`);

 // The dialog draws it, attached (no lost reference).
 const open=page.getByRole('button',{name:'Drawing: Plate',exact:true});
 if(!await open.isVisible())await page.getByRole('button',{name:'Objects',exact:true}).click();
 await press(open);
 const dialog=page.getByRole('dialog',{name:'Drawing sheet',exact:true});
 const preview=dialog.getByRole('img',{name:'Drawing preview'});
 await expect(preview).toContainText('Edges: exact B-rep (1 body)',{timeout:180_000});
 await expect(preview.locator('text').filter({hasText:/^A$/})).toHaveCount(1);
 const gdt=dialog.locator('details.drawing-gdt');
 if(!await gdt.getAttribute('open'))await press(gdt.locator('summary'));
 const datumA=gdt.getByRole('button',{name:'Datum A',exact:true});
 await expect(datumA).toBeVisible();
 await expect(dialog.getByText('Reference lost')).toHaveCount(0);

 // Where the face is drawn: the marker the row shows on hover, as paper points.
 await datumA.dispatchEvent('pointerenter');
 const d=await preview.locator('.drawing-gdt-marker').getAttribute('d');
 await datumA.dispatchEvent('pointerleave');
 const numbers=d!.match(/-?[\d.]+/g)!.map(Number);
 const face=[(numbers[0]+numbers[2])/2,210-(numbers[1]+numbers[3])/2];
 const screen=(x:number,y:number)=>preview.evaluate((svg,[px,py])=>{
  const point=new DOMPoint(px,210-py).matrixTransform((svg as unknown as SVGSVGElement).getScreenCTM()!);
  return {x:point.x,y:point.y};
 },[x,y] as const);
 const tap=async(x:number,y:number)=>{const p=await screen(x,y);if(touch)await page.touchscreen.tap(p.x,p.y);else await page.mouse.click(p.x,p.y);};

 // Remove it, and place it again by hand: the face in the front view, then the command's place.
 await press(gdt.getByRole('button',{name:'Remove Datum A'}));
 await expect(datumA).toHaveCount(0);
 await expect(preview.locator('text').filter({hasText:/^A$/})).toHaveCount(0,{timeout:120_000});
 const add=gdt.getByRole('button',{name:'Add datum or tolerance'});
 await expect(add).toBeEnabled({timeout:120_000});
 expect((await add.boundingBox())!.height).toBeGreaterThanOrEqual(40);
 // The letter list kept B (the first free letter while A was placed); choose A again.
 await gdt.getByLabel('Datum letter').selectOption('A');
 await press(add);
 await preview.scrollIntoViewIfNeeded();
 await tap(face[0],face[1]+.2);
 await expect(preview.locator('.drawing-gdt-marker')).toHaveCount(1);
 await expect(gdt.getByLabel('Attached to')).toContainText('Front view');
 await tap(byCommand.at[0],byCommand.at[1]);
 await expect(datumA).toBeVisible({timeout:120_000});
 await press(dialog.getByRole('button',{name:'Save drawing sheet'}));
 await expect(dialog).toBeHidden();

 const byHand=listed(await run(page,'datum Plate',/Datum A/));
 expect(byHand.target).toBe(byCommand.target);
 expect(byHand.view).toBe(byCommand.view);
 expect(byHand.label).toBe(byCommand.label);
 for(const i of [0,1])expect(Math.abs(byHand.at[i]-byCommand.at[i])).toBeLessThan(.5);

 // A frame by command; removing the datum it uses is refused until the frame goes.
 expect(await run(page,`tolerance Plate parallelism 0.1 datums A ${plate}:f0`,/^Tolerance 1|Error|not /)).toMatch(/^Tolerance 1 · Parallelism on Plate face \d+, \w+ view at /);
 expect(await run(page,'datum delete Plate A',/used by tolerance|Removed/)).toContain('Datum A is used by tolerance 1');
 expect(await run(page,'tolerance delete Plate 1',/Removed|has no/)).toBe('Removed tolerance 1 from Plate.');
 expect(await run(page,'datum delete Plate A',/Removed|used by/)).toBe('Removed datum A from Plate.');
 expect(await run(page,'datum Plate',/No datums|Datum/)).toContain('No datums or tolerances.');
 await expect(root).not.toHaveAttribute('data-state','error');
});
