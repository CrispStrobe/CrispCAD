// SPDX-License-Identifier: BSD-3-Clause
// Datums and tolerance frames placed by command (terminal `datum` and `tolerance`, MCP
// cad_drawing_gdt and cad_run_commands, the CLI's `run`): the same saved data and drawing as the
// dialog's, placement from the sheet's exact layout, refusals and replay.
import {execFile} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {promisify} from 'node:util';
import {afterAll,afterEach,beforeAll,expect,it,vi} from 'vitest';
import {createCadSession,createCommandRunner,identityTransform,setLocale,validDrawingPosition} from '@brickwright/cad-core';
import type {CadDocument,CadSession,DrawingInputs,ExactDrawingData} from '@brickwright/cad-core';
import {appendPortableRevision} from '@brickwright/cad-history';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {createExactBackend,EXACT_LIMITS_TABLET,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {layoutDrawing} from '../packages/editor/src/drawing-layout.js';
import {extent} from '../packages/editor/src/drawing-gdt.js';
import {createDrawingGdtHost} from '../packages/editor/src/drawing-gdt-place.js';
import {projectExactAssembly} from '../packages/editor/src/exact-drawing-projection.js';
import type {ExactAssemblyProjection} from '../packages/editor/src/exact-drawing-projection.js';
// @ts-expect-error: plain JavaScript module
import {createCodeHost} from '../apps/mcp/host.mjs';

vi.setConfig({testTimeout:180_000});
let exact:ExactBackend,manifold:GeometryKernel;
beforeAll(async()=>{
 [exact,manifold]=await Promise.all([createExactBackend(),createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')})]);
},180_000);
const cleanups:(()=>unknown)[]=[];
afterEach(async()=>{for(const cleanup of cleanups.splice(0).reverse())await cleanup();});
afterAll(()=>setLocale('en'));

const drawing=(doc:CadDocument):ExactDrawingData=>{
 const result=runExactRequest(exact,{operation:'drawing',document:doc,bodies:[]},0,{limits:EXACT_LIMITS_TABLET});
 if(result.operation!=='drawing')throw new Error('unexpected');
 return {bodies:result.bodies,failures:result.failures};
};
const project=(doc:CadDocument)=>projectExactAssembly(manifold.evaluate(doc),drawing(doc));
const host=createDrawingGdtHost(async(doc,sheet)=>layoutDrawing(doc,sheet,project(doc)));
const exactSheet:DrawingInputs={title:'Plate',source:{kind:'assembly'},scale:'1:1',hiddenLines:true,exactEdges:true};

/** The drilled plate of the GD&T tests, with a saved exact sheet called Plate. */
function plate(){
 const session=createCadSession();
 const box=session.add({kind:'box',size:[80,50,10]},{name:'Plate',transform:identityTransform()});
 const runner=createCommandRunner(session);
 const body=()=>session.state.document.roots[0]??box;
 for(const [x,y] of [[-30,-17.5],[30,-17.5],[-30,17.5],[30,17.5]])runner.run(`hole clearance M5 through 10 at ${x},${y},5 axis 0,0,-1 in ${body()}`);
 const sheetId=session.saveDrawingSheet(exactSheet);
 return {session,box,sheetId};
}
function faceName(projection:ExactAssemblyProjection,node:string,surface:string,normal?:number[]){
 for(const body of projection.topology)for(const face of body.faces)
  if(face.name?.startsWith(node+':f')&&face.surface===surface&&(!normal||normal.every((v,i)=>Math.abs(face.normal[i]-v)<1e-9)))return face.name;
 throw new Error('no such face');
}
const runner=(session:CadSession)=>createCommandRunner(session,{drawing:host});
const sheetOf=(session:CadSession)=>session.state.document.drawings![0];

it('places a datum by command exactly as the dialog saves it, and draws it the same',async()=>{
 const {session,box,sheetId}=plate(),projection=project(session.state.document);
 const top=faceName(projection,box,'plane',[0,0,1]);
 // The dialog: a tap on the top face in the front view, then one at (60, 75).
 const dialog=createCadSession(session.state.document);
 dialog.saveDrawingSheet({...exactSheet,datums:[{id:'tapped',letter:'A',target:top,view:1,at:[60,75]}]},sheetId);
 // The command, with the same face, view and position.
 const result=await runner(session).runAsync(`datum Plate A ${top} front at 60,75`);
 expect(result).toMatchObject({edited:true,invocation:`datum ${sheetId} A ${top} front at 60,75`});
 expect(result.output).toBe(`Datum A on Plate body face ${Number(top.split(':f')[1])+1}, Front view at 60, 75 (Plate).`);
 const [made]=sheetOf(session).datums!,[tapped]=sheetOf(dialog).datums!;
 expect({...made,id:'tapped'}).toEqual(tapped);
 expect(session.state.document.version).toBe(dialog.state.document.version);
 const page=(s:CadSession)=>layoutDrawing(s.state.document,sheetOf(s),projection);
 const drawn=page(session),expected=page(dialog);
 expect(drawn.annotationIssues).toEqual([]);
 expect(drawn.paths).toEqual(expected.paths);
 expect(drawn.texts).toEqual(expected.texts);
 // The same letter again moves that datum, keeping its id (the dialog's edit).
 await runner(session).runAsync(`datum Plate a ${top} front at 70,75`);
 expect(sheetOf(session).datums).toEqual([{...made,at:[70,75]}]);
});

it('chooses the view and a free place beside it when the command gives none',async()=>{
 const {session,box}=plate(),doc=session.state.document,projection=project(doc);
 const top=faceName(projection,box,'plane',[0,0,1]),bottom=faceName(projection,box,'plane',[0,0,-1]);
 const bore=Object.values(doc.nodes).find(node=>node.kind==='hole')!,boreFace=faceName(projection,bore.id,'cylinder');
 const run=runner(session);
 await run.runAsync(`datum Plate A ${top}`);
 await run.runAsync(`datum Plate B ${boreFace}`);
 await run.runAsync(`tolerance Plate parallelism 0.1 datums A ${bottom}`);
 await run.runAsync(`tolerance Plate position 0.2 diameter M datums A,B ${boreFace}`);
 await run.runAsync(`tolerance Plate flatness 0.05 ${top}`);
 const sheet=sheetOf(session);
 // The top face is seen edge-on in the front and right views; the front view draws it longest.
 expect(sheet.datums![0]).toMatchObject({letter:'A',target:top,view:1});
 expect(sheet.tolerances!.map(frame=>frame.view)).toEqual([1,expect.any(Number),1]);
 const page=layoutDrawing(session.state.document,sheet,projection);
 expect(page.annotationIssues).toEqual([]);
 // Every symbol inside the drawing area, none overlapping another.
 const items=[...sheet.datums!,...sheet.tolerances!],boxes=items.map(extent);
 for(const item of items)expect(validDrawingPosition(...item.at)).toBe(true);
 for(const [i,a] of boxes.entries())for(const b of boxes.slice(i+1))expect(a.l<b.r&&a.r>b.l&&a.b<b.t&&a.t>b.b).toBe(false);
 // Datum A sits above the front view, level with the plate's middle, outside its outline.
 const frontTop=Math.max(...page.gdt!.topology.flatMap(body=>body.edges.flatMap(edge=>{const out:number[]=[];for(let i=2;i<edge.points.length;i+=3)out.push(page.gdt!.views[1].bottom+(edge.points[i]-projection.origin[2])*page.factor);return out;})));
 expect(sheet.datums![0].at[1]).toBeGreaterThan(frontTop);
 // Listing.
 const listed=createCommandRunner(session).run('datum Plate').output!;
 expect(listed).toContain('Datum A · Plate body face');
 expect(listed).toContain('Tolerance 2 · Position Ø0.2 (M) | A | B');
});

it('refuses names that do not resolve, mesh sheets and datums still in use; removes and replays',async()=>{
 const {session,box,sheetId}=plate(),projection=project(session.state.document);
 const top=faceName(projection,box,'plane',[0,0,1]);
 const run=runner(session);
 await expect(run.runAsync(`datum Plate A ${box}:f99`)).rejects.toThrow(`(${box}:f99) is not on the exact model of this sheet`);
 await expect(run.runAsync('datum Plate A top-face')).rejects.toThrow('is not a face or edge name');
 await expect(run.runAsync(`datum Plate I ${top}`)).rejects.toThrow('Choose a datum letter');
 await expect(run.runAsync(`datum Missing A ${top}`)).rejects.toThrow('No drawing sheet Missing');
 await expect(run.runAsync(`datum Plate A ${top} at 5,5`)).rejects.toThrow('inside the drawing area');
 await expect(run.runAsync(`tolerance Plate parallelism 0.1 ${top}`)).rejects.toThrow('needs at least one datum');
 await expect(run.runAsync(`tolerance Plate flatness 0.1 datums A ${top}`)).rejects.toThrow('has no datum A');
 // Without a drawing host (no exact kernel), placing is refused; listing still works.
 expect(()=>createCommandRunner(session).run(`datum Plate A ${top}`)).toThrow('lays out the sheet on the exact kernel');
 // A mesh sheet takes none.
 const mesh=createCadSession(session.state.document);
 mesh.saveDrawingSheet({...exactSheet,title:'Mesh',exactEdges:undefined});
 await expect(runner(mesh).runAsync(`datum Mesh A ${top}`)).rejects.toThrow('Mesh is not an exact assembly sheet');
 expect(session.state.document.drawings![0].datums).toBeUndefined();
 // The canonical lines record the view and position placed, and replay to the same sheet.
 const recorded=runner(session);
 const lines=[(await recorded.runAsync(`datum Plate A ${top}`)).invocation,(await recorded.runAsync(`tolerance Plate perpendicularity 0.05 datums A ${top}`)).invocation];
 expect(lines[0]).toMatch(new RegExp(`^datum ${sheetId} A ${top} front at [\\d.]+,[\\d.]+$`));
 expect(lines[1]).toMatch(new RegExp(`^tolerance ${sheetId} perpendicularity 0.05 datums A ${top} front at [\\d.]+,[\\d.]+$`));
 const replay=createCadSession(session.state.document);
 replay.saveDrawingSheet({...exactSheet},sheetId);
 const replayed=createCommandRunner(replay);
 // With view and position given, a replay needs only to check the names: the drawing host still does that.
 for(const line of lines)await runner(replay).runAsync(line!);
 const strip=(s:CadSession)=>{const {datums,tolerances}=sheetOf(s);return {datums:datums!.map(({id:_id,...rest})=>rest),tolerances:tolerances!.map(({id:_id,...rest})=>rest)};};
 expect(strip(replay)).toEqual(strip(session));
 expect(replayed.run('datum Plate').output).toContain('Tolerance 1 · Perpendicularity 0.05 | A');
 // A datum a frame uses stays until the frame goes.
 expect(()=>run.run('datum delete Plate A')).toThrow('Datum A is used by tolerance 1');
 expect(run.run('tolerance delete Plate 1').output).toBe('Removed tolerance 1 from Plate.');
 expect(run.run('datum delete Plate A').output).toBe('Removed datum A from Plate.');
 expect(sheetOf(session).datums).toBeUndefined();
 expect(sheetOf(session).tolerances).toBeUndefined();
 setLocale('de');
 try{expect(()=>run.run('datum delete Plate A')).toThrow('Plate hat keinen Bezug A.');}
 finally{setLocale('en');}
});

it('places a datum through the MCP tool and the CLI',async()=>{
 const {session,box,sheetId}=plate(),projection=project(session.state.document);
 const top=faceName(projection,box,'plane',[0,0,1]);
 const folder=await mkdtemp(join(tmpdir(),'cad-gdt-')),path=join(folder,'plate.bcad');cleanups.push(()=>rm(folder,{recursive:true,force:true}));
 await writeFile(path,await appendPortableRevision(undefined,session.state.document,'Plate'));
 const mcp=await createCodeHost({project:path});
 try{
  let {revision}=await mcp.call('cad_get_model');
  const added=await mcp.call('cad_drawing_gdt',{sheet:'Plate',add:'datum',letter:'A',target:top,view:'front',at:[60,75],expectedRevision:revision});
  expect(added).toMatchObject({committed:true});
  expect(added.results[0].invocation).toBe(`datum ${sheetId} A ${top} front at 60,75`);
  ({revision}=await mcp.call('cad_get_model'));
  const frame=await mcp.call('cad_drawing_gdt',{sheet:'Plate',add:'tolerance',characteristic:'flatness',tolerance:.05,target:top,expectedRevision:revision});
  expect(frame.results[0].output).toMatch(/^Tolerance 1 · Flatness on Plate body face \d+, Front view at /);
  const listed=await mcp.call('cad_drawing_gdt',{sheet:'Plate'});
  expect(listed.output).toContain('Datum A · Plate body face');
  const dxf=await mcp.call('cad_drawing',{format:'svg',sheet:'Plate'});
  expect(Buffer.from(dxf.base64,'base64').toString()).toContain('>0.05<');
  ({revision}=await mcp.call('cad_get_model'));
  await expect(mcp.call('cad_drawing_gdt',{sheet:'Plate',add:'datum',letter:'B',target:`${box}:f99`,expectedRevision:revision})).rejects.toThrow('is not on the exact model');
 }finally{await mcp.dispose();}
 // The CLI's run verb: the same command, saved in the project.
 const cli=(...args:string[])=>promisify(execFile)(process.execPath,[resolve('apps/cli/crispcad.mjs'),...args]);
 const result=JSON.parse((await cli('run',path,`datum Plate B ${top} right at 200,120`)).stdout);
 expect(result).toMatchObject({committed:true,results:[{invocation:`datum ${sheetId} B ${top} right at 200,120`}]});
 const out=JSON.parse((await cli('run',path,'datum Plate')).stdout);
 expect(out.results[0].output).toMatch(/Datum A[\s\S]*Datum B/);
 expect((await readFile(path)).length).toBeGreaterThan(0);
});
