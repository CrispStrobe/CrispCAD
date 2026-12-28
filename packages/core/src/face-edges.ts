// SPDX-License-Identifier: BSD-3-Clause
/**
 * Edges of a face used in the sketch on it (the maker `face`, sketch-made.ts) follow the body: before a feature is built
 * again, they are read from the body as it is now, and the sketch's rules are solved with them.
 */
import {t} from './i18n.js';
import {modelInputs} from './document.js';
import type {CadDocument} from './document.js';
import {bodyFollowKey,faceSketchBehind,sketchBehind} from './exact-feature.js';
import {isFacePlane} from './features.js';
import type {SketchFaceFrame} from './features.js';
import {bodyUsesSketch,seenFrom} from './followed-bodies.js';
import {followLaidCurve} from './laid-curve.js';
import type {SpaceProfile} from './space-curve.js';
import {withFreshSweeps} from './sweep-feature.js';
import {nodeSketchIds} from './loft-feature.js';
import {sketchPlaneFrame} from './loft-sweep.js';
import {describeFaceName,formatEdgeReference} from './exact-edge-references.js';
import type {ExactEdgeReference} from './exact-edge-references.js';
import type {ExactCommandHost,ExactCommandResult,ExactKernelReport} from './exact-commands.js';
import {facePathBody,faceSketchFrame,flatFaceOf,localFaceFrame} from './face-sketch.js';
import type {FaceFrame} from './face-sketch.js';
import {bodyAlone} from './face-sketch-commands.js';
import type {SketchDrawingProfile} from './sketch-drawing.js';
import {dist} from './sketch-curves.js';
import type {SketchPoint} from './sketch-outline.js';
import {curvesOfPolylines,curvesOfProjected} from './sketch-infer.js';
import {facePieces,otherBodies,replaceMade} from './sketch-made.js';
import type {OtherBody} from './sketch-made.js';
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
/** The edges of another body as a sketch can use them: dropped straight onto its plane. `see` takes a point of an edge there. */
export const edgesOfOther=(edges:readonly {readonly points:readonly (readonly number[])[];readonly reference?:ExactEdgeReference}[],see:(p:readonly number[])=>SketchPoint):(SketchableEdge&{readonly lines:Pick<SketchDrawingProfile,'points'|'curves'>})[]=>
 edgesForSketch(edges,'',see).map(edge=>({...edge,lines:curvesOfProjected(edge.line)}));
/** From points of the model, or of the frame the body with the face is placed in, to the sketch's X and Y. */
export const onFrame=(frame:FaceFrame)=>(p:readonly number[]):SketchPoint=>{const d=p.map((v,i)=>v-frame.origin[i]),along=(a:readonly number[])=>d[0]*a[0]+d[1]*a[1]+d[2]*a[2];return [along(frame.u),along(frame.v)];};
type ListedEdges=Extract<ExactCommandResult,{operation:'edges'}>;
/** Edges of a body read off the body alone. */
export async function listedEdges(document:CadDocument,host:ExactCommandHost,body:string,signal?:AbortSignal):Promise<ListedEdges>{
 const listed=await host.run({operation:'edges',document:bodyAlone(document,body),bodies:[body]},signal);
 if(listed.operation!=='edges')throw new Error(t('The exact kernel returned an unexpected result.'));return listed;
}
/** Reads the current flat face frame for a face-attached sketch via the exact kernel so it can be used as a path for patterns, pipes and sweeps (document version 113). */
export async function resolveFaceSketchFrame(doc:CadDocument,host:ExactCommandHost,sketchId:string,signal?:AbortSignal):Promise<{frame:SketchFaceFrame;kernel:ExactKernelReport}>{
 const sketch=doc.sketches?.[sketchId];
 if(!sketch)throw new Error(t`Sketch not found: ${sketchId}`);
 if(!isFacePlane(sketch.plane))throw new Error(t`“${sketch.name}” does not lie on a face.`);
 if(sketch.plane.at)throw new Error(t('A sketch on a curved face cannot be used as a path.'));
 const face=sketch.plane.face,body=facePathBody(doc,sketch.plane,root=>bodyUsesSketch(doc,root,sketchId));
 if(!body||!doc.nodes[body])throw new Error(t`The face ${describeFaceName(doc,face)} no longer exists after a change. Choose another face; nothing was rebuilt.`);
 const listed=await host.run({operation:'faces',document:bodyAlone(doc,body),bodies:[body]},signal);
 if(listed.operation!=='faces')throw new Error(t('The exact kernel returned an unexpected result.'));
 const found=flatFaceOf((listed.bodies[0]?.faces??[]).filter(f=>f.name===face),()=>describeFaceName(doc,face));
 return {frame:localFaceFrame(doc,body,face,found,bodyFollowKey(doc,body)),kernel:listed.kernel};
}
/** Sketches that follow bodies, those further down first: `source` is the body whose face one lies on. */
function followers(doc:CadDocument,features:ReadonlySet<string>):{id:string;source?:string;facePath?:true}[]{
 const found:{id:string;source?:string;facePath?:true}[]=[],seen=new Set<string>(),done=new Set<string>();
 const sketch=(id:string,source?:string)=>{
  const s=doc.sketches?.[id],profile=s?.profile;if(!s||!profile||done.has(id))return;done.add(id);
  if(isFacePlane(s.plane)&&s.plane.frame){
   const body=facePathBody(doc,s.plane,root=>bodyUsesSketch(doc,root,id));
   if(body&&doc.nodes[body])node(body);
   found.push({id,facePath:true});
   if(profile.kind==='drawing'){otherBodies(profile).forEach(m=>node(m.body));if(profile.made?.some(m=>m.kind==='face'))found.push({id,...(source?{source}:{})});}
   return;
  }
  if(profile.kind!=='drawing'&&profile.kind!=='space')return;
  if(profile.kind==='space'){if(profile.meets){if(profile.meets.bodies.every(m=>doc.nodes[m.body])){profile.meets.bodies.forEach(m=>node(m.body));found.push({id});}return;}if(profile.along){if(doc.nodes[profile.along.body]){node(profile.along.body);found.push({id});}return;}if(profile.on&&doc.nodes[profile.on.body]&&doc.sketches![profile.on.sketch]){sketch(profile.on.sketch);node(profile.on.body);found.push({id});}return;}
  otherBodies(profile).forEach(m=>node(m.body));if(profile.made?.some(m=>m.kind==='face'))found.push({id,...(source?{source}:{})});
 };
 const node=(id:string)=>{
  const n=doc.nodes[id];if(!n||seen.has(id))return;seen.add(id);modelInputs(n).forEach(node);
  const face=faceEdgeSketch(doc,id);if(face){if(features.has(id)||otherBodies(face.profile).length)sketch(face.id,face.source);}else nodeSketchIds(n).forEach(key=>sketch(key));
 };
 doc.roots.forEach(node);
 for(const s of Object.values(doc.sketches??{}))if(!isFacePlane(s.plane)||s.plane.frame!==undefined)sketch(s.id);
 return found;
}
/**
 * The model with its sketches on the edges and face frames as they are now, and the sketches that changed: those of `features`,
 * every one that uses edges of another body that has another shape since, and every face-path sketch whose body changed shape.
 */
export async function followFaceEdges(document:CadDocument,host:ExactCommandHost,features:readonly string[],options:{signal?:AbortSignal;solve?:SketchSolver}={}):Promise<{document:CadDocument;sketches:Map<string,SketchDrawingProfile|SpaceProfile>;faceFrames:Map<string,SketchFaceFrame>;kernel?:ExactKernelReport}>{
 const given=document,sketches=new Map<string,SketchDrawingProfile|SpaceProfile>(),faceFrames=new Map<string,SketchFaceFrame>(),wanted=new Set(features);let kernel:ExactKernelReport|undefined;
 for(const {id,source,facePath} of followers(document,wanted)){
  if(facePath){
   if(!faceSketchBehind(document,id))continue;
   const target=document.sketches![id];
   let resolved:Awaited<ReturnType<typeof resolveFaceSketchFrame>>;
   try{resolved=await resolveFaceSketchFrame(document,host,id,options.signal);}catch(error){throw new Error(t`Sketch “${target.name}”: ${error instanceof Error?error.message:String(error)}`,{cause:error});}
   kernel=resolved.kernel;faceFrames.set(id,resolved.frame);
   document=withFreshSweeps({...document,sketches:{...document.sketches,[id]:{...target,plane:{...(target.plane as Extract<typeof target.plane,{face:string}>),frame:resolved.frame}}}});
   continue;
  }
  const laid=document.sketches![id];
  if(laid.profile.kind==='space'){
   if(!sketchBehind(document,id))continue;let read:Awaited<ReturnType<typeof followLaidCurve>>;
   try{read=await followLaidCurve(document,host,laid.profile,options.signal,given);}catch(error){throw new Error(t`Curve “${laid.name}”: ${error instanceof Error?error.message:String(error)}`,{cause:error});}
   kernel=read.kernel;sketches.set(id,read.profile);document=withFreshSweeps({...document,sketches:{...document.sketches,[id]:{...laid,profile:read.profile}}});continue;
  }
  const sketch=document.sketches![id],profile=sketch.profile as SketchDrawingProfile,{name}=sketch,own=profile.made!.some(m=>m.kind==='face'&&m.body===undefined),behind=sketchBehind(document,id);
  if(!behind&&!(source&&Object.values(document.nodes).some(n=>wanted.has(n.id)&&n.kind==='exact-feature'&&n.sketchId===id)))continue;
  let frame:FaceFrame,edges:ListedEdges['bodies'][number]['edges']=[];const face=isFacePlane(sketch.plane)?sketch.plane.face:'';
  if(source){
   const [listed,faces]=await Promise.all([own?listedEdges(document,host,source,options.signal):undefined,host.run({operation:'faces',document:bodyAlone(document,source),bodies:[source]},options.signal)]);
   if(faces.operation!=='faces')throw new Error(t('The exact kernel returned an unexpected result.'));kernel=faces.kernel;
   frame=faceSketchFrame(document,source,face,flatFaceOf((faces.bodies[0]?.faces??[]).filter(f=>f.name===face),()=>describeFaceName(document,face)));edges=listed?.bodies[0]?.edges??[];
  }else frame=sketchPlaneFrame(document,sketch.plane);
  const local=onFrame(frame),next=structuredClone(profile);
  for(const maker of next.made!)if(maker.kind==='face'){
   let from=edges,lines=(edge:ExactEdgeReference,points:readonly (readonly number[])[])=>edgeCurves(edge,face,points.map(local));const of=maker.body===undefined?undefined:maker as OtherBody;
   if(of){
    // Lines on a body that was deleted stay where they were.
    if(!document.nodes[of.body])continue;
    const listed=await listedEdges(document,host,of.body,options.signal),see=seenFrom(document,of);kernel=listed.kernel;from=listed.bodies[0]?.edges??[];lines=(_,points)=>curvesOfProjected(points.map(p=>local(see(p))));
   }
   replaceMade(next,maker.id,facePieces(maker.id,maker.edges.map(edge=>{
    if(!edge)return undefined;const key=formatEdgeReference(edge),pair=from.filter(e=>e.reference?.faces[0]===edge.faces[0]&&e.reference.faces[1]===edge.faces[1]),found=pair.find(e=>formatEdgeReference(e.reference!)===key)??(pair.length===1?pair[0]:undefined),where=edge.faces.map(f=>describeFaceName(document,f)).join(' / ');
    if(!found)throw new Error(of?t`“${name}” uses an edge of ${document.nodes[of.body].name} that is gone: ${where}. Open the sketch and take that line out.`:t`“${name}” uses an edge of its face that is gone: ${where}. Open the sketch and take that line out.`);
    return lines(edge,found.points);
   })));
   if(of)maker.was=bodyFollowKey(document,of.body);
  }
  const same=alike(next,profile);if(same&&!behind)continue;
  let solved=next;
  if(!same)try{solved=await solveDrawingFor(next,document,options.solve,options.signal??new AbortController().signal);}
  catch(error){throw new Error(t`Sketch “${name}”: ${error instanceof Error?error.message:String(error)}`);}
  else solved={...profile,made:next.made};
  sketches.set(id,solved);document=withFreshSweeps({...document,sketches:{...document.sketches,[id]:{...sketch,profile:solved}}});
 }
 return {document,sketches,faceFrames,...(kernel?{kernel}:{})};
}
