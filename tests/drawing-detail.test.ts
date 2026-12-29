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

it('clips hole center marks and bolt-circle pitch arcs inside the magnified detail view',()=>{
 const page:DrawingLayout={width:297,height:210,paths:[],texts:[],circles:[],anchors:[],annotationIssues:[],factor:1};
 const view={left:24,bottom:80,width:40,height:40,origin:[-20,-20] as [number,number]};
 const exact:ExactViewLines={
  arcs:[{center:[30,20],radius:2,start:0,sweep:2*Math.PI,hidden:false}],
  ellipses:[],polylines:[],
 };
 const centers={
  marks:[{center:[30,20] as [number,number],radius:2,angle:0}],
  rings:[{center:[20,20] as [number,number],radius:10}],
 };
 addDrawingDetail(page,{view:0,center:[10,0],radius:4,magnification:3},view,exact,new Float64Array(),false,120,80,'1:1',centers);
 // Two clipped center-mark segments centered at destination [132, 92], arm = 2*3 + 2 = 8 mm (inside detail radius 12 mm).
 const centerLines=page.paths.filter(p=>p.stroke==='center');
 expect(centerLines).toHaveLength(2);
 expect(centerLines[0].points).toEqual([[124,92],[140,92]]);
 expect(centerLines[1].points).toEqual([[132,84],[132,100]]);
 // Clipped bolt-circle pitch arc magnified to radius 10 * 3 = 30 mm.
 const pitchArc=page.circles.find(c=>c.centerline&&c.arc);
 expect(pitchArc).toBeDefined();
 expect(pitchArc!.radius).toBeCloseTo(30,8);
});
