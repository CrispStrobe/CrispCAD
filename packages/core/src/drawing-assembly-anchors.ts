// SPDX-License-Identifier: BSD-3-Clause
// What a dimension on an assembly sheet can be attached to, by command: the projected straight edges,
// circles and arcs the drawing dialog lets a user tap, each with an id that says what it is.
//
//   edge:<body>:<view>:<x,y,z>:<x,y,z>     a straight edge by its end points
//   circle:<body>:<view>:<x,y,z>:r<radius>  a circle by its centre and radius (arc:… for an arc)
//
// Coordinates are millimetres in the body's own coordinates, so an id stays valid when the body moves.
// An id names geometry, not a position in a list: after a change it either finds the same edge or
// circle again or is refused. It never stands for another one.
import {t} from './i18n.js';
import type {CadDocument,Vec3} from './document.js';
import type {AssemblyCurveSource,AssemblyDistanceAnchor,ExactEdgeFaces} from './drawing-sheet.js';

export type DrawingViewIndex=0|1|2;
export const drawingViewWords=['top','front','right'] as const;
export type DrawingAnchorKind='edge'|'circle'|'arc';
export interface DrawingAssemblyAnchor {
 id:string; label:string; kind:DrawingAnchorKind; bodyId:string; view:DrawingViewIndex;
 /** Model coordinates: an edge's two ends, or a circle's centre. */
 world:Vec3[];
 /** Circles and arcs: the radius in model millimetres. */
 radius?:number;
 /** The sheet directions in which a distance to it is defined (an edge: only across it). */
 axes:('x'|'y')[];
 /** What a distance dimension saves. */
 distance:AssemblyDistanceAnchor;
 /** Edges: what an edge length saves. */
 endpoints?:[Vec3,Vec3]; faces?:ExactEdgeFaces;
 /** Circles and arcs: what a diameter, radius or arc length saves, and which of them it has. */
 source?:AssemblyCurveSource; curveKinds?:('radius'|'diameter'|'arc-length')[];
}

const coordinate=(value:number)=>String(+value.toFixed(4)+0);
const point=(value:readonly number[])=>value.map(coordinate).join(',');
const order=(a:readonly number[],b:readonly number[])=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2];

export function drawingEdgeAnchorId(bodyId:string,view:DrawingViewIndex,[a,b]:readonly [Vec3,Vec3]):string{
 return `edge:${bodyId}:${drawingViewWords[view]}:${[point(a),point(b)].sort((p,q)=>order(p.split(',').map(Number),q.split(',').map(Number))).join(':')}`;
}
export function drawingCircleAnchorId(bodyId:string,view:DrawingViewIndex,center:Vec3,radius:number,arc=false):string{
 return `${arc?'arc':'circle'}:${bodyId}:${drawingViewWords[view]}:${point(center)}:r${coordinate(radius)}`;
}
/** What a saved dimension names a curve by: its id in `drawing anchors`, or the cylinder or sketch it follows. */
export const drawingCurveSourceId=(bodyId:string,view:DrawingViewIndex,source:AssemblyCurveSource):string=>source==='cylinder'?`cylinder:${bodyId}:${drawingViewWords[view]}`
 :'center' in source?drawingCircleAnchorId(bodyId,view,source.center,source.radius):`${source.anchor}:${bodyId}:${drawingViewWords[view]}`;
export const drawingDistanceAnchorId=(anchor:AssemblyDistanceAnchor,view:DrawingViewIndex):string=>'edge' in anchor
 ?drawingEdgeAnchorId(anchor.bodyId,view,anchor.edge):drawingCurveSourceId(anchor.bodyId,view,anchor.curve);

/** An id with its body's name replaced by the body's id, so that a script can name the part it draws. */
export function anchorWithBodyId(doc:CadDocument,id:string):string{
 const match=/^(edge|circle|arc):(.+)((?::[^:]+){3})$/.exec(id);
 if(!match||doc.roots.includes(match[2]))return id;
 const bodies=doc.roots.filter(root=>doc.nodes[root].name===match[2]);
 if(bodies.length>1)throw new Error(t`Several bodies are called ${match[2]}; give its id.`);
 return bodies.length?`${match[1]}:${bodies[0]}${match[3]}`:id;
}

/** Ids differ by less than this only through rounding and the mesh's 32-bit coordinates. */
const SAME=2e-4;
function parts(id:string):{kind:string;body:string;view:string;numbers:number[]}|undefined{
 const [kind,body,view,a,b,...rest]=id.split(':');
 if(!['edge','circle','arc'].includes(kind)||!body||!a||!b||rest.length)return undefined;
 const numbers=[...a.split(','),...(kind==='edge'?b.split(','):[b.replace(/^r/,'')])].map(value=>value.trim()===''?NaN:Number(value));
 return numbers.length===(kind==='edge'?6:4)&&numbers.every(Number.isFinite)?{kind,body,view,numbers}:undefined;
}
/** The anchor an id names among those of the sheet as it is now, or an error that says it is gone. */
export function findDrawingAssemblyAnchor(anchors:readonly DrawingAssemblyAnchor[],id:string):DrawingAssemblyAnchor{
 const exact=anchors.find(anchor=>anchor.id===id);
 if(exact)return exact;
 const wanted=parts(id);
 if(!wanted)throw new Error(t`${id} is not an edge or circle of an assembly sheet. List them with drawing anchors "sheet".`);
 const family=(kind:string)=>kind==='edge'?'edge':'circle';
 let found:DrawingAssemblyAnchor|undefined,distance=SAME;
 for(const anchor of anchors){
  if(family(anchor.kind)!==family(wanted.kind)||anchor.bodyId!==wanted.body||drawingViewWords[anchor.view]!==wanted.view)continue;
  const has=parts(anchor.id)!.numbers,turns=anchor.kind==='edge'?[has,[...has.slice(3),...has.slice(0,3)]]:[has];
  for(const numbers of turns){
   const apart=Math.max(...numbers.map((value,i)=>Math.abs(value-wanted.numbers[i])));
   if(apart<distance){distance=apart;found=anchor;}
  }
 }
 if(!found)throw new Error(t`${id} is not a visible edge or circle of this sheet now. List them with drawing anchors "sheet".`);
 return found;
}

export interface DrawingAnchorFilter {
 body?:string; view?:DrawingViewIndex; kind?:'edge'|'circle';
 /** Model coordinates x,y,z; or, with a view, the two coordinates that view shows. */
 near?:number[]; limit?:number;
}
/** The two model axes each view shows (top x y, front x z, right y z). */
export const drawingViewAxes=[[0,1],[0,2],[1,2]] as const;
export const drawingAnchorListLimit=40,drawingAnchorListMaximum=1000;

/** Distance from `near` to an anchor: to an edge's nearest point, or to a circle's centre. */
function separation(anchor:DrawingAssemblyAnchor,near:readonly number[]):number{
 const axes=near.length===2?drawingViewAxes[anchor.view]:[0,1,2],p=axes.map(axis=>anchor.world[0][axis]);
 if(anchor.kind!=='edge')return Math.hypot(...p.map((value,i)=>value-near[i]));
 const q=axes.map(axis=>anchor.world[1][axis]),d=q.map((value,i)=>value-p[i]),span=d.reduce((sum,value)=>sum+value*value,0);
 const along=span?Math.max(0,Math.min(1,d.reduce((sum,value,i)=>sum+value*(near[i]-p[i]),0)/span)):0;
 return Math.hypot(...p.map((value,i)=>value+along*d[i]-near[i]));
}
export function filterDrawingAnchors(anchors:readonly DrawingAssemblyAnchor[],filter:DrawingAnchorFilter):DrawingAssemblyAnchor[]{
 const found=anchors.filter(anchor=>(filter.body===undefined||anchor.bodyId===filter.body)&&(filter.view===undefined||anchor.view===filter.view)&&
  (filter.kind===undefined||(anchor.kind==='edge')===(filter.kind==='edge')));
 const near=filter.near;
 if(!near)return found;
 return found.map(anchor=>({anchor,distance:separation(anchor,near)})).sort((a,b)=>a.distance-b.distance).map(item=>item.anchor);
}
