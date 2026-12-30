import {geometrySignature,shortHash} from './hash.js';
import {checkDrawingSheets} from './drawing-sheet.js';
import type {DrawingSheet} from './drawing-sheet.js';
import {checkSimulation,simulationTracers} from './simulation.js';
import type {SimulationSettings,MotionTracer} from './simulation.js';
// SPDX-License-Identifier: BSD-3-Clause
import {checkModelProvenance,pruneModelProvenance} from './model-provenance.js';
import type {ModelProvenance} from './model-provenance.js';
import {FACE_PROVENANCE_DOCUMENT_VERSION,documentUsesFaceProvenance,documentUsesFeatureFaces} from './exact-edge-references.js';
import {t as translate} from './i18n.js';
import {checkModelSource} from './model-source.js';
import {POINT_PATTERN_DOCUMENT_VERSION,GRID_PATTERN_DOCUMENT_VERSION,SPACE_CURVE_DOCUMENT_VERSION,isDocumentVersion,DATUM_AND_CODE_POSTOP_DOCUMENT_VERSION,FEATURE_TIMELINE_DOCUMENT_VERSION,SWEEP_DOCUMENT_VERSION,PATH_PROFILE_DOCUMENT_VERSION,HELIX_DOCUMENT_VERSION,RIB_DOCUMENT_VERSION,PATH_PATTERN_DOCUMENT_VERSION,PRINTABLE_THREAD_DOCUMENT_VERSION,PROFILE_LET_AND_TEARDROP_DOCUMENT_VERSION,CAD_SCRIPT_2D_SHAPES_DOCUMENT_VERSION,CAD_SCRIPT_PATTERNS_DOCUMENT_VERSION} from './document-version.js';
import type {ModelSource} from './model-source.js';
import {compileCode} from './code.js';
import type {CodeProgram} from './code.js';
import {checkFeatures,hasPatternGrid,isDatumPlane,isFacePlane,patternExpressions} from './features.js';
import type {DatumPlane,PlanarSketch,ExtrusionFeature,RevolutionFeature,MirrorFeature,PatternFeature} from './features.js';
import {EXACT_DRAFT_DOCUMENT_VERSION,checkCodeDisplay,checkExactFeatureShape,exactFeatureExpressions} from './exact-feature.js';
import type {ExactFeature,ExactFeatureDisplay} from './exact-feature.js';
import {worldFaceFrame} from './face-sketch.js';
import {checkExactBodyShape} from './exact-body.js';
import type {ExactBody} from './exact-body.js';
import {checkSurfaceShape} from './surfaces.js';
import {checkRequirements,pruneRequirements} from './requirements.js';
import {checkInstructions,pruneInstructions} from './instructions.js';
import type {BuildInstructions} from './instructions.js';
import {checkPrinterSettings,needsThreadFitVersion,PRINTER_FITS_DOCUMENT_VERSION} from './printer-fits.js';
import type {PrinterSettings} from './printer-fits.js';
import type {Requirement} from './requirements.js';
import type {SurfaceShape} from './surfaces.js';
import {checkHoleShape} from './fasteners.js';
import type {HoleFeature} from './fasteners.js';
import {checkSplitShape,evaluateSplit} from './split.js';
import type {SplitFeature} from './split.js';
import {checkRibShape,evaluateRib} from './rib-feature.js';
import type {RibFeature} from './rib-feature.js';
import {checkSweepShape} from './sweep-feature.js';
import type {SweepInputs} from './sweep-feature.js';
import {checkLoftShape,evaluateLoft,nodeSketchIds} from './loft-feature.js';
import type {LoftFeature} from './loft-feature.js';
import {checkBodyLooks} from './face-looks.js';
import type {BodyLooks} from './face-looks.js';
import {checkInstanceShape,checkInstances,modelInputs as instanceModelInputs} from './instances.js';
import type {InstanceShape} from './instances.js';
import { checkPhysics } from './physics.js';
import {checkAssembly,followAssemblyConnectors,prunedAssembly,sameAssembly} from './assembly.js';
import type {AssemblyDesign} from './assembly.js';
import { checkParametricDesign } from './parameters.js';
import type { ParametricDesign } from './parameters.js';
import {checkGenerator} from './generators.js';
import type {GeneratorRecipe} from './generators.js';
import type { PartPhysics, CadJoint } from './physics.js';
export type Vec3 = [number, number, number];
export interface Transform { position: Vec3; rotation: Vec3; scale: Vec3 }
export type Primitive = { kind: 'box'; size: Vec3 } | { kind: 'cylinder'; radius: number; height: number; segments: number } | { kind: 'sphere'; radius: number; segments: number };
export type Shape = Primitive | InstanceShape | HoleFeature | ExtrusionFeature | RevolutionFeature | MirrorFeature | PatternFeature | SplitFeature | RibFeature | LoftFeature | ExactFeature | ExactBody | SurfaceShape | {kind:'code';program:CodeProgram;/** Document version 98: the script is written from sketches and follows them (sweep-feature.ts). */sweep?:SweepInputs;display?:ExactFeatureDisplay} | { kind: 'boolean'; operation: 'union' | 'subtract' | 'intersect'; inputs: string[]; useHoleRoles?:true } | { kind: 'mesh'; positions: number[]; indices: number[]; surface?: true };
export type SolidNode = { id: string; name: string; color: string; transform: Transform; reference?: boolean; role?: 'solid'|'hole'; suppressed?: true; provenance?: string[]; physics?: PartPhysics; generator?:GeneratorRecipe } & BodyLooks & Shape;
const noInputs:readonly string[]=[];
export function constructionInputs(node:SolidNode|undefined):readonly string[]{
  if(node?.kind==='boolean')return node.inputs;
  if(node?.kind==='exact-feature')return node.others?[node.source,...node.others]:[node.source];
  if(node?.kind==='mirror'||node?.kind==='pattern'||node?.kind==='split'||node?.kind==='rib')return [node.source];
  return noInputs;
}
/** Construction inputs plus a linked instance's source (document version 51): every node whose
 * geometry a node needs. Pruning and selection still follow `constructionInputs`. */
export const modelInputs=(node:SolidNode|undefined):readonly string[]=>instanceModelInputs(node,constructionInputs);
export interface CadDocument { format: 'brickwright-cad'; version: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31 | 32 | 33 | 34 | 35 | 36 | 37 | 38 | 39 | 40 | 41 | 42 | 43 | 44 | 45 | 46 | 47 | 48 | 49 | 50 | 51 | 52 | 53 | 54 | 55 | 56 | 57 | 58 | 59 | 60 | 61 | 62 | 63 | 64 | 65 | 66 | 67 | 68 | 69 | 70 | 71 | 72 | 73 | 74 | 75 | 76 | 77 | 78 | 79 | 80 | 81 | 82 | 83 | 84 | 85 | 86 | 87 | 88 | 89 | 90 | 91 | 92 | 93 | 94 | 95 | 96 | 97 | 98 |99|100|101|102 | 103 | 104 | 105 | 106 | 107 | 108 | 109 | 110 | 111 | 112 | 113 | 114 | 115 | 116 | 117 | 118 | 119 | 120 | 121 | 122; units: 'mm'; id: string; title: string; nodes: Record<string, SolidNode>; roots: string[]; joints?: CadJoint[]; parametric?: ParametricDesign; sketches?:Record<string,PlanarSketch>; datumPlanes?:Record<string,DatumPlane>; provenance?:ModelProvenance; modelSource?:ModelSource; simulation?:SimulationSettings; tracers?:MotionTracer[]; drawings?:DrawingSheet[]; assembly?:AssemblyDesign;
 /** Document version 64: requirements kept in the model (requirements.ts). */
 requirements?:Requirement[];
 /** Document version 66: building instructions, steps and LDraw part numbers (instructions.ts). */
 instructions?:BuildInstructions;
 /** Document version 69: printer profiles whose fits size the scripts' parameters (printer-fits.ts). */
 printers?:PrinterSettings }
export const isCube=(node:SolidNode)=>node.kind==='box'&&node.generator?.preset==='cube';
function linkedCubeValue(previous:readonly number[],next:readonly number[]):number{const changed=next.filter((v,i)=>Math.abs(v-previous[i])>1e-10*Math.max(1,Math.abs(v)));if(changed.some(v=>Math.abs(v-changed[0])>1e-10*Math.max(1,Math.abs(v))))throw new Error(translate('Cube edges are linked; use a Box for independent dimensions'));return changed[0]??next[0];}
export function constrainCubeTransform(node:SolidNode,next:Transform):Transform{if(!isCube(node))return next;if(!vec(next.scale,.001,1000))throw new Error(translate('Cube edges are linked; use a Box for independent dimensions'));const axis=next.scale.map((v,i)=>Math.abs(v/node.transform.scale[i]-1)).reduce((best,v,i,a)=>v>a[best]?i:best,0),scale=next.scale[axis];return {...next,scale:[scale,scale,scale]};}
export function constrainCubeEdit(node:SolidNode,next:SolidNode):SolidNode{if(!isCube(node)||node.kind!=='box'||next.kind!=='box')return next;if(!vec(next.size,.01,100000))throw new Error(translate('Cube edges are linked; use a Box for independent dimensions'));const edge=linkedCubeValue(node.size,next.size);return {...next,size:[edge,edge,edge],transform:constrainCubeTransform(node,next.transform),generator:{...node.generator!,values:{edge}}};}
export const MAX_DOCUMENT_BYTES = 16 * 1024 * 1024;
export const identityTransform = (): Transform => ({ position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] });
export function newId(): string {
  if(typeof globalThis.crypto?.randomUUID==='function'){try{return crypto.randomUUID();}catch{}}
  if(typeof globalThis.crypto?.getRandomValues!=='function')throw new Error(translate('Secure random identifiers are unavailable in this host'));
  const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}
export const createDocument = (title = translate('Untitled design')): CadDocument => ({ format: 'brickwright-cad', version: 1, units: 'mm', id: newId(), title, nodes: {}, roots: [] });
/** Fast stale-result guard, not an authenticity/signing mechanism. */
/** Fast exact numeric hash for large mesh/display coordinate arrays (cached on frozen arrays). */
const hashF64=new Float64Array(1),hashU32=new Uint32Array(hashF64.buffer);
const frozenArrayHash=new WeakMap<readonly number[],string>();
function hashNumberArray(arr:readonly number[]):string{
 const frozen=Object.isFrozen(arr);
 if(frozen){const hit=frozenArrayHash.get(arr);if(hit!==undefined)return hit;}
 let h1=0x811c9dc5^arr.length,h2=0x01000193^(arr.length>>>0);
 for(let i=0;i<arr.length;i++){
  const v=arr[i];
  hashF64[0]=v===0?0:v;
  h1=Math.imul(h1^hashU32[0],0x01000193);
  h2=Math.imul(h2^hashU32[1],0x85ebca6b);
  h1=Math.imul(h1^hashU32[1],0x01000193);
  h2=Math.imul(h2^hashU32[0],0xc2b2ae35);
 }
 const out=`#${arr.length}:${(h1>>>0).toString(16)}:${(h2>>>0).toString(16)}`;
 if(frozen)frozenArrayHash.set(arr,out);
 return out;
}
function compactNodeBuffers(shape:Record<string,unknown>,node:SolidNode){
 if(node.kind==='mesh'){
  shape.positions=hashNumberArray(node.positions);
  shape.indices=hashNumberArray(node.indices);
 }else if(node.kind==='exact-body'&&node.display){
  shape.display={...node.display,positions:hashNumberArray(node.display.positions),indices:hashNumberArray(node.display.indices)};
 }
}
/** A key of one top-level body's shape in its own coordinates: every construction it is made of, with
 * their sketches and scripts, but not where the body stands, its name, colour or material. */
function bodyShapeKeyInner(doc:CadDocument,bodyId:string,includeScale:boolean):string{
 const seen=new Set<string>(),nodes:unknown[]=[],sketches:unknown[]=[];
 let hasFormula=false;
 const visit=(id:string)=>{
  const node=doc.nodes[id];
  if(seen.has(id)||!node)return;
  seen.add(id);
  const {name,color,finish,looks,physics,provenance,generator,transform,...shape}=node as SolidNode&Record<string,unknown>;
  if((node.kind==='exact-feature'||node.kind==='surface'||node.kind==='loft'||node.kind==='code')&&node.display)(shape as Record<string,unknown>).display=node.display.sourceKey;
  else compactNodeBuffers(shape,node);
  nodes.push([shape,id===bodyId?(includeScale?transform.scale:null):transform]);
  if(node.kind==='pattern'&&patternExpressions(node.pattern).length)hasFormula=true;
  if(node.kind==='exact-feature'&&exactFeatureExpressions(node).length)hasFormula=true;
  if((node.kind==='mirror'||node.kind==='split')&&typeof node.offset==='string')hasFormula=true;
  if(node.kind==='rib'&&(typeof node.thickness==='string'||typeof node.draft==='string'))hasFormula=true;
  for(const sketchId of nodeSketchIds(node)){
   const sk=doc.sketches?.[sketchId];if(!sk)continue;
   sketches.push(sk.plane,sk.profile,isDatumPlane(sk.plane)?doc.datumPlanes?.[sk.plane.datum]:null);
   // The sketch frame is stored relative to its own body. A pattern or face-sketch revolution needs
   // the current frame in its construction coordinates, including when that other body has moved.
   if((node.kind==='pattern'||node.kind==='revolution')&&isFacePlane(sk.plane)&&sk.plane.frame)sketches.push(worldFaceFrame(doc,sk.plane.frame,node.id));
  }
  for(const input of modelInputs(node))visit(input);
 };
 visit(bodyId);
 // Sketch and feature values may be formulas of parameters.
 return shortHash(JSON.stringify([nodes,sketches,sketches.length||hasFormula?doc.parametric:null]));
}
export function bodyShapeKey(doc:CadDocument,bodyId:string):string{return bodyShapeKeyInner(doc,bodyId,true);}
/** Like `bodyShapeKey`, but independent of the root body's own `transform.scale` (for unscaled mesh caching). */
export function bodyLocalShapeKey(doc:CadDocument,bodyId:string):string{return bodyShapeKeyInner(doc,bodyId,false);}
const frozenDocGeometryKey=new WeakMap<CadDocument,string>();
export function documentGeometryKey(doc: CadDocument): string {
  const frozen=Object.isFrozen(doc);
  if(frozen){const hit=frozenDocGeometryKey.get(doc);if(hit!==undefined)return hit;}
  const parts:unknown[]=[doc.id,doc.roots,doc.sketches,doc.parametric,Object.entries(doc.nodes).map(([id,n])=>{const {physics,...geometry}=n as SolidNode&Record<string,unknown>;if(doc.version>=5)delete geometry.provenance;compactNodeBuffers(geometry,n);return [id,geometry];})];
  if(doc.datumPlanes&&Object.keys(doc.datumPlanes).length)parts.push({datumPlanes:doc.datumPlanes});
  // Suppressed bodies are not built; documents without suppression keep their key unchanged.
  if(doc.assembly?.suppressed?.length)parts.push({suppressed:doc.assembly.suppressed});
  const source=JSON.stringify(parts);
  const sig=geometrySignature(source);
  if(frozen)frozenDocGeometryKey.set(doc,sig);
  return sig;
}
const validatedMeshPositions=new WeakSet<readonly number[]>();
const validatedMeshIndices=new WeakMap<readonly number[],number>();
function fail(message: string): never { throw new Error(translate`Invalid CAD project: ${message}`); }
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v: unknown, min = -1e6, max = 1e6): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const text = (v: unknown, limit = 160): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= limit && !/[\u0000-\u001f]/.test(v);
const idOk = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(v) && !['constructor', 'prototype', '__proto__'].includes(v);
const vec = (v: unknown, min = -1e6, max = 1e6): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(x => num(x, min, max));

/** Validate before replacing any live state. Unknown versions are refused, never downgraded. */
export function checkDocument(value: unknown): CadDocument {
  if (!record(value) || value.format !== 'brickwright-cad' || !isDocumentVersion(value.version) || value.units !== 'mm') fail(translate('unsupported format, version or units'));
  if (!idOk(value.id) || !text(value.title) || !record(value.nodes) || !Array.isArray(value.roots)) fail(translate('missing document identity, nodes or roots'));
  const nodes = value.nodes as Record<string, unknown>;
  const entries = Object.entries(nodes);
  if (entries.length > 2000 || value.roots.length > 2000) fail(translate('too many objects (maximum 2000)'));
  for (const [id, raw] of entries) {
    if (!idOk(id) || !record(raw) || raw.id !== id || !text(raw.name) || typeof raw.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(raw.color)) fail(translate`bad node ${id}`);
    if(!checkBodyLooks(raw,value.version as number))fail(translate`bad finish or face colours on ${id} (requires document version 103 and a solid body)`);
    if(raw.surface!==undefined&&((value.version as number)<30||raw.kind!=='mesh'||raw.surface!==true||raw.reference!==true))fail(translate('Surface meshes require a reference body and document version 30'));
    if(raw.role!==undefined&&((value.version as number)<7||!['solid','hole'].includes(String(raw.role))||raw.reference===true))fail(translate('Invalid solid/hole role'));
    if(raw.suppressed!==undefined&&((value.version as number)<FEATURE_TIMELINE_DOCUMENT_VERSION||raw.suppressed!==true||!['mirror','pattern','split','rib','exact-feature'].includes(String(raw.kind))))fail(translate('Feature step suppression requires document version 84 on a wrapper feature'));
    if(raw.useHoleRoles!==undefined&&((value.version as number)<7||raw.kind!=='boolean'||raw.operation!=='union'||raw.useHoleRoles!==true))fail(translate('Invalid solid/hole combination'));
    const t = raw.transform;
    if(raw.generator!==undefined){if(value.version===1)fail(translate('shape recipes require version 2 or later'));checkGenerator(raw.generator);}
    if (!record(t) || !vec(t.position) || !vec(t.rotation, -360000, 360000) || !vec(t.scale, 0.001, 1000)) fail(translate`bad transform on ${id}`);
    if((raw.generator as GeneratorRecipe|undefined)?.preset==='cube'){const size=raw.size as Vec3,edge=(raw.generator as GeneratorRecipe).values.edge;if(raw.kind!=='box'||!vec(size,.01,100000)||size.some(v=>v!==edge)||(t.scale as Vec3).some(v=>v!==(t.scale as Vec3)[0]))fail(translate('Cube edges are linked; use a Box for independent dimensions'));}
    switch (raw.kind) {
      case 'box': if (!vec(raw.size, 0.01, 100000)) fail(translate`bad box dimensions on ${id}`); break;
      case 'cylinder':
        if (!num(raw.radius, 0.01, 50000) || !num(raw.height, 0.01, 100000) || !Number.isInteger(raw.segments) || !num(raw.segments, 12, 256)) fail(translate`bad cylinder on ${id}`); break;
      case 'sphere':
        if (!num(raw.radius, 0.01, 50000) || !Number.isInteger(raw.segments) || !num(raw.segments, 12, 256)) fail(translate`bad sphere on ${id}`); break;
      case 'code': if((value.version as number)<4)fail(translate('code objects require version 4'));if(raw.sweep!==undefined&&((value.version as number)<SPACE_CURVE_DOCUMENT_VERSION||!checkSweepShape(raw.sweep,sketch=>idOk(sketch)&&record(value.sketches)&&Object.hasOwn(value.sketches,sketch))))fail(translate`bad sweep on ${id} (requires document version 98, an existing path and its sizes)`);if((raw.program as CodeProgram|undefined)?.version===2&&(value.version as number)<42)fail(translate('CAD Script revision 2 (ruled lofts) requires document version 42'));{const compiled=compileCode(raw.program as CodeProgram);if(compiled.usesSmoothLoft&&(value.version as number)<43)fail(translate('CAD Script smoothLoft requires document version 43'));if(compiled.usesLoftPairing&&(value.version as number)<46)fail(translate('CAD Script loft pairing requires document version 46'));if(compiled.usesSweep&&(value.version as number)<SWEEP_DOCUMENT_VERSION)fail(translate('CAD Script sweep requires document version 88'));if(compiled.usesRib&&(value.version as number)<RIB_DOCUMENT_VERSION)fail(translate('CAD Script rib requires document version 91'));if(compiled.usesHelix&&(value.version as number)<HELIX_DOCUMENT_VERSION)fail(translate('CAD Script thread and coil require document version 90'));if(compiled.usesThreadAngle&&(value.version as number)<PRINTABLE_THREAD_DOCUMENT_VERSION)fail(translate('CAD Script thread angle requires document version 111'));if((compiled.usesProfileLet||compiled.usesTeardrop2d)&&(value.version as number)<PROFILE_LET_AND_TEARDROP_DOCUMENT_VERSION)fail(translate('CAD Script named 2D profiles and teardrop2d require document version 112'));if(compiled.usesShapes2d&&(value.version as number)<CAD_SCRIPT_2D_SHAPES_DOCUMENT_VERSION)fail(translate('CAD Script slot2d, roundedRectangle2d and regularPolygon2d require document version 121'));if(compiled.usesPatterns&&(value.version as number)<CAD_SCRIPT_PATTERNS_DOCUMENT_VERSION)fail(translate('CAD Script polarRepeat, polarRepeat2d, repeat2d and mirror2d require document version 122'));if(compiled.usesPath&&(value.version as number)<PATH_PROFILE_DOCUMENT_VERSION)fail(translate('CAD Script path2d requires document version 89'));if(Object.keys(compiled.fits).length&&(value.version as number)<PRINTER_FITS_DOCUMENT_VERSION)fail(translate('A CAD Script parameter that names a printer fit requires document version 69'));if(Object.values(compiled.fits).some(needsThreadFitVersion)&&(value.version as number)<PRINTABLE_THREAD_DOCUMENT_VERSION)fail(translate('The thread clearance fit needs document version 111'));if((compiled.usesExactPostOp||raw.display!==undefined)&&(value.version as number)<DATUM_AND_CODE_POSTOP_DOCUMENT_VERSION)fail(translate('CAD Script exact post-operations (fillet, chamfer, shell) require document version 83'));if(raw.display!==undefined&&!checkCodeDisplay(raw.display))fail(translate`bad exact display mesh on ${id}`);}break;
      case 'extrusion': case 'revolution': break; // Full versioned feature validation follows graph validation.
      case 'pattern':
        if((value.version as number)<14||!idOk(raw.source)||!Object.hasOwn(nodes,raw.source))fail(translate`bad pattern source on ${id}`);
        if(record(raw.pattern)&&hasPatternGrid(raw.pattern)&&(value.version as number)<GRID_PATTERN_DOCUMENT_VERSION)fail(translate('Grid patterns require document version 115'));
        if(record(raw.pattern)&&raw.pattern.mode==='points'&&((value.version as number)<POINT_PATTERN_DOCUMENT_VERSION||!idOk(raw.pattern.sketch)||!record(value.sketches)||!Object.hasOwn(value.sketches,raw.pattern.sketch)))fail(translate`bad pattern points on ${id} (requires document version 116 and an existing sketch)`);
        if(record(raw.pattern)&&raw.pattern.mode==='path'&&((value.version as number)<PATH_PATTERN_DOCUMENT_VERSION||!idOk(raw.pattern.path)||!record(value.sketches)||!Object.hasOwn(value.sketches,raw.pattern.path)))fail(translate`bad pattern line on ${id} (requires document version 110 and an existing line)`);
        break;
      case 'exact-feature':
        if(!checkExactFeatureShape(raw,value.version as number,source=>idOk(source)&&Object.hasOwn(nodes,source)))fail(translate`bad exact feature on ${id} (requires document version 41, an existing source and a bounded display mesh)`);
        break;
      case 'hole':
        if(!checkHoleShape(raw,value.version as number))fail(translate`bad standard hole on ${id} (requires document version 47, the hole role and consistent bore, seat and depth)`);
        break;
      case 'rib':
        if(!checkRibShape(raw,value.version as number,source=>idOk(source)&&Object.hasOwn(nodes,source),sketch=>idOk(sketch)&&record(value.sketches)&&Object.hasOwn(value.sketches,sketch)))fail(translate`bad rib on ${id} (requires document version 91, an existing source body, a sketch, a side and a thickness)`);
        break;
      case 'loft':
        if(!checkLoftShape(raw,value.version as number,sketch=>idOk(sketch)&&record(value.sketches)&&Object.hasOwn(value.sketches,sketch),node=>idOk(node)&&Object.hasOwn(nodes,node)))fail(translate`bad loft on ${id} (requires document version 94, two to 32 existing sketches, and a bounded display mesh)`);
        break;
      case 'split':
        if(!checkSplitShape(raw,value.version as number,source=>idOk(source)&&Object.hasOwn(nodes,source)))fail(translate`bad split on ${id} (requires document version 49, an existing source body, a non-zero plane normal and a side)`);
        break;
      case 'surface':
        if(!checkSurfaceShape(raw,value.version as number))fail(translate`bad surface on ${id} (requires document version 63, a reference body, a grid, a cloud or curves, and a bounded display mesh)`);
        break;
      case 'exact-body':
        if(!checkExactBodyShape(raw,value.version as number))fail(translate`bad exact body on ${id} (requires document version 45, the B-rep as STEP text of at most 8 MiB, its measures and a bounded display mesh)`);
        break;
      case 'instance':
        if(!checkInstanceShape(raw,value.version as number,source=>idOk(source)&&Object.hasOwn(nodes,source)))fail(translate`bad linked instance on ${id} (requires document version 51 and an existing source body)`);
        break;
      case 'mirror':
        if((value.version as number)<13||!idOk(raw.source)||!Object.hasOwn(nodes,raw.source))fail(translate`bad mirror source on ${id}`);
        break;
      case 'boolean':
        if (!['union', 'subtract', 'intersect'].includes(String(raw.operation)) || !Array.isArray(raw.inputs) || raw.inputs.length < 2 || raw.inputs.length > 100 || new Set(raw.inputs).size !== raw.inputs.length || !raw.inputs.every(x => idOk(x) && Object.hasOwn(nodes, x))) fail(translate`bad boolean inputs on ${id}`); break;
      case 'mesh': {
        const pos=raw.positions,idx=raw.indices;
        if(!Array.isArray(pos)||pos.length<9||pos.length>750000||pos.length%3)fail(translate`bad mesh on ${id}`);
        if(!validatedMeshPositions.has(pos)){
          for(let i=0;i<pos.length;i++){const x=pos[i];if(typeof x!=='number'||!Number.isFinite(x)||x<-1e6||x>1e6)fail(translate`bad mesh on ${id}`);}
          if(Object.isFrozen(pos))validatedMeshPositions.add(pos);
        }
        const vertCount=pos.length/3,minIdx=raw.surface===true?3:12;
        if(!Array.isArray(idx)||idx.length<minIdx||idx.length>1500000||idx.length%3)fail(translate`bad mesh on ${id}`);
        const maxValidated=validatedMeshIndices.get(idx);
        if(maxValidated===undefined||maxValidated>=vertCount){
          if(!idx.every(x=>Number.isInteger(x)&&num(x,0,vertCount-1)))fail(translate`bad mesh on ${id}`);
          if(Object.isFrozen(idx)){let mx=0;for(let i=0;i<idx.length;i++)if(idx[i]>mx)mx=idx[i];validatedMeshIndices.set(idx,mx);}
        }
        break;
      }
      default: fail(translate`unsupported shape on ${id}`);
    }
  }
  if (new Set(value.roots).size !== value.roots.length || !value.roots.every(x => idOk(x) && Object.hasOwn(nodes, x))) fail(translate('bad root list'));
  const seen = new Set<string>(); const visiting = new Set<string>(); const heights = new Map<string, number>();
  const visit = (id: string, depth: number): number => {
    if (depth > 100) fail(translate('operation tree is too deep'));
    if (visiting.has(id)) fail(translate('cyclic operation tree'));
    if (seen.has(id)) { if (depth + heights.get(id)! > 100) fail(translate('operation tree is too deep')); return heights.get(id)!; }
    visiting.add(id);
    const node = nodes[id] as SolidNode;
    const height: number = Math.max(0,...constructionInputs(node).map(input=>1+visit(input,depth+1)));
    if (height > 100) fail(translate('operation tree is too deep'));
    visiting.delete(id); seen.add(id); heights.set(id, height); return height;
  };
  // Check all nodes, including malformed unreachable graphs, before normalizing.
  entries.forEach(([id]) => visit(id, 0));
  const reachable = new Set<string>();
  const mark = (id: string) => { if (reachable.has(id)) return; reachable.add(id); const n = nodes[id] as SolidNode; constructionInputs(n).forEach(mark); };
  (value.roots as string[]).forEach(mark);
  if (reachable.size !== entries.length) fail(translate('orphaned nodes'));
  checkInstances(value as unknown as CadDocument);
  checkModelProvenance(value as unknown as CadDocument);
  checkPhysics(value as unknown as CadDocument);
  checkSimulation(value as unknown as CadDocument);
  checkParametricDesign(value as unknown as CadDocument);
  checkFeatures(value as unknown as CadDocument);
  for(const node of Object.values(nodes) as SolidNode[])if(node.kind==='split')evaluateSplit(node,value as unknown as CadDocument);else if(node.kind==='rib')evaluateRib(node,value as unknown as CadDocument);else if(node.kind==='loft')evaluateLoft(node,value as unknown as CadDocument);
  checkDrawingSheets(value as unknown as CadDocument);
  // Faces named after what made them (version 59): an older reader would take such a name for a damaged one.
  if((value.version as number)<FACE_PROVENANCE_DOCUMENT_VERSION&&documentUsesFaceProvenance(value as unknown as CadDocument))fail('this kind of face name requires document version 59');
  if((value.version as number)<EXACT_DRAFT_DOCUMENT_VERSION&&documentUsesFeatureFaces(value as unknown as CadDocument))fail('a face made by an exact feature can be named since document version 60');
  checkAssembly(value as unknown as CadDocument);
  checkRequirements(value as unknown as CadDocument);
  checkInstructions(value as unknown as CadDocument);
  checkPrinterSettings(value as unknown as CadDocument);
  checkModelSource(value as unknown as CadDocument);
  return value as unknown as CadDocument;
}
export function validateDocument(value: unknown): CadDocument {
  return structuredClone(checkDocument(value));
}
export function parseDocument(source: string): CadDocument {
  if (new TextEncoder().encode(source).length > MAX_DOCUMENT_BYTES) fail(translate('file exceeds 16 MiB'));
  return validateDocument(JSON.parse(source));
}
/** Exact-feature display buffers are written on one line each. Indenting them would put every
 * coordinate on its own line (a filleted box grew to ~317 KB). Only these buffers are compacted,
 * so documents without exact features serialize byte for byte as before, which keeps
 * hash-verified projects, library outputs and attribution hashes stable. */
function compactExactDisplays(document: CadDocument): Map<unknown, string> {
  const buffers = new Map<unknown, string>();
  for (const node of Object.values(document.nodes) as {kind?: string; display?: {positions?: unknown; indices?: unknown; openEdges?: unknown; seams?: unknown}; rows?: unknown; points?: unknown}[]) {
    // A surface's points, one line each (version 62).
    if (node.kind === 'surface') for (const array of [node.points, ...(Array.isArray(node.rows) ? node.rows : [])])
      if (Array.isArray(array)) buffers.set(array, `\u0000exact-display:${buffers.size}\u0000`);
    if ((node.kind !== 'exact-feature' && node.kind !== 'exact-body' && node.kind !== 'surface' && node.kind !== 'loft') || !node.display) continue;
    for (const array of [node.display.positions, node.display.indices, ...('openEdges' in node.display && Array.isArray(node.display.openEdges) ? node.display.openEdges : []), ...('seams' in node.display && Array.isArray(node.display.seams) ? node.display.seams : [])])
      if (Array.isArray(array)) buffers.set(array, `\u0000exact-display:${buffers.size}\u0000`);
  }
  return buffers;
}
export function serializeDocument(document: CadDocument): string {
  const valid = checkDocument(document), buffers = compactExactDisplays(valid);
  let result = JSON.stringify(valid, buffers.size ? (_key, value) => buffers.get(value) ?? value : undefined, 2);
  // One pass over the text for every buffer (a replace per buffer rescanned the whole text each
  // time: 116 scans of a 5 MB document for a 58-body STEP import). Same output.
  if (buffers.size) {
    const byToken = new Map([...buffers].map(([array, token]) => [JSON.stringify(token), array]));
    result = result.replace(/"\\u0000exact-display:\d+\\u0000"/g, token => byToken.has(token) ? JSON.stringify(byToken.get(token)) : token);
  }
  if (new TextEncoder().encode(result).length > MAX_DOCUMENT_BYTES) fail(translate('file exceeds 16 MiB'));
  return result;
}
export function freezeDocument(document: CadDocument): CadDocument {
  const freeze = (v: unknown) => {
    if (!v || typeof v !== 'object' || Object.isFrozen(v)) return;
    Object.freeze(v);
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) { const el = v[i]; if (el && typeof el === 'object') freeze(el); }
    } else {
      for (const value of Object.values(v)) if (value && typeof value === 'object') freeze(value);
    }
  };
  freeze(document); return document;
}
export function pruneDocument(doc: CadDocument) {
  const keep = new Set<string>();
  const walk = (id: string) => { if (keep.has(id)) return; keep.add(id); const n = doc.nodes[id]; constructionInputs(n).forEach(walk); };
  doc.roots.forEach(walk);
  Object.keys(doc.nodes).forEach(id => { if (!keep.has(id)) delete doc.nodes[id]; });
  pruneModelProvenance(doc);
  if(doc.version>=8&&doc.tracers)doc.tracers=doc.tracers.filter(trace=>doc.roots.includes(trace.bodyId)&&!doc.nodes[trace.bodyId].reference&&doc.nodes[trace.bodyId].role!=='hole');
  if(doc.version>=80&&doc.simulation?.collisionExclusions){
    const validBody=(id:string)=>doc.roots.includes(id)&&!doc.nodes[id].reference&&doc.nodes[id].role!=='hole';
    const next=doc.simulation.collisionExclusions.filter(([a,b])=>a!==b&&validBody(a)&&validBody(b));
    if(next.length)doc.simulation={...doc.simulation,collisionExclusions:next};
    else {const {collisionExclusions:_c,...rest}=doc.simulation;doc.simulation=rest;}
  }
  if(doc.parametric)doc.parametric.bindings=doc.parametric.bindings.filter(binding=>keep.has(binding.nodeId));
  pruneAssemblyReferences(doc);
  pruneRequirements(doc);
}
/** Drops assembly references to bodies that are no longer top-level, and drawing sheets'
 * exploded views that no longer exist. Replaces (never mutates) the assembly block. */
export function pruneAssemblyReferences(doc:CadDocument){
  followAssemblyConnectors(doc);
  if(doc.assembly){const next=prunedAssembly(doc);if(next){if(!sameAssembly(next,doc.assembly))doc.assembly=next;}else delete doc.assembly;}
  if(doc.drawings?.some(sheet=>sheet.explode&&!doc.assembly?.views?.some(view=>view.id===sheet.explode!.view)))
    doc.drawings=doc.drawings.map(sheet=>sheet.explode&&!doc.assembly?.views?.some(view=>view.id===sheet.explode!.view)?(({explode:_e,...rest})=>rest)(sheet):sheet);
  pruneInstructions(doc);
}
