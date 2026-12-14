// SPDX-License-Identifier: BSD-3-Clause
import {t} from '@brickwright/cad-core';
import type {DrawingAnnotation,SketchPoint} from '@brickwright/cad-core';
import type {DrawingDimension,DrawingLayout} from './drawing-page.js';
import {DRAWING_FRAME,recordDimension} from './drawing-page.js';
import {helveticaWidth} from './drawing-symbols.js';

/** What a placed annotation measures (see DrawingDimension); arc lengths have none (no R2000 DXF entity). */
type Measure=Pick<DrawingDimension,'kind'|'points'|'angle'|'measurement'>;

export type DrawingAnchorPoint = {id:string; label:string; point:SketchPoint; radius?:number; arc?:{start:number;sweep:number}};
export const dimensionText=(value:number)=>String(Number(value.toFixed(3)));

/** Height of a placed dimension's text, and its gap from the dimension line (paper mm). */
const TEXT=2.8,GAP=1.6;
/**
 * Where the text of a linear dimension goes (ISO 129-1): along the dimension line, on top of it,
 * readable from the bottom or the right of the sheet, starting beside `at`. Text that would cross the
 * sheet's frame goes on the other side of the line.
 */
function textAlong([x,y]:SketchPoint,ux:number,uy:number,text:string):{position:SketchPoint;angle?:number}{
 // Horizontal reads left to right, everything else upwards.
 const flip=Math.abs(ux)<1e-9?uy<0:ux<0,[c,s]=flip?[-ux,-uy]:[ux,uy];
 if(Math.abs(s)<1e-9)return {position:[x+GAP,y+GAP]};
 const start=(above:number):SketchPoint=>[x+c*GAP-s*above,y+s*GAP+c*above],width=helveticaWidth(text,TEXT);
 const inside=(p:SketchPoint)=>[[0,0],[width,0],[0,TEXT],[width,TEXT]].every(([along,up])=>{
  const px=p[0]+c*along-s*up,py=p[1]+s*along+c*up;
  return px>DRAWING_FRAME.left+.5&&px<DRAWING_FRAME.right-.5&&py>DRAWING_FRAME.bottom+.5&&py<DRAWING_FRAME.top-.5;
 });
 const above=start(GAP),below=start(-GAP-TEXT);
 return {position:inside(above)||!inside(below)?above:below,angle:Math.abs(c)<1e-9?90:Math.atan2(s,c)*180/Math.PI};
}

const tau=2*Math.PI;
const radialPoint=([x,y]:SketchPoint,radius:number,angle:number):SketchPoint=>
 [x+radius*Math.cos(angle),y+radius*Math.sin(angle)];

export function drawingArcPoints(center:SketchPoint,radius:number,start:number,sweep:number){
 const segments=Math.max(2,Math.ceil(Math.abs(sweep)/(Math.PI/48)));
 return Array.from({length:segments+1},(_,i)=>radialPoint(center,radius,start+sweep*i/segments));
}

function curveAngle(label:SketchPoint,anchor:DrawingAnchorPoint){
 const dx=label[0]-anchor.point[0],dy=label[1]-anchor.point[1];
 const angle=Math.atan2(dy,dx);
 if(!anchor.arc)return angle;
 const {start,sweep}=anchor.arc,end=start+sweep;
 if(Math.hypot(dx,dy)<1e-8)return start+sweep/2;
 const relative=Math.sign(sweep)*(angle-start);
 if(((relative%tau)+tau)%tau<=Math.abs(sweep))return angle;
 return Math.cos(angle-start)>=Math.cos(angle-end)?start:end;
}

export function placeDrawingAnnotation(
 annotation:DrawingAnnotation,sketchId:string,anchors:DrawingAnchorPoint[],factor:number
) {
 if(annotation.sketchId!==sketchId)return undefined;
 const first=anchors.find(anchor=>anchor.id===annotation.from);
 if(!first)return undefined;
 const [x,y]=annotation.at,[ax,ay]=first.point;
 const paths:SketchPoint[][]=[];
 if(annotation.kind==='diameter'){
  if(first.radius===undefined||first.arc)return undefined;
  const r=first.radius*factor,dx=x-ax,dy=y-ay,length=Math.hypot(dx,dy);
  const start:SketchPoint=length>1e-8?[ax+r*dx/length,ay+r*dy/length]:[ax+r,ay];
  paths.push([start,[x,y],[x+6,y]]);
  const opposite:SketchPoint=[2*ax-start[0],2*ay-start[1]];
  return {paths,text:'Ø'+dimensionText(2*first.radius)+' mm',position:[x+1,y+1.5] as SketchPoint,
   measure:{kind:'diameter',points:[start,opposite],measurement:2*first.radius} as Measure};
 }
 if(annotation.kind==='radius'){
  if(first.radius===undefined)return undefined;
  const start=radialPoint(first.point,first.radius*factor,curveAngle(annotation.at,first));
  paths.push([start,[x,y],[x+6,y]]);
  return {paths,text:'R'+dimensionText(first.radius)+' mm',position:[x+1,y+1.5] as SketchPoint,
   measure:{kind:'radius',points:[first.point,start],measurement:first.radius} as Measure};
 }
 if(annotation.kind==='arc-length'){
  if(first.radius===undefined||!first.arc)return undefined;
  const {start,sweep}=first.arc,radius=first.radius*factor;
  const offset=Math.max(2,Math.hypot(x-ax,y-ay));
  const dimension=drawingArcPoints(first.point,offset,start,sweep);
  paths.push(dimension);
  for(const angle of [start,start+sweep]){
   paths.push([radialPoint(first.point,radius,angle),radialPoint(first.point,offset,angle)]);
  }
  paths.push([radialPoint(first.point,offset,curveAngle(annotation.at,first)),[x,y],[x+6,y]]);
  const length=dimensionText(first.radius*Math.abs(sweep));
  return {paths,text:t`Arc length ${length} mm`,position:[x+1,y+1.5] as SketchPoint};
 }
 const second=anchors.find(anchor=>anchor.id===annotation.to);
 if(!second||first.arc||second.arc)return undefined;
 const [bx,by]=second.point;
 if(annotation.kind==='aligned'){
  const length=Math.hypot(bx-ax,by-ay),distance=length/factor;
  if(distance<1e-7)return undefined;
  const ux=(bx-ax)/length,uy=(by-ay)/length;
  const offset=-(x-ax)*uy+(y-ay)*ux;
  const along=(x-ax)*ux+(y-ay)*uy;
  const project=(s:number,n:number):SketchPoint=>[ax+s*ux-n*uy,ay+s*uy+n*ux];
  paths.push([[ax,ay],project(0,offset)],[[bx,by],project(length,offset)],
   [project(Math.min(0,along),offset),project(Math.max(length,along),offset)]);
  for(const s of [0,length])paths.push([project(s-.9,offset-.9),project(s+.9,offset+.9)]);
  const label=dimensionText(distance)+' mm';
  return {paths,text:label,...textAlong(annotation.at,ux,uy,label),
   measure:{kind:'aligned',points:[[ax,ay],[bx,by],project(length,offset)],measurement:distance} as Measure};
 }
 const horizontal=annotation.kind==='linear-x';
 const a=horizontal?ax:ay,b=horizontal?bx:by;
 const distance=Math.abs(a-b)/factor;
 if(distance<1e-7)return undefined;
 if(horizontal){
  paths.push([[ax,ay],[ax,y]],[[bx,by],[bx,y]],[[Math.min(a,b,x),y],[Math.max(a,b,x),y]]);
  for(const value of [a,b])paths.push([[value-.9,y-.9],[value+.9,y+.9]]);
 }else{
  paths.push([[ax,ay],[x,ay]],[[bx,by],[x,by]],[[x,Math.min(a,b,y)],[x,Math.max(a,b,y)]]);
  for(const value of [a,b])paths.push([[x-.9,value-.9],[x+.9,value+.9]]);
 }
 const label=dimensionText(distance)+' mm';
 return {paths,text:label,...(horizontal?textAlong(annotation.at,1,0,label):textAlong(annotation.at,0,1,label)),
  measure:{kind:'rotated',angle:horizontal?0:90,points:[[ax,ay],[bx,by],horizontal?[bx,y]:[x,by]],measurement:distance} as Measure};
}

/** Draw a placed annotation on the page (thin lines, and its text) and record what it measures. */
export function addPlacedAnnotation(page:Pick<DrawingLayout,'paths'|'texts'|'dimensions'>,drawing:NonNullable<ReturnType<typeof placeDrawingAnnotation>>){
 const paths=drawing.paths.map(points=>({points,stroke:'annotation' as const}));
 const text={x:drawing.position[0],y:drawing.position[1],text:drawing.text,size:TEXT,...('angle' in drawing&&drawing.angle?{angle:drawing.angle}:{})};
 page.paths.push(...paths);page.texts.push(text);
 if('measure' in drawing&&drawing.measure)recordDimension(page,{...drawing.measure,text:drawing.text,textAt:drawing.position,paths,texts:[text]});
}
