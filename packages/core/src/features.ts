// SPDX-License-Identifier: BSD-3-Clause
import {loftExpressions,nodeSketchIds} from './loft-feature.js';
import {ribExpressions} from './rib-feature.js';
import {t} from './i18n.js';
import {EXTENDED_SKETCH_CONSTRAINTS_DOCUMENT_VERSION,needsExtendedSketchConstraintsVersion,outlineRelationsForSolve} from './outline-relations.js';
import {regionEdgeLengthsMatch} from './region-edge-lengths.js';
import {checkDrawingVertexIds} from './drawing-sheet.js';
import {isSketchPoint,sketchOutline,sketchPath} from './sketch-outline.js';
import {sketchPath as sketchCurve,sketchPlaneFrame} from './loft-sweep.js';
import {movesAlong} from './pattern-path.js';
import {evaluateSketchRegion,positionRegionLoops,sketchOutlineProfiles} from './sketch-region.js';
import {checkSketchDxfLayer,sketchDxfLayerFields} from './sketch-dxf-layer.js';
import type {SketchDxfLayer} from './sketch-dxf-layer.js';
import {checkSketchDxfWidths} from './sketch-dxf-width.js';
import type {SketchDxfWidths} from './sketch-dxf-width.js';
import type {SketchOutlineProfile,SketchRegionProfile} from './sketch-region.js';
import type {SketchPoint} from './sketch-outline.js';
import {modelInputs} from './document.js';
import type {CadDocument, Vec3} from './document.js';
import {evaluateExpression, evaluateParameters} from './parameters.js';
import {evaluateExactFeature,exactFeatureExpressions} from './exact-feature.js';
import {validFacePlane,FACE_SKETCH_DOCUMENT_VERSION,checkFaceSketchFeature} from './face-sketch.js';
import type {FaceFrame} from './face-sketch.js';
import {hasTextAlong,otherBodies} from './sketch-made.js';
import {checkFollowedBodies} from './followed-bodies.js';
import {hasEdgeLine,hasSpaceRules,hasSpaceWays,checkSpaceProfile,mapSpaceScalars,pathPoints,spacePath,spaceScalars} from './space-curve.js';
import type {SpaceProfile} from './space-curve.js';
import {sweepExpressions,sweepSketchIds} from './sweep-feature.js';
import {REVOLVE_AXIS_AND_FACE_DOCUMENT_VERSION,EDGE_LINE_DOCUMENT_VERSION,FACE_PATH_DOCUMENT_VERSION,MEETING_CURVES_DOCUMENT_VERSION,SPACE_RULES_DOCUMENT_VERSION,SPACE_CURVE_DOCUMENT_VERSION,OTHER_BODY_EDGES_DOCUMENT_VERSION,TEXT_ALONG_DOCUMENT_VERSION,CURVED_SKETCH_DOCUMENT_VERSION,DRAWN_SKETCH_DOCUMENT_VERSION,SKETCH_MAKERS_DOCUMENT_VERSION,DATUM_AND_CODE_POSTOP_DOCUMENT_VERSION} from './document-version.js';
import {checkSketchDrawing,evaluateDrawing} from './sketch-drawing.js';
import type {SketchDrawingProfile} from './sketch-drawing.js';
import {drawingHolds} from './sketch-rules.js';
import {spaceHolds} from './space-rules.js';
import {makerValues,mapMakerValues} from './sketch-made.js';
import {isExactFaceName,PATTERN_GRID_ROW_STRIDE,PATTERN_POINT_COPY_BASE} from './exact-edge-references.js';
const onFace=()=>t('This sketch lies on a face. Extrude or cut it on that face (extrude or cut on a face), not as a body of its own.');
import type {Quantity, ParameterUnit} from './parameters.js';

/** A literal or bounded expression, never an executable script or a triangle index. */
export type FeatureScalar = number | string;
export type SketchPlane = 'XY' | 'XZ' | 'YZ';
/** Resolved flat face frame in the un-placed (shape) frame of `body` (document version 113). */
export interface SketchFaceFrame {body:string;origin:Vec3;u:Vec3;v:Vec3;n:Vec3;was:string}
/** Since document version 62 (face-sketch.ts): a flat face of a body, by its stable face name. Origin and directions
 * follow from the face by a fixed rule (faceSketchFrame); a sketch on a face is made solid by an exact `extrude` or `cut`. */
export interface SketchFacePlane {face:string;
  /** Since document version 95 (curved-sketch.ts): the sketch touches a curved face near this point, given in the frame of what made the face. */
  at?:[number,number,number];
  /** Since document version 113: cached flat face frame so patterns, pipes and sweeps follow a line drawn on a face. */
  frame?:SketchFaceFrame}
/** Since document version 83 (PLAN.md P44g): a reusable offset/angled construction plane. */
export interface DatumPlane {
  version:1;
  id:string;
  name:string;
  base:SketchPlane;
  offset:FeatureScalar;
  angleX?:FeatureScalar;
  angleY?:FeatureScalar;
  angleZ?:FeatureScalar;
}
/** A sketch lying on a reusable DatumPlane (document version 83). */
export interface SketchDatumPlane {datum:string}
/** Where a sketch lies: a principal plane, a flat face (version 62), or a datum plane (version 83). */
export type SketchPlacement = SketchPlane | SketchFacePlane | SketchDatumPlane;
export const isFacePlane=(plane:unknown):plane is SketchFacePlane=>!!plane&&typeof plane==='object'&&!Array.isArray(plane)&&typeof (plane as {face?:unknown}).face==='string';
export const isDatumPlane=(plane:unknown):plane is SketchDatumPlane=>!!plane&&typeof plane==='object'&&!Array.isArray(plane)&&typeof (plane as {datum?:unknown}).datum==='string';
export interface EvaluatedDatumTransform {base:SketchPlane;offset:number;rotation:Vec3;position:Vec3}
export function evaluateDatumPlane(datum:DatumPlane,doc:Pick<CadDocument,'parametric'>):EvaluatedDatumTransform {
  if(!record(datum)||datum.version!==1||!idOk(datum.id)||typeof datum.name!=='string'||!datum.name.trim()||datum.name.length>160||/[\u0000-\u001f]/.test(datum.name)||!['XY','XZ','YZ'].includes(datum.base))
    throw new Error(t('Invalid datum plane schema'));
  const offset=featureValue(datum.offset,doc);
  if(Math.abs(offset)>100000)throw new Error(t('Datum plane offset must be within 100000 mm'));
  const ax=datum.angleX===undefined?0:featureValue(datum.angleX,doc,'deg');
  const ay=datum.angleY===undefined?0:featureValue(datum.angleY,doc,'deg');
  const az=datum.angleZ===undefined?0:featureValue(datum.angleZ,doc,'deg');
  if([ax,ay,az].some(a=>Math.abs(a)>360))throw new Error(t('Datum plane tilt angle must be between -360° and 360°'));
  return {base:datum.base,offset,rotation:[ax,ay,az],position:sketchPoint(datum.base,0,0,offset)};
}
export type SketchPathAnchor = {vertexId:string; x:FeatureScalar; y:FeatureScalar};
/** The endpoint of one segment is driven from the preceding point in sketch coordinates. */
export type SketchPathSegmentConstraint={from:string; to:string; distance:FeatureScalar; direction:FeatureScalar};
export type SketchPathProfile = {
  kind:'path'; id:string; points:SketchPoint[]; bulges?:number[];
  vertexIds?:string[]; anchors?:SketchPathAnchor[]; segmentConstraints?:SketchPathSegmentConstraint[];
}&SketchDxfLayer&SketchDxfWidths;
export type SketchProfile =
  {kind:'rectangle'; id:string; width:FeatureScalar; depth:FeatureScalar} |
  ({kind:'circle'; id:string; radius:FeatureScalar; segments:number; center?:SketchPoint}&SketchDxfLayer) |
  SketchOutlineProfile |
  SketchPathProfile |
  SketchRegionProfile |
  SketchDrawingProfile |
  SpaceProfile;
/** A line that encloses nothing: a path, or a curve through space. */
export const isOpenProfile=(profile:SketchProfile):boolean=>profile.kind==='path'||profile.kind==='space';
/** Profiles are analytic design inputs. Rectangle closure/orthogonality and circle
 * closure are enforced by construction; a general constraint solver comes later. */
export interface ArtworkProfileLink {
 mode:'fill'|'stroke'|'centerline'; signature:string; sourceKey?:string; toleranceMm?:number; maxGapMm?:number;
}
export const artworkProfileKeyPattern=/^(paper|svg):[A-Za-z0-9_-][A-Za-z0-9_.:-]{0,119}$/;
export interface PlanarSketch {version:1; id:string; name:string; plane:SketchPlacement; profile:SketchProfile; artworkSourceId?:string; artworkProfile?:ArtworkProfileLink}
export interface ExtrusionFeature {kind:'extrusion'; featureVersion:1; sketchId:string; distance:FeatureScalar; symmetric:boolean}
export interface RevolutionFeature {
  kind:'revolution';
  featureVersion:1;
  sketchId:string;
  angle:FeatureScalar;
  axisOffset?:FeatureScalar;
  /** Document version 118: ID of a construction line curve inside a drawn sketch used as the revolve axis. */
  axisCurve?:string;
}
export interface MirrorFeature {
  kind:'mirror';
  source:string;
  plane:SketchPlane;
  offset:FeatureScalar;
}
export type PatternAxis='X'|'Y'|'Z';
export type LinearPatternSettings<T=FeatureScalar> = {
  mode:'linear';axis:PatternAxis;count:T;spacing:T;
  axis2?:PatternAxis;count2?:T;spacing2?:T;
};
export type PatternSettings<T=FeatureScalar> = LinearPatternSettings<T>
  |{mode:'circular';axis:PatternAxis;count:T;center:[T,T];sweep:T}
  |PathPatternSettings<T>|PointPatternSettings;
export const hasPatternGrid=(settings:object):boolean=>'axis2' in settings||'count2' in settings||'spacing2' in settings;
/** Copies along a line (document version 110): evenly over all of it, or `spacing` apart. */
export type PathPatternSettings<T=FeatureScalar> = {
  mode:'path';count:T;
  /** The sketch or curve they follow. */
  path:string;
  spacing?:T;
  /** Where on the line the first copy is, from its start. */
  start?:T;
  /** From the other end. */
  reverse?:true;
  /** Copies keep the direction of the first instead of turning with the line. */
  fixed?:true;
};
/** Each active point keeps its numeric copy identity, including through selection edits. */
export type PointPatternSettings={mode:'points';sketch:string;points:(string|null)[]};
const MAX_POINT_PATTERN_SLOTS=4096;

export function pointPatternSettings(sketch:string,selected:readonly string[],previous?:PointPatternSettings):PointPatternSettings{
  const kept=new Set(selected);
  const points=(previous?.points??[]).map(id=>previous?.sketch===sketch&&id!==null&&kept.delete(id)?id:null);
  return {mode:'points',sketch,points:[...points,...kept]};
}
export function patternSketchId(settings:PatternSettings):string|undefined{
  return settings.mode==='path'?settings.path:settings.mode==='points'?settings.sketch:undefined;
}
export function mapPatternSketch(settings:PatternSettings,map:(id:string)=>string):PatternSettings{
  if(settings.mode==='path')return {...settings,path:map(settings.path)};
  if(settings.mode==='points')return {...settings,sketch:map(settings.sketch)};
  return settings;
}
export interface PatternFeature {kind:'pattern';source:string;pattern:PatternSettings}
export function mapPatternScalars<T,U>(settings:PatternSettings<T>,map:(value:T)=>U):PatternSettings<U>{
  if(settings.mode==='points')return {...settings,points:[...settings.points]};
  if(settings.mode==='path'){const {spacing,start,...rest}=settings;return {...rest,count:map(settings.count),...(spacing===undefined?{}:{spacing:map(spacing)}),...(start===undefined?{}:{start:map(start)})};}
  const common={axis:settings.axis,count:map(settings.count)};
  if(settings.mode==='linear'){
    const {axis2,count2,spacing2}=settings;
    return {...common,mode:'linear',spacing:map(settings.spacing),
      ...(axis2===undefined?{}:{axis2}),
      ...(count2===undefined?{}:{count2:map(count2)}),
      ...(spacing2===undefined?{}:{spacing2:map(spacing2)})};
  }
  return {...common,mode:'circular',center:[map(settings.center[0]),map(settings.center[1])],sweep:map(settings.sweep)};
}
export function patternExpressions(settings:PatternSettings):string[]{
  if(settings.mode==='points')return [];
  const values=settings.mode==='path'?[settings.count,settings.spacing,settings.start]:settings.mode==='linear'?[settings.count,settings.spacing,settings.count2,settings.spacing2]:[settings.count,...settings.center,settings.sweep];
  return values.filter((value):value is string=>typeof value==='string');
}
function checkPatternSpacing(spacing:number,count:number){
  if(Math.abs(spacing)<.01||Math.abs(spacing)*(count-1)>1000000)
    throw new Error(t('Use a spacing of at least 0.01 mm in either direction and a total span of at most 1000000 mm'));
}
function evaluatePointPattern(node:PatternFeature&{id:string},settings:PointPatternSettings,doc:CadDocument,faceFrame?:FaceFrame){
  const sketch=typeof settings.sketch==='string'&&Object.hasOwn(doc.sketches??{},settings.sketch)?doc.sketches![settings.sketch]:undefined;
  if(sketch?.profile.kind!=='drawing')throw new Error(t('Choose a drawn sketch for the copies'));
  if(isFacePlane(sketch.plane)&&sketch.plane.at)throw new Error(t('Sketch-point patterns require a flat sketch'));
  const slots=settings.points;
  if(!Array.isArray(slots)||slots.length>MAX_POINT_PATTERN_SLOTS||!Object.keys(settings).every(key=>['mode','sketch','points'].includes(key)))
    throw new Error(t('Invalid sketch-point pattern settings'));
  const points=slots.filter(id=>id!==null);
  if(points.length<2||points.length>64)throw new Error(t('Choose 2 to 64 sketch points for the copies'));
  if(new Set(points).size!==points.length)throw new Error(t('Choose each sketch point only once'));
  const {origin,u,v}=sketchPlaneFrame(doc,sketch.plane,faceFrame,node.id),source=doc.nodes[node.source].transform.position;
  const copies:{index:number;offset:Vec3}[]=[];
  for(const [index,id] of slots.entries()){
    if(id===null)continue;
    if(typeof id!=='string'||!Object.hasOwn(sketch.profile.points,id))throw new Error(t`Sketch point ${String(id)} is missing in ${sketch.name}`);
    const [x,y]=sketch.profile.points[id];
    const offset=origin.map((at,i)=>at+x*u[i]+y*v[i]-source[i]) as Vec3;
    if(copies.some(copy=>Math.hypot(...offset.map((at,i)=>at-copy.offset[i]))<1e-6))
      throw new Error(t('The chosen sketch points must have distinct positions'));
    copies.push({index:PATTERN_POINT_COPY_BASE+index,offset});
  }
  return {mode:'points' as const,count:copies.length,copies};
}

export function evaluatePattern(node:PatternFeature&{id:string},doc:CadDocument,faceFrame?:FaceFrame){
  try{
    const settings=node.pattern;
    if(record(settings)&&settings.mode==='points')return evaluatePointPattern(node,settings,doc,faceFrame);
    if(record(settings)&&settings.mode==='path'){
      const {path,spacing,start,reverse,fixed}=settings,sketch=typeof path==='string'&&Object.hasOwn(doc.sketches??{},path)?doc.sketches![path]:undefined,count=featureValue(settings.count,doc,'scalar');
      if(!sketch)throw new Error(t('Choose a line for the copies'));
      if(!Object.keys(settings).every(key=>['mode','count','path','spacing','start','reverse','fixed'].includes(key))||reverse!==undefined&&reverse!==true||fixed!==undefined&&fixed!==true)throw new Error(t('Choose a pattern type and an X, Y or Z axis'));
      if(!Number.isInteger(count)||count<2||count>64)throw new Error(t('Pattern count must be a whole number from 2 to 64'));
      return {mode:'path' as const,count,moves:movesAlong(sketchCurve(doc,sketch,faceFrame,node.id).path,{count,...(spacing===undefined?{}:{spacing:featureValue(spacing,doc)}),...(start===undefined?{}:{start:featureValue(start,doc)}),reverse,fixed})};
    }
    if(!record(settings)||!['linear','circular'].includes(settings.mode)||!['X','Y','Z'].includes(settings.axis))
      throw new Error(t('Choose a pattern type and an X, Y or Z axis'));
    const axis=['X','Y','Z'].indexOf(settings.axis);
    const count=featureValue(settings.count,doc,'scalar');
    if(!Number.isInteger(count)||count<2||count>64)throw new Error(t('Pattern count must be a whole number from 2 to 64'));
    if(settings.mode==='linear'){
      const spacing=featureValue(settings.spacing,doc);
      checkPatternSpacing(spacing,count);
      let axis2=-1,rows=1,spacing2=0;
      if(hasPatternGrid(settings)){
        axis2=['X','Y','Z'].indexOf(settings.axis2??'');
        if(axis2<0||axis2===axis)throw new Error(t('Choose a different second pattern axis'));
        if(settings.count2===undefined||settings.spacing2===undefined)throw new Error(t('Enter a count and spacing for the second pattern axis'));
        rows=featureValue(settings.count2,doc,'scalar');
        if(!Number.isInteger(rows)||rows<2||rows>64)throw new Error(t('Pattern count must be a whole number from 2 to 64'));
        if(count*rows>64)throw new Error(t('A grid pattern can have at most 64 total instances'));
        spacing2=featureValue(settings.spacing2,doc);
        checkPatternSpacing(spacing2,rows);
      }
      const copies:{index:number;offset:Vec3}[]=[];
      for(let row=0;row<rows;row++){
        for(let column=0;column<count;column++){
          const offset:Vec3=[0,0,0];
          offset[axis]=column*spacing||0;
          if(axis2>=0)offset[axis2]=row*spacing2||0;
          copies.push({index:row*PATTERN_GRID_ROW_STRIDE+column,offset});
        }
      }
      return {mode:'linear' as const,axis,count:copies.length,spacing,copies};
    }
    if(hasPatternGrid(settings))throw new Error(t('A second pattern axis requires a linear pattern'));
    if(!Array.isArray(settings.center)||settings.center.length!==2)throw new Error(t('Enter two coordinates for the pattern center'));
    const center:Vec3=[0,0,0];
    const perpendicular=[0,1,2].filter(index=>index!==axis);
    perpendicular.forEach((index,i)=>{center[index]=featureValue(settings.center[i],doc);});
    if(center.some(value=>Math.abs(value)>100000))throw new Error(t('Pattern center must be within 100000 mm on each axis'));
    const sweep=featureValue(settings.sweep,doc,'deg');
    if(Math.abs(sweep)<.1||Math.abs(sweep)>360)throw new Error(t('Sweep magnitude must be between 0.1° and 360°'));
    return {mode:'circular' as const,axis,count,center,sweep};
  }catch(error){
    throw new FeatureEvaluationError({source:'feature',id:node.id,message:error instanceof Error?error.message:String(error)});
  }
}
export function evaluateMirror(node:MirrorFeature&{id:string},doc:CadDocument){
  try{
    const axis=(['YZ','XZ','XY'] as const).indexOf(node.plane);
    if(axis<0)throw new Error(t('Choose XY, XZ or YZ as the mirror plane'));
    const offset=featureValue(node.offset,doc);
    if(Math.abs(offset)>100000)throw new Error(t('Mirror offset must be between -100000 and 100000 mm'));
    return {axis,offset};
  }catch(error){
    throw new FeatureEvaluationError({source:'feature',id:node.id,message:error instanceof Error?error.message:String(error)});
  }
}
export function isSketchFeature(node:CadDocument['nodes'][string]):node is CadDocument['nodes'][string] & (ExtrusionFeature|RevolutionFeature) {
  return node.kind==='extrusion'||node.kind==='revolution';
}
export interface FeatureDiagnostic {source:'sketch'|'feature'; id:string; message:string; code?:string}
export class FeatureEvaluationError extends Error {
  readonly code?:string;
  constructor(readonly diagnostic:FeatureDiagnostic) {super(t`${diagnostic.source === 'sketch' ? t('sketch') : t('feature')} ${diagnostic.id}: ${diagnostic.message}`);this.name='FeatureEvaluationError';this.code=diagnostic.code;}
}
const idOk=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export function featureValue(input:FeatureScalar,doc:Pick<CadDocument,'parametric'>,unit:ParameterUnit='mm'):number {
  if(typeof input==='number'){if(!Number.isFinite(input)||Math.abs(input)>1e6)throw new Error(t('Literal exceeds the finite design range'));return input;}
  const values=doc.parametric?evaluateParameters(doc.parametric):Object.create(null) as Record<string,Quantity>;
  const q=evaluateExpression(input,name=>{if(!Object.hasOwn(values,name))throw new Error(t`Unknown parameter “${name}”`);return values[name];});
  const length=unit==='mm'?1:0,angle=unit==='deg'?1:0;
  if((q.length!==0||q.angle!==0)&&(q.length!==length||q.angle!==angle))throw new Error(t`Expression must produce ${unit}`);
  if(Math.abs(q.value)>1e6)throw new Error(t('Expression exceeds the finite design range'));return q.value;
}
/** Resolve point locks and directed segment dimensions in authoring order. */
export function resolveSketchPath(profile:SketchPathProfile,doc:Pick<CadDocument,'parametric'>):SketchPoint[] {
  const {points,vertexIds,anchors,segmentConstraints}=profile;
  if(vertexIds===undefined&&anchors===undefined&&segmentConstraints===undefined)return points;
  const invalidLocks=()=>new Error(t('Invalid path point locks.'));
  const invalidSegments=()=>new Error(t('Invalid path segment constraints. Each constraint must link consecutive points.'));
  if(!Array.isArray(points)||points.length>256||!Array.from(points).every(isSketchPoint)||!Array.isArray(vertexIds)||vertexIds.length!==points.length||
    !Array.from(vertexIds).every(idOk)||new Set(vertexIds).size!==vertexIds.length)throw segmentConstraints===undefined?invalidLocks():invalidSegments();
  if(anchors!==undefined&&(!Array.isArray(anchors)||!anchors.length||anchors.length>points.length))throw invalidLocks();
  if(segmentConstraints!==undefined&&(!Array.isArray(segmentConstraints)||!segmentConstraints.length||segmentConstraints.length>=points.length))throw invalidSegments();
  if(anchors===undefined&&segmentConstraints===undefined)throw invalidLocks();
  const indices=new Map(vertexIds.map((id,index)=>[id,index]));
  const resolved=points.slice();
  const locked=new Set<string>();
  const scalar=(value:unknown)=>typeof value==='number'||typeof value==='string';
  for(const anchor of anchors??[]){
    if(!record(anchor)||!indices.has(anchor.vertexId)||locked.has(anchor.vertexId)||![anchor.x,anchor.y].every(scalar))throw invalidLocks();
    locked.add(anchor.vertexId);
    resolved[indices.get(anchor.vertexId)!]=[featureValue(anchor.x,doc),featureValue(anchor.y,doc)];
  }
  const drivers=new Map<number,SketchPathSegmentConstraint>();
  for(const constraint of segmentConstraints??[]){
    if(!record(constraint)||![constraint.distance,constraint.direction].every(scalar))throw invalidSegments();
    const from=indices.get(constraint.from),to=indices.get(constraint.to);
    if(from===undefined||to!==from+1)throw invalidSegments();
    if(locked.has(constraint.to)||drivers.has(to))throw new Error(t('A point can have only one driver. Remove its lock or its other segment constraint.'));
    drivers.set(to,constraint);
  }
  for(let to=1;to<resolved.length;to++){
    const driver=drivers.get(to);
    if(!driver)continue;
    const length=dimension(driver.distance,doc),degrees=featureValue(driver.direction,doc,'deg')%360;
    const quarter=((degrees%360+360)%360)/90;
    const radians=degrees*Math.PI/180;
    const [u,v]=Number.isInteger(quarter)?[[1,0],[0,1],[-1,0],[0,-1]][quarter]:[Math.cos(radians),Math.sin(radians)];
    const [x,y]=resolved[to-1];
    const point:SketchPoint=[x+u*length,y+v*length];
    if(!isSketchPoint(point))throw new Error(t('The driven point lies outside the sketch coordinate range.'));
    resolved[to]=point;
  }
  return resolved;
}

export function closePathProfile(profile:SketchPathProfile,doc:Pick<CadDocument,'parametric'>):Extract<SketchProfile,{kind:'outline'}> {
  const outline=structuredClone({kind:'outline' as const,id:profile.id,points:resolveSketchPath(profile,doc)});
  return {...outline,...(profile.bulges?{bulges:[...profile.bulges]}:{}),...sketchDxfLayerFields(profile),...(profile.dxfWidths?{dxfWidths:structuredClone(profile.dxfWidths)}:{})};
}

function dimension(input:FeatureScalar,doc:Pick<CadDocument,'parametric'>):number {const v=featureValue(input,doc);if(v<.01||v>100000)throw new Error(t('Dimension must be between 0.01 and 100000 mm'));return v;}
export function evaluateSketch(sketch:PlanarSketch,doc:Pick<CadDocument,'parametric'>):{contour:SketchPoint[];holes?:SketchPoint[][];/** Further separate shapes of a drawn sketch. */islands?:{contour:SketchPoint[];holes:SketchPoint[][]}[];loopIds?:string[];edgeIds:string[]} {
  try {
    if(!record(sketch)||sketch.version!==1||!idOk(sketch.id)||typeof sketch.name!=='string'||!sketch.name.trim()||sketch.name.length>160||/[\u0000-\u001f]/.test(sketch.name)||!(['XY','XZ','YZ'].includes(sketch.plane as string)||isFacePlane(sketch.plane)&&validFacePlane(sketch.plane)||isDatumPlane(sketch.plane)&&idOk(sketch.plane.datum)&&Object.keys(sketch.plane).length===1)||!record(sketch.profile)||!idOk(sketch.profile.id))throw new Error(t('Invalid sketch schema'));
    const p=sketch.profile;
    if(p.kind==='drawing'){checkSketchDrawing(p);return evaluateDrawing(p);}
    // Seen straight onto its plane.
    if(p.kind==='space'){checkSpaceProfile(p);if(isFacePlane(sketch.plane))throw new Error(t('A curve through space lies over a principal plane or a datum plane.'));return {contour:pathPoints(spacePath(p,v=>featureValue(v,doc))).map(([x,y])=>[x,y]),edgeIds:[]};}
    if(p.kind==='outline'||p.kind==='circle'||p.kind==='path')checkSketchDxfLayer(p);
    if(p.kind==='region')return evaluateSketchRegion(p.loops, value => featureValue(value, doc));
    if(p.kind==='rectangle') {const w=dimension(p.width,doc)/2,d=dimension(p.depth,doc)/2;return {contour:[[-w,-d],[w,-d],[w,d],[-w,d]],edgeIds:['bottom','right','top','left'].map(side=>`${p.id}:${side}`)};}
    if(p.kind==='outline'||p.kind==='path')checkSketchDxfWidths(p,p.kind==='outline');
    if(p.kind==='path')return {contour:sketchPath(resolveSketchPath(p,doc),p.bulges),edgeIds:p.points.slice(0,-1).map((_,i)=>`${p.id}:edge-${i}`)};
    if(p.kind==='outline') {const contour=sketchOutline(p.points,p.bulges);return {contour,edgeIds:p.points.map((_,i)=>`${p.id}:edge-${i}`)};}
    if(p.kind==='circle') {const center=p.center??[0,0];if(!isSketchPoint(center))throw new Error(t('Circle center must be within 100000 mm of the sketch origin.'));const r=dimension(p.radius,doc);if(!Number.isInteger(p.segments)||p.segments<12||p.segments>256)throw new Error(t('Circle segments must be an integer between 12 and 256'));return {contour:Array.from({length:p.segments},(_,i)=>[center[0]+r*Math.cos(i*2*Math.PI/p.segments),center[1]+r*Math.sin(i*2*Math.PI/p.segments)]),edgeIds:[`${p.id}:circumference`]};}
    throw new Error(t('Unsupported sketch profile version or kind'));
  } catch(error){throw new FeatureEvaluationError({source:'sketch',id:sketch?.id??'unknown',message:error instanceof Error?error.message:String(error)});}
}
export function evaluateExtrusion(node:ExtrusionFeature&{id:string},doc:CadDocument) {
  try {
    if(node.featureVersion!==1)throw new Error(t('Unsupported extrusion definition version'));
    if(typeof node.sketchId!=='string'||!Object.hasOwn(doc.sketches??{},node.sketchId)||typeof node.symmetric!=='boolean')throw new Error(t('Extrusion requires an existing sketch and a symmetric flag'));
    const sketch=doc.sketches![node.sketchId];
    if(isOpenProfile(sketch.profile))throw new Error(t('Close the sketch path before creating a solid.'));
    const rawPlane=sketch.plane;if(isFacePlane(rawPlane))throw new Error(onFace());
    let plane:SketchPlane,datumTransform:EvaluatedDatumTransform|undefined;
    if(isDatumPlane(rawPlane)){
      const datum=doc.datumPlanes?.[rawPlane.datum];
      if(!datum)throw new Error(t`Datum plane not found: ${rawPlane.datum}`);
      datumTransform=evaluateDatumPlane(datum,doc);
      plane=datumTransform.base;
    }else plane=rawPlane;
    const profile=evaluateSketch(sketch,doc),distance=dimension(node.distance,doc);
    return {...profile,plane,datumTransform,distance,start:node.symmetric?-distance/2:0};
  } catch(error){if(error instanceof FeatureEvaluationError)throw error;throw new FeatureEvaluationError({source:'feature',id:node.id,message:error instanceof Error?error.message:String(error)});}
}
export interface RevolveAxis2D {
  readonly origin:[number,number];
  readonly dir:[number,number];
  readonly radial:[number,number];
  readonly angleDeg:number;
}
export interface RevolveConstructionLine {
  readonly id:string;
  readonly a:[number,number];
  readonly b:[number,number];
  readonly axis:RevolveAxis2D;
}
function constructionLineAxis(a:readonly [number,number],b:readonly [number,number]):RevolveAxis2D|undefined{
  const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
  if(!(len>1e-6))return undefined;
  const ux=dx/len,uy=dy/len;
  // Rotating (p - a) by angleDeg = atan2(ux, uy) maps dir (ux, uy) -> (0, 1) and radial (uy, -ux) -> (1, 0).
  return {origin:[a[0],a[1]],dir:[ux,uy],radial:[uy,-ux],angleDeg:Math.atan2(ux,uy)*180/Math.PI};
}
/** Valid construction lines inside a drawn sketch that keep the closed profile on one side of the line. */
export function revolveConstructionLines(sketch:PlanarSketch,doc:Pick<CadDocument,'parametric'>):RevolveConstructionLine[]{
  if(sketch.profile.kind!=='drawing')return [];
  let points:readonly (readonly [number,number])[];
  try{const ev=evaluateSketch(sketch,doc);points=[ev.contour,...(ev.islands??[]).map(i=>i.contour)].flat();}catch{return [];}
  if(!points.length)return [];
  const out:RevolveConstructionLine[]=[];
  for(const curve of sketch.profile.curves){
    if(!curve.construction||curve.kind!=='line')continue;
    const a=sketch.profile.points[curve.from],b=sketch.profile.points[curve.to];
    if(!a||!b)continue;
    const axis=constructionLineAxis(a,b);if(!axis)continue;
    let min=Infinity,max=-Infinity;
    for(const [x,y] of points){const u=(x-a[0])*axis.radial[0]+(y-a[1])*axis.radial[1];if(u<min)min=u;if(u>max)max=u;}
    if(min<-1e-8&&max>1e-8)continue;
    out.push({id:curve.id,a:[a[0],a[1]],b:[b[0],b[1]],axis});
  }
  return out;
}
/** Whether a revolution feature requires document version 118 (construction-line axis or flat face sketch). */
export const needsRevolveAxisOrFaceVersion=(node:Pick<RevolutionFeature,'axisCurve'|'sketchId'>,doc:Pick<CadDocument,'sketches'>):boolean=>
  node.axisCurve!==undefined||isFacePlane(doc.sketches?.[node.sketchId]?.plane);
/** Revolves a closed sketch around sketch X = axisOffset (default: profile min X) or a construction line (`axisCurve`, v118), on a plane, datum plane, or flat face (v118). */
export function evaluateRevolution(node:RevolutionFeature&{id:string},doc:CadDocument,faceFrame?:FaceFrame) {
  try {
    if(node.featureVersion!==1||typeof node.sketchId!=='string'||!Object.hasOwn(doc.sketches??{},node.sketchId))
      throw new Error(t('Revolution requires an existing sketch'));
    const sketch=doc.sketches![node.sketchId];
    if(isOpenProfile(sketch.profile))throw new Error(t('Close the sketch path before creating a solid.'));
    if(node.axisCurve!==undefined&&node.axisOffset!==undefined)
      throw new Error(t('Choose either a construction line or an axis offset, not both'));
    const rawPlane=sketch.plane;
    if(isFacePlane(rawPlane)&&rawPlane.at)throw new Error(t('Only a closed sketch on a flat face can be revolved.'));
    let plane:SketchPlane='XY',datumTransform:EvaluatedDatumTransform|undefined;
    if(isDatumPlane(rawPlane)){
      const datum=doc.datumPlanes?.[rawPlane.datum];
      if(!datum)throw new Error(t`Datum plane not found: ${rawPlane.datum}`);
      datumTransform=evaluateDatumPlane(datum,doc);
      plane=datumTransform.base;
    }else if(!isFacePlane(rawPlane)){
      plane=rawPlane;
    }
    const profile=evaluateSketch(sketch,doc);
    const angle=featureValue(node.angle,doc,'deg');
    if(Math.abs(angle)<.1||Math.abs(angle)>360)throw new Error(t('Sweep magnitude must be between 0.1° and 360°'));
    const pts=[profile.contour,...(profile.islands??[]).map(island=>island.contour)].flat();
    let axisOffset=0;
    let axis2d:RevolveAxis2D|undefined;
    if(node.axisCurve!==undefined){
      if(typeof node.axisCurve!=='string'||!node.axisCurve||sketch.profile.kind!=='drawing')
        throw new Error(t('Choose a construction line inside a drawn sketch as the revolve axis'));
      const curve=sketch.profile.curves.find(c=>c.id===node.axisCurve&&c.kind==='line'&&c.construction);
      if(!curve||curve.kind!=='line')throw new Error(t('The revolve axis must be a construction line in the sketch'));
      const a=sketch.profile.points[curve.from],b=sketch.profile.points[curve.to];
      const built=a&&b?constructionLineAxis(a,b):undefined;
      if(!built)throw new Error(t('The revolve axis construction line has no length'));
      let min=Infinity,max=-Infinity;
      for(const [x,y] of pts){const u=(x-built.origin[0])*built.radial[0]+(y-built.origin[1])*built.radial[1];if(u<min)min=u;if(u>max)max=u;}
      if(min<-1e-8&&max>1e-8)throw new Error(t('Revolved profiles must stay on one side of the radial axis'));
      axis2d=built;
    }else{
      const radial=pts.map(point=>point[0]);
      const min=Math.min(...radial),max=Math.max(...radial);
      axisOffset=node.axisOffset===undefined?min:featureValue(node.axisOffset,doc);
      if(Math.abs(axisOffset)>100000)throw new Error(t('Axis must be within 100000 mm of the sketch origin'));
      if(min<axisOffset-1e-8&&max>axisOffset+1e-8)throw new Error(t('Revolved profiles must stay on one side of the radial axis'));
    }
    let revolveFrame:FaceFrame|undefined;
    if(isFacePlane(rawPlane)||axis2d){
      const base=sketchPlaneFrame(doc,rawPlane,faceFrame,node.id);
      const ax:RevolveAxis2D=axis2d??{origin:[axisOffset,0],dir:[0,1],radial:[1,0],angleDeg:0};
      const origin:Vec3=[0,1,2].map(i=>base.origin[i]+ax.origin[0]*base.u[i]+ax.origin[1]*base.v[i]) as Vec3;
      const u:Vec3=[0,1,2].map(i=>ax.radial[0]*base.u[i]+ax.radial[1]*base.v[i]) as Vec3;
      const v:Vec3=[-base.n[0],-base.n[1],-base.n[2]];
      const n:Vec3=[0,1,2].map(i=>ax.dir[0]*base.u[i]+ax.dir[1]*base.v[i]) as Vec3;
      revolveFrame={origin,u,v,n};
      if(!axis2d)axis2d=ax;
    }
    return {...profile,plane,datumTransform,angle,axisOffset,axis2d,revolveFrame};
  }catch(error){
    if(error instanceof FeatureEvaluationError)throw error;
    throw new FeatureEvaluationError({source:'feature',id:node.id,message:error instanceof Error?error.message:String(error)});
  }
}
export function checkSketchCollection(doc:CadDocument){
  if(doc.sketches!==undefined&&(doc.version<3||!record(doc.sketches)||Object.keys(doc.sketches).length>256))
    throw new Error(t('Sketches require document version 3 and at most 256 sketches'));
}
export function checkDatumPlanes(doc:CadDocument){
  if(doc.datumPlanes!==undefined){
    if(doc.version<DATUM_AND_CODE_POSTOP_DOCUMENT_VERSION||!record(doc.datumPlanes)||Object.keys(doc.datumPlanes).length>128)
      throw new Error(t('Datum planes require document version 83 and at most 128 planes'));
    for(const [id,datum] of Object.entries(doc.datumPlanes)){
      if(!idOk(id)||datum.id!==id)throw new Error(t('Invalid datum plane identity'));
      evaluateDatumPlane(datum,doc);
    }
  }
}
export function checkFeatures(doc:CadDocument) {
  checkDatumPlanes(doc);
  checkSketchCollection(doc);
  if(doc.sketches!==undefined){
    for(const [id,sketch] of Object.entries(doc.sketches)){
      if(!idOk(id)||sketch.id!==id)throw new Error(t('Invalid sketch identity'));
      if(sketch.artworkSourceId!==undefined&&(doc.version<39||typeof sketch.artworkSourceId!=='string'||
         !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(sketch.artworkSourceId)))
        throw new Error(t('Invalid sketch artwork link'));
      const source=sketch.artworkProfile;
      const validTolerance=(value:unknown)=>value===undefined||typeof value==='number'&&value>=.01&&value<=10;
      if(source!==undefined&&(doc.version<40||!sketch.artworkSourceId||!record(source)||
         !['fill','stroke','centerline'].includes(source.mode)||
         (source.mode==='centerline')!==(sketch.profile?.kind==='path')||
         typeof source.signature!=='string'||!/^\d{1,8}:\d{1,10}:\d{1,10}$/.test(source.signature)||
         source.sourceKey!==undefined&&(typeof source.sourceKey!=='string'||!artworkProfileKeyPattern.test(source.sourceKey))||
         !validTolerance(source.toleranceMm)||!validTolerance(source.maxGapMm)||
         source.mode!=='fill'&&source.maxGapMm!==undefined))
        throw new Error(t('Invalid sketch artwork link'));
      if(isFacePlane(sketch.plane)&&doc.version<FACE_SKETCH_DOCUMENT_VERSION)throw new Error(t('Sketches on a face require document version 62'));
      if(isFacePlane(sketch.plane)&&sketch.plane.at!==undefined&&doc.version<CURVED_SKETCH_DOCUMENT_VERSION)throw new Error(t('Sketches on a curved face require document version 95'));
      if(isFacePlane(sketch.plane)&&sketch.plane.frame!==undefined&&doc.version<FACE_PATH_DOCUMENT_VERSION)throw new Error(t('Paths on a face require document version 113'));
      if(isDatumPlane(sketch.plane)){
        if(doc.version<DATUM_AND_CODE_POSTOP_DOCUMENT_VERSION)throw new Error(t('Sketches on a datum plane require document version 83'));
        if(!doc.datumPlanes||!Object.hasOwn(doc.datumPlanes,sketch.plane.datum))throw new Error(t`Datum plane not found: ${sketch.plane.datum}`);
      }
      if(sketch.profile?.kind==='space'){
        if(doc.version<SPACE_CURVE_DOCUMENT_VERSION)throw new Error(t('Curves through space require document version 98'));
        if(doc.version<SPACE_RULES_DOCUMENT_VERSION&&hasSpaceRules(sketch.profile))throw new Error(t('Rules of curves through space, and lines laid on in parts, require document version 99'));
        if(doc.version<EDGE_LINE_DOCUMENT_VERSION&&hasEdgeLine(sketch.profile))throw new Error(t('Lines along edges of a body require document version 105'));
        if(doc.version<MEETING_CURVES_DOCUMENT_VERSION&&(sketch.profile.meets!==undefined||hasSpaceWays(sketch.profile)))throw new Error(t('Curves where two bodies meet, and directions at points of curves, require document version 100'));
        checkSpaceProfile(sketch.profile);if(!spaceHolds(sketch.profile,doc))throw new Error(t`${sketch.name}: its rules do not hold. Solve the sketch before saving.`);
        const from=sketch.profile.on?.sketch;if(from!==undefined&&doc.sketches[from]?.profile?.kind==='space')throw new Error(t('Only a line of a flat sketch can be laid onto a body.'));
      }
      if(sketch.profile?.kind==='path'){
      if(doc.version<15)throw new Error(t('Open sketch paths require document version 15'));
      if(doc.version<28&&sketch.profile.segmentConstraints!==undefined)throw new Error(t('Path segment constraints require document version 28'));
      if(doc.version<16&&(sketch.profile.anchors!==undefined||sketch.profile.vertexIds!==undefined))throw new Error(t('Path point locks require document version 16'));
    }
    if(sketch.profile?.kind==='drawing'){
      // A drawn sketch may still be open: only what is made of it needs a closed area.
      if(doc.version<DRAWN_SKETCH_DOCUMENT_VERSION)throw new Error(t('Drawn sketches require document version 92'));
      if(sketch.profile.made!==undefined&&doc.version<SKETCH_MAKERS_DOCUMENT_VERSION)throw new Error(t('Patterns, curves with handles and text in drawn sketches require document version 93'));
      if(doc.version<TEXT_ALONG_DOCUMENT_VERSION&&hasTextAlong(sketch.profile))throw new Error(t('Text along lines in drawn sketches requires document version 96'));
      if(doc.version<OTHER_BODY_EDGES_DOCUMENT_VERSION&&otherBodies(sketch.profile).length)throw new Error(t('Edges of other bodies in drawn sketches require document version 97'));
      checkSketchDrawing(sketch.profile);evaluateSketch({...sketch,profile:{kind:'circle',id:sketch.profile.id,radius:1,segments:12}},doc);
      if(!drawingHolds(sketch.profile,doc))throw new Error(t`${sketch.name}: its rules do not hold. Solve the sketch before saving.`);
      continue;
    }
    evaluateSketch(sketch,doc);checkDrawingVertexIds(sketch.profile,doc.version);
    if(sketch.profile.kind==='region'&&sketch.profile.edgeMatches!==undefined){
      if(doc.version<38)throw new Error(t('Region edge length matches require document version 38'));
      if(!regionEdgeLengthsMatch(sketch.profile))throw new Error(t('Solve region edge matches before saving.'));
    }
    if(sketch.profile.kind==='region'&&sketch.profile.placements!==undefined){
      if(doc.version<36)throw new Error(t('Region loop positions require document version 36'));
      if(doc.version<37&&Array.isArray(sketch.profile.placements)&&sketch.profile.placements.some(
        placement=>placement?.referenceEdge!==undefined||placement?.targetEdge!==undefined))
        throw new Error(t('Region edge anchors require document version 37'));
      if(positionRegionLoops(sketch.profile,value=>featureValue(value,doc))!==sketch.profile)
        throw new Error(t('Region loop positions do not match the saved geometry.'));
    }
    for(const outline of sketchOutlineProfiles(sketch.profile)){
      if(outline.relations===undefined)continue;
      if(sketch.profile.kind==='region'&&doc.version<35)throw new Error(t('Region outline constraints require document version 35'));
      if(doc.version<31)throw new Error(t('Outline constraints require document version 31'));
      const relations=outlineRelationsForSolve(outline,length=>featureValue(length,doc),angle=>featureValue(angle,doc,'deg'));
      if(doc.version<32&&relations.some(relation=>relation.kind==='radius'))throw new Error(t('Driving arc radii require document version 32'));
      if(doc.version<33&&relations.some(relation=>relation.kind==='tangent'))throw new Error(t('Arc tangency requires document version 33'));
      if(doc.version<34&&relations.some(relation=>relation.kind==='arc-tangent'))throw new Error(t('Arc-to-arc tangency requires document version 34'));
      if(doc.version<EXTENDED_SKETCH_CONSTRAINTS_DOCUMENT_VERSION&&needsExtendedSketchConstraintsVersion(relations))throw new Error(t('Extended sketch constraints require document version 76'));
    }
   }}
  checkFollowedBodies(doc);
  for(const node of Object.values(doc.nodes)){
    if(node.kind==='extrusion'){if(doc.version<3)throw new Error(t('Extrusion features require document version 3'));evaluateExtrusion(node,doc);}
    else if(node.kind==='mirror')evaluateMirror(node,doc);
    else if(node.kind==='pattern')evaluatePattern(node,doc);
    else if(node.kind==='exact-feature'){const settings=evaluateExactFeature(node,doc);if(settings.sketchId)checkFaceSketchFeature(doc,settings.sketchId,node.name);}
    else if(node.kind==='revolution'){
      if(doc.version<12)throw new Error(t('Revolution features require document version 12'));
      if(doc.version<REVOLVE_AXIS_AND_FACE_DOCUMENT_VERSION&&needsRevolveAxisOrFaceVersion(node,doc))
        throw new Error(t('Construction-line and face-sketch revolutions require document version 118'));
      evaluateRevolution(node,doc);
    }
  }
}
export function sketchFeatureExpressions(node:ExtrusionFeature|RevolutionFeature):string[] {
  return (node.kind==='extrusion'?[node.distance]:[node.angle,node.axisOffset]).filter((value):value is string=>typeof value==='string');
}
export function sketchExpressions(sketch:PlanarSketch):string[] {
  const profile=sketch.profile;
  const outlineValues=(outline:SketchOutlineProfile)=>(outline.relations??[]).flatMap(relation=>
    relation.kind==='length'?[relation.length]:relation.kind==='radius'?[relation.radius]:relation.kind==='angle'?[relation.angle]:[]);
  const values=profile.kind==='rectangle'?[profile.width,profile.depth]:
    profile.kind==='circle'?[profile.radius]:
    profile.kind==='path'?[...(profile.anchors??[]).flatMap(anchor=>[anchor.x,anchor.y]),
      ...(profile.segmentConstraints??[]).flatMap(constraint=>[constraint.distance,constraint.direction])]:
    profile.kind==='drawing'?[...(profile.rules??[]).flatMap(rule=>'value' in rule?[rule.value]:[]),...(profile.made??[]).flatMap(makerValues)]:
    profile.kind==='space'?spaceScalars(profile):
    profile.kind==='outline'?outlineValues(profile):
    profile.kind==='region'?[...profile.loops.flatMap(loop=>loop.kind==='circle'?[...loop.center,loop.radius]:outlineValues(loop)),
      ...(profile.placements??[]).flatMap(placement=>placement.offset)]:[];
  return values.filter((value):value is string=>typeof value==='string');
}
export function rewriteSketchExpressions(sketch:PlanarSketch,rewrite:(s:string)=>string) {
  const transform=(value:FeatureScalar)=>typeof value==='string'?rewrite(value):value;
  const profile=sketch.profile;
  if(profile.kind==='rectangle'){
    profile.width=transform(profile.width);
    profile.depth=transform(profile.depth);
  }else if(profile.kind==='circle'){
    profile.radius=transform(profile.radius);
  }else if(profile.kind==='drawing'){
    for(const rule of profile.rules??[])if('value' in rule)rule.value=transform(rule.value);
    for(const maker of profile.made??[])mapMakerValues(maker,transform);
  }else if(profile.kind==='space')mapSpaceScalars(profile,transform);
  else if(profile.kind==='path'){
    for(const anchor of profile.anchors??[]){
      anchor.x=transform(anchor.x);
      anchor.y=transform(anchor.y);
    }
    for(const constraint of profile.segmentConstraints??[]){
      constraint.distance=transform(constraint.distance);
      constraint.direction=transform(constraint.direction);
    }
  }
  for(const outline of sketchOutlineProfiles(profile)){
    for(const relation of outline.relations??[]){
      if(relation.kind==='length')relation.length=transform(relation.length);
      if(relation.kind==='radius')relation.radius=transform(relation.radius);
      if(relation.kind==='angle')relation.angle=transform(relation.angle);
    }
  }
  if(profile.kind==='region'){
    for(const placement of profile.placements??[])placement.offset=[transform(placement.offset[0]),transform(placement.offset[1])];
    for(const loop of profile.loops){
      if(loop.kind!=='circle')continue;
      loop.center=[transform(loop.center[0]),transform(loop.center[1])];
      loop.radius=transform(loop.radius);
    }
  }
}
/** Semantic references deliberately cover only analytic construction here. They
 * are not promises that arbitrary B-rep faces survive a topology change. */
export type DesignReference = {kind:'sketch-profile';sketchId:string;profileId:string}|{kind:'feature-output';featureId:string};
export function resolveDesignReference(doc:CadDocument,reference:DesignReference):PlanarSketch|CadDocument['nodes'][string] {
  if(reference.kind==='sketch-profile'){const sketch=doc.sketches?.[reference.sketchId];if(!sketch||sketch.profile.id!==reference.profileId)throw new Error(t('Sketch reference is no longer available'));return sketch;}
  if(reference.kind!=='feature-output'||!Object.hasOwn(doc.nodes,reference.featureId))throw new Error(t('Feature output reference is no longer available'));return doc.nodes[reference.featureId];
}
export interface DesignGraphEntry {key:string;id:string;kind:'parameter'|'sketch'|'feature';label:string;dependencies:string[]}
/** Derived from canonical definitions, never a second mutable feature history. */
export function designGraph(doc:CadDocument):DesignGraphEntry[] {
  const values=doc.parametric?evaluateParameters(doc.parametric):{};
  const references=(expression:string)=>{const names=new Set<string>();evaluateExpression(expression,name=>{if(!Object.hasOwn(values,name))throw new Error(t`Unknown parameter “${name}”`);names.add(`parameter:${name}`);return values[name];});return [...names];};
  const entries:DesignGraphEntry[]=[];
  for(const [name,p] of Object.entries(doc.parametric?.parameters??{}))entries.push({key:`parameter:${name}`,id:name,kind:'parameter',label:name,dependencies:references(p.expression)});
  for(const s of Object.values(doc.sketches??{}))entries.push({key:`sketch:${s.id}`,id:s.id,kind:'sketch',label:s.name,dependencies:[...new Set(sketchExpressions(s).flatMap(references))]});
  for(const n of Object.values(doc.nodes)){const deps=modelInputs(n).map(id=>`feature:${id}`);
    if(isSketchFeature(n))deps.push(`sketch:${n.sketchId}`,...sketchFeatureExpressions(n).flatMap(references));
    if(n.kind==='rib')deps.push(`sketch:${n.sketchId}`,...ribExpressions(n).flatMap(references));
    if(n.kind==='code'&&n.sweep)deps.push(...sweepSketchIds(n.sweep).map(id=>`sketch:${id}`),...sweepExpressions(n.sweep).flatMap(references));
    if(n.kind==='loft')deps.push(...nodeSketchIds(n).map(id=>`sketch:${id}`),...loftExpressions(n).flatMap(references));
    if((n.kind==='mirror'||n.kind==='split')&&typeof n.offset==='string')deps.push(...references(n.offset));
    if(n.kind==='pattern')deps.push(...nodeSketchIds(n).map(id=>`sketch:${id}`),...patternExpressions(n.pattern).flatMap(references));
    if(n.kind==='exact-feature'){deps.push(...exactFeatureExpressions(n).flatMap(references));if(n.sketchId)deps.push(`sketch:${n.sketchId}`);}
    for(const b of doc.parametric?.bindings??[])if(b.nodeId===n.id)deps.push(...references(b.expression));
    entries.push({key:`feature:${n.id}`,id:n.id,kind:'feature',label:n.name,dependencies:[...new Set(deps)]});}
  const byKey=new Map(entries.map(e=>[e.key,e])),ordered:DesignGraphEntry[]=[],seen=new Set<string>(),visiting=new Set<string>();
  function visit(key:string){if(seen.has(key))return;if(visiting.has(key))throw new Error(t`Design dependency cycle at ${key}`);const e=byKey.get(key);if(!e)throw new Error(t`Missing design dependency ${key}`);visiting.add(key);e.dependencies.forEach(visit);visiting.delete(key);seen.add(key);ordered.push(e);}
  entries.forEach(e=>visit(e.key));return ordered;
}
export function affectedDesignEntries(doc:CadDocument,changedKeys:readonly string[]):DesignGraphEntry[]{const affected=new Set(changedKeys);return designGraph(doc).filter(entry=>{if(affected.has(entry.key)||entry.dependencies.some(key=>affected.has(key))){affected.add(entry.key);return true;}return false;});}
/** Map local (u,v,normal) to a right-handed principal sketch frame. A sketch on a face has its frame from the exact
 * kernel (face-sketch.ts, facePoint). */
export function sketchPoint(plane:SketchPlane,u:number,v:number,n:number):Vec3{return plane==='XY'?[u,v,n]:plane==='XZ'?[u,-n,v]:[n,u,v];}
