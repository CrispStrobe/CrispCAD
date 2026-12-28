// SPDX-License-Identifier: BSD-3-Clause
// Repair a downloaded mesh (P27): the command, its report and the types the geometry package's
// repair (packages/geometry/src/analysis/mesh-repair.ts) returns. Core only reads and writes the
// model; the repair itself runs in a host beside the mesh kernel, because merging overlapping shells
// needs it.
//
// `repair ["name"|id ...]` repairs mesh bodies (imported STL, OBJ, PLY, 3MF) in one Undo step and
// lists every change. A mesh that is not a closed solid comes in as a reference (shown, never printed);
// once the repair closes it, it becomes a printable body. What cannot be fixed safely is refused and
// named, and the body keeps the rest of the repair.
import {t} from './i18n.js';
import type {CadDocument,SolidNode,Transform,Vec3} from './document.js';
import {localToWorldPoint} from './simulation.js';
import type {CadSession} from './session.js';
import {commandTokens} from './command-arguments.js';

export const MESH_REPAIR_VERSION=1;
export type MeshRepairChangeKind='joined-corners'|'degenerate'|'duplicate'|'inner-pair'|'t-junction'|'touching-edge'|'turned-triangles'|'turned-shell'|'closed-opening'|'loose-piece'|'merged-shells'|'resolved-self-crossing';
export type MeshRepairRefusalKind='large-opening'|'open-walk'|'one-sided'|'crosses-itself'|'overlapping-shells'|'still-open'|'too-large'|'empty'|'large-flat';
/** One kind of change, with how often it was made. `at` is a point of the first place, in the mesh's own frame. */
export interface MeshRepairChange {readonly kind:MeshRepairChangeKind;readonly count:number;readonly areaMm2?:number;readonly at?:Vec3;/** Edges of an opening (closed-opening). */readonly edges?:number;readonly flat?:boolean;readonly opening?:number;readonly volumeBeforeMm3?:number;readonly volumeAfterMm3?:number}
export interface MeshRepairRefusal {readonly kind:MeshRepairRefusalKind;readonly count:number;readonly areaMm2?:number;readonly at?:Vec3;readonly edges?:number}
export type MeshRepairMode='conservative'|'standard'|'aggressive';
export type MeshRepairMark='openEdges'|'nonManifoldEdges'|'flippedEdges'|'degenerateTriangles'|'sliverTriangles'|'duplicateFaces'|'inconsistentFaces';
export type MeshRepairMarks=Partial<Record<MeshRepairMark,Vec3[][]>>;
export interface SurfaceDeviation {
 readonly maxMm:number|null;readonly rmsMm:number|null;readonly samples:number;
 readonly worst?:{triangle:number;point:Vec3;nearest:Vec3};
 /** Per-triangle sample maxima, requested only for the viewport. */
 readonly faceMm?:Float64Array;
}
export interface MeshDeviation {
 readonly maxMm:number|null;
 readonly originalToRepaired:SurfaceDeviation;
 readonly repairedToOriginal:SurfaceDeviation;
}
export interface MeshPrintScreen {
 readonly thresholdMm:number;readonly thinnestMm:number|null;readonly sampleCount:number;
 readonly thinSpots:readonly {location:Vec3;thicknessMm:number}[];readonly truncated:boolean;
 readonly unsupportedAreaMm2:number;readonly fitsBed:boolean;readonly bestAxis:string;
 readonly bestUnsupportedAreaMm2:number;readonly bestFitsBed:boolean;
}
export interface MeshRepairStats {
 /** Counts overlap. All members of each duplicate group count, including opposite windings. */
 readonly duplicateFaces:number;readonly oppositePairs:number;readonly sliverTriangles:number;
 readonly planarHoles:number;readonly nonPlanarHoles:number;readonly irregularBoundaries:number;
 /** Minimum local winding corrections on orientable patches. Separate from stored STL normals. */
 readonly inconsistentFaces:number;
 readonly marks?:MeshRepairMarks;

 readonly triangles:number;readonly vertices:number;readonly shells:number;
 readonly openEdges:number;readonly nonManifoldEdges:number;readonly flippedEdges:number;readonly degenerateTriangles:number;
 /** Every edge has two triangles, one running each way, and the volume is positive. */
 readonly closed:boolean;readonly volumeMm3:number;readonly areaMm2:number;
}
export interface MeshRepairResult {
 readonly version:typeof MESH_REPAIR_VERSION;
 readonly mode:MeshRepairMode;readonly weldMm:number;
 readonly print?:MeshPrintScreen;
 readonly deviation?:MeshDeviation;
 readonly positions:number[];readonly indices:number[];
 readonly changes:readonly MeshRepairChange[];readonly refused:readonly MeshRepairRefusal[];
 readonly before:MeshRepairStats;readonly after:MeshRepairStats;
 /** Closed and turned outward: the body can be printed (it may still cross itself, see `refused`). */
 readonly solid:boolean;
}
export interface MeshRepairOptions {
 readonly mode?:MeshRepairMode;
 /** Skip whole repair passes. Welding and collapsed faces form one operation. */
 readonly skip?:readonly MeshRepairChangeKind[];
 /** Collect bounded local-space polylines for interactive review. */
 readonly marks?:boolean;
 readonly deviation?:boolean;
 /** Indices in the current pass. Reset when an earlier pass changes. */
 readonly leaveOpen?:readonly number[];
 /** Sample the result in its actual print orientation. */
 readonly print?:{minWallMm:number;transform?:Transform};
 /** Corners closer than this (mm) are one corner. Default: 2 millionths of the mesh's diagonal, at least 0.00001 mm, at most 0.001 mm. */
 readonly weldMm?:number;
 /** An opening that is not flat is closed only up to this share of the surface (default 0.05). Flat openings are always closed. */
 readonly largestOpeningShare?:number;
}
export interface MeshRepairHost {repair(mesh:{readonly positions:readonly number[];readonly indices:readonly number[]},options:MeshRepairOptions,signal?:AbortSignal):Promise<MeshRepairResult>}

const quote=(value:string)=>/^[A-Za-z0-9_-]+$/.test(value)?value:'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
export const REPAIR_USAGE='repair ["name"|id ...]';

/** The mesh bodies `repair` works on: the named top-level ones, or the selected ones. Others are refused by name. */
export function parseRepairCommand(session:CadSession,tail:string):{bodies:string[];invocation:string}{
 const doc=session.state.document,tokens=commandTokens(tail);
 const ids=tokens.length?tokens.map(token=>{
  const matches=doc.roots.includes(token.value)?[token.value]:doc.roots.filter(id=>doc.nodes[id].name===token.value);
  if(matches.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${token.value}`);
  return matches[0];
 }):session.state.selection.filter(id=>doc.roots.includes(id));
 if(!ids.length)throw new Error(t('Select a mesh body to repair, or name it: repair "name".'));
 for(const id of ids){const node=doc.nodes[id];if(node.kind!=='mesh')throw new Error(t`${node.name} is not a mesh: repair works on imported meshes (STL, OBJ, PLY, 3MF).`);}
 const unique=[...new Set(ids)];
 return {bodies:unique,invocation:['repair',...unique.map(id=>quote(doc.nodes[id].name))].join(' ')};
}

const n=(value:number,digits=0)=>(Math.round(value*10**digits)/10**digits+0).toLocaleString('en-US',{maximumFractionDigits:digits,minimumFractionDigits:0}).replace(/,/g,' ');
const where=(node:SolidNode|undefined,at:Vec3|undefined)=>{
 if(!at)return '';
 const p=node?localToWorldPoint(at,node.transform):at;
 return t` near ${p.map(v=>n(v,1)).join(', ')}`;
};
/** One line per change, in plain words. */
export function describeRepairChange(change:MeshRepairChange,node?:SolidNode):string{
 const c=change.count,one=c===1,at=where(node,change.at);
 switch(change.kind){
  case 'joined-corners':return one?t('Joined 1 corner that lay a hair apart from another (closer than the weld distance).'):t`Joined ${n(c)} corners that lay a hair apart from others (closer than the weld distance).`;
  case 'degenerate':return one?t('Removed 1 collapsed triangle or sliver within tolerance.'):t`Removed ${n(c)} collapsed triangles or slivers within tolerance.`;
  case 'duplicate':return one?t('Removed 1 triangle that was in the file twice.'):t`Removed ${n(c)} triangles that were in the file twice.`;
  case 'inner-pair':return one?t('Removed 1 pair of triangles that lay on each other facing opposite ways (an inner wall between two shells).'):t`Removed ${n(c)} pairs of triangles that lay on each other facing opposite ways (an inner wall between two shells).`;
  case 't-junction':return one?t('Split 1 triangle where a corner of another lay on its edge (a T-junction).'):t`Split ${n(c)} triangles where a corner of another lay on their edge (T-junctions).`;
  case 'touching-edge':return one?t('Separated 1 edge where more than two triangles met (shapes that touch along an edge).'):t`Separated ${n(c)} edges where more than two triangles met (shapes that touch along an edge).`;
  case 'turned-triangles':return one?t`Turned 1 triangle that faced the wrong way against its neighbours${at}.`:t`Turned ${n(c)} triangles that faced the wrong way against their neighbours${at}.`;
  case 'turned-shell':return one?t('Turned 1 shell inside out, so that it faces the right way (outward, or inward for a sealed void).'):t`Turned ${n(c)} shells inside out, so that they face the right way (outward, or inward for a sealed void).`;
  case 'closed-opening':return change.flat?t`Closed a flat opening of ${n(change.areaMm2??0,1)} mm² (${n(change.edges??0)} edges)${at}.`:t`Closed an opening of ${n(change.areaMm2??0,1)} mm² with the smallest surface over its rim (${n(change.edges??0)} edges)${at}.`;
  case 'loose-piece':return one?t`Removed 1 loose open piece of ${n(change.areaMm2??0,2)} mm² (no volume).`:t`Removed ${n(c)} loose open pieces of ${n(change.areaMm2??0,2)} mm² in all (no volume).`;
  case 'merged-shells':return t`Merged ${n(c)} overlapping shells into one solid: ${n(change.volumeBeforeMm3??0,1)} mm³ before (the overlap counted twice), ${n(change.volumeAfterMm3??0,1)} mm³ now.`;
  case 'resolved-self-crossing':return one?t`Repaired 1 localized self-crossing triangle pair by excising and recapping${at}.`:t`Repaired ${n(c)} localized self-crossing triangle pairs by excising and recapping${at}.`;
 }
}
/** Why a part of the mesh was left as it is. */
export function describeRepairRefusal(refusal:MeshRepairRefusal,node?:SolidNode):string{
 const c=refusal.count,one=c===1,at=where(node,refusal.at);
 switch(refusal.kind){
  case 'large-opening':return t`Not closed: an opening of ${n(refusal.areaMm2??0,1)} mm² that is not flat (${n(refusal.edges??0)} edges)${at}. Closing it would invent a large surface; that part is missing from the file. Repair it in the program it came from, or close it with Surface › Fill.`;
  case 'open-walk':return one?t('Not closed: 1 open edge path does not form a closed rim, so there is no opening to fill.'):t`Not closed: ${n(c)} open edge paths do not form a closed rim, so there is no opening to fill.`;
  case 'one-sided':return one?t`Not turned: 1 shell is one-sided (like a Möbius strip)${at}; no direction is outward.`:t`Not turned: ${n(c)} shells are one-sided (like a Möbius strip)${at}; no direction is outward.`;
  case 'crosses-itself':return one?t`Not fixed: the surface crosses itself in 1 place${at}. A slicer usually copes; booleans with this body can go wrong.`:t`Not fixed: the surface crosses itself in ${n(c)} places${at}. A slicer usually copes; booleans with this body can go wrong.`;
  case 'overlapping-shells':return t`Not merged: ${n(c)} shells overlap${at}, and they could not be merged safely (they must be closed and must not cross themselves).`;
  case 'still-open':return one?t`Still open: 1 open edge remains${at}.`:t`Still open: ${n(c)} open edges remain${at}.`;
  case 'large-flat':return t`Left a large flat opening for review${at}. Standard mode can fill it.`;
  case 'empty':return t('Repair would remove every triangle. The mesh was left unchanged.');
  case 'too-large':return t('Not repaired: the repaired mesh would have more than 250 000 corners.');
 }
}
export function formatMeshRepair(name:string,result:MeshRepairResult,node?:SolidNode):string{
 const lines:string[]=[];
 const {before,after}=result;
 if(!result.changes.length&&!result.refused.length&&result.solid)return t`${name}: nothing to repair; the mesh is a closed solid (${n(after.triangles)} triangles).`;
 lines.push(result.changes.length?t`${name}: repaired, ${n(before.triangles)} → ${n(after.triangles)} triangles.`:t`${name}: nothing could be repaired.`);
 for(const change of result.changes)lines.push('  '+describeRepairChange(change,node));
 for(const refusal of result.refused)lines.push('  '+describeRepairRefusal(refusal,node));
 lines.push(result.solid?t`  Now a closed solid of ${n(after.volumeMm3,1)} mm³ that can be printed.`:t`  Not a closed solid yet (${n(after.openEdges)} open edges, ${n(after.nonManifoldEdges+after.flippedEdges)} edges with more than two faces or faces running the same way): it stays a reference and is not printed.`);
 return lines.join('\n');
}

/** Puts repaired meshes into the model in one Undo step: a closed result becomes a printable body. */
export function applyMeshRepairs(session:CadSession,repairs:readonly {id:string;result:MeshRepairResult}[]):boolean{
 const changed=repairs.filter(r=>r.result.changes.length);
 if(!changed.length)return false;
 session.editAssembly('Repair mesh',(doc:CadDocument)=>{
  for(const {id,result} of changed){
   const node=doc.nodes[id];
   if(node?.kind!=='mesh')throw new Error(t('The model changed while the mesh was repaired. Repair it again.'));
   const next={...node,positions:[...result.positions],indices:[...result.indices]} as SolidNode&{surface?:true};
   if(result.solid&&next.surface){delete next.surface;delete next.reference;}
   doc.nodes[id]=next;
  }
 });
 return true;
}

/** Runs `repair`: each body on the host, then one commit; the answer lists every change and every refusal. */
export async function runRepairCommand(session:CadSession,host:MeshRepairHost|undefined,parsed:{bodies:readonly string[];invocation:string},options:{signal?:AbortSignal;record?:<T>(line:string,commit:()=>T)=>T}={}):Promise<{output:string;results:{id:string;result:MeshRepairResult}[]}>{
 if(!host)throw new Error(t('Mesh repair is not available in this host.'));
 const revision=session.state.revision,doc=session.state.document,results:{id:string;result:MeshRepairResult}[]=[];
 for(const id of parsed.bodies){
  const node=doc.nodes[id];if(node.kind!=='mesh')continue;
  results.push({id,result:await host.repair({positions:node.positions,indices:node.indices},{},options.signal)});
  if(options.signal?.aborted)throw new Error(t('Request cancelled'));
 }
 if(session.state.revision!==revision)throw new Error(t('The model changed while the mesh was repaired. Repair it again.'));
 const commit=()=>applyMeshRepairs(session,results);
 if(results.some(r=>r.result.changes.length)){if(options.record)options.record(parsed.invocation,commit);else commit();}
 return {output:results.map(({id,result})=>formatMeshRepair(doc.nodes[id].name,result,doc.nodes[id])).join('\n'),results};
}
