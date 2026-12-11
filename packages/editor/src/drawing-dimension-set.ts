// SPDX-License-Identifier: BSD-3-Clause
// Ordinate and baseline dimension sets on part sheets (document version 55). The layout follows
// kernelCAD upstream's drawingDimensionSets.ts (MIT, Copyright (c) 2026 Andrii Shylenko and
// kernelCAD contributors): an ordinate set's labels are spread apart with jogged leaders
// (`spreadOrdinateCoordinates`, ported in drawing-ordinate-spread.ts), a baseline set's lines are
// stacked by distance from one shared origin extension line. This file is original code, drawn
// with the sheet's own lines, ticks and text.
import type {DrawingDimensionSet,SketchPoint} from '@brickwright/cad-core';
import type {DrawingAnchorPoint} from './drawing-annotation.js';
import {dimensionText} from './drawing-annotation.js';
import type {DrawingLayout,DrawingPath,DrawingText} from './drawing-page.js';
import {recordDimension} from './drawing-page.js';
import {spreadOrdinateCoordinates} from './drawing-ordinate-spread.js';

export {spreadOrdinateCoordinates};

/** Paper millimetres: text size, gap between a point and its line, label pitch and baseline step. */
const TEXT=2.8,GAP=1,OVER=1.5,STEP=7,CHAR=.6;

export type PlacedDimensionSet={paths:SketchPoint[][];texts:DrawingText[];
 /** Baseline sets: each dimension line, its paths (indices into `paths`) and text, for DXF DIMENSION entities. */
 lines:{points:SketchPoint[];angle:0|90;measurement:number;paths:number[];text:number}[]};

const width=(text:string)=>text.length*TEXT*CHAR;

/**
 * Where a set is drawn, or undefined when an anchor is unavailable (or an arc), or an anchor has no
 * measurable distance from the origin along the set's axis.
 */
export function placeDrawingDimensionSet(set:DrawingDimensionSet,sketchId:string,anchors:readonly DrawingAnchorPoint[],factor:number):PlacedDimensionSet|undefined{
 if(set.sketchId!==sketchId)return undefined;
 const find=(id:string)=>anchors.find(anchor=>anchor.id===id&&!anchor.arc);
 const origin=find(set.origin),targets=set.anchors.map(find);
 if(!origin||targets.some(target=>!target))return undefined;
 // `along`: the measured paper coordinate; `across`: the other one, where leaders and lines run to.
 const along=set.axis==='x'?0:1,across=1-along;
 const point=(a:number,c:number):SketchPoint=>along===0?[a,c]:[c,a];
 const items=(targets as DrawingAnchorPoint[]).map(target=>({target,value:(target.point[along]-origin.point[along])/factor}));
 if(items.some(item=>Math.abs(item.value)<1e-7))return undefined;
 const line=set.at[across],paths:SketchPoint[][]=[],texts:DrawingText[]=[],lines:PlacedDimensionSet['lines']=[];
 const direction=(from:number)=>line>=from?1:-1;
 if(set.kind==='ordinate'){
  const all=[{coordinate:origin.point[along],start:origin.point[across],label:'0'},
   ...items.map(({target,value})=>({coordinate:target.point[along],start:target.point[across],label:dimensionText(value)}))]
   .sort((a,b)=>a.coordinate-b.coordinate);
  const spread=spreadOrdinateCoordinates(all.map(item=>item.coordinate));
  all.forEach((item,i)=>{
   const dir=direction(item.start),start=item.start+dir*GAP,label=spread[i];
   if(Math.abs(label-item.coordinate)<.05)paths.push([point(item.coordinate,start),point(item.coordinate,line)]);
   else{
    // A jogged leader: straight from the point, across to the label's place just before the end.
    const span=Math.abs(line-start),jogEnd=line-dir*Math.min(1.5,span*.3),jogStart=line-dir*Math.min(4,span*.7);
    paths.push([point(item.coordinate,start),point(item.coordinate,jogStart),point(label,jogEnd),point(label,line)]);
   }
   const size=width(item.label),textStart=dir>0?line+GAP:line-GAP-size;
   // Along X the labels read upward (90°) beside their leaders; along Y they read across.
   texts.push(along===0?{x:label+TEXT*.35,y:textStart,size:TEXT,text:item.label,angle:90}
    :{x:textStart,y:label-TEXT*.35,size:TEXT,text:item.label});
  });
  return {paths,texts,lines};
 }
 const sorted=[...items].sort((a,b)=>Math.abs(a.value)-Math.abs(b.value));
 const dir=direction(origin.point[across]),positions=sorted.map((_,i)=>line+dir*i*STEP),outer=positions.at(-1)!;
 const tick=(a:number,c:number):SketchPoint[]=>[point(a-.9,c-.9),point(a+.9,c+.9)];
 // One shared extension line from the origin to beyond the outermost dimension line.
 paths.push([point(origin.point[along],origin.point[across]+dir*GAP),point(origin.point[along],outer+dir*OVER)]);
 sorted.forEach(({target,value},i)=>{
  const at=positions[i],a=origin.point[along],b=target.point[along],first=paths.length;
  paths.push([point(b,target.point[across]+direction(target.point[across])*GAP),point(b,at+dir*OVER)],[point(a,at),point(b,at)],tick(a,at),tick(b,at));
  const text=dimensionText(Math.abs(value)),middle=(a+b)/2-width(text)/2;
  texts.push(along===0?{x:middle,y:at+1,size:TEXT,text}:{x:at-1,y:middle,size:TEXT,text,angle:90});
  lines.push({points:[origin.point,target.point,point(b,at)],angle:along===0?0:90,measurement:Math.abs(value),paths:[first+1,first+2,first+3,first],text:texts.length-1});
 });
 return {paths,texts,lines};
}

/** Draw a placed set on the page (thin lines, text of height 2.8); baseline lines are recorded as dimensions. */
export function addPlacedDimensionSet(page:Pick<DrawingLayout,'paths'|'texts'|'dimensions'>,drawing:PlacedDimensionSet){
 const paths:DrawingPath[]=drawing.paths.map(points=>({points,stroke:'annotation'}));
 page.paths.push(...paths);page.texts.push(...drawing.texts);
 for(const line of drawing.lines){
  const text=drawing.texts[line.text];
  recordDimension(page,{kind:'rotated',angle:line.angle,points:line.points,measurement:line.measurement,text:text.text,textAt:[text.x,text.y],
   paths:line.paths.map(index=>paths[index]),texts:[text]});
 }
}
