// SPDX-License-Identifier: BSD-3-Clause
// Import an SVG outline into a closed SketchOutlineProfile (P18): converts SVG shapes to XY millimetres
// (Y flipped to Z-up CAD coordinates), removes duplicate/collinear points, and optionally infers constraints.
import type {CubicBezierCurve,EllipseCurve} from 'three';
import {SVGLoader} from 'three/addons/loaders/SVGLoader.js';
import {SketchDraft,emptyDrawing,inferOutlineConstraints,newId,sketchOutline,t} from '@brickwright/cad-core';
import type {SketchDrawingProfile,SketchOutlineProfile,SketchPoint} from '@brickwright/cad-core';

/** Remove duplicate closing/consecutive vertices and collinear middle points along straight edges. */
function simplifyPolygon(raw:readonly SketchPoint[]):SketchPoint[]{
 const pts:SketchPoint[]=[];
 for(const [x,y] of raw){
  const rx=Number(x.toFixed(6))||0,ry=Number(y.toFixed(6))||0;
  const prev=pts.at(-1);
  if(!prev||Math.hypot(rx-prev[0],ry-prev[1])>1e-4)pts.push([rx,ry]);
 }
 if(pts.length>1&&Math.hypot(pts[0][0]-pts.at(-1)![0],pts[0][1]-pts.at(-1)![1])<=1e-4)pts.pop();
 // Drop interior collinear points along straight runs so SVG rects/polygons keep exact corner counts.
 const cleaned:SketchPoint[]=[];
 for(let i=0;i<pts.length;i++){
  const a=pts[(i-1+pts.length)%pts.length],b=pts[i],c=pts[(i+1)%pts.length];
  const abx=b[0]-a[0],aby=b[1]-a[1],bcx=c[0]-b[0],bcy=c[1]-b[1];
  const la=Math.hypot(abx,aby),lb=Math.hypot(bcx,bcy);
  if(la>1e-5&&lb>1e-5&&Math.abs(abx*bcy-aby*bcx)/(la*lb)<1e-4&&(abx*bcx+aby*bcy)>0)continue;
  cleaned.push(b);
 }
 return cleaned;
}

/** Parse SVG markup into a closed SketchOutlineProfile in millimetres, optionally with inferred constraints. */
export function importSketchSvg(text:string,options:{constrain?:boolean}={}):SketchOutlineProfile{
 const trimmed=text.trim();
 if(!trimmed)throw new Error(t('The SVG file is empty.'));
 const paths=new SVGLoader().parse(trimmed).paths;
 const shapes=paths.flatMap(path=>SVGLoader.createShapes(path));
 if(!shapes.length)throw new Error(t('The SVG file contains no closed outline shapes.'));
 // Take the largest outer contour by bounding-box area.
 let best:SketchPoint[]=[],bestArea=-1;
 for(const shape of shapes){
  const raw=shape.getPoints(12).map(p=>[p.x,-p.y] as SketchPoint);
  const pts=simplifyPolygon(raw);
  if(pts.length<3)continue;
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  for(const [x,y] of pts){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
  const area=(maxX-minX)*(maxY-minY);
  if(area>bestArea){bestArea=area;best=pts;}
 }
 if(best.length<3)throw new Error(t('The SVG file contains no valid closed outline.'));
 const normalized=sketchOutline(best);
 const base:SketchOutlineProfile={kind:'outline',id:newId(),points:normalized};
 if(options.constrain){
  const inferred=inferOutlineConstraints(base);
  if(inferred)return {...base,...inferred};
 }
 return base;
}

/** Every shape and line of an SVG as a drawn sketch: lines stay lines, round arcs arcs, circles circles; other curves become
 * arcs that run into each other. */
export function readSketchSvg(text:string):SketchDrawingProfile{
 if(!text.trim())throw new Error(t('The SVG file is empty.'));
 const draft=new SketchDraft(emptyDrawing(newId())),flat=(p:{x:number;y:number}):SketchPoint=>[p.x,-p.y];
 for(const path of new SVGLoader().parse(text.trim()).paths){
  const filled=path.userData?.style?.fill!=='none';
  for(const sub of path.subPaths){
   for(const curve of sub.curves){
    const a=flat(curve.getPoint(0)),b=flat(curve.getPoint(1)),far=Math.hypot(a[0]-b[0],a[1]-b[1]);
    if(curve.type==='LineCurve'){if(far>1e-5)draft.line(draft.point(a),draft.point(b));continue;}
    const round=curve as EllipseCurve;
    if(curve.type==='EllipseCurve'&&Math.abs(round.xRadius-round.yRadius)<1e-6*round.xRadius){
     const full=Math.PI*2;let sweep=round.aEndAngle-round.aStartAngle;while(sweep<0)sweep+=full;while(sweep>full+1e-9)sweep-=full;
     if(sweep<1e-9||far<1e-5){draft.circle(draft.point([round.aX,-round.aY]),round.xRadius);continue;}
     // SVG counts Y downward, so what turns one way there turns the other way here.
     if(round.aClockwise)sweep-=full;if(Math.abs(sweep)<full-.01){draft.arc(draft.point(a),draft.point(b),-Math.tan(sweep/4));continue;}
    }
    const n=curve.type==='EllipseCurve'?16:4,points:SketchPoint[]=[],ways:SketchPoint[]=[];
    for(let i=0;i<=n;i++){const p=flat(curve.getPoint(i/n)),w=(curve as CubicBezierCurve).getTangent(i/n);if(points.length&&Math.hypot(p[0]-points.at(-1)![0],p[1]-points.at(-1)![1])<=.006)continue;points.push(p);ways.push([w.x,-w.y]);}
    if(points.length<2)continue;const closed=far<1e-5&&points.length>3;if(closed&&Math.hypot(points[0][0]-points.at(-1)![0],points[0][1]-points.at(-1)![1])<=.006){points.pop();ways.pop();}
    draft.smooth(points,closed,ways);
   }
   const first=sub.curves[0],end=sub.curves.at(-1);if(!first||!end||!filled&&!sub.autoClose)continue;
   const a=flat(end.getPoint(1)),b=flat(first.getPoint(0));if(Math.hypot(a[0]-b[0],a[1]-b[1])>1e-5)draft.line(draft.point(a),draft.point(b));
  }
 }
 if(!draft.curves.length)throw new Error(t('The SVG file contains no closed outline shapes.'));
 return draft.profile;
}
