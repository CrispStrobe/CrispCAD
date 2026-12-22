// SPDX-License-Identifier: BSD-3-Clause
// Where the pointer lands while drawing (sketch-infer.ts), and the rules that come of it.
import {describe,expect,it} from 'vitest';
import {SketchDraft,bulgeAlong,bulgeThrough,curvesOfPolylines,drawnCircleOf,drawnWayOut,emptyDrawing,inferPlace,placePoint} from '@brickwright/cad-core';
import type {SketchPoint} from '@brickwright/cad-core';

const start=()=>new SketchDraft(emptyDrawing('d')),how={tolerance:1,step:.5};
describe('where the pointer lands',()=>{
 it('meets points, middles, lines and crossings',()=>{
  const d=start(),a=d.point([0,0]),b=d.point([20,0]),l=d.line(a,b),m=d.line(d.point([5,-7]),d.point([5,17]));
  expect(inferPlace(d,[.4,.5],how)).toMatchObject({at:[0,0],point:a});expect(inferPlace(d,[10.3,.4],how)).toMatchObject({at:[10,0],middle:l});
  expect(inferPlace(d,[14.2,.4],how)).toMatchObject({on:[l]});const x=inferPlace(d,[5.3,.4],how);expect(x.at).toEqual([5,0]);expect(new Set(x.on)).toEqual(new Set([l,m]));
  const id=placePoint(d,inferPlace(d,[14.2,.4],how));expect(d.rules).toEqual([expect.objectContaining({kind:'on',point:id,curve:l})]);
 });
 it('runs level, upright, square and beside, with round lengths',()=>{
  const d=start(),a=d.point([0,0]),b=d.point([10,5]),l=d.line(a,b);
  expect(inferPlace(d,[22.2,5.4],{...how,from:b,after:l})).toMatchObject({at:[22,5],way:{kind:'horizontal'}});
  expect(inferPlace(d,[10.3,17.8],{...how,from:b,after:l})).toMatchObject({at:[10,18],way:{kind:'vertical'}});
  const square=inferPlace(d,[5.1,15.2],{...how,from:b,after:l});expect(square.way).toEqual({kind:'perpendicular',to:l});
  const c=d.point([30,0]);expect(inferPlace(d,[42.1,6.2],{...how,from:c}).way).toEqual({kind:'parallel',to:l});
  expect(inferPlace(d,[22.2,5.4],{...how,from:b,after:l,off:true})).toEqual({at:[22,5.5],label:'',guides:[]});
 });
 it('runs on from an arc, and comes to rest in line with another point',()=>{
  const d=start(),a=d.point([0,0]),b=d.point([10,10]),r=d.arc(a,b,Math.tan(Math.PI/8));expect(drawnWayOut(d,d.curve(r),b)!.map(v=>Math.round(v*1e6)/1e6+0)).toEqual([0,1]);
  const q=d.point([30,25]);d.line(q,d.point([40,30]));expect(inferPlace(d,[10.2,25.3],{...how,from:b,after:r})).toMatchObject({at:[10,25],way:{kind:'vertical'}});
 });
 it('keeps 0, 0 where it is',()=>{const d=start(),p=inferPlace(d,[.3,.2],{...how,targets:[{at:[0,0],kind:'origin',label:'0, 0'}]});placePoint(d,p);expect(d.rules).toEqual([expect.objectContaining({kind:'fix',at:[0,0]})]);});
 it('knows the arc that leaves in a direction and the one through a point',()=>{
  expect(bulgeAlong([0,0],[10,10],[1,0])).toBeCloseTo(Math.tan(Math.PI/8),9);
  for(const m of [[5,-2],[5,3],[1,8],[9,-20]] as SketchPoint[]){const d=start(),id=d.arc(d.point([0,0]),d.point([10,0]),bulgeThrough([0,0],[10,0],m)),c=drawnCircleOf(d,d.curve(id))!;expect(Math.hypot(m[0]-c.center[0],m[1]-c.center[1])).toBeCloseTo(c.radius,6);const k=(d.curve(id) as {bulge:number}).bulge;expect(Math.sign(k)).toBe(-Math.sign(m[1]));expect(Math.abs(k)>1).toBe(Math.abs(m[1])>c.radius);}
 });
 it('reads the edges of a face as lines, arcs and circles',()=>{
  const round=(from:number,to:number,n:number,r=5):SketchPoint[]=>Array.from({length:n+1},(_,i)=>{const a=from+(to-from)*i/n;return [r*Math.cos(a),r*Math.sin(a)];});
  const f=curvesOfPolylines([[[0,0],[10,0]],[[10,0],[10,5],[10,9]],round(0,2*Math.PI,32),round(0,Math.PI/2,8,3)]);
  expect(f.curves.map(c=>c.kind)).toEqual(['line','line','circle','arc']);expect((f.curves[3] as {bulge:number}).bulge).toBeCloseTo(Math.tan(Math.PI/8),9);expect((f.curves[2] as {radius:number}).radius).toBeCloseTo(5,9);
 });
});
