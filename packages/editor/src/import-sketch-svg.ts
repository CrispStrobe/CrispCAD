// SPDX-License-Identifier: BSD-3-Clause
// Import an SVG outline into a closed SketchOutlineProfile (P18): converts SVG shapes to XY millimetres
// (Y flipped to Z-up CAD coordinates), removes duplicate/collinear points, and optionally infers constraints.
import {SVGLoader} from 'three/addons/loaders/SVGLoader.js';
import {inferOutlineConstraints,newId,sketchOutline,t} from '@brickwright/cad-core';
import type {SketchOutlineProfile,SketchPoint} from '@brickwright/cad-core';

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
