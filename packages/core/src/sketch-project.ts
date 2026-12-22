// SPDX-License-Identifier: BSD-3-Clause
// Cross-body master-sketch projection with optional clearance offset (PLAN.md P44h).
// Projects any closed sketch onto a principal plane (XY/XZ/YZ) or reusable DatumPlane,
// optionally offsetting its 2D profile outward (+) or inward (-) for mating clearances.
import {t} from './i18n.js';
import {singleShapeSketch} from './sketch-drawing.js';
import {newId} from './document.js';
import type {CadDocument} from './document.js';
import {evaluateSketch} from './features.js';
import type {SketchPlacement,SketchProfile} from './features.js';

const round4=(v:number)=>{const r=Math.round(v*1e4)/1e4;return Object.is(r,-0)?0:r;};

/** Offset a closed 2D polygon outward (+offsetMm for CCW, inward for -offsetMm) with miter clamping. */
export function offsetClosedPolygon2D(points:readonly [number,number][],offsetMm:number):[number,number][]{
 const pts=[...points];
 let area=0;
 for(let i=0;i<pts.length;i++){const [x1,y1]=pts[i],[x2,y2]=pts[(i+1)%pts.length];area+=x1*y2-x2*y1;}
 const sign=area>=0?1:-1;
 if(Math.abs(offsetMm)<1e-9)return pts.map(([x,y])=>[round4(x),round4(y)]);
 const n=pts.length,out:[number,number][]=[];
 for(let i=0;i<n;i++){
  const prev=pts[(i-1+n)%n],curr=pts[i],next=pts[(i+1)%n];
  const e1x=curr[0]-prev[0],e1y=curr[1]-prev[1],l1=Math.hypot(e1x,e1y)||1;
  const e2x=next[0]-curr[0],e2y=next[1]-curr[1],l2=Math.hypot(e2x,e2y)||1;
  // Outward unit normals for CCW (sign=1) or CW (sign=-1)
  const n1x=sign*(e1y/l1),n1y=sign*(-e1x/l1);
  const n2x=sign*(e2y/l2),n2y=sign*(-e2x/l2);
  let bx=n1x+n2x,by=n1y+n2y;
  const bl=Math.hypot(bx,by);
  if(bl<1e-6){
   out.push([round4(curr[0]+n1x*offsetMm),round4(curr[1]+n1y*offsetMm)]);
  }else{
   bx/=bl;by/=bl;
   const denom=bx*n1x+by*n1y;
   const miter=Math.min(4,1/Math.max(0.25,Math.abs(denom)));
   const dist=offsetMm*miter;
   out.push([round4(curr[0]+bx*dist),round4(curr[1]+by*dist)]);
  }
 }
 // Verify the offset polygon did not collapse or invert
 let newArea=0;
 for(let i=0;i<out.length;i++){const [x1,y1]=out[i],[x2,y2]=out[(i+1)%out.length];newArea+=x1*y2-x2*y1;}
 if(Math.abs(newArea)<1e-6||Math.sign(newArea)!==Math.sign(area))
  throw new Error(t('Offset collapses the projected sketch profile; use a smaller inward offset.'));
 return out;
}

/** Project an existing closed sketch onto a target plane (principal or datum) with optional clearance offset. */
export function buildProjectedSketchProfile(doc:CadDocument,sourceSketchId:string,offsetMm=0):SketchProfile{
 const src=doc.sketches?.[sourceSketchId];
 if(!src)throw new Error(t`Sketch not found: ${sourceSketchId}`);
 const ev=evaluateSketch(singleShapeSketch(src),doc);
 if(!ev.contour||ev.contour.length<3)throw new Error(t`Sketch ${src.name} is not a closed profile.`);
 const outer=offsetClosedPolygon2D(ev.contour,offsetMm);
 if(!ev.holes?.length){
  return {kind:'outline',id:newId(),points:outer};
 }
 const holes=ev.holes.map(h=>offsetClosedPolygon2D(h,-offsetMm));
 return {
  kind:'region',
  id:newId(),
  loops:[
   {kind:'outline',id:newId(),points:outer},
   ...holes.map(points=>({kind:'outline' as const,id:newId(),points})),
  ],
 };
}

export function resolvePlaneChoice(doc:CadDocument,raw:string):SketchPlacement{
 const upper=raw.toUpperCase();
 if(upper==='XY'||upper==='XZ'||upper==='YZ')return upper;
 const datum=doc.datumPlanes?.[raw]??Object.values(doc.datumPlanes??{}).find(p=>p.name===raw);
 if(datum)return {datum:datum.id};
 throw new Error(t`Unknown plane or datum plane: ${raw}`);
}
