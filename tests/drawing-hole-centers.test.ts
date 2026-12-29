// SPDX-License-Identifier: BSD-3-Clause
import {expect,it} from 'vitest';
import type {SketchPoint} from '@brickwright/cad-core';
import {addDrawingHoleCenters} from '../packages/editor/src/drawing-hole-centers.js';
import type {DrawingLayout} from '../packages/editor/src/drawing-page.js';
import type {ViewHole} from '../packages/editor/src/exact-drawing-projection.js';

const page=():DrawingLayout=>({width:297,height:210,paths:[],circles:[],texts:[],anchors:[],annotationIssues:[],factor:1});
const hole=(center:SketchPoint,radius=2,body=0,visible=true):ViewHole=>({center,radius,body,visible});
const square=()=>[hole([30,20]),hole([20,30]),hole([10,20]),hole([20,10])];

it('marks a visible counterbore once and sizes the mark to the largest visible rim on paper',()=>{
 const layout=page();
 addDrawingHoleCenters(layout,[hole([5,12]),hole([5+5e-7,12],4),hole([5,12],10,0,false),hole([3,5],2,0,false)],10,20,.5);
 expect(layout.paths).toEqual([
  {stroke:'center',points:[[8.5,26],[16.5,26]]},
  {stroke:'center',points:[[12.5,22],[12.5,30]]}
 ]);
 expect(layout.circles).toEqual([]);
});

it('draws one exact-radius centerline through a complete regular ring of counterbores',()=>{
 const layout=page();
 const holes=square();
 addDrawingHoleCenters(layout,[...holes,...holes.map(h=>({...h,radius:3})),hole([20,20],5)],12,25,2);
 expect(layout.paths).toHaveLength(10);
 expect(layout.circles).toEqual([{center:[52,65],radius:20,centerline:true}]);
});

it('recognizes a rotated five-hole ring within geometric tolerance and aligns marks radially',()=>{
 const layout=page();
 const holes=Array.from({length:5},(_,i)=>{
  const angle=.187+i*2*Math.PI/5;
  return hole([60+12*Math.cos(angle)+i*1e-8,20+12*Math.sin(angle)],2+i*1e-8);
 });
 const centers=addDrawingHoleCenters(layout,holes,2,3,.5);
 expect(layout.circles).toHaveLength(1);
 expect(layout.circles[0].center[0]).toBeCloseTo(32,7);
 expect(layout.circles[0].center[1]).toBeCloseTo(13,7);
 expect(layout.circles[0].radius).toBeCloseTo(6,7);
 expect(centers.marks).toHaveLength(5);
 for(let i=0;i<5;i++){
  const expected=Math.atan2(holes[i].center[1]-20,holes[i].center[0]-60);
  expect(centers.marks[i].angle).toBeCloseTo(expected,6);
 }
});

it('requires a whole evenly spaced same-size group of visible holes on one body',()=>{
 const cases:ViewHole[][]=[
  square().slice(0,3),
  [hole([10,0]),hole([-5,5*Math.sqrt(3)]),hole([-5,-5*Math.sqrt(3)])],
  [hole([0,0]),hole([8,0]),hole([8,5]),hole([0,5])],
  [hole([0,0]),hole([4,0]),hole([8,0]),hole([12,0])],
  [...square(),hole([40,40])],
  [...square().slice(0,3),hole([20,10],2,0,false)],
  [...square().slice(0,3),hole([20,10],3)],
  [...square().slice(0,3),hole([20,10],2,1)]
 ];
 for(const holes of cases){
  const layout=page();
  addDrawingHoleCenters(layout,holes,0,0,1);
  expect(layout.circles).toEqual([]);
 }
});
