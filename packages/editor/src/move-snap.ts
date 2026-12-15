// SPDX-License-Identifier: BSD-3-Clause
// Snapping while bodies are moved on the workplane (P25): the moved selection's box (its corners, the middles of its sides
// and its middle) lands on the corners, side middles and middles of the other bodies' boxes, where lines through two of
// them cross, in line with one, on the extension of a side or on a side. What it rested on is remembered for the rest of
// the move. One pure function decides (point-snap.ts); this keeps the scene and the memory of one move.
import {snapPoint,t} from '@brickwright/cad-core';
import type {Point2,PointSnap,SnapTarget,Vec3} from '@brickwright/cad-core';

export interface MoveSnapBody {readonly id:string;readonly name:string;readonly min:Vec3;readonly max:Vec3}
export interface MoveSnapResult {readonly dx:number;readonly dy:number;readonly snap?:PointSnap;/** The moved box's point that met it, after the move. */readonly at?:Point2}
const PRIORITY=['corner','edge-middle','middle','origin','point','crossing','aligned','extension','parallel','on-edge'];

/** The targets of a box seen from above: corners, the middles of its sides and its middle, with its sides as edges. */
export function boxTargets(body:MoveSnapBody):{points:SnapTarget[];edges:[Point2,Point2][]}{
 const [x0,y0]=body.min,[x1,y1]=body.max,c:Point2[]=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
 const edges=c.map((p,i)=>[p,c[(i+1)%4]] as [Point2,Point2]);
 return {points:[...c.map(at=>({at,kind:'corner' as const,label:t`corner of ${body.name}`})),
  ...edges.map(([a,b])=>({at:[(a[0]+b[0])/2,(a[1]+b[1])/2] as Point2,kind:'edge-middle' as const,label:t`middle of a side of ${body.name}`})),
  {at:[(x0+x1)/2,(y0+y1)/2],kind:'middle',label:t`middle of ${body.name}`}],edges};
}

export function createMoveSnap(){
 let own:Point2[]=[],points:SnapTarget[]=[],edges:[Point2,Point2][]=[],memory:readonly SnapTarget[]=[];
 return {
  /** At the start of a move: the moved bodies and the others, boxes in world millimetres. */
  begin(moved:readonly MoveSnapBody[],others:readonly MoveSnapBody[]){
   memory=[];
   if(!moved.length){own=[];return;}
   const min=[0,1].map(i=>Math.min(...moved.map(b=>b.min[i]))),max=[0,1].map(i=>Math.max(...moved.map(b=>b.max[i])));
   own=boxTargets({id:'',name:'',min:[min[0],min[1],0],max:[max[0],max[1],0]}).points.map(p=>p.at);
   const scene=others.map(boxTargets);
   points=[...scene.flatMap(s=>s.points),{at:[0,0],kind:'origin',label:t('the origin')}];edges=scene.flatMap(s=>s.edges);
  },
  /** A proposed move along X and Y, and the move after snapping. `tolerance` in mm. */
  adjust(dx:number,dy:number,tolerance:number):MoveSnapResult{
   let best:{snap:PointSnap;rank:number;d:number;from:Point2}|undefined;
   for(const p of own){
    const at:Point2=[p[0]+dx,p[1]+dy],snap=snapPoint(at,{points,edges},memory,{tolerance,step:0});
    if(snap.reason==='step')continue;
    const rank=PRIORITY.indexOf(snap.reason),d=Math.hypot(snap.point[0]-at[0],snap.point[1]-at[1]);
    if(!best||rank<best.rank||rank===best.rank&&d<best.d)best={snap,rank,d,from:at};
   }
   if(!best)return {dx,dy};
   memory=best.snap.memory;
   return {dx:dx+best.snap.point[0]-best.from[0],dy:dy+best.snap.point[1]-best.from[1],snap:best.snap,at:best.snap.point};
  },
  end(){memory=[];own=[];points=[];edges=[];},
  get memory(){return memory;},
 };
}
