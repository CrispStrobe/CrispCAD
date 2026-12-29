// SPDX-License-Identifier: BSD-3-Clause
import {expect,test} from '@playwright/test';
import {modelling,ready} from './modelling-helpers.js';
import {reveal} from './panels.js';

test('pick and save an exact detail view and automatic center marks',async({page},info)=>{
 test.setTimeout(300_000);
 await page.goto('/');await ready(page);
 const {press,run,touch}=modelling(page,info);
 await run('box 60,40,8 0,0,4',/Box/i);
 for(const [index,[x,y]] of [[10,0],[0,10],[-10,0],[0,-10]].entries()){
  await run(`cylinder 2 24 ${x},${y},0`,/Cylinder/i);
  await run(`rename Cylinder Drill${index+1}`,/Drill/i);
 }
 await run('subtract Box Drill1 Drill2 Drill3 Drill4',/Subtract/i);
 await run('drawing new assembly title Plate scale 1:1 hidden off',/Plate/i);

 const open=page.getByRole('button',{name:'Drawing: Plate',exact:true});
 const show=async()=>{await reveal(page,open,'Objects');await press(open);};
 await show();
 const dialog=page.getByRole('dialog',{name:'Drawing sheet',exact:true});
 const preview=dialog.getByRole('img',{name:'Drawing preview'});
 const exact=dialog.getByRole('checkbox',{name:'Exact edges (B-rep)'});
 const panel=dialog.locator('.drawing-detail-controls');
 const marks=panel.getByRole('checkbox',{name:'Center marks and bolt circles',exact:true});
 const detail=panel.getByRole('checkbox',{name:'Show detail view',exact:true});
 const pick=panel.getByRole('button',{name:'Pick detail center',exact:true});
 const radius=panel.getByLabel('Detail radius (mm)',{exact:true});
 const magnification=panel.getByLabel('Detail magnification',{exact:true});
 await press(panel.locator('summary'));
 await expect(marks).toBeDisabled();
 await expect(detail).toBeDisabled();
 await press(exact);
 await expect(preview).toContainText('Edges: exact B-rep (1 body)',{timeout:120_000});
 const markLabel=panel.getByText('Center marks and bolt circles',{exact:true});
 const detailLabel=panel.getByText('Show detail view',{exact:true});
 await press(markLabel);
 const initialBoltCircle=preview.locator('circle.drawing-centerline');
 await expect(initialBoltCircle).toHaveCount(1,{timeout:120_000});
 await expect(preview.locator('path.drawing-center')).toHaveCount(8);
 await press(detailLabel);
 await expect(pick).toBeEnabled({timeout:120_000});
 if(touch)for(const control of [pick,radius,magnification,detailLabel])
  expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);

 // Pick the rightmost projected bore center without pinning the paper layout in the test.
 await press(pick);
 await expect(pick).toHaveAttribute('aria-pressed','true');
 await preview.scrollIntoViewIfNeeded();
 const point=await preview.locator('circle.drawing-visible[r="2"]').evaluateAll(holes=>{
  const hole=holes.reduce((right,next)=>Number(next.getAttribute('cx'))>Number(right.getAttribute('cx'))?next:right);
  const svg=(hole as SVGCircleElement).ownerSVGElement!;
  const target=new DOMPoint(Number(hole.getAttribute('cx')),Number(hole.getAttribute('cy'))).matrixTransform(svg.getScreenCTM()!);
  return {x:target.x,y:target.y};
 });
 if(touch)await page.touchscreen.tap(point.x,point.y);else await page.mouse.click(point.x,point.y);
 await expect(pick).toHaveAttribute('aria-pressed','false');
 const x=panel.getByLabel('Detail center X (mm)',{exact:true}),y=panel.getByLabel('Detail center Y (mm)',{exact:true});
 expect(Math.abs(Number(await x.inputValue())-10)).toBeLessThan(.5);
 expect(Math.abs(Number(await y.inputValue()))).toBeLessThan(.5);
 await x.fill('10');await y.fill('0');
 await radius.fill('5');
 await magnification.selectOption('3');
 const rendered=async()=>{
  await expect(preview).toContainText('Detail A · 3:1',{timeout:120_000});
  await expect(preview).not.toContainText('Isometric view');
  await expect(preview.locator('circle.drawing-centerline')).toHaveCount(2);
  await expect(preview.locator('circle.drawing-visible[r="6"]')).toHaveCount(1);
 };
 await rendered();

 const save=dialog.getByRole('button',{name:'Save drawing sheet',exact:true});
 await press(exact);
 await expect(save).toBeDisabled();
 await expect(marks).toBeChecked();
 await expect(detail).toBeChecked();
 await press(exact);
 await rendered();
 await press(save);
 await expect(dialog).toBeHidden();
 await expect.poll(()=>page.evaluate(()=>{
  const project=JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')!);
  return {centerMarks:project.drawings?.[0]?.centerMarks,detail:project.drawings?.[0]?.detail};
 })).toEqual({centerMarks:true,detail:{view:0,center:[10,0],radius:5,magnification:3}});
 await page.reload();await ready(page);await show();
 await expect(marks).toBeChecked();
 await expect(detail).toBeChecked();
 await expect(x).toHaveValue('10');
 await expect(radius).toHaveValue('5');
 await expect(magnification).toHaveValue('3');
 await rendered();
 await preview.screenshot({path:info.outputPath('detail-view.png'),animations:'disabled'});
});
