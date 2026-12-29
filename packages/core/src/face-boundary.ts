// SPDX-License-Identifier: BSD-3-Clause
import {t} from './i18n.js';
import type {FaceFrame} from './face-sketch.js';
import {NEAR,TAU,at,dist,lengthOf,meetings,nearestOn,shapeOf} from './sketch-curves.js';
import type {Shape} from './sketch-curves.js';
import {arrangeDrawing} from './sketch-drawing.js';
import type {DrawnRegion,SketchDrawingProfile} from './sketch-drawing.js';
import {curvesOfPolylines} from './sketch-infer.js';
import {isSketchPoint,maxSketchOutlinePoints} from './sketch-outline.js';
import type {SketchPoint} from './sketch-outline.js';

const MAX_BOUNDARY_SAMPLES=32768;
const tolerance=2*NEAR;
const invalid=()=>new Error(t('Face boundary edges must form one closed outer loop with separate holes.'));
const endsOf=(shape:Shape):SketchPoint[]=>shape.type==='arc'&&shape.full?[]:[at(shape,0),at(shape,1)];

/** Check the samples follow the recovered curve in order, within the plane tolerance. */
function follows(shape:Shape,points:readonly SketchPoint[]):boolean{
 if(shape.type==='arc'&&shape.full){
  const angles=points.map(([x,y])=>Math.atan2(y-shape.center[1],x-shape.center[0]));
  const steps=angles.slice(1).map((angle,i)=>((angle-angles[i]+TAU+Math.PI)%TAU)-Math.PI);
  const sweep=steps.reduce((sum,step)=>sum+step,0),way=Math.sign(sweep);
  return Math.abs(Math.abs(sweep)-TAU)*shape.radius<=tolerance&&steps.every(step=>step*way*shape.radius>=-tolerance)
   &&points.every(p=>Math.abs(dist(p,shape.center)-shape.radius)<=tolerance);
 }
 const slack=tolerance/lengthOf(shape);
 let previous=0;
 for(const p of points){
  const {u,d}=nearestOn(shape,p);
  if(d>tolerance||u+slack<previous)return false;
  previous=Math.max(previous,u);
 }
 return true;
}

/** Make a region from the B-rep edges bounding a flat face in the same frame as the samples. */
export function faceBoundaryRegion(edges:readonly {curve:string;points:readonly (readonly number[])[]}[],frame:FaceFrame):DrawnRegion{
 if(edges.length>maxSketchOutlinePoints||edges.reduce((sum,edge)=>sum+edge.points.length,0)>MAX_BOUNDARY_SAMPLES)
  throw new Error(t('The face boundary has too many edges or samples.'));
 const profile:Pick<SketchDrawingProfile,'points'|'curves'>={points:{},curves:[]};
 const shapes=edges.map(({curve,points},i)=>{
  if(curve!=='line'&&curve!=='circle'&&curve!=='arc')throw new Error(t('Face boundary offset supports straight and circular edges only.'));
  const local=points.map(p=>{
   if(p.length!==3||!p.every(Number.isFinite))throw invalid();
   const [x,y,z]=p.map((axis,j)=>axis-frame.origin[j]);
   const along=([u,v,w]:readonly number[])=>x*u+y*v+z*w;
   const q:SketchPoint=[along(frame.u),along(frame.v)];
   if(!isSketchPoint(q)||!(Math.abs(along(frame.n))<=tolerance))throw invalid();
   return q;
  });
  if(local.length<2)throw invalid();
  const origin=local[0],span=local.reduce((far,p)=>Math.max(far,dist(origin,p)),0);
  if(span<=tolerance)throw invalid();
  // Fit each edge in its own coordinates, so a remote sketch origin does not affect the fit.
  const scale=100/span;
  const fit=curvesOfPolylines([local.map(([x,y]):SketchPoint=>[(x-origin[0])*scale,(y-origin[1])*scale])]);
  const [found]=fit.curves;
  if(fit.curves.length!==1||(curve==='line')!==(found.kind==='line'))throw invalid();
  const id=`e${i}`,point=(name:string)=>{
   const key=`${id}-${name}`,[x,y]=fit.points[name];
   profile.points[key]=[origin[0]+x/scale,origin[1]+y/scale];
   return key;
  };
  const entry=found.kind==='circle'?{...found,id,center:point(found.center),radius:found.radius/scale}
   :{...found,id,from:point(found.from),to:point(found.to)};
  const shape=shapeOf(profile,entry);
  if(!shape||(curve==='line')!==(shape.type==='line')||!follows(shape,local))throw invalid();
  profile.curves.push(entry);
  return shape;
 });
 const endpoints=shapes.map(endsOf);
 const allEnds=endpoints.flat();
 // The drawing arrangement can discard loose ends and split crossings. A face boundary must have neither.
 for(const p of allEnds)if(allEnds.filter(q=>q!==p&&dist(p,q)<tolerance).length!==1)throw invalid();
 for(const [i,a] of shapes.entries())for(let j=i+1;j<shapes.length;j++){
  const b=shapes[j],endsA=endpoints[i],endsB=endpoints[j];
  const shared=(p:SketchPoint,ends:SketchPoint[])=>ends.some(q=>dist(p,q)<tolerance);
  if(meetings(a,b).some(p=>nearestOn(a,p).d<NEAR&&nearestOn(b,p).d<NEAR&&!(shared(p,endsA)&&shared(p,endsB)))
   ||endsA.some(p=>!shared(p,endsB)&&nearestOn(b,p).d<NEAR)
   ||endsB.some(p=>!shared(p,endsA)&&nearestOn(a,p).d<NEAR)
   ||nearestOn(b,at(a,.5)).d<NEAR||nearestOn(a,at(b,.5)).d<NEAR)throw invalid();
 }
 const {areas,ends}=arrangeDrawing(profile),outside=areas.filter(area=>area.depth===0);
 if(ends.length||outside.length!==1||areas.some(area=>area.depth>1))throw invalid();
 const {outer,holes,area}=outside[0];
 const used=[...(outer?.curves??[]),...holes.flatMap(hole=>hole.curves)];
 if(!outer||!(area>0)||holes.length!==areas.length-1||used.length!==edges.length||new Set(used).size!==edges.length)throw invalid();
 return {outer,holes};
}
