// SPDX-License-Identifier: BSD-3-Clause
// Optional exact B-rep backend. Importing this module loads no WebAssembly; `createExactBackend`
// loads the kernel lab's SMLib build once per process or worker. Hosts import this module
// lazily (dynamic import) so the default Manifold path never pays for it.
import {faceLooks,evaluateExactFeature,identityTransform,isSheetNode,sheetMessage,formatEdgeReference,isEdgeReferences,isExactFaceName,groupEdgesFound,activeRoots,modelInputs,edgeReferences,rotationMatrix,staleExactFeatures,validateDocument,t} from '@brickwright/cad-core';
import type {ExactEdgeReference,MateBodyFaces,MateEdgeGeometry,MateFaceGeometry,Vec3,CadDocument,ExactBodyEdgesReport,ExactCommandHost,ExactCommandRequest,ExactCommandResult,ExactFeatureDisplay,ExactProgress,KernelIdentity} from '@brickwright/cad-core';
import {createSmlibKernel,ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactSolid,ExactTopology,SmlibKernel,SmlibLoadOptions} from '@crispcad/exact-kernel';
import {exactKernelIdentity} from './identity.js';
import {faceNotes,featureEdges,lowerDocumentBody,lowerDocumentNode,oldFaceNames,resolveFeatureEdges} from './lower-document.js';
import {exactFeatureDisplay} from './display.js';
import {exactKernelOptions,isFatalExactError} from './limits.js';
import type {ExactLimits} from './limits.js';
import type {ExactFeatureLimits,FaceNotes} from './lower-document.js';
import {createBrepCache,importStepBodies} from './step-import.js';
import {writeStepFaceColours} from './step-colours.js';
import type {FaceColours} from './step-colours.js';
import {drawingMeshTolerance,exactDrawingData} from './drawing.js';
import {facewiseMesh} from './face-mesh.js';
import {layCurve} from './lay-curve.js';
import type {LaidPiece} from './fit-curve.js';
import {edgeCurvesOf,meetCurves} from './meet-curves.js';
import type {EdgePiece} from './meet-curves.js';
import {MAX_SPACE_POINTS} from '@brickwright/cad-core';
import {exactSectionData} from './section.js';
import type {ExactDrawingData} from './drawing.js';
import type {ExactSectionData} from '@brickwright/cad-core';
import type {ExactStepImport} from './step-import.js';
import {importIgesBodies,isIgesFileName} from './iges-import.js';
import {importFreecadFile} from './freecad-import.js';
import {importStepFeatures} from './step-features.js';
import type {StepFeatureOutcome,StepFeatureBody} from '@brickwright/cad-core';
import type {FreecadStepReport} from './freecad-import.js';
import {stepFileEvidence} from './step-evidence.js';
import {CrossCheckError,checkMeasured,checkedKernel,guardKernel,measuredBox} from './cross-check.js';
import type {MeshSource} from './cross-check.js';
import {STEP_ROUND_TRIP_TOLERANCE,sha256HexSync} from '@brickwright/cad-core';
import type {BendReport,FlatPatternReport,FlatPatternRequest,StepEvidence} from '@brickwright/cad-core';
import {flatPatternOf,sheetChain} from './sheet-metal.js';
import {surfaceDisplay} from './surfaces.js';
import {keepSolids} from './kept-solids.js';
export {detectGridCreases} from './surfaces.js';
import {buildFreeform} from './freeform.js';

export * from './identity.js';
export {lowerCodeShape,evaluateCadScript,cadScript,revolveProfile,MIN_EXACT_SEGMENTS,MAX_POLYHEDRON_FACES} from './lower-cad-script.js';
export {lowerDocumentBody,lowerDocumentNode,sketchProfile,ExactLoweringError,featureEdges,faceNotes,resolveFeatureEdges} from './lower-document.js';
export {displayMesh,displayTessellation,exactFeatureDisplay} from './display.js';
export {triangulatePolygon,facewiseMesh,MANY_LOOPS} from './face-mesh.js';
export {importStepBodies,storedBody,readStoredBody,createBrepCache} from './step-import.js';
export {buildFreeform} from './freeform.js';
export type {FreeformBuild,FreeformFinish} from './freeform.js';
export {importIgesBodies,isIgesFileName} from './iges-import.js';
export {importFreecadFile} from './freecad-import.js';
export {importStepFeatures,stepFeatureReport,stepHoles,MAX_RECOGNISED_FACES} from './step-features.js';
export {compareSolids} from './solid-compare.js';
export type {FreecadImport,FreecadStepReport} from './freecad-import.js';
export type {ExactIgesImport} from './iges-import.js';
export {igesToStep,IGES_ENTITY_NAMES,MAX_IGES_BODIES,MAX_IGES_FACES,MAX_IGES_INSTANCES,MAX_IGES_POLES} from './iges/translate.js';
export {readIges,MAX_IGES_IMPORT_BYTES,MAX_IGES_ENTITIES} from './iges/read.js';
export {sectionEdges,exactSectionData,MAX_SECTION_PLANES,MAX_SECTION_EDGES} from './section.js';
export {stepFileEvidence} from './step-evidence.js';
export {exactDrawingBody,exactDrawingData,drawingMeshTolerance,MAX_DRAWING_FACES,MAX_DRAWING_EDGES,MAX_DRAWING_TRIANGLES} from './drawing.js';
export type {ExactDrawingBody,ExactDrawingData,ExactDrawingEdge,ExactDrawingFace,ExactDrawingFailure} from './drawing.js';
export type {ImportedExactBody,ExactStepImport,BrepCache} from './step-import.js';
export type {ExactFeatureResult} from './display.js';
export type {ExactDiagnostic,ExactFeatureLimits} from './lower-document.js';
export {EXACT_LIMITS_TABLET,EXACT_LIMITS_DESKTOP,EXACT_LIMITS_NONE,CURVED_EDGE_WEIGHT,resolveExactLimits,exactGuardSeconds,exactKernelOptions,isFatalExactError} from './limits.js';
export type {ExactLimits} from './limits.js';
export {guardKernel,isGuarded,compareWithMesh,checkedKernel,CrossCheckError} from './cross-check.js';
export type {MeshSource,CrossCheck,CrossCheckFault} from './cross-check.js';
export {exactFeatureCost,checkExactFeatureCost} from './feature-cost.js';
export type {ExactFeatureCost} from './feature-cost.js';
export {ExactKernelError} from '@crispcad/exact-kernel';
export type {ExactKernel,ExactSolid,SmlibKernel,SmlibLoadOptions} from '@crispcad/exact-kernel';

/** At most this many bodies per exact request (as the Manifold interference check). */
export const MAX_EXACT_BODIES=64;
/** STEP text above this size is refused instead of being handed to a host. */
export const MAX_STEP_BYTES=64*1024*1024;

export interface ExactKernelInfo extends KernelIdentity {
 /** The SMLib build inside the package, reported by the kernel. */
 readonly smlib:string;
 readonly licence:string;
}
export interface ExactBodyMeasure {
 id:string;name:string;
 /** mm³ and mm², from the B-rep (no tessellation). */
 volume:number;area:number;
 bounds:{min:[number,number,number];max:[number,number,number]};
 centroid:[number,number,number];
 solids:number;
}
export interface ExactMeasureResult {kernel:ExactKernelInfo;bodies:ExactBodyMeasure[]}
export interface ExactFeatureDisplayResult {kernel:ExactKernelInfo;features:{id:string;name:string;display:ExactFeatureDisplay;volume:number;/** Sheets: their area (mm²). */area?:number;bend?:BendReport}[]}
export interface ExactEdgesResult {kernel:ExactKernelInfo;bodies:ExactBodyEdgesReport[]}
/** At most this many edges are listed per body (a listing is for picking, not for export). */
export const MAX_LISTED_EDGES=5000;
/** Triangles the `faces` operation returns for picking faces in the 3D view, over all bodies; a body
 * past the budget comes without its mesh (its faces are then chosen from the list). */
export const MAX_PICK_TRIANGLES=400_000;
export interface ExactStepResult {kernel:ExactKernelInfo;bodies:{id:string;name:string}[];step:string;bytes:number;/** Names of bodies whose face colours the file does not hold. */plain?:string[]}
/** A FreeCAD file read by the exact backend (see freecad-import.ts). */
export interface FreecadImportResult {fragment:CadDocument;report:string[];steps:readonly FreecadStepReport[]}
/** A STEP part read into features (see step-features.ts). */
export interface StepFeatureImportResult {fragment:CadDocument;report:string[];features:readonly StepFeatureOutcome[];bodies:readonly StepFeatureBody[]}
export interface ExactStepImportResult extends ExactStepImport {kernel:ExactKernelInfo;
 /** IGES files (.igs, .iges): the IGES reader's report, one translated line each. */
 report?:string[]}
export interface ExactDrawingResult extends ExactDrawingData {kernel:ExactKernelInfo}
export interface ExactSectionResult extends ExactSectionData {kernel:ExactKernelInfo}
export interface ExactFacesResult {kernel:ExactKernelInfo;bodies:MateBodyFaces[]}

/** Bodies an exact command acts on: the given top-level bodies, or every printable one. */
export function exactTargets(doc:CadDocument,ids?:readonly string[]):string[]{
 let targets:string[];
 if(ids?.length){
  targets=[...new Set(ids)];
  for(const id of targets){
   if(!doc.roots.includes(id))throw new ExactKernelError('invalid-input',t`Unknown object id: ${id}`);
   const node=doc.nodes[id];
   if(isSheetNode(doc,id))throw new ExactKernelError('invalid-input',sheetMessage(node));
   if(node.reference)throw new ExactKernelError('invalid-input',t`${node.name} is a reference body and is never exported or measured.`);
   if(node.role==='hole')throw new ExactKernelError('invalid-input',t`${node.name} is a hole body; combine it with a solid first.`);
  }
 }else targets=activeRoots(doc).filter(id=>!doc.nodes[id].reference&&doc.nodes[id].role!=='hole');
 if(!targets.length)throw new ExactKernelError('invalid-input',t('The design has no solid bodies to export'));
 if(targets.length>MAX_EXACT_BODIES)throw new ExactKernelError('invalid-input',t`Exact commands are limited to ${MAX_EXACT_BODIES} bodies.`);
 return targets;
}

/** Per request: exact features that would touch more than `limits` allow are refused before the
 * kernel runs them (fillet, chamfer and shell, also when STEP export or a measure rebuilds them). */
export interface ExactRunOptions {
 readonly limits?:ExactFeatureLimits;
 /** Called while a long job runs (STEP import), from the thread that runs it. */
 readonly progress?:(progress:ExactProgress)=>void;
}
export interface ExactBackend {
 readonly kernel:ExactKernel;
 readonly info:ExactKernelInfo;
 /** The ceiling the kernel's WebAssembly memory was loaded with (bytes, whole 64 KiB pages), if any. */
 readonly memoryCapBytes?:number;
 /** Free the solids kept between requests. */
 forgetSolids():void;
 /** Exact volume, area, bounding box and centroid of each body. */
 measure(doc:CadDocument,ids?:readonly string[],options?:ExactRunOptions):ExactMeasureResult;
 /** One AP214 STEP file with one solid per body, in world millimetres. */
 exportStep(doc:CadDocument,ids?:readonly string[],options?:ExactRunOptions):ExactStepResult;
 /** Sheet-metal bodies laid flat: size, contour, bend table, overlaps and the DXF for cutting. */
 flatPatterns(doc:CadDocument,ids:readonly string[],request:FlatPatternRequest,options?:ExactRunOptions):{kernel:ExactKernelInfo;bodies:FlatPatternReport[]};
 /** Display meshes of exact features (default: every missing or stale one), for the model given. */
 /** The B-rep edges of top-level bodies (or exact-feature sources) with their stable references, for picking. */
 edges(doc:CadDocument,ids:readonly string[],options?:ExactRunOptions):ExactEdgesResult;
 /** Exact features whose edges are named by face numbers from before version 59: their edges as they are named now, or why not. */
 /** A line laid onto one body, as the kernel lists that body. */
 /** The curves in which two bodies cut through each other. */
 /** The curves along edges of a body, given by references. */
 edgeCurves(doc:CadDocument,ids:readonly string[],edges:readonly ExactEdgeReference[]|undefined,options?:ExactRunOptions):{kernel:ExactKernelInfo;pieces:EdgePiece[]};
 meetCurves(doc:CadDocument,ids:readonly string[],options?:ExactRunOptions):{kernel:ExactKernelInfo;pieces:LaidPiece[]};
 layCurve(doc:CadDocument,ids:readonly string[],curve:ExactCommandRequest['curve'],options?:ExactRunOptions):{kernel:ExactKernelInfo;pieces:LaidPiece[];cut:boolean};
 edgeNames(doc:CadDocument,ids:readonly string[],options?:ExactRunOptions):{kernel:ExactKernelInfo;features:{id:string;references?:ExactEdgeReference[];problem?:string}[]};
 featureDisplays(doc:CadDocument,ids?:readonly string[],options?:ExactRunOptions):ExactFeatureDisplayResult;
 /** Edges, faces and a face-wise mesh of each body for a hidden-line drawing; a body the kernel
  * cannot build is listed in `failures` with the reason (the drawing projects its mesh instead). */
 drawing(doc:CadDocument,ids?:readonly string[],options?:ExactRunOptions):ExactDrawingResult;
 /** The cut-face edges of each body at each plane of a drawing's section (one per leg). */
 section(doc:CadDocument,ids:readonly string[]|undefined,cut:{axis:0|1;positions:readonly number[]},options?:ExactRunOptions):ExactSectionResult;
 /** The named faces of top-level bodies in world space (surface, point, normal, axis), for mates. */
 /** With `mesh`, each body also carries its faces as triangles (for picking faces in the 3D view). */
 faces(doc:CadDocument,ids:readonly string[],options?:ExactRunOptions,mesh?:boolean):ExactFacesResult;
 /** Read a STEP file as exact bodies (B-rep, measures and display of each), or refuse it whole. */
 importStep(bytes:Uint8Array,file:string,options?:ExactRunOptions):ExactStepImportResult;
 /** Read a FreeCAD file (.FCStd): its bodies (stored shapes, and PartDesign steps replayed and checked
  * against them), parameters and groups, as a fragment to insert in one step. */
 importFreecad(bytes:Uint8Array,file:string,options?:ExactRunOptions):{kernel:ExactKernelInfo}&FreecadImportResult;
 /** Read a STEP part into features: each body rebuilt from the features recognised in it where that gives its
  * shape back, else the imported shape (P36). `used`: parameter names the model already has. */
 importStepFeatures(bytes:Uint8Array,file:string,used:readonly string[],options?:ExactRunOptions):{kernel:ExactKernelInfo}&StepFeatureImportResult;
 /** Evidence of a STEP file (measures and topology of each body as read), or with a model and no
  * file, of its bodies written as one STEP file and read back (a round trip). Read-only. */
 stepEvidence(input:{bytes:Uint8Array;file:string}|{doc:CadDocument;ids?:readonly string[]},options?:ExactRunOptions):{kernel:ExactKernelInfo;evidence:StepEvidence};
}

/** Every node a set of top-level bodies is built from. */
function reachable(doc:CadDocument,ids:readonly string[]){
 const seen=new Set<string>(),visit=(id:string)=>{if(seen.has(id))return;seen.add(id);modelInputs(doc.nodes[id]).forEach(visit);};
 ids.forEach(visit);return [...seen].map(id=>doc.nodes[id]);
}

/** `#rrggbb` as [r, g, b] from 0 to 1. */
const rgb=(color:string):[number,number,number]=>[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255) as [number,number,number];
type Rows=[Vec3,Vec3,Vec3];
const IDENTITY_PLACEMENT={rotation:[[1,0,0],[0,1,0],[0,0,1]] as Rows,translation:[0,0,0] as Vec3};
/**
 * For STEP export: each exported linked instance whose part is exported too, with the rigid
 * placement carrying the part's lowered (world) solid onto the instance. The part is its source's
 * construction scaled by the source's scale, then turned and moved by the source's transform; the
 * instance turns and moves the same scaled construction by its own (instances.ts), so the
 * placement is R_i · R_sᵀ and t_i − R · t_s, and the scale drops out. Undefined when there is none.
 */
function instancePlacements(doc:CadDocument,targets:readonly string[]){
 const out=new Map<string,{source:string;placement:{rotation:Rows;translation:Vec3}}>();
 const rows=(m:readonly number[]):Rows=>[[m[0],m[1],m[2]],[m[3],m[4],m[5]],[m[6],m[7],m[8]]];
 for(const id of targets){
  const node=doc.nodes[id];
  if(node?.kind!=='instance'||!targets.includes(node.source))continue;
  const s=rows(rotationMatrix(doc.nodes[node.source].transform.rotation)),i=rows(rotationMatrix(node.transform.rotation));
  const r=[0,1,2].map(a=>[0,1,2].map(b=>i[a][0]*s[b][0]+i[a][1]*s[b][1]+i[a][2]*s[b][2])) as unknown as Rows;
  const ts=doc.nodes[node.source].transform.position,ti=node.transform.position;
  const translation=[0,1,2].map(a=>ti[a]-(r[a][0]*ts[0]+r[a][1]*ts[1]+r[a][2]*ts[2])) as unknown as Vec3;
  out.set(id,{source:node.source,placement:{rotation:r,translation}});
 }
 return out.size?out:undefined;
}
/** Edge and face lists in the kernel's order where that is always the same, else by position, so that a number
 * from one list means the same in the next. */
const place=(points:readonly (readonly number[])[])=>[0,1,2].map(i=>Math.round(points.reduce((s,p)=>s+p[i],0)/points.length*1e5)/1e5);
const compare=(a:readonly number[],b:readonly number[])=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2];
function edgeOrder(topology:ExactTopology,notes:FaceNotes):number[]{
 const all=topology.edges.map((_,i)=>i);if(!notes.unsteady)return all;
 const places=topology.edges.map(edge=>place(edge.points));return all.sort((a,b)=>compare(places[a],places[b])||topology.edges[a].length-topology.edges[b].length);
}
function faceOrder(topology:ExactTopology,notes:FaceNotes):ExactTopology['faces']{
 if(!notes.unsteady)return topology.faces;
 const points=topology.faces.map(():(readonly number[])[]=>[]);for(const edge of topology.edges)for(const f of edge.faces)points[f].push(place(edge.points));
 const places=points.map((list,i)=>list.length?place(list):[...topology.faces[i].point]);
 return topology.faces.map((_,i)=>i).sort((a,b)=>compare(places[a],places[b])||topology.faces[a].area-topology.faces[b].area).map(i=>topology.faces[i]);
}
type Looks=ReturnType<typeof faceLooks>;
const sameColours=(a:Looks,b:Looks)=>[...new Set([...a.keys(),...b.keys()])].every(face=>a.get(face)?.color===b.get(face)?.color);
/** A document title the kernel accepts as a STEP product name (it refuses control characters). */
const stepName=(text:string)=>text.length>0&&text.length<=1000&&![...text].some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127);

/** `mesh`: the mesh kernel every result is checked against (cross-check.ts). */
export function createExactBackendFromKernel(raw:ExactKernel,mesh:MeshSource,memoryCapBytes=(raw as Partial<SmlibKernel>).maxMemoryBytes):ExactBackend{
 const {kernel,kept}=keepSolids(raw);
 guardKernel(kernel,mesh);
 const info:ExactKernelInfo=Object.freeze({...exactKernelIdentity,smlib:kernel.version,licence:kernel.licence});
 // Imported bodies' B-reps, read once and kept between requests (outside any request's scope).
 const breps=createBrepCache(kernel,undefined,kept);
 const prepare=(input:CadDocument,ids?:readonly string[])=>{
  const doc=validateDocument(input),targets=exactTargets(doc,ids);
  breps.warm(reachable(doc,targets));
  return {doc,targets};
 };
 const lower=({doc,targets}:{doc:CadDocument;targets:string[]},options:ExactRunOptions={})=>{
  return {doc,targets,solids:targets.map(id=>{
   const solid=lowerDocumentBody(kernel,doc,id,{...options,breps});
   if(!kernel.isValid(solid))throw new ExactKernelError('kernel-failure',t`${doc.nodes[id].name}: the exact result is not a valid closed solid.`);
   return solid;
  })};
 };
 return {
  kernel,info,...(memoryCapBytes?{memoryCapBytes}:{}),
  forgetSolids(){breps.clear();},
  measure(input,ids,options){
   const prepared=prepare(input,ids);
   return kernel.scope(()=>{
    const {doc,targets,solids}=lower(prepared,options);
    return {kernel:info,bodies:solids.map((solid,i)=>{
     const box=measuredBox(kernel,solid),mass=kernel.massProperties(solid),volume=kernel.volume(solid);
     if(reachable(doc,[targets[i]]).some(node=>node.kind==='exact-feature'))checkMeasured(kernel,doc.nodes[targets[i]].name,solid,volume);
     return {id:targets[i],name:doc.nodes[targets[i]].name,volume,area:kernel.area(solid),bounds:{min:[...box.min],max:[...box.max]},centroid:[...mass.centroid],solids:kernel.solidCount(solid)};
    })};
   });
  },
  edges(input,ids,options={}){
   // Top-level bodies, or the source of an exact feature (whose frame is the feature's).
   const doc=validateDocument(input),targets=[...new Set(ids)];
   if(!targets.length)throw new ExactKernelError('invalid-input',t('Name or select the bodies whose edges to list.'));
   if(targets.length>MAX_EXACT_BODIES)throw new ExactKernelError('invalid-input',t`Exact commands are limited to ${MAX_EXACT_BODIES} bodies.`);
   for(const id of targets)if(!doc.nodes[id]||!doc.roots.includes(id)&&!Object.values(doc.nodes).some(n=>n.kind==='exact-feature'&&n.source===id))throw new ExactKernelError('invalid-input',t`Unknown object id: ${id}`);
   breps.warm(reachable(doc,targets));
   return {kernel:info,bodies:targets.map(id=>kernel.scope(()=>{
    // The body as an exact feature on it would see it: its own transform applied, faces named.
    const notes=faceNotes(),solid=lowerDocumentNode(kernel,doc,id,{named:true,limits:options.limits,breps,notes}),topology=kernel.topology(solid);
    if(topology.edges.length>MAX_LISTED_EDGES)throw new ExactKernelError('unsupported',t`${doc.nodes[id].name} has ${topology.edges.length} edges, more than ${MAX_LISTED_EDGES} can be listed. Fillet every edge or a face instead.`);
    const references=edgeReferences(topology);
    return {id,name:doc.nodes[id].name,edges:edgeOrder(topology,notes).map((i,n)=>{
     const edge=topology.edges[i],ref=references[i];
     return {number:n+1,curve:edge.curve,length:edge.length,points:edge.points.map(p=>[...p]),...(ref.reference?{reference:ref.reference}:{unreferable:ref.reason})};
    })};
   }))};
  },
  edgeCurves(input,ids,edges,options={}){
   const doc=validateDocument(input),[id]=ids;
   if(ids.length!==1||!doc.roots.includes(id)||!edges?.length)throw new ExactKernelError('invalid-input',t('Choose edges that go on from one another.'));
   breps.warm(reachable(doc,[id]));
   return {kernel:info,...kernel.scope(()=>{const solid=lowerDocumentNode(kernel,doc,id,{named:true,limits:options.limits,breps});return {pieces:edgeCurvesOf(kernel,solid,resolveFeatureEdges(kernel,doc,solid,edges))};})};
  },
  meetCurves(input,ids,options={}){
   const doc=validateDocument(input);
   if(ids.length!==2||ids[0]===ids[1]||ids.some(id=>!doc.roots.includes(id)))throw new ExactKernelError('invalid-input',t('Name two bodies.'));
   breps.warm(reachable(doc,[...ids]));
   return {kernel:info,...kernel.scope(()=>{const [a,b]=ids.map(id=>lowerDocumentNode(kernel,doc,id,{named:true,limits:options.limits,breps}));return {pieces:meetCurves(kernel,a,b)};})};
  },
  layCurve(input,ids,curve,options={}){
   const doc=validateDocument(input),[id]=ids;
   if(ids.length!==1||!doc.roots.includes(id)||!curve||!Array.isArray(curve.path?.segments)||!curve.path.segments.length||curve.path.segments.length>MAX_SPACE_POINTS)throw new ExactKernelError('invalid-input',t('Name one body and a line to lay onto it.'));
   breps.warm(reachable(doc,[id]));
   return {kernel:info,...kernel.scope(()=>layCurve(kernel,lowerDocumentNode(kernel,doc,id,{named:true,limits:options.limits,breps}),curve.path,[...curve.down] as Vec3))};
  },
  flatPatterns(input,ids,request,options={}){
   const {doc,targets}=prepare(input,ids);
   return {kernel:info,bodies:targets.map(id=>kernel.scope(()=>{
    const solid=lowerDocumentNode(kernel,doc,id,{named:true,limits:options.limits,breps});
    try{return flatPatternOf(kernel,doc,id,solid,request);}
    catch(error){
     if(isFatalExactError(error))throw error;
     // Which feature made a body the kernel cannot lay flat? The first one after which it fails.
     const chain=sheetChain(doc,id),flat=(key:string)=>{try{kernel.scope(()=>{const part=lowerDocumentNode(kernel,doc,key,{named:true,limits:options.limits,breps});kernel.sheetMetal.flatPattern(part);});return true;}catch(failure){if(isFatalExactError(failure))throw failure;return false;}};
     const good=chain.map(flat),last=good.lastIndexOf(true),culprit=last>=0&&last<chain.length-1?doc.nodes[chain[last+1]]:undefined,message=error instanceof Error?error.message:String(error);
     throw new ExactKernelError('invalid-input',culprit?t`${doc.nodes[id].name} cannot be laid flat since ${culprit.name}: it changes the sheet in a way that has no flat form. Cut sheet metal with a cut-out (sheetmetal cut), straight through the sheet. (${message})`
      :t`${doc.nodes[id].name} cannot be laid flat: it is not a sheet of one thickness with round bends. (${message})`);
    }
   }))};
  },
  edgeNames(input,ids,options={}){
   const doc=validateDocument(input);breps.warm(reachable(doc,ids));
   return {kernel:info,features:ids.map(id=>kernel.scope(()=>{
    const node=doc.nodes[id];
    if(node?.kind!=='exact-feature')throw new ExactKernelError('invalid-input',t`${id} is not an exact feature`);
    const edges=evaluateExactFeature(node,doc).edges;
    if(!isEdgeReferences(edges))return {id};
    try{
     // A rule for the edges: what it finds now, however many (the editor opens the tool with them; edge-group take).
     const notes=faceNotes(),source=lowerDocumentNode(kernel,doc,node.source,{named:true,limits:options.limits,breps,notes}),indices=edges.group?groupEdgesFound(kernel.topology(source),edges.group,doc):featureEdges(kernel,doc,node,source,edges.references,notes),names=edgeReferences(kernel.topology(source));
     return {id,references:indices.map(i=>names[i].reference!)};
    }catch(error){if(isFatalExactError(error))throw error;return {id,problem:error instanceof Error?error.message:String(error)};}
   }))};
  },
  featureDisplays(input,ids,options={}){
   const doc=validateDocument(input),targets=ids?.length?[...new Set(ids)]:staleExactFeatures(doc);
   if(targets.length>MAX_EXACT_BODIES)throw new ExactKernelError('invalid-input',t`Exact commands are limited to ${MAX_EXACT_BODIES} bodies.`);
   for(const id of targets)if(doc.nodes[id]?.kind!=='exact-feature'&&doc.nodes[id]?.kind!=='surface'&&doc.nodes[id]?.kind!=='loft'&&doc.nodes[id]?.kind!=='code')throw new ExactKernelError('invalid-input',t`${id} is not an exact feature`);
   breps.warm(reachable(doc,targets));
   return {kernel:info,features:targets.map(id=>kernel.scope(()=>{
    // A sheet (version 62): a surface, or a join that stays open. Its mesh is open, and it has an area, no volume.
    const local={...doc,nodes:{...doc.nodes,[id]:{...doc.nodes[id],transform:identityTransform()}}};
    const sheet=surfaceDisplay(kernel,local,id,{solid:key=>lowerDocumentNode(kernel,local,key,{limits:options.limits,breps}),cache:new Map()});
    if(sheet)return {id,name:doc.nodes[id].name,display:{...sheet.display,sourceKey:sheet.display.sourceKey},volume:0,area:sheet.area};
    return {id,name:doc.nodes[id].name,...exactFeatureDisplay(kernel,doc,id,{...options,breps})};
   }))};
  },
  drawing(input,ids,options={}){
   const {doc,targets}=prepare(input,ids);
   return {kernel:info,...exactDrawingData(kernel,doc,targets,{limits:options.limits,breps,fatal:isFatalExactError})};
  },
  section(input,ids,cut,options={}){
   const {doc,targets}=prepare(input,ids);
   return {kernel:info,...exactSectionData(kernel,doc,targets,cut,{limits:options.limits,breps,fatal:isFatalExactError})};
  },
  faces(input,ids,options={},mesh=false){
   const doc=validateDocument(input),targets=[...new Set(ids)];
   if(!targets.length)throw new ExactKernelError('invalid-input',t('Name or select the bodies whose faces to list.'));
   if(targets.length>MAX_EXACT_BODIES)throw new ExactKernelError('invalid-input',t`Exact commands are limited to ${MAX_EXACT_BODIES} bodies.`);
   for(const id of targets)if(!doc.roots.includes(id))throw new ExactKernelError('invalid-input',t`Unknown object id: ${id}`);
   breps.warm(reachable(doc,targets));
   const budget={triangles:MAX_PICK_TRIANGLES};
   // The faces as triangles, each tagged with its named face (the display tessellation, face by face).
   const pickMesh=(solid:ExactSolid,faces:readonly MateFaceGeometry[],left:{triangles:number})=>{
    const box=kernel.bbox(solid),tolerance=drawingMeshTolerance({min:[...box.min],max:[...box.max]});
    let tessellated=facewiseMesh(kernel,solid,{tolerance,angleDeg:15,faces:true});
    if(tessellated?.bands&&tessellated.planarFallbacks)tessellated=facewiseMesh(kernel,solid,{tolerance,angleDeg:15,bands:false,faces:true});
    if(!tessellated?.faceOf||tessellated.indices.length/3>left.triangles)return {};
    left.triangles-=tessellated.indices.length/3;
    const index=new Map(faces.map((face,i)=>[face.name,i])),topology=kernel.topology(solid).faces;
    const byTopology=topology.map(face=>face.name?index.get(face.name)??-1:-1);
    return {mesh:{positions:Float32Array.from(tessellated.positions),indices:Uint32Array.from(tessellated.indices),face:Int32Array.from(tessellated.faceOf,k=>byTopology[k]??-1)}};
   };
   return {kernel:info,bodies:targets.map(id=>kernel.scope(()=>{
    // World space with the faces named as edge references name them (a body's own transform applied).
    const notes=faceNotes(),solid=lowerDocumentNode(kernel,doc,id,{named:true,limits:options.limits,breps,notes}),byName=new Map<string,MateFaceGeometry>(),topology=kernel.topology(solid),was=oldFaceNames(notes);let unnamed=0;
    for(const face of faceOrder(topology,notes)){
     if(!face.name||!isExactFaceName(face.name)){unnamed++;continue;}
     const known=byName.get(face.name),old=was(face.name),entry:MateFaceGeometry={name:face.name,...(old?{old}:{}),surface:face.surface,area:face.area,point:[...face.point] as Vec3,normal:[...face.normal] as Vec3,...(face.radius!==undefined?{radius:face.radius}:{}),...(face.axis?{axis:{origin:[...face.axis.origin] as Vec3,direction:[...face.axis.direction] as Vec3}}:{})};
     // Pieces of one named face (cut apart by a Boolean): the largest piece stands for the face.
     if(!known)byName.set(face.name,entry);else byName.set(face.name,{...(entry.area>known.area?entry:known),area:known.area+entry.area});
    }
    const faces=[...byName.values()];
    // Named lines and circles, for edge-coincident mates, numbered as the edges command lists them.
    let edges:MateEdgeGeometry[]|undefined;
    if(topology.edges.length<=MAX_LISTED_EDGES){
     const references=edgeReferences(topology),before=edgeReferences({faces:topology.faces.map(face=>({name:face.name&&(was(face.name)?.name??face.name)})),edges:topology.edges},true);
     edges=edgeOrder(topology,notes).flatMap((i,n):MateEdgeGeometry[]=>{
      const edge=topology.edges[i],reference=references[i].reference;if(!reference)return [];
      const then=before[i].reference,sides=edge.faces.map(f=>was(topology.faces[f].name!)),old=then&&sides.some(Boolean)?{name:formatEdgeReference(then),sure:sides.every(side=>!side||side.sure)}:undefined;
      const common={name:formatEdgeReference(reference),...(old?{old}:{}),number:n+1,length:edge.length};
      if(edge.curve==='line'&&edge.points.length>=2){
       const p=edge.points[0],q=edge.points[edge.points.length-1],d=[q[0]-p[0],q[1]-p[1],q[2]-p[2]],n=Math.hypot(d[0],d[1],d[2]);
       return n>1e-12?[{...common,curve:'line',point:[p[0],p[1],p[2]],direction:[d[0]/n,d[1]/n,d[2]/n]}]:[];
      }
      if(edge.curve==='circle'&&edge.center&&edge.axis&&edge.radius!==undefined)return [{...common,curve:'circle',point:[...edge.center] as Vec3,direction:[...edge.axis] as Vec3,radius:edge.radius}];
      return [];
     });
    }
    return {id,name:doc.nodes[id].name,faces,...(edges?{edges}:{}),unnamed,...(mesh?pickMesh(solid,faces,budget):{})};
   }))};
  },
  importStep(bytes,file,options={}){
   const limit=options.limits?.maxStepImportBytes;
   if(limit!==undefined&&bytes.byteLength>limit)throw new ExactKernelError('unsupported',isIgesFileName(file)
    ?t`${file} is ${(bytes.byteLength/1048576).toFixed(1)} MiB; this device imports IGES files of up to ${Math.round(limit/1048576)} MiB. Import it on a computer.`
    :t`${file} is ${(bytes.byteLength/1048576).toFixed(1)} MiB; this device imports STEP files of up to ${Math.round(limit/1048576)} MiB. Import it on a computer, or split the assembly.`);
   // IGES files go through the clean-room IGES reader, which hands the kernel STEP text.
   if(isIgesFileName(file))return {kernel:info,...kernel.scope(()=>importIgesBodies(kernel,bytes,file,options.progress))};
   return {kernel:info,...kernel.scope(()=>importStepBodies(kernel,bytes,file,options.progress))};
  },
  importFreecad(bytes,file,options={}){
   const limit=options.limits?.maxStepImportBytes;
   if(limit!==undefined&&bytes.byteLength>limit)throw new ExactKernelError('unsupported',t`${file} is ${(bytes.byteLength/1048576).toFixed(1)} MiB; this device imports FreeCAD files of up to ${Math.round(limit/1048576)} MiB. Import it on a computer.`);
   // The stored shapes read during the import live in its scope, in a cache of their own (the shared
   // cache keeps solids made outside any scope).
   const read=kernel.scope(()=>{
    const local=createBrepCache(kernel,Number.MAX_SAFE_INTEGER);
    return importFreecadFile(kernel,bytes,file,{lower:(doc,id,named)=>{const checked=validateDocument(doc);local.warm(reachable(checked,[id]));return lowerDocumentNode(kernel,checked,id,{named,limits:options.limits,breps:local});}},{progress:options.progress});
   });
   // Display meshes of the replayed roundings and bevels, computed on the finished fragment.
   let fragment=read.fragment;
   if(read.features.length){
    try{
     const displays=this.featureDisplays(fragment,read.features,options).features;
     fragment={...fragment,nodes:{...fragment.nodes}};
     for(const d of displays){const node=fragment.nodes[d.id];if(node?.kind==='exact-feature')fragment.nodes[d.id]={...node,display:d.display};}
    }catch(error){if(isFatalExactError(error))throw error;}
   }
   return {kernel:info,fragment,report:read.report,steps:read.steps};
  },
  importStepFeatures(bytes,file,used,options={}){
   const limit=options.limits?.maxStepImportBytes;
   if(limit!==undefined&&bytes.byteLength>limit)throw new ExactKernelError('unsupported',t`${file} is ${(bytes.byteLength/1048576).toFixed(1)} MiB; this device imports STEP files of up to ${Math.round(limit/1048576)} MiB. Import it on a computer, or split the assembly.`);
   const read=kernel.scope(()=>{
    const local=createBrepCache(kernel,Number.MAX_SAFE_INTEGER);
    return importStepFeatures(kernel,bytes,file,{lower:(doc,id,named)=>{const checked=validateDocument(doc);local.warm(reachable(checked,[id]));return lowerDocumentNode(kernel,checked,id,{named,limits:options.limits,breps:local});}},{usedParameters:used,progress:options.progress});
   });
   // Display meshes of the rebuilt fillets and chamfers, computed on the finished fragment.
   let fragment=read.fragment;
   if(read.exactFeatures.length){
    try{
     const displays=this.featureDisplays(fragment,read.exactFeatures,options).features;
     fragment={...fragment,nodes:{...fragment.nodes}};
     for(const d of displays){const node=fragment.nodes[d.id];if(node?.kind==='exact-feature')fragment.nodes[d.id]={...node,display:d.display};}
    }catch(error){if(isFatalExactError(error))throw error;}
   }
   return {kernel:info,fragment,report:read.report,features:read.features,bodies:read.bodies};
  },
  stepEvidence(input,options={}){
   if('bytes' in input){
    const limit=options.limits?.maxStepImportBytes;
    if(limit!==undefined&&input.bytes.byteLength>limit)throw new ExactKernelError('unsupported',t`${input.file} is ${(input.bytes.byteLength/1048576).toFixed(1)} MiB; this device reads STEP files of up to ${Math.round(limit/1048576)} MiB.`);
    return {kernel:info,evidence:kernel.scope(()=>stepFileEvidence(kernel,input.bytes,input.file))};
   }
   // Round trip: each body written as its own STEP file (as `export step <body>` writes it; bodies
   // that touch, such as the two sides of a split, would merge in one file), read back, compared.
   const measured=this.measure(input.doc,input.ids,options);
   const files=measured.bodies.map(m=>{
    const text=this.exportStep(input.doc,[m.id],options).step,bytes=new TextEncoder().encode(text);
    return {id:m.id,bytes,evidence:kernel.scope(()=>stepFileEvidence(kernel,bytes,m.name+'.step'))};
   });
   for(const f of files)if(f.evidence.bodies.length!==1)throw new ExactKernelError('kernel-failure',t`The STEP file read back with ${f.evidence.bodies.length} bodies instead of ${1}.`);
   const title=(input.doc.title.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g,'-').trim().slice(0,230)||'design')+'.step';
   const all=new Uint8Array(files.reduce((n,f)=>n+f.bytes.byteLength,0));let at=0;for(const f of files){all.set(f.bytes,at);at+=f.bytes.byteLength;}
   const read=files.map(f=>f.evidence.bodies[0]);
   const evidence:StepEvidence={...files[0].evidence,file:{name:title,bytes:all.byteLength,sha256:sha256HexSync(all),header:files[0].evidence.file.header},bodies:read,notes:files.flatMap(f=>f.evidence.notes),
    totals:{volumeMm3:read.reduce((s,b)=>s+b.volumeMm3,0),areaMm2:read.reduce((s,b)=>s+b.areaMm2,0),faces:read.reduce((s,b)=>s+b.faces.total,0),edges:read.reduce((s,b)=>s+b.edges.total,0)}};
   const dev=(a:number,b:number)=>Math.abs(a-b)/Math.max(Math.abs(a),1e-12);
   const bodies=measured.bodies.map((m,i)=>{
    const r=read[i],volumeDeviation=dev(m.volume,r.volumeMm3),areaDeviation=dev(m.area,r.areaMm2);
    return {id:m.id,name:m.name,volumeMm3:m.volume,readVolumeMm3:r.volumeMm3,areaMm2:m.area,readAreaMm2:r.areaMm2,volumeDeviation,areaDeviation,pass:r.valid&&volumeDeviation<=STEP_ROUND_TRIP_TOLERANCE&&areaDeviation<=STEP_ROUND_TRIP_TOLERANCE};
   });
   return {kernel:info,evidence:{...evidence,roundTrip:{tolerance:STEP_ROUND_TRIP_TOLERANCE,bodies,pass:bodies.every(b=>b.pass)}}};
  },
  exportStep(input,ids,options){
   const prepared=prepare(input,ids);
   return kernel.scope(()=>{
    const faceColours=new Map<ExactSolid,FaceColours>();
    // A body with coloured faces is built with their names, which say where the colours go.
    const paintedSolid=(doc:CadDocument,id:string)=>{
     const looks=faceLooks(doc,id);if(![...looks.values()].some(look=>look.color))return undefined;
     const solid=lowerDocumentNode(kernel,doc,id,{named:true,limits:options?.limits,breps}),colours=kernel.topology(solid).faces.map(face=>face.name?looks.get(face.name)?.color:undefined);
     if(!kernel.isValid(solid))return undefined;
     faceColours.set(solid,colours);return solid;
    };
    const {doc,targets,solids}=(()=>{
     try{const lowered=lower(prepared,options);return {...lowered,solids:lowered.solids.map((solid,i)=>paintedSolid(lowered.doc,lowered.targets[i])??solid)};}
     catch(error){if(error instanceof CrossCheckError)throw new CrossCheckError(error.bodyName,error.finding,error.wayOut,t('STEP export was stopped; nothing was written.'));throw error;}
    })();
    // Linked instances exported with their part (kernel 0.1.12): the file becomes an assembly, the
    // part written once and placed per occurrence. Parts are then separate products, so bodies
    // that touch (a screw in its plate) cannot merge and are not refused.
    const placements=instancePlacements(doc,targets);
    // An instance with face colours of its own is written as a part of its own.
    for(const [id,{source}] of placements??[])if(!sameColours(faceLooks(doc,id),faceLooks(doc,source)))placements!.delete(id);
    if(solids.length>1&&!placements){
     // One STEP solid per body: a union may only collect bodies that stay apart.
     const expected=solids.reduce((sum,solid)=>sum+kernel.solidCount(solid),0);
     const combined=checkedKernel(kernel).union(solids[0],...solids.slice(1));
     if(kernel.solidCount(combined)!==expected){
      for(let i=0;i<solids.length;i++)for(let j=i+1;j<solids.length;j++){
       if(kernel.solidCount(kernel.union(solids[i],solids[j]))<kernel.solidCount(solids[i])+kernel.solidCount(solids[j]))
        throw new ExactKernelError('unsupported',t`${doc.nodes[targets[i]].name} and ${doc.nodes[targets[j]].name} touch or overlap, so one STEP file would merge them. Export them separately or combine them first.`);
      }
      throw new ExactKernelError('unsupported',t('Selected bodies touch or overlap, so one STEP file would merge them. Export them separately or combine them first.'));
     }
    }
    // Each body is written as its own solid under its name and colour (kernel 0.1.10), so a STEP
    // round trip keeps them; the product is named after the document when there are several.
    const bodies=targets.map((id,i)=>{
     const body={name:doc.nodes[id].name,color:rgb(doc.nodes[id].color)},placed=placements?.get(id);
     if(!placements)return {...body,solid:solids[i]};
     return placed?{...body,solid:solids[targets.indexOf(placed.source)],placement:placed.placement}:{...body,solid:solids[i],placement:IDENTITY_PLACEMENT};
    }),parts=[...new Set(bodies.map(body=>body.solid))];
    const {step,lost}=writeStepFaceColours(kernel.exportStep(bodies,targets.length>1&&stepName(doc.title)?{product:doc.title}:{}),parts.map(solid=>{
     const colours=faceColours.get(solid);return {faces:colours?kernel.topology(solid).faces:[],pieces:kernel.solidCount(solid),...(colours?{colours}:{})};
    }));
    const plain=bodies.flatMap(body=>lost.includes(parts.indexOf(body.solid))?[body.name]:[]);
    const bytes=new TextEncoder().encode(step).byteLength;
    if(bytes>MAX_STEP_BYTES)throw new ExactKernelError('unsupported',t('The STEP file exceeds 64 MiB.'));
    return {kernel:info,bodies:targets.map(id=>({id,name:doc.nodes[id].name})),step,bytes,...(plain.length?{plain}:{})};
   });
  },
 };
}

/**
 * How the kernel loads, and its limits (`exactKernelOptions(limits)` derives the last two):
 * - `maxMemoryBytes`: ceiling for the kernel's WebAssembly memory, applied by the kernel when the
 *   module is instantiated (the wasm bytes are not changed). A job that needs more fails with
 *   `kernel-failure` "ran out of memory" instead of growing the page's memory; the kernel is not to
 *   be trusted afterwards (`isFatalExactError`), so a host discards it, e.g. by ending its worker,
 *   which is also how the memory returns to its baseline.
 * - `guardSeconds`: the kernel's guard for shell, offset and similar steps (default 20 s; 0: none).
 * Like the other options, they count only on the first call in a process or worker.
 */
export interface ExactBackendOptions extends SmlibLoadOptions {
 /** The mesh kernel results are checked against (`createGeometryKernel`); by default one is loaded. */
 readonly mesh?:MeshSource|Promise<MeshSource>;
}
let shared:Promise<ExactBackend>|undefined;
/** Load SMLib once (per process or worker) and return the exact backend on it. */
export function createExactBackend(options:ExactBackendOptions={}):Promise<ExactBackend>{
 const {mesh,...load}=options;
 shared??=Promise.all([createSmlibKernel(load),mesh??import('@brickwright/cad-geometry').then(module=>module.createGeometryKernel())]).then(([kernel,source])=>createExactBackendFromKernel(kernel,source),error=>{shared=undefined;throw error;});
 return shared;
}

const sectionInput=(request:ExactCommandRequest)=>{
 if(!request.section)throw new ExactKernelError('invalid-input',t('Give the section axis and up to five cut positions.'));
 return request.section;
};
const stepInput=(request:ExactCommandRequest)=>{
 const bytes:unknown=request.step?.bytes;
 if(bytes instanceof Uint8Array)return bytes;
 if(bytes instanceof ArrayBuffer)return new Uint8Array(bytes);
 throw new ExactKernelError('invalid-input',t('Give the STEP file to import.'));
};
/** The freeform prototype's cage built as an exact solid (P12d). */
function freeformResult(backend:ExactBackend,request:ExactCommandRequest){
 if(!request.freeform)throw new ExactKernelError('invalid-input',t('Give the cage to build.'));
 const {cage,thickness,name}=request.freeform;
 const built=buildFreeform(backend.kernel,cage,{...(thickness!==undefined?{thickness}:{}),...(name?{name}:{})});
 return {body:built.body,kind:built.kind,pieces:built.pieces,checks:built.checks,buildMs:built.timing.buildMs,checkMs:built.timing.checkMs};
}
/**
 * One exact request on a loaded backend, with its timing: what the editor's exact worker, the MCP
 * exact thread and the in-thread fallback all run. `loadMs` is the caller's (0 once loaded).
 */
export function runExactRequest(backend:ExactBackend,request:ExactCommandRequest,loadMs=0,options:ExactRunOptions={}):ExactCommandResult{
 const started=performance.now();
 const computed=request.operation==='measure'?{operation:'measure' as const,...backend.measure(request.document,request.bodies,options)}
  :request.operation==='feature-display'?{operation:'feature-display' as const,...backend.featureDisplays(request.document,request.bodies,options)}
  :request.operation==='edge-names'?{operation:'edge-names' as const,...backend.edgeNames(request.document,request.bodies,options)}
  :request.operation==='flat-pattern'?{operation:'flat-pattern' as const,...backend.flatPatterns(request.document,request.bodies,request.flat??{},options)}
  :request.operation==='edges'?{operation:'edges' as const,...backend.edges(request.document,request.bodies,options)}
  :request.operation==='drawing'?{operation:'drawing' as const,...backend.drawing(request.document,request.bodies,options)}
  :request.operation==='section'?{operation:'section' as const,...backend.section(request.document,request.bodies,sectionInput(request),options)}
  :request.operation==='import-step'||request.operation==='import-iges'?{operation:request.operation,...backend.importStep(stepInput(request),request.step!.name,options)}
  :request.operation==='import-freecad'?{operation:'import-freecad' as const,...backend.importFreecad(stepInput(request),request.step!.name,options)}
  :request.operation==='import-step-features'?{operation:'import-step-features' as const,...backend.importStepFeatures(stepInput(request),request.step!.name,Object.keys(request.document.parametric?.parameters??{}),options)}
  :request.operation==='faces'?{operation:'faces' as const,...backend.faces(request.document,request.bodies,options,request.faceMesh===true)}
  :request.operation==='edge-curves'?{operation:'edge-curves' as const,...backend.edgeCurves(request.document,request.bodies,request.along,options)}
  :request.operation==='meet-curves'?{operation:'meet-curves' as const,...backend.meetCurves(request.document,request.bodies,options)}
  :request.operation==='lay-curve'?{operation:'lay-curve' as const,...backend.layCurve(request.document,request.bodies,request.curve,options)}
  :request.operation==='freeform'?{operation:'freeform' as const,kernel:backend.info,...freeformResult(backend,request)}
  :request.operation==='step-evidence'?{operation:'step-evidence' as const,...backend.stepEvidence(request.step?{bytes:stepInput(request),file:request.step.name}:{doc:request.document,ids:request.bodies},options)}
  :{operation:'export-step' as const,...backend.exportStep(request.document,request.bodies,options)};
 return {...computed,timing:{loadMs,runMs:performance.now()-started,memoryBytes:backend.kernel.memory().heap}};
}

/**
 * An `ExactCommandHost` that runs the kernel in the calling thread: for hosts without workers,
 * and for tests. It blocks that thread for as long as the kernel runs (on a browser's main thread,
 * the UI), so the editor uses it only when it cannot start its exact worker. An abort before the
 * request starts or while it waits for the kernel to load cancels it; a running kernel call cannot
 * be interrupted in-thread, so an abort during it only discards the result. Pass `limits` (e.g.
 * EXACT_LIMITS_TABLET) to refuse heavy features before they block the thread; without them nothing
 * is refused, as for the MCP and CLI hosts. Full `ExactLimits` also set the kernel's memory ceiling
 * and guard (`exactKernelOptions`) unless the load options give them, since in-thread the guard is
 * the only stop for a shell-like step.
 */
export function createInThreadExactHost(options:ExactBackendOptions&{readonly limits?:ExactFeatureLimits&Partial<ExactLimits>}={}):ExactCommandHost{
 const {limits,...given}=options;
 const load={...(limits&&typeof limits.maxMemoryBytes==='number'&&typeof limits.requestTimeoutMs==='number'?exactKernelOptions(limits as ExactLimits):{}),...given};
 const cancelled=()=>new Error(t('Request cancelled'));
 return {
  async run(request,signal){
   if(signal?.aborted)throw cancelled();
   const started=performance.now(),backend=await createExactBackend(load),loaded=performance.now();
   if(signal?.aborted)throw cancelled();
   // Yield once so a caller that just showed progress gets a frame before the kernel blocks.
   await new Promise(resolve=>setTimeout(resolve,0));
   if(signal?.aborted)throw cancelled();
   const result=runExactRequest(backend,request,loaded-started,{limits});
   if(signal?.aborted)throw cancelled();
   return result;
  },
 };
}
