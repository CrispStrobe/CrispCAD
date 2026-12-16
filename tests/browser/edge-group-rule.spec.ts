// SPDX-License-Identifier: BSD-3-Clause
// Edges chosen as a group are kept as a rule (P15 part two, document version 72), by mouse on `chromium` and by finger on
// `ipad`: the panel says so, a later change that adds an edge to the group asks beside the model, and "Take all" rounds
// the new edge too.
import {expect,test} from '@playwright/test';
import {modelling,openModel,ready} from './modelling-helpers.js';

/** A block with a hole whose place is a script parameter: at x 100 it misses the block. The cylinder is centred, so it passes the top. */
const source='param holex: mm = 100;\nreturn subtract(extrudeProfile(20, polygon2d([[-20, -15], [20, -15], [20, 15], [-20, 15]])), move([holex, 0, 10], cylinder(3, 50)));';
const seed=(session:Parameters<Parameters<typeof openModel>[1]>[0])=>{session.addCode({version:1,language:'brickwright-cad-script',parameters:{},source},'Block');};

test('a group of edges is kept as a rule and asks when it holds more',async({page},info)=>{
 test.setTimeout(400_000);
 await openModel(page,seed);
 const m=modelling(page,info);
 // The hole's place follows a design parameter, so changing it is an ordinary edit after which the features are recomputed.
 await m.tapAt(await m.centre());await m.run('param hx 100 mm',/hx/);expect(await m.run('param drive Block holex hx',/hx/)).toContain('holex of Block = hx');await ready(page);
 await page.getByRole('combobox',{name:'View direction'}).selectOption('top');await m.goInside();
 await m.chooseEdges((await m.edges()).find(edge=>edge.visible)!);
 await m.press(m.bar.getByRole('button',{name:'Round edges'}));
 const panel=page.getByRole('region',{name:'Round edges',exact:true}),offers=panel.getByRole('group',{name:'Choose more edges'});
 const around=offers.getByRole('button',{name:/^Around .*top.* · 4$/i});
 await expect(around).toHaveCount(1);await m.press(around);
 await expect(panel).toContainText('kept as a rule');
 await expect(panel).toHaveAttribute('data-phase','exact',{timeout:60_000});
 await page.screenshot({path:info.outputPath('kept-as-rule.png')});
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:60_000});await ready(page);
 // The hole moves into the block: the top has a fifth edge. Nothing is rebuilt; the question stands beside the model.
 expect(await m.run('param hx 0 mm',/hx/)).toContain('Parameter hx = 0');
 const ask=page.locator('[data-ask=edge-group]');
 await expect(ask).toBeVisible({timeout:120_000});
 await expect(ask).toContainText(/^Fillet of Block: 4 edges around Block top .* were chosen, now there are 5\. Nothing was rebuilt\./);await expect(ask).not.toContainText('edge-group');
 const take=ask.getByRole('button',{name:'Take all 5'}),keep=ask.getByRole('button',{name:'Keep the 4 chosen'});
 for(const button of [take,keep])expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await page.screenshot({path:info.outputPath('asks.png')});
 await m.press(take);await expect(ask).toBeHidden({timeout:120_000});await ready(page);
 expect(await m.run('edge-group "Fillet of Block"',/as chosen|were chosen/)).toMatch(/5 edges around .*, as chosen/);
 await page.screenshot({path:info.outputPath('taken.png')});
});

test('a kernel-aware edit (script-number) goes through and shows the edge-group question beside the model (P15c)',async({page},info)=>{
 test.setTimeout(300_000);
 await openModel(page,seed);
 const m=modelling(page,info);
 await page.getByRole('combobox',{name:'View direction'}).selectOption('top');await m.goInside();
 await m.chooseEdges((await m.edges()).find(edge=>edge.visible)!);
 await m.press(m.bar.getByRole('button',{name:'Round edges'}));
 const panel=page.getByRole('region',{name:'Round edges',exact:true}),offers=panel.getByRole('group',{name:'Choose more edges'});
 await m.press(offers.getByRole('button',{name:/^Around .*top.* · 4$/i}));
 await expect(panel).toHaveAttribute('data-phase','exact',{timeout:60_000});
 await m.press(panel.getByRole('button',{name:'Apply'}));await expect(panel).toBeHidden({timeout:60_000});await ready(page);
 // script-number moves the hole into the block: the edit commits, the fillet stays stale, and the question stands beside the model.
 expect(await m.run('script-number set Block holex 100 0',/were chosen/)).toMatch(/4 edges around Block top .* were chosen, now there are 5/);
 const ask=page.locator('[data-ask=edge-group]');
 await expect(ask).toBeVisible({timeout:120_000});
 await m.press(ask.getByRole('button',{name:'Take all 5'}));await expect(ask).toBeHidden({timeout:120_000});await ready(page);
 expect(await m.run('edge-group "Fillet of Block"',/as chosen|were chosen/)).toMatch(/5 edges around .*, as chosen/);
});
