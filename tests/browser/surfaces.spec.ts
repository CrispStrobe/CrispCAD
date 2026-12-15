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
