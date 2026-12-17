// SPDX-License-Identifier: BSD-3-Clause
import {t} from './i18n.js';
import {newId} from './document.js';
import type {FeatureScalar} from './features.js';
import type {SketchOutlineProfile} from './sketch-region.js';
import {isSketchPoint,sketchBulgeArc} from './sketch-outline.js';
import type {SketchPoint} from './sketch-outline.js';

/** Document version 76: extended sketch constraints (angle, concentric, midpoint, symmetric). */
export const EXTENDED_SKETCH_CONSTRAINTS_DOCUMENT_VERSION = 76;

export type OutlineRule<Edge,Length,Vertex=Edge extends [string,string]?string:number> =
 {kind:'horizontal'|'vertical';edge:Edge} |
 {kind:'length';edge:Edge;length:Length} |
 {kind:'parallel'|'perpendicular'|'equal';edge:Edge;other:Edge} |
 {kind:'angle';edge:Edge;other:Edge;angle:Length} |
 {kind:'concentric';edge:Edge;other:Edge;bulge?:number;otherBulge?:number} |
 {kind:'midpoint';point:Vertex;edge:Edge} |
 {kind:'symmetric';point:Vertex;otherPoint:Vertex;axis:Edge};

export function needsExtendedSketchConstraintsVersion(relations:readonly {kind:string}[]|undefined):boolean{
 return Boolean(relations?.some(r=>r.kind==='angle'||r.kind==='concentric'||r.kind==='midpoint'||r.kind==='symmetric'));
}

const arcSweeps=['ccw-minor','cw-minor','ccw-major','cw-major'] as const;
export type OutlineArcSweep=(typeof arcSweeps)[number];
type ArcRadius<Edge,Dimension>={kind:'radius';edge:Edge;radius:Dimension;sweep:OutlineArcSweep};
type ArcTangent<Edge>={kind:'tangent'|'arc-tangent';edge:Edge;other:Edge};
type CurveRule<Edge,Dimension>=ArcRadius<Edge,Dimension>|ArcTangent<Edge>;
type ResolvedArcRadius=ArcRadius<number,number>;
type ResolvedCurveRule=CurveRule<number,number>;
export type OutlineRelation=OutlineRule<[string,string],FeatureScalar>|CurveRule<[string,string],FeatureScalar>;
export type OutlineDragTarget={index:number;point:SketchPoint};
export type OutlineSolveRequest={points:SketchPoint[];constraints:OutlineRule<number,number>[]};
export const maxConstrainedOutlinePoints=32;
export const maxOutlineRelations=48;

export function outlineArcSweep(bulge:number):OutlineArcSweep{
 return bulge>0?(bulge>1?'ccw-major':'ccw-minor'):(bulge< -1?'cw-major':'cw-minor');
}

export function outlineBulgesForRadii(points:SketchPoint[],bulges:number[]|undefined,radii:readonly ResolvedArcRadius[]):number[]|undefined{
 if(!radii.length)return bulges;
 const result=bulges?.slice()??points.map(()=>0);
 for(const {edge,radius,sweep} of radii){
  const a=points[edge],b=points[(edge+1)%points.length];
  const halfChord=Math.hypot(b[0]-a[0],b[1]-a[1])/2;
  if(halfChord-radius>1e-8+radius*1e-12)throw new Error(t('The arc radius must be at least half its chord length.'));
  const ratio=Math.min(1,halfChord/radius);
  const minor=ratio/(1+Math.sqrt((1-ratio)*(1+ratio)));
  const magnitude=sweep.endsWith('major')?1/minor:minor;
  if(!(magnitude>0&&magnitude<=10000))throw new Error(t('Rounded outline exceeds the curve size or detail limit.'));
  result[edge]=sweep.startsWith('cw-')?-magnitude:magnitude;
 }
 return result;
}

export function outlineSegmentsAdjoin(first:number,second:number,count:number):boolean{
 return (first+1)%count===second||(second+1)%count===first;
}

export function outlineBulgesForCurves(points:SketchPoint[],bulges:number[]|undefined,curves:readonly ResolvedCurveRule[]):number[]|undefined{
 const radii=curves.filter(rule=>rule.kind==='radius');
 const withRadii=outlineBulgesForRadii(points,bulges,radii);
 const tangencies=curves.filter(rule=>rule.kind!=='radius');
 if(!tangencies.length)return withRadii;
 const result=withRadii?.slice()??points.map(()=>0);
 const count=points.length,radiusByEdge=new Map(radii.map(rule=>[rule.edge,rule]));
 const pending=new Map<number,ArcTangent<number>[]>();
 for(const rule of tangencies){
  const group=pending.get(rule.edge);
  if(group)group.push(rule);
  else pending.set(rule.edge,[rule]);
 }
 const visiting=new Set<number>();
 const curved=new Set(curves.map(rule=>rule.edge));
 const direction=(index:number)=>{
  const a=points[index],b=points[(index+1)%count];
  return Math.atan2(b[1]-a[1],b[0]-a[0]);
 };
 const incompatible=()=>new Error(t('The arc radius or the other tangent conflicts with this tangent.'));
 function solveEdge(edge:number):number{
  const rules=pending.get(edge);
  if(!rules)return result[edge];
  if(visiting.has(edge))throw new Error(t('Arc tangency cannot contain a cycle. Keep one arc as the reference.'));
  visiting.add(edge);
  let solved:number|undefined;
  for(const {kind,other} of rules){
   if(kind==='tangent'&&(!outlineSegmentsAdjoin(edge,other,count)||bulges?.[other]||curved.has(other)))
    throw new Error(t('Choose an adjoining straight segment for tangency.'));
   const referenceBulge=kind==='arc-tangent'?solveEdge(other):0;
   if(kind==='arc-tangent'&&(!outlineSegmentsAdjoin(edge,other,count)||!referenceBulge))
    throw new Error(t('Choose an adjoining arc as the tangent reference.'));
   const atEnd=(edge+1)%count===other;
   // The tangent at the reference start or end is its chord direction minus or plus half its sweep.
   const reference=direction(other)+(atEnd?-2:2)*Math.atan(referenceBulge);
   const delta=atEnd?reference-direction(edge):direction(edge)-reference;
   const bulge=Math.tan(Math.atan2(Math.sin(delta),Math.cos(delta))/2);
   if(!(Math.abs(bulge)>1e-10&&Math.abs(bulge)<=10000))
    throw new Error(t('This join cannot form a curved tangent arc. Adjust the adjoining segments.'));
   if(solved!==undefined&&Math.abs(Math.atan(solved)-Math.atan(bulge))>1e-8)throw incompatible();
   solved??=bulge;
  }
  const bulge=solved!,radius=radiusByEdge.get(edge);
  if(radius){
   const arc=sketchBulgeArc(points[edge],points[(edge+1)%count],bulge);
   if(!arc||Math.abs(arc.radius-radius.radius)>1e-6+radius.radius*1e-12||
    (bulge<0)!==radius.sweep.startsWith('cw-')||
    (Math.abs(Math.abs(bulge)-1)>1e-8&&outlineArcSweep(bulge)!==radius.sweep))throw incompatible();
  }
  result[edge]=bulge;
  pending.delete(edge);
  visiting.delete(edge);
  return bulge;
 }
 for(const edge of pending.keys())solveEdge(edge);
 return result;
}

export function outlineCurvesSatisfied(points:SketchPoint[],bulges:number[]|undefined,curves:readonly ResolvedCurveRule[]):boolean{
 if(!curves.length)return true;
 try{
  const expected=outlineBulgesForCurves(points,bulges,curves)!;
  return curves.every(({edge})=>Math.abs((bulges?.[edge]??0)-expected[edge])<=Math.abs(expected[edge])*1e-9);
 }catch{return false;}
}

export function isOutlineCurveRule<Edge,Dimension>(rule:OutlineRule<Edge,Dimension>|CurveRule<Edge,Dimension>):rule is CurveRule<Edge,Dimension>{
 return rule.kind==='radius'||rule.kind==='tangent'||rule.kind==='arc-tangent';
}

export function outlineSatisfiesRelations(request:OutlineSolveRequest,points:SketchPoint[]):boolean{
 if(!Array.isArray(points)||points.length!==request.points.length||!points.every(isSketchPoint)||
   points[0].some((value,axis)=>value!==request.points[0][axis]))return false;
 const tolerance=1e-6;
 const edges=points.map(([x,y],index)=>{
  const next=points[(index+1)%points.length],dx=next[0]-x,dy=next[1]-y;
  return {dx,dy,length:Math.hypot(dx,dy)};
 });
 return request.constraints.every(constraint=>{
  switch(constraint.kind){
   case 'horizontal':return Math.abs(edges[constraint.edge].dy)<=tolerance;
   case 'vertical':return Math.abs(edges[constraint.edge].dx)<=tolerance;
   case 'length':return Math.abs(edges[constraint.edge].length-constraint.length)<=tolerance;
   case 'midpoint':{
    const a=points[constraint.edge],b=points[(constraint.edge+1)%points.length],p=points[constraint.point];
    return Math.hypot(p[0]-(a[0]+b[0])/2,p[1]-(a[1]+b[1])/2)<=1e-5;
   }
   case 'symmetric':{
    const q1=points[constraint.point],q2=points[constraint.otherPoint];
    const a=points[constraint.axis],b=points[(constraint.axis+1)%points.length];
    const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
    if(len<=tolerance)return false;
    const mx=(q1[0]+q2[0])/2,my=(q1[1]+q2[1])/2;
    const onAxis=Math.abs((mx-a[0])*dy-(my-a[1])*dx)/len;
    const perp=Math.abs((q2[0]-q1[0])*dx+(q2[1]-q1[1])*dy)/len;
    return onAxis<=1e-5&&perp<=1e-5;
   }
   case 'concentric':{
    const b1=constraint.bulge,b2=constraint.otherBulge;
    if(!b1||!b2)return false;
    const arc1=sketchBulgeArc(points[constraint.edge],points[(constraint.edge+1)%points.length],b1);
    const arc2=sketchBulgeArc(points[constraint.other],points[(constraint.other+1)%points.length],b2);
    if(!arc1||!arc2)return false;
    return Math.hypot(arc1.center[0]-arc2.center[0],arc1.center[1]-arc2.center[1])<=1e-5;
   }
   case 'angle':{
    const a=edges[constraint.edge],b=edges[constraint.other],norm=a.length*b.length;
    if(norm<=tolerance*tolerance)return false;
    const sin=Math.abs(a.dx*b.dy-a.dy*b.dx)/norm,cos=(a.dx*b.dx+a.dy*b.dy)/norm;
    const measured=Math.atan2(sin,cos),target=constraint.angle*Math.PI/180;
    return Math.abs(measured-target)<=1e-5;
   }
   default:{
    const a=edges[constraint.edge],b=edges[constraint.other];
    if(constraint.kind==='equal')return Math.abs(a.length-b.length)<=tolerance;
    const norm=a.length*b.length;
    if(norm<=tolerance*tolerance)return false;
    const residual=constraint.kind==='parallel'?a.dx*b.dy-a.dy*b.dx:a.dx*b.dx+a.dy*b.dy;
    return Math.abs(residual/norm)<=tolerance;
   }
  }
 });
}

export function outlineRelationsForSolve(
 profile:Pick<SketchOutlineProfile,'points'|'bulges'|'vertexIds'|'relations'>,
 resolveLength:(length:FeatureScalar)=>number,
 resolveAngle:(angle:FeatureScalar)=>number=resolveLength
):(OutlineRule<number,number>|ResolvedCurveRule)[]{
 const {points,bulges,vertexIds,relations}=profile;
 if(relations===undefined)return [];
 const invalid=()=>new Error(t('Invalid outline constraint definitions.'));
 if(!Array.isArray(points)||points.length<3||points.length>maxConstrainedOutlinePoints||!points.every(isSketchPoint)||
  !Array.isArray(vertexIds)||vertexIds.length!==points.length||
  !Array.isArray(relations)||!relations.length||relations.length>maxOutlineRelations)throw invalid();
 const indexById=new Map(vertexIds.map((id,index)=>[id,index]));
 const radiusEdges=new Set<number>();
 const tangentPairs=new Set<string>();
 const dimension=(value:FeatureScalar)=>{
  if(typeof value!=='number'&&(typeof value!=='string'||!value.trim()||value.length>160))throw invalid();
  const length=resolveLength(value);
  if(!Number.isFinite(length)||length<.01||length>100000)throw new Error(t('Dimension must be between 0.01 and 100000 mm'));
  return length;
 };
 const angleDimension=(value:FeatureScalar)=>{
  if(typeof value!=='number'&&(typeof value!=='string'||!value.trim()||value.length>160))throw invalid();
  const deg=resolveAngle(value);
  if(!Number.isFinite(deg)||deg<.01||deg>179.99)throw new Error(t('Angle must be between 0.01 and 179.99°'));
  return deg;
 };
 const vertexIndex=(id:unknown)=>{
  if(typeof id!=='string')throw invalid();
  const index=indexById.get(id);
  if(index===undefined)throw invalid();
  return index;
 };
 const indexOf=(edge:unknown)=>{
  if(!Array.isArray(edge)||edge.length!==2||edge.some(id=>typeof id!=='string'))throw invalid();
  const index=indexById.get(edge[0]);
  if(index===undefined||edge[1]!==vertexIds[(index+1)%points.length])throw invalid();
  return index;
 };
 return Array.from(relations,relation=>{
  if(!relation||typeof relation!=='object'||Array.isArray(relation))throw invalid();
  switch(relation.kind){
   case 'horizontal':
   case 'vertical':return {kind:relation.kind,edge:indexOf(relation.edge)};
   case 'length':return {kind:relation.kind,edge:indexOf(relation.edge),length:dimension(relation.length)};
   case 'angle':{
    const edge=indexOf(relation.edge),other=indexOf(relation.other);
    if(edge===other)throw invalid();
    return {kind:'angle',edge,other,angle:angleDimension(relation.angle)};
   }
   case 'concentric':{
    const edge=indexOf(relation.edge),other=indexOf(relation.other);
    if(edge===other)throw invalid();
    const bulge=bulges?.[edge],otherBulge=bulges?.[other];
    if(!bulge||!otherBulge)throw new Error(t('Concentric requires two curved (arc) segments.'));
    return {kind:'concentric',edge,other,bulge,otherBulge};
   }
   case 'midpoint':{
    const point=vertexIndex(relation.point),edge=indexOf(relation.edge);
    if(point===edge||point===(edge+1)%points.length)throw new Error(t('Choose a vertex that is not an endpoint of the segment.'));
    return {kind:'midpoint',point,edge};
   }
   case 'symmetric':{
    const point=vertexIndex(relation.point),otherPoint=vertexIndex(relation.otherPoint),axis=indexOf(relation.axis);
    if(point===otherPoint)throw new Error(t('Choose two different vertices for symmetry.'));
    return {kind:'symmetric',point,otherPoint,axis};
   }
   case 'radius':{
    const edge=indexOf(relation.edge);
    if(!arcSweeps.includes(relation.sweep))throw invalid();
    if(radiusEdges.has(edge))throw new Error(t('An arc can have only one driving radius.'));
    radiusEdges.add(edge);
    return {kind:relation.kind,edge,radius:dimension(relation.radius),sweep:relation.sweep};
   }
   case 'tangent':
   case 'arc-tangent':{
    const edge=indexOf(relation.edge),other=indexOf(relation.other),key=`${edge}:${other}`;
    if(!outlineSegmentsAdjoin(edge,other,points.length))
     throw new Error(t(relation.kind==='tangent'?'Choose an adjoining straight segment for tangency.':'Choose an adjoining arc as the tangent reference.'));
    if(tangentPairs.has(key))throw new Error(t('This tangent is already defined.'));
    tangentPairs.add(key);
    return {kind:relation.kind,edge,other};
   }
   case 'parallel':
   case 'perpendicular':
   case 'equal':{
    const edge=indexOf(relation.edge),other=indexOf(relation.other);
    if(edge===other)throw invalid();
    return {kind:relation.kind,edge,other};
   }
   default:throw invalid();
  }
 });
}

/** Infer exact, non-conflicting geometric constraints from an imported closed outline (DXF / SVG, P18). */
export function inferOutlineConstraints(
 profile:Pick<SketchOutlineProfile,'points'|'bulges'|'vertexIds'>
):{vertexIds:string[];relations:OutlineRelation[]}|undefined{
 const {points,bulges}=profile,count=points.length;
 if(count<3||count>maxConstrainedOutlinePoints)return undefined;
 const vertexIds=profile.vertexIds?.length===count?profile.vertexIds.slice():Array.from({length:count},newId);
 const seg=(i:number):[string,string]=>[vertexIds[i],vertexIds[(i+1)%count]];
 const edges=points.map(([x,y],i)=>{
  const next=points[(i+1)%count],dx=next[0]-x,dy=next[1]-y,length=Math.hypot(dx,dy);
  return {dx,dy,length,bulge:bulges?.[i]??0};
 });
 const relations:OutlineRelation[]=[];
 const push=(r:OutlineRelation)=>{if(relations.length<maxOutlineRelations)relations.push(r);};
 const tol=1e-6;
 const axisAligned=new Set<number>();
 // 1. Horizontal and vertical straight segments
 for(let i=0;i<count;i++){
  const e=edges[i];
  if(e.bulge||e.length<=tol)continue;
  if(Math.abs(e.dy)<=tol){push({kind:'horizontal',edge:seg(i)});axisAligned.add(i);}
  else if(Math.abs(e.dx)<=tol){push({kind:'vertical',edge:seg(i)});axisAligned.add(i);}
 }
 // 2. Parallel and perpendicular pairs on non-axis-aligned straight segments
 const parallelSeen=new Set<number>();
 for(let i=0;i<count;i++){
  const a=edges[i];
  if(a.bulge||a.length<=tol||axisAligned.has(i))continue;
  for(let j=i+1;j<count;j++){
   const b=edges[j];
   if(b.bulge||b.length<=tol||axisAligned.has(j))continue;
   const norm=a.length*b.length;
   if(!parallelSeen.has(j)&&Math.abs(a.dx*b.dy-a.dy*b.dx)/norm<=tol){
    push({kind:'parallel',edge:seg(i),other:seg(j)});
    parallelSeen.add(j);
   }else if(outlineSegmentsAdjoin(i,j,count)&&Math.abs(a.dx*b.dx+a.dy*b.dy)/norm<=tol){
    push({kind:'perpendicular',edge:seg(i),other:seg(j)});
   }
  }
 }
 // 3. Equal lengths on straight segments (chained to first representative of each length)
 const lengthLeader:number[]=[];
 for(let i=0;i<count;i++){
  const a=edges[i];
  if(a.bulge||a.length<=tol)continue;
  const leader=lengthLeader.find(k=>Math.abs(edges[k].length-a.length)<=tol);
  if(leader!==undefined)push({kind:'equal',edge:seg(leader),other:seg(i)});
  else lengthLeader.push(i);
 }
 // 4. Concentric arcs (curved segments sharing the same center)
 const arcCenters:{index:number;center:SketchPoint}[]=[];
 for(let i=0;i<count;i++){
  if(!edges[i].bulge)continue;
  const arc=sketchBulgeArc(points[i],points[(i+1)%count],edges[i].bulge);
  if(!arc)continue;
  const leader=arcCenters.find(c=>Math.hypot(c.center[0]-arc.center[0],c.center[1]-arc.center[1])<=1e-5);
  if(leader)push({kind:'concentric',edge:seg(leader.index),other:seg(i)});
  else arcCenters.push({index:i,center:arc.center});
 }
 if(!relations.length)return undefined;
 const rules=outlineRelationsForSolve({points,bulges,vertexIds,relations},v=>Number(v),v=>Number(v));
 const request:OutlineSolveRequest={points,constraints:rules.filter(r=>!isOutlineCurveRule(r))};
 if(!outlineSatisfiesRelations(request,points))return undefined;
 return {vertexIds,relations};
}
