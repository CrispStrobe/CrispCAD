// SPDX-License-Identifier: BSD-3-Clause
/**
 * Exact fillet, chamfer and shell (document version 41), draft (version 60) and sheet metal (version 61,
 * sheet-metal.ts) and the surface operations thicken, join and split (version 63, surfaces.ts).
 *
 * The node stores the design intent (operation, size, selectors) and, as a cache, the exact
 * kernel's tessellation of the result (`display`). Manifold-only hosts display, simulate and
 * print that mesh without the kernel, but only while `display.sourceKey` equals
 * `exactFeatureKey` of the current model; otherwise evaluation fails with `stale-exact` and a
 * host that has the exact kernel recomputes it. STEP export and exact measures never use the
 * mesh: they rebuild the operation on the exact source.
 *
 * Selectors follow the kernel interface: every edge, or the edges of one planar face chosen by
 * its outward normal; shell faces are removed by outward normal. Since document version 44 a
 * fillet or chamfer may also name individual edges by stable references (exact-edge-references.ts).
 * Since version 60 a face may be chosen by its stable name too, a chamfer may have two different
 * legs, and a shell may grow outward or stay closed.
 */
import {t} from './i18n.js';
import {geometrySignature} from './hash.js';
import {sketchPath,sketchPlaneFrame} from './loft-sweep.js';
import {loftKey,nodeSketchIds} from './loft-feature.js';
import {bodyUsesSketch,followBody,sketchHome} from './followed-bodies.js';
import {otherBodies} from './sketch-made.js';
import type {MeetingCurve} from './space-curve.js';
import {compileCode} from './code.js';
import type {CodeProgram} from './code.js';
import {exactBodyKey} from './exact-body.js';
import {evaluateDatumPlane,evaluatePattern,featureValue,FeatureEvaluationError,isDatumPlane,isFacePlane} from './features.js';
import type {FeatureScalar,PlanarSketch} from './features.js';
import {evaluateParameters} from './parameters.js';
import type {CadDocument,SolidNode,Vec3} from './document.js';
import {EDGE_GROUP_DOCUMENT_VERSION,needsEdgeGroupVersion} from './edge-group-rule.js';
import {EXACT_EDGE_REFERENCE_DOCUMENT_VERSION,checkEdgeReferences,isEdgeReferences,isExactFaceName,mapEdgeReferenceIds,mapFaceNameIds} from './exact-edge-references.js';
import type {ExactEdgeReferences} from './exact-edge-references.js';
import {FACE_SKETCH_DOCUMENT_VERSION,facePathBody,ownPlacement,placementAfter,placementBack,relativeBodyPlacement,upToFaceBody,worldFaceFrame} from './face-sketch.js';
import {CURVED_SKETCH_DOCUMENT_VERSION,FACE_BOUNDARY_PULL_DOCUMENT_VERSION,UP_TO_FACE_DOCUMENT_VERSION} from './document-version.js';
import {CORNER_RELIEF_DOCUMENT_VERSION,HEM_DOCUMENT_VERSION,PARTIAL_FLANGE_DOCUMENT_VERSION,needsCornerReliefVersion,needsHemVersion,needsPartialFlangeVersion,SHEET_METAL_DOCUMENT_VERSION,SHEET_METAL_OPERATIONS,SHEET_METAL_SETTING_KEYS,evaluateSheetMetal,isSheetMetalOperation,mapSheetMetalScalars,needsSheetMetalVersion,sheetMetalExpressions} from './sheet-metal.js';
import type {EvaluatedSheetMetal,SheetMetalSettings} from './sheet-metal.js';
import {FACE_SKETCH_OPERATIONS,FACE_SKETCH_SETTING_KEYS,evaluateFaceSketchFeature,isFaceSketchOperation,needsFaceSketchVersion,needsUpToFaceVersion} from './face-sketch.js';
import type {FaceSketchSettings} from './face-sketch.js';
import {SURFACE_ADVANCED_DOCUMENT_VERSION,SURFACE_DOCUMENT_VERSION,SURFACE_NETWORK_EXTEND_DOCUMENT_VERSION,SURFACE_OPERATIONS,SURFACE_SETTING_KEYS,checkSheetDisplay,surfaceKey,evaluateSurfaceFeature,isSurfaceOperation,needsAdvancedSurfaceVersion,needsSurfaceNetworkExtendVersion,needsSurfaceVersion} from './surfaces.js';
import type {EvaluatedSurfaceFeature,SheetDisplayFields,SurfaceFeatureSettings} from './surfaces.js';
import {DIRECT_FACE_DOCUMENT_VERSION,DOME_SPLIT_DOCUMENT_VERSION,REPLACE_FACE_DOCUMENT_VERSION,MOVE_FACES_DOCUMENT_VERSION,OFFSET_FACE_DOCUMENT_VERSION,VARIABLE_FILLET_DOCUMENT_VERSION} from './document-version.js';

/** The first document version that may contain `exact-feature` nodes. */
export const EXACT_FEATURE_DOCUMENT_VERSION=41;
/** The first document version with drafts, faces chosen by name, chamfers with two legs and outward or closed shells. */
export const EXACT_DRAFT_DOCUMENT_VERSION=60;
export const EXACT_FEATURE_OPERATIONS=['fillet','chamfer','shell','draft','remove-faces','remove-fillets','offset-faces','offset-pull','move-faces','replace-faces','dome-faces','split-faces',...SHEET_METAL_OPERATIONS,...FACE_SKETCH_OPERATIONS,...SURFACE_OPERATIONS] as const;
export type ExactFeatureOperation=typeof EXACT_FEATURE_OPERATIONS[number];
/** The planar face whose outward normal is `faceNormal`; with `outermost`, the matching face
 * furthest along the normal (otherwise exactly one face must match). Normals are in the
 * feature's local frame, the frame its source is placed in. */
export interface ExactFaceSelector {faceNormal:Vec3;outermost?:true}
/** A face by its stable name (exact-edge-references.ts), with every piece a later cut made of it (version 60). */
export interface ExactFaceReference {face:string}
export type ExactFaceChoice=ExactFaceSelector|ExactFaceReference;
/** What drafted faces turn about (version 60): the plane of a planar face of the source, the part getting
 * narrower away from that face for a positive angle; or a plane, narrower along its normal. Both in the
 * feature's local frame. */
export type ExactNeutralPlane=ExactFaceReference|ExactFaceSelector|{origin:Vec3;normal:Vec3};
/** Every edge, the edges of one planar face, or chosen edges by stable reference (version 44). */
export type ExactEdgeSelector='all'|ExactFaceSelector|ExactEdgeReferences;
/** Exact kernel tessellation of the result, valid only for the model it was computed from. */
/** Sheets (version 63) add `sheet`, the open edges and a fit (surfaces.ts). */
/** `seams` (version 109): where a face was split the surface has no crease, so its seams are listed as polylines [x, y, z, …]. */
export interface ExactFeatureDisplay extends SheetDisplayFields {sourceKey:string;positions:number[];indices:number[];seams?:number[][]}
export interface FaceTurn {axis:Vec3;angle:FeatureScalar;through?:Vec3}
export interface ExactFeature extends SheetMetalSettings,FaceSketchSettings,SurfaceFeatureSettings {
 kind:'exact-feature';
 featureVersion:1;
 source:string;
 /** Join: the further sheets sewn to `source`; split: the sheet that cuts it (version 63). Inputs, like `source`. */
 others?:string[];
 operation:ExactFeatureOperation;
 /** Fillet radius, chamfer distance or shell wall thickness (mm), or draft angle (degrees, not 0). Sheet metal: see
  * SheetMetalSettings. Offset and pull: signed height above the selected face (negative cuts). */
 size:FeatureScalar;
 /** Fillet only (version 85): end radius (mm) when the fillet tapers linearly from `size` to `endSize` along each selected edge. */
 endSize?:FeatureScalar;
 /** Fillet, chamfer, and the edges of a flange. */
 edges?:ExactEdgeSelector;
 /** Shell only: the faces removed (open) by the shell. */
 openFaces?:ExactFaceChoice[];
 /** Shell only (version 60): the walls grow outward, the source stays as the cavity. `openFaces` may be empty
  * since version 60: a closed shell with a cavity inside. */
 direction?:'outward';
 /** Shell only (version 60): how the new side of the walls turns at edges that grow apart. Default: the kernel's choice. */
 corners?:'round'|'sharp';
 /** Chamfer only (version 60): the other leg, as a length or as the angle (degrees) between the bevel and the
  * `measuredOn` faces, on which `size` is measured. Every edge lies on one of them.
  * Offset and pull: signed offset of the outer boundary (positive outward). */
 distance2?:FeatureScalar;
 angle?:FeatureScalar;
 measuredOn?:ExactFaceChoice[];
 /** Faces to tilt, move, replace, split or pull, depending on the operation. */
 faces?:ExactFaceChoice[];
 neutral?:ExactNeutralPlane;
 /** Move faces only (version 106): how far along X, Y and Z of the feature's local frame, and a turn about an axis, through
  * the middle of what is moved unless a point is given. `size` is 0. */
 shift?:[FeatureScalar,FeatureScalar,FeatureScalar];
 turn?:FaceTurn;
 /** Absent until a host with the exact kernel has computed it. */
 display?:ExactFeatureDisplay;
}
/** What makes up an exact feature besides its source: copied, compared and replaced as a whole. */
export const EXACT_FEATURE_SETTING_KEYS=['operation','size','endSize','edges','openFaces','direction','corners','distance2','angle','measuredOn','faces','neutral','shift','turn',...SHEET_METAL_SETTING_KEYS,...FACE_SKETCH_SETTING_KEYS,...SURFACE_SETTING_KEYS] as const;
export type ExactFeatureSettings=Pick<ExactFeature,typeof EXACT_FEATURE_SETTING_KEYS[number]>;
/** Same bounds as imported `mesh` nodes. */
export const MAX_EXACT_DISPLAY_POSITIONS=750000;
export const MAX_EXACT_DISPLAY_INDICES=1500000;
export const MAX_EXACT_OPEN_FACES=6;
/** At most this many faces in one draft, or reference faces of one chamfer. */
export const MAX_EXACT_FEATURE_FACES=64;
/** Tessellation used for display meshes: chordal tolerance (mm) and normal deviation (degrees). */
export const EXACT_DISPLAY_TOLERANCE={tolerance:.01,angleDeg:10} as const;
export const STALE_EXACT_CODE='stale-exact';

const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const finite=(v:unknown,limit=1e6):v is number=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=limit;
const sourceKeyPattern=/^\d{1,8}:\d{1,10}:\d{1,10}$/;

function checkFaceSelector(value:unknown):ExactFaceSelector{
 if(!record(value)||Object.keys(value).some(key=>key!=='faceNormal'&&key!=='outermost')||!Array.isArray(value.faceNormal)||value.faceNormal.length!==3||!value.faceNormal.every(v=>finite(v))
  ||Math.hypot(...(value.faceNormal as number[]))<1e-9||value.outermost!==undefined&&value.outermost!==true)
  throw new Error(t('Choose a face by a non-zero outward normal X,Y,Z.'));
 const n=value.faceNormal as number[],length=Math.hypot(...n);
 return {faceNormal:n.map(v=>v/length) as Vec3,...(value.outermost?{outermost:true as const}:{})};
}

const isFaceReference=(value:unknown):value is ExactFaceReference=>record(value)&&Object.hasOwn(value,'face');
function checkFaceChoice(value:unknown):ExactFaceChoice{
 if(!isFaceReference(value))return checkFaceSelector(value);
 if(Object.keys(value).length!==1||!isExactFaceName(value.face))throw new Error(t('Choose a face by its outward normal or by its name.'));
 return {face:value.face};
}
const choiceKey=(face:ExactFaceChoice)=>isFaceReference(face)?face.face:face.faceNormal.map(v=>v.toFixed(9)).join(',');
function checkFaceChoices(value:unknown,limit:number,message:()=>string):ExactFaceChoice[]{
 if(!Array.isArray(value)||!value.length||value.length>limit)throw new Error(message());
 const faces=value.map(checkFaceChoice);
 if(new Set(faces.map(choiceKey)).size!==faces.length)throw new Error(t('Each face may be selected once.'));
 return faces;
}
function checkNeutralPlane(value:unknown):ExactNeutralPlane{
 if(!record(value)||!Object.hasOwn(value,'origin'))return checkFaceChoice(value);
 const point=(v:unknown):v is Vec3=>Array.isArray(v)&&v.length===3&&v.every(c=>finite(c));
 if(Object.keys(value).some(key=>key!=='origin'&&key!=='normal')||!point(value.origin)||!point(value.normal)||Math.hypot(...value.normal)<1e-9)throw new Error(t('Give the plane that keeps its size as a face, or as a point and a non-zero normal.'));
 const length=Math.hypot(...value.normal);
 return {origin:[...value.origin],normal:value.normal.map(v=>v/length) as Vec3};
}
/** Whether a feature holds what only document version 60 or later can. */
export const needsExactDraftVersion=(feature:Partial<ExactFeatureSettings>):boolean=>feature.operation==='draft'||needsSheetMetalVersion(feature)||needsFaceSketchVersion(feature)||needsSurfaceVersion(feature)||
 (['direction','corners','distance2','angle','measuredOn','faces','neutral'] as const).some(key=>feature[key]!==undefined)||
 Array.isArray(feature.openFaces)&&(!feature.openFaces.length||feature.openFaces.some(isFaceReference));
/** Whether a feature uses variable-radius fillets (document version 85). */
export const needsVariableFilletVersion=(feature:Partial<ExactFeatureSettings>):boolean=>feature.endSize!==undefined;
/** Whether a feature uses direct face defeature operations (document version 86). */
export const needsDirectFaceVersion=(feature:Partial<ExactFeatureSettings>):boolean=>feature.operation==='remove-faces'||feature.operation==='remove-fillets';
/** Whether a feature uses direct face push-pull / offset (document version 87). */
export const needsOffsetFaceVersion=(feature:Partial<ExactFeatureSettings>):boolean=>feature.operation==='offset-faces';
/** Whether a feature moves and turns faces (document version 106). */
export const needsMoveFacesVersion=(feature:Partial<ExactFeatureSettings>):boolean=>feature.operation==='move-faces'||feature.shift!==undefined||feature.turn!==undefined;
/** Operations of document version 109. */
export const isDomeOrSplit=(operation:unknown):boolean=>operation==='dome-faces'||operation==='split-faces'||operation==='mark';
/** The formulas of a feature's numbers. */
export const exactFeatureExpressions=(node:ExactFeatureSettings):string[]=>[...[node.size,node.endSize,node.distance2,node.angle,...(node.shift??[]),node.turn?.angle].filter((v):v is string=>typeof v==='string'),...sheetMetalExpressions(node)];
/** A feature's settings with its formulas rewritten (paste under other parameter names). */
export const mapExactFeatureExpressions=<T extends ExactFeatureSettings>(node:T,rewrite:(expression:string)=>string):T=>({...mapSheetMetalScalars(node,value=>typeof value==='string'?rewrite(value):value),...Object.fromEntries((['size','endSize','distance2','angle'] as const).filter(key=>typeof node[key]==='string').map(key=>[key,rewrite(node[key] as string)])),
 ...(node.shift?{shift:node.shift.map(value=>typeof value==='string'?rewrite(value):value)}:{}),...(typeof node.turn?.angle==='string'?{turn:{...node.turn,angle:rewrite(node.turn.angle)}}:{})});
/** A feature's edges and faces with the node ids in their names rewritten (copy, paste, regenerate). */
export function mapExactFeatureIds<T extends Partial<ExactFeatureSettings>>(node:T,map:(id:string)=>string|undefined):T{
 const face=<F extends ExactNeutralPlane>(choice:F):F=>isFaceReference(choice)?{face:mapFaceNameIds(choice.face,map)} as F:choice,out={...node};
 if(isEdgeReferences(node.edges))out.edges=mapEdgeReferenceIds(node.edges,map);
 for(const key of ['openFaces','measuredOn','faces'] as const)if(node[key])out[key]=node[key]!.map(face);
 if(node.neutral)out.neutral=face(node.neutral);
 if(node.upTo)out.upTo=face(node.upTo);
 if(node.on)out.on=face(node.on);
 const others=(node as {others?:string[]}).others;
 if(others)(out as {others?:string[]}).others=others.map(id=>map(id)??id);
 return out;
}
/** Every face name a feature's settings mention outside its edges. */
export const exactFeatureFaceNames=(node:Partial<ExactFeatureSettings>):string[]=>[...(node.openFaces??[]),...(node.measuredOn??[]),...(node.faces??[]),...(node.neutral?[node.neutral]:[]),...(node.upTo?[node.upTo]:[]),...(node.on?[node.on]:[])].flatMap(choice=>isFaceReference(choice)?[choice.face]:[]);

/** The most seams a display lists. */
export const MAX_EXACT_SEAMS=4096;
/** Structural checks run during document validation (version, source, display buffers). */
const validatedExactFeaturePositions=new WeakSet<readonly number[]>();
const validatedExactFeatureIndices=new WeakMap<readonly number[],number>();
export function checkExactFeatureShape(raw:Record<string,unknown>,version:number,hasNode:(id:unknown)=>boolean):boolean{
 if(version<EXACT_FEATURE_DOCUMENT_VERSION||raw.featureVersion!==1||!hasNode(raw.source)||raw.source===raw.id)return false;
 if(isEdgeReferences(raw.edges)&&version<EXACT_EDGE_REFERENCE_DOCUMENT_VERSION)return false;
 if(needsVariableFilletVersion(raw as Partial<ExactFeatureSettings>)&&(version<VARIABLE_FILLET_DOCUMENT_VERSION||raw.operation!=='fillet'))return false;
 if(needsDirectFaceVersion(raw as Partial<ExactFeatureSettings>)&&version<DIRECT_FACE_DOCUMENT_VERSION)return false;
 if(raw.operation==='offset-pull'&&version<FACE_BOUNDARY_PULL_DOCUMENT_VERSION)return false;
 if(needsOffsetFaceVersion(raw as Partial<ExactFeatureSettings>)&&version<OFFSET_FACE_DOCUMENT_VERSION)return false;
 if(isDomeOrSplit(raw.operation)&&version<DOME_SPLIT_DOCUMENT_VERSION)return false;
 if(raw.operation==='replace-faces'&&version<REPLACE_FACE_DOCUMENT_VERSION)return false;
 if(needsMoveFacesVersion(raw as Partial<ExactFeatureSettings>)&&(version<MOVE_FACES_DOCUMENT_VERSION||raw.operation!=='move-faces'))return false;
 if(needsEdgeGroupVersion(raw)&&(version<EDGE_GROUP_DOCUMENT_VERSION||raw.operation!=='fillet'&&raw.operation!=='chamfer'))return false;
 if(version<EXACT_DRAFT_DOCUMENT_VERSION&&needsExactDraftVersion(raw as Partial<ExactFeatureSettings>))return false;
 if(version<SHEET_METAL_DOCUMENT_VERSION&&needsSheetMetalVersion(raw))return false;
 if(version<HEM_DOCUMENT_VERSION&&needsHemVersion(raw))return false;
 if(version<PARTIAL_FLANGE_DOCUMENT_VERSION&&needsPartialFlangeVersion(raw))return false;
 if(version<CORNER_RELIEF_DOCUMENT_VERSION&&needsCornerReliefVersion(raw))return false;
 if(version<FACE_SKETCH_DOCUMENT_VERSION&&needsFaceSketchVersion(raw))return false;
 if(version<CURVED_SKETCH_DOCUMENT_VERSION&&(raw as {projected?:unknown}).projected!==undefined)return false;
 if(version<UP_TO_FACE_DOCUMENT_VERSION&&needsUpToFaceVersion(raw))return false;
 if(raw.others!==undefined&&(!Array.isArray(raw.others)||!raw.others.length||!raw.others.every(id=>hasNode(id)&&id!==raw.id&&id!==raw.source)||new Set(raw.others).size!==raw.others.length))return false;
 if(needsSurfaceVersion(raw)){
  if(version<SURFACE_DOCUMENT_VERSION||!isSurfaceOperation(raw.operation))return false;
  if(version<SURFACE_ADVANCED_DOCUMENT_VERSION&&needsAdvancedSurfaceVersion(raw))return false;
  if(version<SURFACE_NETWORK_EXTEND_DOCUMENT_VERSION&&needsSurfaceNetworkExtendVersion(raw))return false;
  // A sheet-fillet, trim, extend, or join that stays open is a sheet: a reference body with an open display.
  if(raw.display===undefined)return true;
  const sheet=(raw.operation==='join'&&record(raw.display)&&raw.display.sheet===true)||raw.operation==='sheet-fillet'||raw.operation==='trim'||raw.operation==='extend';
  return checkSheetDisplay(raw.display,sheet)&&(!sheet||raw.reference===true);
 }
 if(raw.display===undefined)return true;
 const d=raw.display;
 if(!record(d)||Object.keys(d).some(key=>!['sourceKey','positions','indices',...(version>=DOME_SPLIT_DOCUMENT_VERSION?['seams']:[])].includes(key))||typeof d.sourceKey!=='string'||!sourceKeyPattern.test(d.sourceKey))return false;
 const {positions,indices,seams}=d;
 if(seams!==undefined&&(!Array.isArray(seams)||!seams.length||seams.length>MAX_EXACT_SEAMS||!seams.every(line=>Array.isArray(line)&&line.length>=6&&line.length<=3000&&line.length%3===0&&line.every(v=>finite(v)))))return false;
 if(!Array.isArray(positions)||positions.length<9||positions.length>MAX_EXACT_DISPLAY_POSITIONS||positions.length%3)return false;
 if(!validatedExactFeaturePositions.has(positions)){
  if(!positions.every(v=>finite(v)))return false;
  if(Object.isFrozen(positions))validatedExactFeaturePositions.add(positions);
 }
 const vertices=positions.length/3;
 if(!Array.isArray(indices)||indices.length<12||indices.length>MAX_EXACT_DISPLAY_INDICES||indices.length%3)return false;
 const maxIdx=validatedExactFeatureIndices.get(indices);
 if(maxIdx===undefined||maxIdx>=vertices){
  if(!indices.every(i=>Number.isInteger(i)&&i>=0&&i<vertices))return false;
  if(Object.isFrozen(indices)){let mx=0;for(let i=0;i<indices.length;i++)if(indices[i]>mx)mx=indices[i];validatedExactFeatureIndices.set(indices,mx);}
 }
 return true;
}

export interface EvaluatedExactFeature {
 operation:ExactFeatureOperation;
 size:number;
 endSize?:number;
 edges?:'all'|ExactFaceSelector|ExactEdgeReferences;
 openFaces?:ExactFaceChoice[];
 direction?:'outward';corners?:'round'|'sharp';
 distance2?:number;angle?:number;measuredOn?:ExactFaceChoice[];
 faces?:ExactFaceChoice[];neutral?:ExactNeutralPlane;
 shift?:Vec3;turn?:{axis:Vec3;angle:number;through?:Vec3};
 /** Sheet, flange, bend and cutout: everything about them. */
 sheet?:EvaluatedSheetMetal;
 /** Extrude and cut (version 62): the sketch on a face, whether a cut goes through, or up to a target face (version 114). */
 sketchId?:string;through?:true;projected?:true;upTo?:ExactFaceChoice;
 /** Thicken, join and split (version 63). */
 surface?:EvaluatedSurfaceFeature;
}
const SHELL_KEYS=['openFaces','direction','corners'] as const,LEG_KEYS=['distance2','angle','measuredOn'] as const,DRAFT_KEYS=['faces','neutral'] as const;
/** The second leg of a chamfer, when it has one. */
function evaluateLeg(node:ExactFeature,doc:Pick<CadDocument,'parametric'>):Pick<EvaluatedExactFeature,typeof LEG_KEYS[number]>{
 if(LEG_KEYS.every(key=>node[key]===undefined))return {};
 if((node.distance2===undefined)===(node.angle===undefined))throw new Error(t('A chamfer with two different legs takes either a second distance or an angle.'));
 const measuredOn=checkFaceChoices(node.measuredOn,MAX_EXACT_FEATURE_FACES,()=>t('Choose the face on which the chamfer distance is measured.'));
 if(node.angle!==undefined){const angle=featureValue(node.angle,doc);if(angle<1||angle>89)throw new Error(t('The chamfer angle must be between 1 and 89 degrees'));return {angle,measuredOn};}
 const distance2=featureValue(node.distance2!,doc);
 if(distance2<.01||distance2>10000)throw new Error(t('Fillet and chamfer sizes must be between 0.01 and 10000 mm'));
 return {distance2,measuredOn};
}
const isPoint=(value:unknown):value is Vec3=>Array.isArray(value)&&value.length===3&&value.every(v=>finite(v));
/** How far faces move and how they turn; both may come to nothing, as a formula can. */
function evaluateFaceMove(node:ExactFeature,doc:Pick<CadDocument,'parametric'>):Pick<EvaluatedExactFeature,'shift'|'turn'>{
 const {shift=[0,0,0],turn}=node;
 if(!Array.isArray(shift)||shift.length!==3)throw new Error(t('Give the distance to move along X, Y and Z.'));
 const by=shift.map(value=>featureValue(value,doc)) as Vec3;
 if(by.some(value=>Math.abs(value)>10000))throw new Error(t('Faces move by at most 10000 mm along each axis.'));
 if(turn===undefined)return {shift:by};
 if(!record(turn)||Object.keys(turn).some(key=>key!=='axis'&&key!=='angle'&&key!=='through')||!isPoint(turn.axis)||Math.hypot(...turn.axis)<1e-9||turn.through!==undefined&&!isPoint(turn.through))throw new Error(t('Give the turn as an angle, a non-zero axis and, if it is not the middle, a point on the axis.'));
 const angle=featureValue(turn.angle,doc,'deg'),length=Math.hypot(...turn.axis);
 if(Math.abs(angle)>360)throw new Error(t('Faces turn by at most 360 degrees.'));
 return {shift:by,...(angle?{turn:{axis:turn.axis.map(v=>v/length) as Vec3,angle,...(turn.through?{through:[...turn.through] as Vec3}:{})}}:{})};
}
function evaluateShell(node:ExactFeature,size:number):EvaluatedExactFeature{
 if(node.edges!==undefined)throw new Error(t('A shell removes faces; it has no edge selection'));
 if(node.direction!==undefined&&node.direction!=='outward'||node.corners!==undefined&&node.corners!=='round'&&node.corners!=='sharp')throw new Error(t('Unsupported exact feature definition version'));
 // An empty list is a closed shell (version 60, checked with the document).
 const openFaces=Array.isArray(node.openFaces)&&!node.openFaces.length?[]:checkFaceChoices(node.openFaces,MAX_EXACT_OPEN_FACES,()=>t`Open between 1 and ${MAX_EXACT_OPEN_FACES} faces of the shell, each by its outward normal`);
 return {operation:'shell',size,openFaces,...(node.direction?{direction:node.direction}:{}),...(node.corners?{corners:node.corners}:{})};
}
/** Validated settings with the size resolved and face normals normalised. */
export function evaluateExactFeature(node:ExactFeature&{id:string},doc:Pick<CadDocument,'parametric'>):EvaluatedExactFeature{
 try{
  if(node.featureVersion!==1)throw new Error(t('Unsupported exact feature definition version'));
  if(!(EXACT_FEATURE_OPERATIONS as readonly string[]).includes(node.operation))throw new Error(t('Choose fillet, chamfer, shell, draft, a sheet-metal feature, extrude or cut on a face, or a surface feature'));
  if(isSurfaceOperation(node.operation)){const surface=evaluateSurfaceFeature(node as unknown as Parameters<typeof evaluateSurfaceFeature>[0],doc);return {operation:node.operation,size:surface.size,surface};}
  if(needsSurfaceVersion(node))throw new Error(t('Only a surface feature thickens, joins or cuts with sheets'));
  if(isSheetMetalOperation(node.operation)){const sheet=evaluateSheetMetal(node,doc,checkFaceChoice);return {operation:node.operation,size:sheet.size,...(sheet.edges?{edges:sheet.edges}:{}),sheet};}
  if(needsSheetMetalVersion(node))throw new Error(t('Only a sheet-metal feature has a bend radius, a K-factor or a place on the sheet'));
  if(isFaceSketchOperation(node.operation)){
   if((['endSize','edges','openFaces','direction','corners','distance2','angle','measuredOn','faces','neutral','shift','turn'] as const).some(key=>node[key]!==undefined))throw new Error(t('An extrusion or cut on a face takes a sketch, a distance and whether it goes through, nothing else.'));
   return evaluateFaceSketchFeature(node as Parameters<typeof evaluateFaceSketchFeature>[0],doc,checkFaceChoice);
  }
  if(FACE_SKETCH_SETTING_KEYS.some(key=>node[key]!==undefined))throw new Error(t('Only an extrusion or cut on a face has a sketch'));
  const size=featureValue(node.size,doc),other=(keys:readonly (keyof ExactFeature)[])=>keys.some(key=>node[key]!==undefined);
  if(node.operation!=='fillet'&&node.endSize!==undefined)throw new Error(t('Only a fillet has an end radius'));
  if(node.operation==='remove-faces'||node.operation==='remove-fillets'){
   if(node.edges!==undefined||node.neutral!==undefined||other(LEG_KEYS)||other(SHELL_KEYS))throw new Error(t('Defeature takes only the faces to remove.'));
   const faces=node.operation==='remove-faces'?checkFaceChoices(node.faces,MAX_EXACT_FEATURE_FACES,()=>t`Choose between 1 and ${MAX_EXACT_FEATURE_FACES} faces to remove`):node.faces?.length?checkFaceChoices(node.faces,MAX_EXACT_FEATURE_FACES,()=>t`Choose between 1 and ${MAX_EXACT_FEATURE_FACES} faces to remove`):undefined;
   return {operation:node.operation,size:0,...(faces?{faces}:{})};
  }
  if(node.operation==='offset-pull'){
   if(other(['edges','neutral','angle','measuredOn','shift','turn',...SHELL_KEYS]))throw new Error(t('Offset and pull takes one flat face, a boundary offset and a pull distance.'));
   if(Math.abs(size)<.01||Math.abs(size)>10000)throw new Error(t('The pull distance must be between 0.01 and 10000 mm in either direction.'));
   if(node.distance2===undefined)throw new Error(t('Give a boundary offset in millimetres.'));
   const distance2=featureValue(node.distance2,doc);
   if(Math.abs(distance2)>10000)throw new Error(t('The boundary offset must be between -10000 and 10000 mm.'));
   const faces=checkFaceChoices(node.faces,1,()=>t('Choose one flat face to offset and pull.'));
   return {operation:node.operation,size,distance2,faces};
  }
  if(node.operation==='offset-faces'){
   if(node.edges!==undefined||node.neutral!==undefined||other(LEG_KEYS)||other(SHELL_KEYS))throw new Error(t('Push-pull takes only faces and a signed offset distance.'));
   if(!(Math.abs(size)>=.01&&Math.abs(size)<=10000))throw new Error(t('The push-pull distance must be between 0.01 and 10000 mm, positive outward or negative inward'));
   return {operation:node.operation,size,faces:checkFaceChoices(node.faces,MAX_EXACT_FEATURE_FACES,()=>t`Choose between 1 and ${MAX_EXACT_FEATURE_FACES} faces to push or pull`)};
  }
  if((node.shift!==undefined||node.turn!==undefined)&&node.operation!=='move-faces')throw new Error(t('Only moving faces takes a distance along X, Y, Z and a turn.'));
  if(node.operation==='replace-faces'){
   if(node.edges!==undefined||other(LEG_KEYS)||other(SHELL_KEYS))throw new Error(t('Replacing a face takes one face, the face or plane it goes to, and how far beyond.'));
   if(node.neutral===undefined)throw new Error(t('Choose the face or plane it goes to.'));
   const beyond=featureValue(node.size,doc);
   if(Math.abs(beyond)>10000)throw new Error(t('A face can end at most 10000 mm before or beyond the other one.'));
   return {operation:node.operation,size:beyond,faces:checkFaceChoices(node.faces,1,()=>t('Choose the one flat face to replace')),neutral:checkNeutralPlane(node.neutral)};
  }
  if(node.operation==='dome-faces'){
   if(node.edges!==undefined||node.neutral!==undefined||other(LEG_KEYS)||other(SHELL_KEYS))throw new Error(t('A dome takes only flat faces and a height.'));
   if(!(Math.abs(size)>=.01&&Math.abs(size)<=10000))throw new Error(t('The height of a dome must be between 0.01 and 10000 mm, or negative for a hollow'));
   return {operation:node.operation,size,faces:checkFaceChoices(node.faces,MAX_EXACT_FEATURE_FACES,()=>t`Choose between 1 and ${MAX_EXACT_FEATURE_FACES} flat faces for a dome`)};
  }
  if(node.operation==='split-faces'){
   if(node.edges!==undefined||other(LEG_KEYS)||other(SHELL_KEYS))throw new Error(t('Splitting faces takes only the faces, a plane and the distance from it.'));
   if(node.neutral===undefined)throw new Error(t('Choose the flat face or plane the cut is measured from.'));
   if(Math.abs(size)>10000)throw new Error(t('A cut lies at most 10000 mm from its plane.'));
   return {operation:node.operation,size,faces:checkFaceChoices(node.faces,MAX_EXACT_FEATURE_FACES,()=>t`Choose between 1 and ${MAX_EXACT_FEATURE_FACES} faces to split`),neutral:checkNeutralPlane(node.neutral)};
  }
  if(node.operation==='move-faces'){
   if(node.edges!==undefined||node.neutral!==undefined||other(LEG_KEYS)||other(SHELL_KEYS))throw new Error(t('Moving faces takes only the faces, how far they move and how they turn.'));
   return {operation:node.operation,size:0,faces:checkFaceChoices(node.faces,MAX_EXACT_FEATURE_FACES,()=>t`Choose between 1 and ${MAX_EXACT_FEATURE_FACES} faces to move`),...evaluateFaceMove(node,doc)};
  }
  if(node.operation!=='draft'&&other(DRAFT_KEYS))throw new Error(t('Only a draft has faces to tilt and a plane that keeps its size'));
  if(node.operation!=='chamfer'&&other(LEG_KEYS))throw new Error(t('Only a chamfer has a second distance or an angle'));
  if(node.operation!=='shell'&&other(SHELL_KEYS))throw new Error(t('Only a shell has open faces'));
  if(node.operation==='draft'){
   if(node.edges!==undefined)throw new Error(t('A draft tilts faces; it has no edge selection'));
   if(!(Math.abs(size)>=.01&&Math.abs(size)<=89))throw new Error(t('The draft angle must be between 0.01 and 89 degrees, or negative to tilt the other way'));
   return {operation:node.operation,size,faces:checkFaceChoices(node.faces,MAX_EXACT_FEATURE_FACES,()=>t`Choose between 1 and ${MAX_EXACT_FEATURE_FACES} faces to tilt`),neutral:checkNeutralPlane(node.neutral)};
  }
  if(size<.01||size>10000)throw new Error(node.operation==='shell'?t('Wall thickness must be between 0.01 and 10000 mm'):t('Fillet and chamfer sizes must be between 0.01 and 10000 mm'));
  let endSize:number|undefined;
  if(node.operation==='fillet'&&node.endSize!==undefined){
   endSize=featureValue(node.endSize,doc);
   if(endSize<.01||endSize>10000)throw new Error(t('Fillet and chamfer sizes must be between 0.01 and 10000 mm'));
  }
  if(node.operation==='shell')return evaluateShell(node,size);
  if(node.edges===undefined)throw new Error(t('Choose all edges or the edges of one face'));
  return {operation:node.operation,size,...(endSize!==undefined?{endSize}:{}),edges:node.edges==='all'?'all':isEdgeReferences(node.edges)?checkEdgeReferences(node.edges,true):checkFaceSelector(node.edges),...evaluateLeg(node,doc)};
 }catch(error){
  throw new FeatureEvaluationError({source:'feature',id:node.id,message:error instanceof Error?error.message:String(error)});
 }
}

/** Sorted-key JSON, so the key does not depend on property order. */
function canonical(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(record(value))return '{'+Object.keys(value).filter(key=>value[key]!==undefined).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
 return JSON.stringify(value)??'null';
}
const identifier=/[A-Za-z_][A-Za-z0-9_]*/g;

/**
 * The key a display mesh must carry to be used: the feature's settings and the geometry of its
 * source subtree. It ignores names, colours, physics, provenance, the feature's own placement,
 * object identifiers and other displays, so renaming, moving, duplicating or pasting a feature
 * keeps its mesh, while any upstream geometry or parameter change makes it stale.
 */
export function exactFeatureKey(doc:CadDocument,id:string):string{
 const node=doc.nodes[id];
 if(node?.kind!=='exact-feature')throw new Error(t`${id} is not an exact feature`);
 const settings=evaluateExactFeature(node,doc),{order,nodes,texts,collect,visit,parametersOf}=subtreeOf(doc);
 visit(node.source);
 const others=(node.others??[]).map(k=>visit(k));
 // Edge references name faces by node id; the key uses each node's position in the subtree.
 const position=(id:string)=>{const index=order.get(id);return index===undefined?undefined:`n${index}`;};
 const named:Record<string,unknown>={...mapExactFeatureIds(settings,position),...(settings.sheet?{sheet:mapExactFeatureIds(settings.sheet as Partial<ExactFeatureSettings>,position)}:{})};
 // A sketch on a face: its face (by position) and its shape count, not its id.
 if(settings.sketchId){
  const sketch=doc.sketches?.[settings.sketchId],{id:_profileId,made:_made,...profile}=(sketch?.profile??{id:''}) as {id:string;made?:unknown};
  delete named.sketchId;
  named.sketch=sketch?{plane:typeof sketch.plane==='object'&&'face' in sketch.plane?{...sketch.plane,face:mapFaceNameIds(sketch.plane.face,position)}:sketch.plane,profile,...(sketchBehind(doc,settings.sketchId)?{behind:true}:{})}:null;
  if(sketch)collect(profile);
 }
 // Up-to-face referencing another body: track that body's shape and placement relative to this feature.
 if(settings.upTo){
  const targetBody=upToFaceBody(doc,id,settings.upTo);
  if(targetBody&&doc.nodes[targetBody]){
   const rel=placementAfter(placementBack(ownPlacement(node.transform)),placementAfter(relativeBodyPlacement(doc,targetBody,id),ownPlacement({...doc.nodes[targetBody].transform,scale:[1,1,1]})));
   const r10=(v:number)=>{const n=Math.round(v*1e10)/1e10;return Object.is(n,-0)?0:n;};
   named.upToTarget={body:bodyFollowKey(doc,targetBody),m:rel.m.map(r10),d:rel.d.map(r10)};
  }
 }
 texts.push(...exactFeatureExpressions(node));
 return geometrySignature(canonical(others.length?[1,named,nodes,parametersOf(),others]:[1,named,nodes,parametersOf()]));
}
/** What the geometry of bodies is made of, gathered node by node. `whole`: for a body of its own, so nothing that follows from it. */
function subtreeOf(doc:CadDocument,whole=false){
 const order=new Map<string,number>(),nodes:unknown[]=[],sketches=new Map<string,unknown>(),texts:string[]=[];
 const collect=(value:unknown)=>{if(typeof value==='string')texts.push(value);else if(Array.isArray(value))value.forEach(collect);else if(record(value))Object.values(value).forEach(collect);};
 // Where a construction plane lies now: a body drawn on it moves with it.
 const datumOf=(plane:PlanarSketch['plane'])=>{const datum=isDatumPlane(plane)?doc.datumPlanes?.[plane.datum]:undefined;return datum?{datum:evaluateDatumPlane(datum,doc)}:{};};
 const visit=(key:string,unplaced=false):number=>{
  const seen=order.get(key);if(seen!==undefined)return seen;
  const n=doc.nodes[key] as SolidNode;
  const {id:_id,name:_name,color:_color,finish:_finish,looks:_looks,physics:_physics,provenance:_provenance,generator:_generator,...geometry}=n as SolidNode&Record<string,unknown>;
  const index=nodes.length;order.set(key,index);nodes.push(null);
  const entry:Record<string,unknown>={...geometry};
  // A kept tool stands where its instance stands, not where the tool is.
  if(unplaced)entry.transform={scale:n.transform.scale};
  if(n.kind==='exact-feature')delete entry.display;
  // An imported body's geometry is its B-rep; its display, measures and origin follow from it.
  if(n.kind==='exact-body'){delete entry.display;delete entry.measures;delete entry.origin;entry.brep=exactBodyKey(n);}
  if(n.kind==='surface'||whole)delete entry.display;
  if(n.kind==='instance')entry.source=doc.nodes[n.source]?visit(n.source,!whole):null;
  // A loft is known by its sketches where they lie.
  // A sweep is known by its script, which is written from its sketches.
  if(n.kind==='code')delete entry.sweep;
  if(n.kind==='loft'){for(const key of ['display','sections','guides','start','end'])delete entry[key];entry.loft=loftKey(doc,key);}
  // A pattern along a line is known by that line where it lies.
  if(n.kind==='pattern'&&n.pattern.mode==='path'){const line=doc.sketches?.[n.pattern.path];let path:unknown=null;try{if(line)path=sketchPath(doc,line,undefined,key).path;}catch{/* Told when it is built. */}entry.pattern={...n.pattern,path,...(line&&sketchBehind(doc,line.id)?{behind:true}:{})};}
  if(n.kind==='pattern'&&n.pattern.mode==='points'){
   let positions:unknown=null;try{positions=evaluatePattern(n,doc);}catch{/* Told when it is built. */}
   entry.pattern={...n.pattern,positions,...(sketchBehind(doc,n.pattern.sketch)?{behind:true}:{})};
  }
  if(n.kind==='exact-feature'&&n.others)entry.others=n.others.map(k=>visit(k));
  if(n.kind==='boolean')entry.inputs=n.inputs.map(k=>visit(k));
  if(n.kind==='mirror'||n.kind==='split'||n.kind==='rib'||n.kind==='pattern'||n.kind==='exact-feature')entry.source=visit(n.source);
  if(n.kind==='extrusion'||n.kind==='revolution'||n.kind==='rib'||n.kind==='exact-feature'&&n.sketchId){
   const sketchId=n.sketchId!,sketch=doc.sketches?.[sketchId];
   if(sketch&&!sketches.has(sketchId)){const {id:_profileId,made:_made,...profile}=sketch.profile as typeof sketch.profile&{made?:unknown};sketches.set(sketchId,{plane:sketch.plane,profile,...datumOf(sketch.plane),...(sketchBehind(doc,sketchId)?{behind:true}:{})});collect(profile);}
   let faceAt:unknown;
   if(n.kind==='revolution'&&sketch&&isFacePlane(sketch.plane)&&sketch.plane.frame){try{faceAt=worldFaceFrame(doc,sketch.plane.frame,key);}catch{/* Told when it is built. */}}
   entry.sketchId=sketch?canonical(faceAt!==undefined?[sketches.get(sketchId),faceAt]:sketches.get(sketchId)):null;
  }
  collect(entry);nodes[index]=entry;return index;
 };
 // Expressions name parameters; their evaluated values are part of the geometry.
 const parametersOf=():unknown=>{
  if(!doc.parametric)return null;const names=new Set(texts.flatMap(text=>text.match(identifier)??[]));
  try{const values=evaluateParameters(doc.parametric);return Object.fromEntries(Object.keys(values).filter(name=>names.has(name)).sort().map(name=>[name,values[name]]));}
  catch{return doc.parametric.parameters;}
 };
 return {order,nodes,texts,collect,visit,parametersOf};
}
const followKeys=new WeakMap<CadDocument,Map<string,string>>(),asked=new Set<string>();
/** The shape of a body for sketches that use its edges (document version 97): it changes with whatever may move an edge in the body,
 * not with where the body lies. */
export function bodyFollowKey(doc:CadDocument,body:string):string{
 // A model that follows itself is refused by checkFollowedBodies; until then it must not run for ever.
 if(!doc.nodes[body]||asked.has(body))return '';const known=Object.isFrozen(doc)?followKeys.get(doc)??new Map<string,string>():undefined,there=known?.get(body);if(there!==undefined)return there;
 asked.add(body);
 try{
  const {nodes,visit,parametersOf}=subtreeOf(doc,true);visit(body);nodes[0]={...nodes[0] as object,transform:doc.nodes[body].transform.scale};
  const key=geometrySignature(canonical([nodes,parametersOf()]));if(known&&asked.size===1){known.set(body,key);followKeys.set(doc,known);}return key;
 }finally{asked.delete(body);}
}
/** Whether a flat face sketch's cached path frame (document version 113) is behind its body's current shape. */
export function faceSketchBehind(doc:CadDocument,sketchId:string):boolean{
 const sketch=doc.sketches?.[sketchId];
 if(!sketch||!isFacePlane(sketch.plane)||!sketch.plane.frame)return false;
 const body=facePathBody(doc,sketch.plane,root=>bodyUsesSketch(doc,root,sketchId));
 if(!body||!doc.nodes[body])return false;
 return body!==sketch.plane.frame.body||bodyFollowKey(doc,body)!==sketch.plane.frame.was;
}
/** Whether a sketch uses edges of another body whose shape has changed since, or its face-path frame is behind its body. Lines on a body that is gone stay as they are. */
export function sketchBehind(doc:CadDocument,sketch:string):boolean{
 if(faceSketchBehind(doc,sketch))return true;
 const profile=doc.sketches?.[sketch]?.profile;
 if(profile?.kind==='space'&&profile.meets)return meetingBehind(doc,profile.meets);
 return !!profile&&otherBodies(profile).some(m=>!!doc.nodes[m.body]&&(bodyFollowKey(doc,m.body)!==m.was||profile.kind==='space'&&!!profile.on&&!!doc.sketches![profile.on.sketch]&&laidLineKey(doc,profile.on)!==profile.on.line));
}
/** Where two bodies meet counts how they lie as well as their shapes. A curve whose body is gone stays as it was. */
const meetingBehind=(doc:CadDocument,{bodies}:MeetingCurve):boolean=>bodies.every(m=>!!doc.nodes[m.body])&&bodies.some(m=>{const now=followBody(doc,m.body,sketchHome(doc,{}));return now.was!==m.was||now.place.some((v,i)=>Math.abs(v-m.place[i])>1e-7);});
/** The line a laid curve comes from, where it lies now. */
export const laidLineKey=(doc:CadDocument,on:{sketch:string}):string=>{const sketch=doc.sketches![on.sketch];try{return geometrySignature(canonical([sketchPath(doc,sketch).path,sketchPlaneFrame(doc,sketch.plane).n]));}catch{return 'none';}};
/** Sketches on planes (or face-path frames) that are behind the bodies they follow. Face-extrude/cut sketches without a path frame are read again with their features (staleExactFeatures). */
export const behindPlaneSketches=(doc:CadDocument):string[]=>Object.values(doc.sketches??{}).filter(s=>(!isFacePlane(s.plane)||s.plane.frame!==undefined)&&sketchBehind(doc,s.id)).map(s=>s.id);

/** After a subtree was copied under new ids (and nothing else changed): the meshes that were up to date stay so.
 * The key of a feature on another feature names the inner one's faces by node id, so it changes with the ids. */
export function carryExactFeatureKeys(from:CadDocument,to:CadDocument,ids:ReadonlyMap<string,string>):void{
 for(const [old,next] of ids){
  const before=from.nodes[old],after=to.nodes[next];
  if(before?.kind==='surface'&&before.display&&after?.kind==='surface'&&after.display){if(before.display.sourceKey===surfaceKey(from,old))after.display={...after.display,sourceKey:surfaceKey(to,next)};continue;}
  if(before?.kind!=='exact-feature'||!before.display||after?.kind!=='exact-feature'||!after.display)continue;
  if(before.display.sourceKey===exactFeatureKey(from,old))after.display={...after.display,sourceKey:exactFeatureKey(to,next)};
 }
}

/** Signature of a coded body's program for caching its exact B-rep display mesh (version 83). */
export function exactCodeKey(program:CodeProgram):string{
 const params=Object.keys(program.parameters).sort().map(k=>[k,program.parameters[k]]);
 return geometrySignature(JSON.stringify([program.version,program.source,params]));
}
export function checkCodeDisplay(display:unknown):boolean{
 if(!record(display)||Object.keys(display).some(k=>k!=='sourceKey'&&k!=='positions'&&k!=='indices')||typeof display.sourceKey!=='string'||!sourceKeyPattern.test(display.sourceKey))return false;
 const {positions,indices}=display;
 if(!Array.isArray(positions)||positions.length<9||positions.length>MAX_EXACT_DISPLAY_POSITIONS||positions.length%3)return false;
 if(!validatedExactFeaturePositions.has(positions)){
  for(let i=0;i<positions.length;i++){const x=positions[i];if(typeof x!=='number'||!Number.isFinite(x)||Math.abs(x)>1e6)return false;}
  if(Object.isFrozen(positions))validatedExactFeaturePositions.add(positions);
 }
 const vertCount=positions.length/3;
 if(!Array.isArray(indices)||indices.length<12||indices.length>MAX_EXACT_DISPLAY_INDICES||indices.length%3)return false;
 const maxIdx=validatedExactFeatureIndices.get(indices);
 if(maxIdx===undefined||maxIdx>=vertCount){
  if(!indices.every(v=>Number.isInteger(v)&&v>=0&&v<vertCount))return false;
  if(Object.isFrozen(indices)){let mx=0;for(let i=0;i<indices.length;i++)if(indices[i]>mx)mx=indices[i];validatedExactFeatureIndices.set(indices,mx);}
 }
 return true;
}

/** Exact features whose display is missing or out of date, in dependency order (sources first). */
export function staleExactFeatures(doc:CadDocument,within?:readonly string[]):string[]{
 const result:string[]=[],seen=new Set<string>();
 const inputs=(n:SolidNode):readonly string[]=>n.kind==='boolean'?n.inputs:n.kind==='exact-feature'?[n.source,...(n.others??[])]:n.kind==='mirror'||n.kind==='split'||n.kind==='rib'||n.kind==='pattern'?[n.source]:[];
 const visit=(id:string)=>{
  if(seen.has(id))return;seen.add(id);
  const n=doc.nodes[id];if(!n)return;
  // Bodies whose edges its sketches use come first too.
  for(const key of nodeSketchIds(n)){const profile=doc.sketches?.[key]?.profile;if(profile)for(const {body} of otherBodies(profile))visit(body);}
  inputs(n).forEach(visit);
  if(n.kind==='exact-feature'&&!n.suppressed&&(n.display?.sourceKey!==exactFeatureKey(doc,id)||!!n.sketchId&&sketchBehind(doc,n.sketchId))||n.kind==='surface'&&n.display?.sourceKey!==surfaceKey(doc,id)||n.kind==='loft'&&n.display?.sourceKey!==loftKey(doc,id))result.push(id);
  else if(n.kind==='code'){try{if(compileCode(n.program).usesExactPostOp&&n.display?.sourceKey!==exactCodeKey(n.program))result.push(id);}catch{}}
 };
 (within?.length?within:doc.roots).forEach(visit);
 return result;
}

/** The error Manifold-only evaluation raises for a missing or out-of-date exact display mesh. */
export function staleExactFeatureError(node:(ExactFeature|{kind:'surface'|'code'|'loft';operation?:undefined;display?:unknown})&{id:string;name:string}):FeatureEvaluationError{
 const operation=node.kind==='surface'?t('surface'):node.kind==='loft'?t('loft'):node.kind==='code'?t('coded exact post-operation'):node.operation==='thicken'?t('thickening'):node.operation==='join'?t('join'):node.operation==='split'?t('cut with a sheet'):node.operation==='move-faces'?t('face move'):node.operation==='replace-faces'?t('replaced face'):node.operation==='dome-faces'?t('dome'):node.operation==='split-faces'||node.operation==='mark'?t('split face'):node.operation==='fillet'?t('fillet'):node.operation==='chamfer'?t('chamfer'):node.operation==='shell'?t('shell'):node.operation==='draft'?t('draft'):node.operation==='remove-faces'?t('defeature faces'):node.operation==='remove-fillets'?t('remove fillets'):node.operation==='offset-pull'?t('boundary offset and pull'):node.operation==='offset-faces'?t('push-pull face'):node.operation==='sheet'?t('sheet'):node.operation==='flange'?t('flange'):node.operation==='bend'?t('bend'):node.operation==='extrude'?t('extrusion on a face'):node.operation==='cut'?t('cut on a face'):t('cut-out');
 return new FeatureEvaluationError({source:'feature',id:node.id,code:STALE_EXACT_CODE,
  message:node.display?t`${node.name}: the exact ${operation} is out of date after an upstream change. Recompute it with the exact kernel (Recompute exact, or the terminal command recompute exact).`
   :t`${node.name}: the exact ${operation} has not been computed yet. Recompute it with the exact kernel (Recompute exact, or the terminal command recompute exact).`});
}
