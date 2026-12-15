// SPDX-License-Identifier: BSD-3-Clause
/**
 * Where a sketch on a face reaches past the face (P40): by how much on each side of the box around the face's edges, and the
 * parts that lie outside, to draw them differently. Allowed: a cut there makes a notch, an extrusion an overhang.
 * Everything in the sketch's coordinates on the face.
 */
import type {Point2} from './face-snap.js';

export type FaceSide='left'|'right'|'lower'|'upper';
export interface FaceBox {readonly min:Point2;readonly max:Point2}
/** How far (mm) the loops reach past each side of the box, largest first; sides they stay inside are left out. */
export function pastFace(loops:readonly (readonly Point2[])[],box:FaceBox,tolerance=1e-6):{side:FaceSide;by:number}[]{
 const points=loops.flat();if(!points.length)return [];
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
 const sides:{side:FaceSide;by:number}[]=[
  {side:'left',by:box.min[0]-Math.min(...xs)},{side:'right',by:Math.max(...xs)-box.max[0]},
  {side:'lower',by:box.min[1]-Math.min(...ys)},{side:'upper',by:Math.max(...ys)-box.max[1]},
 ];
 return sides.filter(s=>s.by>tolerance).map(s=>({side:s.side,by:Number(s.by.toFixed(6))+0})).sort((a,b)=>b.by-a.by);
}
/** A closed polygon cut by a half plane: the part where `inside` holds (Sutherland–Hodgman). */
function clip(polygon:readonly Point2[],axis:0|1,limit:number,below:boolean):Point2[]{
 const keep=(p:Point2)=>below?p[axis]<=limit:p[axis]>=limit,out:Point2[]=[];
 for(let i=0;i<polygon.length;i++){
  const a=polygon[i],b=polygon[(i+1)%polygon.length],ka=keep(a),kb=keep(b);
  if(ka)out.push(a);
  if(ka!==kb){const s=(limit-a[axis])/(b[axis]-a[axis]),p:[number,number]=[a[0]+(b[0]-a[0])*s,a[1]+(b[1]-a[1])*s];p[axis]=limit;out.push(p);}
 }
 return out;
}
/** The parts of a contour outside the box, one polygon per side it passes (corners may be counted twice). */
export function outsideParts(contour:readonly Point2[],box:FaceBox):Point2[][]{
 const parts=[clip(contour,0,box.min[0],true),clip(contour,0,box.max[0],false),clip(contour,1,box.min[1],true),clip(contour,1,box.max[1],false)];
 return parts.filter(part=>part.length>=3&&Math.abs(area(part))>1e-9);
}
const area=(p:readonly Point2[])=>p.reduce((sum,a,i)=>{const b=p[(i+1)%p.length];return sum+a[0]*b[1]-b[0]*a[1];},0)/2;
/** Hatching for a polygon: lines across it at `spacing`, at 45°, clipped to it (even-odd). */
export function hatch(polygon:readonly Point2[],spacing:number):[Point2,Point2][]{
 if(polygon.length<3||!(spacing>0))return [];
 // In the frame turned by 45°: u = (x + y)/√2, w = (y − x)/√2; lines of constant w.
 const r=Math.SQRT1_2,to=(p:Point2):Point2=>[(p[0]+p[1])*r,(p[1]-p[0])*r],from=(u:number,w:number):Point2=>[(u-w)*r,(u+w)*r];
 const turned=polygon.map(to),ws=turned.map(p=>p[1]),lines:[Point2,Point2][]=[];
 for(let w=Math.ceil(Math.min(...ws)/spacing)*spacing;w<=Math.max(...ws);w+=spacing){
  const hits:number[]=[];
  for(let i=0;i<turned.length;i++){const a=turned[i],b=turned[(i+1)%turned.length];if((a[1]<=w)!==(b[1]<=w))hits.push(a[0]+(w-a[1])/(b[1]-a[1])*(b[0]-a[0]));}
  hits.sort((a,b)=>a-b);
  for(let i=0;i+1<hits.length;i+=2)lines.push([from(hits[i],w),from(hits[i+1],w)]);
  if(lines.length>400)break;
 }
 return lines;
}
