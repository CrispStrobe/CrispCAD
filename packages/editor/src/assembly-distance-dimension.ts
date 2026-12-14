// SPDX-License-Identifier: BSD-3-Clause
// Distances on assembly sheets (document version 57): along x or y of the sheet between two straight
// edges that run across that direction, two circle centres, or one of each. And the list of everything
// on a sheet that a dimension can be attached to, which the drawing dialog and `drawing anchors` share.
//
// An end on a cylinder's or sketch's circle is saved as that circle and follows it. Any other edge or
// circle is saved as its geometry in the body's coordinates and, on exact sheets, the two faces it lies
// between and the operations that made them, and is looked up among the visible ones of every new
// layout. While the script or primitive is the same one, an edge or circle made by the same operations is
// followed wherever it moved, and another one at its old place is not taken for it. Where that cannot be
// decided, its geometry and faces must both be unchanged; otherwise the dimension is unavailable.
import {bodyShapeKey,drawingCircleAnchorId,drawingEdgeAnchorId,drawingViewAxes,t,worldToLocalPoint} from '@brickwright/cad-core';
import type {AssemblyDistanceAnchor,AssemblyDistanceDimension,CadDocument,DrawingAssemblyAnchor,EdgeIdentity,SketchPoint,Vec3} from '@brickwright/cad-core';
import {localCircle,matchesCurveSource,supportsCurveDimension,renumberedRim} from './assembly-curve-dimension.js';
import type {AssemblyDrawingCurve} from './assembly-curve-dimension.js';
import {facesRenumbered,findAssemblyEdge,namesOf,shapeChanged} from './assembly-edge-dimension.js';
import type {AssemblyDrawingEdge} from './assembly-edge-dimension.js';
import {addPlacedAnnotation,dimensionText,placeDrawingAnnotation} from './drawing-annotation.js';
import type {DrawingLayout} from './drawing-page.js';

type View=AssemblyDistanceDimension['view'];
export type DistanceAxis=AssemblyDistanceDimension['axis'];

/** Whether an edge has one position along a direction of the sheet: it runs across it. */
const crosses=(edge:AssemblyDrawingEdge,axis:DistanceAxis)=>{
 const index=drawingViewAxes[edge.view][axis==='x'?0:1],other=drawingViewAxes[edge.view][axis==='x'?1:0],[a,b]=edge.world;
 return Math.abs(a[index]-b[index])<=1e-5*Math.max(1,Math.abs(a[other]-b[other]))&&Math.abs(a[other]-b[other])>1e-4;
};

/** Where an end of a distance is on paper now, or undefined when its edge or circle is gone. */
function resolveDistanceAnchor(page:DrawingLayout,doc:CadDocument,anchor:AssemblyDistanceAnchor,view:View,axis:DistanceAxis,at:SketchPoint):{point:SketchPoint;radius?:number;names?:ReturnType<typeof namesOf>}|undefined{
 if('edge' in anchor){
  const edge=findAssemblyEdge(page,doc,{bodyId:anchor.bodyId,view,endpoints:anchor.edge,faces:anchor.faces,origin:anchor.origin});
  if(!edge||!crosses(edge,axis))return undefined;
  // The extension line starts at the end of the edge nearer to the dimension line.
  const along=axis==='x'?1:0,[a,b]=edge.projected,names=facesRenumbered(anchor,edge)?{names:namesOf(edge)}:{};
  return Math.abs(a[along]-at[along])<=Math.abs(b[along]-at[along])?{point:a,...names}:{point:b,...names};
 }
 const curve=page.assemblyCurves?.find(curve=>curve.bodyId===anchor.bodyId&&curve.view===view&&matchesCurveSource(curve,anchor.curve,doc));
 return curve&&{point:curve.anchor.point,radius:curve.anchor.radius,names:renumberedRim(curve,anchor.curve)};
}

export function addAssemblyDistanceDimensions(page:DrawingLayout,doc:CadDocument,dimensions:readonly AssemblyDistanceDimension[]){
 const marked=new Set<string>();
 for(const item of dimensions){
  const ends=[item.from,item.to].map(anchor=>resolveDistanceAnchor(page,doc,anchor,item.view,item.axis,item.at));
  const [a,b]=ends,drawing=a&&b?placeDrawingAnnotation({id:item.id,sketchId:'assembly',kind:item.axis==='x'?'linear-x':'linear-y',from:'a',to:'b',at:item.at},
   'assembly',[{id:'a',label:'',point:a.point},{id:'b',label:'',point:b.point}],page.factor):undefined;
  if(!drawing){page.annotationIssues.push(item.id);continue;}
  // A measured centre gets its centre mark.
  for(const end of ends)if(end?.radius!==undefined){
   const [x,y]=end.point,arm=Math.min(3,end.radius*page.factor*.5+.6),key=x.toFixed(3)+','+y.toFixed(3);
   if(marked.has(key))continue;
   marked.add(key);
   page.paths.push({stroke:'center',points:[[x-arm,y],[x+arm,y]]},{stroke:'center',points:[[x,y-arm],[x,y+arm]]});
  }
  const renamed=ends.map(end=>end?.names);
  if(renamed.some(Boolean)||[item.from,item.to].some(anchor=>'edge' in anchor&&shapeChanged(doc,anchor.bodyId,anchor)))(page.annotationWarnings??=[]).push(item.id);
  if(renamed.some(Boolean))(page.annotationNames??={})[item.id]=renamed;
  addPlacedAnnotation(page,drawing);
 }
}

/** An anchor with where it is on paper, for picking in the dialog. */
export type PickableAnchor=DrawingAssemblyAnchor&{visible:[SketchPoint,SketchPoint][]};
const cache=new WeakMap<DrawingLayout,PickableAnchor[]>();
const axisNames=['x','y','z'] as const;

/** Every visible straight edge, circle and arc of an assembly sheet, by view, body, kind and place. */
export function drawingAssemblyAnchors(page:DrawingLayout,doc:CadDocument):PickableAnchor[]{
 const known=cache.get(page);
 if(known)return known;
 const found=new Map<string,PickableAnchor>(),shapes=new Map<string,string>();
 const shapeOf=(id:string)=>{let key=shapes.get(id);if(!key)shapes.set(id,key=bodyShapeKey(doc,id));return key;};
 const name=(bodyId:string)=>doc.nodes[bodyId]?.name??bodyId,views=[t('Top view'),t('Front view'),t('Right view')];
 const add=(anchor:PickableAnchor)=>{const same=found.get(anchor.id);if(same)same.visible.push(...anchor.visible);else found.set(anchor.id,anchor);};
 for(const edge of page.assemblyEdges??[]){
  const transform=doc.nodes[edge.bodyId]?.transform;
  if(!transform)continue;
  const identity:EdgeIdentity=edge.faces?{faces:edge.faces,...(edge.origin?{origin:edge.origin}:{})}:{shape:shapeOf(edge.bodyId)};
  const endpoints=edge.world.map(point=>worldToLocalPoint(point,transform)) as [Vec3,Vec3],[h,v]=drawingViewAxes[edge.view],[a,b]=edge.world;
  const length=dimensionText(Math.hypot(b[h]-a[h],b[v]-a[v])),vertical=crosses(edge,'x'),horizontal=crosses(edge,'y');
  const text=vertical?t`vertical edge ${length} mm at ${axisNames[h]} ${dimensionText(a[h])}`
   :horizontal?t`horizontal edge ${length} mm at ${axisNames[v]} ${dimensionText(a[v])}`:t`slanted edge ${length} mm`;
  add({id:drawingEdgeAnchorId(edge.bodyId,edge.view,endpoints),label:`${text} · ${name(edge.bodyId)} · ${views[edge.view]}`,kind:'edge',bodyId:edge.bodyId,view:edge.view,
   world:[a,b],axes:vertical?['x']:horizontal?['y']:[],distance:{bodyId:edge.bodyId,edge:endpoints,...identity},endpoints,identity,visible:[edge.visible]});
 }
 for(const curve of page.assemblyCurves??[]){
  const transform=doc.nodes[curve.bodyId]?.transform,radius=curve.anchor.radius!,local=transform&&localCircle(curve.rims[0].center,radius,curve.view,transform);
  if(!local)continue;
  const arc=!!curve.anchor.arc,[h,v]=drawingViewAxes[curve.view],{center}=curve.rims[0];
  const place=`${axisNames[h]} ${dimensionText(center[h])}, ${axisNames[v]} ${dimensionText(center[v])}`;
  add({id:drawingCircleAnchorId(curve.bodyId,curve.view,local.center,local.radius,arc),
   label:`${arc?t`arc R${dimensionText(radius)} around ${place}`:t`circle Ø${dimensionText(2*radius)} at ${place}`} · ${name(curve.bodyId)} · ${views[curve.view]}`,
   kind:arc?'arc':'circle',bodyId:curve.bodyId,view:curve.view,world:[center],radius,axes:['x','y'],distance:{bodyId:curve.bodyId,curve:curve.source},
   source:curve.source,curveKinds:(['radius','diameter','arc-length'] as const).filter(kind=>supportsCurveDimension(curve,kind)),visible:[...curve.visible]});
 }
 const bodies=new Map(doc.roots.map((id,i)=>[id,i])),rank=(anchor:PickableAnchor)=>anchor.kind==='edge'?0:1;
 const place=(anchor:PickableAnchor)=>{const [h,v]=drawingViewAxes[anchor.view];return [anchor.world[0][h],anchor.world[0][v]].map(value=>Math.round(value*1e4)/1e4);};
 const anchors=[...found.values()].sort((a,b)=>a.view-b.view||(bodies.get(a.bodyId)??0)-(bodies.get(b.bodyId)??0)||rank(a)-rank(b)||
  place(a)[0]-place(b)[0]||place(a)[1]-place(b)[1]||(a.radius??0)-(b.radius??0)||(a.id<b.id?-1:1));
 cache.set(page,anchors);
 return anchors;
}
export type {AssemblyDrawingCurve};
