// SPDX-License-Identifier: BSD-3-Clause
import {expect,it} from 'vitest';
import {addDrawingDetail} from '../packages/editor/src/drawing-detail.js';
import {drawingDxfBytes} from '../packages/editor/src/drawing-dxf.js';
import {ellipsePoint} from '../packages/editor/src/drawing-conic.js';
import type {DrawingLayout} from '../packages/editor/src/drawing-page.js';
import type {ExactViewLines} from '../packages/editor/src/exact-drawing-projection.js';

it('clips a rotated ellipse to its two inner arcs and clips lines to the same circle',()=>{
 const page:DrawingLayout={width:297,height:210,paths:[],texts:[],circles:[],anchors:[],annotationIssues:[],factor:1};
 const view={left:24,bottom:80,width:40,height:30,origin:[-20,-15] as [number,number]};
 const exact:ExactViewLines={arcs:[],ellipses:[
  {center:[20,15],major:[6*Math.cos(.3),6*Math.sin(.3)],ratio:1/3,start:.03,sweep:2*Math.PI,hidden:false},
 ],polylines:[{points:[[10,15],[30,15]],hidden:false},{points:[[10,14],[30,14]],hidden:true}]};
 addDrawingDetail(page,{view:0,center:[0,0],radius:4,magnification:3},view,exact,new Float64Array(),false,120,80,'1:1');
 expect(page.paths).toEqual([{stroke:'visible',points:[[120,92],[144,92]]}]);
 expect(page.ellipses).toHaveLength(2);
 for(const ellipse of page.ellipses!){
  expect(Math.hypot(...ellipse.major)).toBeCloseTo(18,9);
  expect(ellipse.ratio).toBe(1/3);
  const distance=(angle:number)=>{
   const [x,y]=ellipsePoint(ellipse,angle);
   return Math.hypot(x-132,y-92);
  };
  expect(distance(ellipse.start)).toBeCloseTo(12,9);
  expect(distance(ellipse.start+ellipse.sweep)).toBeCloseTo(12,9);
  expect(distance(ellipse.start+ellipse.sweep*.5)).toBeCloseTo(6,9);
 }
});

it('bounds a DXF by the cropped arc even when its circle center is off the page',()=>{
 const page:DrawingLayout={width:297,height:210,paths:[],texts:[],circles:[
  {center:[410,100],radius:230,arc:{start:Math.PI-.02,sweep:.04}},
 ],anchors:[],annotationIssues:[],factor:1};
 const dxf=new TextDecoder().decode(drawingDxfBytes(page));
 const xMax=Number(dxf.match(/\$EXTMAX\r?\n +10\r?\n([^\r\n]+)/)?.[1]);
 expect(xMax).toBeCloseTo(180.046,3);
});
