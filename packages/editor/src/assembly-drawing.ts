// SPDX-License-Identifier: BSD-3-Clause
import {featureValue,t} from '@brickwright/cad-core';
import type {CadDocument,DrawingInputs,DrawingSection,SketchPoint,Vec3} from '@brickwright/cad-core';
import {assemblyCutJogs} from '@brickwright/cad-geometry';
import type {AssemblyCut,BodyMesh,GeometryResult} from '@brickwright/cad-geometry';
import {addAssemblyCurveDimensions,assemblyDrawingCurves,exactDrawingCurves} from './assembly-curve-dimension.js';
import {addAssemblyEdgeDimensions,assemblyDrawingEdges,exactRimEdges,nameExactEdges} from './assembly-edge-dimension.js';
import {addAssemblyDistanceDimensions} from './assembly-distance-dimension.js';
import {addAssemblySection} from './assembly-section-view.js';
import type {DrawnAssemblySection} from './assembly-section-view.js';
import {addExactAssemblyLines,exactProjection} from './exact-drawing-layout.js';
import {addAutoDimensions} from './drawing-auto-dimensions.js';
import {addDrawingDetail} from './drawing-detail.js';
import {addDrawingHoleCenters} from './drawing-hole-centers.js';
import {addDrawingGdt} from './drawing-gdt.js';
import {addThreadSymbols} from './drawing-threads.js';
import type {Box as PaperBox} from './drawing-auto-dimensions.js';
import {addDrawingFrame,drawingViews} from './drawing-page.js';
import type {DrawingLayout,DrawingText} from './drawing-page.js';

type View=(typeof drawingViews)[number];
type Triangle={a:Vec3; b:Vec3; c:Vec3; det:number; box:Box; nearest:number};
type Edge={a:number; b:number; normals:Vec3[]};
type Box={left:number; bottom:number; right:number; top:number};
const bins=48;
const maxTriangles=100000;
const maxBucketVisits=16000000;
const maxCoverageChecks=2500000;
const cosineCrease=Math.cos(Math.PI/6);
const projectionError=()=>new Error(t('This assembly exceeds the drawing detail limit. Use a simpler representation.'));

const boxOf=(a:Vec3,b:Vec3,c:Vec3=b):Box=>({
 left:Math.min(a[0],b[0],c[0]),bottom:Math.min(a[1],b[1],c[1]),
 right:Math.max(a[0],b[0],c[0]),top:Math.max(a[1],b[1],c[1])
});
const overlap=(a:Box,b:Box)=>a.left<=b.right&&a.right>=b.left&&a.bottom<=b.top&&a.top>=b.bottom;
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

function topology(mesh:BodyMesh){
 const unique=new Map<string,number>(),vertices:Vec3[]=[],indices:number[]=[];
 for(let i=0;i<mesh.positions.length;i+=3){
  const point:Vec3=[mesh.positions[i],mesh.positions[i+1],mesh.positions[i+2]];
  const key=point.join(',');
  let index=unique.get(key);
  if(index===undefined){index=vertices.length;unique.set(key,index);vertices.push(point);}
  indices.push(index);
 }
 const faces:{a:number;b:number;c:number}[]=[],edges=new Map<number,Edge>();
 for(let i=0;i<mesh.indices.length;i+=3){
  const a=indices[mesh.indices[i]],b=indices[mesh.indices[i+1]],c=indices[mesh.indices[i+2]];
  const p=vertices[a],q=vertices[b],r=vertices[c];
  const [ux,uy,uz]=q.map((v,i)=>v-p[i]),[vx,vy,vz]=r.map((v,i)=>v-p[i]);
  const n:Vec3=[uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx],length=Math.hypot(...n);
  if(length<=1e-12)continue;
  const normal:Vec3=[n[0]/length,n[1]/length,n[2]/length];
  faces.push({a,b,c});
  for(const [u,v] of [[a,b],[b,c],[c,a]]){
   const lo=Math.min(u,v),hi=Math.max(u,v),key=lo*vertices.length+hi;
   const existing=edges.get(key);
   if(existing)existing.normals.push(normal);
   else edges.set(key,{a:lo,b:hi,normals:[normal]});
  }
 }
 return {vertices,faces,edges:[...edges.values()]};
}

function coveringInterval(triangle:Triangle,a:Vec3,b:Vec3,tolerance:number):[number,number]|undefined{
 const {a:p,b:q,c:r,det}=triangle;
 const coordinates=(point:Vec3)=>{
  const x=point[0]-p[0],y=point[1]-p[1];
  const u=(x*(r[1]-p[1])-y*(r[0]-p[0]))/det;
  const v=((q[0]-p[0])*y-(q[1]-p[1])*x)/det;
  return [u,v,1-u-v,p[2]+u*(q[2]-p[2])+v*(r[2]-p[2])-point[2]-tolerance];
 };
 const start=coordinates(a),end=coordinates(b);
 let lo=0,hi=1;
 for(let k=0;k<start.length;k++){
  if(start[k]<=0&&end[k]<=0){
   // A projected triangle boundary can still obscure an edge farther behind it.
   if(k===3||start[k]<-1e-10||end[k]<-1e-10)return undefined;
   continue;
  }
  if(start[k]<0)lo=Math.max(lo,start[k]/(start[k]-end[k]));
  else if(end[k]<0)hi=Math.min(hi,start[k]/(start[k]-end[k]));
 }
 return hi-lo>1e-8?[lo,hi]:undefined;
}

function viewLines(models:ReturnType<typeof topology>[],view:View,min:Vec3,max:Vec3){
 const {horizontal,vertical,depth,near}=view;
 const width=max[horizontal]-min[horizontal],height=max[vertical]-min[vertical];
 const tolerance=Math.max(1e-6,Math.min(.002,(max[depth]-min[depth])*1e-6));
 const projection=models.map(model=>model.vertices.map((p):Vec3=>[p[horizontal]-min[horizontal],p[vertical]-min[vertical],p[depth]*near]));
 const cells:Triangle[][]=Array.from({length:bins*bins},()=>[]);
 const bin=(v:number,extent:number)=>Math.min(bins-1,Math.max(0,Math.floor(v/extent*bins)));
 const grid=(box:Box,visit:(index:number)=>void)=>{
  const x0=bin(box.left,width),x1=bin(box.right,width),y0=bin(box.bottom,height),y1=bin(box.top,height);
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)visit(y*bins+x);
 };
 // Walk the edge through column spans so a diagonal does not visit its entire bounding box.
 const edgeCells=(a:Vec3,b:Vec3,visit:(index:number)=>void)=>{
  const [left,right]=a[0]<=b[0]?[a,b]:[b,a],dx=right[0]-left[0];
  if(dx<1e-10){grid(boxOf(a,b),visit);return;}
  const dy=right[1]-left[1],stride=width/bins;
  for(let x=bin(left[0],width);x<=bin(right[0],width);x++){
   const start=left[1]+dy*Math.max(0,(x*stride-left[0])/dx);
   const end=left[1]+dy*Math.min(1,((x+1)*stride-left[0])/dx);
   for(let y=bin(Math.min(start,end),height);y<=bin(Math.max(start,end),height);y++)visit(y*bins+x);
  }
 };
 let bucketVisits=0,coverageChecks=0;
 const spend=()=>{if(++bucketVisits>maxBucketVisits)throw projectionError();};
 for(const [i,model] of models.entries()){
  for(const face of model.faces){
   const [a,b,c]=[projection[i][face.a],projection[i][face.b],projection[i][face.c]];
   const det=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
   if(Math.abs(det)<1e-10)continue;
   const triangle={a,b,c,det,box:boxOf(a,b,c),nearest:Math.max(a[2],b[2],c[2])};
   grid(triangle.box,index=>{spend();cells[index].push(triangle);});
  }
 }
 const segments:number[]=[],edgePicks:number[]=[];
 for(const [i,model] of models.entries()){
  for(const edge of model.edges){
   const [n,...neighbors]=edge.normals;
   if(neighbors.length&&!neighbors.some(m=>dot(n,m)<cosineCrease||
     (n[depth]*near>1e-8)!==(m[depth]*near>1e-8)))continue;
   const a=projection[i][edge.a],b=projection[i][edge.b],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
   if(length<1e-5)continue;
   const bounds=boxOf(a,b),threshold=Math.min(a[2],b[2])+tolerance,seen=new Set<Triangle>();
   const covered:[number,number][]=[];
   let completelyHidden=false;
   edgeCells(a,b,index=>{
    if(completelyHidden)return;
    for(const triangle of cells[index]){
     spend();
     if(triangle.nearest<=threshold||!overlap(bounds,triangle.box)||seen.has(triangle))continue;
     seen.add(triangle);
     if(++coverageChecks>maxCoverageChecks)throw projectionError();
     const interval=coveringInterval(triangle,a,b,tolerance);
     if(!interval)continue;
     if(interval[0]<=1e-8&&interval[1]>=1-1e-8){
      covered.splice(0,covered.length,[0,1]);
      completelyHidden=true;
      break;
     }
     covered.push(interval);
    }
   });
   covered.sort((a,b)=>a[0]-b[0]);
   const at=(t:number):SketchPoint=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
   const segment=(start:number,end:number,hidden:boolean)=>{
    if((end-start)*length<=1e-5)return;
    const from=at(start),to=at(end);
    segments.push(...from,...to,hidden?1:0);
    if(!hidden)edgePicks.push(i,...model.vertices[edge.a],...model.vertices[edge.b],...from,...to);
   };
   let cursor=0;
   for(let k=0;k<covered.length;k++){
    const [start,initialEnd]=covered[k];
    let end=initialEnd;
    while(k+1<covered.length&&covered[k+1][0]<=end+1e-8)end=Math.max(end,covered[++k][1]);
    segment(cursor,start,false);
    segment(start,end,true);
    cursor=end;
   }
   segment(cursor,1,false);
  }
 }
 return {view:view.view,width,height,segments:Float64Array.from(segments),edgePicks:Float64Array.from(edgePicks)};
}

export function projectAssembly(geometry:GeometryResult){
 const bodies=geometry.bodies.filter(body=>!body.reference&&!body.hole&&body.indices.length>0);
 if(!bodies.length)throw new Error(t('Add a solid body to draw the assembly.'));
 if(bodies.reduce((sum,body)=>sum+body.indices.length/3,0)>maxTriangles)throw projectionError();
 const min:Vec3=[Infinity,Infinity,Infinity],max:Vec3=[-Infinity,-Infinity,-Infinity];
 for(const body of bodies)for(const axis of [0,1,2]){
  min[axis]=Math.min(min[axis],body.bounds.min[axis]);
  max[axis]=Math.max(max[axis],body.bounds.max[axis]);
 }
 const models=bodies.map(topology);
 const views=drawingViews.map(view=>viewLines(models,view,min,max));
 return {views,origin:min,bodyIds:bodies.map(body=>body.id),sourceKey:geometry.sourceKey};
}

export type AssemblyProjection=ReturnType<typeof projectAssembly>&{sections?:DrawnAssemblySection[];
 /** Sheets with a bend table (document version 70): the flat pattern of each sheet-metal body. */
 bends?:readonly import('@brickwright/cad-core').DrawingBendTable[];
 /** Sheets with a hole table (document version 108): the holes of each body. */
 holeTables?:readonly import('@brickwright/cad-core').DrawingHoleTable[]};
/** The mesh edges and faces the projection reads (also used for bodies an exact drawing draws from their mesh). */
export {topology as meshDrawingTopology};

export const assemblyCutKey=(cut:AssemblyCut)=>
 [cut.axis,cut.position,...assemblyCutJogs(cut).flatMap(jog=>[jog.at,jog.position])].join(':');

export function resolveAssemblyCut(doc:CadDocument,section:DrawingSection):AssemblyCut{
 const coordinate=(value:DrawingSection['position'])=>{
  const position=featureValue(value,doc);
  if(Math.abs(position)>100000)throw new Error(t('Section position is outside the assembly coordinate range.'));
  return position;
 };
 const {jog,additionalJogs}=section;
 const resolveJog=({at,position}:NonNullable<DrawingSection['jog']>)=>({at:coordinate(at),position:coordinate(position)});
 return {axis:section.axis==='u'?0:1,position:coordinate(section.position),
  ...(jog?{jog:resolveJog(jog)}:{}),...(additionalJogs?{additionalJogs:additionalJogs.map(resolveJog)}:{})};
}

const cache=new WeakMap<GeometryResult,AssemblyProjection>();

export function assemblyProjection(input:GeometryResult|AssemblyProjection):AssemblyProjection{
 if('views' in input)return input;
 let projection=cache.get(input);
 if(!projection){projection=projectAssembly(input);cache.set(input,projection);}
 return projection;
}

export function layoutAssemblyDrawing(doc:CadDocument,sheet:DrawingInputs,projection:AssemblyProjection,cut?:AssemblyCut):DrawingLayout{
 const [top,front,right]=projection.views;
 const [num,denom]=sheet.scale.split(':').map(Number),factor=num/denom;
 const x=24,baseline=47,gap=20;
 const rightX=x+front.width*factor+gap,topY=baseline+front.height*factor+gap;
 if(rightX+right.width*factor>274||topY+top.height*factor>169){
  throw new Error(t('This drawing does not fit on A4 at this scale. Choose a smaller scale.'));
 }
 const page:DrawingLayout={width:297,height:210,paths:[],texts:[],circles:[],anchors:[],annotationIssues:[],factor};
 const placements=[[top,x,topY],[front,x,baseline],[right,rightX,baseline]] as const;
 const labels:DrawingText[]=[];
 for(const [view,left,bottom] of placements){
  const point=(u:number,v:number):SketchPoint=>[left+u*factor,bottom+v*factor];
  const {segments}=view;
  for(const hidden of sheet.hiddenLines?[1,0]:[0]){
   for(let i=0;i<segments.length;i+=5){
    if(segments[i+4]===hidden)page.paths.push({stroke:hidden?'hidden':'visible',
     points:[point(segments[i],segments[i+1]),point(segments[i+2],segments[i+3])]});
   }
  }
  const label={x:left,y:bottom+view.height*factor+4,text:t(view.view),size:3.5};
  page.texts.push(label);labels.push(label);
 }
 // Lines from the exact B-rep: curves, true arcs, the isometric view and the notes.
 const exact=exactProjection(projection);
 if((sheet.centerMarks||sheet.detail)&&(!exact||!sheet.exactEdges))throw new Error(t('Center marks and detail views require Exact edges (B-rep).'));
 if(sheet.detail&&sheet.section)throw new Error(t('A detail view uses the section view’s space. Turn off the section or the detail view.'));
 const added=exact?addExactAssemblyLines(page,sheet,exact,placements,factor,{x:rightX,y:topY,free:!cut&&!sheet.detail}):undefined,arcs=added?.arcs;
 const detailBoxes:PaperBox[]=[];
 if(exact){
  const viewCenters=placements.map(([,left,bottom],index)=>
   sheet.centerMarks?addDrawingHoleCenters(page,exact.holes[index],left,bottom,factor):undefined,
  );
  const detailViews=placements.map(([view,left,bottom],index)=>{
   const {horizontal,vertical}=drawingViews[index],{origin}=projection;
   const lowerLeft:SketchPoint=[origin[horizontal],origin[vertical]];
   return {left,bottom,width:view.width*factor,height:view.height*factor,origin:lowerLeft};
  });
  page.detailViews=detailViews;
  if(sheet.detail){
   const index=sheet.detail.view;
   detailBoxes.push(...addDrawingDetail(page,sheet.detail,detailViews[index],exact.lines[index],projection.views[index].segments,
    sheet.hiddenLines,rightX,topY,sheet.scale,viewCenters[index]));
  }
 }
 if(cut){
  const key=assemblyCutKey(cut);
  const section=projection.sections?.find(item=>assemblyCutKey(item.cut)===key);
  if(!section)throw new Error(t('The assembly section needs evaluated cut geometry.'));
  addAssemblySection(page,projection,section,x,topY,rightX);
 }
 page.assemblyEdges=assemblyDrawingEdges(projection,placements,factor);
 if(exact){nameExactEdges(page.assemblyEdges,exact.topology);page.assemblyEdges.push(...exactRimEdges(exact,placements,factor));}
 addAssemblyEdgeDimensions(page,doc,sheet.edgeDimensions??[]);
 const paperPoint=(view:0|1|2,point:Vec3):SketchPoint=>{
  const {horizontal,vertical}=drawingViews[view],{origin}=projection;
  const [,left,bottom]=placements[view];
  return [left+(point[horizontal]-origin[horizontal])*factor,bottom+(point[vertical]-origin[vertical])*factor];
 };
 // The labels of the hole table, in the view that looks along the hole. An exploded view draws the bodies elsewhere.
 if(sheet.holeTable&&!sheet.explode)for(const {holes} of projection.holeTables??[])for(const hole of holes){
  const depth=hole.into.findIndex(v=>Math.abs(v)>1-1e-6),view=drawingViews.findIndex(({horizontal,vertical})=>depth>=0&&horizontal!==depth&&vertical!==depth);if(view<0)continue;
  const [u,v]=paperPoint(view as 0|1|2,hole.at),r=Math.max(hole.diameter,hole.bore?.diameter??0,hole.sink?.diameter??0)/2*factor*.72;
  page.texts.push({x:u+r+.6,y:v+r+.6,text:hole.label,size:2.5});
 }
 page.assemblyCurves=assemblyDrawingCurves(doc,page.assemblyEdges,paperPoint,arcs);
 // Holes and bosses that only the exact model knows: CAD Script bodies, combined bodies, imports.
 if(exact&&arcs)page.assemblyCurves.push(...exactDrawingCurves(doc,exact.topology,page.assemblyCurves,paperPoint,arcs));
 addAssemblyCurveDimensions(page,doc,sheet.curveDimensions??[]);
 addAssemblyDistanceDimensions(page,doc,sheet.distanceDimensions??[]);
 if(exact){
  // Cosmetic threads of tapped standard holes; datums and tolerances on named exact faces and edges.
  addThreadSymbols(page,doc,exact,placements,factor,sheet.hiddenLines);
  addDrawingGdt(page,doc,sheet,exact,placements,factor);
 }
 const count=projection.bodyIds.length;
 const subtitle=count===1?t('Assembly · 1 body'):t`Assembly · ${count} bodies`;
 addDrawingFrame(page,sheet.title,subtitle,{scale:sheet.scale,titleBlock:sheet.titleBlock,zones:sheet.zones});
 if(exact&&sheet.autoDimensions){
  // Automatic dimensions keep clear of the views, the isometric and section views, the cutting
  // line, saved dimensions and every text already on the sheet.
  const blocked:PaperBox[]=[...detailBoxes];
  if(added?.iso)blocked.push(added.iso);
  if(cut)blocked.push({l:rightX,b:topY,r:rightX+(cut.axis===0?top.height:top.width)*factor,t:topY+front.height*factor});
  for(const path of page.paths)if(path.stroke==='cut'||path.stroke==='annotation'||path.stroke==='dimension'){
   const xs=path.points.map(p=>p[0]),ys=path.points.map(p=>p[1]);
   blocked.push({l:Math.min(...xs),b:Math.min(...ys),r:Math.max(...xs),t:Math.max(...ys)});
  }
  // View labels and notes move out of the dimensions' way: placed after them.
  const deferred=new Set<DrawingText>([...labels,...added!.notes]);
  page.texts=page.texts.filter(text=>!deferred.has(text));
  page.autoDimensions=addAutoDimensions(page,doc,exact,placements,factor,blocked,{labels,notes:added!.notes,centerMarks:sheet.centerMarks});
 }
 return page;
}
