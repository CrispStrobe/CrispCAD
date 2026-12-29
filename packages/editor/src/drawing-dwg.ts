// SPDX-License-Identifier: BSD-3-Clause
// A drawing sheet as a DWG file, written with acad-ts (MIT, as the sketch DWG export): the views
// page in paper millimetres at 1:1 ($INSUNITS millimetres), with the DXF export's layers, linetypes
// and entities (drawing-dxf.ts, R2000): LINE and LWPOLYLINE, CIRCLE and ARC, ELLIPSE, TEXT, and
// each recorded dimension as a DIMENSION entity (rotated, aligned, diameter, radius) whose lines
// and text are its own anonymous block (*D1, *D2, …), not repeated in model space. The sheet's
// dimension style scales measured lengths by 1 / sheet scale (DIMLFAC), so an application that
// measures a dimension again shows model millimetres. Arc lengths, hole callouts, datums and
// tolerance frames stay lines and text. AutoCAD 2018 format (AC1032), as the sketch export.
import {ACadVersion,Arc,BlockRecord,CadDocument,Circle,Color,DimensionAligned,DimensionDiameter,DimensionLinear,DimensionRadius,DimensionStyle,DwgWriter,Ellipse,Layer,Line,LineType,LineTypeSegment,LwPolyline,LwPolylineVertex,NotificationType,TextEntity,UnitsType,XY,XYZ} from '@node-projects/acad-ts';
import type {Dimension,Entity} from '@node-projects/acad-ts';
import type {DrawingLayout,DrawingPath,DrawingText} from './drawing-page.js';
import {extraLayers,layers,linetypes} from './drawing-dxf.js';
import type {DrawingLayer} from './drawing-dxf.js';
import {helveticaWidth,textMiddle} from './drawing-symbols.js';
import {drawingFileName} from './drawing-svg.js';

/** Largest DWG a sheet may produce. */
export const MAX_DRAWING_DWG_BYTES=64*1024*1024;

const xyz=([x,y]:readonly number[])=>new XYZ(x,y,0);
const radians=(degrees:number)=>degrees*Math.PI/180;

/** A sheet's views page as a DWG file, for hosts that write it outside a worker (MCP, the CLI). */
export function drawingDwgFile(layout:DrawingLayout,title:string):{name:string;mime:string;bytes:Uint8Array}{
 const bytes=new Uint8Array(drawingDwgBytes(layout));
 return {name:drawingFileName(title,'.dwg'),mime:'image/vnd.dwg',bytes};
}
/** The DWG bytes of one sheet (its first page: the views). */
export function drawingDwgBytes(layout:DrawingLayout):ArrayBuffer{
 const doc=new CadDocument();
 const {header,modelSpace,layers:layerTable,lineTypes:linetypeTable,blockRecords,dimensionStyles}=doc;
 if(!header||!modelSpace||!layerTable||!linetypeTable||!blockRecords||!dimensionStyles)throw new Error('DWG drawing tables are missing');
 header.version=ACadVersion.AC1032;
 header.insUnits=UnitsType.Millimeters;
 const types=new Map<string,LineType>();
 for(const {name,pattern} of linetypes){
  const type=new LineType(name);
  for(const length of pattern){const segment=new LineTypeSegment();segment.length=length;type.addSegment(segment);}
  linetypeTable.add(type);types.set(name,type);
 }
 const byName=new Map<string,Layer>();
 const layerOf=(definition:DrawingLayer)=>{
  let layer=byName.get(definition.name);
  if(layer)return layer;
  layer=new Layer(definition.name);
  layer.color=new Color(definition.color);
  layer.lineWeight=definition.weight;
  const type=types.get(definition.linetype);
  if(type)layer.lineType=type;
  layerTable.add(layer);byName.set(definition.name,layer);
  return layer;
 };
 const strokeLayer=(stroke:DrawingPath['stroke'])=>layerOf(stroke==='thread'||stroke==='error'?extraLayers[stroke]:layers[stroke]);
 // Every layer of the DXF export, as there; the extra ones only when used.
 for(const definition of Object.values(layers))layerOf(definition);
 const style=new DimensionStyle('Sheet');
 style.linearScaleFactor=1/(layout.factor||1);
 dimensionStyles.add(style);

 const dimensions=layout.dimensions??[];
 const inBlocks={paths:new Set(dimensions.flatMap(d=>d.paths)),texts:new Set(dimensions.flatMap(d=>d.texts))};
 const path=({points,stroke,closed}:DrawingPath):Entity|undefined=>{
  if(points.length<2)return;
  const layer=strokeLayer(stroke);
  if(points.length===2&&!closed){const line=new Line(xyz(points[0]),xyz(points[1]));line.layer=layer;return line;}
  const polyline=new LwPolyline(points.map(([x,y])=>new LwPolylineVertex(new XY(x,y))));
  polyline.isClosed=!!closed;polyline.layer=layer;return polyline;
 };
 const text=({x,y,size,text,angle}:DrawingText)=>{
  const entity=new TextEntity(text);
  entity.insertPoint=new XYZ(x,y,0);entity.height=size;
  if(angle)entity.rotation=radians(angle);
  entity.layer=layerOf(layers.text);
  return entity;
 };
 for(const p of layout.paths)if(!inBlocks.paths.has(p)){const entity=path(p);if(entity)modelSpace.entities.add(entity);}
 for(const {center,radius,arc,hidden,thin,centerline} of layout.circles){
  const layer=centerline?layerOf(layers.center):hidden?layerOf(layers.hidden):thin?layerOf(extraLayers.thread):layerOf(layers.visible);
  if(!arc||Math.abs(arc.sweep)>=2*Math.PI-1e-12){const circle=new Circle();circle.center=xyz(center);circle.radius=radius;circle.layer=layer;modelSpace.entities.add(circle);continue;}
  // ARC runs counter-clockwise from its start to its end angle.
  const [from,to]=arc.sweep>=0?[arc.start,arc.start+arc.sweep]:[arc.start+arc.sweep,arc.start];
  const wrap=(a:number)=>((a%(2*Math.PI))+2*Math.PI)%(2*Math.PI);
  const entity=new Arc(xyz(center),radius,wrap(from),wrap(to));entity.layer=layer;modelSpace.entities.add(entity);
 }
 for(const e of layout.ellipses??[]){
  const full=e.sweep>=2*Math.PI-1e-12,ellipse=new Ellipse();
  ellipse.center=xyz(e.center);ellipse.majorAxisEndPoint=xyz(e.major);ellipse.radiusRatio=e.ratio;
  const start=full?0:((e.start%(2*Math.PI))+2*Math.PI)%(2*Math.PI);
  ellipse.startParameter=start;ellipse.endParameter=full?2*Math.PI:start+e.sweep;
  ellipse.layer=layerOf(layers[e.hidden?'hidden':'visible']);
  modelSpace.entities.add(ellipse);
 }
 for(const t of layout.texts)if(!inBlocks.texts.has(t))modelSpace.entities.add(text(t));
 for(const [i,d] of dimensions.entries()){
  const block=new BlockRecord(`*D${i+1}`);
  blockRecords.add(block);
  for(const p of d.paths){const entity=path(p);if(entity)block.entities.add(entity);}
  for(const t of d.texts)block.entities.add(text(t));
  const [p0,p1,p2]=d.points;
  let dimension:Dimension;
  if(d.kind==='rotated'||d.kind==='aligned'){
   const aligned=d.kind==='rotated'?new DimensionLinear():new DimensionAligned();
   aligned.firstPoint=xyz(p0);aligned.secondPoint=xyz(p1);aligned.definitionPoint=xyz(p2);
   if(aligned instanceof DimensionLinear)aligned.rotation=radians(d.angle??0);
   dimension=aligned;
  }else if(d.kind==='diameter'){
   const diameter=new DimensionDiameter();diameter.definitionPoint=xyz(p1);diameter.angleVertex=xyz(p0);dimension=diameter;
  }else{
   const radius=new DimensionRadius();radius.definitionPoint=xyz(p0);radius.angleVertex=xyz(p1);dimension=radius;
  }
  // The text stays where the sheet put it, as drawn.
  const first=d.texts[0],size=first?.size??2.5,width=helveticaWidth(d.text,size);
  dimension.textMiddlePoint=xyz(textMiddle(d.textAt,width,size,first?.angle));
  if(first?.angle)dimension.textRotation=radians(first.angle);
  dimension.isTextUserDefinedLocation=true;
  dimension.text=d.text;dimension.style=style;dimension.block=block;
  dimension.layer=layerOf(layers.annotation);
  modelSpace.entities.add(dimension);
 }
 const bytes=DwgWriter.writeToBuffer(doc,null,(_sender,event)=>{
  if(event.notificationType===NotificationType.Error||event.notificationType===NotificationType.NotSupported||
     event.notificationType===NotificationType.NotImplemented)throw new Error(event.message);
 });
 if(bytes.byteLength>MAX_DRAWING_DWG_BYTES)throw new Error('The DWG drawing is too large');
 return new Uint8Array(bytes).buffer;
}
