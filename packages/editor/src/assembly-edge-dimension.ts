// SPDX-License-Identifier: BSD-3-Clause
import {bodyShapeKey,localToWorldPoint,worldToLocalPoint} from '@brickwright/cad-core';
import type {AssemblyEdgeDimension,CadDocument,EdgeIdentity,ExactEdgeFaces,SketchPoint,Vec3} from '@brickwright/cad-core';
import type {AssemblyProjection} from './assembly-drawing.js';
import {addPlacedAnnotation,placeDrawingAnnotation} from './drawing-annotation.js';
import type {DrawingLayout} from './drawing-page.js';
import {exactEdgeFaces,exactEdgeOrigin,exactEdgeWas,sameFeature} from './exact-drawing-projection.js';
import type {DrawnIdentity,ExactAssemblyProjection,ExactNamedTopology} from './exact-drawing-projection.js';
import {drawingViews} from './drawing-page.js';

export type AssemblyDrawingEdge={
 bodyId:string; view:AssemblyEdgeDimension['view']; world:[Vec3,Vec3];
 /** The named faces it lies between, where it comes from the exact B-rep. */
 faces?:ExactEdgeFaces;
 /** The operations that made them, where certain and where no other edge of the body has the same two. */
 origin?:string;
 was?:DrawnIdentity['was'];
 visible:[SketchPoint,SketchPoint]; projected:[SketchPoint,SketchPoint];
};

/** Origins that name one edge only: several edges between the same two faces cannot be told apart by them. */
export function uniqueOrigins(body:ExactNamedTopology,stored=false):(string|undefined)[]{
 const origins=body.edges.map(edge=>exactEdgeOrigin(body,edge.faces,stored)),count=new Map<string,number>();
 for(const origin of origins)if(origin)count.set(origin,(count.get(origin)??0)+1);
 return origins.map(origin=>origin&&count.get(origin)===1?origin:undefined);
}

export function assemblyDrawingEdges(projection:AssemblyProjection,placements:readonly (readonly [AssemblyProjection['views'][number],number,number])[],factor:number){
 const edges:AssemblyDrawingEdge[]=[];
 for(const [index,[view,left,bottom]] of placements.entries()){
  const {horizontal,vertical}=drawingViews[index],{origin}=projection;
  const point=(u:number,v:number):SketchPoint=>[left+u*factor,bottom+v*factor];
  const projected=(world:Vec3)=>point(world[horizontal]-origin[horizontal],world[vertical]-origin[vertical]);
  const {edgePicks:data}=view;
  for(let i=0;i<data.length;i+=11){
   const a:Vec3=[data[i+1],data[i+2],data[i+3]],b:Vec3=[data[i+4],data[i+5],data[i+6]];
   edges.push({bodyId:projection.bodyIds[data[i]],view:index as AssemblyDrawingEdge['view'],world:[a,b],
    visible:[point(data[i+7],data[i+8]),point(data[i+9],data[i+10])],projected:[projected(a),projected(b)]});
  }
 }
 return edges;
}

/**
 * Full circles of the exact B-rep seen from the side, which are drawn as straight lines (the top of a
 * boss in the front view): the line between the two outermost points, where it is visible. A rim on a
 * straight edge is drawn as that edge, so it is not listed; of several behind each other the nearest
 * to the viewer counts.
 */
export function exactRimEdges({topology,origin,lines}:ExactAssemblyProjection,
 placements:readonly (readonly [AssemblyProjection['views'][number],number,number])[],factor:number):AssemblyDrawingEdge[]{
 const result:AssemblyDrawingEdge[]=[],near=1e-4;
 for(const [index,[,left,bottom]] of placements.entries()){
  const drawn=lines[index].polylines.filter(line=>!line.hidden).flatMap(({points})=>points.slice(1).map((to,i)=>[points[i],to] as const));
  const view=index as AssemblyDrawingEdge['view'],{horizontal,vertical,depth,near:side}=drawingViews[view];
  const flat=(world:Vec3):SketchPoint=>[world[horizontal]-origin[horizontal],world[vertical]-origin[vertical]];
  const paper=([u,v]:SketchPoint):SketchPoint=>[left+u*factor,bottom+v*factor];
  const rims:{body:string;faces?:ExactEdgeFaces;origin?:string;was?:DrawnIdentity['was'];a:Vec3;b:Vec3;p:SketchPoint;q:SketchPoint;depth:number}[]=[];
  for(const body of topology){const origins=uniqueOrigins(body),stored=uniqueOrigins(body,true);for(const [i,{circle,length,faces}] of body.edges.entries()){
   if(!circle||!length||length<2*Math.PI*circle.radius*(1-1e-6)||Math.abs(circle.axis[depth])>1e-9)continue;
   // The diameter across the view: at right angles to the axis and to the line of sight.
   const along:Vec3=[0,0,0];along[horizontal]=-circle.axis[vertical];along[vertical]=circle.axis[horizontal];
   const size=Math.hypot(...along),end=(sign:number)=>circle.center.map((v,i)=>v+sign*circle.radius*along[i]/size) as Vec3;
   const a=end(-1),b=end(1),p=flat(a),q=flat(b),rim={body:body.id,faces:exactEdgeFaces(body,faces),origin:origins[i],was:exactEdgeWas(body,faces,!!stored[i]),a,b,p,q,depth:circle.center[depth]*side};
   const same=rims.findIndex(item=>item.body===rim.body&&((apart(item.p,p)<near&&apart(item.q,q)<near)||(apart(item.p,q)<near&&apart(item.q,p)<near)));
   if(same<0)rims.push(rim);else if(rims[same].depth<rim.depth)rims[same]=rim;
  }}
  for(const {body,faces,origin,was,a,b,p,q} of rims){
   const dx=q[0]-p[0],dy=q[1]-p[1],length=Math.hypot(dx,dy);
   if(length<1e-6)continue;
   const s=([u,v]:SketchPoint)=>((u-p[0])*dx+(v-p[1])*dy)/(length*length),off=([u,v]:SketchPoint)=>Math.abs((u-p[0])*dy-(v-p[1])*dx)/length;
   let visible:[SketchPoint,SketchPoint]|undefined,longest=1e-3;
   for(const [from,to] of drawn){
    if(off(from)>near||off(to)>near)continue;
    const lo=Math.max(0,Math.min(s(from),s(to))),hi=Math.min(1,Math.max(s(from),s(to)));
    if((hi-lo)*length>longest){longest=(hi-lo)*length;visible=[lo,hi].map(k=>paper([p[0]+k*dx,p[1]+k*dy])) as [SketchPoint,SketchPoint];}
   }
   if(visible)result.push({bodyId:body,view,world:[a,b],visible,projected:[paper(p),paper(q)],...(faces?{faces}:{}),...(origin?{origin}:{}),...(was?{was}:{})});
  }
 }
 return result;
}
const apart=(a:SketchPoint,b:SketchPoint)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

/** Gives the picked straight edges of exact bodies the names of the faces they lie between. */
export function nameExactEdges(edges:readonly AssemblyDrawingEdge[],topology:readonly ExactNamedTopology[]){
 const key=(body:string,a:readonly number[],b:readonly number[])=>body+'|'+[a,b].map(p=>p.map(v=>(Math.round(v*1e6)/1e6+0).toFixed(6)).join(',')).sort().join('|');
 const names=new Map<string,{faces:ExactEdgeFaces;origin?:string;was?:DrawnIdentity['was']}>();
 for(const body of topology){
  const origins=uniqueOrigins(body),stored=uniqueOrigins(body,true);
  for(const [i,{points,faces,circle}] of body.edges.entries()){
   const name=circle?undefined:exactEdgeFaces(body,faces);
   if(name)names.set(key(body.id,points.slice(0,3),points.slice(-3)),{faces:name,...(origins[i]?{origin:origins[i]}:{}),was:exactEdgeWas(body,faces,!!stored[i])});
  }
 }
 for(const edge of edges)Object.assign(edge,names.get(key(edge.bodyId,...edge.world)));
}

export function pickAssemblyEdge<T extends Pick<AssemblyDrawingEdge,'visible'>>(edges:T[],point:SketchPoint,tolerance:number){
 let picked:T|undefined,distance=tolerance;
 for(const edge of edges){
  const [a,b]=edge.visible,dx=b[0]-a[0],dy=b[1]-a[1];
  const span=dx*dx+dy*dy;
  if(!span)continue;
  const along=Math.max(0,Math.min(1,((point[0]-a[0])*dx+(point[1]-a[1])*dy)/span));
  const separation=Math.hypot(point[0]-a[0]-along*dx,point[1]-a[1]-along*dy);
  if(separation<distance){distance=separation;picked=edge;}
 }
 return picked;
}

export function saveAssemblyEdge(edge:AssemblyDrawingEdge,doc:CadDocument,at:SketchPoint,id:string):AssemblyEdgeDimension{
 const {bodyId,view}=edge,transform=doc.nodes[bodyId].transform;
 const [a,b]=edge.world;
 return {id,bodyId,view,at,endpoints:[worldToLocalPoint(a,transform),worldToLocalPoint(b,transform)]};
}

/** The visible edge a dimension was saved on, in a view of the sheet as it is now (see sameFeature): by
 * the operations that made its faces, or by its end points (body coordinates) and faces. */
export function findAssemblyEdge(page:DrawingLayout,doc:CadDocument,item:Pick<AssemblyEdgeDimension,'bodyId'|'view'|'endpoints'|'faces'|'origin'>):AssemblyDrawingEdge|undefined{
 const matches=(a:Vec3,b:Vec3)=>a.every((coordinate,i)=>
  Math.abs(coordinate-b[i])<=Math.max(2e-4,Math.abs(coordinate)*2e-7));
 const transform=doc.nodes[item.bodyId]?.transform;
 if(!transform)return undefined;
 const world=item.endpoints.map(point=>localToWorldPoint(point,transform));
 const found=(page.assemblyEdges??[]).filter(edge=>edge.bodyId===item.bodyId&&edge.view===item.view).map(edge=>({edge,same:sameFeature(item,edge,()=>
  (matches(edge.world[0],world[0])&&matches(edge.world[1],world[1]))||
  (matches(edge.world[1],world[0])&&matches(edge.world[0],world[1])))}));
 return (found.find(({same})=>same===true)??found.find(({same})=>same==='check'))?.edge;
}

/** An edge known only by its end points, on a body that has another shape than when it was chosen: the
 * edge there now may be another one. */
export const shapeChanged=(doc:CadDocument,bodyId:string,identity:EdgeIdentity)=>identity.shape!==undefined&&!!doc.nodes[bodyId]&&bodyShapeKey(doc,bodyId)!==identity.shape;

/** What a dimension stores of the edge or circle it is on. */
export const namesOf=(now:DrawnIdentity)=>({...(now.faces?{faces:now.faces}:{}),...(now.origin?{origin:now.origin}:{})});
/** Whether a dimension was saved with face numbers that name another edge now (see sameFeature): its edge has to be confirmed. */
export const facesRenumbered=(saved:{faces?:string;origin?:string},now:DrawnIdentity|undefined)=>!!now&&sameFeature(saved,now,()=>true)==='check';
export function addAssemblyEdgeDimensions(page:DrawingLayout,doc:CadDocument,dimensions:AssemblyEdgeDimension[]){
 for(const item of dimensions){
  const edge=findAssemblyEdge(page,doc,item);
  const drawing=edge?placeDrawingAnnotation({id:item.id,sketchId:'assembly',kind:'aligned',from:'a',to:'b',at:item.at},
   'assembly',edge.projected.map((point,index)=>({id:index?'b':'a',point,label:''})),page.factor):undefined;
  if(!drawing){page.annotationIssues.push(item.id);continue;}
  if(shapeChanged(doc,item.bodyId,item)||facesRenumbered(item,edge))(page.annotationWarnings??=[]).push(item.id);
  if(facesRenumbered(item,edge))(page.annotationNames??={})[item.id]=[namesOf(edge!)];
  addPlacedAnnotation(page,drawing);
 }
}
