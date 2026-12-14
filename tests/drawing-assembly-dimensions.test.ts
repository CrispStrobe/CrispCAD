// SPDX-License-Identifier: BSD-3-Clause
// Dimensions on assembly sheets by command (document version 57), for parts without a sketch: the
// anchors of a CAD Script body, every kind of dimension, the same saved data as the drawing dialog,
// anchors that are gone or have become something else, and the dimensions in PDF, SVG, DXF and DWG.
import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import {createCadSession,createCommandRunner,DIMENSION_IDENTITY_DOCUMENT_VERSION,FACE_PROVENANCE_DOCUMENT_VERSION,identityTransform,parseDocument,serializeDocument,setLocale,validateDocument} from '@brickwright/cad-core';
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
function coded(exactEdges=true,source=SOURCE){
 const session=createCadSession();
 const body=session.addCode({version:1,language:'brickwright-cad-script',source,parameters:{}},'Plate');
 session.saveDrawingSheet({title:'Plate',scale:'1:1',hiddenLines:false,source:{kind:'assembly'},...(exactEdges?{exactEdges:true as const}:{})},undefined,'sheet');
 return {session,body};
}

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
 else if(kind==='aligned')edgeDimensions.push({id:'new',bodyId:from.bodyId,view:from.view,at,endpoints:from.endpoints!,...from.identity});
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
 expect(session.state.document.version).toBe(FACE_PROVENANCE_DOCUMENT_VERSION);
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

const placed=async(source:string,lines:string[],exactEdges=true)=>{
 const {session,body}=coded(exactEdges,source);
 for(const line of lines)await runner(session).runAsync(`drawing dimension sheet ${line.replace(/B:/g,body+':')}`);
 const set=(parameters:Record<string,string>,text=source)=>{session.updateCode(body,{version:1,language:'brickwright-cad-script',source:text,parameters});return page(session);};
 return {session,body,set};
};
const twoPitches='linear-x circle:B:top:10,15,8:r2 circle:B:top:30,15,8:r2 at 50,140';

it('follows the same face of the same script operation when parameters change',async()=>{
 const {session,body,set}=await placed(SOURCE,[twoPitches,'diameter circle:B:top:10,15,8:r2 at 100,120','linear-x circle:B:top:50,15,12.05:r5 edge:B:top:60,0,8:60,30,8 at 70,146',
  'linear-y edge:B:front:0,0,0:60,0,0 edge:B:front:0,0,8:60,0,8 at 100,50']);
 expect(texts(page(session))).toEqual(['Ø4 mm','20 mm','10 mm','8 mm']);
 // Twice the pitch: the second hole is now where the third was, and the dimension stays on the third.
 const layout=set({pitch:'14'});
 expect(layout.annotationIssues).toEqual([]);
 expect(texts(layout)).toEqual(['Ø4 mm','28 mm','10 mm','8 mm']);
 expect(texts(set({pitch:'13',bore:'5',height:'11'}))).toEqual(['Ø5 mm','26 mm','10 mm','11 mm']);
 // At a pitch of 20 the third hole ends below the boss: it is known, but not visible.
 expect(set({pitch:'20'}).annotationIssues).toHaveLength(1);
 expect(texts(set({}))).toEqual(['Ø4 mm','20 mm','10 mm','8 mm']);
 // Moving and turning the whole part keeps what is still visible; the front edges are at the back now.
 session.transform([{id:body,transform:{...identityTransform(),position:[12.5,-7,3],rotation:[0,0,180]}}]);
 expect(page(session).annotationIssues).toEqual([sheetOf(session).distanceDimensions![2].id]);
 expect(texts(page(session))).toEqual(['Ø4 mm','20 mm','10 mm']);
});

it('never measures another feature: reports what it cannot identify',async()=>{
 // The call that makes the holes is written differently: they are other faces now. The second hole lies where the
 // third was, but is never measured for it.
 const edited=await placed(SOURCE,[twoPitches,'diameter circle:B:top:10,15,8:r2 at 100,120']);
 // A number in the text is no other operation: the dimensions follow it.
 expect(texts(edited.set({},SOURCE.replace('pitch: mm = 10','pitch: mm = 12')))).toEqual(['Ø4 mm','24 mm']);
 edited.set({},SOURCE);
 const layout=edited.set({},SOURCE.replace('pitch: mm = 10','pitch: mm = 20').replace('cylinder(bore/2,40,32)','cylinder(bore/2+0 mm,40,32)'));
 expect(layout.annotationIssues).toHaveLength(2);expect(texts(layout)).toEqual([]);
 // A dimension saved by version 57 (faces, no operation) keeps that rule for parameter changes too.
 const old=await placed(SOURCE,[twoPitches]),sheet=structuredClone(sheetOf(old.session)) as DrawingInputs&{id?:string};
 delete sheet.id;
 for(const anchor of [sheet.distanceDimensions![0].from,sheet.distanceDimensions![0].to])if('curve' in anchor)delete (anchor.curve as {origin?:string}).origin;
 old.session.saveDrawingSheet(sheet,'sheet');
 expect(old.set({pitch:'20'}).annotationIssues).toHaveLength(1);
 expect(texts(old.set({}))).toEqual(['20 mm']);
 // Fewer copies: the third hole is gone, and no other one takes its place.
 const counted=SOURCE.replace('param bore','param count: scalar = 3;\nparam bore').replace('repeat(3,','repeat(count,');
 const copies=await placed(counted,[twoPitches]);
 expect(copies.set({count:'2'}).annotationIssues).toHaveLength(1);
 expect(copies.set({count:'2',pitch:'20'}).annotationIssues).toHaveLength(1);
 expect(texts(copies.set({count:'4',pitch:'9'}))).toEqual(['18 mm']);
 // Another branch of choose is another operation, also with the same size at the same place.
 const branches=await placed(SOURCE.replace('param bore','param other: scalar = 0;\nparam bore').replace('cylinder(bore/2,40,32)','choose(other,cylinder(bore/2,41,32),cylinder(bore/2,40,32))'),[twoPitches]);
 expect(branches.set({other:'1'}).annotationIssues).toHaveLength(1);
 // Loops: an iteration is known by its number and its value.
 const loop=await placed(SOURCE.replace('param bore','param first: scalar = 0;\nparam bore').replace('repeat(3,[pitch,0,0],move([10,15,height/2],cylinder(bore/2,40,32)))','forRange(i,first,first+2,1,move([10 mm+pitch*i,15,height/2],cylinder(bore/2,40,32)))'),[twoPitches]);
 expect(texts(loop.set({pitch:'15'}))).toEqual(['30 mm']);
 expect(loop.set({first:'1'}).annotationIssues).toHaveLength(1);
 // An unavailable dimension can be removed by command.
 await runner(copies.session).runAsync('drawing dimension sheet delete 1');
 expect(page(copies.session).annotationIssues).toEqual([]);
});

it('warns on sheets without exact edges when the body changed, until the dimension is confirmed',async()=>{
 const {session,body,set}=await placed(SOURCE,['aligned edge:B:top:0,0,8:60,0,8 at 50,78','linear-x edge:B:top:0,0,8:0,30,8 edge:B:top:60,0,8:60,30,8 at 50,140'],false);
 expect(sheetOf(session).edgeDimensions![0].shape).toMatch(/^[0-9a-f]{16}$/);
 expect(session.state.document.version).toBe(DIMENSION_IDENTITY_DOCUMENT_VERSION);
 expect(page(session).annotationWarnings).toBeUndefined();
 // Moving the body is no change of its shape; a new bore is, although both edges are where they were.
 session.transform([{id:body,transform:{...identityTransform(),position:[5,5,0]}}]);
 expect(page(session).annotationWarnings).toBeUndefined();
 const changed=set({bore:'5'});
 expect(changed.annotationIssues).toEqual([]);
 expect(texts(changed)).toEqual(['60 mm','60 mm']);
 expect(changed.annotationWarnings).toHaveLength(2);
 const notes=render(session.state.document,sheetOf(session)).notes.join('\n');
 expect(notes).toContain('Check dimension 1, 2: its edge is known only by its end points');
 expect((await runner(session).runAsync('drawing dimension sheet confirm 2')).output).toBe('Kept dimension 2 on Plate.');
 expect(page(session).annotationWarnings).toEqual([sheetOf(session).edgeDimensions![0].id]);
 await expect(runner(session).runAsync('drawing dimension sheet confirm 2')).rejects.toThrow('Dimension 2 has no warning to confirm.');
 setLocale('de');
 try{expect((await runner(session).runAsync('drawing set sheet zones on')).output).toContain('Maß 1 prüfen');}finally{setLocale('en');}
 await runner(session).runAsync('drawing dimension sheet confirm 1');
 expect(page(session).annotationWarnings).toBeUndefined();
});

it('writes linear dimension text along its line, readable from the right, inside the frame',async()=>{
 const {session,body}=coded(),run=runner(session),add=(line:string)=>run.runAsync(`drawing dimension sheet ${line.replace(/B:/g,body+':')}`);
 await add('linear-y edge:B:top:0,0,8:60,0,8 edge:B:top:0,30,8:60,30,8 at 18,84');
 await add('linear-y edge:B:front:0,0,0:60,0,0 edge:B:front:0,0,8:60,0,8 at 10,60');
 await add('aligned edge:B:top:0,0,8:0,30,8 at 21,84');
 await add('linear-x edge:B:top:0,0,8:0,30,8 edge:B:top:60,0,8:60,30,8 at 50,140');
 const layout=page(session),of=(text:string)=>layout.texts.filter(item=>item.text===text);
 // Left of the line (above it when read from the right); at the frame, on the other side of it.
 expect(of('30 mm').map(item=>[item.x,item.y,item.angle])).toEqual([[21-1.6,85.6,90],[18-1.6,85.6,90]]);
 expect(of('8 mm').map(item=>[+item.x.toFixed(2),item.y,item.angle])).toEqual([[14.4,61.6,90]]);
 expect(of('60 mm')[0]).toEqual({x:51.6,y:141.6,size:2.8,text:'60 mm'});
 const drawn=render(session.state.document,sheetOf(session)),bytes=(format:'svg'|'pdf'|'dxf')=>Buffer.from(writeDrawing(drawn,'Plate',format).bytes).toString('latin1');
 expect(bytes('svg').match(/rotate\(-90 [^>]*>(30|8) mm/g)).toHaveLength(3);
 expect(bytes('dxf').match(/^ *53\r?\n90(\.0*)?\r?$/gm)).toHaveLength(3);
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

it('gates the new fields on document versions 57 and 58',async()=>{
 const {session,body}=coded();
 await runner(session).runAsync(`drawing dimension sheet linear-x circle:${body}:top:10,15,8:r2 edge:${body}:top:60,0,8:60,30,8 at 50,140`);
 await runner(session).runAsync(`drawing dimension sheet diameter circle:${body}:top:10,15,8:r2 at 100,120`);
 let n=0;const good=session.state.document,bad=(change:(doc:any)=>void)=>{const doc=JSON.parse(JSON.stringify(good));change(doc);return ()=>validateDocument(doc);};
 expect(()=>validateDocument(JSON.parse(JSON.stringify(good)))).not.toThrow();
 expect(good.version).toBe(59);
 expect(bad(doc=>{doc.version=58;})).toThrow('this kind of face name requires document version 59');
 // Without operations it is a version 57 sheet, and those need 58.
 expect(bad(doc=>{doc.version=57;})).toThrow('Invalid drawing sheets');
 expect(bad(doc=>{const sheet=doc.drawings[0];for(const item of [sheet.curveDimensions[0].source,sheet.distanceDimensions[0].from.curve,sheet.distanceDimensions[0].to]){delete item.origin;item.faces=item.faces.replace(/:g[^+&]*/g,()=>`:f${n++}`);}doc.version=57;})).not.toThrow();
 expect(bad(doc=>{doc.drawings[0].distanceDimensions[0].to.origin='nonsense';})).toThrow('Invalid drawing sheets');
 expect(bad(doc=>{doc.drawings[0].distanceDimensions[0].to.shape='xyz';})).toThrow('Invalid drawing sheets');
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
