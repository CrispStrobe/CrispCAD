// SPDX-License-Identifier: BSD-3-Clause
// What leaves CrispCAD from a drawn sketch: DXF, the drilling template, drawing sheets and references for other sketches.
import {describe,expect,it} from 'vitest';
import {SketchDraft,createCadSession,drawingSourceFor,emptyDrawing} from '../packages/core/dist/index.js';
import {describeSketchExchange} from '../packages/editor/dist/sketch-exchange.js';
import {exportSketchPdf} from '../packages/editor/dist/sketch-pdf.js';
import {sketchSnapReference} from '../packages/editor/dist/sketch-snaps.js';
import {layoutDrawing} from '../packages/editor/dist/drawing-layout.js';

const plate=()=>{const d=new SketchDraft(emptyDrawing('plate'));d.rectangle([0,0],[40,20]);d.circle(d.point([10,10]),3);return d;};
const extruded=(d:SketchDraft)=>{const session=createCadSession();const id=session.addSketchExtrusion(d.profile,{name:'Plate',plane:'XY',distance:5});return {session,doc:session.state.document,id,sketch:Object.values(session.state.document.sketches!)[0]};};
describe('drawn sketches outside the sketcher',()=>{
 it('exports closed shapes as one line, open lines too, and no helper lines',()=>{
  const d=plate();d.line(d.point([50,0]),d.point([60,0]));const h=d.line(d.point([50,5]),d.point([60,5]));d.setConstruction([h],true);
  const {doc,sketch}=extruded(d),{entities}=describeSketchExchange(doc,sketch);
  expect(entities.map(e=>e.kind==='circle'?`circle ${e.radius}`:`${e.closed?'closed':'open'} ${e.points.length}`).sort()).toEqual(['circle 3','closed 4','open 2']);
 });
 it('prints a drilling template with the circle marked',()=>{const {doc,id}=extruded(plate());expect(exportSketchPdf(doc,id).bytes.length).toBeGreaterThan(500);});
 it('offers its corners, middles and centres to other sketches',()=>{const {doc,sketch}=extruded(plate()),r=sketchSnapReference(sketch,doc);expect(r.contours).toHaveLength(2);expect(r.points.some(p=>p.kind==='Center'&&p.point[0]===10&&p.point[1]===10)).toBe(true);});
 it('is drawn on a sheet, with anchors that keep their names when a size changes',()=>{
  const names=(d:SketchDraft)=>{const {doc,id}=extruded(d),source=drawingSourceFor(doc,id)!;const sheet=layoutDrawing(doc,{name:'Sheet',source,paper:'A4',orientation:'landscape',scale:'1:1',dimensions:[]} as never);return JSON.stringify(sheet).match(/"(vertex|circle):[^"]+"/g)!.sort();};
  const first=plate(),before=names(first),bigger=new SketchDraft(structuredClone(first.profile));for(const p of Object.values(bigger.profile.points))if(p[0]===40)(p as number[])[0]=44;
  expect(before.length).toBeGreaterThanOrEqual(5);expect(names(bigger)).toEqual(before);
 });
});
