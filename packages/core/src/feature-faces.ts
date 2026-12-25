// SPDX-License-Identifier: BSD-3-Clause
// From one face of a hole, a pocket or a boss to all of its faces (PLAN.md P48): a face next to it belongs to it, unless the
// line between them is an opening in that face, as the rim of a hole is in the face it was drilled into.
import type {ExactBodyEdge} from './exact-commands.js';
import type {MateFaceGeometry} from './mates.js';

type Point=readonly number[];
const near=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])<1e-5;
const extent=(points:readonly Point[])=>Math.hypot(...[0,1,2].map(i=>Math.max(...points.map(p=>p[i]))-Math.min(...points.map(p=>p[i]))));

/** The closed lines around a face: its edges, joined where they end. */
export function outlines(edges:readonly ExactBodyEdge[]):{edges:Set<ExactBodyEdge>;points:Point[]}[]{
 const left=new Set(edges),result:{edges:Set<ExactBodyEdge>;points:Point[]}[]=[];
 for(const first of edges){
  if(!left.delete(first))continue;
  const own=new Set([first]),ends:Point[]=[first.points[0],first.points[first.points.length-1]];
  for(let grown=true;grown;){
   grown=false;
   for(const edge of left)if([edge.points[0],edge.points[edge.points.length-1]].some(p=>ends.some(q=>near(p,q)))){left.delete(edge);own.add(edge);ends.push(edge.points[0],edge.points[edge.points.length-1]);grown=true;}
  }
  result.push({edges:own,points:[...own].flatMap(edge=>edge.points)});
 }
 return result;
}
/** Whether a line runs once around an axis, as the end of a cylinder does; the rim of a hole in its side does not. */
export function runsAround(points:readonly Point[],{origin,direction}:NonNullable<MateFaceGeometry['axis']>):boolean{
 const helper=Math.abs(direction[0])<.9?[1,0,0]:[0,1,0],cross=(a:Point,b:Point)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],dot=(a:Point,b:Point)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
 const u=cross(direction,helper),v=cross(direction,u),angles=points.map(p=>{const d=[p[0]-origin[0],p[1]-origin[1],p[2]-origin[2]];return Math.atan2(dot(d,v),dot(d,u));}).sort((a,b)=>a-b);
 return angles.every((angle,i)=>(i?angle-angles[i-1]:angle+2*Math.PI-angles[angles.length-1])<Math.PI/2+1e-6);
}

/** Positions in `faces` of everything that belongs to the feature face `start` is on; `start` alone when that would be the whole body. */
export function wholeFeatureFaces(faces:readonly MateFaceGeometry[],edges:readonly ExactBodyEdge[],start:number):number[]{
 const at=new Map(faces.map((face,i)=>[face.name,i])),sides=new Map<ExactBodyEdge,readonly number[]>(),around=new Map<number,ExactBodyEdge[]>();
 for(const edge of edges){
  const pair=[...new Set((edge.reference?.faces??[]).flatMap(name=>{const i=at.get(name);return i===undefined?[]:[i];}))];
  // An edge with one named side still outlines that face.
  sides.set(edge,pair);for(const face of pair)around.set(face,[...(around.get(face)??[]),edge]);
 }
 const lines=new Map<number,ReturnType<typeof outlines>>(),linesOf=(face:number)=>{let known=lines.get(face);if(!known)lines.set(face,known=outlines(around.get(face)??[]));return known;};
 /** Whether `edge` belongs to an opening in `face`. */
 const opening=(face:number,edge:ExactBodyEdge)=>{
  const all=linesOf(face),own=all.find(line=>line.edges.has(edge));if(!own||all.length<2)return false;
  const {axis,surface}=faces[face],turns=axis&&surface!=='plane'?(line:typeof own)=>runsAround(line.points,axis):undefined;
  if(turns)return !turns(own);
  const size=extent(own.points),largest=Math.max(...all.map(line=>extent(line.points)));
  // A rounded rim or foot is a ring between two lines of about the same size; a small line in a bent face is an opening.
  if(surface!=='plane'&&all.length===2&&(surface==='revolution'||surface==='torus'||size>.4*largest))return false;
  return largest>size*(1+1e-9);
 };
 const found=new Set([start]);
 for(const face of found)for(const edge of around.get(face)??[])for(const next of sides.get(edge)!)if(next!==face&&!found.has(next)&&!opening(next,edge))found.add(next);
 return found.size>=faces.length?[start]:[...found].sort((a,b)=>a-b);
}
