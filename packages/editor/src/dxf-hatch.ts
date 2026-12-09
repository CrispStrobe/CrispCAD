// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Andrii Shylenko and kernelCAD contributors
// Modified for CrispCAD (BSD-3-Clause project) from kernelCAD
// src/kernel/import/dxfHatch.ts at 7c53fcde29f116e93ab542461d0da7845c328396
// (HATCH spline weights default 1 in 2629e5150, elliptical edges in 4165253a4):
// boundary paths become CrispCAD curve pieces in the hatch's object plane, with
// any elevation the sketch plane accepts; nesting by hatch style keeps or drops
// whole paths (a sketch region holds one boundary and its holes); a polyline
// path is closed by definition, whatever its closed flag says.
//
// DXF HATCH boundaries. Group code 91 counts the boundary paths; each path is
// a polyline (path flag bit 2) or a chain of edges:
//   1 line          a line segment
//   2 circular arc  an exact arc
//   3 elliptic arc  an elliptical arc
//   4 spline        a NURBS curve from the control net, omitted weights 1;
//                   R2010 fit data and end tangents are skipped
// A clockwise arc or elliptic-arc edge (group code 73 = 0) stores its angles
// as complementary angles (360 - angle), so it runs clockwise from -50 to
// -51. Elliptic-arc endpoints can be stored as geometric angles or ellipse
// parameters in degrees. If they differ, the closed path must resolve which
// convention was used.
import {t} from '@brickwright/cad-core';
import type {SketchPoint} from '@brickwright/cad-core';
import {dxfConic,dxfPrimEnds,dxfPrimSamples} from './dxf-curves.js';
import type {DxfPrim} from './dxf-curves.js';
import type {DxfGroup} from './dxf-layer-tables.js';
import {dxfFields,dxfInvalid,dxfNumberValue} from './dxf-fields.js';
import {dxfObjectPlane} from './dxf-sketch-plane.js';

type P=SketchPoint;
const ambiguous=()=>new Error(t('A DXF hatch boundary is ambiguous or does not close. Export the boundary as a closed polyline and import again.'));
const joinTolerance=1e-6;

/** Sequential reader: hatch edge data is positional. */
function reader(fields:DxfGroup[],start:number){
 let index=start;
 return {
  take(code:number){
   const group=fields[index];
   if(group?.code!==code)throw dxfInvalid();
   index++;
   return dxfNumberValue(group.value);
  },
  peek:(offset=0)=>fields[index+offset]?.code,
  get index(){return index;},
  set index(value:number){index=value;},
 };
}
type Reader=ReturnType<typeof reader>;
type Variants={parametric:DxfPrim;angular?:DxfPrim};

/** Counter-clockwise sweep in degrees from start to end: 360 for a full turn. */
function edgeSpan(start:number,end:number){
 const raw=end-start;
 const span=Math.abs(Math.abs(raw)-360)<=1e-9?360:((raw%360)+360)%360;
 if(span<=1e-9)throw dxfInvalid();
 return span;
}

const radians=(degrees:number)=>degrees*Math.PI/180;

function arcEdge(read:Reader,scale:number):DxfPrim{
 const c:P=[read.take(10)*scale,read.take(20)*scale],radius=read.take(40)*scale;
 const start=read.take(50),end=read.take(51),ccw=read.take(73);
 if(!(radius>0)||ccw!==0&&ccw!==1)throw dxfInvalid();
 const span=edgeSpan(start,end),sign=ccw?1:-1;
 // A clockwise edge stores 360 - angle: it runs clockwise from -start to -end.
 return dxfConic(c,[radius,0],[0,radius],radians(sign*start),radians(sign*(start+span)));
}

function ellipseEdge(read:Reader,scale:number):Variants{
 const c:P=[read.take(10)*scale,read.take(20)*scale],u:P=[read.take(11)*scale,read.take(21)*scale];
 const ratio=read.take(40),start=read.take(50),end=read.take(51),ccw=read.take(73);
 if(!(Math.hypot(...u)>0)||!(ratio>0&&ratio<=1)||ccw!==0&&ccw!==1)throw dxfInvalid();
 const span=edgeSpan(start,end),v:P=[-u[1]*ratio,u[0]*ratio];
 // Clockwise: the same complementary angles as an arc edge, traversed back.
 const from=radians(ccw?start:-end),to=from+radians(span);
 const parametric=dxfConic(c,u,v,from,to);
 const onAxis=(degrees:number)=>Math.abs(degrees/90-Math.round(degrees/90))<=1e-9;
 if(span===360||Math.abs(ratio-1)<=1e-12||onAxis(start)&&onAxis(end))return {parametric};
 // For (a cos(t), b sin(t)), the ray angle is atan2(b sin(t), a cos(t)).
 const parameter=(angle:number)=>Math.atan2(Math.sin(angle),ratio*Math.cos(angle));
 const s0=parameter(from),s1=parameter(to);
 return {parametric,angular:dxfConic(c,u,v,s0,s1>=s0?s1:s1+2*Math.PI)};
}

function splineEdge(read:Reader,scale:number):DxfPrim{
 const degree=read.take(94),rational=read.take(73);
 read.take(74); // periodic: the stored control net already wraps
 const knotCount=read.take(95),controlCount=read.take(96);
 if(!Number.isInteger(degree)||degree<1||rational!==0&&rational!==1||!Number.isInteger(knotCount)||!Number.isInteger(controlCount))throw dxfInvalid();
 if(controlCount===0)throw ambiguous();
 if(controlCount<degree+1||knotCount!==controlCount+degree+1||controlCount>4096)throw dxfInvalid();
 const knots=Array.from({length:knotCount},()=>read.take(40));
 const points:P[]=[],weights:number[]=[];
 for(let i=0;i<controlCount;i++){
  points.push([read.take(10)*scale,read.take(20)*scale]);
  if(rational)weights.push(read.peek()===42?read.take(42):1);
 }
 // R2010 fit data: a 97 fit count with 11/21 points, then optional 12/22 and 13/23 tangents.
 // The path's own trailing 97 is followed by 330 handles or the next path, never by these.
 if(read.peek()===97&&[11,12,13,72,97].includes(read.peek(1)??-1)){
  const fitCount=read.take(97);
  for(let i=0;i<fitCount;i++){read.take(11);read.take(21);}
 }
 for(const code of [12,13])if(read.peek()===code){read.take(code);read.take(code+10);}
 return {kind:'spline',degree,points,knots,...(rational?{weights}:{})};
}

function hatchEdge(read:Reader,scale:number):Variants{
 const type=read.take(72);
 if(type===1){
  const a:P=[read.take(10)*scale,read.take(20)*scale],b:P=[read.take(11)*scale,read.take(21)*scale];
  return {parametric:{kind:'line',a,b}};
 }
 if(type===2)return {parametric:arcEdge(read,scale)};
 if(type===3)return ellipseEdge(read,scale);
 if(type===4)return {parametric:splineEdge(read,scale)};
 throw dxfInvalid();
}

/** Whether the pieces form exactly one closed chain, in any order and direction. */
function closes(loop:DxfPrim[]){
 const ends=loop.map(dxfPrimEnds),vertices:P[]=[],degree:number[]=[];
 const vertex=(point:P)=>{
  const found=vertices.findIndex(other=>Math.hypot(other[0]-point[0],other[1]-point[1])<=joinTolerance);
  if(found>=0){degree[found]++;return found;}
  vertices.push(point);degree.push(1);
  return vertices.length-1;
 };
 const edges=ends.map(([a,b])=>[vertex(a),vertex(b)]);
 if(degree.some(count=>count!==2))return false;
 // One cycle: walk it from the first edge.
 const used=new Set<number>([0]);
 let at=edges[0][1];
 while(at!==edges[0][0]){
  const next=edges.findIndex((edge,i)=>!used.has(i)&&edge.includes(at));
  if(next<0)return false;
  used.add(next);
  at=edges[next][0]===at?edges[next][1]:edges[next][0];
 }
 return used.size===edges.length||edges.length===1;
}

function edgePath(read:Reader,scale:number):DxfPrim[]{
 const count=read.take(93);
 if(!Number.isInteger(count)||count<1||count>4096)throw dxfInvalid();
 const variants=Array.from({length:count},()=>hatchEdge(read,scale));
 const parametric=variants.map(edge=>edge.parametric);
 const parametricCloses=closes(parametric);
 if(variants.some(edge=>edge.angular)){
  const angular=variants.map(edge=>edge.angular??edge.parametric);
  const angularCloses=closes(angular);
  if(angularCloses&&!parametricCloses)return angular;
  if(angularCloses&&parametricCloses)throw ambiguous();
 }
 if(!parametricCloses)throw ambiguous();
 return parametric;
}

function polylinePath(read:Reader,scale:number):DxfPrim[]{
 const hasBulges=read.take(72);
 read.take(73); // closed flag: a hatch boundary path is closed either way
 const count=read.take(93);
 if(hasBulges!==0&&hasBulges!==1||!Number.isInteger(count)||count<2||count>4096)throw dxfInvalid();
 const points:P[]=[],bulges:number[]=[];
 for(let i=0;i<count;i++){
  points.push([read.take(10)*scale,read.take(20)*scale]);
  bulges.push(read.peek()===42?read.take(42):0);
 }
 if(!hasBulges&&bulges.some(Boolean))throw dxfInvalid();
 const first=points[0],last=points.at(-1)!;
 if(points.length>2&&Math.hypot(last[0]-first[0],last[1]-first[1])<=joinTolerance){points.pop();bulges.pop();}
 return points.map((a,i)=>{
  const b=points[(i+1)%points.length],bulge=bulges[i];
  return bulge?{kind:'bulge',a,b,bulge}:{kind:'line',a,b};
 });
}

/** Skip the 97 source-object count and its 330 handles. */
function skipSources(read:Reader,fields:DxfGroup[]){
 if(read.peek()!==97)throw dxfInvalid();
 const count=read.take(97);
 for(let i=0;i<count&&fields[read.index]?.code===330;i++)read.index++;
}

function inside(point:P,polygon:P[]){
 let result=false;
 for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
  const [xi,yi]=polygon[i],[xj,yj]=polygon[j];
  if((yi>point[1])!==(yj>point[1])&&point[0]<(xj-xi)*(point[1]-yi)/(yj-yi)+xi)result=!result;
 }
 return result;
}

/** The hatch's object plane and its boundary loops, filtered by hatch style (group 75). */
export function readDxfHatch(fields:DxfGroup[],scale:number){
 const countIndex=fields.findIndex(group=>group.code===91);
 if(countIndex<0)throw dxfInvalid();
 const header=dxfFields(fields.slice(0,countIndex));
 const plane=dxfObjectPlane(header.vector([210,220,230],[0,0,1]),header.one(30,0)*scale);
 const read=reader(fields,countIndex);
 const pathCount=read.take(91);
 if(!Number.isInteger(pathCount)||pathCount<1||pathCount>256)throw dxfInvalid();
 const loops:DxfPrim[][]=[];
 for(let k=0;k<pathCount;k++){
  const flags=read.take(92);
  if(!Number.isInteger(flags)||flags<0)throw dxfInvalid();
  loops.push(flags&2?polylinePath(read,scale):edgePath(read,scale));
  skipSources(read,fields);
 }
 const style=dxfFields(fields.slice(read.index)).one(75,0);
 if(![0,1,2].includes(style))throw dxfInvalid();
 if(style===0||loops.length===1)return {plane,loops};
 // Outer style fills the outermost paths minus the paths directly inside them;
 // ignore style fills only the outermost paths.
 const polygons=loops.map(loop=>loop.flatMap(dxfPrimSamples));
 const depth=polygons.map((polygon,i)=>polygons.filter((other,j)=>j!==i&&inside(polygon[0],other)).length);
 return {plane,loops:loops.filter((_,i)=>depth[i]<=(style===1?1:0))};
}
