// SPDX-License-Identifier: BSD-3-Clause
// CAD Script `sweep` and the commands `sweep-path` and `pipe` (document version 88): true surfaces on the exact kernel, the
// same shape on the mesh kernel, and refusals where a sweep would run through itself.
import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it} from 'vitest';
import {SWEEP_DOCUMENT_VERSION,compileCode,exportJSCAD,exportOpenSCAD,importOpenSCAD,createCadSession,createCommandRunner,parseDocument,serializeDocument,spacePath,sweepLayout} from '@brickwright/cad-core';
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
   ['return sweep(subtract2d(circle2d(3, 96), circle2d(2, 96)), [[0,0,0],[40,0,0],[40,30,0],[0,30,0],[0,0,0]]);',Math.PI*5*140],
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
  expect(compile('return sweep(rectangle2d(2, 2), [[0,0,0],[20,0,0],[20,20,0],[20,20,20],[0,0,0]]);')).toThrow(/one plane/);
 });
 it('goes round rings that leave their plane',()=>{
  const at=(p:number[])=>`[${p.map(v=>v.toFixed(9)).join(',')}]`,points=[[20,0,0],[12,14,8],[-6,18,2],[-20,2,-6],[-8,-16,6],[10,-14,-4]] as [number,number,number][];
  const path=spacePath({kind:'space',id:'r',closed:true,points:points.map(p=>({at:p,smooth:true}))},v=>v as number),rail=`[${at(path.start)}, ${path.segments.map((s,i)=>`arc(${at((s as {via:number[]}).via)}, ${at(i===path.segments.length-1?path.start:s.to)})`).join(', ')}]`;
  const outlines=[['circle2d(1.5, 48)',2.25*Math.PI],['subtract2d(circle2d(1.5, 48), circle2d(1, 48))',1.25*Math.PI],['rectangle2d(3, 2, true)',6]] as const;let long=0,layout:ReturnType<typeof sweepLayout>|undefined;
  for(const [profile,area] of outlines){
   const source=`return sweep(${profile}, ${rail});`,shape=compileCode(program(source)).shape as {sweep:Parameters<typeof sweepLayout>[0]};layout=sweepLayout(shape.sweep);long=layout.length;expect(layout.closed&&!layout.cornered).toBe(true);expect(Math.abs(layout.closing)).toBeGreaterThan(.05);
   const made=both(source);expect(made.exact.volume/(area*long),profile).toBeCloseTo(1,4);expect(Math.abs(made.mesh.volume/(area*long)-1),profile).toBeLessThan(.006);
   for(const side of ['min','max'] as const)for(const axis of [0,1,2])expect(made.exact.bounds[side][axis]).toBeCloseTo(made.mesh.bounds[side][axis],1);
  }
  // The profile comes back as it left: no step where the ring closes.
  const {stations}=layout!,a=stations[stations.length-1],b=stations[0];expect(a.u[0]*b.u[0]+a.u[1]*b.u[1]+a.u[2]*b.u[2]).toBeGreaterThan(Math.cos(layout!.step+layout!.twistStep+1e-3));
 },120_000);
 it('takes a pipe round a ring of straight lines with corners in space, wherever it starts',()=>{
  const ring=['[20,0,0]','[20,20,0]','[0,20,0]','[0,20,20]','[0,0,20]','[20,0,20]'],volume=Math.PI*4*120;
  for(const path of [[...ring,ring[0]],['[20,10,0]',...ring.slice(1),ring[0],'[20,10,0]']]){const made=both(`return sweep(circle2d(2, 64), [${path.join(', ')}]);`);expect(made.exact.volume/volume).toBeCloseTo(1,6);expect(Math.abs(made.mesh.volume/volume-1)).toBeLessThan(.004);}
 },120_000);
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
 it('mitres corners of a path that leaves its plane, with the profile turning only as the path does',()=>{
  const pipe=both('return sweep(subtract2d(circle2d(3, 96),circle2d(2, 96)), [[0,0,0],[30,0,0],[30,30,0],[30,30,30],[60,30,30]]);');
  expect(pipe.exact.volume/(Math.PI*5*120)).toBeCloseTo(1,6);expect(Math.abs(pipe.mesh.volume/(Math.PI*5*120)-1)).toBeLessThan(.002);
  const bar=both('return sweep(move2d(-3, -1, rectangle2d(6, 2)), [[0,0,0],[30,0,0],[30,10,20],arc([31.464466094,13.535533906,20],[35,15,20]),[60,15,20],[60,40,5]]);'.replace('[30,10,20],arc([31.464466094,13.535533906,20],[35,15,20]),','[30,10,20],[35,15,20],'));
  expect(bar.exact.volume/bar.mesh.volume).toBeCloseTo(1,6);
  for(const side of ['min','max'] as const)for(const axis of [0,1,2])expect(bar.exact.bounds[side][axis]).toBeCloseTo(bar.mesh.bounds[side][axis],4);
 });
 it('keeps arcs of an outline true: path2d in sweeps, extrusions and from sketches (version 89)',async()=>{
  // A slot 20 long and 10 wide.
  const slot='path2d([[-5,-5],[5,-5],arc([10,0],[5,5]),[-5,5],arc([-10,0],[-5,-5])])',area=100+Math.PI*25;
  const plain=both(`return extrudeProfile(10, ${slot});`);expect(plain.doc.version).toBe(89);expect(plain.exact.volume).toBeCloseTo(area*10,5);expect(Math.abs(plain.mesh.volume/(area*10)-1)).toBeLessThan(.002);
  expect(()=>parseDocument(JSON.stringify({...plain.doc,version:88}))).toThrow(/version 89/);
  const bent=both(`return sweep(${slot}, [[0,0,0],[0,0,20],[40,0,20]]);`);expect(bent.exact.volume/(area*60)).toBeCloseTo(1,6);
  // A clockwise bite out of a side.
  const bite=both('return extrudeProfile(4, path2d([[0,0],[20,0],[20,10],[15,10],arc([10,5],[5,10]),[0,10]]));');expect(bite.exact.volume).toBeCloseTo((200-Math.PI*12.5)*4,5);
  const compile=(source:string)=>()=>compileCode(program(source));
  expect(compile('return extrudeProfile(4, path2d([arc([1,1],[2,0]),[0,0]]));')).toThrow(/starts with a point/);expect(compile('return extrudeProfile(4, path2d([[0,0],arc([5,0],[10,0]),[5,5]]));')).toThrow(/not in one line/);
  const session=createCadSession();session.addSketch({kind:'outline',id:'slot',points:[[-5,-5],[5,-5],[5,5],[-5,5]],bulges:[0,1,0,1]},{name:'Slot',plane:'XY'});session.addSketch({kind:'path',id:'line',points:[[0,0],[0,50]]},{name:'Line',plane:'XZ'});
  await createCommandRunner(session).runAsync('sweep-path Slot Line --name Rail');expect(exact.measure(session.state.document).bodies[0].volume).toBeCloseTo(area*50,4);session.dispose();
 });
 it('exports sweeps to OpenSCAD and JSCAD as the same solid',async()=>{
  const profile='subtract2d(union2d(circle2d(5, 16), rectangle2d(8, 3)), move2d(1, 0, circle2d(2, 16)))',source=`return sweep(${profile}, [[0,0,0],[30,0,0],[30,40,0]]);`,volume=both(source).mesh.volume;
  for(const text of [exportOpenSCAD(program(source)),exportJSCAD(program(source))])expect(text).toMatch(/polyhedron/);
  const back=importOpenSCAD(exportOpenSCAD(program(source)));const session=createCadSession();session.addCode(back);expect(mesh.evaluate(session.state.document).bodies[0].volume/volume).toBeCloseTo(1,4);session.dispose();
  // A hollow L with a concave outline: its ends are cut into triangles.
  const l='return sweep(polygon2d([[0,0],[20,0],[20,4],[4,4],[4,20],[0,20]]), [[0,0,0],[0,0,30]], {twist: 40});',again=createCadSession();again.addCode(importOpenSCAD(exportOpenSCAD(program(l))));expect(mesh.evaluate(again.state.document).bodies[0].volume/both(l).mesh.volume).toBeCloseTo(1,4);again.dispose();
  expect(()=>exportOpenSCAD(program('return sweep(offset2d(1, 1, 32, circle2d(5, 48)), [[0,0,0],[0,0,9]]);'))).toThrow(/cannot be exported/);
 });
});
