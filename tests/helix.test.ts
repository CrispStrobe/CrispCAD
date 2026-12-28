// SPDX-License-Identifier: BSD-3-Clause
// CAD Script `thread` and `coil` and the commands of the same names (document version 90): closed-form volumes, the exact
// kernel against the mesh kernel, handedness, a bolt in its nut, refusals, versions and Undo.
import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it} from 'vitest';
import {HELIX_DOCUMENT_VERSION,THREADS,compileCode,createCadSession,createCommandRunner,exportOpenSCAD,parseDocument,parseThreadSize,serializeDocument,threadParts,threadProfile,threadVolume} from '@brickwright/cad-core';
import type {CadDocument} from '@brickwright/cad-core';
import {createExactBackend} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createGeometryKernel} from '@brickwright/cad-geometry';

type Mesh=Awaited<ReturnType<typeof createGeometryKernel>>;
let exact:ExactBackend,mesh:Mesh;
beforeAll(async()=>{mesh=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});exact=await createExactBackend({},mesh);},120_000);
const program=(source:string)=>({version:2 as const,language:'brickwright-cad-script' as const,parameters:{},source});
const model=(source:string):CadDocument=>{const session=createCadSession();try{session.addCode(program(source));return session.state.document;}finally{session.dispose();}};
const both=(source:string)=>{const doc=model(source);return {exact:exact.measure(doc).bodies[0],mesh:mesh.evaluate(doc).bodies[0]};};
const meshed=(source:string)=>mesh.evaluate(model(source)).bodies[0];
const alike=(made:ReturnType<typeof both>,digits=1)=>{for(const side of ['min','max'] as const)for(const axis of [0,1,2])expect(made.exact.bounds[side][axis]).toBeCloseTo(made.mesh.bounds[side][axis],digits);};

describe('thread',{timeout:300_000},()=>{
 it('has the ISO metric sizes',()=>{
  // d3 and D1 of the ISO 724 tables: M8 6.466 and 6.647, M10 8.160 and 8.376, M3 2.387 and 2.459.
  for(const [name,d3,D1] of [['M8',6.466,6.647],['M10',8.16,8.376],['M3',2.387,2.459]] as const){
   const {nominal:diameter,pitch}=THREADS[name],outer=threadProfile({diameter,pitch}),inner=threadProfile({diameter,pitch,internal:true});
   expect(2*outer.crestRadius).toBe(diameter);expect(2*outer.rootRadius).toBeCloseTo(d3,2);expect(outer.crest).toBeCloseTo(pitch/8,9);
   expect(2*inner.crestRadius).toBe(diameter);expect(2*inner.rootRadius).toBeCloseTo(D1,2);expect(inner.root).toBeCloseTo(pitch/4,9);
  }
  expect(parseThreadSize('M8')).toEqual({diameter:8,pitch:1.25});expect(parseThreadSize('m8X1')).toEqual({diameter:8,pitch:1});expect(parseThreadSize('30x3.5')).toEqual({diameter:30,pitch:3.5});
  expect(()=>parseThreadSize('M7')).toThrow(/Give a pitch/);expect(()=>parseThreadSize('screw')).toThrow(/Unknown thread/);
 });
 it('has its closed-form volume on both kernels, for whole and broken numbers of turns',()=>{
  for(const [d,p,l] of [[8,1.25,10],[8,1,7.3],[20,2.5,2]] as const){
   const made=both(`return thread(${d}, ${p}, ${l}, {ends: "none"});`),volume=threadVolume(threadParts({diameter:d,pitch:p,length:l,ends:'none'}).thread);
   expect(made.exact.volume/volume).toBeCloseTo(1,5);expect(Math.abs(made.mesh.volume/volume-1)).toBeLessThan(.0016);alike(made);
  }
 });
 it('bevels its ends alike on both kernels',()=>{
  for(const source of ['return thread(8, 1.25, 12);','return thread(8, 1.25, 8, {type: "internal", clearance: 0.1});','return thread(8, 1.25, 8, {type: "internal", ends: "start"});']){const made=both(source);expect(Math.abs(made.mesh.volume/made.exact.volume-1),source).toBeLessThan(.002);alike(made);}
 });
 it('is right-handed, or left-handed on request',()=>{
  // Half a pitch up, a right-handed crest has gone half a turn round: a slice there reaches furthest to −X. A quarter pitch up: to +Y.
  const slice=(hand:string,z:number)=>{const b=meshed(`return intersect(thread(10, 2, 8, {ends: "none", hand: "${hand}"}), move([0, 0, ${z}], box(20, 20, 0.02)));`).bounds;return [b.max[0],b.max[1],-b.min[0],-b.min[1]].map(v=>Math.round(v*10)/10);};
  expect(slice('right',4)[0]).toBe(5);expect(slice('right',4.5)[1]).toBe(5);expect(slice('right',4.5)[3]).toBeLessThan(4.6);
  expect(slice('left',4.5)[3]).toBe(5);expect(slice('left',4.5)[1]).toBeLessThan(4.6);
  const left=both('return intersect(thread(10, 2, 8, {ends: "none", hand: "left"}), move([0, 5, 4.5], box(20, 10, 1)));');expect(left.mesh.volume/left.exact.volume).toBeCloseTo(1,2);
 });
 it('leaves a bolt free in its nut, and not in one of the other hand',()=>{
  const bolt='thread(8, 1.25, 12, {clearance: 0.05})',nut=(hand:string)=>`subtract(cylinder(8, 6, 96), move([0, 0, -3], thread(8, 1.25, 6, {type: "internal", clearance: 0.05, hand: "${hand}"})))`;
  // The threads stay in step when both start a whole number of pitches apart.
  const clash=(hand:string)=>`return intersect(move([0, 0, -6.75], ${bolt}), ${nut(hand)});`;
  expect(()=>meshed(clash('right'))).toThrow();
  expect(meshed(clash('left')).volume).toBeGreaterThan(5);
  // Without a gap the flanks touch; 0.1 mm of the pitch along the axis takes the play up.
  expect(meshed(`return intersect(move([0, 0, -6.55], ${bolt}), ${nut('right')});`).volume).toBeGreaterThan(.5);
 });
 it('can be cut along its axis on the exact kernel',()=>{
  const made=both('return subtract(thread(10, 1.5, 9), move([0, -9, 4], box(20, 10, 30)));');expect(made.mesh.volume/made.exact.volume).toBeCloseTo(1,2);alike(made);
 });
 it('refuses what makes no thread',()=>{
  const compile=(source:string)=>()=>compileCode(program(source));
  expect(compile('return thread(3, 0.5, 10, {clearance: 0.3});')).toThrow(/too little of this thread/);
  expect(compile('return thread(3, 2.5, 10);')).toThrow(/too coarse/);
  expect(compile('return thread(8, 1.25, 1);')).toThrow(/at least .* mm long/);
  expect(compile('return thread(8, 0.1, 100);')).toThrow(/at most 250 turns/);
  expect(compile('return thread(8, 1.25, 10, {hand: "up"});')).toThrow(/must be one of "right", "left"/);
  expect(compile('return thread(8, 1.25, 10, {turns: 3});')).toThrow(/Thread options are/);
  expect(()=>exportOpenSCAD(program('return thread(8, 1.25, 10);'))).toThrow(/cannot be exported/);
 });
});
describe('coil',{timeout:300_000},()=>{
 it('has the volume of its wire: section × length of the helix, straight and tapered',()=>{
  const length=(r0:number,r1:number,pitch:number,turns:number)=>{let sum=0;const n=20000;for(let i=0;i<n;i++)sum+=Math.hypot(2*Math.PI*(r0+(r1-r0)*(i+.5)/n),pitch)*turns/n;return sum;};
  for(const [source,area,way] of [
   ['coil(circle2d(1, 96), 10, 4, 6)',Math.PI,length(10,10,4,6)],
   ['coil(circle2d(1, 96), 10, 4, 3.3, {endRadius: 5, hand: "left"})',Math.PI,length(10,5,4,3.3)],
   ['coil(move2d(-1, -0.5, rectangle2d(2, 1)), 10, 4, 2.5)',2,length(10,10,4,2.5)],
   ['coil(subtract2d(circle2d(1.5, 96), circle2d(1, 96)), 10, 4, 0.4)',1.25*Math.PI,length(10,10,4,.4)],
   ['coil(move2d(-0.5, -4, rectangle2d(1, 8)), 5, 0, 4, {endRadius: 20})',8,length(5,20,0,4)],
  ] as const){const made=both(`return ${source};`);expect(made.exact.volume/(area*way),source).toBeCloseTo(1,4);expect(Math.abs(made.mesh.volume/(area*way)-1),source).toBeLessThan(.004);alike(made);}
 });
 it('refuses turns that touch and coils that reach their axis, on both kernels',()=>{
  for(const [source,why] of [['coil(circle2d(2, 48), 10, 4, 3)',/would touch.*4\.01 mm/],['coil(circle2d(2, 48), 1.5, 5, 3)',/reaches its axis/],['coil(circle2d(1, 48), 10, 0, 1)',/would touch/]] as const){const doc=model(`return ${source};`);expect(()=>mesh.evaluate(doc)).toThrow(why);expect(()=>exact.measure(doc)).toThrow(why);}
  expect(()=>exact.measure(model('return coil(scale2d(2, 1, circle2d(1, 48)), 10, 4, 1);'))).toThrow(/straight lines and circular arcs/);
 });
});
describe('thread and coil in a document',{timeout:300_000},()=>{
 it('make it version 90, survive a round trip, and are refused below it',()=>{
  expect(HELIX_DOCUMENT_VERSION).toBe(90);
  for(const source of ['return thread(8, 1.25, 10);','return coil(circle2d(1, 48), 10, 4, 6);']){
   const doc=model(source),json=serializeDocument(doc);expect(doc.version).toBe(90);
   expect(serializeDocument(parseDocument(json))).toBe(json);expect(()=>parseDocument(JSON.stringify({...JSON.parse(json),version:89}))).toThrow(/version 90/);
  }
 });
 it('are added by commands, one Undo step each',async()=>{
  const session=createCadSession(),runner=createCommandRunner(session),body=(name:string)=>mesh.evaluate(session.state.document).bodies.find(b=>b.name===name)!;
  const rod=await runner.runAsync('thread M8 20 gap 0.1 at 40,0,0');expect(rod.output).toBe('Added Thread M8.');expect(rod.invocation).toBe('thread 8x1.25 20 gap 0.1 ends both at 40,0,0 axis 0,0,1');
  expect(body('Thread M8').bounds.max[2]).toBeCloseTo(20,3);
  const block=session.add({kind:'box',size:[20,20,10]});session.update(block,{name:'Block'});
  const before=session.state.document,count=before.roots.length;
  await runner.runAsync('thread M8x1 through 10 at 0,0,5 in Block');
  expect(session.state.document.roots).toHaveLength(count);
  const cut=body('Block').volume;expect(cut).toBeLessThan(4000-Math.PI*3.4**2*10);expect(cut).toBeGreaterThan(4000-Math.PI*4.1**2*10-20);
  session.undo();expect(session.state.document).toEqual(before);
  await runner.runAsync('coil 10 wire 2x1 turns 5 height 20 end 6 left --name Cone');expect(body('Cone').bounds.max[2]).toBeCloseTo(20.5,1);
  session.undo();expect(session.state.document).toEqual(before);
  await expect(runner.runAsync('thread M8')).rejects.toThrow(/Usage: thread/);
  await expect(runner.runAsync('coil 10 wire 2 turns 5')).rejects.toThrow(/Usage: coil/);
  await expect(runner.runAsync('thread M8 20 in Nothing')).rejects.toThrow(/Choose one existing/);
  session.dispose();
 });
 it('supports custom printable flank angles (angle: 90) on both kernels and gates at document version 111',async()=>{
  const made=both('return thread(14, 2.5, 12, {angle: 90, ends: "none"});');
  const expected=threadVolume(threadParts({diameter:14,pitch:2.5,length:12,angle:90,ends:'none'}).thread);
  expect(made.exact.volume/expected).toBeCloseTo(1,5);
  expect(Math.abs(made.mesh.volume/expected-1)).toBeLessThan(.002);
  alike(made);
  // Mating 90° printable bolt & nut with 0.2 mm clearance each do not interfere when aligned.
  const bolt='thread(14, 2.5, 15, {angle: 90, clearance: 0.2})';
  const nut='subtract(cylinder(11, 10, 72), move([0, 0, -5], thread(14, 2.5, 10, {type: "internal", angle: 90, clearance: 0.2})))';
  expect(()=>meshed(`return intersect(move([0, 0, -7.5], ${bolt}), ${nut});`)).toThrow();
  expect(meshed(`return intersect(move([0, 0, -6.7], ${bolt}), ${nut});`).volume).toBeGreaterThan(1);
  // Document version 111 gating.
  const doc=model('return thread(14, 2.5, 12, {angle: 90});'),json=serializeDocument(doc);
  expect(doc.version).toBe(111);
  expect(serializeDocument(parseDocument(json))).toBe(json);
  expect(()=>parseDocument(JSON.stringify({...JSON.parse(json),version:110}))).toThrow(/version 111/);
  // Command shorthand `printable` sets angle 90.
  const s=createCadSession(),runner=createCommandRunner(s);
  const res=await runner.runAsync('thread 14x2.5 16 gap 0.2 printable');
  expect(res.invocation).toBe('thread 14x2.5 16 gap 0.2 angle 90 ends both at 0,0,0 axis 0,0,1');
  expect(s.state.document.version).toBe(111);
  s.dispose();
 });
});
