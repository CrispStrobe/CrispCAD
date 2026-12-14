// SPDX-License-Identifier: BSD-3-Clause
// Documents written by the last version that numbered faces in the kernel's order (58), opened in this one. In both
// sheets the numbers are not even consistent with each other: f2 is the block's right side in sheet0's mate and
// its back in the same file's datum.
import {readFileSync} from 'node:fs';
import {beforeAll,expect,it,vi} from 'vitest';
import {createCadSession,createCommandRunner,parseDocument,recomputeExactFeatures,serializeDocument} from '@brickwright/cad-core';
import type {CadDocument,CadSession,DrawingInputs,ExactCommandHost,SolidNode} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {createExactBackend,exactKernelIdentity,runExactRequest} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createDrawingGdtHost} from '../packages/editor/src/drawing-gdt-place.js';
import {renderDrawingSheet} from '../packages/editor/src/drawing-render.js';

vi.setConfig({testTimeout:180_000});
type Saved={document:CadDocument;block:string;lid:string;plate:string;right:string;left:string;back:string;bore:string};
const saved=JSON.parse(readFileSync(new URL('./fixtures/face-numbers-v58.json',import.meta.url),'utf8')) as {sheet0:Saved;sheet1:Saved;fillet:{document:CadDocument;block:string}};
let exact:ExactBackend,manifold:GeometryKernel,host:ExactCommandHost;
beforeAll(async()=>{[exact,manifold]=await Promise.all([createExactBackend(),createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')})]);host={run:async request=>runExactRequest(exact,request)};},180_000);
const render=(doc:CadDocument,sheet:DrawingInputs)=>{const r=runExactRequest(exact,{operation:'drawing',document:doc,bodies:[]});if(r.operation!=='drawing')throw new Error('drawing');return renderDrawingSheet(doc,sheet,{geometry:manifold.evaluate(doc),exact:{bodies:r.bodies,failures:r.failures}});};
const drawing=createDrawingGdtHost(async(doc,sheet)=>render(doc,sheet).pages[0]);
const open=(document:CadDocument)=>{const s=createCadSession(parseDocument(JSON.stringify(document)),{kernels:[exactKernelIdentity]});return {s,run:createCommandRunner(s,{drawing,exact:host}),page:()=>render(s.state.document,s.state.document.drawings![0]).pages[0]};};
const set=(s:CadSession,id:string,parameters:Record<string,string>)=>s.updateCode(id,{...(s.state.document.nodes[id] as Extract<SolidNode,{kind:'code'}>).program,parameters});
/** Changes the kernel's memory, and with it its order. */
const stir=(n:number)=>{const k=exact.kernel;for(let i=0;i<n;i++)k.scope(()=>{const a=k.extrude(k.profile.polygon([[[0,0],[9,0],[9+i,9],[0,9]]]),3);if(i%2)k.subtract(a,k.cylinder(2,9));else k.fillet(k.box([9,9,4]),1,'all');});};

it('keeps the file as it is until something changes',()=>{
 for(const document of [saved.sheet0.document,saved.sheet1.document,saved.fillet.document]){const {s}=open(document);expect(JSON.parse(serializeDocument(s.state.document))).toEqual(document);expect(s.state.canUndo).toBe(false);}
});

it('recomputes an old fillet on the corner it was made on',async()=>{
 for(const n of [0,3,7]){
  stir(n);const {s}=open(saved.fillet.document),id=s.state.document.roots[0];
  set(s,saved.fillet.block,{w:'35'});await recomputeExactFeatures(s,host,[id]);
  const p=(s.state.document.nodes[id] as Extract<SolidNode,{kind:'exact-feature'}>).display!.positions,has=(x:number,y:number)=>Array.from({length:p.length/3},(_,i)=>Math.hypot(p[3*i]-x,p[3*i+1]-y)).some(d=>d<1e-6);
  expect([has(0,0),has(35,0),has(35,20),has(0,20)]).toEqual([true,true,true,false]);expect(s.state.document.version).toBe(59);
 }
});

it('solves an old mate between the faces that touched before the edit',async()=>{
 for(const sheet of [saved.sheet0,saved.sheet1]){
  stir(5);const {s,run}=open(sheet.document);
  set(s,sheet.block,{w:'33'});await run.runAsync('mate solve');
  expect(s.state.document.nodes[sheet.lid].transform.position[0]).toBeCloseTo(33,6);
  const mate=s.state.document.assembly!.mates![0] as {a:{face:string};b:{face:string}};expect(mate.a.face).toMatch(/\.s1\.4$/);expect(mate.b.face).toMatch(/\.s3\.4$/);
  // Again, now by name.
  set(s,sheet.block,{w:'12'});await run.runAsync('mate solve');expect(s.state.document.nodes[sheet.lid].transform.position[0]).toBeCloseTo(12,6);
 }
});

it('draws old dimensions and tolerances, and asks about those whose number proves nothing',async()=>{
 for(const sheet of [saved.sheet0,saved.sheet1]){
  stir(4);const {s,run,page}=open(sheet.document),first=page(),[edge]=s.state.document.drawings![0].edgeDimensions!,[pitch]=s.state.document.drawings![0].distanceDimensions!,[datum]=s.state.document.drawings![0].datums!,[frame]=s.state.document.drawings![0].tolerances!;
  expect(first.annotationIssues).toEqual([]);expect(first.dimensions!.map(d=>d.text)).toEqual(['20 mm','20 mm']);
  // The pitch is known by what made the holes. The datum on the extruded block, and the frame on a body with
  // repeat() (a union), are known by numbers only.
  expect(first.annotationWarnings).toContain(datum.id);expect(first.annotationWarnings).not.toContain(pitch.id);expect(first.annotationWarnings).toContain(frame.id);
  const notes=render(s.state.document,s.state.document.drawings![0]).notes.join('\n');expect(notes).toMatch(/Check Datum A, Tolerance 1: saved in an older version/);
  await run.runAsync('datum confirm sheet A');expect(s.state.document.drawings![0].datums![0].target).toMatch(/:g/);expect(s.state.document.version).toBe(59);
  await run.runAsync('tolerance confirm sheet 1');
  if(first.annotationWarnings!.includes(edge.id))await run.runAsync('drawing dimension sheet confirm 1');
  expect(page().annotationWarnings).toBeUndefined();
  await expect(run.runAsync('datum confirm sheet A')).rejects.toThrow('nothing to confirm');
  // The plate's holes keep their dimension and tolerance when the pitch changes.
  set(s,sheet.plate,{pitch:'13'});const later=page();expect(later.annotationIssues).toEqual([]);expect(later.annotationWarnings).toBeUndefined();expect(later.dimensions!.map(d=>d.text)).toEqual(['20 mm','26 mm']);
 }
});

it('never draws an old dimension on another edge once the extrusion has changed',()=>{
 stir(2);const {s,page}=open(saved.sheet0.document),id=s.state.document.drawings![0].edgeDimensions![0].id;
 // The left edge stays where it is: same place, so at most a question. Moved away, it is unavailable.
 set(s,saved.sheet0.block,{w:'25'});expect(page().annotationIssues).not.toContain(id);
 s.updateCode(saved.sheet0.block,{version:1,language:'brickwright-cad-script',parameters:{},source:'return extrudeProfile(8, polygon2d([[1, 0], [20, 0], [20, 20], [1, 20]]));'});
 expect(page().annotationIssues).toContain(id);
});
