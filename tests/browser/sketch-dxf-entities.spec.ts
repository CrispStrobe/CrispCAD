// SPDX-License-Identifier: BSD-3-Clause
import {expect,test} from '@playwright/test';
import {binaryDxf} from '../dxf-binary-fixture.js';
import {openSketchDialog} from './sketch-helpers.js';

const join=(...parts:(string|number)[])=>parts.join('\n');
// A binary DXF: an elliptical plate on one layer, and a block of two holes inserted on another.
const source=join(
 '0','SECTION','2','HEADER','9','$INSUNITS','70',4,'0','ENDSEC',
 '0','SECTION','2','BLOCKS','0','BLOCK','2','Holes','70',0,'10',0,'20',0,'30',0,
 '0','CIRCLE','10',-10,'20',0,'40',2,'0','CIRCLE','10',10,'20',0,'40',2,'0','ENDBLK','0','ENDSEC',
 '0','SECTION','2','ENTITIES',
 '0','ELLIPSE','8','Plate','10',0,'20',0,'30',0,'11',20,'21',0,'31',0,'40',.5,'41',0,'42',2*Math.PI,
 '0','INSERT','8','Holes','2','Holes','10',0,'20',0,'30',0,
 '0','ENDSEC','0','EOF');

test('imports a binary DXF with an ellipse and a block of holes as an editable region',async({page,hasTouch})=>{
 const press=(control:ReturnType<typeof page.getByRole>)=>hasTouch?control.tap():control.click();
 await page.goto('/');
 await expect(page.locator('#cad-root')).toHaveAttribute('data-state','ready');
 await openSketchDialog(page);
 const sketch=page.getByRole('dialog',{name:'Sketch and extrusion'});
 await press(sketch.getByText('Import DXF, DWG or SVG outline',{exact:true}));
 const file=sketch.getByLabel('Choose DXF file',{exact:true});
 await file.setInputFiles({name:'Oval plate.dxf',mimeType:'application/dxf',buffer:Buffer.from(binaryDxf(source))});
 const layers=sketch.getByRole('group',{name:'DXF layers',exact:true});
 await expect(layers.getByRole('checkbox',{name:'Holes',exact:true})).toBeChecked();
 await layers.getByRole('checkbox',{name:'Holes',exact:true}).uncheck();
 await press(sketch.getByRole('button',{name:'Import selected layers',exact:true}));
 await expect(sketch.getByLabel('Profile',{exact:true})).toHaveValue('outline');
 await expect(sketch.getByLabel('Sketch preview',{exact:true})).toContainText('40 × 20 mm');
 await layers.getByRole('checkbox',{name:'Holes',exact:true}).check();
 await press(sketch.getByRole('button',{name:'Import selected layers',exact:true}));
 await expect(sketch.getByLabel('Sketch name')).toHaveValue('Oval plate');
 await expect(sketch.getByLabel('Sketch preview',{exact:true})).toContainText('40 × 20 mm');
 const create=sketch.getByRole('button',{name:'Create extrusion',exact:true});
 await expect(create).toBeEnabled();
 await press(create);
 await expect(sketch).toBeHidden();
 await expect(page.getByTestId('object-name')).toHaveCount(1);
});
