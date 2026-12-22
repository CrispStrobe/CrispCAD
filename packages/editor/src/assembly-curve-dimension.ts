// SPDX-License-Identifier: BSD-3-Clause
import {drawingArcId,drawingOutlines,drawnShapes,evaluateExtrusion,featureValue,isAssemblyCircleSource,localToWorldPoint,worldToLocalPoint,rotatePoint,sketchBulgeTessellation,sketchPoint} from '@brickwright/cad-core';
import type {AssemblyCircleSource,AssemblyCurveDimension,AssemblyCurveSource,ExactEdgeFaces,CadDocument,FeatureScalar,SketchPlane,SketchPoint,SolidNode,Transform,Vec3} from '@brickwright/cad-core';
import {namesOf} from './assembly-edge-dimension.js';
import type {AssemblyDrawingEdge} from './assembly-edge-dimension.js';
import type {PaperArc} from './exact-drawing-layout.js';
import {addPlacedAnnotation,placeDrawingAnnotation} from './drawing-annotation.js';
import type {DrawingAnchorPoint} from './drawing-annotation.js';
import {exactEdgeFaces,exactEdgeOrigin,exactEdgeWas,sameFeature} from './exact-drawing-projection.js';
import type {DrawnIdentity,ExactNamedTopology} from './exact-drawing-projection.js';
import type {DrawingLayout} from './drawing-page.js';
import {drawingViews} from './drawing-page.js';

type Curve={source:AssemblyCurveSource;center:SketchPoint;radius:number;segments:number;arc?:{start:number;sweep:number}};
type View=AssemblyCurveDimension['view'];
type Segment=AssemblyDrawingEdge['visible'];

export type AssemblyDrawingCurve={
 bodyId:string;view:View;source:AssemblyCurveSource;anchor:DrawingAnchorPoint;visible:Segment[];
 /** The circles drawn as this one (a hole's two rims), nearest to the viewer first: centre in model
  * coordinates, and the named faces it lies between on the exact B-rep. */
 rims:({center:Vec3}&DrawnIdentity)[];
};

/** A circle facing view `view`, in the coordinates of a body: undefined where the body's scale makes it an ellipse. */
export function localCircle(center:Vec3,radius:number,view:View,transform:Transform):{center:Vec3;radius:number}|undefined{
 const {horizontal,vertical}=drawingViews[view],local=worldToLocalPoint(center,transform);
 const [a,b]=[horizontal,vertical].map(axis=>Math.hypot(...worldToLocalPoint(center.map((v,i)=>i===axis?v+radius:v) as Vec3,transform).map((v,i)=>v-local[i])));
 return Math.abs(a-b)<=1e-6*a?{center:local,radius:a}:undefined;
}

function bodyCurves(node:SolidNode,doc:CadDocument){
 if(node.kind==='cylinder'){
  const curves:Curve[]=[{source:'cylinder',center:[0,0],radius:node.radius,segments:node.segments}];
  return {plane:'XY' as const,start:-node.height/2,end:node.height/2,curves};
 }
 if(node.kind!=='extrusion'||typeof doc.sketches![node.sketchId].plane==='object')return;
 const {id:sketchId,profile}=doc.sketches![node.sketchId],profileId=profile.id;
 type Round={id:string;center?:readonly FeatureScalar[];radius:FeatureScalar;segments:number};
 const circles:readonly Round[]=profile.kind==='drawing'?drawnShapes(profile).flatMap((shape):readonly Round[]=>shape.kind==='circle'?[shape]:shape.kind==='region'?shape.loops.filter(loop=>loop.kind==='circle'):[]):profile.kind==='circle'?[profile]:profile.kind==='region'?profile.loops.filter(loop=>loop.kind==='circle'):[];
 const curves:Curve[]=circles.map(circle=>({
  source:{sketchId,profileId,anchor:'circle:'+circle.id},
  center:circle.center?[featureValue(circle.center[0],doc),featureValue(circle.center[1],doc)]:[0,0],
  radius:featureValue(circle.radius,doc),segments:circle.segments
 }));
 for(const outline of drawingOutlines(profile))for(const [i,bulge] of (outline.bulges??[]).entries()){
  const a=outline.points[i],b=outline.points[(i+1)%outline.points.length];
  const arc=sketchBulgeTessellation(a,b,bulge,outline.points.length);
  if(!arc)continue;
  const {center,radius,start,sweep,segments}=arc;
  curves.push({source:{sketchId,profileId,anchor:drawingArcId(outline,i)},center,radius,segments,arc:{start,sweep}});
 }
 if(!curves.length)return;
 const {plane,start,distance}=evaluateExtrusion(node,doc);
 return {plane,start,end:start+distance,curves};
}

function viewAxes(plane:SketchPlane,transform:Transform,view:View){
 const {horizontal,vertical,depth}=drawingViews[view];
 const basis=(x:number,y:number)=>rotatePoint(sketchPoint(plane,x,y,0).map((v,i)=>v*transform.scale[i]) as Vec3,transform.rotation);
 const u=basis(1,0),v=basis(0,1),scale=Math.hypot(...u),other=Math.hypot(...v);
 // Radius and arc length are meaningful only in a face-on, circular projection.
 if(Math.abs(u[depth])>scale*1e-8||Math.abs(v[depth])>other*1e-8||Math.abs(scale-other)>scale*1e-8)return;
 const handedness=Math.sign(u[horizontal]*v[vertical]-u[vertical]*v[horizontal]);
 const angle=(start:number)=>Math.atan2(u[vertical]*Math.cos(start)+v[vertical]*Math.sin(start),
  u[horizontal]*Math.cos(start)+v[horizontal]*Math.sin(start));
 return {scale,handedness,angle};
}

/** With `arcs` (the visible arcs of an exact drawing, per view), an authored curve is visible where an
 * exact arc of the same centre and radius is; otherwise where its tessellation chords are. */
export function assemblyDrawingCurves(
 doc:CadDocument,edges:AssemblyDrawingEdge[],paperPoint:(view:View,world:Vec3)=>SketchPoint,arcs?:PaperArc[][]
){
 const grouped=new Map<string,AssemblyDrawingEdge[][]>();
 for(const edge of edges){
  const {kind}=doc.nodes[edge.bodyId];
  if(kind!=='cylinder'&&kind!=='extrusion')continue;
  let views=grouped.get(edge.bodyId);
  if(!views){views=[[],[],[]];grouped.set(edge.bodyId,views);}
  views[edge.view].push(edge);
 }
 // An exact drawing draws circles as arcs, not as picked chords: every such body may have curves.
 if(arcs)for(const id of doc.roots){const {kind}=doc.nodes[id];if((kind==='cylinder'||kind==='extrusion')&&!grouped.has(id))grouped.set(id,[[],[],[]]);}
 const result:AssemblyDrawingCurve[]=[];
 for(const [bodyId,views] of grouped){
  const node=doc.nodes[bodyId],data=bodyCurves(node,doc);
  if(!data)continue;
  const {plane,start,end,curves}=data,{transform}=node;
  const world=([x,y]:SketchPoint,station:number)=>localToWorldPoint(sketchPoint(plane,x,y,station),transform);
  for(const [index,edges] of views.entries()){
   if(!edges.length&&!arcs?.[index]?.length)continue;
   const view=index as View,axes=viewAxes(plane,transform,view);
   if(!axes)continue;
   const {depth,near,horizontal}=drawingViews[view];
   const station=world([0,0],end)[depth]*near>world([0,0],start)[depth]*near?end:start;
   const candidates=indexVisibleChords(edges,horizontal);
   for(const curve of curves){
    const {center,radius,segments,source,arc}=curve;
    const angle=arc?.start??0,sweep=arc?.sweep??Math.PI*2;
    const samples=Array.from({length:segments+1},(_,i)=>{
     const a=angle+sweep*i/segments;
     return world([center[0]+radius*Math.cos(a),center[1]+radius*Math.sin(a)],station);
    });
    const visible=arcs?exactArcSegments(arcs[index]??[],paperPoint(view,world(center,station)),radius*axes.scale)
     :samples.slice(1).flatMap((b,i)=>candidates(samples[i],b));
    if(!visible.length)continue;
    const anchor:DrawingAnchorPoint={id:'curve',label:'',point:paperPoint(view,world(center,station)),radius:radius*axes.scale};
    if(arc)anchor.arc={start:axes.angle(arc.start),sweep:arc.sweep*axes.handedness};
    result.push({bodyId,view,source,anchor,visible,rims:[{center:world(center,station)},{center:world(center,station===end?start:end)}]});
   }
  }
 }
 return result;
}

const TAU=2*Math.PI;
/**
 * Circles and arcs of the exact B-rep seen face-on that no cylinder or sketch in `authored` describes:
 * holes and bosses of CAD Script bodies, combined bodies, imported solids. Circles of one body that
 * project onto each other (the two rims of a hole) are one, at the rim nearest to the viewer.
 */
export function exactDrawingCurves(doc:CadDocument,topology:readonly ExactNamedTopology[],authored:readonly AssemblyDrawingCurve[],
 paperPoint:(view:View,world:Vec3)=>SketchPoint,arcs:PaperArc[][]):AssemblyDrawingCurve[]{
 const result:AssemblyDrawingCurve[]=[];
 for(const body of topology){
  const transform=doc.nodes[body.id]?.transform;
  if(!transform)continue;
  // Which edges have an origin: circles by centre, radius and axis (a circle may be several arcs), others each.
  const circlesOf=new Map<string,Set<string>>();
  for(const stored of [false,true])for(const [i,{circle,faces}] of body.edges.entries()){
   const origin=exactEdgeOrigin(body,faces,stored);
   if(!origin)continue;
   const key=circle?[...circle.center,circle.radius,...circle.axis.map(Math.abs)].map(v=>(Math.round(v*1e5)/1e5+0).toFixed(5)).join():`edge ${i}`;
   const known=circlesOf.get(origin);if(known)known.add(key);else circlesOf.set(origin,new Set([key]));
  }
  for(const view of [0,1,2] as const){
   const {depth,near}=drawingViews[view];
   type Group={paper:SketchPoint;radius:number;rims:{center:Vec3;sweep:number;faces:Set<string|undefined>;origins:Set<string|undefined>;edges:(readonly number[])[]}[]};
   const groups:Group[]=[];
   for(const {circle,length,faces} of body.edges){
    if(!circle||!length||Math.abs(circle.axis[depth])<1-1e-9)continue;
    const center=[...circle.center] as Vec3,paper=paperPoint(view,center),{radius}=circle;
    let group=groups.find(item=>Math.hypot(item.paper[0]-paper[0],item.paper[1]-paper[1])<1e-5&&Math.abs(item.radius-radius)<=1e-6*Math.max(1,radius));
    if(!group){group={paper,radius,rims:[]};groups.push(group);}
    const rim=group.rims.find(item=>Math.abs(item.center[depth]-center[depth])<1e-5);
    if(rim){rim.sweep+=length/radius;rim.faces.add(exactEdgeFaces(body,faces));rim.origins.add(exactEdgeOrigin(body,faces));rim.edges.push(faces);}else group.rims.push({center,edges:[faces],sweep:length/radius,faces:new Set([exactEdgeFaces(body,faces)]),origins:new Set([exactEdgeOrigin(body,faces)])});
   }
   // An origin identifies a circle only when no other edge of the body has any part of it.
   /** The rim as documents before version 59 know it. */
   const was=(rim:Group['rims'][number]):DrawnIdentity['was']=>{
    const parts=rim.edges.map(faces=>exactEdgeWas(body,faces));if(!parts.length||parts.some(part=>!part?.faces))return undefined;
    const origins=parts.map(part=>part!.origin),known=origins.every(origin=>origin!==undefined&&(circlesOf.get(origin)?.size??0)===1);
    return {faces:[...new Set(parts.map(part=>part!.faces!))].sort().join('&'),...(known?{origin:[...new Set(origins)].sort().join('&')}:{}),sure:parts.every(part=>part!.sure)};
   };
   const single=(rim:Group['rims'][number])=>!rim.origins.has(undefined)&&[...rim.origins].every(origin=>(circlesOf.get(origin!)?.size??0)===1);
   for(const {paper,radius,rims} of groups){
    if(authored.some(curve=>curve.bodyId===body.id&&curve.view===view&&Math.hypot(curve.anchor.point[0]-paper[0],curve.anchor.point[1]-paper[1])<1e-5&&Math.abs(curve.anchor.radius!-radius)<=1e-6*Math.max(1,radius)))continue;
    const seen=(arcs[view]??[]).filter(arc=>sameCircle(arc,paper,radius));
    const visible=exactArcSegments(seen,paper,radius);
    if(!visible.length)continue;
    rims.sort((a,b)=>(b.center[depth]-a.center[depth])*near);
    const local=localCircle(rims[0].center,radius,view,transform);
    if(!local)continue;
    const full=rims.some(rim=>rim.sweep>=TAU-1e-4),longest=seen.reduce((best,arc)=>Math.abs(arc.sweep)>Math.abs(best.sweep)?arc:best);
    const named=rims.map(rim=>({center:rim.center,...(rim.faces.has(undefined)?{}:{faces:[...rim.faces].sort().join('&'),...(single(rim)?{origin:[...rim.origins].sort().join('&')}:{})}),was:was(rim)}));
    // A circle cut into more pieces than a saved reference holds cannot be identified later.
    if((named[0].faces?.length??0)>4000)continue;
    result.push({bodyId:body.id,view,source:{...local,...(named[0].faces?{faces:named[0].faces}:{}),...(named[0].origin?{origin:named[0].origin}:{})},visible,rims:named,
     anchor:{id:'curve',label:'',point:paper,radius,...(full?{}:{arc:{start:longest.start,sweep:longest.sweep}})}});
   }
  }
 }
 return result;
}

const sameCircle=(arc:PaperArc,center:SketchPoint,radius:number)=>
 Math.hypot(arc.center[0]-center[0],arc.center[1]-center[1])<=1e-3&&Math.abs(arc.radius-radius)<=Math.max(1e-6,radius*1e-6);

/** Chords on paper of the visible exact arcs with this centre (paper) and radius (model mm). */
function exactArcSegments(arcs:PaperArc[],center:SketchPoint,radius:number):Segment[]{
 const out:Segment[]=[];
 for(const arc of arcs){
  if(!sameCircle(arc,center,radius))continue;
  const steps=Math.max(2,Math.ceil(Math.abs(arc.sweep)/(Math.PI/24)));
  const at=(k:number):SketchPoint=>{const a=arc.start+arc.sweep*k/steps;return [arc.center[0]+arc.paperRadius*Math.cos(a),arc.center[1]+arc.paperRadius*Math.sin(a)];};
  for(let i=0;i<steps;i++)out.push([at(i),at(i+1)]);
 }
 return out;
}

/** Match authored tessellation chords against the visible segments from the projection worker. */
function indexVisibleChords(edges:AssemblyDrawingEdge[],axis:number){
 let tolerance=2e-4;
 for(const {world:[a,b]} of edges)tolerance=Math.max(tolerance,...a.map(p=>Math.abs(p)*2e-7),...b.map(p=>Math.abs(p)*2e-7));
 const key=(a:Vec3,b:Vec3)=>Math.floor((a[axis]+b[axis])/(2*tolerance));
 const bins=new Map<number,AssemblyDrawingEdge[]>();
 for(const edge of edges){
  const index=key(...edge.world),bin=bins.get(index);
  if(bin)bin.push(edge);
  else bins.set(index,[edge]);
 }
 const same=(a:Vec3,b:Vec3)=>a.every((v,i)=>Math.abs(v-b[i])<=tolerance);
 return (a:Vec3,b:Vec3)=>{
  const index=key(a,b),visible:Segment[]=[];
  for(const neighbor of [index-1,index,index+1])for(const {world:[from,to],visible:segment} of bins.get(neighbor)??[]){
   if((same(from,a)&&same(to,b))||(same(from,b)&&same(to,a)))visible.push(segment);
  }
  return visible;
 };
}

/** Whether a curve of the sheet is the one a dimension was saved on. */
export const matchesCurveSource=(curve:AssemblyDrawingCurve,source:AssemblyCurveSource,doc:CadDocument):boolean=>
 isAssemblyCircleSource(source)?matchesCircle(curve,source,doc):sameSource(curve.source,source);
const sameSource=(a:AssemblyCurveSource,b:AssemblyCurveSource)=>
 a==='cylinder'||b==='cylinder'||isAssemblyCircleSource(a)||isAssemblyCircleSource(b)?a===b:a.sketchId===b.sketchId&&a.profileId===b.profileId&&a.anchor===b.anchor;

/** Whether `curve` is drawn from the circle a dimension was saved on (see sameFeature): made by the same
 * operations, or with the same centre (within the mesh's accuracy), radius and faces. */
export function matchesCircle(curve:AssemblyDrawingCurve,circle:AssemblyCircleSource,doc:CadDocument):boolean{
 const transform=doc.nodes[curve.bodyId]?.transform;
 if(!transform)return false;
 const world=localToWorldPoint(circle.center,transform),local=localCircle(curve.rims[0].center,curve.anchor.radius!,curve.view,transform);
 return !!local&&curve.rims.some(rim=>sameFeature(circle,rim,()=>Math.abs(local.radius-circle.radius)<=1e-5*Math.max(1,circle.radius)&&
  rim.center.every((v,i)=>Math.abs(v-world[i])<=Math.max(2e-4,Math.abs(v)*2e-7)))!==false);
}
/** The names to store once a circle saved with face numbers that can change is confirmed (see facesRenumbered). */
export function renumberedRim(curve:AssemblyDrawingCurve,source:AssemblyCurveSource){
 if(!isAssemblyCircleSource(source))return undefined;
 const same=curve.rims.map(rim=>sameFeature(source,rim,()=>true)),found=same.includes(true)?-1:same.indexOf('check');
 return found<0?undefined:namesOf(curve.rims[found]);
}

export function supportsCurveDimension(curve:AssemblyDrawingCurve,kind:AssemblyCurveDimension['kind']){
 return kind==='radius'||(kind==='arc-length'?!!curve.anchor.arc&&!isAssemblyCircleSource(curve.source):!curve.anchor.arc);
}

export function addAssemblyCurveDimensions(page:DrawingLayout,doc:CadDocument,dimensions:AssemblyCurveDimension[]){
 for(const dimension of dimensions){
  const {source}=dimension;
  const curve=page.assemblyCurves?.find(curve=>curve.bodyId===dimension.bodyId&&curve.view===dimension.view&&
   matchesCurveSource(curve,source,doc)&&supportsCurveDimension(curve,dimension.kind));
  const drawing=curve?placeDrawingAnnotation({id:dimension.id,sketchId:'assembly',kind:dimension.kind,from:curve.anchor.id,at:dimension.at},
   'assembly',[curve.anchor],page.factor):undefined;
  if(!drawing){page.annotationIssues.push(dimension.id);continue;}
  const names=renumberedRim(curve!,source);
  if(names){(page.annotationWarnings??=[]).push(dimension.id);(page.annotationNames??={})[dimension.id]=[names];}
  addPlacedAnnotation(page,drawing);
 }
}
