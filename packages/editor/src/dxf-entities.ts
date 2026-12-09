// SPDX-License-Identifier: BSD-3-Clause
// DXF entities beyond the native LINE, ARC, CIRCLE and LWPOLYLINE path of
// import-sketch-dxf.ts: ELLIPSE, SPLINE, HATCH, SOLID, POLYLINE and INSERT,
// and every entity inside a block. Each becomes curve pieces (dxf-curves.ts),
// either in an object plane or as world points that the sketch frame projects.
import {t} from '@brickwright/cad-core';
import type {SketchPoint,Vec3} from '@brickwright/cad-core';
import {dxfInsertCopies,resolveDxfBlock} from './dxf-blocks.js';
import type {DxfBlock} from './dxf-blocks.js';
import {dxfCircle,dxfConic,dxfSplineEnds,mapDxfPrim} from './dxf-curves.js';
import type {DxfAffine,DxfPrim,DxfSpline} from './dxf-curves.js';
import {dxfFields,dxfInvalid} from './dxf-fields.js';
import type {DxfEntityRecord} from './dxf-fields.js';
import {readDxfHatch} from './dxf-hatch.js';
import type {DxfGroup} from './dxf-layer-tables.js';
import {dxfObjectPlane} from './dxf-sketch-plane.js';
import type {DxfObjectPlane} from './dxf-sketch-plane.js';
import {interpolateClosedFitSpline,interpolateFitPoints} from './dxf-spline-fit.js';

type P=SketchPoint;
export type DxfGeometry={closed:DxfPrim[][];open:DxfPrim[]};
/** Geometry in an object plane's 2D coordinates, or world points with a builder that projects them. */
export type DxfPiece=({plane:DxfObjectPlane}&DxfGeometry)|{points:Vec3[];build:(project:(point:Vec3)=>P)=>DxfGeometry};
export type DxfReadContext={
 scale:number;unsupported:()=>Error;blocks:ReadonlyMap<string,DxfBlock>;
 stack:readonly string[];cache:Map<string,DxfGeometry>;
};

/** Entity kinds the importer reads. */
export const dxfGeometryKinds=['LINE','ARC','CIRCLE','LWPOLYLINE','ELLIPSE','SPLINE','HATCH','SOLID','POLYLINE','INSERT'];
/** Text and other annotation inside a block carries no profile geometry. */
const blockAnnotations=new Set(['TEXT','MTEXT','ATTDEF','ATTRIB','POINT','DIMENSION','LEADER','MLEADER','MULTILEADER',
 'TOLERANCE','VIEWPORT','IMAGE','WIPEOUT','RAY','XLINE']);

const nonplanar=()=>new Error(t('Select DXF entities on one plane. The selected geometry is not coplanar.'));
const badSpline=()=>new Error(t('This DXF spline has invalid knots, weights or control points, or is not continuous.'));
const notFlat=()=>new Error(t('Geometry inside a DXF block must lie flat in the block plane.'));
const add3=(a:Vec3,b:Vec3):Vec3=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const scale3=(a:Vec3,s:number):Vec3=>[a[0]*s,a[1]*s,a[2]*s];
const sub2=(a:P,b:P):P=>[a[0]-b[0],a[1]-b[1]];
/** A point whose X and Y are required and whose Z defaults to 0, in millimetres. */
const point3=(read:ReturnType<typeof dxfFields>,code:number,scale:number):Vec3=>
 [read.one(code)*scale,read.one(code+10)*scale,read.one(code+20,0)*scale];

/** Closed or open chain of polyline vertices with outgoing bulges. */
function polylinePrims(points:P[],bulges:number[],closed:boolean):DxfGeometry{
 if(points.length<2)throw dxfInvalid();
 const prims:DxfPrim[]=[];
 for(let i=0;i<(closed?points.length:points.length-1);i++){
  const a=points[i],b=points[(i+1)%points.length],bulge=bulges[i];
  prims.push(bulge?{kind:'bulge',a,b,bulge}:{kind:'line',a,b});
 }
 return closed?{closed:[prims],open:[]}:{closed:[],open:prims};
}

function lineEntity(fields:DxfGroup[],scale:number):DxfPiece{
 const read=dxfFields(fields);
 const a=point3(read,10,scale),b=point3(read,11,scale);
 return {points:[a,b],build:project=>({closed:[],open:[{kind:'line',a:project(a),b:project(b)}]})};
}

function arcEntity(kind:'ARC'|'CIRCLE',fields:DxfGroup[],scale:number):DxfPiece{
 const read=dxfFields(fields);
 const plane=dxfObjectPlane(read.vector([210,220,230],[0,0,1]),read.one(30,0)*scale);
 const c:P=[read.one(10)*scale,read.one(20)*scale],radius=read.one(40)*scale;
 if(!(radius>0))throw dxfInvalid();
 if(kind==='CIRCLE')return {plane,closed:[[dxfCircle(c,radius)]],open:[]};
 const turn=(degrees:number)=>(degrees%360+360)%360;
 const start=turn(read.one(50)),sweep=turn(turn(read.one(51))-start);
 if(!sweep)throw dxfInvalid();
 const radians=Math.PI/180;
 return {plane,closed:[],open:[dxfConic(c,[radius,0],[0,radius],start*radians,(start+sweep)*radians)]};
}

function lwpolylineEntity(fields:DxfGroup[],scale:number):DxfPiece{
 const read=dxfFields(fields);
 const plane=dxfObjectPlane(read.vector([210,220,230],[0,0,1]),read.one(38,0)*scale);
 const points:P[]=[],bulges:number[]=[];
 for(let i=0;i<fields.length;i++){
  const {code,value}=fields[i];
  if(code===10){
   if(fields[i+1]?.code!==20)throw dxfInvalid();
   points.push([dxfFields([fields[i]]).one(10)*scale,dxfFields([fields[i+1]]).one(20)*scale]);
   bulges.push(0);
  }else if(code===42){
   if(!points.length)throw dxfInvalid();
   bulges[bulges.length-1]=dxfFields([{code,value}]).one(42);
  }
 }
 if(points.length!==read.one(90,points.length))throw dxfInvalid();
 return {plane,...polylinePrims(points,bulges,(read.one(70,0)&1)===1)};
}

function polylineEntity(fields:DxfGroup[],children:DxfGroup[][],scale:number):DxfPiece{
 const read=dxfFields(fields),flags=read.one(70,0),closed=(flags&1)===1;
 if(flags&(16|64))throw new Error(t('DXF polygon meshes and polyface meshes cannot become sketches.'));
 // Vertices flagged 16 are the frame of a spline-fit polyline, not points on it.
 const vertices=children.map(dxfFields).filter(vertex=>!(vertex.one(70,0)&16));
 if(flags&8){
  const points=vertices.map(vertex=>{
   if(vertex.one(42,0))throw dxfInvalid();
   return point3(vertex,10,scale);
  });
  return {points,build:project=>polylinePrims(points.map(project),points.map(()=>0),closed)};
 }
 const plane=dxfObjectPlane(read.vector([210,220,230],[0,0,1]),read.one(30,0)*scale);
 const points=vertices.map(vertex=>[vertex.one(10)*scale,vertex.one(20)*scale] as P);
 return {plane,...polylinePrims(points,vertices.map(vertex=>vertex.one(42,0)),closed)};
}

function solidEntity(fields:DxfGroup[],scale:number):DxfPiece{
 const read=dxfFields(fields),z=read.one(30,0);
 if([31,32,33].some(code=>read.one(code,z)!==z))throw nonplanar();
 const plane=dxfObjectPlane(read.vector([210,220,230],[0,0,1]),z*scale);
 // DXF stores the last two corners in reverse perimeter order; a triangle repeats its third corner.
 const corners=[0,1,3,2].map(i=>[read.one(10+i)*scale,read.one(20+i)*scale] as P);
 if(corners[2][0]===corners[3][0]&&corners[2][1]===corners[3][1])corners.pop();
 if(new Set(corners.map(corner=>corner.join(','))).size!==corners.length)throw dxfInvalid();
 return {plane,...polylinePrims(corners,corners.map(()=>0),true)};
}

function ellipseEntity(fields:DxfGroup[],scale:number):DxfPiece{
 const read=dxfFields(fields);
 const c=point3(read,10,scale),major=point3(read,11,scale);
 const normal=read.vector([210,220,230],[0,0,1]),ratio=read.one(40),start=read.one(41,0),end=read.one(42,2*Math.PI);
 const length=Math.hypot(...normal),majorLength=Math.hypot(...major);
 if(!length||!(majorLength>0)||!(ratio>0&&ratio<=1))throw dxfInvalid();
 const n=scale3(normal,1/length);
 if(Math.abs(n[0]*major[0]+n[1]*major[1]+n[2]*major[2])>1e-9*majorLength)throw nonplanar();
 const minor=scale3([n[1]*major[2]-n[2]*major[1],n[2]*major[0]-n[0]*major[2],n[0]*major[1]-n[1]*major[0]],ratio);
 const raw=end-start,full=Math.abs(Math.abs(raw)-2*Math.PI)<=1e-9;
 if(!full&&(Math.abs(raw)<=1e-12||Math.abs(raw)>2*Math.PI+1e-9))throw dxfInvalid();
 // DXF ellipse arcs run counter-clockwise; a smaller end parameter wraps through 2π.
 const sweep=full?2*Math.PI:raw<0?raw+2*Math.PI:raw;
 const points=[c,add3(c,major),add3(c,minor)];
 return {points,build:project=>{
  const [center,a,b]=points.map(project),conic=dxfConic(center,sub2(a,center),sub2(b,center),start,start+sweep);
  if(full)conic.b=conic.a;
  return full?{closed:[[conic]],open:[]}:{closed:[],open:[conic]};
 }};
}

function splineEntity(fields:DxfGroup[],scale:number):DxfPiece{
 const read=dxfFields(fields),flags=read.one(70,0),degree=read.one(71);
 const xyz=(x:number,y:number,z:number)=>{
  const xs=read.all(x),ys=read.all(y),zs=read.all(z);
  if(ys.length!==xs.length||zs.length&&zs.length!==xs.length)throw badSpline();
  return xs.map((value,i):Vec3=>[value*scale,ys[i]*scale,(zs[i]??0)*scale]);
 };
 const controls=xyz(10,20,30),closedFlag=(flags&1)===1;
 const geometry=(spline:DxfSpline):DxfGeometry=>{
  const [a,b]=dxfSplineEnds(spline);
  const closes=Math.hypot(b[0]-a[0],b[1]-a[1])<=1e-6;
  if(closedFlag&&!closes)throw badSpline();
  return closes?{closed:[[{kind:'spline',...spline}]],open:[]}:{closed:[],open:[{kind:'spline',...spline}]};
 };
 if(controls.length){
  const knots=read.all(40),weights=read.all(41);
  if(read.one(73,controls.length)!==controls.length||read.one(72,knots.length)!==knots.length||
   weights.length&&weights.length!==controls.length)throw badSpline();
  const rational=weights.some(weight=>weight!==1);
  return {points:controls,build:project=>geometry({degree,points:controls.map(project),knots,...(rational?{weights}:{})})};
 }
 const fit=xyz(11,21,31);
 if(degree!==3)throw new Error(t('Fit-point DXF splines must be cubic. Export control points and knots instead.'));
 if(fit.length<2||read.one(74,fit.length)!==fit.length)throw badSpline();
 const tangent=(codes:[number,number,number])=>read.has(codes[0])||read.has(codes[1])?read.vector(codes,[0,0,0]):undefined;
 const tangents=[tangent([12,22,32]),tangent([13,23,33])];
 return {points:fit,build:project=>{
  const points=fit.map(project);
  const size=Math.max(1,...points.flat().map(Math.abs));
  if(points.slice(1).some(([x,y],i)=>Math.hypot(x-points[i][0],y-points[i][1])<=1e-12*size))throw badSpline();
  // Tangents are directions: project them as offsets from the first fit point.
  const [start,end]=tangents.map(vector=>{
   if(!vector||!Math.hypot(...vector))return undefined;
   const unit=scale3(vector,size/Math.hypot(...vector));
   const direction=sub2(project(add3(fit[0],unit)),points[0]);
   return Math.hypot(...direction)>0?direction:undefined;
  });
  if(!closedFlag)return geometry(interpolateFitPoints(points,start,end));
  const spline=interpolateClosedFitSpline(points,size,start,end);
  if(!spline)throw badSpline();
  return {closed:[[{kind:'spline',...spline}]],open:[]};
 }};
}

/** Block geometry flattened into block XY coordinates, read once per block. */
function blockGeometry(block:DxfBlock,ctx:DxfReadContext):DxfGeometry{
 const key=block.name.toUpperCase(),cached=ctx.cache.get(key);
 if(cached)return cached;
 const inner={...ctx,stack:[...ctx.stack,key]},baseZ=block.base[2]*ctx.scale;
 const flat=(z:number)=>Math.abs(z-baseZ)<=Math.max(1e-6,1e-12*Math.abs(baseZ));
 const out:DxfGeometry={closed:[],open:[]};
 for(const entity of block.entities){
  if(blockAnnotations.has(entity.kind))continue;
  for(const piece of readDxfEntity(entity,inner)){
   let geometry:DxfGeometry;
   if('plane' in piece){
    const {n,x,y,elevation}=piece.plane;
    if(Math.abs(n[0])>1e-9||Math.abs(n[1])>1e-9||!flat(elevation*n[2]))throw notFlat();
    const map:DxfAffine={m:[x[0],y[0],x[1],y[1]],t:[0,0]};
    geometry={closed:piece.closed.map(loop=>loop.map(prim=>mapDxfPrim(map,prim))),open:piece.open.map(prim=>mapDxfPrim(map,prim))};
   }else geometry=piece.build(point=>{
    if(!flat(point[2]))throw notFlat();
    return [point[0],point[1]];
   });
   out.closed.push(...geometry.closed);
   out.open.push(...geometry.open);
  }
 }
 ctx.cache.set(key,out);
 return out;
}

function insertEntity(fields:DxfGroup[],ctx:DxfReadContext):DxfPiece{
 const block=resolveDxfBlock(fields,ctx.blocks,ctx.stack);
 const geometry=blockGeometry(block,ctx);
 const {plane,maps}=dxfInsertCopies(fields,block,ctx.scale);
 const place=(map:DxfAffine)=>(prim:DxfPrim)=>mapDxfPrim(map,prim);
 return {plane,
  closed:maps.flatMap(map=>geometry.closed.map(loop=>loop.map(place(map)))),
  open:maps.flatMap(map=>geometry.open.map(place(map)))};
}

export function readDxfEntity({kind,fields,children}:DxfEntityRecord,ctx:DxfReadContext):DxfPiece[]{
 if(!dxfGeometryKinds.includes(kind))throw ctx.unsupported();
 const read=dxfFields(fields);
 if(read.one(39,0)!==0)throw ctx.unsupported();
 switch(kind){
  case 'LINE':return [lineEntity(fields,ctx.scale)];
  case 'ARC':case 'CIRCLE':return [arcEntity(kind,fields,ctx.scale)];
  case 'LWPOLYLINE':return [lwpolylineEntity(fields,ctx.scale)];
  case 'POLYLINE':return [polylineEntity(fields,children??[],ctx.scale)];
  case 'SOLID':return [solidEntity(fields,ctx.scale)];
  case 'ELLIPSE':return [ellipseEntity(fields,ctx.scale)];
  case 'SPLINE':return [splineEntity(fields,ctx.scale)];
  case 'HATCH':{
   const {plane,loops}=readDxfHatch(fields,ctx.scale);
   return [{plane,closed:loops,open:[]}];
  }
  default:return [insertEntity(fields,ctx)];
 }
}
