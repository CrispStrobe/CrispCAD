// SPDX-License-Identifier: BSD-3-Clause
// Edges that belong to a chosen one, offered with their number: along the line it runs on smoothly, around
// a face it bounds, and of the same size. The finding is core's (edge-group-rule.ts), the same that applies a
// kept rule again at every rebuild, so what the panel offers is what the rule finds later. A fillet or chamfer
// keeps the rule only when its edges are exactly the group's (P15 part two).
import {aroundFace,formatEdgeReference,sameSize as sameSizeOf,smoothLine as smoothLineOf} from '@brickwright/cad-core';
import type {ExactEdgeGroup,GroupEdge} from '@brickwright/cad-core';
import type {BodyParts} from './body-parts.js';

export type EdgeGroupKind='line'|'face'|'size';
export interface EdgeGroup {readonly kind:EdgeGroupKind;readonly edges:readonly number[];/** `face` only: the face. */readonly face?:number;/** `line`, `size`: the edge it starts from. */readonly start?:number}

const groupEdges=new WeakMap<BodyParts,GroupEdge[]>();
/** The listing as core's group edges: an edge with a reference can be chosen. */
function edgesOf(parts:BodyParts):GroupEdge[]{
 let found=groupEdges.get(parts);
 if(!found)groupEdges.set(parts,found=parts.edges.map(edge=>({curve:edge.curve,length:edge.length,points:edge.points,...(edge.reference?{faces:edge.reference.faces}:{})})));
 return found;
}
/** Edges reached from `start` over ends where one edge runs on into the next without a corner. */
export const smoothLine=(parts:BodyParts,start:number):number[]=>smoothLineOf(edgesOf(parts),start);
/** Edges of the same kind and length as `start`. */
export const sameSize=(parts:BodyParts,start:number):number[]=>sameSizeOf(edgesOf(parts),start);
/** The groups around a chosen edge that hold more than the edge itself; two equal ones are offered once. */
export function edgeGroups(parts:BodyParts,start:number):EdgeGroup[]{
 const names=parts.edges[start]?.reference?.faces;if(!names)return [];
 const sides=names.map(name=>parts.faces.findIndex(face=>face.name===name)).filter(face=>face>=0).map(face=>({kind:'face' as const,face,edges:aroundFace(edgesOf(parts),parts.faces[face].name)}));
 const seen=new Set<string>();
 return [{kind:'line' as const,start,edges:smoothLine(parts,start)},...sides,{kind:'size' as const,start,edges:sameSize(parts,start)}].filter(({edges})=>{const key=edges.join();if(edges.length<2||seen.has(key))return false;seen.add(key);return true;});
}
/** A kept rule found on this listing: its group, or undefined when its edge or face is not here. */
export function keptGroup(parts:BodyParts,rule:ExactEdgeGroup):EdgeGroup|undefined{
 if(rule.kind==='face'){const face=parts.faces.findIndex(f=>f.name===rule.face);return face<0?undefined:{kind:'face',face,edges:aroundFace(edgesOf(parts),rule.face)};}
 const key=formatEdgeReference(rule.edge),start=parts.edges.findIndex(edge=>edge.reference&&formatEdgeReference(edge.reference)===key);
 return start<0?undefined:{kind:rule.kind,start,edges:rule.kind==='line'?smoothLine(parts,start):sameSize(parts,start)};
}
/** The rule a group is kept as, with its number of edges. */
export function ruleOf(parts:BodyParts,group:EdgeGroup):ExactEdgeGroup{
 return group.kind==='face'?{kind:'face',face:parts.faces[group.face!].name,count:group.edges.length}:{kind:group.kind,edge:parts.edges[group.start!].reference!,count:group.edges.length};
}
/** Whether the chosen edges are exactly the group's. */
export const sameEdges=(chosen:readonly number[],group:EdgeGroup):boolean=>chosen.length===group.edges.length&&group.edges.every(i=>chosen.includes(i));
