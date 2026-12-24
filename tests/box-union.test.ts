// SPDX-License-Identifier: BSD-3-Clause
// The surface of many boxes in one body, drawn at once.
import {beforeAll,describe,expect,it} from 'vitest';
import {numberedMeshes} from '@brickwright/cad-core';
import type {CadDocument} from '@brickwright/cad-core';
import {createExactBackend,lowerDocumentNode} from '@brickwright/cad-exact';
import type {ExactBackend} from '@brickwright/cad-exact';
import {createSmlibKernel} from '@crispcad/exact-kernel';
import type {ExactKernel} from '@crispcad/exact-kernel';
import {createGeometryKernel} from '@brickwright/cad-geometry';
import {joinBoxes,joinedBoxes} from '../packages/exact/src/box-union.js';
import {constructionDocument} from '../packages/editor/src/advanced-shapes.js';

const box=(x0:number,x1:number,y0:number,y1:number,z0:number,z1:number)=>({lo:[x0,y0,z0],hi:[x1,y1,z1]});
const LONG='https://example.com/a/rather/long/address/for/a/large/code?x=1';
let k:ExactKernel,exact:ExactBackend,mesh:Awaited<ReturnType<typeof createGeometryKernel>>;
beforeAll(async()=>{k=await createSmlibKernel();exact=await createExactBackend();mesh=await createGeometryKernel();},120_000);

describe('the surface of joined boxes',()=>{
 it('of one box is its six sides, facing outwards',()=>{
  const {points,faces,volume}=joinBoxes([box(0,2,0,3,0,4)])!;expect(points).toHaveLength(8);expect(volume).toBe(24);expect(faces.map(f=>f.side).sort()).toEqual([0,1,2,3,4,5]);
  let inside=0;for(const {outer} of faces){const [a,b,c]=outer.slice(0,3).map(i=>points[i]);const n=[(b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]),(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]),(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])];inside+=(a[0]*n[0]+a[1]*n[1]+a[2]*n[2])/3;}
  expect(inside).toBeCloseTo(24,9);
 });
 it('makes one face of sides in one plane, and holes where boxes leave them',()=>{
  expect(joinBoxes([box(0,1,0,1,0,1),box(1,2,0,1,0,1),box(.5,1.5,0,1,0,1)])!.faces).toHaveLength(6);
  const frame=joinBoxes([box(0,3,0,1,0,1),box(0,3,2,3,0,1),box(0,1,0,3,0,1),box(2,3,0,3,0,1)])!;expect(frame.faces).toHaveLength(10);expect(frame.faces.filter(f=>f.holes.length===1).map(f=>f.side).sort()).toEqual([4,5]);expect(frame.volume).toBe(8);
  const step=joinBoxes([box(0,4,0,4,0,1),box(1,2,1,2,.5,2)])!;expect(step.faces).toHaveLength(11);expect(step.volume).toBe(17);expect(step.faces.find(f=>f.holes.length)).toMatchObject({side:5,box:0});
 });
 it('has a corner in the middle of a straight side where a box beside it ends',()=>{
  const {faces,points}=joinBoxes([box(0,4,0,2,0,1),box(2,4,-1,0,0,3)])!,top=faces.find(f=>f.side===5&&f.box===0)!;
  expect(top.outer.map(i=>points[i]).sort()).toEqual([[0,0,1],[0,2,1],[2,0,1],[4,0,1],[4,2,1]]);
 });
 it('is none where boxes touch along an edge only',()=>{expect(joinBoxes([box(0,1,0,1,0,1),box(1,2,1,2,0,1)])).toBeUndefined();expect(joinBoxes([box(0,1,0,1,0,1),box(1,2,0,1,1,2)])).toBeUndefined();});
 it('agrees with the kernel on boxes thrown together at random',()=>{
  let seed=7;const next=(n:number)=>{seed=seed*16807%2147483647;return seed%n;};let made=0;
  for(let round=0;round<12;round++){
   // Sides on halves and thirds, so that some lie in one plane.
   const boxes=Array.from({length:9},(_,i)=>{const lo=[next(12)/3,next(12)/3,next(6)/2],hi=lo.map(v=>v+.5+next(8)/2);return {id:`b${i}`,lo,hi};}),whole=joinedBoxes(k,boxes,false);if(!whole)continue;made++;
   let one:ReturnType<ExactKernel['union']>;try{one=k.union(...boxes.map(({lo,hi})=>k.translate(k.box([hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2]]),[(hi[0]+lo[0])/2,(hi[1]+lo[1])/2,(hi[2]+lo[2])/2])) as [never]);}catch{continue;}
   expect(k.volume(whole)/k.volume(one)).toBeCloseTo(1,9);expect(k.topology(whole).faces.length).toBe(k.topology(one).faces.length);
  }
  expect(made).toBeGreaterThan(5);
 },60_000);
});
describe('a large QR code',()=>{
 it('becomes exact without joining its 291 boxes one by one, each face with a name of its own',()=>{
  const doc=constructionDocument('qr','Code','#888888',LONG),id=doc.roots[0],before=process.cpuUsage().user,solid=lowerDocumentNode(k,doc,id,{named:true}),cost=(process.cpuUsage().user-before)/1e6;
  const {faces}=k.topology(solid);expect(faces).toHaveLength(808);expect(new Set(faces.map(f=>f.name)).size).toBe(808);expect(faces.every(f=>/^[^:]+:gp[0-5]\.6(~|$)/.test(f.name!))).toBe(true);
  expect(k.volume(solid)/mesh.evaluate(doc).bodies[0].volume).toBeCloseTo(1,4);expect(cost).toBeLessThan(8);
  // The same names in another evaluation.
  expect(k.topology(lowerDocumentNode(k,structuredClone(doc),id,{named:true})).faces.map(f=>f.name).sort()).toEqual(faces.map(f=>f.name).sort());
 },90_000);
 it('is joined as before where something counts the faces of a box',()=>{
  const doc=constructionDocument('qr','Code','#888888','HI'),plate=Object.values(doc.nodes).find(n=>n.kind==='mesh')!,counted={...doc,metadata:{note:`${plate.id}:f4`}} as unknown as CadDocument;
  expect(numberedMeshes(counted).has(plate.id)).toBe(true);const names=k.topology(lowerDocumentNode(k,counted,doc.roots[0],{named:true})).faces.map(f=>f.name!);
  expect(names).toContain(`${plate.id}:f4`);expect(names.some(n=>n.includes(':gp'))).toBe(false);
  expect(exact.measure(counted,doc.roots).bodies[0].volume).toBeCloseTo(exact.measure(doc,doc.roots).bodies[0].volume,4);
 },90_000);
});
