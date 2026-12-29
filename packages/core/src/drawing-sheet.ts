// SPDX-License-Identifier: BSD-3-Clause
import {DRAWING_DETAIL_DOCUMENT_VERSION,HOLE_TABLE_DOCUMENT_VERSION} from './document-version.js';
import {t} from './i18n.js';
import type {FeatureScalar,SketchProfile} from './features.js';
import type {SketchPoint} from './sketch-outline.js';
import type {SketchOutlineProfile} from './sketch-region.js';
import type {CadDocument,Vec3} from './document.js';
import {drawnShapes} from './sketch-drawing.js';
import {isExactFaceName,isExactFaceOrigin,parseEdgeReference} from './exact-edge-references.js';

export const drawingScales = ['1:5','1:2','1:1','2:1','5:1'] as const;
export type DrawingScale = typeof drawingScales[number];
export const drawingDetailMagnifications=[2,3,4] as const;
/** The crop's center in the parent view's world axes (XY, XZ or YZ) and radius in model mm. */
export type DrawingDetail={
 view:0|1|2;
 center:SketchPoint;
 radius:number;
 magnification:typeof drawingDetailMagnifications[number];
};
export type DrawingSource = {featureId:string; sketchId:string; profileId:string};
export type AssemblyDrawingSource = {kind:'assembly'};
export type DrawingSectionJog = {at:FeatureScalar; position:FeatureScalar};
export const assemblySectionJogLimit=4;
export type DrawingSection = {axis:'u'|'v'; position:FeatureScalar; jog?:DrawingSectionJog; additionalJogs?:DrawingSectionJog[]};
export type DrawingDimensionKind = 'linear-x'|'linear-y'|'aligned'|'diameter'|'radius'|'arc-length';
export type DrawingAnnotation = {
 id:string; sketchId:string; kind:DrawingDimensionKind; from:string; to?:string; at:[number,number];
};
export type AssemblyEdgeDimension=EdgeIdentity&{
 id:string; bodyId:string; view:0|1|2; endpoints:[Vec3,Vec3]; at:[number,number];
};
/**
 * The stable names of the two faces an exact edge lies between, `faceA+faceB` (exact-edge-references.ts),
 * several joined by `&` for a circle made of several edges. Saved beside an edge's or circle's geometry:
 * both must still agree. Geometry alone would accept another hole that a changed spacing moved to the
 * same place; names alone would accept an edge that had become another size.
 */
export type ExactEdgeFaces=string;
/** What a saved edge is recognised by after the model changed, besides its end points. */
export interface EdgeIdentity {
 /** Exact sheets, document version 57: the faces the edge lies between. */
 faces?:ExactEdgeFaces;
 /** Exact sheets, document version 58: the operations that made those faces, joined in the same way,
  * where they are certain and no other edge of the body has the same two. While the script or primitive
  * is the same, the edge is the one with these origins, also when it moved or changed size. */
 origin?:string;
 /** Other sheets, document version 58: the body's shape when the dimension was placed (bodyShapeKey). Such
  * an edge is known only by its end points; once the shape is another one the dimension carries a warning. */
 shape?:string;
}
/** A circle of the exact B-rep that no cylinder or sketch describes (a hole in a CAD Script body):
 * centre and radius in the body's coordinates (document version 57). */
export type AssemblyCircleSource={center:Vec3; radius:number; faces?:ExactEdgeFaces; origin?:string};
export type AssemblyCurveSource='cylinder'|{sketchId:string; profileId:string; anchor:string}|AssemblyCircleSource;
export type AssemblyCurveDimension={
 id:string; bodyId:string; view:AssemblyEdgeDimension['view']; at:SketchPoint;
 kind:'radius'|'diameter'|'arc-length'; source:AssemblyCurveSource;
};
/** One end of a distance on an assembly sheet: a straight edge by its end points in the body's
 * coordinates, or the centre of a circle or arc by what it comes from. */
export type AssemblyDistanceAnchor=({bodyId:string; edge:[Vec3,Vec3]}&EdgeIdentity)|{bodyId:string; curve:AssemblyCurveSource};
/**
 * The distance along paper `axis` between two edges that run across it, two circle centres, or one of
 * each, in one view of an assembly sheet (document version 57). Both ends are found again on every
 * drawing: circles of cylinders and sketches follow them, exact circles and edges must still have the
 * same geometry between the same faces. Otherwise the dimension is unavailable; it is never moved to
 * another edge or circle.
 */
export type AssemblyDistanceDimension={
 id:string; view:AssemblyEdgeDimension['view']; axis:'x'|'y'; from:AssemblyDistanceAnchor; to:AssemblyDistanceAnchor; at:[number,number];
};
/** The document version that stores distances and exact circles of any body on assembly sheets. */
export const FEATURE_DIMENSION_DOCUMENT_VERSION=57;
/** The document version that stores how a dimension's edges and circles are recognised after a change. */
export const DIMENSION_IDENTITY_DOCUMENT_VERSION=58;
export const isAssemblyCircleSource=(source:AssemblyCurveSource):source is AssemblyCircleSource=>typeof source==='object'&&'center' in source;
export const drawingAnnotationLimit=24;
export const drawingTitleBlockLimits={number:24,revision:12,drawnBy:16} as const;
export type DrawingTitleBlock=Partial<Record<keyof typeof drawingTitleBlockLimits,string>>;
export type DrawingInputs = {title:string; titleBlock?:DrawingTitleBlock; source:DrawingSource|AssemblyDrawingSource; scale:DrawingScale; hiddenLines:boolean; section?:DrawingSection; annotations?:DrawingAnnotation[]; partsList?:boolean; explode?:DrawingExplode; edgeDimensions?:AssemblyEdgeDimension[]; curveDimensions?:AssemblyCurveDimension[];
 /** Assembly sheets, document version 57: distances between edges and circle centres. */
 distanceDimensions?:AssemblyDistanceDimension[];
 /** Assembly sheets, document version 48: lines from the exact B-rep, and automatic dimensions on them. */
 exactEdges?:true; autoDimensions?:true;
 /** Exact assembly sheets, document version 52: datum features and geometric tolerances on exact faces and edges. */
 datums?:DrawingDatum[]; tolerances?:DrawingToleranceFrame[];
 /** Document version 54: the ISO 5457 zone grid around the frame (columns 1–6, rows A–D). */
 zones?:true;
 /** Part sheets, document version 55: ordinate and baseline dimension sets. */
 dimensionSets?:DrawingDimensionSet[];
 /** Assembly sheets, document version 70: a page with the bend table of each sheet-metal body (P12c), its order where checked. */
 bendTable?:true;
 /** Assembly sheets, document version 108: a page with the holes of each body, and their labels in the views. */
 holeTable?:true;
 /** Exact assembly sheets, document version 120. */
 centerMarks?:true; detail?:DrawingDetail};
/** The document version that stores a sheet's bend table. */
export const BEND_TABLE_DOCUMENT_VERSION=70;
/** The document version that stores ordinate and baseline dimension sets on part sheets. */
export const DIMENSION_SET_DOCUMENT_VERSION=55;
export const drawingDimensionSetKinds=['ordinate','baseline'] as const;
export type DrawingDimensionSetKind=typeof drawingDimensionSetKinds[number];
/**
 * One dimension annotation that refers to several anchors of a part sheet's face-on view (the same
 * anchor ids as single dimensions): `origin`, and the `anchors` measured from it along paper `axis`.
 * An ordinate set draws a leader from each point with its coordinate at the leader's end; a baseline
 * set draws one dimension line per anchor, stacked outward from the origin. `at` places the set on
 * paper: for axis x the leader ends (ordinate) or the first dimension line (baseline) lie at its Y;
 * for axis y at its X.
 */
export type DrawingDimensionSet={id:string; sketchId:string; kind:DrawingDimensionSetKind; axis:'x'|'y'; origin:string; anchors:string[]; at:[number,number]};
export const drawingDimensionSetLimit=8,drawingDimensionSetAnchorLimit=16;
const dimensionSetKeys=['id','sketchId','kind','axis','origin','anchors','at'];
/** The document version that stores a sheet's ISO 5457 zone grid. */
export const ZONE_GRID_DOCUMENT_VERSION=54;
/** The document version that stores an assembly sheet's exact-edges and automatic-dimensions choice. */
export const EXACT_DRAWING_DOCUMENT_VERSION=48;
/** An assembly sheet drawn in an exploded view (document version 50): the view and how far. */
export type DrawingExplode = {view:string; factor:number};
export type DrawingSheet = DrawingInputs & {id:string};

/** The document version that stores datums and geometric tolerances on exact assembly sheets. */
export const GDT_DRAWING_DOCUMENT_VERSION=52;
/**
 * What a datum or tolerance is attached to, by stable name (exact-edge-references.ts): a face
 * `<node>:f<k>` (with pattern-copy prefixes), or an edge `faceA+faceB` (with `@k/n` where the two
 * faces share several edges). It is resolved on the exact B-rep at every drawing; a name that no
 * longer resolves is shown as an error on the sheet, never attached to another face or edge.
 */
export type DrawingGdtTarget=string;
/** ISO 1101 / ASME Y14.5 geometric characteristics. */
export const gdtCharacteristics=['straightness','flatness','circularity','cylindricity','profile-line','profile-surface',
 'parallelism','perpendicularity','angularity','position','concentricity','symmetry','circular-runout','total-runout'] as const;
export type GdtCharacteristic=typeof gdtCharacteristics[number];
/** Form tolerances take no datum; these need at least one. Profiles may have datums or none. */
export const gdtFormCharacteristics:readonly GdtCharacteristic[]=['straightness','flatness','circularity','cylindricity'];
export const gdtDatumCharacteristics:readonly GdtCharacteristic[]=['parallelism','perpendicularity','angularity','concentricity','symmetry','circular-runout','total-runout'];
/** Characteristics whose tolerance zone may be a cylinder (Ø) and that take a material condition modifier. */
export const gdtDiameterCharacteristics:readonly GdtCharacteristic[]=['straightness','parallelism','perpendicularity','angularity','position','concentricity'];
/** Datum letters (ISO 5459 leaves out I, O and Q). */
export const gdtDatumLetters='ABCDEFGHJKLMNPRSTUVWXYZ'.split('');
export const drawingGdtLimit=24;
/** A datum feature symbol: the letter in a frame, on a leader to the face or edge, in one view (0 top, 1 front, 2 right). */
export type DrawingDatum={id:string; letter:string; target:DrawingGdtTarget; view:0|1|2; at:[number,number]};
/** A feature control frame: characteristic, tolerance (mm; `diameter` for a cylindrical zone, `modifier` M or L), datums in order. */
export type DrawingToleranceFrame={id:string; characteristic:GdtCharacteristic; tolerance:number; diameter?:true; modifier?:'M'|'L';
 datums?:string[]; target:DrawingGdtTarget; view:0|1|2; at:[number,number]};

/** Whether `value` is a well-formed GD&T target (a face name or an edge reference). */
export function isDrawingGdtTarget(value:unknown):value is DrawingGdtTarget{
 if(typeof value!=='string'||value.length>2100)return false;
 const text:string=value,face:boolean=isExactFaceName(text);
 if(face)return true;
 if(!text.includes('+'))return false;
 try{parseEdgeReference(text);return true;}catch{return false;}
}

const record = (value:unknown):value is Record<string,unknown> => !!value && typeof value==='object' && !Array.isArray(value);
const id = (value:unknown):value is string => typeof value==='string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(value) && !['constructor','prototype','__proto__'].includes(value);

export const isDrawingVertex=(value:unknown):value is string=>typeof value==='string'&&/^vertex:[a-zA-Z0-9_-]{1,96}:[a-zA-Z0-9_-]{1,96}$/.test(value)&&value.split(':').slice(1).every(id);

export const isDrawingArc=(value:unknown):value is string=>typeof value==='string'&&
 /^arc:[a-zA-Z0-9_-]{1,96}:[a-zA-Z0-9_-]{1,96}:[a-zA-Z0-9_-]{1,96}$/.test(value)&&value.split(':').slice(1).every(id);

const isDrawingCircle=(value:string)=>value.startsWith('circle:')&&id(value.slice(7));
const anchor=(value:unknown):value is string=>typeof value==='string'&&
 (/^bounds:(sw|se|nw|ne)$/.test(value)||isDrawingCircle(value)||isDrawingVertex(value));

export function validDrawingPosition(x:number,y:number){
 return Number.isFinite(x)&&Number.isFinite(y)&&x>=10&&x<=265&&y>=28&&y<=176;
}

const edgePoint=(value:unknown):value is Vec3=>Array.isArray(value)&&value.length===3&&
 Array.from(value).every(axis=>typeof axis==='number'&&Number.isFinite(axis)&&Math.abs(axis)<=1e6);

const radiusOk=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)&&value>0&&value<=1e6;
const onlyKeys=(value:Record<string,unknown>,keys:string[])=>Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const edgeFaces=(value:unknown)=>typeof value==='string'&&value.length<=4200&&value.split('&').every(pair=>{const names=pair.split('+');return names.length===2&&names.every(isExactFaceName);});
const edgeOrigin=(value:unknown)=>typeof value==='string'&&value.length<=6200&&value.split('&').every(pair=>{const origins=pair.split('+');return origins.length===2&&origins.every(isExactFaceOrigin);});
const identityOk=(value:Record<string,unknown>,version:number)=>(value.faces===undefined||version>=FEATURE_DIMENSION_DOCUMENT_VERSION&&edgeFaces(value.faces))&&
 (value.origin===undefined&&value.shape===undefined||version>=DIMENSION_IDENTITY_DOCUMENT_VERSION&&(value.origin===undefined||value.faces!==undefined&&edgeOrigin(value.origin))&&
  (value.shape===undefined||typeof value.shape==='string'&&/^[0-9a-f]{16}$/.test(value.shape)));
const withIdentity=(value:Record<string,unknown>,keys:string[],identity:string[],version:number)=>
 onlyKeys(value,[...keys,...identity.filter(key=>Object.hasOwn(value,key))])&&identity.every(key=>!Object.hasOwn(value,key)||value[key]!==undefined)&&identityOk(value,version);
const circleSource=(value:unknown,version:number)=>record(value)&&withIdentity(value,['center','radius'],['faces','origin'],version)&&edgePoint(value.center)&&radiusOk(value.radius);
const sketchSource=(value:unknown)=>record(value)&&onlyKeys(value,['sketchId','profileId','anchor'])&&id(value.sketchId)&&id(value.profileId)&&
 typeof value.anchor==='string'&&(isDrawingArc(value.anchor)||isDrawingCircle(value.anchor));
function distanceAnchor(value:unknown,version:number):boolean{
 if(!record(value)||!id(value.bodyId))return false;
 if(!Object.hasOwn(value,'edge'))return onlyKeys(value,['bodyId','curve'])&&(value.curve==='cylinder'||circleSource(value.curve,version)||sketchSource(value.curve));
 const edge=value.edge;
 return withIdentity(value,['bodyId','edge'],['faces','origin','shape'],version)&&Array.isArray(edge)&&edge.length===2&&Array.from(edge).every(edgePoint)&&(edge[0] as Vec3).some((v,i)=>v!==(edge[1] as Vec3)[i]);
}

export function validDrawingDetail(value:unknown):value is DrawingDetail{
 return record(value)&&onlyKeys(value,['view','center','radius','magnification'])&&
  (value.view===0||value.view===1||value.view===2)&&Array.isArray(value.center)&&value.center.length===2&&
  Array.from(value.center).every(axis=>typeof axis==='number'&&Number.isFinite(axis)&&Math.abs(axis)<=1e6)&&
  typeof value.radius==='number'&&Number.isFinite(value.radius)&&value.radius>=.01&&value.radius<=1e6&&
  (value.magnification===2||value.magnification===3||value.magnification===4);
}

const sectionScalar=(value:unknown):value is FeatureScalar=>typeof value==='number'
 ? Number.isFinite(value)&&Math.abs(value)<=100000
 : typeof value==='string'&&!!value.trim()&&value.length<=160&&!/[\u0000-\u001f]/.test(value);

const validJog=(value:unknown)=>record(value)&&sectionScalar(value.at)&&sectionScalar(value.position);

export function checkDrawingSheets(doc:CadDocument) {
 if(doc.drawings===undefined)return;
 const unique=new Set<string>();
 const invalid=()=>new Error(t('Invalid drawing sheets in this CAD project.'));
 if(doc.version<9||!Array.isArray(doc.drawings)||doc.drawings.length>64)throw invalid();
 for(const sheet of doc.drawings){
  if(!record(sheet)||!id(sheet.id)||unique.has(sheet.id)||typeof sheet.title!=='string'||
     !sheet.title.trim()||sheet.title.length>80||/[\u0000-\u001f]/.test(sheet.title)||
     !drawingScales.includes(sheet.scale as DrawingScale)||typeof sheet.hiddenLines!=='boolean'||!record(sheet.source))throw invalid();
  if(sheet.titleBlock!==undefined){
   if(doc.version<29||!record(sheet.titleBlock))throw invalid();
   const fields=Object.entries(sheet.titleBlock);
   if(!fields.length||fields.some(([key,value])=>{
    if(!Object.hasOwn(drawingTitleBlockLimits,key)||typeof value!=='string')return true;
    return !value.trim()||value.length>drawingTitleBlockLimits[key as keyof DrawingTitleBlock]||/[\u0000-\u001f\u007f-\u009f]/.test(value);
   }))throw invalid();
  }
  if(isAssemblyDrawingSource(sheet.source)){
   if(doc.version<21||sheet.annotations!==undefined)throw invalid();
   if(sheet.section!==undefined&&(doc.version<23||!record(sheet.section)||(sheet.section.jog!==undefined&&doc.version<24)))throw invalid();
  }else if(Object.hasOwn(sheet.source,'kind')||!id(sheet.source.featureId)||!id(sheet.source.sketchId)||!id(sheet.source.profileId))throw invalid();
  if(sheet.explode!==undefined&&(doc.version<50||!isAssemblyDrawingSource(sheet.source)||!record(sheet.explode)||Object.keys(sheet.explode).some(key=>key!=='view'&&key!=='factor')||
     !id(sheet.explode.view)||!doc.assembly?.views?.some(view=>view.id===sheet.explode!.view)||typeof sheet.explode.factor!=='number'||!(sheet.explode.factor>0&&sheet.explode.factor<=1)))throw invalid();
  if(sheet.partsList!==undefined&&(doc.version<22||!isAssemblyDrawingSource(sheet.source)||typeof sheet.partsList!=='boolean'))throw invalid();
  if((sheet.exactEdges!==undefined||sheet.autoDimensions!==undefined)&&(doc.version<EXACT_DRAWING_DOCUMENT_VERSION||!isAssemblyDrawingSource(sheet.source)||
     sheet.exactEdges!==undefined&&sheet.exactEdges!==true||sheet.autoDimensions!==undefined&&(sheet.autoDimensions!==true||sheet.exactEdges!==true)))throw invalid();
  if(sheet.zones!==undefined&&(doc.version<ZONE_GRID_DOCUMENT_VERSION||sheet.zones!==true))throw invalid();
  if(sheet.bendTable!==undefined&&(doc.version<BEND_TABLE_DOCUMENT_VERSION||sheet.bendTable!==true||!isAssemblyDrawingSource(sheet.source)))throw invalid();
  if(sheet.holeTable!==undefined&&(doc.version<HOLE_TABLE_DOCUMENT_VERSION||sheet.holeTable!==true||!isAssemblyDrawingSource(sheet.source)))throw invalid();
  if((sheet.centerMarks!==undefined||sheet.detail!==undefined)&&(
   doc.version<DRAWING_DETAIL_DOCUMENT_VERSION||!isAssemblyDrawingSource(sheet.source)||sheet.exactEdges!==true||
   sheet.centerMarks!==undefined&&sheet.centerMarks!==true||sheet.detail!==undefined&&(sheet.section!==undefined||!validDrawingDetail(sheet.detail))
  ))throw invalid();
  if(sheet.datums!==undefined||sheet.tolerances!==undefined)checkDrawingGdt(sheet as DrawingSheet,doc.version,invalid);
  if(sheet.section!==undefined){
   if(doc.version<10||!record(sheet.section)||!['u','v'].includes(String(sheet.section.axis)))throw invalid();
   if(!sectionScalar(sheet.section.position))throw invalid();
   const jog=sheet.section.jog;
   if(jog!==undefined&&(doc.version<17||!validJog(jog)))throw invalid();
   const extra=sheet.section.additionalJogs;
   if(extra!==undefined&&(doc.version<26||!isAssemblyDrawingSource(sheet.source)||!jog||
      !Array.isArray(extra)||!extra.length||extra.length>=assemblySectionJogLimit||!Array.from(extra).every(validJog)))throw invalid();
  }
  if(sheet.edgeDimensions!==undefined){
   if(doc.version<25||!isAssemblyDrawingSource(sheet.source)||!Array.isArray(sheet.edgeDimensions)||sheet.edgeDimensions.length>drawingAnnotationLimit)throw invalid();
   const edgeIds=new Set<string>();
   for(const edge of sheet.edgeDimensions){
    if(!record(edge)||!id(edge.id)||edgeIds.has(edge.id)||!id(edge.bodyId)||(edge.view!==0&&edge.view!==1&&edge.view!==2)||
       !Array.isArray(edge.endpoints)||edge.endpoints.length!==2||
       !Array.isArray(edge.at)||edge.at.length!==2||!validDrawingPosition(edge.at[0],edge.at[1]))throw invalid();
    if(!identityOk(edge,doc.version))throw invalid();
    const [a,b]=edge.endpoints;
    if(!edgePoint(a)||!edgePoint(b)||a.every((coordinate,index)=>coordinate===b[index]))throw invalid();
    edgeIds.add(edge.id);
   }
  }
  if(sheet.curveDimensions!==undefined){
   if(doc.version<27||!isAssemblyDrawingSource(sheet.source)||!Array.isArray(sheet.curveDimensions)||
      sheet.curveDimensions.length+(sheet.edgeDimensions?.length??0)>drawingAnnotationLimit)throw invalid();
   const ids=new Set(sheet.edgeDimensions?.map(edge=>edge.id));
   for(const curve of sheet.curveDimensions){
    if(!record(curve)||!id(curve.id)||ids.has(curve.id)||!id(curve.bodyId)||(curve.view!==0&&curve.view!==1&&curve.view!==2)||
       !Array.isArray(curve.at)||curve.at.length!==2||!validDrawingPosition(curve.at[0],curve.at[1]))throw invalid();
    const source:unknown=curve.source;
    const exact=record(source)&&Object.hasOwn(source,'center');
    if(exact&&(doc.version<FEATURE_DIMENSION_DOCUMENT_VERSION||!circleSource(source,doc.version)||(curve.kind!=='radius'&&curve.kind!=='diameter')))throw invalid();
    const arc=record(source)&&isDrawingArc(source.anchor);
    if(!exact&&source!=='cylinder'&&(!record(source)||!id(source.sketchId)||!id(source.profileId)||
       typeof source.anchor!=='string'||(!arc&&!isDrawingCircle(source.anchor))))throw invalid();
    if(curve.kind!=='radius'&&(arc?curve.kind!=='arc-length':curve.kind!=='diameter'))throw invalid();
    ids.add(curve.id);
   }
  }
  if(sheet.distanceDimensions!==undefined){
   const items=sheet.distanceDimensions,others=[...(sheet.edgeDimensions??[]),...(sheet.curveDimensions??[])];
   if(doc.version<FEATURE_DIMENSION_DOCUMENT_VERSION||!isAssemblyDrawingSource(sheet.source)||!Array.isArray(items)||!items.length||items.length+others.length>drawingAnnotationLimit)throw invalid();
   const ids=new Set(others.map(item=>item.id));
   for(const item of items){
    if(!record(item)||!onlyKeys(item,['id','view','axis','from','to','at'])||!id(item.id)||ids.has(item.id)||(item.view!==0&&item.view!==1&&item.view!==2)||
       (item.axis!=='x'&&item.axis!=='y')||!distanceAnchor(item.from,doc.version)||!distanceAnchor(item.to,doc.version)||
       !Array.isArray(item.at)||item.at.length!==2||!validDrawingPosition(item.at[0],item.at[1]))throw invalid();
    ids.add(item.id);
   }
  }
  if(sheet.annotations!==undefined){
   if(doc.version<11||!Array.isArray(sheet.annotations)||sheet.annotations.length>drawingAnnotationLimit)throw invalid();
   const annotationIds=new Set<string>();
   for(const dimension of sheet.annotations){
    if(!record(dimension)||!id(dimension.id)||annotationIds.has(dimension.id)||!id(dimension.sketchId)||
       typeof dimension.from!=='string'||!Array.isArray(dimension.at)||dimension.at.length!==2||
       !validDrawingPosition(dimension.at[0],dimension.at[1]))throw invalid();
    if(dimension.kind==='aligned'&&doc.version<19)throw invalid();
    if(doc.version<18&&[dimension.from,dimension.to].some(isDrawingVertex))throw invalid();
    if(dimension.kind==='radius'||dimension.kind==='arc-length'){
     const validSource=isDrawingArc(dimension.from)||(dimension.kind==='radius'&&isDrawingCircle(dimension.from));
     if(doc.version<20||!validSource||dimension.to!==undefined)throw invalid();
    }else if(dimension.kind==='diameter'){
     if(!isDrawingCircle(dimension.from)||dimension.to!==undefined)throw invalid();
    }else if(!['linear-x','linear-y','aligned'].includes(String(dimension.kind))||
      !anchor(dimension.from)||!anchor(dimension.to)||dimension.to===dimension.from)throw invalid();
    annotationIds.add(dimension.id);
   }
  }
  if(sheet.dimensionSets!==undefined){
   const sets=sheet.dimensionSets;
   if(doc.version<DIMENSION_SET_DOCUMENT_VERSION||isAssemblyDrawingSource(sheet.source)||!Array.isArray(sets)||!sets.length||sets.length>drawingDimensionSetLimit)throw invalid();
   const ids=new Set((sheet.annotations??[]).map(dimension=>dimension.id));
   for(const set of sets){
    if(!record(set)||Object.keys(set).length!==dimensionSetKeys.length||!dimensionSetKeys.every(key=>Object.hasOwn(set,key))||
       !id(set.id)||ids.has(set.id)||!id(set.sketchId)||!drawingDimensionSetKinds.includes(set.kind)||(set.axis!=='x'&&set.axis!=='y')||
       !anchor(set.origin)||!Array.isArray(set.anchors)||!set.anchors.length||set.anchors.length>drawingDimensionSetAnchorLimit||
       !Array.from(set.anchors).every(anchor)||new Set([set.origin,...set.anchors]).size!==set.anchors.length+1||
       !Array.isArray(set.at)||set.at.length!==2||!validDrawingPosition(set.at[0],set.at[1]))throw invalid();
    ids.add(set.id);
   }
  }
  unique.add(sheet.id);
 }
}

function checkDrawingGdt(sheet:DrawingSheet,version:number,invalid:()=>Error){
 if(version<GDT_DRAWING_DOCUMENT_VERSION||!isAssemblyDrawingSource(sheet.source)||sheet.exactEdges!==true)throw invalid();
 const ids=new Set<string>([...(sheet.edgeDimensions??[]),...(sheet.curveDimensions??[]),...(sheet.distanceDimensions??[])].map(item=>item.id)),letters=new Set<string>();
 const placed=(item:Record<string,unknown>)=>id(item.id)&&!ids.has(item.id)&&isDrawingGdtTarget(item.target)&&(item.view===0||item.view===1||item.view===2)&&
  Array.isArray(item.at)&&item.at.length===2&&validDrawingPosition(item.at[0],item.at[1]);
 if(sheet.datums!==undefined){
  if(!Array.isArray(sheet.datums)||!sheet.datums.length||sheet.datums.length>gdtDatumLetters.length)throw invalid();
  for(const datum of sheet.datums){
   if(!record(datum)||Object.keys(datum).some(key=>!['id','letter','target','view','at'].includes(key))||!placed(datum)||
      !gdtDatumLetters.includes(datum.letter)||letters.has(datum.letter))throw invalid();
   ids.add(datum.id);letters.add(datum.letter);
  }
 }
 if(sheet.tolerances!==undefined){
  if(!Array.isArray(sheet.tolerances)||!sheet.tolerances.length||sheet.tolerances.length>drawingGdtLimit)throw invalid();
  for(const frame of sheet.tolerances){
   if(!record(frame)||Object.keys(frame).some(key=>!['id','characteristic','tolerance','diameter','modifier','datums','target','view','at'].includes(key))||!placed(frame))throw invalid();
   const characteristic=frame.characteristic as GdtCharacteristic;
   if(!gdtCharacteristics.includes(characteristic)||typeof frame.tolerance!=='number'||!(frame.tolerance>0&&frame.tolerance<=100))throw invalid();
   if(frame.diameter!==undefined&&(frame.diameter!==true||!gdtDiameterCharacteristics.includes(characteristic)))throw invalid();
   if(frame.modifier!==undefined&&(!['M','L'].includes(frame.modifier)||!gdtDiameterCharacteristics.includes(characteristic)))throw invalid();
   const datums=frame.datums;
   if(datums!==undefined&&(!Array.isArray(datums)||!datums.length||datums.length>3||new Set(datums).size!==datums.length||!datums.every(letter=>letters.has(letter))))throw invalid();
   if(gdtFormCharacteristics.includes(characteristic)&&datums!==undefined)throw invalid();
   if(gdtDatumCharacteristics.includes(characteristic)&&datums===undefined)throw invalid();
   ids.add(frame.id);
  }
 }
}

/** Whether a sheet's dimensions store an origin or a shape (document version 58). */
export function dimensionIdentityUsed(sheet:DrawingInputs):boolean{
 const stored=(value:object|undefined)=>!!value&&('origin' in value||'shape' in value);
 const curve=(source:AssemblyCurveSource)=>typeof source==='object'&&stored(source);
 return !!(sheet.edgeDimensions?.some(stored)||sheet.curveDimensions?.some(item=>curve(item.source))||
  sheet.distanceDimensions?.some(item=>[item.from,item.to].some(anchor=>'curve' in anchor?curve(anchor.curve):stored(anchor))));
}

export function isAssemblyDrawingSource(value:unknown):value is AssemblyDrawingSource{
 return record(value)&&value.kind==='assembly';
}

export function drawingAssemblyAvailable(doc:CadDocument){
 return doc.roots.some(id=>!doc.nodes[id].reference&&doc.nodes[id].role!=='hole');
}

/** A drawing survives removal of its source so it can be repaired or restored by Undo. */
export function resolveDrawingSource(doc:CadDocument, source:DrawingSource){
 const node=Object.hasOwn(doc.nodes,source.featureId)?doc.nodes[source.featureId]:undefined;
 const sketch=doc.sketches&&Object.hasOwn(doc.sketches,source.sketchId)?doc.sketches[source.sketchId]:undefined;
 if(node?.kind!=='extrusion'||node.sketchId!==sketch?.id||sketch.profile.id!==source.profileId)return undefined;
 return {node,sketch};
}

export function drawingSourceFor(doc:CadDocument,featureId:string):DrawingSource|undefined{
 const node=Object.hasOwn(doc.nodes,featureId)?doc.nodes[featureId]:undefined;
 const sketch=node?.kind==='extrusion'?doc.sketches?.[node.sketchId]:undefined;
 return sketch?{featureId,sketchId:sketch.id,profileId:sketch.profile.id}:undefined;
}


export function drawingOutlines(profile:SketchProfile):SketchOutlineProfile[]{
 if(profile.kind==='drawing'){try{return drawnShapes(profile).flatMap(drawingOutlines);}catch{/* Nothing closed: nothing to dimension. */return [];}}
 return profile.kind==='outline'?[profile]:profile.kind==='region'&&Array.isArray(profile.loops)
  ? profile.loops.filter((loop):loop is SketchOutlineProfile=>loop?.kind==='outline'):[];
}

const outlineVertexId=(outline:SketchOutlineProfile,index:number)=>outline.vertexIds?.[index]??`p${index}`;

export function drawingVertexId(outline:SketchOutlineProfile,index:number){
 return `vertex:${outline.id}:${outlineVertexId(outline,index)}`;
}

export function drawingArcId(outline:SketchOutlineProfile,index:number){
 const next=(index+1)%outline.points.length;
 return `arc:${outline.id}:${outlineVertexId(outline,index)}:${outlineVertexId(outline,next)}`;
}

export function checkDrawingVertexIds(profile:SketchProfile,version:CadDocument['version']){
 for(const {points,vertexIds} of drawingOutlines(profile)){
  if(vertexIds!==undefined&&(version<18||!Array.isArray(vertexIds)||vertexIds.length!==points.length||
     !Array.from(vertexIds).every(id)||new Set(vertexIds).size!==vertexIds.length)){
   throw new Error(t('Invalid outline vertex identities.'));
  }
 }
}

/** Persist the IDs used by the drawing preview when its first outline dimension is saved. */
export function initializeDrawingOutlineIds(profile:SketchProfile,newId:()=>string){
 const links=new Map<string,string>();
 for(const outline of drawingOutlines(profile)){
  if(outline.vertexIds)continue;
  const vertices=outline.points.map((_,index)=>drawingVertexId(outline,index));
  const arcs=outline.bulges?.map((bulge,index)=>bulge?drawingArcId(outline,index):undefined);
  outline.vertexIds=outline.points.map(()=>newId());
  vertices.forEach((from,index)=>links.set(from,drawingVertexId(outline,index)));
  arcs?.forEach((from,index)=>{if(from)links.set(from,drawingArcId(outline,index));});
 }
 return links;
}

/** Reuse exact survivors. A single moved row can also be identified by its unchanged position in the outline. */
export function retainDrawingVertexIds(before:SketchProfile,after:SketchProfile,newId:()=>string){
 const previous=drawingOutlines(before);
 for(const outline of drawingOutlines(after)){
  if(outline.relations!==undefined)continue;
  if(after.kind==='region'&&Array.isArray(after.edgeMatches)&&after.edgeMatches.some(item=>
    item?.target===outline.id||item?.reference===outline.id))continue;
  if(after.kind==='region'&&Array.isArray(after.placements)&&after.placements.some(item=>
    (item?.target===outline.id&&item.targetEdge)||(item?.reference===outline.id&&item.referenceEdge)))continue;
  const original=previous.find(item=>item.id===outline.id&&item.vertexIds);
  if(!original)continue;
  if(!Array.isArray(outline.points))continue;
  if(after.kind==='region'&&Array.isArray(after.placements)&&after.placements.some(item=>item?.target===outline.id||item?.reference===outline.id)&&
    outline.points.length===original.points.length){
   outline.vertexIds=original.vertexIds!.slice();
   continue;
  }
  const key=(point:readonly number[])=>JSON.stringify(point);
  const indices=new Map(original.points.map((point,index)=>[key(point),index]));
  const ids=outline.points.map(point=>{
   const index=indices.get(key(point));
   return index===undefined?undefined:original.vertexIds![index];
  });
  const unmatched=ids.flatMap((value,index)=>value===undefined?[index]:[]);
  if(unmatched.length===1&&ids.length===original.points.length){
   const index=unmatched[0],prior=original.vertexIds![index];
   if(!ids.includes(prior))ids[index]=prior;
  }
  outline.vertexIds=ids.map(value=>value??newId());
 }
}
