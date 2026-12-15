// SPDX-License-Identifier: BSD-3-Clause
// A FreeCAD sketch's geometry (Sketcher::SketchObject, its Geometry property) as closed loops of
// lines and arcs in the sketch plane: the profile a pad or pocket made of it. Construction
// geometry is left out; anything else than lines, arcs and circles, and outlines that do not close
// or branch, are reported instead of guessed.
//
// Original CrispCAD code, written on 2026-12-15 from FreeCAD's public documentation and from
// FreeCAD files read as data; see document.ts and docs/FREECAD-IMPORT.md.
import {t} from '@brickwright/cad-core';
import {childrenNamed,child} from './xml.js';
import type {FreecadObject} from './document.js';

export type Point2=[number,number];
/** A closed outline: its corners and, per side, the bulge (tan of a quarter of the arc's signed
 * sweep; 0 for a straight side), as CrispCAD outlines take them. */
export interface SketchOutlineLoop {kind:'outline';points:Point2[];bulges:number[]}
export interface SketchCircleLoop {kind:'circle';center:Point2;radius:number}
export type SketchLoop=SketchOutlineLoop|SketchCircleLoop;
export type SketchLoops={loops:SketchLoop[]}|{problem:string};

interface Segment {a:Point2;b:Point2;bulge:number}
const num=(v:string|undefined)=>{const n=Number(v);return Number.isFinite(n)?n:NaN;};

/** The sketch's closed loops, in sketch coordinates, or why they cannot be read. */
export function sketchLoops(sketch:FreecadObject,limits={maxLoops:16,maxPoints:256}):SketchLoops{
 const list=child(sketch.properties.get('Geometry')?.element,'GeometryList');
 if(!list)return {problem:t('the sketch has no geometry')};
 const segments:Segment[]=[],circles:SketchCircleLoop[]=[],others=new Set<string>();
 for(const g of childrenNamed(list,'Geometry')){
  const type=g.attributes.type??'';
  const construction=child(g,'Construction')?.attributes.value==='1'||/1.$/.test(childrenNamed(child(g,'GeoExtensions'),'GeoExtension').find(e=>e.attributes.type==='Sketcher::SketchGeometryExtension')?.attributes.geometryModeFlags??'');
  if(construction||type==='Part::GeomPoint')continue;
  if(type==='Part::GeomLineSegment'){
   const e=child(g,'LineSegment');if(!e){others.add(type);continue;}
   const a:Point2=[num(e.attributes.StartX),num(e.attributes.StartY)],b:Point2=[num(e.attributes.EndX),num(e.attributes.EndY)];
   if([...a,...b].some(Number.isNaN))return {problem:t('a line of the sketch has no valid ends')};
   if(Math.hypot(b[0]-a[0],b[1]-a[1])<1e-9)continue;
   segments.push({a,b,bulge:0});
  }else if(type==='Part::GeomArcOfCircle'||type==='Part::GeomCircle'){
   const e=child(g,type==='Part::GeomCircle'?'Circle':'ArcOfCircle');if(!e){others.add(type);continue;}
   const c:Point2=[num(e.attributes.CenterX),num(e.attributes.CenterY)],r=num(e.attributes.Radius),nz=num(e.attributes.NormalZ),xu=num(e.attributes.AngleXU)||0;
   if(c.some(Number.isNaN)||!(r>0))return {problem:t('an arc of the sketch has no valid centre or radius')};
   if(Math.abs(num(e.attributes.NormalX)||0)>1e-9||Math.abs(num(e.attributes.NormalY)||0)>1e-9||!(Math.abs(nz)>0.999999))return {problem:t('an arc of the sketch does not lie in the sketch plane')};
   if(type==='Part::GeomCircle'){circles.push({kind:'circle',center:c,radius:r});continue;}
   // Counter-clockwise about the arc's normal from StartAngle to EndAngle, angles from its X axis.
   const sign=nz>0?1:-1,s=num(e.attributes.StartAngle),f=num(e.attributes.EndAngle);
   if(Number.isNaN(s)||Number.isNaN(f))return {problem:t('an arc of the sketch has no valid angles')};
   let sweep=f-s;while(sweep<=0)sweep+=2*Math.PI;while(sweep>2*Math.PI)sweep-=2*Math.PI;
   const at=(angle:number):Point2=>{const u=xu+sign*angle;return [c[0]+r*Math.cos(u),c[1]+r*Math.sin(u)];};
   segments.push({a:at(s),b:at(s+sweep),bulge:sign*Math.tan(sweep/4)});
  }else others.add(type.replace(/^Part::Geom/,''));
 }
 if(others.size)return {problem:t`the sketch has geometry CrispCAD does not replay (${[...others].join(', ')})`};
 // Chain the sides into loops: every end must meet exactly one other end.
 const span=Math.max(1,...segments.flatMap(s=>[...s.a,...s.b].map(Math.abs)));
 const tolerance=1e-6*span;
 const loops:SketchLoop[]=[...circles];
 const used=new Array(segments.length).fill(false);
 const same=(p:Point2,q:Point2)=>Math.hypot(p[0]-q[0],p[1]-q[1])<=tolerance;
 for(let i=0;i<segments.length;i++){
  if(used[i])continue;
  used[i]=true;
  const points:Point2[]=[segments[i].a],bulges=[segments[i].bulge];
  let end=segments[i].b;
  for(let guard=0;!same(end,points[0]);guard++){
   if(guard>segments.length)return {problem:t('the sketch outline does not close')};
   const next=[];
   for(let j=0;j<segments.length;j++)if(!used[j]&&(same(segments[j].a,end)||same(segments[j].b,end)))next.push(j);
   if(next.length!==1)return {problem:next.length?t('the sketch outline branches (more than two sides meet at a point)'):t('the sketch outline does not close')};
   const j=next[0],s=segments[j];used[j]=true;
   if(same(s.a,end)){points.push(s.a);bulges.push(s.bulge);end=s.b;}
   else{points.push(s.b);bulges.push(s.bulge?-s.bulge:0);end=s.a;}
  }
  if(points.length<2||points.length===2&&bulges.every(b=>b===0))return {problem:t('the sketch outline does not enclose an area')};
  if(points.length>limits.maxPoints)return {problem:t`a sketch outline has more than ${limits.maxPoints} corners`};
  loops.push({kind:'outline',points,bulges});
 }
 // A closed outline's points must not repeat (a figure eight).
 for(const loop of loops)if(loop.kind==='outline')for(let i=0;i<loop.points.length;i++)for(let j=i+1;j<loop.points.length;j++)if(same(loop.points[i],loop.points[j]))return {problem:t('the sketch outline touches itself')};
 if(!loops.length)return {problem:t('the sketch has no closed outline')};
 if(loops.length>limits.maxLoops)return {problem:t`the sketch has more than ${limits.maxLoops} closed outlines`};
 return {loops};
}

/** A loop as a polygon (arcs and circles sampled), for telling inside from outside. */
function polygon(loop:SketchLoop):Point2[]{
 if(loop.kind==='circle')return Array.from({length:48},(_,i)=>[loop.center[0]+loop.radius*Math.cos(i*Math.PI/24),loop.center[1]+loop.radius*Math.sin(i*Math.PI/24)] as Point2);
 const out:Point2[]=[];
 loop.points.forEach((a,i)=>{
  out.push(a);
  const b=loop.points[(i+1)%loop.points.length],bulge=loop.bulges[i];
  if(bulge)out.push([(a[0]+b[0]+(b[1]-a[1])*bulge)/2,(a[1]+b[1]-(b[0]-a[0])*bulge)/2]);
 });
 return out;
}
const insidePolygon=([x,y]:Point2,poly:Point2[])=>{
 let inside=false;
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [ax,ay]=poly[i],[bx,by]=poly[j];if((ay>y)!==(by>y)&&x<ax+(y-ay)*(bx-ax)/(by-ay))inside=!inside;}
 return inside;
};
const polygonArea=(poly:Point2[])=>Math.abs(poly.reduce((s,[x,y],i)=>{const [u,v]=poly[(i+1)%poly.length];return s+x*v-u*y;},0)/2);
/**
 * The loops grouped as FreeCAD fills them: each outside boundary with the holes directly inside it
 * (a loop inside a hole is an outside boundary again). One group per separate piece of the profile.
 */
export function sketchIslands(loops:readonly SketchLoop[]):SketchLoop[][]{
 const polys=loops.map(polygon),areas=polys.map(polygonArea);
 const probe=(i:number):Point2=>loops[i].kind==='circle'?[(loops[i] as SketchCircleLoop).center[0]+(loops[i] as SketchCircleLoop).radius,(loops[i] as SketchCircleLoop).center[1]]:polys[i][0];
 const containers=loops.map((_,i)=>loops.map((_,j)=>j).filter(j=>j!==i&&areas[j]>areas[i]&&insidePolygon(probe(i),polys[j])));
 const depth=containers.map(c=>c.length);
 const islands=new Map<number,SketchLoop[]>();
 loops.forEach((loop,i)=>{if(depth[i]%2===0)islands.set(i,[loop]);});
 loops.forEach((loop,i)=>{
  if(depth[i]%2===0)return;
  // The smallest outside boundary around the hole.
  const owner=containers[i].filter(j=>depth[j]===depth[i]-1).sort((a,b)=>areas[a]-areas[b])[0];
  islands.get(owner)?.push(loop);
 });
 return [...islands.values()];
}
