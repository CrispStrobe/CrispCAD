// SPDX-License-Identifier: BSD-3-Clause
// The planetary set with a turning carrier runs in the simulation (run it on the `ipad` project):
// motor A turns the carrier, the ring stays fixed and the sun hinge turns at (zs + zr)/zs − 1 = 3×
// the carrier relative to it (4× in the world), the mechanism check's ratio.
import {test,expect} from '@playwright/test';
import {createPlanetaryDocument,serializeDocument} from '@brickwright/cad-core';
test.setTimeout(300_000);
const angle=async(output:import('@playwright/test').Locator)=>parseFloat((await output.textContent())??'NaN');
test('a planetary set with the ring fixed turns in the simulation at the mechanism check\'s ratios',async({page},info)=>{
 test.skip(!info.project.use.hasTouch,'A touch walkthrough: run on the ipad project.');
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
 const doc=createPlanetaryDocument({fixed:'ring'}),hinge=(name:string)=>doc.joints!.find(j=>doc.nodes[j.bodyB].name===name)!.id;
 const carrier=hinge('Carrier plate'),sun=hinge('Sun gear'),ring=hinge('Ring gear');
 await page.getByLabel('Open CAD project or geometry',{exact:true}).setInputFiles({name:'planetary.bcad',mimeType:'application/json',buffer:Buffer.from(serializeDocument(doc))});
 await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem('brickwright-cad:standalone:v1')||'{}').title),{timeout:120_000}).toBe('Planetary gear set');
 await page.getByRole('button',{name:'Simulate',exact:true}).tap();
 const panel=page.getByRole('region',{name:'Assembly simulation'});await expect(panel).toBeVisible();
 const speed=panel.getByRole('spinbutton',{name:`${carrier}: Speed (degrees/s)`});await speed.fill('30');await speed.press('Tab');
 const torque=panel.getByRole('spinbutton',{name:`${carrier}: Torque limit (Nm)`});await torque.fill('0.5');await torque.press('Tab');
 await expect(panel.getByRole('checkbox',{name:`${carrier}: Drive joint`})).toBeChecked();
 await panel.getByRole('button',{name:'Run simulation',exact:true}).tap();
 await expect(panel).toHaveAttribute('data-state','running',{timeout:120_000});
 await expect.poll(async()=>Number(await panel.getAttribute('data-time')),{timeout:120_000}).toBeGreaterThan(1);
 await panel.getByRole('button',{name:'Pause simulation',exact:true}).tap();await expect(panel).toHaveAttribute('data-state','paused');
 const readout=(id:string)=>panel.getByLabel(`${id}: Joint angle`,{exact:true});
 const c=await angle(readout(carrier)),s=await angle(readout(sun)),r=await angle(readout(ring));
 expect(c).toBeGreaterThan(10);
 // Hinge angles are relative to the carrier and read modulo 360°: the sun 3× it, the ring −1× it
 // (standing still in the world).
 const wrap=(x:number)=>((x+180)%360+360)%360-180;
 expect(Math.abs(wrap(s-3*c))).toBeLessThan(.02*3*c+1);
 expect(Math.abs(wrap(r+c))).toBeLessThan(.02*c+1);
 await expect(panel).not.toContainText(/cannot be simulated/);
 expect(errors).toEqual([]);
});
