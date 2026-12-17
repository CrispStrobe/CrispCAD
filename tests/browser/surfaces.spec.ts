// SPDX-License-Identifier: BSD-3-Clause
// Surfaces in the editor: a sheet pulled along an edge of a block and thickened, sheets joined until they close (the open
// edges red until then), and a block cut with a sheet. By mouse on `chromium` and by finger on `ipad`.
import {expect,test} from '@playwright/test';
import type {Page} from '@playwright/test';
import {addBlock,modelling,openModel,ready} from './modelling-helpers.js';

const panelOf=(page:Page,name:string)=>page.getByRole('region',{name,exact:true});
const exact=(panel:ReturnType<typeof panelOf>)=>expect(panel).toHaveAttribute('data-phase','exact',{timeout:90_000});
const sheetBar=(page:Page)=>page.getByRole('toolbar',{name:'Sheets',exact:true});
async function apply(page:Page,m:ReturnType<typeof modelling>,panel:ReturnType<typeof panelOf>){
 const button=panel.getByRole('button',{name:'Apply'});await button.scrollIntoViewIfNeeded();await m.press(button);await expect(panel).toBeHidden({timeout:90_000});await ready(page);
}
test.beforeEach(({page})=>{page.on('pageerror',error=>console.log('page error:',error.message));page.on('console',message=>{if(message.type()==='error')console.log('console error:',message.text());});});
const corners=[[0,0,0],[20,0,0],[20,10,0],[0,10,0],[0,0,5],[20,0,5],[20,10,5],[0,10,5]];
const side=([a,b,c,d]:readonly number[],name:string)=>`surface between --line "${corners[a]} ${corners[b]}" --line "${corners[d]} ${corners[c]}" --name ${name}`;

test('a sheet along an edge of a block, then thickened into a wall',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,session=>{addBlock(session,[40,20,10]);});const m=modelling(page,info);
 await m.goInside();
 // The long top edge at the front: the one nearest the bottom of the view among the top edges.
 const edges=(await m.edges()).filter(edge=>edge.visible),top=edges.sort((a,b)=>a.y-b.y).slice(0,4).sort((a,b)=>b.y-a.y)[0];
 await m.chooseEdges(top);
 const length=Number(/Edge, ([\d.]+) mm/.exec((await m.bar.textContent())??'')![1]);
 await m.press(m.bar.getByRole('button',{name:'Surface',exact:true}));
 const panel=panelOf(page,'Surface');await exact(panel);
 await expect(panel.getByRole('button',{name:'Along',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(panel).toContainText('along +Z');
 await page.screenshot({path:info.outputPath('1-surface-along.png')});
 await m.canvas.focus();await page.keyboard.type('15');await page.keyboard.press('Enter');await exact(panel);
 await page.screenshot({path:info.outputPath('2-surface-15.png')});
 await apply(page,m,panel);
 // The new sheet is selected; the bar says what it is and offers Thicken.
 const bar=sheetBar(page);await expect(bar).toBeVisible();await expect(bar).toContainText('Open sheet, 4 open edges: never printed or exported as a solid.');
 await expect(m.canvas).toHaveAttribute('data-sheets','1');
 await page.screenshot({path:info.outputPath('3-sheet-selected.png')});
 await m.press(bar.getByRole('button',{name:'Thicken',exact:true}));
 const thicken=panelOf(page,'Thicken');await exact(thicken);
 await m.canvas.focus();await page.keyboard.type('3');await page.keyboard.press('Enter');await exact(thicken);
 await page.screenshot({path:info.outputPath('4-thicken.png')});
 await apply(page,m,thicken);
 await expect(m.canvas).toHaveAttribute('data-sheets','0');
 // The edge's length × 15 × 3 mm.
 expect(await m.volume('Thickened Surface')).toBeCloseTo(length*15*3,3);
});

test('sheets joined: red open edges until the last one closes them',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,()=>{});const m=modelling(page,info);
 for(const [i,face] of [[0,1,2,3],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]].entries())await m.run(side(face,`F${i+1}`),/open sheet/);
 await m.run('select F1 F2 F3 F4 F5',/5/);
 const bar=sheetBar(page);await expect(bar).toContainText('5 sheets: join them into one body.');
 await page.screenshot({path:info.outputPath('1-five-sheets.png')});
 await m.press(bar.getByRole('button',{name:'Join',exact:true}));
 const panel=panelOf(page,'Join');await exact(panel);
 await expect(panel).toContainText('4 edges are still open (red): it stays a sheet.');
 await page.screenshot({path:info.outputPath('2-join-open.png')});
 await apply(page,m,panel);
 // The join is selected, still a sheet; with the last face it closes.
 await expect(bar).toContainText('Open sheet, 4 open edges');
 await m.run('select "Join of F1" F6',/2/);
 await m.press(bar.getByRole('button',{name:'Join',exact:true}));
 const last=panelOf(page,'Join');await exact(last);await expect(last).toContainText('Closed all round: a solid, ready to print.');
 await page.screenshot({path:info.outputPath('3-join-closed.png')});
 await apply(page,m,last);await expect(m.canvas).toHaveAttribute('data-sheets','0');
 expect(await m.volume('Join of Join of F1')).toBeCloseTo(1000,6);
});

test('a block cut with a sheet, both sides kept',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,session=>{session.add({kind:'box',size:[40,40,20]},{name:'Block',transform:{position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]}});});const m=modelling(page,info);
 await m.run('surface between --spline "-30,-30,0 0,-30,6 30,-30,0" --spline "-30,30,0 0,30,6 30,30,0" --name Knife',/open sheet/);
 await m.run('select Block Knife',/2/);
 const bar=sheetBar(page);await expect(bar).toContainText('Cut the body with the sheet');
 await m.press(bar.getByRole('button',{name:'Cut with it',exact:true}));
 const panel=panelOf(page,'Cut with it');await exact(panel);
 await panel.getByRole('combobox',{name:'Keep'}).selectOption('both');await exact(panel);
 await page.screenshot({path:info.outputPath('1-cut-both.png')});
 await apply(page,m,panel);
 const above=await m.volume('Block above the sheet'),below=await m.volume('Block below the sheet');
 expect(above+below).toBeCloseTo(32000,3);expect(above).toBeLessThan(16000);
});

async function menu(page:Page,m:ReturnType<typeof modelling>,label:string){
 const summary=page.locator('summary[aria-label="Edit menu"]');
 if(!await summary.evaluate(node=>(node.parentElement as HTMLDetailsElement).open))await m.press(summary);
 await m.press(page.locator(`details[open] button[data-command][aria-label="${label}"]`).last());
}

test('P12b2: change distance afterwards, fillet two sheets, trim by solid, two-body between, and pick points in view',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,session=>{
  session.add({kind:'box',size:[10,10,10]},{name:'Left',transform:{position:[-20,0,5],rotation:[0,0,0],scale:[1,1,1]}});
  session.add({kind:'box',size:[10,10,10]},{name:'Right',transform:{position:[20,0,5],rotation:[0,0,0],scale:[1,1,1]}});
  session.add({kind:'box',size:[12,12,20]},{name:'Cutter',transform:{position:[10,10,5],rotation:[0,0,0],scale:[1,1,1]}});
 });
 const m=modelling(page,info);
 const tapView=async(x:number,y:number)=>{if(info.project.use.hasTouch)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);};
 // 1. Pick points in the view for Surface (Surface from points)
 await menu(page,m,'Surface from points');
 const ptsPanel=panelOf(page,'Surface from points');await expect(ptsPanel).toBeVisible();
 const box=(await m.canvas.boundingBox())!;
 await tapView(box.x+box.width*0.38,box.y+box.height*0.58);
 await tapView(box.x+box.width*0.62,box.y+box.height*0.58);
 await exact(ptsPanel);
 await apply(page,m,ptsPanel);
 await expect(m.canvas).toHaveAttribute('data-sheets','1');
 // 2. Change an along surface's distance afterwards from the sheet bar
 const bar=sheetBar(page);await expect(bar).toBeVisible();
 await m.press(bar.getByRole('button',{name:'Change distance',exact:true}));
 const distPanel=panelOf(page,'Change distance');await exact(distPanel);
 await m.canvas.focus();await page.keyboard.type('22');await page.keyboard.press('Enter');await exact(distPanel);
 await apply(page,m,distPanel);
 // 3. Surface between edges of two bodies (select Left and Right, run Exact › Surface)
 await m.run('select Left Right',/2/);
 await menu(page,m,'Surface');
 const betweenPanel=panelOf(page,'Surface');await expect(betweenPanel).toBeVisible();
 await expect(betweenPanel.getByRole('button',{name:'Between',exact:true})).toHaveAttribute('aria-pressed','true');
 await m.press(betweenPanel.getByText('More'));
 const checks=betweenPanel.locator('input[type="checkbox"]');
 await checks.nth(0).check();
 await checks.nth(12).check();
 await exact(betweenPanel);
 await apply(page,m,betweenPanel);
 // 4. Fillet between two sheets
 await m.run('surface between --line "0,0,0 20,0,0" --line "0,20,0 20,20,0" --name Floor',/open sheet/);
 await m.run('surface between --line "0,0,0 20,0,0" --line "0,0,20 20,0,20" --name Wall',/open sheet/);
 await m.run('select Floor Wall',/2/);
 await expect(bar).toContainText('2 sheets: join or fillet them.');
 await m.press(bar.getByRole('button',{name:'Fillet sheets',exact:true}));
 const filletPanel=panelOf(page,'Fillet sheets');await exact(filletPanel);
 await m.canvas.focus();await page.keyboard.type('3');await page.keyboard.press('Enter');await exact(filletPanel);
 await apply(page,m,filletPanel);
 // 5. Trim a sheet by a solid
 await m.run('surface between --line "-10,-10,5 30,-10,5" --line "-10,30,5 30,30,5" --name Plate',/open sheet/);
 await m.run('select Plate Cutter',/2/);
 await m.press(bar.getByRole('button',{name:'Trim sheet',exact:true}));
 const trimPanel=panelOf(page,'Trim sheet');await exact(trimPanel);
 await trimPanel.getByRole('combobox',{name:'Keep'}).selectOption('outside');await exact(trimPanel);
 await apply(page,m,trimPanel);
});
