// SPDX-License-Identifier: BSD-3-Clause
/**
 * Edges of a face used in the sketch on it (the maker `face`, sketch-made.ts) follow the body: before a feature is built
 * again, they are read from the body as it is now, and the sketch's rules are solved with them.
 */
import {t} from './i18n.js';
import type {CadDocument} from './document.js';
import {describeFaceName,formatEdgeReference} from './exact-edge-references.js';
import type {ExactEdgeReference} from './exact-edge-references.js';
import type {ExactCommandHost} from './exact-commands.js';
import {faceSketchFrame,flatFaceOf} from './face-sketch.js';
import {bodyAlone} from './face-sketch-commands.js';
import type {SketchDrawingProfile} from './sketch-drawing.js';
import {dist} from './sketch-curves.js';
import type {SketchPoint} from './sketch-outline.js';
import {curvesOfPolylines,curvesOfProjected} from './sketch-infer.js';
import {facePieces,replaceMade} from './sketch-made.js';
import {solveDrawingFor} from './sketch-rules.js';
import type {SketchSolver} from './sketch-rules.js';

/** The drawn sketch of a feature that uses edges of its face, or undefined. */
export function faceEdgeSketch(doc:CadDocument,feature:string):{id:string;profile:SketchDrawingProfile;face:string;source:string}|undefined{
 const node=doc.nodes[feature],sketch=node?.kind==='exact-feature'&&node.sketchId?doc.sketches?.[node.sketchId]:undefined;
 if(node?.kind!=='exact-feature'||sketch?.profile.kind!=='drawing'||typeof sketch.plane!=='object'||!('face' in sketch.plane)||!sketch.profile.made?.some(m=>m.kind==='face'))return undefined;
 return {id:sketch.id,profile:sketch.profile,face:sketch.plane.face,source:node.source};
}
/** Features to compute in the same step as an edit: none when one of their sketches has to be solved first, which happens when
 * they are computed again (recomputeExactFeatures). */
export const computedAlong=(doc:CadDocument,features:string[]):string[]=>features.some(id=>faceEdgeSketch(doc,id))?[]:features;
/** Whether two states of a sketch are the same to rounding. */
const alike=(a:SketchDrawingProfile,b:SketchDrawingProfile)=>a.curves.length===b.curves.length&&a.curves.every((c,i)=>{const d=b.curves[i];return c.id===d.id&&c.kind===d.kind&&Math.abs((c.kind==='arc'?c.bulge:c.kind==='circle'?c.radius:0)-(d.kind==='arc'?d.bulge:d.kind==='circle'?d.radius:0))<1e-7;})
 &&Object.keys(a.points).length===Object.keys(b.points).length&&Object.entries(a.points).every(([id,p])=>!!b.points[id]&&dist(p,b.points[id])<1e-7);
/** An edge of the body as lines of a sketch on `face`: as it is on the face, else dropped straight onto its plane. */
export const edgeCurves=(edge:ExactEdgeReference,face:string,line:readonly SketchPoint[]):Pick<SketchDrawingProfile,'points'|'curves'>=>edge.faces.includes(face)?curvesOfPolylines([line]):curvesOfProjected(line);
export interface SketchableEdge {readonly edge:ExactEdgeReference;/** Whether it lies on the face; else it is dropped onto it. */readonly on:boolean;/** Its place in the list given. */readonly index:number;readonly line:SketchPoint[]}
/** The edges of a body that a sketch on one of its flat faces can use: those of the face, then the others where they fall beside them. */
export function edgesForSketch(edges:readonly {readonly points:readonly (readonly number[])[];readonly reference?:ExactEdgeReference}[],face:string,local:(p:readonly number[])=>SketchPoint):SketchableEdge[]{
 const list=edges.flatMap(({points,reference},index)=>reference?[{edge:reference,on:reference.faces.includes(face),index,line:points.map(local)}]:[]),seen=new Set<string>();
 return [...list.filter(e=>e.on),...list.filter(e=>!e.on)].filter(({on,line})=>{
  if(line.length<2)return false;const key=(p:SketchPoint)=>`${Math.round(p[0]*100)},${Math.round(p[1]*100)}`,ends=[key(line[0]),key(line[line.length-1])].sort(),m=line.length/2,middle:SketchPoint=line.length%2?line[(line.length-1)/2]:[(line[m-1][0]+line[m][0])/2,(line[m-1][1]+line[m][1])/2],name=[...ends,key(middle)].join(' ');
  if(!on&&(seen.has(name)||line.every(p=>dist(p,line[0])<1e-3)))return false;seen.add(name);return true;
 });
}
/** The model with the sketches of these features (sources first) on the edges as they are now, and the sketches that changed. */
export async function followFaceEdges(document:CadDocument,host:ExactCommandHost,features:readonly string[],options:{signal?:AbortSignal;solve?:SketchSolver}={}):Promise<{document:CadDocument;sketches:Map<string,SketchDrawingProfile>}>{
 const sketches=new Map<string,SketchDrawingProfile>();
 for(const feature of features){
  const used=faceEdgeSketch(document,feature);if(!used)continue;const {source,face}=used,name=document.sketches![used.id].name;
  const body=bodyAlone(document,source),listed=await host.run({operation:'edges',document:body,bodies:[source]},options.signal),faces=await host.run({operation:'faces',document:body,bodies:[source]},options.signal);
  if(listed.operation!=='edges'||faces.operation!=='faces')throw new Error(t('The exact kernel returned an unexpected result.'));
  const frame=faceSketchFrame(document,source,face,flatFaceOf((faces.bodies[0]?.faces??[]).filter(f=>f.name===face),()=>describeFaceName(document,face))),edges=listed.bodies[0]?.edges??[];
  const local=(p:readonly number[]):SketchPoint=>{const d=p.map((v,i)=>v-frame.origin[i]);return [d[0]*frame.u[0]+d[1]*frame.u[1]+d[2]*frame.u[2],d[0]*frame.v[0]+d[1]*frame.v[1]+d[2]*frame.v[2]];};
  const next=structuredClone(used.profile);
  for(const maker of next.made!)if(maker.kind==='face')replaceMade(next,maker.id,facePieces(maker.id,maker.edges.map(edge=>{
   if(!edge)return undefined;const key=formatEdgeReference(edge),pair=edges.filter(e=>e.reference?.faces[0]===edge.faces[0]&&e.reference.faces[1]===edge.faces[1]),found=pair.find(e=>formatEdgeReference(e.reference!)===key)??(pair.length===1?pair[0]:undefined);
   if(!found)throw new Error(t`“${name}” uses an edge of its face that is gone: ${edge.faces.map(f=>describeFaceName(document,f)).join(' / ')}. Open the sketch and take that line out.`);
   return edgeCurves(edge,face,found.points.map(local));
  })));
  if(alike(next,used.profile))continue;
  let solved:SketchDrawingProfile;try{solved=await solveDrawingFor(next,document,options.solve,options.signal??new AbortController().signal);}
  catch(error){throw new Error(t`Sketch “${name}”: ${error instanceof Error?error.message:String(error)}`);}
  sketches.set(used.id,solved);document={...document,sketches:{...document.sketches,[used.id]:{...document.sketches![used.id],profile:solved}}};
 }
 return {document,sketches};
}
