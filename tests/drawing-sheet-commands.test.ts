// SPDX-License-Identifier: BSD-3-Clause
// Drawing sheets created and edited by command (terminal `drawing`, MCP cad_drawing_sheet and
// cad_run_commands, the CLI's `run`): the same saved sheet and document version as the drawing
// dialog's Save, its defaults, its refusals (a sheet that does not lay out is not saved), part-sheet
// dimensions checked against the sheet's anchors, and replay of the canonical invocation.
import {execFile} from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {promisify} from 'node:util';
import {afterAll,afterEach,beforeAll,expect,it,vi} from 'vitest';
import {createCadSession,createCommandRunner,identityTransform,setLocale,validateDocument} from '@brickwright/cad-core';
import type {CadSession,DrawingInputs} from '@brickwright/cad-core';
import {appendPortableRevision} from '@brickwright/cad-history';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {createExactBackend,EXACT_LIMITS_TABLET,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {drawingSheetCut,renderDrawingSheet} from '../packages/editor/src/drawing-render.js';
import {createDrawingGdtHost} from '../packages/editor/src/drawing-gdt-place.js';
// @ts-expect-error: plain JavaScript module
import {createCodeHost} from '../apps/mcp/host.mjs';

vi.setConfig({testTimeout:180_000});
let manifold:GeometryKernel,exact:ExactBackend;
beforeAll(async()=>{[exact,manifold]=await Promise.all([createExactBackend(),createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')})]);},180_000);
const cleanups:(()=>unknown)[]=[];
afterEach(async()=>{for(const cleanup of cleanups.splice(0).reverse())await cleanup();});
afterAll(()=>setLocale('en'));

// The sheet laid out as MCP's cad_drawing lays it out: meshes, the section slice, and the exact
// kernel's edges for exact sheets.
const host=createDrawingGdtHost(async(doc,sheet)=>{
 const geometry=manifold.evaluate(doc),cut=drawingSheetCut(doc,sheet),section=cut?manifold.sliceAssembly(geometry,cut):undefined;
 let drawn;
 if(sheet.exactEdges){
  const result=runExactRequest(exact,{operation:'drawing',document:doc,bodies:[]},0,{limits:EXACT_LIMITS_TABLET});
  if(result.operation!=='drawing')throw new Error('unexpected');
  drawn={bodies:result.bodies,failures:result.failures};
 }
 return renderDrawingSheet(doc,sheet,{geometry,...(drawn?{exact:drawn}:{}),...(section?{section}:{})}).pages[0];
});
const runner=(session:CadSession)=>createCommandRunner(session,{drawing:host});

function model(){
 const session=createCadSession();
 const box=session.add({kind:'box',size:[80,50,10]},{name:'Plate',transform:identityTransform()});
 const part=session.addSketchExtrusion({kind:'region',id:'bracket',loops:[
  {kind:'outline',id:'outer',points:[[0,0],[40,0],[40,20],[0,20]]},
  {kind:'circle',id:'hole',center:[20,10],radius:4,segments:32},
 ]},{name:'Bracket'});
 return {session,box,part};
}
const only=(session:CadSession)=>session.state.document.drawings!.at(-1)!;
/** What the dialog's Save writes for `inputs`, in a copy of `session`'s model. */
function dialogSave(session:CadSession,inputs:DrawingInputs,sheetId?:string){
 const dialog=createCadSession(session.state.document);
 const id=dialog.saveDrawingSheet(inputs,sheetId);
 return {sheet:dialog.state.document.drawings!.find(item=>item.id===id)!,version:dialog.state.document.version};
}

it('creates an assembly sheet with the dialog\'s defaults and fields, and replays it',async()=>{
 const {session}=model(),before=session.state.document.version;
 const result=await runner(session).runAsync('drawing new assembly');
 const sheet=only(session);
 expect(result.edited).toBe(true);
 expect(result.invocation).toBe(`drawing new assembly id ${sheet.id}`);
 const {id,...inputs}=sheet;
 // The dialog's new assembly sheet: the project title, 1:2, hidden lines, nothing else.
 expect(inputs).toEqual({title:session.state.document.title,scale:'1:2',hiddenLines:true,source:{kind:'assembly'}});
 expect(session.state.document.version).toBe(Math.max(before,dialogSave(model().session,inputs).version));
 expect(result.output).toContain(`Created drawing sheet ${sheet.title} (${id}).`);
 // Replay: the canonical line makes the identical sheet.
 const replay=model().session;
 await runner(replay).runAsync(result.invocation);
 expect(only(replay)).toEqual(sheet);
 await expect(runner(replay).runAsync(result.invocation)).rejects.toThrow(`A drawing sheet with id ${id} exists.`);
});

it('saves every option as the dialog does, with the same document version',async()=>{
 const {session}=model();
 const view={id:'apart',name:'Apart',steps:[{id:'s1',bodies:[session.state.document.roots[0]],direction:[0,0,1] as [number,number,number],distance:30}]};
 session.setExplodedView(view);
 const line='drawing new assembly title "Plate assembly" scale 1:5 hidden off zones on number D-100 revision B drawn-by CS section y 0 jog -10 5 jog 10 -5 parts-list on explode Apart';
 const result=await runner(session).runAsync(line);
 const sheet=only(session),{id,...inputs}=sheet;
 const expected:DrawingInputs={title:'Plate assembly',scale:'1:5',hiddenLines:false,titleBlock:{number:'D-100',revision:'B',drawnBy:'CS'},zones:true,
  source:{kind:'assembly'},section:{axis:'v',position:0,jog:{at:-10,position:5},additionalJogs:[{at:10,position:-5}]},partsList:true,
  explode:{view:'apart',factor:1}};
 expect(inputs).toEqual(expected);
 // Same key order as the dialog's read(): the saved JSON is byte-identical.
 const saved=dialogSave(session,expected);
 expect(JSON.stringify(inputs)).toBe(JSON.stringify((({id:_,...rest})=>rest)(saved.sheet)));
 expect(session.state.document.version).toBe(54);
 expect(result.invocation).toBe(`drawing new assembly id ${id} title "Plate assembly" scale 1:5 hidden off zones on number D-100 revision B drawn-by CS section y 0 jog -10 5 jog 10 -5 parts-list on explode apart`);
 // set: only what is given changes.
 await runner(session).runAsync(`drawing set "Plate assembly" zones off revision none section off explode off parts-list off`);
 expect((({id:_,...rest})=>rest)(only(session))).toEqual({title:'Plate assembly',scale:'1:5',hiddenLines:false,titleBlock:{number:'D-100',drawnBy:'CS'},source:{kind:'assembly'}});
 expect(only(session).id).toBe(id);
 // exact on, on a saved sheet, keeps its automatic dimensions off, as the dialog's checkbox does.
 await runner(session).runAsync(`drawing set ${id} exact on`);
 expect(only(session)).toMatchObject({exactEdges:true});
 expect(only(session).autoDimensions).toBeUndefined();
 await runner(session).runAsync(`drawing set ${id} auto-dimensions on`);
 expect(only(session).autoDimensions).toBe(true);
 // Turning exact off drops the automatic dimensions with it.
 await runner(session).runAsync(`drawing set ${id} exact off`);
 expect(only(session).exactEdges).toBeUndefined();
 expect(only(session).autoDimensions).toBeUndefined();
 // A new exact sheet gets automatic dimensions, as the dialog's checked box gives them.
 await runner(session).runAsync('drawing new assembly title Exact exact on');
 expect(only(session)).toMatchObject({title:'Exact',exactEdges:true,autoDimensions:true});
 await runner(session).runAsync('drawing new assembly title Plain exact on auto-dimensions off');
 expect(only(session)).toMatchObject({title:'Plain',exactEdges:true});
 expect(only(session).autoDimensions).toBeUndefined();
 const listed=createCommandRunner(session).run('drawing');
 expect(listed.output!.split('\n')[0]).toBe(`${id}  Plate assembly · Assembly · 1:5`);
 expect(createCommandRunner(session).run('drawing Exact').output).toContain('Exact edges (B-rep) on · Automatic dimensions on');
});

it('refuses what the dialog refuses, and changes nothing',async()=>{
 const {session}=model(),run=runner(session),before=session.state.revision;
 await expect(run.runAsync('drawing new assembly scale 5:1')).rejects.toThrow('This drawing does not fit on A4 at this scale. Choose a smaller scale.');
 await expect(run.runAsync('drawing new assembly auto-dimensions on')).rejects.toThrow('Automatic dimensions come from exact edges: add exact on.');
 await expect(run.runAsync('drawing new Bracket parts-list on')).rejects.toThrow('parts-list applies to assembly sheets only.');
 await expect(run.runAsync('drawing new Bracket section x 10 jog 1 2 jog 3 4')).rejects.toThrow('An offset section of a part sheet has one jog.');
 await expect(run.runAsync('drawing new Nothing')).rejects.toThrow('Nothing is not a sketch extrusion.');
 await expect(run.runAsync('drawing new assembly colour red')).rejects.toThrow('Unknown drawing option colour.');
 await expect(run.runAsync('drawing new assembly number ABCDEFGHIJKLMNOPQRSTUVWXYZ')).rejects.toThrow('number has at most 24 characters.');
 await expect(run.runAsync('drawing new assembly section y 0 jog 5 0')).rejects.toThrow('Choose different positions for the two section legs.');
 // Without a drawing host (nothing can lay the sheet out) a sheet is not saved.
 await expect(createCommandRunner(session).runAsync('drawing new assembly')).rejects.toThrow('Saving a drawing sheet lays it out first');
 expect(()=>createCommandRunner(session).run('drawing new assembly')).toThrow('Saving a drawing sheet lays it out first');
 expect(session.state.revision).toBe(before);
 // A sheet with datums cannot lose its exact edges.
 const id=session.saveDrawingSheet({title:'Exact',source:{kind:'assembly'},scale:'1:2',hiddenLines:true,exactEdges:true,
  datums:[{id:'d',letter:'A',target:`${session.state.document.roots[0]}:f1`,view:1,at:[60,75]}]});
 await expect(run.runAsync(`drawing set ${id} exact off`)).rejects.toThrow('Datums and tolerances attach to exact faces and edges.');
 // set keeps the datums when it changes something else.
 await run.runAsync(`drawing set ${id} scale 1:1`);
 expect(only(session).datums).toHaveLength(1);
 setLocale('de');
 try{await expect(run.runAsync('drawing new assembly scale 5:1')).rejects.toThrow('passt in diesem Maßstab nicht auf A4');}
 finally{setLocale('en');}
});

it('draws a sketch extrusion with dimensions checked against the sheet\'s anchors',async()=>{
 const {session,part}=model(),run=runner(session);
 const made=await run.runAsync(`drawing new Bracket section x 20`);
 const sheet=only(session);
 expect((({id:_,...rest})=>rest)(sheet)).toEqual({title:'Bracket',scale:'1:1',hiddenLines:true,
  source:{featureId:part,sketchId:expect.any(String),profileId:'bracket'},section:{axis:'u',position:20}});
 expect(made.output).toContain('Sketch extrusion · ');
 const anchors=(await run.runAsync(`drawing anchors ${sheet.id}`)).output!;
 expect(anchors).toContain('bounds:sw');
 expect(anchors).toContain('circle:hole');
 expect(anchors).toContain('vertex:outer:p1');
 const version=session.state.document.version;
 const added=await run.runAsync(`drawing dimension ${sheet.id} linear-x vertex:outer:p0 vertex:outer:p1 at 70,120`);
 expect(added.output).toBe('Dimension 1 on Bracket.');
 const [dimension]=only(session).annotations!;
 // The saved outline gets vertex identities, as the dialog's Save gives it.
 expect(dimension).toMatchObject({kind:'linear-x',at:[70,120],sketchId:(sheet.source as {sketchId:string}).sketchId});
 expect(dimension.from).toMatch(/^vertex:outer:(?!p0)/);
 // Outline vertex dimensions are document version 18, as in the dialog.
 expect(session.state.document.version).toBe(Math.max(version,18));
 await run.runAsync(`drawing dimension ${sheet.id} diameter circle:hole at 120,100`);
 // Anchors without a measurable distance, or that do not exist, are refused with the dialog's message.
 await expect(run.runAsync(`drawing dimension ${sheet.id} linear-y vertex:outer:p0 vertex:outer:p1 at 70,120`)).rejects.toThrow('Choose anchors that have a measurable distance along the selected axis.');
 await expect(run.runAsync(`drawing dimension ${sheet.id} radius circle:nothing at 70,120`)).rejects.toThrow('Choose an available curve.');
 await expect(run.runAsync(`drawing dimension ${sheet.id} linear-x bounds:sw bounds:se at 5,5`)).rejects.toThrow('Pick a position inside the drawing area.');
 expect(only(session).annotations).toHaveLength(2);
 await run.runAsync(`drawing dimension ${sheet.id} delete 1`);
 expect(only(session).annotations!.map(item=>item.kind)).toEqual(['diameter']);
 await run.runAsync(`drawing dimension ${sheet.id} delete 1`);
 expect(only(session).annotations).toBeUndefined();
 expect(()=>validateDocument(session.state.document)).not.toThrow();
 const removed=createCommandRunner(session).run(`drawing remove Bracket`);
 expect(removed).toMatchObject({edited:true,invocation:`drawing remove ${sheet.id}`,output:'Removed drawing sheet Bracket.'});
 expect(session.state.document.drawings).toEqual([]);
});

it('creates and edits a sheet through the MCP tool and the CLI',async()=>{
 const {session}=model();
 const folder=await mkdtemp(join(tmpdir(),'cad-sheet-')),path=join(folder,'plate.bcad');cleanups.push(()=>rm(folder,{recursive:true,force:true}));
 await writeFile(path,await appendPortableRevision(undefined,session.state.document,'Plate'));
 const mcp=await createCodeHost({project:path});
 try{
  let {revision}=await mcp.call('cad_get_model');
  const made=await mcp.call('cad_drawing_sheet',{action:'new',source:'assembly',id:'sheet1',title:'Plate',scale:'1:2',zones:true,titleNumber:'D-1',section:'x',sectionPosition:0,expectedRevision:revision});
  expect(made).toMatchObject({committed:true});
  expect(made.results[0].invocation).toBe('drawing new assembly id sheet1 title Plate scale 1:2 zones on number D-1 section x 0');
  const listed=await mcp.call('cad_drawing_sheet',{});
  expect(listed.sheets).toEqual([{id:'sheet1',title:'Plate',source:{kind:'assembly'},scale:'1:2'}]);
  ({revision}=await mcp.call('cad_get_model'));
  const changed=await mcp.call('cad_drawing_sheet',{action:'set',sheet:'Plate',zones:false,titleNumber:'',expectedRevision:revision});
  expect(changed.results[0].invocation).toBe('drawing set sheet1 zones off number none');
  const shown=await mcp.call('cad_drawing_sheet',{sheet:'Plate'});
  expect(shown.output).toContain('Zone grid (ISO 5457) off');
  const svg=await mcp.call('cad_drawing',{format:'svg',sheet:'Plate'});
  expect(Buffer.from(svg.base64,'base64').toString()).toContain('<svg');
  ({revision}=await mcp.call('cad_get_model'));
  await expect(mcp.call('cad_drawing_sheet',{action:'new',source:'assembly',scale:'5:1',expectedRevision:revision})).rejects.toThrow('does not fit on A4');
  const detail=await mcp.call('cad_drawing_sheet',{action:'set',sheet:'Plate',section:'off',exact:true,centerMarks:true,
   detailView:'top',detailCenter:[-35,0],detailRadius:6,detailMagnification:3,expectedRevision:revision});
  expect(detail.results[0].invocation).toContain('center-marks on detail top -35,0 6 3');
  const cropped=await mcp.call('cad_drawing',{format:'svg',sheet:'Plate'});
  expect(Buffer.from(cropped.base64,'base64').toString()).toContain('Detail A · 3:2');

 }finally{await mcp.dispose();}
 const cli=(...args:string[])=>promisify(execFile)(process.execPath,[resolve('apps/cli/crispcad.mjs'),...args]);
 const result=JSON.parse((await cli('run',path,'drawing new Bracket id part1')).stdout);
 expect(result).toMatchObject({committed:true,results:[{command:'drawing',edited:true}]});
 expect(result.results[0].invocation).toMatch(/^drawing new \S+ id part1$/);
},300_000);

it('adds ordinate and baseline dimension sets as the dialog does (document version 55), from the terminal, MCP and the CLI',async()=>{
 const {session}=model(),run=runner(session);
 await run.runAsync('drawing new Bracket id part zones on');
 expect(session.state.document.version).toBe(54);
 const sheet=only(session),sketchId=(sheet.source as {sketchId:string}).sketchId,beforeSet=createCadSession(session.state.document);
 const added=await run.runAsync('drawing dimension part ordinate x bounds:sw circle:hole bounds:se at 30,150');
 expect(added.output).toBe('Dimension set 1 on Bracket.');
 expect(added.invocation).toBe('drawing dimension part ordinate x bounds:sw circle:hole bounds:se at 30,150');
 const [set]=only(session).dimensionSets!;
 // The dialog's set: the same fields in the same order, nothing else; saved through the same call.
 const dialogSet={id:set.id,sketchId,kind:'ordinate' as const,axis:'x' as const,origin:'bounds:sw',anchors:['circle:hole','bounds:se'],at:[30,150] as [number,number]};
 const {id:_,...inputs}=sheet;
 const saved=dialogSave(beforeSet,{...inputs,dimensionSets:[dialogSet]},sheet.id);
 expect(JSON.stringify(only(session))).toBe(JSON.stringify(saved.sheet));
 expect(session.state.document.version).toBe(55);
 expect(saved.version).toBe(55);
 // Outline points get persistent identities, as in the dialog.
 await run.runAsync('drawing dimension part baseline y vertex:outer:p0 vertex:outer:p3 circle:hole at 120,100');
 const baseline=only(session).dimensionSets![1];
 expect(baseline).toMatchObject({kind:'baseline',axis:'y',at:[120,100]});
 expect(baseline.origin).toMatch(/^vertex:outer:(?!p0)/);
 expect(createCommandRunner(session).run('drawing part').output).toContain('Dimension set 2 · baseline y ');
 // Refusals: the dialog's message for anchors without distance or that do not exist; usage errors; nothing saved.
 const revision=session.state.revision;
 await expect(run.runAsync('drawing dimension part baseline x bounds:sw bounds:nw at 30,150')).rejects.toThrow('Choose point anchors, each at a measurable distance from the origin along the set axis.');
 await expect(run.runAsync('drawing dimension part ordinate x bounds:sw circle:nothing at 30,150')).rejects.toThrow('Choose point anchors');
 await expect(run.runAsync('drawing dimension part ordinate z bounds:sw bounds:se at 30,150')).rejects.toThrow('Give the set axis after ordinate');
 await expect(run.runAsync('drawing dimension part ordinate x bounds:sw at 30,150')).rejects.toThrow('Give the origin anchor and at least one anchor');
 await expect(run.runAsync('drawing dimension part ordinate x bounds:sw bounds:sw at 30,150')).rejects.toThrow('Give each anchor once');
 await expect(run.runAsync('drawing dimension part ordinate x bounds:sw bounds:se at 1,1')).rejects.toThrow('Pick a position inside the drawing area.');
 expect(session.state.revision).toBe(revision);
 // Replay of the canonical line on a copy makes the same set (with a new id).
 const replay=createCadSession(structuredClone(session.state.document));
 await runner(replay).runAsync(added.invocation);
 expect((({id:_i,...rest})=>rest)(only(replay).dimensionSets![2])).toEqual((({id:_i,...rest})=>rest)(set));
 // set keeps the sets; delete by number and by id.
 await run.runAsync('drawing set part scale 1:2');
 expect(only(session).dimensionSets).toHaveLength(2);
 expect((await run.runAsync('drawing dimension part delete set 1')).output).toBe('Removed dimension set 1 from Bracket.');
 expect(createCommandRunner(session).run(`drawing dimension part delete ${baseline.id}`).output).toBe('Removed dimension set 1 from Bracket.');
 expect(only(session).dimensionSets).toBeUndefined();
 await expect(run.runAsync('drawing dimension part delete set 3')).rejects.toThrow('Bracket has no dimension set 3.');
 // On an assembly sheet there are no part anchors.
 await run.runAsync('drawing new assembly id asm');
 await expect(run.runAsync('drawing dimension asm ordinate x bounds:sw bounds:se at 30,150')).rejects.toThrow('is an assembly sheet');
 setLocale('de');
 try{await expect(run.runAsync('drawing dimension part baseline x bounds:sw bounds:nw at 30,150')).rejects.toThrow('messbaren Abstand zum Ursprung');}
 finally{setLocale('en');}

 // MCP: add-dimension with dimensionKind ordinate|baseline and axis; the CLI's run.
 const folder=await mkdtemp(join(tmpdir(),'cad-sets-')),path=join(folder,'bracket.bcad');cleanups.push(()=>rm(folder,{recursive:true,force:true}));
 await writeFile(path,await appendPortableRevision(undefined,session.state.document,'Bracket'));
 const mcp=await createCodeHost({project:path});
 try{
  let {revision:serial}=await mcp.call('cad_get_model');
  await expect(mcp.call('cad_drawing_sheet',{action:'add-dimension',sheet:'part',dimensionKind:'ordinate',anchors:['bounds:sw','bounds:se'],at:[30,150],expectedRevision:serial})).rejects.toThrow('Missing argument axis');
  const made=await mcp.call('cad_drawing_sheet',{action:'add-dimension',sheet:'part',dimensionKind:'ordinate',axis:'x',anchors:['bounds:sw','circle:hole','bounds:se'],at:[30,150],expectedRevision:serial});
  expect(made.results[0].invocation).toBe('drawing dimension part ordinate x bounds:sw circle:hole bounds:se at 30,150');
  const shown=await mcp.call('cad_drawing_sheet',{sheet:'part'});
  expect(shown.output).toContain('Dimension set 1 · ordinate x bounds:sw circle:hole bounds:se at 30,150');
  const svg=await mcp.call('cad_drawing',{format:'svg',sheet:'part'});
  expect(Buffer.from(svg.base64,'base64').toString()).toContain('rotate(-90');
  ({revision:serial}=await mcp.call('cad_get_model'));
  const id=/ordinate x bounds:sw circle:hole bounds:se at 30,150  (\S+)/.exec(shown.output)![1];
  const removed=await mcp.call('cad_drawing_sheet',{action:'remove-dimension',sheet:'part',dimension:id,expectedRevision:serial});
  expect(removed.results[0].invocation).toBe(`drawing dimension part delete ${id}`);
 }finally{await mcp.dispose();}
 const cli=(...args:string[])=>promisify(execFile)(process.execPath,[resolve('apps/cli/crispcad.mjs'),...args]);
 const result=JSON.parse((await cli('run',path,'drawing dimension part baseline x bounds:sw circle:hole bounds:se at 30,40')).stdout);
 expect(result).toMatchObject({committed:true,results:[{command:'drawing',edited:true,invocation:'drawing dimension part baseline x bounds:sw circle:hole bounds:se at 30,40'}]});
 expect((await cli('--help')).stdout).toContain('ordinate|baseline x|y <origin> <anchor>… at X,Y');
 expect((await cli('--locale','de','--help')).stdout).toContain('ordinate|baseline x|y <Ursprung> <Bezugspunkt>… at X,Y');
},300_000);

it('replays exact detail and center-mark settings and refuses incompatible edits',async()=>{
 const {session}=model(),cmd=runner(session);
 // The circular crop reaches the top view's outer edge.
 const result=await cmd.runAsync('drawing new assembly title Plate exact on auto-dimensions off center-marks on detail top -35,0 6 2');
 expect(only(session)).toMatchObject({centerMarks:true,detail:{view:0,center:[-35,0],radius:6,magnification:2}});
 expect(session.state.document.version).toBe(120);
 const replay=model().session;
 await runner(replay).runAsync(result.invocation);
 expect(only(replay)).toEqual(only(session));
 expect(()=>validateDocument({...session.state.document,version:119})).toThrow('Invalid drawing sheets');
 await expect(cmd.runAsync('drawing set Plate exact off')).rejects.toThrow('require Exact edges');
 await expect(cmd.runAsync('drawing set Plate section x 0')).rejects.toThrow('section view');
 expect(only(session)).toEqual(only(replay));
 await cmd.runAsync('drawing set Plate detail off center-marks off exact off');
 expect(only(session).detail).toBeUndefined();
 expect(only(session).centerMarks).toBeUndefined();
});
