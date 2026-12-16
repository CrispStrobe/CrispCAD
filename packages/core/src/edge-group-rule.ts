// SPDX-License-Identifier: BSD-3-Clause
/**
 * Edge groups (P15). Beside a chosen edge the tools offer the edges that belong with it: along the line it runs
 * on into without a corner, around a face it bounds, and of the same kind and length. Part one only found the
 * edges, which were then kept one by one. Since document version 72 a fillet or chamfer may also keep the rule
 * (`group` next to its `references`), but only when the edges chosen are exactly the group's edges.
 *
 * At every rebuild the rule is applied again on the current B-rep. While it finds as many edges as were chosen,
 * those are the edges, wherever an upstream change moved them. When the number changes ("6 edges, now 8"),
 * nothing is rebuilt and the user is asked: take all of them now (`edge-group … take`), or keep the edges chosen
 * and drop the rule (`edge-group … keep`). Another set of edges is never taken silently. The rule's own edge or face
 * is a stable name like any reference: when that is gone, the feature is stale as with single edges.
 *
 * A change made by a command that recomputes the features above it in the same step (another exact feature's
 * edit, `script-number`) is refused as a whole when the number changes, with the same message; an ordinary edit
 * (a parameter, the code, a size) goes through and the question follows.
 *
 * One implementation for the editor's offers and for the rebuild, so both always find the same edges.
 */
import {t} from './i18n.js';
import {describeFaceName,isExactFaceName,resolveEdgeReferences,checkEdgeReferences,formatEdgeReference,ExactEdgeReferenceError} from './exact-edge-references.js';
import type {EdgeNamingTopology,ExactEdgeGroup,ExactEdgeReference,ExactEdgeReferences,StaleEdgeReference} from './exact-edge-references.js';
import type {CadDocument} from './document.js';

/** The first document version whose fillets and chamfers may keep an edge group as a rule. */
export const EDGE_GROUP_DOCUMENT_VERSION=72;
export const EDGE_GROUP_CHANGED_CODE='edge-group-changed';
export type EdgeGroupKind='line'|'face'|'size';
/** Whether a feature keeps a rule for its edges, which only version 72 and later can. */
export const needsEdgeGroupVersion=(settings:{readonly edges?:unknown}):boolean=>!!settings.edges&&typeof settings.edges==='object'&&(settings.edges as {group?:unknown}).group!==undefined;

/** What the groups need of an edge: the names of the two faces it bounds (absent when it cannot be chosen), its kind, length and points. */
export interface GroupEdge {readonly faces?:readonly string[];readonly curve:string;readonly length:number;readonly points:readonly (readonly number[])[]}

type V=readonly [number,number,number];
const direction=(a:readonly number[],b:readonly number[]):V=>{const d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],n=Math.hypot(...d)||1;return [d[0]/n,d[1]/n,d[2]/n];};
/** The ends of an edge with the direction that leads out of it; a closed edge has none. */
function ends(points:readonly (readonly number[])[]):{at:readonly number[];out:V}[]{
 const n=points.length;if(n<2||Math.hypot(points[0][0]-points[n-1][0],points[0][1]-points[n-1][1],points[0][2]-points[n-1][2])<1e-6)return [];
 return [{at:points[0],out:direction(points[1],points[0])},{at:points[n-1],out:direction(points[n-2],points[n-1])}];
}
/** Sampled curves turn by up to a step between their last points, so "smoothly" allows this much (degrees). */
const SMOOTH_DEG=12;
/** Edges reached from `start` over ends where one edge runs on into the next without a corner. */
export function smoothLine(edges:readonly GroupEdge[],start:number):number[]{
 const all=edges.map(edge=>edge.faces?ends(edge.points):[]),found=new Set([start]),queue=[start],limit=-Math.cos(SMOOTH_DEG*Math.PI/180);
 while(queue.length)for(const end of all[queue.pop()!])all.forEach((other,i)=>{
  if(found.has(i))return;
  if(other.some(({at,out})=>Math.hypot(at[0]-end.at[0],at[1]-end.at[1],at[2]-end.at[2])<1e-5&&out[0]*end.out[0]+out[1]*end.out[1]+out[2]*end.out[2]<limit)){found.add(i);queue.push(i);}
 });
 return [...found].sort((a,b)=>a-b);
}
/** Edges of the same kind and length as `start`. */
export function sameSize(edges:readonly GroupEdge[],start:number):number[]{
 const {curve,length}=edges[start];
 return edges.flatMap((edge,i)=>edge.faces&&edge.curve===curve&&Math.abs(edge.length-length)<=1e-4*Math.max(1,length)?[i]:[]);
}
/** The edges that bound the face named `face`. */
export const aroundFace=(edges:readonly GroupEdge[],face:string):number[]=>edges.flatMap((edge,i)=>edge.faces?.includes(face)?[i]:[]);

/** A group found around an edge: its kind, its edges and, for `face`, the face's name. */
export interface FoundEdgeGroup {readonly kind:EdgeGroupKind;readonly edges:readonly number[];readonly face?:string}
/** The groups around a chosen edge that hold more than the edge itself; two equal ones are offered once. */
export function edgeGroupsAround(edges:readonly GroupEdge[],start:number):FoundEdgeGroup[]{
 const names=edges[start]?.faces;if(!names)return [];
 const seen=new Set<string>();
 return [{kind:'line' as const,edges:smoothLine(edges,start)},...names.map(face=>({kind:'face' as const,face,edges:aroundFace(edges,face)})),{kind:'size' as const,edges:sameSize(edges,start)}]
  .filter(({edges})=>{const key=edges.join();if(edges.length<2||seen.has(key))return false;seen.add(key);return true;});
}

/** The kernel's topology with what the groups need of an edge besides its faces and points. */
export type GroupTopology={readonly faces:EdgeNamingTopology['faces'];readonly edges:readonly (EdgeNamingTopology['edges'][number]&{readonly curve:string;readonly length:number})[]};
/** The kernel's topology as group edges: an edge between two distinctly named faces can be chosen. */
export function groupEdgesOf(topology:GroupTopology):GroupEdge[]{
 return topology.edges.map(edge=>{
  const names=edge.faces.length===2?edge.faces.map(i=>topology.faces[i]?.name):[];
  const ok=names.length===2&&names.every(isExactFaceName)&&names[0]!==names[1];
  return {curve:edge.curve,length:edge.length,points:edge.points,...(ok?{faces:[...names as string[]].sort()}:{})};
 });
}

/** The group in words, for messages and the panel: "along the line from Block top / Block side 1". */
export function describeEdgeGroup(doc:CadDocument,group:ExactEdgeGroup):string{
 if(group.kind==='face')return t`around ${describeFaceName(doc,group.face)}`;
 const edge=`${describeFaceName(doc,group.edge.faces[0])} / ${describeFaceName(doc,group.edge.faces[1])}`;
 return group.kind==='line'?t`along the line from ${edge}`:t`of the same size as ${edge}`;
}

/** A group that now holds another number of edges than were chosen. */
export class ExactEdgeGroupError extends ExactEdgeReferenceError {
 override readonly code=EDGE_GROUP_CHANGED_CODE;
 constructor(readonly count:number,readonly found:number,message:string,stale:readonly StaleEdgeReference[]=[]){super(stale,message);this.name='ExactEdgeGroupError';}
}
/** Whether `error` is a kernel diagnostic that an edge group's count changed on one of `features` (P15c). */
export function edgeGroupChangedOn(error:unknown,features:readonly string[]):string|undefined{
 const d=(error as {diagnostic?:{reason?:string;nodeId?:string;message?:string}})?.diagnostic;
 if(d?.reason!==EDGE_GROUP_CHANGED_CODE||!d.nodeId||!features.includes(d.nodeId))return undefined;
 return d.message||(error instanceof Error?error.message:String(error));
}
/** The edge indices a group finds on `edges`; its start edge is resolved on `topology` (stale: ExactEdgeReferenceError). */
export function edgesOfGroup(topology:EdgeNamingTopology,edges:readonly GroupEdge[],group:ExactEdgeGroup,describe:(face:string)=>string=face=>face):number[]{
 if(group.kind==='face'){
  const found=aroundFace(edges,group.face);
  if(!found.length)throw new ExactEdgeReferenceError([],t`The face ${describe(group.face)} that the edges were chosen around no longer exists after an upstream change. Choose the edges again; nothing was rebuilt.`);
  return found;
 }
 const [start]=resolveEdgeReferences(topology,[group.edge],describe);
 return group.kind==='line'?smoothLine(edges,start):sameSize(edges,start);
}
/**
 * The edges of a feature that keeps a group: those the group finds now, when they are as many as were chosen. Otherwise an
 * ExactEdgeGroupError that names both numbers and both ways out; `feature` is how the message names the feature.
 */
export function resolveEdgeGroup(topology:GroupTopology,group:ExactEdgeGroup,doc:CadDocument,feature:{id:string;name:string}):number[]{
 const found=edgesOfGroup(topology,groupEdgesOf(topology),group,face=>describeFaceName(doc,face));
 if(found.length===group.count)return found;
 const id=/^[A-Za-z0-9_-]+$/.test(feature.id)?feature.id:JSON.stringify(feature.id);
 throw new ExactEdgeGroupError(group.count,found.length,t`${group.count} edges ${describeEdgeGroup(doc,group)} were chosen, now there are ${found.length}. Take all ${found.length} (edge-group ${id} take) or keep the ${group.count} chosen (edge-group ${id} keep); nothing was rebuilt.`);
}
/** The edges a group finds on the kernel's topology now, however many (edge-names, take). */
export const groupEdgesFound=(topology:GroupTopology,group:ExactEdgeGroup,doc:CadDocument):number[]=>
 edgesOfGroup(topology,groupEdgesOf(topology),group,face=>describeFaceName(doc,face));

/** An edge as the `edges` listing gives it. */
export interface ListedGroupEdge {readonly curve:string;readonly length:number;readonly points:readonly (readonly number[])[];readonly reference?:ExactEdgeReference}
const listed=(edges:readonly ListedGroupEdge[]):GroupEdge[]=>edges.map(edge=>({curve:edge.curve,length:edge.length,points:edge.points,...(edge.reference?{faces:edge.reference.faces}:{})}));
/** What a command names as a group: its kind and the edge (a number from the `edges` listing or a reference) or the face. */
export type GroupChoice={readonly kind:'line'|'size';readonly edge:number|ExactEdgeReference}|{readonly kind:'face';readonly face:string};
/** The edges a chosen group holds on the `edges` listing of a body, as references with the rule. */
export function chooseEdgeGroup(edges:readonly ListedGroupEdge[],choice:GroupChoice):ExactEdgeReferences{
 const all=listed(edges);let found:number[],group:ExactEdgeGroup;
 if(choice.kind==='face'){
  found=aroundFace(all,choice.face);
  if(!found.length)throw new Error(t`No edge of this body bounds the face ${choice.face}. The faces command lists the faces with their names.`);
  group={kind:'face',face:choice.face,count:found.length};
 }else{
  const {edge}=choice,start=typeof edge==='number'?edge-1:edges.findIndex(listedEdge=>listedEdge.reference&&formatEdgeReference(listedEdge.reference)===formatEdgeReference(edge));
  if(typeof edge==='number'&&!edges[start])throw new Error(t`Edge ${edge} does not exist; the body has ${edges.length} edges (see the edges command).`);
  if(start<0)throw new Error(t`No edge of this body is ${formatEdgeReference(edge as ExactEdgeReference)}. The edges command lists them.`);
  if(!edges[start].reference)throw new Error(t('This edge cannot be chosen: it belongs to a rounding.'));
  found=choice.kind==='line'?smoothLine(all,start):sameSize(all,start);
  group={kind:choice.kind,edge:edges[start].reference!,count:found.length};
 }
 const references=found.map(i=>edges[i].reference).filter((reference):reference is ExactEdgeReference=>!!reference);
 if(references.length<2)throw new Error(t('This group holds only one edge. Choose the edge itself with edges.'));
 return checkEdgeReferences({references,group:{...group,count:references.length}},true);
}
