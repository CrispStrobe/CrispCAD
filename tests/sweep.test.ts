// SPDX-License-Identifier: BSD-3-Clause
// CAD Script `sweep` and the commands `sweep-path` and `pipe` (document version 88): true surfaces on the exact kernel, the
// same shape on the mesh kernel, and refusals where a sweep would run through itself.
import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it} from 'vitest';
import {SWEEP_DOCUMENT_VERSION,compileCode,createCadSession,createCommandRunner,parseDocument,serializeDocument} from '@brickwright/cad-core';
import type {CadSession} from '@brickwright/cad-core';
import {createExactBackend} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createGeometryKernel} from '@brickwright/cad-geometry';

type Mesh=Awaited<ReturnType<typeof createGeometryKernel>>;
let exact:ExactBackend,mesh:Mesh;
beforeAll(async()=>{mesh=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});exact=await createExactBackend({},mesh);},120_000);
const program=(source:string)=>({version:2 as const,language:'brickwright-cad-script' as const,parameters:{},source});
function both(source:string){
 const session=createCadSession();
 try{session.addCode(program(source));const doc=session.state.document;return {doc,exact:exact.measure(doc).bodies[0],mesh:mesh.evaluate(doc).bodies[0]};}finally{session.dispose();}
}
const refused=(source:string)=>{const session=createCadSession();try{session.addCode(program(source));return ()=>mesh.evaluate(session.state.document);}finally{session.dispose();}};
const sketches=(session:CadSession)=>{
 session.addSketch({kind:'circle',id:'prof',radius:4,segments:16},{name:'Round',plane:'XY'});
 session.addSketch({kind:'rectangle',id:'rect',width:6,depth:4},{name:'Flat',plane:'XY'});
 session.addSketch({kind:'path',id:'rail',points:[[0,0],[30,0],[30,40]]},{name:'Rail',plane:'XZ'});
 session.addSketch({kind:'path',id:'line',points:[[0,0],[0,50]]},{name:'Line',plane:'XZ'});
};
describe('sweep',{timeout:120_000},()=>{
 it('has the volume area × path length along lines, arcs, mitred corners and closed paths',()=>{
  const cases:[string,number][]=[
   ['return sweep(circle2d(5, 96), [[0,0,0],[0,0,40]]);',Math.PI*25*40],
   ['return sweep(circle2d(3, 96), [[0,0,0],[0,0,20],arc([5.857864376,0,34.142135624],[20,0,40]),[50,0,40]]);',Math.PI*9*(20+10*Math.PI+30)],
   ['return sweep(subtract2d(circle2d(5, 96),circle2d(4, 96)), [[0,0,0],[30,0,0],[30,40,0]]);',Math.PI*9*70],
   ['return sweep(move2d(-2, -1, rectangle2d(4, 2)), [[0,0,0],[40,0,0],[40,30,0],[0,30,0],[0,0,0]]);',8*140],
  ];
  for(const [source,volume] of cases){
   const made=both(source);
   expect(made.exact.volume/volume,source).toBeCloseTo(1,6);
   expect(Math.abs(made.mesh.volume/volume-1),source).toBeLessThan(.004);
  }
 });
 it('twists and tapers alike on both kernels, in the same direction',()=>{
  // An off-centre profile: turned the wrong way it would lie elsewhere.
  const made=both('return sweep(move2d(6, 1, rectangle2d(4, 2)), [[0,0,0],[0,0,40]], {twist: 60});');
  expect(made.exact.volume/320).toBeCloseTo(1,4);expect(Math.abs(made.mesh.volume/320-1)).toBeLessThan(.002);
  for(const side of ['min','max'] as const)for(const axis of [0,1,2])expect(made.exact.bounds[side][axis]).toBeCloseTo(made.mesh.bounds[side][axis],1);
  const taper=both('return sweep(rectangle2d(10, 10), [[0,0,0],[0,0,30]], {scale: 0.5});');
  expect(taper.exact.volume).toBeCloseTo(30/3*(100+50+25),3);expect(taper.mesh.volume).toBeCloseTo(1750,1);
 });
 it('refuses what would run through itself, and says what is wrong with a path',()=>{
  expect(refused('return sweep(circle2d(8, 48), [[0,0,0],[0,0,20],arc([1.464466094,0,23.535533906],[5,0,25]),[40,0,25]]);')).toThrow(/run through itself/);
  expect(refused('return sweep(circle2d(2, 48), [[0,0,0],[40,0,0],[40,30,0],[20,30,0],[20,-30,0]]);')).toThrow(/run through itself/);
  const compile=(source:string)=>()=>compileCode(program(source));
  expect(compile('return sweep(circle2d(2, 48), [[0,0,0],[0,0,0]]);')).toThrow(/repeats a point/);
  expect(compile('return sweep(circle2d(2, 48), [[0,0,0],[20,0,0],[0,0,0]]);')).toThrow(/turns back/);
  expect(compile('return sweep(circle2d(2, 48), [[0,0,0],[20,0,0],[20,20,0]], {twist: 30});')).toThrow(/without corners/);
  expect(compile('return sweep(circle2d(2, 48), [[0,0,0],[20,0,0],[20,20,0],[20,20,20]]);')).toThrow(/one plane/);
 });
 it('makes the document version 88, survives a round trip, and is refused below it',()=>{
  const {doc}=both('return sweep(circle2d(5, 96), [[0,0,0],[0,0,40]]);');
  expect(SWEEP_DOCUMENT_VERSION).toBe(88);expect(doc.version).toBe(88);
  const json=serializeDocument(doc);expect(serializeDocument(parseDocument(json))).toBe(json);
  expect(()=>parseDocument(JSON.stringify({...JSON.parse(json),version:87}))).toThrow(/version 88/);
 });
 it('sweeps and pipes sketches from the command line, one Undo step each, and replays old --steps',async()=>{
  const session=createCadSession();sketches(session);const runner=createCommandRunner(session),volume=(name:string)=>exact.measure(session.state.document).bodies.find(b=>b.name===name)!.volume;
  expect((await runner.runAsync('sweep-path Round Rail --steps 12 --name Elbow')).invocation).not.toContain('--steps');
  expect(volume('Elbow')).toBeCloseTo(Math.PI*16*70,3);
  const pipe=await runner.runAsync('pipe Rail 10 --wall 1 --name Tube');expect(pipe.output).toBe('Made Tube along Rail.');expect(pipe.invocation).toMatch(/^pipe .+ 10 --wall 1 --name /);
  expect(volume('Tube')).toBeCloseTo(Math.PI*9*70,3);
  await runner.runAsync('sweep-path Flat Line --twist 90 --scale 0.5 --name Drill');
  expect(volume('Drill')/(24*50*(1+.5+.25)/3)).toBeCloseTo(1,3);
  const count=session.state.document.roots.length;session.undo();expect(session.state.document.roots).toHaveLength(count-1);
  await expect(runner.runAsync('pipe Rail 10 --wall 6')).rejects.toThrow(/thinner than half/);
  await expect(runner.runAsync('pipe Rail')).rejects.toThrow(/Usage: pipe/);
  await expect(runner.runAsync('sweep-path Flat Rail --twist 90')).rejects.toThrow(/without corners/);
  session.dispose();
 });
});
