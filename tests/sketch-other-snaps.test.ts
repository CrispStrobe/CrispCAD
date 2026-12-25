// SPDX-License-Identifier: BSD-3-Clause
// Edges of other bodies as places to draw to: their corners, middles and centres, and the edges themselves.
import {describe,expect,it} from 'vitest';
import {SketchDraft,curvesOfProjected,emptyDrawing,inferPlace,snapsOfOther} from '@brickwright/cad-core';
import type {SketchPoint} from '@brickwright/cad-core';

const words={corner:'corner',middle:'middle',centre:'centre'};
const ring=(cx:number,cy:number,rx:number,ry=rx,n=48)=>Array.from({length:n+1},(_,i):SketchPoint=>[cx+rx*Math.cos(2*Math.PI*(i%n)/n),cy+ry*Math.sin(2*Math.PI*(i%n)/n)]);
const arc=(cx:number,cy:number,r:number,from:number,to:number,n=16)=>Array.from({length:n+1},(_,i):SketchPoint=>{const a=from+(to-from)*i/n;return [cx+r*Math.cos(a),cy+r*Math.sin(a)];});
const of=(...edges:SketchPoint[][])=>snapsOfOther(edges.map(e=>curvesOfProjected(e)),words);
const places=(found:ReturnType<typeof of>,label:string)=>found.targets.filter(t=>t.label===label).map(t=>t.at.map(v=>Math.round(v*1e4)/1e4+0)).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
const square:SketchPoint[][]=[[[0,0],[10,0]],[[10,0],[10,10]],[[10,10],[0,10]],[[0,10],[0,0]]];

describe('edges of other bodies to snap to',()=>{
 it('gives each corner of a square once, and the middles of its sides',()=>{
  const found=of(...square);
  expect(places(found,'corner')).toEqual([[0,0],[0,10],[10,0],[10,10]]);expect(places(found,'middle')).toEqual([[0,5],[5,0],[5,10],[10,5]]);expect(places(found,'centre')).toEqual([]);
  expect(found.curves).toHaveLength(4);expect(new Set(found.curves.map(c=>c.id)).size).toBe(4);
 });
 it('gives the centre of a circle and of an arc, and the middle of the arc on it',()=>{
  expect(places(of(ring(3,4,5)),'centre')).toEqual([[3,4]]);expect(of(ring(3,4,5)).targets).toHaveLength(1);
  const quarter=of(arc(1,2,4,0,Math.PI/2));expect(places(quarter,'centre')).toEqual([[1,2]]);expect(places(quarter,'corner')).toEqual([[1,6],[5,2]]);
  const [middle]=places(quarter,'middle');expect(Math.hypot(middle[0]-1,middle[1]-2)).toBeCloseTo(4,3);
 });
 it('does not take the pieces of a circle seen at a slant for corners',()=>{const slanted=of(ring(0,0,10,4));expect(slanted.targets).toEqual([]);expect(slanted.curves.length).toBeGreaterThan(8);});
 it('leads the pointer to corners first, then onto the edge, and ties nothing to the body',()=>{
  const draft=new SketchDraft(emptyDrawing('s')),{targets,points,curves}=of(...square),to=(x:number,y:number,off=false)=>inferPlace(draft,[x,y],{tolerance:.5,step:.1,targets,beside:{points,curves},off});
  expect(to(9.7,10.2)).toMatchObject({at:[10,10],label:'corner'});expect(to(5.2,.3)).toMatchObject({at:[5,0],label:'middle'});
  const on=to(10.3,2.63);expect(on.at[0]).toBeCloseTo(10,9);expect(on.at[1]).toBeCloseTo(2.63,9);expect(on.on).toBeUndefined();expect(on.point).toBeUndefined();
  expect(to(9.7,10.2,true).at).toEqual([9.7,10.2]);
 });
});
