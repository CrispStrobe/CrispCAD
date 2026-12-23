// SPDX-License-Identifier: BSD-3-Clause
// Where the lines of other sketches run through the plane of a sketch: exact points to draw to, as a loft's guide curve needs.
import type {CadDocument,Vec3} from './document.js';
import type {FaceFrame} from './face-sketch.js';
import {evaluateLoft} from './loft-feature.js';
import {sketchPath,sketchPlaneFrame} from './loft-sweep.js';
import {pathCrossings} from './space-curve.js';
import {drawingFromProfile} from './sketch-edit.js';
import {drawnMeetings} from './sketch-drawing.js';
import type {SketchPoint} from './sketch-outline.js';
import type {PlanarSketch} from './features.js';

export interface SketchCrossing {readonly at:SketchPoint;/** The sketch whose line runs through the plane here. */readonly sketch:string}
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],minus=(a:Vec3,b:Vec3):Vec3=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
/** Sketches on a face of a body are left out: where they lie is only known to the exact kernel. A sketch that a loft moves off its plane counts where the loft puts it. */
export function sketchCrossings(doc:CadDocument,plane:FaceFrame,except?:string):SketchCrossing[]{
 const found:SketchCrossing[]=[],places:{sketch:PlanarSketch;frame:FaceFrame}[]=[];
 for(const sketch of Object.values(doc.sketches??{}))if(sketch.id!==except)try{places.push({sketch,frame:sketchPlaneFrame(doc,sketch.plane)});}catch{/* On a face. */}
 for(const node of Object.values(doc.nodes))if(node.kind==='loft')evaluateLoft(node,doc).sections.forEach((section,i)=>{const {sketch,frame}=section;if(frame&&node.sections[i].offset!==undefined&&sketch.id!==except)places.push({sketch,frame});});
 for(const {sketch,frame} of places){
  if(sketch.profile.kind==='space'){for(const p of pathCrossings(sketchPath(doc,sketch).path,plane)){const d=minus(p,plane.origin),at:SketchPoint=[dot(d,plane.u),dot(d,plane.v)];if(!found.some(f=>Math.hypot(f.at[0]-at[0],f.at[1]-at[1])<1e-7))found.push({at,sketch:sketch.name});}continue;}
  // In the other sketch, this plane is the line a x + b y = c.
  const a=dot(plane.n,frame.u),b=dot(plane.n,frame.v),c=dot(plane.n,minus(plane.origin,frame.origin)),l=a*a+b*b;if(l<1e-12)continue;
  const drawing=drawingFromProfile(sketch.profile,doc),spots=Object.values(drawing.points),foot:SketchPoint=[a*c/l,b*c/l];
  const far=1+2*Math.max(Math.hypot(...foot),...spots.map(p=>Math.hypot(...p)),0)+Math.max(0,...drawing.curves.map(q=>q.kind==='circle'?q.radius:q.kind==='arc'?2*Math.abs(q.bulge)*Math.hypot(drawing.points[q.from][0]-drawing.points[q.to][0],drawing.points[q.from][1]-drawing.points[q.to][1]):0)),way=[-b/Math.sqrt(l)*far,a/Math.sqrt(l)*far];
  const points={...drawing.points,'plane-a':[foot[0]-way[0],foot[1]-way[1]] as SketchPoint,'plane-b':[foot[0]+way[0],foot[1]+way[1]] as SketchPoint};
  for(const curve of drawing.curves)if(!curve.construction)for(const [x,y] of drawnMeetings({points},curve,{id:'plane',kind:'line',from:'plane-a',to:'plane-b'})){
   const d=minus(frame.origin.map((v,i)=>v+x*frame.u[i]+y*frame.v[i]) as Vec3,plane.origin),at:SketchPoint=[dot(d,plane.u),dot(d,plane.v)];
   if(!found.some(f=>Math.hypot(f.at[0]-at[0],f.at[1]-at[1])<1e-7))found.push({at,sketch:sketch.name});
  }
 }
 return found;
}
