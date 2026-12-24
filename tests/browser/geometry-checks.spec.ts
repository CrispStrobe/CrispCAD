// SPDX-License-Identifier: BSD-3-Clause
// Read-only checks on the evaluated meshes by touch (run it on the `ipad` project): Check
// interference (static, with a clearance), Measure (mesh) (no exact kernel) and the Section probe
// with its stack scan, opened from the command palette, and `section` in the terminal. None of
// them adds a history entry, and none loads the exact kernel.
import {expect,test} from '@playwright/test';
import {toolbarButton} from './ui.js';
import type {Locator,Page} from '@playwright/test';
import {createCadSession,serializeDocument} from '@brickwright/cad-core';

const STORAGE='brickwright-cad:standalone:v1';
const at=(position:[number,number,number])=>({position,rotation:[0,0,0] as [number,number,number],scale:[1,1,1] as [number,number,number]});

async function touchSized(controls:Locator[]){
 for(const control of controls)expect((await control.boundingBox())!.height,await control.evaluate(e=>e.outerHTML.slice(0,80))).toBeGreaterThanOrEqual(44);
}

test('check interference, measure meshes and probe sections without the exact kernel',async({page},info)=>{
 test.setTimeout(300_000);
 const touch=!!info.project.use.hasTouch,press=async(target:Locator)=>touch?target.tap():target.click();
 const session=createCadSession();
 // A and B overlap by 5 × 20 × 20 mm; C stands 5 mm clear of B.
 session.add({kind:'box',size:[20,20,20]},{name:'Block A',transform:at([0,0,10])});
 session.add({kind:'box',size:[20,20,20]},{name:'Block B',transform:at([15,0,10])});
 session.add({kind:'box',size:[20,20,10]},{name:'Block C',transform:at([40,0,5])});
 await page.addInitScript(([key,document])=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem(key,document);sessionStorage.setItem('seeded','1');}},[STORAGE,serializeDocument(session.state.document)] as const);
 const exactRequests:string[]=[];
 page.on('request',request=>{if(/\/assets\/exact\/|step-tessellator/i.test(request.url()))exactRequests.push(request.url());});
 await page.goto('/');
 const root=page.locator('#cad-root');
 await expect(root).toHaveAttribute('data-state','ready',{timeout:120_000});
 const iterations=await page.getByLabel('Model iteration',{exact:true}).locator('option').count();
 const palette=page.getByRole('dialog',{name:'Command palette'});
 const openPalette=async(search:string,option:string)=>{
  await toolbarButton(page,'Command palette');
  await palette.getByRole('combobox',{name:'Search CAD commands'}).fill(search);
  await press(palette.getByRole('option',{name:option}));
 };

 // Check interference: the overlap at once; with a 6 mm clearance, the near pair too.
 await openPalette('clash','Check interference');
 const interference=page.getByRole('dialog',{name:'Check interference'});
 await expect(interference).toContainText('Block A and Block B overlap 5 mm deep (2,000 mm³)',{timeout:120_000});
 await expect(interference).toContainText('1 overlapping pairs');
 const clearance=interference.getByRole('spinbutton',{name:'Clearance (mm)'});
 await clearance.fill('6');
 await press(interference.getByRole('button',{name:'Run',exact:true}));
 await expect(interference).toContainText('Block B and Block C are 5 mm apart',{timeout:120_000});
 await expect(interference).toContainText('1 overlapping pairs · 1 pairs closer than 6 mm');
 const pairs=interference.locator('button.manufacturing-finding');
 await touchSized([clearance,interference.locator('label',{hasText:'Include reference parts'}),interference.getByRole('spinbutton',{name:'Smallest overlap (mm³)'}),pairs.first(),interference.getByRole('button',{name:'Run',exact:true}),interference.getByRole('button',{name:'Close',exact:true})]);
 // A pair is shown in the view (a view action), with a bar in place of the dialog.
 await press(pairs.first());
 await expect(page.locator('#cad-root')).not.toHaveAttribute('data-state','error');
 const overlaps=page.getByRole('toolbar',{name:'Overlaps in the view'});await expect(overlaps).toContainText('Block A and Block B overlap 5 mm deep');
 await press(overlaps.getByRole('button',{name:'Done'}));await expect(overlaps).toBeHidden();
 await expect(interference).toBeHidden();

 // Measure (mesh): volumes, areas and closed meshes.
 await toolbarButton(page,'Command palette');
 await palette.getByRole('combobox',{name:'Search CAD commands'}).fill('watertight');
 await press(palette.getByRole('option',{name:'Measure (mesh)'}));
 const measure=page.getByRole('dialog',{name:'Measure (mesh)'});
 await expect(measure.locator('table tbody tr')).toHaveCount(3,{timeout:120_000});
 await expect(measure).toContainText('3 bodies · 20,000 mm³');
 await expect(measure.locator('table tbody tr').first()).toContainText('8,000');
 await expect(measure.locator('table tbody tr').first()).toContainText('closed');
 await touchSized([measure.locator('.manufacturing-toggle').first(),measure.getByRole('button',{name:'Run',exact:true})]);
 await press(measure.getByRole('button',{name:'Close',exact:true}));

 // Section probe: z = 5 cuts all three; the stack scan finds the thinnest section above C.
 await openPalette('thinnest','Section probe');
 const probe=page.getByRole('dialog',{name:'Section probe'});
 await expect(probe).toContainText('bodies cut',{timeout:120_000});
 const normal=probe.getByRole('combobox',{name:'Plane normal'}),offset=probe.getByRole('spinbutton',{name:'Offset along the normal (mm)'});
 await normal.selectOption('z');
 await offset.fill('5');
 await press(probe.getByRole('button',{name:'Probe',exact:true}));
 await expect(probe).toContainText('Section at z = 5 mm: 3 bodies cut',{timeout:120_000});
 await expect(probe.locator('table tbody tr')).toHaveCount(4);
 await expect(probe.locator('table tbody tr').last()).toContainText('1,200');
 await press(probe.locator('.manufacturing-toggle').filter({hasText:'Stack scan for the thinnest section'}));
 const planes=probe.getByRole('spinbutton',{name:'Planes in the scan'});
 await planes.fill('4');
 await press(probe.getByRole('button',{name:'Probe',exact:true}));
 await expect(probe).toContainText('Stack scan: 4 planes',{timeout:120_000});
 // Planes at z = 2.5, 7.5, 12.5 and 17.5: above 10 mm only A and B remain (2 × 400 mm²).
 const thinnest=probe.locator('button.manufacturing-finding').first();
 await expect(thinnest).toContainText('Thinnest section: 800 mm² at z = 12.5 mm');
 await touchSized([normal,offset,planes,thinnest,probe.getByRole('button',{name:'Probe',exact:true})]);
 // Probing at the thinnest plane fills in its offset.
 await press(thinnest);
 await expect(probe).toContainText('Section at z = 12.5 mm: 2 bodies cut',{timeout:120_000});
 await expect(offset).toHaveValue('12.5');
 await press(probe.getByRole('button',{name:'Close',exact:true}));

 // The same probe in the terminal.
 const region=page.getByRole('region',{name:'CAD terminal',exact:true});
 if(!await region.isVisible())await press(page.getByRole('button',{name:'Terminal',exact:true}));
 const input=region.getByRole('combobox',{name:'CAD command'}),entries=region.locator('.terminal-entry');
 await input.fill('section x at 0 "Block A"');await input.press('Enter');
 await expect(entries.last()).toContainText('Block A: area 400 mm²',{timeout:120_000});

 // Read-only, and the exact kernel never loaded.
 expect(await page.getByLabel('Model iteration',{exact:true}).locator('option').count()).toBe(iterations);
 expect(exactRequests).toEqual([]);
 await expect(root).not.toHaveAttribute('data-state','error');
});
