// SPDX-License-Identifier: BSD-3-Clause
// Where bodies overlap is drawn in the view: from the check's list, and live while a joint moves. And the parts list.
import {expect,test} from '@playwright/test';
import {toolbarButton} from './ui.js';
import {modelling,openModel} from './modelling-helpers.js';
const place=(x:number,y=0,z=0)=>({transform:{position:[x,y,z] as [number,number,number],rotation:[0,0,0] as [number,number,number],scale:[1,1,1] as [number,number,number]}});

test('overlaps are marked in the view, at rest and while a joint moves',async({page},info)=>{
 test.setTimeout(400_000);const m=modelling(page,info);
 await openModel(page,session=>{
  const base=session.add({kind:'cylinder',radius:5,height:6,segments:24},{name:'Base'}),arm=session.add({kind:'box',size:[40,6,6]},{name:'Arm',...place(20)});
  session.add({kind:'box',size:[10,10,20]},{name:'Post',...place(0,30)});const cap=session.add({kind:'box',size:[10,10,10]},{name:'Cap',...place(0,34,8)});
  session.addJoint('hinge',base,arm,[0,0,0],[0,0,1],{limits:[0,Math.PI]});session.setExplodedView({id:'apart',name:'Apart',steps:[{id:'up',bodies:[cap],direction:[0,0,1],distance:28}]});session.select([]);
 });
 const palette=async(search:string,option:string)=>{await toolbarButton(page,'Command palette');const dialog=page.getByRole('dialog',{name:'Command palette'});await dialog.getByRole('combobox',{name:'Search CAD commands'}).fill(search);await m.press(dialog.getByRole('option',{name:option,exact:true}));};
 // At rest: Post and Cap share a block, Base and Arm the hinge.
 await palette('overlap','Check interference');const check=page.getByRole('dialog',{name:'Check interference'});
 await expect(check.getByText('2 overlapping pairs')).toBeVisible({timeout:60_000});await m.press(check.getByRole('button',{name:/Post and Cap overlap/}));
 const bar=page.getByRole('toolbar',{name:'Overlaps in the view'});await expect(bar).toContainText('Post and Cap overlap 6 mm deep (420 mm³)');await expect(m.canvas).toHaveAttribute('data-finding-colour','#a80020');await expect(m.canvas).toHaveAttribute('data-finding',/^[1-9]/);await page.waitForTimeout(600);
 await page.screenshot({path:info.outputPath('rest.png')});
 await m.press(bar.getByRole('button',{name:'Next'}));await expect(bar).toContainText('Base and Arm');await m.press(bar.getByRole('button',{name:'Done'}));await expect(bar).toBeHidden();await expect(m.canvas).not.toHaveAttribute('data-finding',/./);
 // On the slider: at the start only what is there at rest; at a right angle the arm stands in the post.
 await palette('gear motion','Check mechanism');const assembly=page.getByRole('dialog',{name:'Assembly'});await m.press(assembly.getByRole('button',{name:'Move on a slider'}));
 const pose=page.getByRole('toolbar',{name:'Assembly presentation'}),slider=pose.getByRole('slider');
 await expect(pose).toHaveAttribute('data-checked','true',{timeout:60_000});await expect(pose).toHaveAttribute('data-overlaps','1');
 await slider.fill('500');await expect(pose).toHaveAttribute('data-value','0.500');await expect(pose).toHaveAttribute('data-checked','true',{timeout:60_000});await expect(pose).toHaveAttribute('data-overlaps','2');
 await page.screenshot({path:info.outputPath('pose.png')});
 const toggle=pose.getByRole('button',{name:'Show where parts overlap'});await m.press(toggle);await expect(m.canvas).not.toHaveAttribute('data-finding',/./);await m.press(toggle);await expect(pose).toHaveAttribute('data-overlaps','2',{timeout:60_000});
 // Playing keeps going past the end of the range.
 await slider.fill('900');await m.press(pose.getByRole('button',{name:'Play'}));const seen:number[]=[];for(let i=0;i<14;i++){seen.push(Number(await pose.getAttribute('data-value')));await page.waitForTimeout(150);}
 expect(seen.some((v,i)=>i>0&&v<seen[i-1])).toBe(true);await pose.getByRole('button',{name:'Pause'}).dispatchEvent('click');await m.press(pose.getByRole('button',{name:'Done'}));await expect(m.canvas).not.toHaveAttribute('data-finding',/./);
 // An exploded view: put together the cap stands in the post, pulled apart nothing does; marked while it plays, too.
 await palette('explode assembly animation','Exploded view');await expect(pose).toContainText('Apart: 100 %');await expect(pose).toHaveAttribute('data-checked','true',{timeout:60_000});await expect(pose).toHaveAttribute('data-overlaps','0');await expect(m.canvas).not.toHaveAttribute('data-finding',/./);
 await slider.fill('0');await expect(pose).toHaveAttribute('data-overlaps','1',{timeout:60_000});await expect(m.canvas).toHaveAttribute('data-finding-colour','#a80020');
 // 28 mm up on the whole: at 24 % the cap has 0.28 mm left in the post.
 await slider.fill('240');await expect(pose).toHaveAttribute('data-value','0.240');await expect(pose).toHaveAttribute('data-checked','true',{timeout:60_000});await expect(m.canvas).toHaveAttribute('data-finding-colour',/^#ff[5-9]/);await page.screenshot({path:info.outputPath('explode.png')});
 await m.press(pose.getByRole('button',{name:'Play'}));await expect(pose).toHaveAttribute('data-value','1.000',{timeout:30_000});await expect(pose).toHaveAttribute('data-overlaps','0',{timeout:30_000});await expect(m.canvas).not.toHaveAttribute('data-finding',/./);await m.press(pose.getByRole('button',{name:'Done'}));
 // The parts list.
 await palette('bill of materials','Parts list');await expect(assembly.getByText(/^Total: 4 parts/)).toBeVisible({timeout:60_000});await expect(assembly.locator('.parts-table tr')).toHaveCount(5);
 await page.screenshot({path:info.outputPath('parts.png')});
 const download=page.waitForEvent('download');await m.press(assembly.getByRole('button',{name:'CSV'}));expect((await download).suggestedFilename()).toBe('parts.csv');
});
