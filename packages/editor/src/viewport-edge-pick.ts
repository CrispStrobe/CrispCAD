// SPDX-License-Identifier: BSD-3-Clause
// Picking B-rep edges directly in the 3D view, for exact fillets and chamfers of chosen edges.
// The exact kernel lists the body's edges (sample points and stable references, the same listing
// the dialog's line drawing uses); this draws them over the body as wide lines and toggles the edge
// nearest to a tap or click. A touch gets a wider target than a mouse, so a finger on a tablet can
// pick an edge without a keyboard. Visibility is tested at the edge itself: the nearest edge
// within the tap radius whose own point under the tap is not behind the rendered surface wins, so a
// hidden edge that projects next to a visible one (the far side of a thin plate) never takes the
// tap from it, whether the tap lands on the body or just off its silhouette. A hidden edge may be
// picked after turning the view.
import * as THREE from 'three';
import {LineSegments2} from 'three/addons/lines/LineSegments2.js';
import {LineSegmentsGeometry} from 'three/addons/lines/LineSegmentsGeometry.js';
import {LineMaterial} from 'three/addons/lines/LineMaterial.js';

/** Screen distance (CSS px) within which a tap picks an edge: wide for a finger, narrower for a mouse. */
export const EDGE_PICK_TOUCH_PX=24,EDGE_PICK_MOUSE_PX=10;

export interface PickableEdge {
 /** World points from start to end. */
 readonly points:readonly (readonly number[])[];
 /** False for edges without a stable reference (drawn dimmed, never picked). */
 readonly pickable:boolean;
}
/** One edge projected to the screen: CSS px from the canvas's top left and depth along the view. */
export interface ProjectedEdge {
 readonly xy:readonly (readonly [number,number])[];readonly depth:readonly number[];readonly pickable:boolean;
 /**
  * Projected through a perspective camera: along a segment, depth is not linear in screen
  * position (the near half of a receding edge covers more of the screen), but the inverse of the
  * depth along the camera's axis is. `viewDepth` holds that depth per point and `rayScale` turns it
  * into depth along the ray (1 / the cosine between the ray and the camera's axis).
  */
 readonly perspective?:{readonly viewDepth:readonly number[];readonly rayScale:number};
}
/** Depth at screen parameter `t` between the depths `a` and `b` of a segment's ends. */
export function depthAlong(edge:ProjectedEdge,segment:number,t:number):number{
 const j=Math.min(edge.depth.length-1,segment+1),p=edge.perspective;
 if(p){const a=p.viewDepth[segment],b=p.viewDepth[j];if(a>0&&b>0)return p.rayScale/((1-t)/a+t/b);}
 const a=edge.depth[segment],b=edge.depth[j];return a+(b-a)*t;
}

/**
 * Where screen parameter `t` along a segment lies along the world segment (0 at its start, 1 at
 * its end). In perspective, screen position is linear in 1 / depth, not in depth.
 */
export function worldParameter(edge:ProjectedEdge,segment:number,t:number):number{
 const j=Math.min(edge.xy.length-1,segment+1),p=edge.perspective;
 if(p){const a=p.viewDepth[segment],b=p.viewDepth[j];if(a>0&&b>0){const den=(1-t)*b+t*a;return den>0?t*a/den:t;}}
 return t;
}

/** The closest point of the polyline `xy` to (x, y): its distance, segment and parameter on it. */
export function closestOnPolyline(xy:readonly (readonly [number,number])[],x:number,y:number):{distance:number;segment:number;t:number}{
 if(xy.length===1)return {distance:Math.hypot(xy[0][0]-x,xy[0][1]-y),segment:0,t:0};
 let best={distance:Infinity,segment:0,t:0};
 for(let i=0;i+1<xy.length;i++){
  const [ax,ay]=xy[i],[bx,by]=xy[i+1],dx=bx-ax,dy=by-ay,length=dx*dx+dy*dy;
  const t=length>0?Math.min(1,Math.max(0,((x-ax)*dx+(y-ay)*dy)/length)):0;
  const distance=Math.hypot(ax+t*dx-x,ay+t*dy-y);
  if(distance<best.distance)best={distance,segment:i,t};
 }
 return best;
}

/**
 * The edge a tap at (x, y) picks: the nearest pickable edge within `radius` px whose nearest point
 * is not behind the surface the tap meets. `surfaceDepth` is the depth of that surface along the
 * view (Infinity when the tap meets no body) and `slack` how far behind it an edge still counts as
 * on it (edges lie on the surface, and the surface under the finger is not exactly at the edge).
 * Returns the edge's index or -1.
 */
export function pickEdgeAt(edges:readonly ProjectedEdge[],x:number,y:number,radius:number,surfaceDepth=Infinity,slack=0):number{
 let best=-1,bestDistance=Infinity;
 edges.forEach((edge,i)=>{
  if(!edge.pickable||!edge.xy.length)return;
  const near=closestOnPolyline(edge.xy,x,y);
  if(near.distance>radius||near.distance>=bestDistance)return;
  const depth=depthAlong(edge,near.segment,near.t);
  if(depth>surfaceDepth+slack)return;
  best=i;bestDistance=near.distance;
 });
 return best;
}

/**
 * The edge a tap at (x, y) picks, with visibility tested at each edge's own point: the nearest
 * pickable edge within `radius` px for which `visible(index, segment, t)` holds (`segment`, `t`:
 * the edge's closest point to the tap on screen). A nearer hidden edge never wins over a visible
 * one, and a hidden edge alone is not picked. Returns the edge's index or -1.
 */
export const pickVisibleEdgeAt=(edges:readonly ProjectedEdge[],x:number,y:number,radius:number,visible:(index:number,segment:number,t:number)=>boolean):number=>visibleEdgesAt(edges,x,y,radius,visible,1)[0]??-1;
/** The same for all such edges (at most `most`), nearest first. */
export function visibleEdgesAt(edges:readonly ProjectedEdge[],x:number,y:number,radius:number,visible:(index:number,segment:number,t:number)=>boolean,most=8):number[]{
 const candidates:{index:number;distance:number;segment:number;t:number}[]=[];
 edges.forEach((edge,index)=>{
  if(!edge.pickable||!edge.xy.length)return;
  const near=closestOnPolyline(edge.xy,x,y);
  if(near.distance<=radius)candidates.push({index,...near});
 });
 candidates.sort((a,b)=>a.distance-b.distance||a.index-b.index);
 const found:number[]=[];
 for(const c of candidates){if(found.length>=most)break;if(visible(c.index,c.segment,c.t))found.push(c.index);}
 return found;
}

const COLOURS={pickable:'#6fd3ff',picked:'#0a5fe0',casing:'#ffffff',failed:'#d3222a',unpickable:'#5c6f7c'};

/** The overlay of edges in the scene; `project` gives screen positions for hit tests. */
export function createEdgeOverlay(scene:THREE.Scene,edges:readonly PickableEdge[]){
 const group=new THREE.Group();group.name='edge-pick';
 group.matrixAutoUpdate=false;scene.add(group);
 // Two passes: the edges in front, wide and opaque; the hidden ones faint, through the body.
 const front=new LineMaterial({vertexColors:true,linewidth:2,depthTest:true,transparent:false});
 const hidden=new LineMaterial({vertexColors:true,linewidth:1.5,depthTest:false,transparent:true,opacity:.28,depthWrite:false});
 const positions:number[]=[],ranges:{start:number;count:number}[]=[];
 for(const edge of edges){
  const start=positions.length/6;
  for(let i=0;i+1<edge.points.length;i++)positions.push(...edge.points[i].slice(0,3),...edge.points[i+1].slice(0,3));
  ranges.push({start,count:positions.length/6-start});
 }
 const geometry=new LineSegmentsGeometry();geometry.setPositions(positions);
 const colours=new Float32Array(positions.length);
 const frontLines=new LineSegments2(geometry,front),hiddenLines=new LineSegments2(geometry,hidden);
 frontLines.renderOrder=60;hiddenLines.renderOrder=59;
 group.add(hiddenLines,frontLines);
 // Chosen edges: a blue line in a white casing, which shows on a body of any colour; faint where hidden.
 const line=(color:string,linewidth:number,renderOrder:number,seen:boolean)=>{
  const material=new LineMaterial({color:new THREE.Color(color),linewidth,depthTest:seen,transparent:true,opacity:seen?1:.45,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-6,polygonOffsetUnits:-6});
  return {material,renderOrder,seen,tinted:color===COLOURS.picked};
 };
 const size=new THREE.Box3().setFromArray(positions).getSize(new THREE.Vector3()).length()||1;
 const chosen=[line(COLOURS.picked,2,61,false),line(COLOURS.casing,8,62,true),line(COLOURS.picked,4.5,63,true)];
 // Hidden behind the body they are faint and dashed.
 Object.assign(chosen[0].material,{dashed:true,dashSize:size/70,gapSize:size/110});
 let chosenGeometry:LineSegmentsGeometry|undefined,chosenLines:LineSegments2[]=[];
 function clearChosen(){group.remove(...chosenLines);chosenLines=[];chosenGeometry?.dispose();chosenGeometry=undefined;}
 const colour=new THREE.Color();
 function paint(picked:ReadonlySet<number>,{failed=false,focus=-1,quiet=false}:{failed?:boolean;focus?:number;quiet?:boolean}={}){
  frontLines.visible=hiddenLines.visible=!quiet||focus>=0;
  edges.forEach((edge,i)=>{
   colour.set(i===focus?COLOURS.casing:picked.has(i)?COLOURS.picked:edge.pickable?COLOURS.pickable:COLOURS.unpickable);
   const {start,count}=ranges[i];
   for(let s=start;s<start+count;s++)for(let v=0;v<2;v++)colours.set([colour.r,colour.g,colour.b],6*s+3*v);
  });
  geometry.setColors(colours);
  clearChosen();for(const {material,tinted} of chosen)if(tinted)material.color.set(failed?COLOURS.failed:COLOURS.picked);
  const segments=[...picked].flatMap(i=>ranges[i]?positions.slice(6*ranges[i].start,6*(ranges[i].start+ranges[i].count)):[]);
  if(!segments.length)return;
  chosenGeometry=new LineSegmentsGeometry();chosenGeometry.setPositions(segments);
  chosenLines=(quiet?chosen.slice(0,1):chosen).map(({material,renderOrder,seen})=>{const lines=new LineSegments2(chosenGeometry!,material);lines.renderOrder=renderOrder;if(!seen)lines.computeLineDistances();return lines;});
  group.add(...chosenLines);
 }
 paint(new Set());
 const point=new THREE.Vector3();
 return {
  paint,
  /** The edges in screen px (relative to the canvas) and depth along the ray direction from `origin`. */
  project(camera:THREE.Camera,width:number,height:number,origin:THREE.Vector3,direction:THREE.Vector3):ProjectedEdge[]{
   const perspective=(camera as THREE.PerspectiveCamera).isPerspectiveCamera===true;
   const eye=new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld),axis=camera.getWorldDirection(new THREE.Vector3());
   const rayScale=1/Math.max(1e-6,direction.clone().normalize().dot(axis));
   return edges.map(edge=>{
    const xy:[number,number][]=[],depth:number[]=[],viewDepth:number[]=[];
    for(const p of edge.points){
     point.set(p[0],p[1],p[2]);
     depth.push(point.clone().sub(origin).dot(direction));
     if(perspective)viewDepth.push(point.clone().sub(eye).dot(axis));
     point.project(camera);
     xy.push([(point.x+1)*width/2,(1-point.y)*height/2]);
    }
    return {xy,depth,pickable:edge.pickable,...(perspective?{perspective:{viewDepth,rayScale}}:{})};
   });
  },
  /** The world point at parameter `s` (0–1) of segment `segment` of edge `index`. */
  pointOn(index:number,segment:number,s:number):THREE.Vector3{
   const pts=edges[index].points,a=pts[Math.min(segment,pts.length-1)],b=pts[Math.min(segment+1,pts.length-1)];
   return new THREE.Vector3(a[0]+(b[0]-a[0])*s,a[1]+(b[1]-a[1])*s,a[2]+(b[2]-a[2])*s);
  },
  dispose(){scene.remove(group);clearChosen();chosen.forEach(({material})=>material.dispose());geometry.dispose();front.dispose();hidden.dispose();},
 };
}
export type EdgeOverlay=ReturnType<typeof createEdgeOverlay>;
