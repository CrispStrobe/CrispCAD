// SPDX-License-Identifier: BSD-3-Clause
// Dimensions on assembly sheets by command (document version 57), for parts without a sketch: the
// anchors of a CAD Script body, every kind of dimension, the same saved data as the drawing dialog,
// anchors that are gone or have become something else, and the dimensions in PDF, SVG, DXF and DWG.
import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import {createCadSession,createCommandRunner,FEATURE_DIMENSION_DOCUMENT_VERSION,identityTransform,parseDocument,serializeDocument,setLocale,validateDocument} from '@brickwright/cad-core';
import type {CadDocument,CadSession,DrawingInputs,ExactDrawingData} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {createExactBackend,EXACT_LIMITS_TABLET,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {drawingAssemblyAnchors} from '../packages/editor/src/assembly-distance-dimension.js';
import {pickDrawingAnchors} from '../packages/editor/src/assembly-edge-controls.js';
import {drawingDwgFile} from '../packages/editor/src/drawing-dwg.js';
import {createDrawingGdtHost} from '../packages/editor/src/drawing-gdt-place.js';
import type {DrawingLayout} from '../packages/editor/src/drawing-page.js';
import {renderDrawingSheet,writeDrawing} from '../packages/editor/src/drawing-render.js';

vi.setConfig({testTimeout:180_000});
let manifold:GeometryKernel,exact:ExactBackend;
beforeAll(async()=>{[exact,manifold]=await Promise.all([createExactBackend(),createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')})]);},180_000);
afterAll(()=>setLocale('en'));

const render=(doc:CadDocument,sheet:DrawingInputs)=>{
 let drawn:ExactDrawingData|undefined;
 if(sheet.exactEdges){
  const result=runExactRequest(exact,{operation:'drawing',document:doc,bodies:[]},0,{limits:EXACT_LIMITS_TABLET});
  if(result.operation!=='drawing')throw new Error('unexpected');
  drawn={bodies:result.bodies,failures:result.failures};
 }
 return renderDrawingSheet(doc,sheet,{geometry:manifold.evaluate(doc),...(drawn?{exact:drawn}:{})});
};
const host=createDrawingGdtHost(async(doc,sheet)=>render(doc,sheet).pages[0]);
const runner=(session:CadSession)=>createCommandRunner(session,{drawing:host});
const sheetOf=(session:CadSession)=>session.state.document.drawings!.at(-1)!;
const page=(session:CadSession):DrawingLayout=>render(session.state.document,sheetOf(session)).pages[0];
const texts=(layout:DrawingLayout)=>(layout.dimensions??[]).map(item=>item.text);

/** A 60 × 30 × 8 plate, corner at the origin, with three through holes in a row and a stepped boss. */
const SOURCE=`param pitch: mm = 10;
param bore: mm = 4;
param height: mm = 8;
return subtract(
 union(move([30,15,height/2],box(60,30,height)),move([50,15,height+2 mm],cylinder(5,4.1,48))),
 repeat(3,[pitch,0,0],move([10,15,height/2],cylinder(bore/2,40,32))));`;
function coded(exactEdges=true){
 const session=createCadSession();
 const body=session.addCode({version:1,language:'brickwright-cad-script',source:SOURCE,parameters:{}},'Plate');
 session.saveDrawingSheet({title:'Plate',scale:'1:1',hiddenLines:false,source:{kind:'assembly'},...(exactEdges?{exactEdges:true as const}:{})},undefined,'sheet');
 return {session,body};
}
const setParameter=(session:CadSession,body:string,parameters:Record<string,string>)=>session.updateCode(body,{...(session.state.document.nodes[body] as unknown as {program:{version:1;language:'brickwright-cad-script';source:string}}).program,parameters} as never);

it('lists the visible edges and circles of a coded body, sorted and filtered',async()=>{
 const {session,body}=coded(),run=runner(session),before=session.state.revision;
 const all=(await run.runAsync('drawing anchors sheet limit 1000')).output!.split('\n');
 expect(all[0]).toBe('Edges and circles of Plate (body coordinates in mm):');
 expect(all).toContain(`  circle:${body}:top:10,15,8:r2  circle Ø4 at x 10, y 15 · Plate · Top view`);
 expect(all).toContain(`  edge:${body}:top:0,0,8:60,0,8  horizontal edge 60 mm at y 0 · Plate · Top view`);
 // The top of the boss is a circle seen from the side: a straight line in the front view.
 expect(all).toContain(`  edge:${body}:front:45,15,12.05:55,15,12.05  horizontal edge 10 mm at z 12.05 · Plate · Front view`);
 // One entry per hole although it has two rims, and ids are unique.
 expect(all.filter(line=>line.includes('circle Ø4'))).toHaveLength(3);
 const ids=all.slice(1).map(line=>line.trim().split(' ')[0]);
 expect(new Set(ids).size).toBe(ids.length);
 // Top before front before right; in a view edges before circles.
 const views=all.slice(1).map(line=>line.split(' · ').at(-1)!);
 expect(views).toEqual([...views].sort((a,b)=>['Top view','Front view','Right view'].indexOf(a)-['Top view','Front view','Right view'].indexOf(b)));
 const near=(await run.runAsync('drawing anchors sheet body Plate view top kind circle near 21,15 limit 2')).output!.split('\n');
 expect(near.slice(1,3).map(line=>line.trim().split(' ')[0])).toEqual([`circle:${body}:top:20,15,8:r2`,`circle:${body}:top:30,15,8:r2`]);
 expect(near[3]).toMatch(/^… and 2 more\./);
 expect((await run.runAsync('drawing anchors sheet near 10,15,8 kind circle limit 1')).output).toContain('10,15,8:r2');
 await expect(run.runAsync('drawing anchors sheet near 10,15')).rejects.toThrow('with a view as the two coordinates');
 await expect(run.runAsync('drawing anchors sheet body Nothing')).rejects.toThrow('No body Nothing on this sheet.');
 await expect(run.runAsync('drawing anchors sheet view back')).rejects.toThrow('Choose a view: top, front or right.');
 await expect(run.runAsync('drawing anchors sheet limit 0')).rejects.toThrow('Give a limit from 1 to 1000.');
 expect(session.state.revision).toBe(before);
 // Without exact edges a coded hole is a polygon: straight edges only, and the list says why.
 const mesh=(await runner(coded(false).session).runAsync('drawing anchors sheet kind circle')).output!;
 expect(mesh).toContain('No visible edges or circles match');
});

/** What the dialog saves when these places are tapped (paper mm) and the dimension is put at `at`. */
function dialogSave(session:CadSession,kind:string,taps:[number,number][],at:[number,number]){
 const layout=page(session),doc=session.state.document,axis=kind==='linear-x'?'x' as const:kind==='linear-y'?'y' as const:undefined;
 const eligible=drawingAssemblyAnchors(layout,doc).filter(anchor=>axis?anchor.axes.includes(axis):kind==='aligned'?anchor.endpoints:anchor.curveKinds?.includes(kind as 'radius'));
 const picked=taps.map(tap=>pickDrawingAnchors(eligible,tap,3)[0]),[from,to]=picked;
 const {id:_id,edgeDimensions=[],curveDimensions=[],distanceDimensions=[],...settings}=structuredClone(sheetOf(session));
 if(axis)distanceDimensions.push({id:'new',view:from.view,axis,from:from.distance,to:to.distance,at});
 else if(kind==='aligned')edgeDimensions.push({id:'new',bodyId:from.bodyId,view:from.view,at,endpoints:from.endpoints!,...(from.faces?{faces:from.faces}:{})});
 else curveDimensions.push({id:'new',bodyId:from.bodyId,view:from.view,source:from.source!,at,kind:kind as 'radius'});
 const dialog=createCadSession(doc);
 // The order in which the dialog's Save writes its lists.
 dialog.saveDrawingSheet({...settings,...(edgeDimensions.length?{edgeDimensions}:{}),...(curveDimensions.length?{curveDimensions}:{}),...(distanceDimensions.length?{distanceDimensions}:{})},'sheet');
 return dialog.state.document;
}
const anonymous=(doc:CadDocument)=>JSON.stringify([doc.version,doc.drawings]).replace(/"id":"(?!sheet)[^"]+"/g,'"id":"new"');

it('places every kind of dimension and saves exactly what the dialog saves',async()=>{
 const {session,body}=coded(),run=runner(session),id=(text:string)=>text.replace(/B:/g,body+':');
 // The top view's origin on paper, from a known hole.
 const hole=drawingAssemblyAnchors(page(session),session.state.document).find(anchor=>anchor.id===id('circle:B:top:10,15,8:r2'))!;
 const xs=hole.visible.flat().map(p=>p[0]),ys=hole.visible.flat().map(p=>p[1]);
 const left=(Math.min(...xs)+Math.max(...xs))/2-10,bottom=(Math.min(...ys)+Math.max(...ys))/2-15;
 const at=(x:number,y:number):[number,number]=>[left+x,bottom+y];
 const cases:[string,string[],[number,number][],[number,number],string][]=[
  ['linear-x',['circle:B:top:10,15,8:r2','circle:B:top:20,15,8:r2'],[at(12,15),at(22,15)],[50,140],'10 mm'],
  ['linear-x',['edge:B:top:0,0,8:0,30,8','circle:B:top:30,15,8:r2'],[at(0,15),at(32,15)],[50,146],'30 mm'],
  ['linear-y',['edge:B:top:0,0,8:60,0,8','edge:B:top:0,30,8:60,30,8'],[at(40,0),at(40,30)],[12,100],'30 mm'],
  ['aligned',['edge:B:top:0,0,8:60,0,8'],[at(40,0)],[50,78],'60 mm'],
  ['diameter',['circle:B:top:10,15,8:r2'],[at(10,17)],[100,120],'Ø4 mm'],
  ['radius',['circle:B:top:50,15,12.05:r5'],[at(50,20)],[100,130],'R5 mm'],
 ];
 for(const [kind,ids,taps,place,text] of cases){
  const expected=dialogSave(session,kind,taps,place);
  const result=await run.runAsync(`drawing dimension sheet ${kind} ${ids.map(id).join(' ')} at ${place.join(',')}`);
  expect(anonymous(session.state.document)).toBe(anonymous(expected));
  expect(result.invocation).toBe(`drawing dimension sheet ${kind} ${ids.map(id).join(' ')} at ${place.join(',')}`);
  expect(texts(page(session))).toContain(text);
 }
 expect(session.state.document.version).toBe(FEATURE_DIMENSION_DOCUMENT_VERSION);
 expect(page(session).annotationIssues).toEqual([]);
 // The body's name works in place of its id, and the recorded command keeps the id.
 const named=await run.runAsync('drawing dimension sheet linear-x circle:Plate:top:20,15,8:r2 circle:Plate:top:30,15,8:r2 at 60,152');
 expect(named.invocation).toContain(id('circle:B:top:20,15,8:r2'));
 // The document parses back unchanged, and the sheet lists its dimensions by the ids they were given.
 expect(parseDocument(serializeDocument(session.state.document))).toEqual(session.state.document);
 const shown=createCommandRunner(session).run('drawing sheet').output!;
 expect(shown).toContain(id('diameter circle:B:top:10,15,8:r2 at 100,120'));
 expect(shown.match(/ {2}Dimension \d+ ·/g)).toHaveLength(7);
 await run.runAsync('drawing dimension sheet delete 2');
 expect(sheetOf(session).curveDimensions).toHaveLength(1);
 await run.runAsync(`drawing dimension sheet delete ${sheetOf(session).distanceDimensions![0].id}`);
 expect(sheetOf(session).distanceDimensions).toHaveLength(3);
 await expect(run.runAsync('drawing dimension sheet delete 9')).rejects.toThrow('Plate has no dimension 9.');
});

it('refuses anchors that do not fit the dimension, and changes nothing',async()=>{
 const {session,body}=coded(),run=runner(session),before=session.state.revision,add=(text:string)=>run.runAsync('drawing dimension sheet '+text.replace(/B:/g,body+':'));
 await expect(add('linear-x circle:B:top:10,15,8:r2 circle:B:top:99,15,8:r2 at 50,140')).rejects.toThrow('is not a visible edge or circle of this sheet now');
 await expect(add('linear-x circle:B:top:10,15,8:r2 circle:B:top:10,15,8:r3 at 50,140')).rejects.toThrow('is not a visible edge or circle of this sheet now');
 await expect(add('linear-x circle:B:top:10,15,8:r2 edge:B:top:0,0,8:60,0,8 at 50,140')).rejects.toThrow('does not run across the measured direction');
 await expect(add('linear-x circle:B:top:10,15,8:r2 edge:B:front:0,0,0:0,0,8 at 50,140')).rejects.toThrow('Choose two anchors in the same view.');
 await expect(add('linear-y circle:B:top:10,15,8:r2 circle:B:top:20,15,8:r2 at 12,100')).rejects.toThrow('measurable distance along the selected axis');
 await expect(add('diameter edge:B:top:0,0,8:60,0,8 at 50,140')).rejects.toThrow('Give one circle or arc');
 await expect(add('arc-length circle:B:top:10,15,8:r2 at 50,140')).rejects.toThrow('can be measured as: radius, diameter.');
 await expect(add('aligned circle:B:top:10,15,8:r2 at 50,140')).rejects.toThrow('Give one edge');
 await expect(add('linear-x bounds:sw bounds:se at 50,140')).rejects.toThrow('is not an edge or circle of an assembly sheet');
 await expect(add('diameter circle:B:top:10,15,8:r2 at 5,5')).rejects.toThrow('Pick a position inside the drawing area.');
 expect(session.state.revision).toBe(before);
 setLocale('de');
 try{await expect(add('linear-x circle:B:top:10,15,8:r2 circle:B:top:99,15,8:r2 at 50,140')).rejects.toThrow('derzeit keine sichtbare Kante');}finally{setLocale('en');}
});

it('never measures another feature after a parameter change',async()=>{
 const build=async(...lines:string[])=>{const {session,body}=coded();for(const line of lines)await runner(session).runAsync(`drawing dimension sheet ${line.replace(/B:/g,body+':')}`);return {session,body};};
 const twoPitches='linear-x circle:B:top:10,15,8:r2 circle:B:top:30,15,8:r2 at 50,140';
 // Twice the pitch puts the second hole exactly where the third was: the same geometry, another hole.
 const pitch=await build(twoPitches);
 setParameter(pitch.session,pitch.body,{pitch:'20'});
 expect(page(pitch.session).annotationIssues).toEqual([sheetOf(pitch.session).distanceDimensions![0].id]);
 expect(texts(page(pitch.session))).toEqual([]);
 // Back again: the dimension is there again.
 setParameter(pitch.session,pitch.body,{});
 expect(texts(page(pitch.session))).toEqual(['20 mm']);
 // A changed diameter is reported, not followed to another size.
 const bore=await build('diameter circle:B:top:10,15,8:r2 at 100,120','linear-x circle:B:top:50,15,12.05:r5 edge:B:top:60,0,8:60,30,8 at 70,140');
 setParameter(bore.session,bore.body,{bore:'5'});
 const layout=page(bore.session);
 expect(layout.annotationIssues).toEqual([sheetOf(bore.session).curveDimensions![0].id]);
 // What the change did not touch stays.
 expect(texts(layout)).toEqual(['10 mm']);
 // Moving and turning the whole part keeps its dimensions.
 const moved=await build(twoPitches);
 moved.session.transform([{id:moved.body,transform:{...identityTransform(),position:[12.5,-7,3],rotation:[0,0,180]}}]);
 expect(page(moved.session).annotationIssues).toEqual([]);
 expect(texts(page(moved.session))).toEqual(['20 mm']);
 // An unavailable dimension can be removed by command.
 await runner(bore.session).runAsync('drawing dimension sheet delete 1');
 expect(page(bore.session).annotationIssues).toEqual([]);
});

it('follows the circles of cylinders and sketches, with or without exact edges',async()=>{
 for(const exactEdges of [false,true]){
  const session=createCadSession();
  const part=session.addSketchExtrusion({kind:'region',id:'bracket',loops:[
   {kind:'outline',id:'outer',points:[[0,0],[40,0],[40,20],[0,20]]},
   {kind:'circle',id:'a',center:[10,10],radius:3,segments:32},{kind:'circle',id:'b',center:[25,10],radius:3,segments:32},
  ]},{name:'Bracket'});
  session.saveDrawingSheet({title:'Bracket',source:{kind:'assembly'},scale:'1:1',hiddenLines:false,...(exactEdges?{exactEdges:true as const}:{})},undefined,'sheet');
  const run=runner(session),listed=(await run.runAsync('drawing anchors sheet view top kind circle')).output!.split('\n').slice(1,3).map(line=>line.trim().split(' ')[0]);
  expect(listed[0]).toMatch(new RegExp(`^circle:${part}:top:10,10,.*:r3$`));
  await run.runAsync(`drawing dimension sheet linear-x ${listed.join(' ')} at 50,140`);
  await run.runAsync(`drawing dimension sheet diameter ${listed[1]} at 100,120`);
  const sheet=sheetOf(session),sketch=session.state.document.sketches!;
  expect(sheet.distanceDimensions![0].to).toEqual({bodyId:part,curve:{sketchId:Object.keys(sketch)[0],profileId:'bracket',anchor:'circle:b'}});
  expect(sheet.curveDimensions![0].source).toEqual({sketchId:Object.keys(sketch)[0],profileId:'bracket',anchor:'circle:b'});
  const profile=structuredClone(Object.values(sketch)[0].profile) as {loops:{id:string;center?:number[];radius?:number}[]};
  Object.assign(profile.loops[2],{center:[30,10],radius:4});
  session.updateSketch(Object.keys(sketch)[0],{profile} as never);
  expect(texts(page(session)).sort()).toEqual(['20 mm','Ø8 mm'].sort());
 }
});

it('gates the new fields on document version 57',async()=>{
 const {session,body}=coded();
 await runner(session).runAsync(`drawing dimension sheet linear-x circle:${body}:top:10,15,8:r2 edge:${body}:top:60,0,8:60,30,8 at 50,140`);
 await runner(session).runAsync(`drawing dimension sheet diameter circle:${body}:top:10,15,8:r2 at 100,120`);
 const good=session.state.document,bad=(change:(doc:any)=>void)=>{const doc=JSON.parse(JSON.stringify(good));change(doc);return ()=>validateDocument(doc);};
 expect(()=>validateDocument(JSON.parse(JSON.stringify(good)))).not.toThrow();
 expect(good.version).toBe(57);
 const invalid='Invalid drawing sheets in this CAD project.';
 expect(bad(doc=>{doc.version=55;})).toThrow(invalid);
 expect(bad(doc=>{delete doc.drawings[0].distanceDimensions;doc.version=55;})).toThrow(invalid);
 expect(bad(doc=>{doc.drawings[0].distanceDimensions=[];})).toThrow(invalid);
 expect(bad(doc=>{doc.drawings[0].distanceDimensions[0].axis='z';})).toThrow(invalid);
 expect(bad(doc=>{doc.drawings[0].distanceDimensions[0].extra=1;})).toThrow(invalid);
 expect(bad(doc=>{doc.drawings[0].distanceDimensions[0].from.curve.radius=-1;})).toThrow(invalid);
 expect(bad(doc=>{doc.drawings[0].distanceDimensions[0].to.faces='nonsense';})).toThrow(invalid);
 expect(bad(doc=>{doc.drawings[0].curveDimensions[0].kind='arc-length';})).toThrow(invalid);
 expect(bad(doc=>{doc.drawings[0].curveDimensions[0].id=doc.drawings[0].distanceDimensions[0].id;})).toThrow(invalid);
 expect(bad(doc=>{doc.drawings[0].distanceDimensions=Array.from({length:24},(_,i)=>({...doc.drawings[0].distanceDimensions[0],id:'d'+i}));})).toThrow(invalid);
 // A sheet without them keeps its older version, and Undo goes back.
 expect(coded().session.state.document.version).toBe(48);
 session.undo();session.undo();
 expect(session.state.document.version).toBe(48);
});

it('writes the dimensions to PDF, SVG, DXF and DWG',async()=>{
 const {session,body}=coded(),run=runner(session);
 await run.runAsync(`drawing dimension sheet linear-x circle:${body}:top:10,15,8:r2 circle:${body}:top:30,15,8:r2 at 50,140`);
 await run.runAsync(`drawing dimension sheet linear-y edge:${body}:front:0,0,0:60,0,0 edge:${body}:front:45,15,12.05:55,15,12.05 at 100,50`);
 await run.runAsync(`drawing dimension sheet diameter circle:${body}:top:10,15,8:r2 at 100,120`);
 const drawn=render(session.state.document,sheetOf(session)),text=(format:'pdf'|'svg'|'dxf')=>Buffer.from(writeDrawing(drawn,'Plate',format).bytes).toString('latin1');
 const pdf=text('pdf'),svg=Buffer.from(writeDrawing(drawn,'Plate','svg').bytes).toString('utf8'),dxf=text('dxf');
 for(const value of ['20 mm','12.05 mm','Ø4 mm']){
  expect(pdf).toContain(Buffer.from(value,'latin1').toString('hex'));
  expect(svg).toContain(value);
 }
 expect(dxf.match(/^DIMENSION\r?$/gm)).toHaveLength(3);
 const {DwgReader}=await import('@node-projects/acad-ts');
 const dwg=drawingDwgFile(drawn.pages[0],'Plate').bytes as Uint8Array;
 const read=DwgReader.readFromStream(dwg.slice().buffer as never) as unknown as {entities:Iterable<{constructor:{name:string};measurement?:number}>};
 const measured=[...read.entities].filter(entity=>/^Dimension/.test(entity.constructor.name)).length;
 expect(measured).toBe(3);
});
