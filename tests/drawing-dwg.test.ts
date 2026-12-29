// SPDX-License-Identifier: BSD-3-Clause
// DWG export of drawing sheets (acad-ts): views, dimensions, datums and tolerance frames, read back
// through acad-ts with the same entities as the DXF R2000 export of the same sheet.
import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import {DwgReader,DwgReaderConfiguration,DxfReader,NotificationType} from '@node-projects/acad-ts';
import {createCadSession,createCommandRunner,drawingSourceFor,identityTransform,setLocale} from '@brickwright/cad-core';
import type {CadDocument,DrawingDatum,DrawingInputs,DrawingToleranceFrame,ExactDrawingData} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {createExactBackend,EXACT_LIMITS_TABLET,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {layoutDrawing} from '../packages/editor/src/drawing-layout.js';
import type {DrawingLayout} from '../packages/editor/src/drawing-page.js';
import {drawingDxfBytes} from '../packages/editor/src/drawing-dxf.js';
import {drawingDwgBytes} from '../packages/editor/src/drawing-dwg.js';
import {drawingSvg} from '../packages/editor/src/drawing-svg.js';
import {exportDrawingPdf} from '../packages/editor/src/drawing-pdf.js';
import {projectExactAssembly} from '../packages/editor/src/exact-drawing-projection.js';
import type {ExactAssemblyProjection} from '../packages/editor/src/exact-drawing-projection.js';

vi.setConfig({testTimeout:180_000});
let exact:ExactBackend,manifold:GeometryKernel;
beforeAll(async()=>{
 [exact,manifold]=await Promise.all([createExactBackend(),createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')})]);
},180_000);
afterAll(()=>setLocale('en'));

const drawing=(doc:CadDocument):ExactDrawingData=>{
 const result=runExactRequest(exact,{operation:'drawing',document:doc,bodies:[]},0,{limits:EXACT_LIMITS_TABLET});
 if(result.operation!=='drawing')throw new Error('unexpected');
 return {bodies:result.bodies,failures:result.failures};
};
const project=(doc:CadDocument)=>projectExactAssembly(manifold.evaluate(doc),drawing(doc));
const base:DrawingInputs={title:'Plate',source:{kind:'assembly'},scale:'1:1',hiddenLines:true};
const exactSheet:DrawingInputs={...base,exactEdges:true};

/** The drilled plate of the v48 tests (80 × 50 × 10, four M5 clearance holes, an M5 counterbore), optionally with a blind M4 tapped hole. */
function plate(tapped=false){
 const session=createCadSession();
 const box=session.add({kind:'box',size:[80,50,10]},{name:'Plate',transform:identityTransform()});
 const runner=createCommandRunner(session);
 const body=()=>session.state.document.roots[0]??box;
 for(const [x,y] of [[-30,-17.5],[30,-17.5],[-30,17.5],[30,17.5]])runner.run(`hole clearance M5 through 10 at ${x},${y},5 axis 0,0,-1 in ${body()}`);
 runner.run(`hole counterbore M5 through 10 at 0,0,5 axis 0,0,-1 in ${body()}`);
 if(tapped)runner.run(`hole tapped M4 at 15,0,5 axis 0,0,-1 in ${body()}`);
 return {session,box};
}
const holes=(doc:CadDocument)=>Object.values(doc.nodes).filter(node=>node.kind==='hole');
/** The stable name of a face of `node` found by its surface and normal. */
function faceName(projection:ExactAssemblyProjection,node:string,surface:string,normal?:number[]){
 for(const body of projection.topology)for(const face of body.faces)
  if(face.name?.startsWith(node+':f')&&face.surface===surface&&(!normal||normal.every((v,i)=>Math.abs(face.normal[i]-v)<1e-9)))return face.name;
 throw new Error('no such face');
}
/** Paper y of world z in the front view, and paper x of world x. */
const front=(page:DrawingLayout,projection:ExactAssemblyProjection)=>({
 y:(z:number)=>page.gdt!.views[1].bottom+(z-projection.origin[2])*page.factor,
 x:(x:number)=>page.gdt!.views[1].left+(x-projection.origin[0])*page.factor,
});


type Read={entities:Iterable<{objectName:string;layer?:{name:string}}>;blockRecords:Iterable<{name:string;entities:Iterable<{objectName:string}>}>|null;header:{insUnits:number}|null};
const readDwg=(bytes:ArrayBuffer)=>{
 const config=new DwgReaderConfiguration();config.failsafe=false;config.readSummaryInfo=false;
 const problems:string[]=[];
 const doc=DwgReader.readFromStreamWithConfig(bytes,config,(_s,e)=>{if(e.notificationType===NotificationType.Error||e.notificationType===NotificationType.NotSupported||e.notificationType===NotificationType.NotImplemented)problems.push(e.message);});
 expect(problems).toEqual([]);
 return doc as unknown as Read;
};
const counts=(entities:Iterable<{objectName:string}>)=>{const out:Record<string,number>={};for(const e of entities)out[e.objectName]=(out[e.objectName]??0)+1;return out;};
/** Entity kinds of model space and of the dimension blocks (*D…, in a stable order: acad-ts names
 * anonymous blocks by handle), as a reader sees them. */
function summary(doc:Read){
 const blocks=[...doc.blockRecords??[]].filter(r=>r.name.startsWith('*D')).map(r=>JSON.stringify(Object.entries(counts(r.entities)).sort())).sort();
 return {model:counts(doc.entities),blocks};
}

/** Where the lines, circles, arcs and ellipses are (0.1 µm), to compare two readings. */
function geometry(doc:Read){
 const r=(v:number)=>Math.round(v*1e4)/1e4,p=(q:{x:number;y:number})=>[r(q.x),r(q.y)];
 return [...doc.entities].flatMap(e=>{const x=e as any;
  if(x.objectName==='LINE')return [JSON.stringify(['LINE',...[p(x.startPoint),p(x.endPoint)].sort()])];
  if(x.objectName==='CIRCLE')return [JSON.stringify(['CIRCLE',p(x.center),r(x.radius)])];
  if(x.objectName==='ARC')return [JSON.stringify(['ARC',p(x.center),r(x.radius),r(x.startAngle),r(x.endAngle)])];
  if(x.objectName==='ELLIPSE')return [JSON.stringify(['ELLIPSE',p(x.center),p(x.majorAxisEndPoint),r(x.radiusRatio),r(x.startParameter),r(x.endParameter)])];
  return [];}).sort();
}

it('exports a sheet with views, dimensions, a datum and a tolerance frame as DWG that reads back with the DXF export\'s entities',()=>{
 const {session,box}=plate(),doc=session.state.document,projection=project(doc);
 const top=faceName(projection,box,'plane',[0,0,1]);
 const datums:DrawingDatum[]=[{id:'datumA',letter:'A',target:top,view:1,at:[60,75]}];
 const tolerances:DrawingToleranceFrame[]=[{id:'flat',characteristic:'flatness',tolerance:.05,target:top,view:1,at:[95,72]}];
 const page=layoutDrawing(doc,{...exactSheet,autoDimensions:true,datums,tolerances},projection);
 expect(page.annotationIssues).toEqual([]);
 expect(page.dimensions?.length).toBe(9);
 expect(page.circles.length+(page.ellipses?.length??0)).toBeGreaterThan(0);
 const bytes=drawingDwgBytes(page);
 expect(new TextDecoder().decode(bytes.slice(0,6))).toBe('AC1032');
 const dwg=readDwg(bytes),dxf=DxfReader.readFromStream(drawingDxfBytes(page,'R2000')) as unknown as Read;
 const a=summary(dwg),b=summary(dxf);
 expect(a.model).toEqual(b.model);
 expect(a.model.DIMENSION).toBe(9);
 expect(a.blocks).toHaveLength(9);
 expect(a.blocks).toEqual(b.blocks);
 expect(geometry(dwg)).toEqual(geometry(dxf));
 // The datum letter and the frame's tolerance are text in model space.
 const texts=[...dwg.entities].filter(e=>e.objectName==='TEXT').map(e=>(e as unknown as {value:string}).value);
 expect(texts).toContain('A');expect(texts).toContain('0.05');
 // Layers and units as the DXF export.
 expect(new Set([...dwg.entities].map(e=>e.layer?.name))).toEqual(new Set([...dxf.entities].map(e=>e.layer?.name)));
 expect(dwg.header?.insUnits).toBe(4);
 // Dimensions keep the sheet's text and measure model millimetres through the sheet's style.
 const dims=[...dwg.entities].filter(e=>e.objectName==='DIMENSION') as unknown as {text:string;measurement:number;style:{linearScaleFactor:number}}[];
 const values=dims.map(d=>d.measurement*d.style.linearScaleFactor).sort((x,y)=>x-y);
 [7.5,10,10,25,40,42.5,50,70,80].forEach((v,i)=>expect(values[i]).toBeCloseTo(v,6));
 expect(dims.map(d=>d.text).sort()).toEqual([...page.dimensions!].map(d=>d.text).sort());
});

it('writes rotated, aligned, diameter and radius dimensions of a scaled sketch sheet',()=>{
 const s=createCadSession();
 const id=s.addSketchExtrusion({kind:'region',id:'plate',loops:[
  {kind:'outline',id:'boundary',points:[[0,0],[40,0],[40,30],[0,30]]},{kind:'circle',id:'hole',center:[20,15],radius:3,segments:24},
 ]},{name:'Motor plate',distance:6});
 const source=drawingSourceFor(s.state.document,id)!;
 const page:DrawingLayout=layoutDrawing(s.state.document,{...base,scale:'2:1',source,annotations:[
  {id:'w',sketchId:source.sketchId,kind:'linear-x',from:'vertex:boundary:p0',to:'vertex:boundary:p1',at:[60,40]},
  {id:'d',sketchId:source.sketchId,kind:'aligned',from:'vertex:boundary:p0',to:'vertex:boundary:p2',at:[50,60]},
  {id:'o',sketchId:source.sketchId,kind:'diameter',from:'circle:hole',at:[80,80]},
  {id:'r',sketchId:source.sketchId,kind:'radius',from:'circle:hole',at:[80,100]},
 ]});
 expect(new Set(page.dimensions?.map(d=>d.kind))).toEqual(new Set(['aligned','diameter','radius','rotated']));
 const dwg=readDwg(drawingDwgBytes(page)),dxf=DxfReader.readFromStream(drawingDxfBytes(page,'R2000')) as unknown as Read;
 expect(summary(dwg)).toEqual(summary(dxf));
 expect(geometry(dwg)).toEqual(geometry(dxf));
 expect(summary(dwg).model.CIRCLE).toBe(1);
 const dims=[...dwg.entities].filter(e=>e.objectName==='DIMENSION') as unknown as {measurement:number;style:{linearScaleFactor:number}}[];
 const model=dims.map(d=>d.measurement*d.style.linearScaleFactor).sort((x,y)=>x-y);
 const expected=[...page.dimensions!].map(d=>d.measurement).sort((x,y)=>x-y);
 model.forEach((v,i)=>expect(v).toBeCloseTo(expected[i],6));
});

it('writes arcs both ways round, part ellipses, hidden and thread circles and the extra layers as the DXF does',()=>{
 const page:DrawingLayout={width:297,height:210,factor:1,anchors:[],annotationIssues:[],
  paths:[{points:[[10,10],[50,10],[50,40]],stroke:'visible',closed:true},{points:[[60,10],[90,40]],stroke:'error'},{points:[[60,50],[90,50]],stroke:'hidden'}],
  circles:[{center:[120,60],radius:8,arc:{start:.3,sweep:2}},{center:[150,60],radius:6,arc:{start:5,sweep:-2.5}},{center:[180,60],radius:4,hidden:true},{center:[200,60],radius:3,thin:true,arc:{start:0,sweep:1.5*Math.PI}}],
  ellipses:[{center:[100,120],major:[20,5],ratio:.4,start:.5,sweep:3},{center:[160,120],major:[0,10],ratio:.5,start:0,sweep:2*Math.PI,hidden:true}],
  texts:[{x:20,y:180,size:3.5,text:'Größe Ø10 ±0.1',angle:90}]};
 const dwg=readDwg(drawingDwgBytes(page)),dxf=DxfReader.readFromStream(drawingDxfBytes(page,'R2000')) as unknown as Read;
 expect(summary(dwg)).toEqual(summary(dxf));
 expect(summary(dwg).model).toEqual({LWPOLYLINE:1,LINE:2,ARC:3,CIRCLE:1,ELLIPSE:2,TEXT:1});
 expect(geometry(dwg)).toEqual(geometry(dxf));
 const layer=(type:string)=>[...dwg.entities].filter(e=>e.objectName===type).map(e=>e.layer?.name).sort();
 expect(layer('ARC')).toEqual(['THREAD','VISIBLE','VISIBLE']);
 expect(layer('LINE')).toEqual(['HIDDEN','REFERENCE_ERRORS']);
 expect(layer('ELLIPSE')).toEqual(['HIDDEN','VISIBLE']);
 const text=[...dwg.entities].find(e=>e.objectName==='TEXT') as unknown as {value:string;rotation:number;height:number};
 expect(text.value).toBe('Größe Ø10 ±0.1');expect(text.rotation).toBeCloseTo(Math.PI/2,9);expect(text.height).toBe(3.5);
});

it('keeps an exact clipped detail arc and native bolt circle through all four drawing exports',()=>{
 const session=createCadSession();
 session.add({kind:'box',size:[60,40,8]},{name:'Plate',transform:identityTransform()});
 const runner=createCommandRunner(session);
 for(const [x,y] of [[10,0],[0,10],[-10,0],[0,-10]])
  runner.run(`hole clearance M5 through 8 at ${x},${y},4 axis 0,0,-1 in ${session.state.document.roots[0]}`);
 const doc=session.state.document,projection=project(doc);
 expect(projection.exact.meshBodies).toEqual([]);
 const page=layoutDrawing(doc,{...exactSheet,hiddenLines:false,centerMarks:true,
  detail:{view:0,center:[11,0],radius:3,magnification:3}},projection);
 const radius=projection.holes[0][0].radius;
 expect(page.circles.filter(circle=>circle.centerline).map(circle=>circle.radius)).toEqual([10,30,3]);
 expect(page.circles).toContainEqual(expect.objectContaining({radius:expect.closeTo(radius*3,8),arc:expect.anything()}));
 expect(page.texts.some(label=>label.text==='Detail A · 3:1')).toBe(true);
 expect(page.texts.some(label=>label.text.startsWith('Isometric view'))).toBe(false);
 const dwg=readDwg(drawingDwgBytes(page)),dxf=DxfReader.readFromStream(drawingDxfBytes(page,'R2000')) as unknown as Read;
 expect(geometry(dwg)).toEqual(geometry(dxf));
 for(const layout of [dwg,dxf]){
  const entities=[...layout.entities];
  expect(entities.filter(e=>e.objectName==='CIRCLE'&&e.layer?.name==='CENTER')).toHaveLength(2);
  expect(entities.some(e=>e.objectName==='ARC'&&e.layer?.name==='CENTER')).toBe(true);
  expect(entities.some(e=>e.objectName==='ARC'&&e.layer?.name==='VISIBLE')).toBe(true);
 }
 const svg=drawingSvg(page,'Plate');
 expect(svg.match(/<circle class="centerline"/g)).toHaveLength(2);
 expect(svg).toContain('<path class="centerline"');
 expect(svg).toContain('Detail A · 3:1');
 const pdf=new TextDecoder().decode(exportDrawingPdf(page,'Plate').bytes);
 expect(pdf.match(/\[3.5 0.9 0.7 0.9\] 0 d/g)).toHaveLength(3);
});
