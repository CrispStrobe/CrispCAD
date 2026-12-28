// SPDX-License-Identifier: BSD-3-Clause
// Sketch Loft and Path Sweep builders (PLAN.md P44f).
// Evaluates closed sketches and path sketches into CAD Script `loft` / `smoothLoft` solids
// and `sweep` solids that both the mesh kernel and the exact B-rep kernel build.
import {t} from './i18n.js';
import {singleShapeSketch} from './sketch-drawing.js';
import type {FaceFrame} from './face-sketch.js';
import type {DrawnCircle,DrawnCurve} from './sketch-drawing.js';
import type {CadDocument,Vec3} from './document.js';
import {evaluateDatumPlane,evaluateSketch,featureValue,isDatumPlane,isFacePlane,resolveSketchPath,sketchPoint} from './features.js';
import type {FeatureScalar,PlanarSketch,SketchPathProfile} from './features.js';
import {mendPath,spacePath} from './space-curve.js';
import {sketchBulgeMidpoint} from './sketch-outline.js';
import type {SketchPoint} from './sketch-outline.js';
import type {SweepPath} from './code-sweep.js';

const round4=(v:number)=>{const r=Math.round(v*1e4)/1e4;return Object.is(r,-0)?0:r;};

/** Uniform arc-length resampling of a closed 2D polygon into `count` CCW vertices. */
export function resampleClosed2D(points:readonly [number,number][],count:number):[number,number][]{
 const pts=[...points];
 // Ensure CCW orientation so lofts never twist inside out.
 let area=0;
 for(let i=0;i<pts.length;i++){const [x1,y1]=pts[i],[x2,y2]=pts[(i+1)%pts.length];area+=x1*y2-x2*y1;}
 if(area<0)pts.reverse();
 const cum=[0];
 for(let i=0;i<pts.length;i++){
  const a=pts[i],b=pts[(i+1)%pts.length];
  cum.push(cum[i]+Math.hypot(b[0]-a[0],b[1]-a[1]));
 }
 const total=cum[cum.length-1];
 if(!(total>1e-9))throw new Error(t('Sketch contour has zero perimeter and cannot be lofted or swept.'));
 const out:[number,number][]=[];
 let seg=0;
 for(let i=0;i<count;i++){
  const target=total*(i/count);
  while(seg+1<pts.length&&cum[seg+1]<target)seg++;
  const a=pts[seg],b=pts[(seg+1)%pts.length],span=cum[seg+1]-cum[seg],u=span>1e-12?(target-cum[seg])/span:0;
  out.push([round4(a[0]+(b[0]-a[0])*u),round4(a[1]+(b[1]-a[1])*u)]);
 }
 // Align start vertex to the +X direction around the centroid so dissimilar profiles loft without twist.
 const cx=out.reduce((s,p)=>s+p[0],0)/out.length,cy=out.reduce((s,p)=>s+p[1],0)/out.length;
 let bestIdx=0,bestAngle=Infinity;
 for(let i=0;i<out.length;i++){
  const ang=Math.abs(Math.atan2(out[i][1]-cy,out[i][0]-cx));
  if(ang<bestAngle){bestAngle=ang;bestIdx=i;}
 }
 return bestIdx===0?out:[...out.slice(bestIdx),...out.slice(0,bestIdx)];
}

/** Build a CAD Script `loft` or `smoothLoft` source string from 2+ closed sketches at given Z heights. */
export function buildSketchLoftSource(doc:CadDocument,sketchIds:readonly string[],heights:readonly number[],smooth=false):{source:string;version:1|2;minDocVersion:4|43}{
 if(sketchIds.length<2)throw new Error(t('Loft requires at least two closed sketches.'));
 if(heights.length!==sketchIds.length)throw new Error(t('Provide one height per sketch.'));
 for(let i=1;i<heights.length;i++)if(!(heights[i]>heights[i-1]+1e-4))throw new Error(t('Loft section heights must strictly increase.'));
 const contours=sketchIds.map(id=>{
  const sk=doc.sketches?.[id];
  if(!sk)throw new Error(t`Sketch not found: ${id}`);
  const ev=evaluateSketch(singleShapeSketch(sk),doc);
  if(!ev.contour||ev.contour.length<3)throw new Error(t`Sketch ${sk.name} is not a closed profile.`);
  return ev.contour;
 });
 const targetVerts=Math.min(64,Math.max(16,...contours.map(c=>c.length)));
 const sections=contours.map((c,idx)=>resampleClosed2D(c,targetVerts).map(([x,y]):Vec3=>[x,y,round4(heights[idx])]));
 const useSmooth=smooth&&sections.length>=3;
 const fn=useSmooth?'smoothLoft':'loft';
 const body=sections.map(ring=>'['+ring.map(p=>`[${p[0]},${p[1]},${p[2]}]`).join(',')+']').join(',\n  ');
 return {source:`return ${fn}([\n  ${body}\n]);`,version:2,minDocVersion:useSmooth?43:4};
}

const num=(v:number)=>{const r=Math.round(v*1e9)/1e9;return String(Object.is(r,-0)?0:r);};
const points2=(points:readonly (readonly number[])[])=>`[${points.map(p=>`[${num(p[0])},${num(p[1])}]`).join(',')}]`;
const point3=(p:readonly number[])=>`[${p.map(num).join(',')}]`;
const sketchOf=(doc:CadDocument,id:string)=>{const sketch=doc.sketches?.[id];if(!sketch)throw new Error(t`Sketch not found: ${id}`);return sketch;};

const arcsSource=(points:readonly SketchPoint[],bulges:readonly number[])=>{
 const at=(q:readonly number[])=>`[${num(q[0])},${num(q[1])}]`,items=[at(points[0])];
 points.forEach((a,i)=>{const b=points[(i+1)%points.length],bulge=bulges[i]??0;if(bulge)items.push(`arc(${at(sketchBulgeMidpoint(a,b,bulge))}, ${at(b)})`);else if(i+1<points.length)items.push(at(b));});
 return `path2d([${items.join(', ')}])`;
};
/** A closed sketch as a CAD Script profile. Its circles and arcs stay true ones. */
function sketchProfileSource(doc:CadDocument,drawn:PlanarSketch):string{
 const sketch=singleShapeSketch(drawn);
 const p=sketch.profile;if(p.kind==='path'||p.kind==='space')throw new Error(t`Sketch ${sketch.name} is not a closed profile.`);
 const {contour,holes=[],loopIds}=evaluateSketch(sketch,doc);
 if(contour.length<3)throw new Error(t`Sketch ${sketch.name} is not a closed profile.`);
 const circle=(centre:readonly FeatureScalar[],radius:FeatureScalar,segments:number)=>{const [x,y]=centre.map(v=>featureValue(v,doc)),round=`circle2d(${num(featureValue(radius,doc))}, ${Math.max(48,segments)})`;return x||y?`move2d(${num(x)}, ${num(y)}, ${round})`:round;};
 if(p.kind==='circle')return circle(p.center??[0,0],p.radius,p.segments);
 const loops=[contour,...holes].map((points,i)=>{const loop=p.kind==='region'?p.loops.find(l=>l.id===loopIds?.[i]):undefined;if(loop?.kind==='circle')return circle(loop.center,loop.radius,loop.segments);const drawn=loop??(p.kind==='outline'?p:undefined);return drawn&&'bulges' in drawn&&drawn.bulges?.some(Boolean)?arcsSource(drawn.points,drawn.bulges):`polygon2d(${points2(points)})`;});
 return loops.length===1?loops[0]:`subtract2d(${loops.join(', ')})`;
}
/** A drawn sketch that is one open chain of lines and arcs, as a path. */
function drawnPath(sketch:PlanarSketch):SketchPathProfile|undefined{
 const p=sketch.profile;if(p.kind!=='drawing')return undefined;
 const curves=p.curves.filter(c=>!c.construction);if(!curves.length||curves.some(c=>c.kind==='circle'))return undefined;
 const steps=curves as Exclude<DrawnCurve,DrawnCircle>[],count=new Map<string,number>();for(const c of steps)for(const id of [c.from,c.to])count.set(id,(count.get(id)??0)+1);
 const ends=[...count].filter(([,n])=>n===1).map(([id])=>id);if(ends.length!==2||[...count.values()].some(n=>n>2))return undefined;
 const start=count.has(steps[0].from)&&ends.includes(steps[0].from)?steps[0].from:ends[0],points=[p.points[start]],bulges:number[]=[],left=new Set(steps);let at=start;
 while(left.size){const next=[...left].find(c=>c.from===at||c.to===at);if(!next)return undefined;left.delete(next);const on=next.from===at,k=next.kind==='arc'?next.bulge:0;bulges.push(on?k:-k);at=on?next.to:next.from;points.push(p.points[at]);}
 return {kind:'path',id:p.id,points:points.map(q=>[q[0],q[1]]),bulges:[...bulges,0]};
}
import {worldFaceFrame} from './face-sketch.js';
/** 0, 0 and the directions of X, Y and the side a sketch on a principal, datum or flat face plane is pulled to. */
export function sketchPlaneFrame(doc:Pick<CadDocument,'datumPlanes'|'parametric'|'nodes'|'roots'>,plane:PlanarSketch['plane'],frameOverride?:FaceFrame,consumer?:string):FaceFrame{
 const place=planePlacer(doc,plane,frameOverride,consumer),origin=place(0,0,0),way=(x:number,y:number,z:number)=>place(x,y,z).map((v,i)=>v-origin[i]) as Vec3;
 return {origin,u:way(1,0,0),v:way(0,1,0),n:way(0,0,1)};
}
function planePlacer(doc:Pick<CadDocument,'datumPlanes'|'parametric'|'nodes'|'roots'>,plane:PlanarSketch['plane'],frameOverride?:FaceFrame,consumer?:string):(x:number,y:number,z:number)=>Vec3{
 if(frameOverride)return (x,y,z)=>[0,1,2].map(i=>frameOverride.origin[i]+x*frameOverride.u[i]+y*frameOverride.v[i]+z*frameOverride.n[i]) as Vec3;
 if(isFacePlane(plane)){
  if(plane.at)throw new Error(t('A sketch on a curved face cannot be used as a path.'));
  if(!plane.frame)throw new Error(t('A sketch on a face needs the exact kernel to locate its face first.'));
  const f=worldFaceFrame(doc as CadDocument,plane.frame,consumer);
  return (x,y,z)=>[0,1,2].map(i=>f.origin[i]+x*f.u[i]+y*f.v[i]+z*f.n[i]) as Vec3;
 }
 if(!isDatumPlane(plane))return (x,y,z)=>sketchPoint(plane,x,y,z);
 const datum=doc.datumPlanes?.[plane.datum];if(!datum)throw new Error(t`Datum plane not found: ${plane.datum}`);
 // As extrusions on the plane are placed: turned about X, then Y, then Z, then moved.
 const {base,rotation,position}=evaluateDatumPlane(datum,doc as CadDocument),[a,b,c]=rotation.map(v=>v*Math.PI/180);
 return (px,py,pz)=>{let [x,y,z]=sketchPoint(base,px,py,pz);[y,z]=[y*Math.cos(a)-z*Math.sin(a),y*Math.sin(a)+z*Math.cos(a)];[x,z]=[x*Math.cos(b)+z*Math.sin(b),z*Math.cos(b)-x*Math.sin(b)];[x,y]=[x*Math.cos(c)-y*Math.sin(c),x*Math.sin(c)+y*Math.cos(c)];return [x+position[0],y+position[1],z+position[2]];};
}
/** A sketch's lines and arcs where they lie in the model, and where any point of its plane does. */
export function sketchPath(doc:CadDocument,sketch:PlanarSketch,frameOverride?:FaceFrame,consumer?:string):{path:SweepPath;place(q:SketchPoint):Vec3}{
 if(sketch.profile.kind==='space'){
  const at=planePlacer(doc,sketch.plane,frameOverride,consumer),put=(p:Vec3)=>at(...p),{start,segments}=spacePath(sketch.profile,v=>featureValue(v,doc));
  return {path:{start:put(start),segments:segments.map(s=>s.kind==='arc'?{kind:'arc',via:put(s.via),to:put(s.to)}:{kind:'line',to:put(s.to)})},place:q=>at(q[0],q[1],0)};
 }
 const p=(drawnPath(sketch)??singleShapeSketch(sketch).profile) as Exclude<PlanarSketch['profile'],{kind:'drawing'|'space'}>;let points:SketchPoint[],bulges:readonly number[]=[],closed=true;
 if(p.kind==='region')throw new Error(t`Path sketch ${sketch.name} has several outlines. Use a sketch with one line or outline.`);
 if(p.kind==='circle'){const [x,y]=p.center??[0,0],r=featureValue(p.radius,doc);points=[[x+r,y],[x-r,y]];bulges=[1,1];}
 else if(p.kind==='rectangle')points=evaluateSketch(sketch,doc).contour;
 else if(p.kind==='outline'){points=p.points;bulges=p.bulges??[];}
 else{points=resolveSketchPath(p,doc);bulges=p.bulges??[];closed=false;}
 if(points.length<2)throw new Error(t`Path sketch ${sketch.name} needs at least two points.`);
 const at=planePlacer(doc,sketch.plane,frameOverride,consumer),place=(q:SketchPoint):Vec3=>at(q[0],q[1],0);
 const steps=closed?points.length:points.length-1,segments:SweepPath['segments']=[];
 for(let i=0;i<steps;i++){const a=points[i],b=points[(i+1)%points.length],bulge=bulges[i]??0,to=place(b);segments.push(bulge?{kind:'arc',via:place(sketchBulgeMidpoint(a,b,bulge)),to}:{kind:'line',to});}
 return {path:mendPath({start:place(points[0]),segments}),place};
}
function sketchPathSource(doc:CadDocument,sketch:PlanarSketch,frameOverride?:FaceFrame,consumer?:string):string{
 const {path}=sketchPath(doc,sketch,frameOverride,consumer);
 return `[${[point3(path.start),...path.segments.map(s=>s.kind==='arc'?`arc(${point3(s.via)}, ${point3(s.to)})`:point3(s.to))].join(', ')}]`;
}
const sweepProgram=(profile:string,path:string,options:{twist?:number;scale?:number}={}):{source:string;version:2}=>{
 const {twist=0,scale=1}=options,extra=[...(twist?[`twist: ${num(twist)}`]:[]),...(scale!==1?[`scale: ${num(scale)}`]:[])];
 return {source:`return sweep(\n  ${profile},\n  ${path}${extra.length?`,\n  {${extra.join(', ')}}`:''}\n);`,version:2};
};
/** CAD Script that sweeps a closed profile sketch along a path sketch (`sweep`, document version 88). */
export function buildSketchSweepSource(doc:CadDocument,profileSketchId:string,pathSketchId:string,options:{twist?:number;scale?:number;frameOverride?:FaceFrame;consumer?:string}={}):{source:string;version:2}{
 return sweepProgram(sketchProfileSource(doc,sketchOf(doc,profileSketchId)),sketchPathSource(doc,sketchOf(doc,pathSketchId),options.frameOverride,options.consumer),options);
}
/** CAD Script for a round pipe or rod along a path sketch. Without `wall` it is solid. */
export function buildSketchPipeSource(doc:CadDocument,pathSketchId:string,diameter:number,wall?:number,frameOverride?:FaceFrame,consumer?:string):{source:string;version:2}{
 if(!(diameter>=.02&&diameter<=100000))throw new Error(t('Give the pipe a diameter in millimetres.'));
 if(wall!==undefined&&!(wall>=.01&&wall<diameter/2))throw new Error(t('The wall must be thinner than half the diameter.'));
 const outer=`circle2d(${num(diameter/2)}, 96)`;
 return sweepProgram(wall===undefined?outer:`subtract2d(${outer}, circle2d(${num(diameter/2-wall)}, 96))`,sketchPathSource(doc,sketchOf(doc,pathSketchId),frameOverride,consumer));
}
