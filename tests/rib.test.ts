// SPDX-License-Identifier: BSD-3-Clause
// Ribs, webs and gussets (document version 91): CAD Script `rib` and the `rib` feature with its command. Closed-form volumes,
// the exact kernel against the mesh kernel, refusals, versions, and what happens to a rib when its line or body changes.
import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it} from 'vitest';
import {RIB_DOCUMENT_VERSION,compileCode,createCadSession,createCommandRunner,exportOpenSCAD,parseDocument,selectionFragment,serializeDocument} from '@brickwright/cad-core';
import type {CadDocument,CadSession} from '@brickwright/cad-core';
import {createExactBackend} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createGeometryKernel} from '@brickwright/cad-geometry';

type Mesh=Awaited<ReturnType<typeof createGeometryKernel>>;
let exact:ExactBackend,mesh:Mesh;
beforeAll(async()=>{mesh=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});exact=await createExactBackend({},mesh);},120_000);
const program=(source:string)=>({version:2 as const,language:'brickwright-cad-script' as const,parameters:{},source});
const model=(source:string):CadDocument=>{const session=createCadSession();try{session.addCode(program(source));return session.state.document;}finally{session.dispose();}};
// A tray of 60 × 40 × 30 with walls and floor of 3 (27,000 mm³ hollow inside 54 × 34), and an L of two plates.
const TRAY='let body = subtract(move([0, 0, 15], box(60, 40, 30)), move([0, 0, 23], box(54, 34, 40)));',TRAY_VOLUME=60*40*30-54*34*27;
const ANGLE='let body = union(move([0, 0, 2], box(40, 20, 4)), move([-18, 0, 20], box(4, 20, 40)));',ANGLE_VOLUME=40*20*4+4*20*36;
const POT='let body = subtract(move([0, 0, 15], cylinder(30, 30, 192)), move([0, 0, 23], cylinder(27, 40, 192)));';
const added=(body:string,rib:string)=>{const with_=model(`${body} return rib(body, ${rib});`),bare=model(`${body} return body;`);return {exact:exact.measure(with_).bodies[0].volume-exact.measure(bare).bodies[0].volume,mesh:mesh.evaluate(with_).bodies[0].volume-mesh.evaluate(bare).bodies[0].volume};};
const tan=(degrees:number)=>Math.tan(degrees*Math.PI/180);

describe('rib in CAD Script',{timeout:300_000},()=>{
 it('fills exactly up to the walls and the floor',()=>{
  for(const [body,rib,volume] of [
   [TRAY,'[[-5, 3, 20], [5, 3, 20]], 2',54*2*17],
   // The sides lean out by the draft: a trapezoid as long as the tray.
   [TRAY,'[[-5, 3, 20], [5, 3, 20]], 2, {draft: 2}',54*17*(2+17*tan(2))],
   // Level with the rim.
   [TRAY,'[[-5, 3, 30], [5, 3, 30]], 2',54*2*27],
   // A corner to the back wall: the two bands share a square.
   [TRAY,'[[-10, 0, 20], [0, 0, 20], [0, 8, 20]], 2',(28*2+16*2)*17],
   // A gusset in the corner of two plates: the line cuts off 16 × 16, whichever way of the two it grows.
   [ANGLE,'[[-12, 0, 16], [-4, 0, 8]], 3, {direction: [-1, 0, -1]}',16*16/2*3],
   [ANGLE,'[[-12, 0, 16], [-4, 0, 8]], 3',16*16/2*3],
   // A bent gusset: 4 + 16·… as a trapezoid and a triangle.
   [ANGLE,'[[-14, 0, 24], [-8, 0, 12], [4, 0, 6]], 3, {direction: [-1, 0, -1]}',576],
  ] as const){const got=added(body,rib);expect(got.exact,rib).toBeCloseTo(volume,3);expect(got.mesh,rib).toBeCloseTo(volume,1);}
 });
 it('meets curved walls and follows arcs, the same on both kernels',()=>{
  // Between round walls: the integral of a chord over the thickness.
  const chords=(half:number)=>{let sum=0;const n=20000;for(let i=0;i<n;i++)sum+=2*Math.sqrt(27**2-(half*(2*(i+.5)/n-1))**2)*2*half/n;return sum;};
  const straight=added(POT,'[[-5, 0, 20], [5, 0, 20]], 2');expect(straight.exact).toBeCloseTo(chords(1)*17,3);expect(straight.mesh/straight.exact).toBeCloseTo(1,2);
  for(const [body,rib] of [[TRAY,'[[-10, 0, 20], arc([0, 5, 20], [10, 0, 20])], 2'],[POT,'[[-10, 0, 20], arc([0, 5, 20], [10, 0, 20])], 2']] as const){const got=added(body,rib);expect(got.exact).toBeGreaterThan(1700);expect(got.mesh/got.exact,rib).toBeCloseTo(1,2);}
 });
 it('fills only the rooms its line runs through',()=>{
  const rooms='let body = union(subtract(move([0, 0, 15], box(60, 40, 30)), move([0, 0, 23], box(54, 34, 40))), move([0, 0, 15], box(3, 40, 30)));';
  expect(added(rooms,'[[-15, 3, 20], [-5, 3, 20]], 2').exact).toBeCloseTo(25.5*2*17,3);
  expect(added(rooms,'[[-15, 3, 20], [15, 3, 20]], 2').exact).toBeCloseTo(2*25.5*2*17,3);
 });
 it('refuses what the body does not close in, on both kernels',()=>{
  const holed='let body = subtract(move([0, 0, 15], box(60, 40, 30)), move([0, 0, 23], box(54, 34, 40)), box(10, 10, 20));';
  for(const [body,rib,why] of [
   [TRAY,'[[-5, 3, 40], [5, 3, 40]], 2',/not closed in/],[TRAY,'[[-5, 3, 20], [5, 3, 20]], 2, {direction: [0, 0, 1]}',/not closed in/],
   [holed,'[[-5, 3, 20], [5, 3, 20]], 2',/not closed in/],[TRAY,'[[-5, 3, 1], [5, 3, 1]], 2',/nothing to fill/],
   [TRAY,'[[-5, 3, 20], [5, 3, 20], [5, 9, 20], [-5, 3, 20]], 2',/This one is closed/],[TRAY,'[[-5, 3, 20], [5, 3, 20], [5, 9, 22], [9, 9, 9]], 2',/in one plane/],
   [TRAY,'[[-5, 3, 20], [5, 3, 20]], 2, {direction: [1, 0, 0]}',/along its own line/],[TRAY,'[[-10, 0, 20], arc([0, 5, 20], [10, 0, 20])], 2, {draft: 2}',/cannot have a draft/],
   [TRAY,'[[-10, 0, 20], [0, 0, 20], [8, 8, 20]], 2, {direction: [0, 1, -1]}',/square to the plane/],
  ] as const){const doc=model(`${body} return rib(body, ${rib});`);expect(()=>mesh.evaluate(doc),rib).toThrow(why);expect(()=>exact.measure(doc),rib).toThrow(why);}
  const compile=(rib:string)=>()=>compileCode(program(`${TRAY} return rib(body, ${rib});`));
  expect(compile('[[0, 0, 20]], 2')).toThrow(/at least two points/);expect(compile('[[0, 0, 20], [5, 0, 20]], 2, {width: 3}')).toThrow(/Rib options are/);expect(compile('[[0, 0, 20], [5, 0, 20]], 2, {direction: [0, 0, 0]}')).toThrow(/needs a direction/);
  expect(()=>exportOpenSCAD(program(`${TRAY} return rib(body, [[-5, 3, 20], [5, 3, 20]], 2);`))).toThrow(/cannot be exported/);
 });
});

const tray=(session:CadSession)=>session.addCode(program(`${TRAY} return body;`),'Tray');
const line=(session:CadSession,name:string,points:[number,number][],plane:unknown='XY')=>session.addSketch({kind:'path',id:`${name}-line`,points},{name,plane:plane as 'XY'});
describe('the rib feature',{timeout:300_000},()=>{
 const start=()=>{
  const session=createCadSession(),body=tray(session);session.addDatumPlane({name:'Level',base:'XY',offset:20});
  const level=Object.values(session.state.document.datumPlanes!)[0].id,sketch=line(session,'Middle',[[-5,3],[5,3]],{datum:level});
  const volume=()=>{const doc=session.state.document;return {exact:exact.measure(doc).bodies[0].volume,mesh:mesh.evaluate(doc).bodies[0].volume};};
  return {session,body,sketch,volume,runner:createCommandRunner(session)};
 };
 it('is added by its command in one Undo step, and follows its line and its body',async()=>{
  const {session,sketch,volume,runner}=start(),before=session.state.document;
  const made=await runner.runAsync('rib Tray Middle 2');expect(made.output).toBe('Added Tray.');
  const doc=session.state.document,id=doc.roots[0];expect(doc.version).toBe(RIB_DOCUMENT_VERSION);expect(doc.nodes[id]).toMatchObject({kind:'rib',sketchId:sketch,side:'back',thickness:2});
  const got=volume();expect(got.exact).toBeCloseTo(TRAY_VOLUME+54*2*17,3);expect(got.mesh).toBeCloseTo(TRAY_VOLUME+54*2*17,1);
  session.undo();expect(session.state.document).toEqual(before);session.redo();
  session.editRib(id,{sketchId:sketch,side:'back',thickness:3,draft:2});expect(volume().exact).toBeCloseTo(TRAY_VOLUME+54*17*(3+17*tan(2)),3);
  session.updateSketch(sketch,{profile:{kind:'path',id:'Middle-line',points:[[3,-5],[3,5]]}});expect(volume().exact).toBeCloseTo(TRAY_VOLUME+34*17*(3+17*tan(2)),3);
  expect(()=>session.removeSketchPath(sketch)).toThrow(/Delete the rib first/);
  session.duplicate([id]);const docs=session.state.document,copy=docs.roots.find(root=>root!==id)!,volumes=mesh.evaluate(docs).bodies.map(b=>b.volume);expect(volumes).toHaveLength(2);expect(volumes[1]).toBeCloseTo(volumes[0],2);expect(docs.nodes[copy]).toMatchObject({kind:'rib',thickness:3});expect((docs.nodes[copy] as {sketchId:string}).sketchId).not.toBe(sketch);
  session.dispose();
 });
 it('takes parameters, survives a round trip and a copy, and is refused below version 91',async()=>{
  const {session,runner,volume}=start();await runner.runAsync('param wall 2.5 mm');await runner.runAsync('rib Tray Middle "wall * 2" draft 1 --name Ribbed');
  expect(volume().exact).toBeCloseTo(TRAY_VOLUME+54*17*(5+17*tan(1)),3);
  const doc=session.state.document,json=serializeDocument(doc);expect(serializeDocument(parseDocument(json))).toBe(json);expect(()=>parseDocument(JSON.stringify({...JSON.parse(json),version:90}))).toThrow(/version 91/);
  // Into another design go its line and its parameter.
  const slanted=createCadSession(),run=createCommandRunner(slanted);slanted.addCode(program(`${ANGLE} return body;`),'Angle');line(slanted,'Slant',[[-12,16],[-4,8]],'XZ');await run.runAsync('param wall 1.5 mm');await run.runAsync('rib Angle Slant "wall * 2" right');
  const piece=selectionFragment(slanted.state.document,slanted.state.document.roots);expect(Object.keys(piece.sketches!)).toHaveLength(1);expect(Object.keys(piece.parametric!.parameters)).toEqual(['wall']);
  const other=createCadSession();other.insert(piece,[0,0,0],{mergeParameters:true});expect(mesh.evaluate(other.state.document).bodies[0].volume).toBeCloseTo(ANGLE_VOLUME+384,1);other.dispose();slanted.dispose();
  const script=model(`${TRAY} return rib(body, [[-5, 3, 20], [5, 3, 20]], 2);`);expect(script.version).toBe(91);expect(()=>parseDocument(JSON.stringify({...JSON.parse(serializeDocument(script)),version:90}))).toThrow(/version 91/);
  session.dispose();
 });
 it('fills a corner beside a line drawn from the side, to the left or right of it',async()=>{
  const session=createCadSession(),runner=createCommandRunner(session);session.addCode(program(`${ANGLE} return body;`),'Angle');line(session,'Slant',[[-12,16],[-4,8]],'XZ');
  await runner.runAsync('rib Angle Slant 3 right');expect(exact.measure(session.state.document).bodies[0].volume).toBeCloseTo(ANGLE_VOLUME+384,3);
  session.undo();await runner.runAsync('rib Angle Slant 3 left');expect(()=>mesh.evaluate(session.state.document)).toThrow(/not closed in/);
  await expect(runner.runAsync('rib Angle Nothing 3')).rejects.toThrow(/Sketch not found/);await expect(runner.runAsync('rib Angle')).rejects.toThrow(/Usage: rib/);
  session.dispose();
 });
});
