// SPDX-License-Identifier: BSD-3-Clause
// The quick previews and arrow places of the modelling tools (packages/editor/src/tool-preview.ts) on
// edges and faces the exact kernel lists.
import {beforeAll,describe,expect,it} from 'vitest';
import {createInThreadExactHost} from '@brickwright/cad-exact';
import {createEditorSession} from '@brickwright/cad-editor';
import {readBodyParts} from '../packages/editor/dist/body-parts.js';
import type {BodyParts} from '../packages/editor/dist/body-parts.js';
import {createDraftPreview,createEdgeFrames,createHollowPreview,edgeSpot,edgeTreatmentPreview,firstSize,rimSpots,roundStep,stickingFaces} from '../packages/editor/dist/tool-preview.js';

const host=createInThreadExactHost();let box:BodyParts,step:BodyParts,rod:BodyParts;
const points=(flat:readonly number[])=>Array.from({length:flat.length/3},(_,i)=>flat.slice(3*i,3*i+3));
beforeAll(async()=>{
 const one=createEditorSession(),id=one.add({kind:'box',size:[20,30,10]},{name:'Box'});box=await readBodyParts(host,one.state.document,id);
 const two=createEditorSession(),a=two.add({kind:'box',size:[40,40,10]},{name:'A'}),b=two.add({kind:'box',size:[10,10,30]},{name:'B'});two.combine('union',[a,b]);step=await readBodyParts(host,two.state.document,two.state.document.roots[0]);
 const three=createEditorSession(),c=three.add({kind:'cylinder',radius:8,height:20,segments:64},{name:'Rod'});rod=await readBodyParts(host,three.state.document,c);
},120_000);
const top=(parts:BodyParts)=>parts.faces.findIndex(face=>face.normal[2]>.99);

describe('tool previews',()=>{
 it('rounds a square edge with an arc that touches both faces',()=>{
  const index=box.edges.findIndex(edge=>edge.points.every(p=>Math.abs(p[0]-10)<1e-6&&Math.abs(p[2]-5)<1e-6)),frames=createEdgeFrames(box)(index)!;
  const spot=edgeSpot(frames);
  expect(spot.direction[0]).toBeCloseTo(-Math.SQRT1_2,6);expect(spot.direction[2]).toBeCloseTo(-Math.SQRT1_2,6);
  const strip=edgeTreatmentPreview(frames,'round',3)!;
  // Every point lies 3 mm from the axis at x = 7, z = 2; the ends touch the side and the top.
  for(const [x,,z] of points(strip.positions))expect(Math.hypot(x-7,z-2)).toBeCloseTo(3,5);
  const along=strip.lines.map(line=>line[0].map(v=>Math.round(v*1e4)/1e4));
  expect(along.some(([x,,z])=>x===7&&z===5)).toBe(true);expect(along.some(([x,,z])=>x===10&&z===2)).toBe(true);
  const bevel=edgeTreatmentPreview(frames,'bevel',3)!;
  for(const [x,,z] of points(bevel.positions))expect([[7,5],[10,2]].some(([a,b])=>Math.abs(x-a)<1e-4&&Math.abs(z-b)<1e-4)).toBe(true);
 });
 it('fills an inner corner on the open side',()=>{
  const frames=createEdgeFrames(step),inner=step.edges.map((edge,i)=>({edge,i})).filter(({edge})=>edge.points.every(p=>Math.abs(p[2]-5)<1e-6&&Math.abs(p[0])<5.01&&Math.abs(p[1])<5.01));
  expect(inner).toHaveLength(4);
  for(const {i} of inner)expect(edgeSpot(frames(i)!).direction[2]).toBeGreaterThan(.6);
 });
 it('follows a round edge',()=>{
  const index=rod.edges.findIndex(edge=>edge.curve==='circle'&&edge.reference&&edge.points[0][2]>5),strip=edgeTreatmentPreview(createEdgeFrames(rod)(index)!,'bevel',2)!;
  const radii=points(strip.positions).map(([x,y,z])=>[Math.hypot(x,y),z]);
  for(const [r,z] of radii)expect(Math.abs(z-10)<.02&&Math.abs(r-6)<.15||Math.abs(z-8)<.02&&Math.abs(r-8)<.15).toBe(true);
 });
 it('offsets the walls of a hollow body inwards and leaves the open face out',()=>{
  const open=new Set([top(box)]),inner=points(createHollowPreview(box,open)!(2).positions).slice(8);
  expect(inner).toHaveLength(8);
  for(const [x,y,z] of inner){expect(Math.abs(x)).toBeCloseTo(8,2);expect(Math.abs(y)).toBeCloseTo(13,2);expect(Math.abs(z-5)<.01||Math.abs(z+3)<.01).toBe(true);}
  const spots=rimSpots(box,open,createEdgeFrames(box));
  expect(spots).toHaveLength(4);
  for(const {at,direction} of spots){expect(at[2]).toBeCloseTo(5,6);expect(at[0]*direction[0]+at[1]*direction[1]).toBeLessThan(0);expect(direction[2]).toBeCloseTo(0,6);}
 });
 it('tilts faces about the plane that keeps its size, and knows which still stick in a mould',()=>{
  const plane={origin:[0,0,-5] as [number,number,number],along:[0,0,1] as [number,number,number]},sides=stickingFaces(box,plane);
  expect(sides.map(i=>Math.abs(box.faces[i].normal[2])<1e-9)).toEqual([true,true,true,true]);
  const draft=createDraftPreview(box,new Set(sides),plane)!,inset=10*Math.tan(5*Math.PI/180);
  for(const [x,y,z] of points(draft.at(5).positions)){
   const at=z>0?inset:0;expect(Math.min(Math.abs(Math.abs(x)-(10-at)),Math.abs(Math.abs(y)-(15-at)))).toBeLessThan(1e-4);
  }
  expect(draft.spots).toHaveLength(4);
  // The arrow sits at the far side and pulls inwards; 10 mm up, 1 mm is about 5.7 degrees.
  for(const {at,direction,perMm} of draft.spots){expect(at[2]).toBeCloseTo(5,5);expect(at[0]*direction[0]+at[1]*direction[1]).toBeLessThan(0);expect(perMm).toBeCloseTo(5.73,2);}
  expect(stickingFaces(rod,{origin:[0,0,-10],along:[0,0,1]})).toHaveLength(1);
 });
 it('starts with and steps in round numbers',()=>{
  expect(firstSize(box)).toBe(1);expect(roundStep(.037)).toBe(.1);expect(roundStep(.3)).toBe(.5);expect(roundStep(.7)).toBe(1);expect(roundStep(12)).toBe(20);expect(roundStep(.003,.01)).toBe(.01);
 });
});
