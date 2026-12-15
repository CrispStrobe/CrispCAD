// SPDX-License-Identifier: BSD-3-Clause
// Tilting faces for a mould (draft) and the groups around a chosen edge, by mouse on `chromium` and by
// finger on `ipad`: red faces still stick, one button tilts them all, another face can keep its size,
// the arrow changes the angle, and an existing tilt opens with its values.
import {expect,test} from '@playwright/test';
import {addBlock,modelling,openModel,ready} from './modelling-helpers.js';

const frustum=(angle:number,w=40,d=30,h=20)=>{const inset=h*Math.tan(angle*Math.PI/180),area=(i:number)=>(w-2*i)*(d-2*i);return h/6*(area(0)+4*area(inset/2)+area(inset));};

test('tilt every side of a block with the arrow, then let the top keep its size',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,session=>{addBlock(session,[40,30,20]);});
 const m=modelling(page,info);await m.tapAt(await m.centre());await expect(m.canvas).toHaveAttribute('data-selected','1');
 await m.press(page.locator('summary[aria-label="Edit menu"]'));await m.press(page.getByRole('button',{name:'Tilt faces',exact:true}));
 const panel=page.getByRole('region',{name:'Tilt faces',exact:true}),arrow=page.getByRole('slider',{name:'Angle'});
 await expect(panel).toContainText('Tap the faces to tilt. Red ones still stick in a mould.',{timeout:120_000});await expect(panel).toContainText('Keeps its size: Bottom');
 await m.press(panel.getByRole('button',{name:'All red faces · 4'}));await expect(panel.getByRole('button',{name:/All red faces/})).toHaveCount(0);
 await expect(panel).toContainText('4 faces tilted');await expect(panel).toHaveAttribute('data-phase','exact',{timeout:60_000});
 const box=(await arrow.boundingBox())!,start={x:box.x+box.width/2,y:box.y+box.height/2},view=(await m.canvas.boundingBox())!,c=await m.centre();
 const far=Math.hypot(view.x+c.x-start.x,view.y+c.y-start.y);
 await m.drag(start,{x:start.x+(view.x+c.x-start.x)/far*40,y:start.y+(view.y+c.y-start.y)/far*40},async()=>{await expect(panel).toHaveAttribute('data-phase','preview');expect(Number(await arrow.getAttribute('aria-valuenow'))).toBeGreaterThan(3);});
 await expect(panel).toHaveAttribute('data-phase','exact',{timeout:60_000});
 const angle=panel.getByRole('textbox',{name:'Angle',exact:true});await angle.fill('5');await angle.press('Enter');
 await expect(panel).toHaveAttribute('data-phase','exact',{timeout:60_000});
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:60_000});await ready(page);
 expect(await m.volume('Draft of Block')).toBeCloseTo(frustum(5),3);
 // Opened again: its values, and another face that keeps its size, chosen by a tap in the view.
 const direction=page.getByRole('combobox',{name:'View direction'});
 await direction.selectOption('front');await m.goInside();await expect(m.bar).toContainText('1 face');
 await expect(m.bar.getByRole('button',{name:'Tilt',exact:true})).toBeHidden();await m.press(m.bar.getByRole('button',{name:'Change tilt'}));
 await direction.selectOption('top');await expect(panel).toContainText('4 faces tilted',{timeout:60_000});
 await expect(angle).toHaveValue('5');
 await m.press(panel.getByRole('button',{name:'Other face'}));await expect(panel).toContainText('Tap the flat face that keeps its size.');
 await m.tapAt(await m.centre());await expect(panel).toContainText('Keeps its size: Top');await expect(panel).toHaveAttribute('data-phase','exact',{timeout:60_000});
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:60_000});await ready(page);
 expect(await m.volume('Draft of Block')).toBeCloseTo(frustum(5),3);
});

test('started from the top of a block, the top keeps its size and the sides are offered',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,session=>{addBlock(session,[40,30,20]);});
 const m=modelling(page,info);await m.tapAt(await m.centre());
 await page.getByRole('combobox',{name:'View direction'}).selectOption('top');await m.goInside();await expect(m.bar).toContainText('1 face');
 await m.press(m.bar.getByRole('button',{name:'Tilt',exact:true}));
 const panel=page.getByRole('region',{name:'Tilt faces',exact:true});
 await expect(panel).toContainText('Keeps its size: Top');await expect(panel).toContainText('Tap the faces to tilt.');await expect(panel.getByRole('alert')).toBeHidden();
 await m.press(panel.getByRole('button',{name:'All red faces · 4'}));
 await expect(panel).toContainText('4 faces tilted');await expect(panel).toHaveAttribute('data-phase','exact',{timeout:60_000});
 // The bottom lies level with the top: it says why it cannot tilt, and the result stays.
 await m.press(panel.getByText('More',{exact:true}));await m.press(panel.getByRole('checkbox',{name:'Bottom',exact:true}));
 await expect(panel).toContainText('Bottom lies level with the face that keeps its size. Tilt the sides, or choose another face to keep.');
 await expect(panel.getByRole('checkbox',{name:'Bottom',exact:true})).not.toBeChecked();await expect(panel).toHaveAttribute('data-phase','exact');
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:60_000});await ready(page);
 expect(await m.volume('Draft of Block')).toBeCloseTo(frustum(3),3);
});

test('the groups around a chosen edge say how many edges they hold and choose them',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,session=>{addBlock(session,[40,30,20]);});
 const m=modelling(page,info);await m.goInside();
 await m.chooseEdges((await m.edges()).find(edge=>edge.visible)!);
 await m.press(m.bar.getByRole('button',{name:'Round edges'}));
 const panel=page.getByRole('region',{name:'Round edges',exact:true}),offers=panel.getByRole('group',{name:'Choose more edges'});
 await expect(panel).toContainText(/Edge, \d+ mm/);
 await expect(offers.getByRole('button',{name:/^Around \w+ · 4$/})).toHaveCount(2);
 await m.press(offers.getByRole('button',{name:'Same size · 4'}));
 // Exactly the group's edges: kept as a rule (P15 part two).
 await expect(panel).toContainText('Same size · 4, kept as a rule');await expect(offers.getByRole('button',{name:'Same size · 4'})).toHaveCount(0);
 await expect(panel).toHaveAttribute('data-phase','exact',{timeout:60_000});
 for(const button of await offers.getByRole('button').all())expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
});
