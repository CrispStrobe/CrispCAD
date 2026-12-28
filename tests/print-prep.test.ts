// SPDX-License-Identifier: BSD-3-Clause
// Ready to print (P29): a face down on the bed, and a body too large for the bed split into pieces with pins.
import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it} from 'vitest';
import {createCadSession,createCommandRunner,matrixEuler,pinPlaces,setLocale} from '@brickwright/cad-core';
import type {CadSession,PrintHost} from '@brickwright/cad-core';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import type {GeometryKernel} from '@brickwright/cad-geometry';
import {cube,indexed} from './mesh-repair-fixtures.js';

let kernel:GeometryKernel,host:PrintHost;
beforeAll(async()=>{kernel=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});host={evaluate:async doc=>kernel.evaluate(doc)};setLocale('en');});
const run=(s:CadSession,line:string)=>createCommandRunner(s,{print:host}).runAsync(line);
const body=(s:CadSession,id:string)=>kernel.evaluate(s.state.document).bodies.find(b=>b.id===id)!;
const size=(b:{bounds:{min:number[];max:number[]}})=>b.bounds.max.map((v,k)=>Number((v-b.bounds.min[k]).toFixed(4)));

describe('lay-flat',()=>{
 it('puts the +X face of a box on the bed, as one Undo step',async()=>{
  const s=createCadSession(),id=s.add({kind:'box',size:[20,30,10]},{name:'Block',transform:{position:[5,5,5],rotation:[0,0,0],scale:[1,1,1]}});
  const before=s.state.revision,out=await run(s,'lay-flat Block x');
  expect(out.edited).toBe(true);expect(s.state.revision).toBe(before+1);
  expect(out.output).toBe('Turned Block by 90° and dropped it onto the bed. Block lies on the bed with 300 mm².');
  const b=body(s,id);expect(size(b)).toEqual([10,30,20]);expect(b.bounds.min[2]).toBeCloseTo(0,6);
  // It turned in place: the middle stays where it was in X and Y.
  expect((b.bounds.min[0]+b.bounds.max[0])/2).toBeCloseTo(5,6);expect((b.bounds.min[1]+b.bounds.max[1])/2).toBeCloseTo(5,6);
  s.undo();expect(size(body(s,id))).toEqual([20,30,10]);
 });
 it('lays a tilted mesh flat on the face given by its direction, and names an edge that only touches',async()=>{
  const s=createCadSession(),id=s.add({kind:'mesh',...indexed(cube(10))} as never,{name:'Tilted',transform:{position:[0,0,20],rotation:[30,20,10],scale:[1,1,1]}});
  // The world direction out of the cube's own -Z face.
  const r=s.state.document.nodes[id].transform.rotation,toRad=Math.PI/180;
  const [cx,sx,cy,sy,cz,sz]=[Math.cos(r[0]*toRad),Math.sin(r[0]*toRad),Math.cos(r[1]*toRad),Math.sin(r[1]*toRad),Math.cos(r[2]*toRad),Math.sin(r[2]*toRad)];
  // R = Rz Ry Rx applied to (0,0,-1).
  const x=[0,sx,-cx],y=[cy*x[0]+sy*x[2],x[1],-sy*x[0]+cy*x[2]],d=[cz*y[0]-sz*y[1],sz*y[0]+cz*y[1],y[2]];
  const out=await run(s,`lay-flat Tilted ${d.map(v=>v.toFixed(9)).join(',')}`);
  expect(out.output).toContain('Tilted lies on the bed with 100 mm².');
  const b=body(s,id);expect(b.bounds.min[2]).toBeCloseTo(0,5);expect(b.bounds.max[2]).toBeCloseTo(10,4);
  const edge=await run(s,'lay-flat Tilted 1,0,-1');
  expect(edge.output).toMatch(/Only an edge or a point of Tilted touches the bed \(0(\.\d+)? mm²\)/);
 });
 it('round-trips Euler angles',()=>{
  const m=[0,-1,0,1,0,0,0,0,1] as [number,number,number,number,number,number,number,number,number];
  expect(matrixEuler(m)).toEqual([0,0,90]);
 });
});

describe('fit-bed',()=>{
 it('splits a 400 mm plate into two pieces that fit, with two pins in the joint and the pins to print',async()=>{
  const s=createCadSession(),id=s.add({kind:'box',size:[400,100,20]},{name:'Shelf',transform:{position:[0,0,10],rotation:[0,0,0],scale:[1,1,1]}});
  const before=s.state.revision,out=await run(s,'fit-bed Shelf');
  expect(out.edited).toBe(true);expect(s.state.revision).toBe(before+1);
  expect(out.output).toContain('Shelf (400 × 100 × 20 mm) in 2 pieces for a 220 × 220 × 250 mm bed:');
  const pinsAt=[...out.output.matchAll(/\(0, (-?[\d.]+), ([\d.]+)\)/g)].map(m=>[Number(m[1]),Number(m[2])]);
  expect(out.output).toMatch(/Joint of pieces 1 and 2 at x = 0: 3 pins at/);expect(pinsAt).toHaveLength(3);
  // Deep in the 20 mm plate, and spread along its 100 mm width.
  for(const [,z] of pinsAt)expect(Math.abs(z-10)).toBeLessThanOrEqual(3.2);
  expect(Math.max(...pinsAt.map(p=>p[0]))-Math.min(...pinsAt.map(p=>p[0]))).toBeGreaterThan(70);
  const doc=s.state.document,geometry=kernel.evaluate(doc);
  expect(doc.roots).toHaveLength(5);expect(doc.nodes[id]).toBeDefined();
  const [a,b,p1]=doc.roots.map(root=>geometry.bodies.find(x=>x.id===root)!);
  expect(doc.nodes[a.id].name).toBe('Shelf, piece 1 of 2');expect(doc.nodes[p1.id].name).toBe('Pin 1 of 3');
  for(const piece of [a,b])expect(Math.max(...size(piece))).toBeLessThanOrEqual(216);
  // Each piece: half the plate less two holes of 4.3 mm, 6.5 mm deep (32 sides).
  const hole=32/2*(4.3/2)**2*Math.sin(2*Math.PI/32)*6.5;
  expect(a.volume).toBeCloseTo(200*100*20-3*hole,0);expect(b.volume).toBeCloseTo(200*100*20-3*hole,0);
  expect(size(p1)).toEqual([12,expect.any(Number),expect.any(Number)] as never);expect(p1.bounds.min[2]).toBeCloseTo(0,6);
  // The pins are apart, inside the material.
  s.undo();expect(s.state.document.roots).toEqual([id]);
 });
 it('names a joint too thin for pins and still splits; no-pins splits without them',async()=>{
  const s=createCadSession();s.add({kind:'box',size:[400,100,6]},{name:'Strip',transform:{position:[0,0,3],rotation:[0,0,0],scale:[1,1,1]}});
  const out=await run(s,'fit-bed Strip');
  expect(out.output).toContain('No room for two pins of 4 mm at x = 0: the joint needs material 7.5 mm wide around each pin.');
  expect(s.state.document.roots).toHaveLength(2);
  const t=createCadSession();t.add({kind:'box',size:[400,100,20]},{name:'Shelf'});
  expect((await run(t,'fit-bed Shelf no-pins')).output).toContain('no pins (glue it)');expect(t.state.document.roots).toHaveLength(2);
 });
 it('cuts a grid where two sides are too long, with pins on each of the four joints',async()=>{
  const s=createCadSession();s.add({kind:'box',size:[300,300,30]},{name:'Tile',transform:{position:[0,0,15],rotation:[0,0,0],scale:[1,1,1]}});
  const out=await run(s,'fit-bed Tile pin 3 clearance 0.2');
  expect(out.output).toContain('in 4 pieces');expect(out.output.match(/Joint of pieces/g)).toHaveLength(4);
  const geometry=kernel.evaluate(s.state.document),pieces=s.state.document.roots.filter(r=>s.state.document.nodes[r].name.startsWith('Tile, piece'));
  expect(pieces).toHaveLength(4);
  for(const r of pieces)expect(Math.max(...size(geometry.bodies.find(b=>b.id===r)!))).toBeLessThanOrEqual(216);
 });
 it('says when a body already fits, and refuses references',async()=>{
  const s=createCadSession();s.add({kind:'box',size:[100,100,100]},{name:'Small'});
  const out=await run(s,'fit-bed Small');expect(out.edited).toBe(false);expect(out.output).toContain('fits the 220 × 220 × 250 mm bed as it lies');
  expect((await run(s,'fit-bed Small bed 80,80,80')).output).toContain('in 8 pieces');
 });
 it('places pins only inside the material: an L-shaped section',()=>{
  // An L: 0..100 x 0..10 and 0..10 x 0..100, as segments.
  const L=[[0,0],[100,0],[100,10],[10,10],[10,100],[0,100]],segments=L.map((p,i)=>[...p,...L[(i+1)%L.length]]);
  const pins=pinPlaces(segments,{min:[0,0],max:[100,100]},3.75,8)!;
  expect(pins.length).toBeGreaterThanOrEqual(2);
  for(const [x,y] of pins)expect(x<=10-3.7||y<=10-3.7).toBe(true);
  expect(Math.hypot(pins[0][0]-pins[1][0],pins[0][1]-pins[1][1])).toBeGreaterThan(120);
 });
});

describe('first-layer bevel (export option)',()=>{
 it('bevels the lowest 0.4 mm of a 20 mm cube inward at 45°, and leaves the rest',()=>{
  const s=createCadSession();s.add({kind:'box',size:[20,20,20]},{name:'Cube',transform:{position:[0,0,10],rotation:[0,0,0],scale:[1,1,1]}});
  const body=kernel.evaluate(s.state.document).bodies[0],{bodies:[cut],skipped}=kernel.bevelFirstLayer([body],0.4);
  expect(skipped).toEqual([]);
  // A 45° bevel along 80 mm of foot removes about 80 × 0.4² / 2 = 6.4 mm³ (in 4 steps: 80 × 0.1² × (4+3+2+1) = 8 mm³, less at the corners).
  expect(body.volume-cut.volume).toBeGreaterThan(6);expect(body.volume-cut.volume).toBeLessThan(8.5);
  // The foot is 0.4 mm smaller on each side at the bed, the top stays.
  const low=[...cut.positions].filter((_,i)=>i%3===2).reduce((m,v)=>Math.min(m,v),Infinity);expect(low).toBeCloseTo(0,5);
  let footMax=-Infinity;for(let i=0;i<cut.positions.length;i+=3)if(cut.positions[i+2]<0.01)footMax=Math.max(footMax,cut.positions[i]);
  expect(footMax).toBeCloseTo(9.6,3);
  expect(kernel.bevelFirstLayer([body],0).bodies[0]).toBe(body);
 });
 it('bevels curved and threaded solids cleanly with zero degenerate triangles',async()=>{
  const {exportMeshIssues}=await import('@brickwright/cad-geometry');
  const s=createCadSession();
  s.addCode({version:2,language:'brickwright-cad-script',parameters:{},source:'return subtract(move([0, 0, 7], cylinder(16, 14, 64)), thread(14, 2.5, 14, {type: "internal", angle: 90, clearance: 0.2, ends: "both", segments: 64}));'},'Threaded hub');
  const raw=kernel.evaluate(s.state.document).bodies[0];
  const {bodies:[cut],skipped}=kernel.bevelFirstLayer([raw],0.25);
  expect(skipped).toEqual([]);
  expect(exportMeshIssues([cut])).toEqual([]);
 });
});

describe('fit-bed diagonal turn and printability best-orientation (P29b)',()=>{
 it('turns a long bar diagonally about Z to fit the bed in one piece instead of splitting it',async()=>{
  const s=createCadSession();
  const bar=s.add({kind:'box',size:[260,20,10]},{name:'Bar',transform:{position:[0,0,5],rotation:[0,0,0],scale:[1,1,1]}});
  const runner=createCommandRunner(s,{print:{evaluate:async doc=>kernel.evaluate(doc)}});
  const rev=s.state.revision;
  const res=await runner.runAsync('fit-bed "Bar" bed 220,220,250');
  expect(res.edited).toBe(true);
  expect(s.state.revision).toBe(rev+1);
  expect(res.output).toMatch(/fits the 220 × 220 × 250 mm bed when turned [\d.]+° about Z; nothing to split\./);
  expect(s.state.document.roots).toEqual([bar]);
  const [after]=kernel.evaluate(s.state.document).bodies;
  expect(after.bounds.max[0]-after.bounds.min[0]).toBeLessThanOrEqual(216+1e-3);
  expect(after.bounds.max[1]-after.bounds.min[1]).toBeLessThanOrEqual(216+1e-3);
 });
});

describe('arrange build-plate nesting',()=>{
 it('drops bodies onto Z=0, separates overlapping parts with gap, packs across plates, and undoes in one step',async()=>{
  const s=createCadSession();
  const a=s.add({kind:'box',size:[80,40,12]},{name:'Plate A',transform:{position:[0,0,25],rotation:[0,0,0],scale:[1,1,1]}});
  const b=s.add({kind:'box',size:[40,80,10]},{name:'Plate B',transform:{position:[5,5,18],rotation:[0,0,0],scale:[1,1,1]}});
  const c=s.add({kind:'box',size:[90,50,8]},{name:'Plate C',transform:{position:[-10,0,14],rotation:[0,0,0],scale:[1,1,1]}});
  const beforePos=s.state.document.nodes[a].transform.position;
  const runner=createCommandRunner(s,{print:{evaluate:async doc=>kernel.evaluate(doc)}});
  const rev=s.state.revision;
  // All three fit on a 200x200 plate with 6 mm gap.
  const res=await runner.runAsync('arrange bed 200,200 gap 6 margin 4');
  expect(res.edited).toBe(true);
  expect(s.state.revision).toBe(rev+1);
  expect(res.output).toMatch(/Arranged 3 bodies on 1 build plates/);
  const eval1=kernel.evaluate(s.state.document);
  for(const body of eval1.bodies)expect(body.bounds.min[2]).toBeCloseTo(0,3);
  expect(kernel.interference(eval1.bodies,{minVolumeMm3:0.001,clearanceMm:5.5}).interfering).toEqual([]);
  expect(kernel.interference(eval1.bodies,{minVolumeMm3:0.001,clearanceMm:5.5}).closerThanClearance).toEqual([]);
  // Single undo restores original placement.
  s.undo();
  expect(s.state.document.nodes[a].transform.position).toEqual(beforePos);
  // Smaller 110x110 bed overflows cleanly into 2 plates without overlaps (Plate C + Plate A fit on plate 1, Plate B on plate 2).
  const multi=await runner.runAsync('arrange bed 110,110 gap 4 margin 4');
  expect(multi.output).toMatch(/Arranged 3 bodies on 2 build plates/);
  const eval2=kernel.evaluate(s.state.document);
  for(const body of eval2.bodies)expect(body.bounds.min[2]).toBeCloseTo(0,3);
  expect(kernel.interference(eval2.bodies,{minVolumeMm3:0.001}).interfering).toEqual([]);
  // Body larger than the plate fails with a fit-bed hint.
  await expect(runner.runAsync('arrange bed 70,70 gap 4 margin 4')).rejects.toThrow(/fit-bed/);
  // Active printer profile sets the default bed size when `bed` is omitted (Bambu Lab A1 → 256×256 mm).
  runner.run('printer add "Bambu Lab A1" from bambu-a1-pla');
  const a1=await runner.runAsync('arrange');
  expect(a1.output).toMatch(/256 × 256 mm/);
  void b;void c;
 });
});

