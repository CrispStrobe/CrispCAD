// SPDX-License-Identifier: BSD-3-Clause
// Sweeps along paths with corners at arcs: cut at the mitre plane, the same on both kernels and in exported polyhedra.
import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it} from 'vitest';
import {compileCode,createCadSession,createCommandRunner,exportOpenSCAD,importOpenSCAD,sweepLayout,sweepSections} from '@brickwright/cad-core';
import {createExactBackend} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createGeometryKernel} from '@brickwright/cad-geometry';

type Mesh=Awaited<ReturnType<typeof createGeometryKernel>>;
let exact:ExactBackend,mesh:Mesh;
beforeAll(async()=>{mesh=await createGeometryKernel({wasmBinary:readFileSync('node_modules/manifold-3d/manifold.wasm')});exact=await createExactBackend({},mesh);},120_000);
const program=(source:string)=>({version:2 as const,language:'brickwright-cad-script' as const,parameters:{},source});
const documentOf=(source:string)=>{const session=createCadSession();try{session.addCode(program(source));return session.state.document;}finally{session.dispose();}};
const meshVolume=(source:string)=>mesh.evaluate(documentOf(source)).bodies[0].volume;
const layoutOf=(path:string)=>sweepLayout((compileCode(program(`return sweep(circle2d(1, 16), ${path});`)).shape as {sweep:Parameters<typeof sweepLayout>[0]}).sweep);
const PIPE='subtract2d(circle2d(2, 64), circle2d(1.4, 64))',ROUND='circle2d(2, 64)',FLAT='rectangle2d(4, 2, true)';
/** Three arcs of 30 mm chord and 6 mm rise in a row. */
const WAVE='[[0,0,0],arc([15,6,0],[30,0,0]),arc([45,6,0],[60,0,0]),arc([75,6,0],[90,0,0])]';
/** A straight line closed by a half circle: each mitre plane also touches the arc at its far point. */
const D='[[0,0,0],[30,0,0],arc([15,15,0],[0,0,0])]';
/** Volume along the wave by integration over the profile: `width(a)` is how wide it is at `a` from the path, outwards from the arc's centre. */
function waveVolume(width:(a:number)=>number,half:number):number{
 const r=21.75,end=Math.asin(15/r),steps=20000;let sum=0;
 // One end of one arc: outside, it stops early at the plane; inside, it runs on straight.
 const reach=(a:number)=>a>0?(r+a)*Math.asin(15/(r+a)):(r+a)*end-a*Math.tan(end);
 for(let i=0;i<steps;i++){const a=half*(2*(i+.5)/steps-1);sum+=width(a)*(4*reach(a)+2*(r+a)*end)*2*half/steps;}
 return sum;
}
const disc=(radius:number)=>waveVolume(a=>2*Math.sqrt(radius*radius-a*a),radius);
/** Both kernels agree, and the exact one makes one solid of true surfaces. */
function agrees(source:string,near=.003){
 const doc=documentOf(source),body=exact.measure(doc).bodies[0],flat=mesh.evaluate(doc).bodies[0];
 expect(Math.abs(flat.volume/body.volume-1),source).toBeLessThan(near);
 for(const side of ['min','max'] as const)for(const axis of [0,1,2])expect(Math.abs(body.bounds[side][axis]-flat.bounds[side][axis]),source).toBeLessThan(.02);
 return body.volume;
}

describe('sweeps with corners at arcs',{timeout:300_000},()=>{
 it('splits the path into sections and leaves paths without such corners as they were',()=>{
  const wave=layoutOf(WAVE);expect(wave.breaks).toHaveLength(2);expect(sweepSections(wave).map(s=>[!!s.begin,!!s.end])).toEqual([[false,true],[true,true],[true,false]]);
  const mitred=layoutOf('[[0,0,0],[30,0,0],[30,30,0]]');expect(mitred.breaks).toEqual([]);expect(sweepSections(mitred)).toHaveLength(1);
  // Where a straight line meets the arc its own end is mitred, so only the arc is cut.
  const ring=layoutOf(D);expect(ring.closed).toBe(true);expect(sweepSections(ring).map(s=>[!!s.begin,!!s.end])).toEqual([[false,false],[true,true]]);
  // A ring that starts midway along its line: the last section runs on into the first.
  const midway=layoutOf('[[10,0,0],[30,0,0],arc([15,15,0],[0,0,0]),[10,0,0]]');expect(sweepSections(midway).map(s=>s.stations.length).reduce((a,b)=>a+b)).toBe(midway.stations.length);expect(sweepSections(midway)).toHaveLength(2);
 });
 it('has the volume found by integration',()=>{
  expect(exact.measure(documentOf(`return sweep(${FLAT}, ${WAVE});`)).bodies[0].volume/waveVolume(()=>2,2)).toBeCloseTo(1,5);
  expect(exact.measure(documentOf(`return sweep(${PIPE}, ${WAVE});`)).bodies[0].volume/(disc(2)-disc(1.4))).toBeCloseTo(1,5);
 });
 it('takes a line into an arc and an arc into a line',()=>{
  const q=20*Math.SQRT1_2;
  agrees(`return sweep(${PIPE}, [[0,0,0],[30,0,0],arc([${50-q},${q},0],[50,20,0])]);`);
  agrees(`return sweep(${FLAT}, [[0,0,0],arc([15,15,0],[30,0,0]),[60,0,0]]);`);
 });
 it('closes a D, which crosses its own mitre planes again',()=>{
  const at=agrees(`return sweep(${FLAT}, ${D});`);agrees(`return sweep(${ROUND}, ${D});`);
  expect(agrees(`return sweep(${FLAT}, [[10,0,0],[30,0,0],arc([15,15,0],[0,0,0]),[10,0,0]]);`)/at).toBeCloseTo(1,5);
 });
 it('closes a ring with a single corner, wherever it starts',()=>{
  const drop=['[20,0,0]','arc([30,10,0],[20,20,0])','arc([5.857864376,14.142135624,0],[0,0,0])'],length=20+10*Math.PI+10*Math.PI;
  const from=[`[[0,0,0],${drop.join(',')}]`,`[[10,0,0],${drop.join(',')},[10,0,0]]`];expect(sweepSections(layoutOf(from[0]))).toHaveLength(2);
  for(const profile of [FLAT,ROUND]){const [a,b]=from.map(path=>agrees(`return sweep(${profile}, ${path});`));expect(a/b).toBeCloseTo(1,5);expect(Math.abs(a/((profile===FLAT?8:4*Math.PI)*length)-1)).toBeLessThan(.02);}
 });
 it('goes round a corner between arcs in two planes, as over the edge of a box',()=>{
  const path='[[-20,0,0],arc([-10,6,0],[0,0,0]),arc([0,-6,-10],[0,0,-20])]';agrees(`return sweep(${FLAT}, ${path});`);agrees(`return sweep(${ROUND}, ${path});`);
 });
 it('goes round the line where a ball meets the corner of a box: three arcs in three planes',()=>{
  const h=10*Math.SQRT1_2,ring=`[[10,0,0],arc([${h},${h},0],[0,10,0]),arc([0,${h},${h}],[0,0,10]),arc([${h},0,${h}],[10,0,0])]`;
  const body=agrees(`return sweep(circle2d(1, 48), ${ring});`,.005),pipe=agrees(`return sweep(subtract2d(circle2d(1, 48), circle2d(0.6, 48)), ${ring});`,.005),hole=agrees(`return sweep(circle2d(0.6, 48), ${ring});`,.005);
  expect((body-hole)/pipe).toBeCloseTo(1,5);
 });
 it('takes an arc that bulges a few micrometres past its end: the box is measured as finely as it is judged',()=>{
  // Radius 13.67 about (30 1/3, 13 2/3): the outside of the pipe reaches x = 46.0041, its straight end x = 46.
  for(const radius of [1,2,3]){
   const doc=documentOf(`return sweep(circle2d(${radius}, 64), [[0,0,0],[30,0,0],arc([40,4,0],[44,14,0]),[44,40,0]]);`),body=exact.measure(doc).bodies[0],arc=Math.hypot(1/3,41/3);
   expect(body.volume/(Math.PI*radius**2*(56+arc*2*Math.asin(Math.hypot(14,14)/2/arc)))).toBeCloseTo(1,4);
   expect(Math.abs(body.bounds.max[0]-(30+1/3+arc+radius))).toBeLessThan(.01);
  }
 });
 it('refuses a corner where the profile does not fit the arc',()=>{
  // The half circle is as wide as the profile: its inside ends before the mitre plane.
  expect(()=>meshVolume('return sweep(circle2d(4, 32), [[0,0,0],[30,0,0],arc([33,3,0],[30,6,0])]);')).toThrow(/run through itself/);
  expect(()=>compileCode(program(`return sweep(${ROUND}, ${WAVE}, {twist: 20});`))).toThrow(/without corners/);
 });
 it('exports the same solid to OpenSCAD',()=>{
  const source=`return sweep(rectangle2d(4, 2, true), ${WAVE}, {segments: 32});`,back=createCadSession();
  try{back.addCode(importOpenSCAD(exportOpenSCAD(program(source))));expect(mesh.evaluate(back.state.document).bodies[0].volume/meshVolume(source)).toBeCloseTo(1,4);}finally{back.dispose();}
 });
 it('makes a pipe along a drawn line with such a corner',async()=>{
  const session=createCadSession();
  try{
   session.addSketch({kind:'path',id:'rail',points:[[0,0],[30,0],[60,0]],bulges:[0,.4,0]},{name:'Rail',plane:'XZ'});
   await createCommandRunner(session).runAsync('pipe Rail 4 --name Tube');
   const doc=session.state.document;expect(Math.abs(mesh.evaluate(doc).bodies[0].volume/exact.measure(doc).bodies[0].volume-1)).toBeLessThan(.004);
  }finally{session.dispose();}
 });
});
