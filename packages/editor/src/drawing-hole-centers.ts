// SPDX-License-Identifier: BSD-3-Clause
import type {SketchPoint} from '@brickwright/cad-core';
import type {DrawingLayout} from './drawing-page.js';
import type {ViewHole} from './exact-drawing-projection.js';

const turn=2*Math.PI;
const centerTolerance=1e-6;
const angleTolerance=1e-5;
const distance=(a:SketchPoint,b:SketchPoint)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const sameCenter=(a:SketchPoint,b:SketchPoint)=>distance(a,b)<=centerTolerance;
const sameRadius=(a:number,b:number)=>Math.abs(a-b)<=1e-7*Math.max(1,a,b);

export type HoleCenter=Pick<ViewHole,'center'|'radius'>;
export type ViewCenterMark=HoleCenter&{angle:number};
export type ViewHoleCenters={marks:ViewCenterMark[];rings:HoleCenter[]};

/** A complete regular ring has its centre at the mean of its points. Use every point in the
 * same-size group to check that assumption and require at least four distinct hole centres. */
function boltCircle(holes:readonly HoleCenter[]):HoleCenter|undefined{
 if(holes.length<4)return undefined;
 const center:SketchPoint=[0,0];
 for(const hole of holes){center[0]+=hole.center[0];center[1]+=hole.center[1];}
 center[0]/=holes.length;
 center[1]/=holes.length;
 const radii=holes.map(hole=>distance(hole.center,center));
 const radius=radii.reduce((sum,r)=>sum+r,0)/holes.length;
 if(radius<=centerTolerance||radii.some(r=>Math.abs(radius-r)>centerTolerance+radius*1e-7))return undefined;
 const angles=holes.map(({center:[x,y]})=>Math.atan2(y-center[1],x-center[0])).sort((a,b)=>a-b);
 const step=turn/angles.length;
 if(angles.some((angle,i)=>Math.abs((angles[i+1]??angles[0]+turn)-angle-step)>angleTolerance))return undefined;
 return {center,radius};
}

/** Add paper-space center marks and exact bolt-circle centerlines from end-on visible holes. */
export function addDrawingHoleCenters(page:DrawingLayout,holes:readonly ViewHole[],left:number,bottom:number,factor:number):ViewHoleCenters{
 const marks:ViewCenterMark[]=[];
 const bodies=new Map<number,HoleCenter[]>();
 const paper=([x,y]:SketchPoint):SketchPoint=>[left+x*factor,bottom+y*factor];
 const addCenter=(centers:HoleCenter[],hole:HoleCenter)=>{
  const same=centers.find(({center})=>sameCenter(center,hole.center));
  if(same)same.radius=Math.max(same.radius,hole.radius);
  else centers.push({center:hole.center,radius:hole.radius});
 };
 for(const hole of holes){
  if(!hole.visible)continue;
  const existing=marks.find(({center})=>sameCenter(center,hole.center));
  if(existing)existing.radius=Math.max(existing.radius,hole.radius);
  else marks.push({center:hole.center,radius:hole.radius,angle:0});
  const centers=bodies.get(hole.body)??[];
  addCenter(centers,hole);
  bodies.set(hole.body,centers);
 }
 const rings:HoleCenter[]=[];
 for(const centers of bodies.values()){
  // Group by the outer visible radius at each centre so a counterbore contributes only once.
  const groups:HoleCenter[][]=[];
  for(const hole of centers.sort((a,b)=>a.radius-b.radius)){
   const group=groups.at(-1);
   if(group&&sameRadius(group[0].radius,hole.radius))group.push(hole);
   else groups.push([hole]);
  }
  for(const group of groups){
   const ring=boltCircle(group);
   if(ring){
    if(!rings.some(other=>sameCenter(ring.center,other.center)&&sameRadius(ring.radius,other.radius)))rings.push(ring);
    // Align each bolt-circle hole's center mark radially toward the pitch-circle center (ISO 128).
    for(const member of group){
     const mark=marks.find(item=>sameCenter(item.center,member.center));
     if(mark){
      const raw=Math.atan2(member.center[1]-ring.center[1],member.center[0]-ring.center[0]);
      // Snap exact cardinal directions to 0 so axis-aligned 4-hole squares stay horizontal/vertical.
      const cardinals=Math.round(raw/(Math.PI/2))*(Math.PI/2);
      mark.angle=Math.abs(raw-cardinals)<=angleTolerance?0:raw;
     }
    }
   }
  }
 }
 for(const {center,radius,angle} of marks){
  const [x,y]=paper(center),arm=radius*factor+2;
  const ux=Math.cos(angle)*arm,uy=Math.sin(angle)*arm;
  page.paths.push(
   {stroke:'center',points:[[x-ux,y-uy],[x+ux,y+uy]]},
   {stroke:'center',points:[[x+uy,y-ux],[x-uy,y+ux]]},
  );
 }
 for(const {center,radius} of rings)page.circles.push({center:paper(center),radius:radius*factor,centerline:true});
 return {marks,rings};
}
