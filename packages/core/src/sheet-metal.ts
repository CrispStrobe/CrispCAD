// SPDX-License-Identifier: BSD-3-Clause
/**
 * Sheet metal (document version 61): four more operations of the exact feature.
 *
 * A sheet-metal part is a chain of exact features, each on the one before: `sheet` takes a flat plate of one
 * thickness (an extruded sketch, a box, a script) and gives it the inside radius and K-factor its bends use
 * unless they have their own; `flange` adds a flange along whole edges; `bend` folds the sheet at a line;
 * `cutout` cuts straight through the sheet. The plate keeps its thickness where it was drawn.
 *
 * **Places on a sheet** (`line`, `at`) are positions on the laid-out part it belongs to, so they do not move when a
 * bend changes. On the plate they are the coordinates of its own frame (those of the sketch it was drawn with). On
 * a flange X runs along its edge and goes on from the part it stands on (0 is next to that part's 0, so X is the same on
 * both for an edge along an axis), and Y away from the bend, from the corner its length is measured from too: where the
 * two outside planes meet. Beyond a fold the plate's own coordinates go on.
 *
 * **Where a flange bends** (`bendPosition`, stored with every flange): `inward` keeps the outside size. The plate is cut back
 * until the outside planes of plate and flange meet where its edge was, by (radius + thickness) × tan(angle / 2). `edge`
 * starts the bend at the edge, so the part grows. Beyond 90° that corner lies in the air and the round of the bend stays
 * behind it; sizes are still measured to the corner, as the length of the flange is.
 */
import {t} from './i18n.js';
import {featureValue} from './features.js';
import type {FeatureScalar} from './features.js';
import type {CadDocument} from './document.js';
import {checkEdgeReferences,isEdgeReferences} from './exact-edge-references.js';
import type {ExactEdgeReferences} from './exact-edge-references.js';
import type {ExactFaceChoice,ExactFeature} from './exact-feature.js';

/** The first document version with sheet metal. */
export const SHEET_METAL_DOCUMENT_VERSION=61;
/** Hems and folds of 180° (P12c). */
export const HEM_DOCUMENT_VERSION=67;
/** Flanges over part of an edge, with reliefs (P12c). */
export const PARTIAL_FLANGE_DOCUMENT_VERSION=68;
export const RELIEF_KINDS=['rectangular','round','tear'] as const;
/** Corner reliefs and the bend table on drawing sheets (P12c). */
export const CORNER_RELIEF_DOCUMENT_VERSION=70;
/** A relief where this flange's bend line meets another's on the same flat part, measured from where the two lines meet: in the
 * flat a square `size` (default the thickness) along both lines, and each bend over its whole width for `size` along its line;
 * tear: 0.1 mm. Round ones are refused: wrapped onto a bend, the kernel cannot lay them flat. */
export interface CornerRelief {kind:ReliefKind;size?:number}
export type ReliefKind=typeof RELIEF_KINDS[number];
/** A relief at an end of a flange over part of an edge: a slot `width` wide beside the bend, `depth` past where the bend starts
 * (a tear: the narrowest cut, no deeper than the bend). */
export interface FlangeRelief {kind:ReliefKind;width?:number;depth?:number}
export const SHEET_METAL_OPERATIONS=['sheet','flange','bend','cutout','hem'] as const;
/** Single and double: folded flat onto the sheet with a gap; rolled: a round edge; teardrop: rolled past 180° with a leg back. */
export const HEM_KINDS=['single','double','rolled','teardrop'] as const;
export type HemKind=typeof HEM_KINDS[number];
export type SheetMetalOperation=typeof SHEET_METAL_OPERATIONS[number];
export const isSheetMetalOperation=(value:unknown):value is SheetMetalOperation=>(SHEET_METAL_OPERATIONS as readonly unknown[]).includes(value);
/** The position of the neutral fibre, 0 (inside) to 1 (outside), or the value DIN 6935 gives for radius and thickness. */
export type SheetKFactor=FeatureScalar|'din6935';
export type BendPosition='inward'|'edge';
export const DEFAULT_K_FACTOR=.44;
/** The tightest bend the kernel folds. */
export const MIN_BEND_RADIUS=.11;
/** At most this many edges in one flange feature. */
export const MAX_FLANGE_EDGES=32;
export const MAX_CUTOUT_LOOPS=64,MAX_CUTOUT_POINTS=1024;
/** One contour of a cut-out with a shape of its own: the outer one and its islands, as in a sketch. */
export type CutoutLoop={kind:'circle';center:[FeatureScalar,FeatureScalar];radius:FeatureScalar}|{kind:'outline';points:[number,number][];bulges?:number[]};
/** What only sheet-metal features hold. Their `size` is the inside radius of a sheet, the length of a flange (outside,
 * from where the two outside planes meet), the angle of a bend, and of a cut-out the diameter of a circle,
 * the width of a rectangle (with `height`) or the scale of `loops`. `angle` is a flange's bend angle and
 * turns a cut-out about its place. */
export interface SheetMetalSettings {
/** Flange, always given: whether the outside size stays (`inward`) or the bend starts at the edge and the part grows. */
 bendPosition?:BendPosition;
 /** Flange and bend: the inside radius, where it differs from the sheet's. */
 radius?:FeatureScalar;
 /** Sheet, flange, bend. */
 kFactor?:SheetKFactor;
 /** Bend and cutout: the flat side it is on. Default: the plate's side that looks up (+X, +Y or +Z). */
 on?:ExactFaceChoice;
 /** Bend: two points of the line; the sheet folds towards the side `on` looks to. */
 line?:[FeatureScalar,FeatureScalar,FeatureScalar,FeatureScalar];
 /** Bend: the side of the line (seen along it, from above `on`) that moves. */
 moves?:'left'|'right';
 /** Cutout: where its middle (or the origin of its loops) lies. */
 at?:[FeatureScalar,FeatureScalar];
 height?:FeatureScalar;
 loops?:CutoutLoop[];
 /** Hem (version 67): its kind. Its `size` is the length (single, double: outside, from the folded edge) or the inside radius
  * (rolled, teardrop); `angle` how far a rolled or teardrop hem turns. */
 hem?:HemKind;
 /** Hem: the gap between the layers (single, double), or between the end of a teardrop and the sheet. */
 gap?:FeatureScalar;
 /** Flange (version 68): the edge left free at its start and its end (mm, the way the coordinates of the part it stands on grow). */
 inset?:[FeatureScalar,FeatureScalar];
 /** Flange over part of an edge whose outside size stays: the slots beside the bend. Default rectangular, thickness wide and deep. */
 relief?:FlangeRelief;
 /** Flange (version 70): reliefs at the corners where its bends meet bends already there. */
 cornerRelief?:CornerRelief;
}
export const SHEET_METAL_SETTING_KEYS=['bendPosition','radius','kFactor','on','line','moves','at','height','loops','hem','gap','inset','relief','cornerRelief'] as const;

export interface EvaluatedSheetMetal {
 readonly operation:SheetMetalOperation;readonly size:number;
 readonly radius?:number;readonly kFactor?:number|'din6935';
 readonly edges?:ExactEdgeReferences;readonly angle?:number;readonly bendPosition?:BendPosition;
 readonly on?:ExactFaceChoice;
 readonly line?:readonly [number,number,number,number];readonly moves?:'left'|'right';
 readonly at?:readonly [number,number];readonly height?:number;
 readonly loops?:readonly ({kind:'circle';center:[number,number];radius:number}|{kind:'outline';points:[number,number][];bulges?:number[]})[];
 readonly hem?:HemKind;readonly gap?:number;
 readonly inset?:readonly [number,number];readonly relief?:{readonly kind:ReliefKind;readonly width:number;readonly depth:number};
 readonly cornerRelief?:{readonly kind:ReliefKind;readonly size:number};
}
/** The settings each operation takes besides `operation` and `size`. */
const TAKES:Readonly<Record<SheetMetalOperation,readonly string[]>>={sheet:['kFactor'],flange:['edges','angle','bendPosition','radius','kFactor','inset','relief','cornerRelief'],bend:['on','line','moves','radius','kFactor'],cutout:['on','at','angle','height','loops'],hem:['edges','hem','gap','angle','kFactor']};
const OTHERS=['endSize','edges','openFaces','direction','corners','distance2','angle','measuredOn','faces','neutral','shift','turn',...SHEET_METAL_SETTING_KEYS] as const;
/** Whether settings hold what only document version 61 can. */
export const needsSheetMetalVersion=(feature:object&{operation?:unknown}):boolean=>isSheetMetalOperation(feature.operation)||SHEET_METAL_SETTING_KEYS.some(key=>(feature as Record<string,unknown>)[key]!==undefined);
/** Whether settings hold what only document version 70 can: a corner relief. */
export const needsCornerReliefVersion=(feature:object):boolean=>(feature as Record<string,unknown>).cornerRelief!==undefined;
/** Whether settings hold what only document version 68 can: a flange over part of an edge, or a relief. */
export const needsPartialFlangeVersion=(feature:object):boolean=>(['inset','relief'] as const).some(key=>(feature as Record<string,unknown>)[key]!==undefined);
/** Whether settings hold what only document version 67 can: a hem, or a fold of more than 179° given as a number. */
export const needsHemVersion=(feature:object&{operation?:unknown;size?:unknown}):boolean=>feature.operation==='hem'||(['hem','gap'] as const).some(key=>(feature as Record<string,unknown>)[key]!==undefined)
 ||feature.operation==='bend'&&typeof feature.size==='number'&&feature.size>179;

const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1e6;
const scalar=(v:unknown):v is FeatureScalar=>finite(v)||typeof v==='string'&&!!v.trim()&&v.length<=1024;
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const numbersOf=(value:unknown,count:number,doc:Pick<CadDocument,'parametric'>,message:()=>string):number[]=>{
 if(!Array.isArray(value)||value.length!==count||!value.every(scalar))throw new Error(message());
 return value.map(v=>featureValue(v,doc));
};
function checkLoops(value:unknown,doc:Pick<CadDocument,'parametric'>):NonNullable<EvaluatedSheetMetal['loops']>{
 const bad=():never=>{throw new Error(t`Draw a cut-out with 1 to ${MAX_CUTOUT_LOOPS} closed contours.`);};
 if(!Array.isArray(value)||!value.length||value.length>MAX_CUTOUT_LOOPS)return bad();
 let points=0;
 return value.map(loop=>{
  if(!record(loop))return bad();
  if(loop.kind==='circle'){
   if(Object.keys(loop).some(key=>!['kind','center','radius'].includes(key))||!scalar(loop.radius))return bad();
   const center=numbersOf(loop.center,2,doc,()=>t`Draw a cut-out with 1 to ${MAX_CUTOUT_LOOPS} closed contours.`) as [number,number],radius=featureValue(loop.radius,doc);
   if(!(radius>=.01&&radius<=1e5))return bad();
   return {kind:'circle' as const,center,radius};
  }
  const {points:list,bulges}=loop;
  if(loop.kind!=='outline'||Object.keys(loop).some(key=>!['kind','points','bulges'].includes(key))||!Array.isArray(list)||list.length<2||(points+=list.length)>MAX_CUTOUT_POINTS
   ||!list.every(p=>Array.isArray(p)&&p.length===2&&p.every(finite))||bulges!==undefined&&(!Array.isArray(bulges)||bulges.length!==list.length||!bulges.every(finite)))return bad();
  return {kind:'outline' as const,points:list as [number,number][],...(bulges?{bulges:bulges as number[]}:{})};
 });
}
/** Validated settings with every number resolved. `face` checks a face choice (exact-feature.ts). */
export function evaluateSheetMetal(node:ExactFeature,doc:Pick<CadDocument,'parametric'>,face:(value:unknown)=>ExactFaceChoice):EvaluatedSheetMetal{
 const operation=node.operation as SheetMetalOperation,takes=TAKES[operation];
 if(OTHERS.some(key=>node[key]!==undefined&&!takes.includes(key)))throw new Error(t('This sheet-metal feature has settings that belong to another one.'));
 const size=featureValue(node.size,doc,operation==='bend'?'deg':'mm'),bendRadius=(value:number)=>{
  if(!(value>=MIN_BEND_RADIUS))throw new Error(t`The inside radius of a bend must be at least ${MIN_BEND_RADIUS} mm.`);
  if(value>1000)throw new Error(t('The inside radius of a bend may be at most 1000 mm.'));
  return value;
 };
 const bending=():Pick<EvaluatedSheetMetal,'radius'|'kFactor'>=>{
  let kFactor:number|'din6935'|undefined;
  if(node.kFactor!==undefined){
   kFactor=node.kFactor==='din6935'?'din6935':featureValue(node.kFactor,doc);
   if(typeof kFactor==='number'&&!(kFactor>=0&&kFactor<=1))throw new Error(t('The K-factor must be between 0 (inside) and 1 (outside).'));
  }
  return {...(node.radius!==undefined?{radius:bendRadius(featureValue(node.radius,doc))}:{}),...(kFactor!==undefined?{kFactor}:{})};
 };
 const on=node.on===undefined?{}:{on:face(node.on)};
 if(operation==='sheet')return {operation,size:bendRadius(size),...bending()};
 if(operation==='flange'){
  if(!(size>0&&size<=1e5))throw new Error(t('A flange must be longer than 0 mm.'));
  const angle=node.angle===undefined?90:featureValue(node.angle,doc,'deg');
  if(!(angle>=1&&angle<=179))throw new Error(t('A flange is bent by 1 to 179 degrees. To bend it the other way, choose the edge on the other side of the sheet.'));
  if(!isEdgeReferences(node.edges))throw new Error(t('Choose the edges a flange stands on.'));
  const edges=checkEdgeReferences(node.edges);
  if(edges.references.length>MAX_FLANGE_EDGES)throw new Error(t`Choose at most ${MAX_FLANGE_EDGES} edges for one flange feature.`);
  if(node.bendPosition!=='inward'&&node.bendPosition!=='edge')throw new Error(t('Say where a flange bends: inward (the outside size stays) or edge (the bend starts at the edge and the part grows).'));
  let partial:Pick<EvaluatedSheetMetal,'inset'|'relief'|'cornerRelief'>={};
  if(node.inset!==undefined){
   const inset=numbersOf(node.inset,2,doc,()=>t('Give the inset of a flange as two lengths: at the start and at the end of its edge.')) as [number,number];
   if(!inset.every(v=>v>=0&&v<=1e5))throw new Error(t('The inset of a flange is 0 mm or more at each end.'));
   partial={inset};
  }
  if(node.relief!==undefined){
   const r=node.relief as unknown;
   if(!record(r)||!RELIEF_KINDS.includes(r.kind as ReliefKind)||Object.keys(r).some(key=>!['kind','width','depth'].includes(key))||r.width!==undefined&&!(finite(r.width)&&r.width>=.01)||r.depth!==undefined&&!(finite(r.depth)&&r.depth>=0))
    throw new Error(t('A relief is rectangular, round or tear, with a width of at least 0.01 mm and a depth of 0 mm or more.'));
   if(!partial.inset)throw new Error(t('Reliefs go with a flange over part of an edge: give it an inset.'));
   partial={...partial,relief:{kind:r.kind as ReliefKind,width:(r.width as number|undefined)??-1,depth:(r.depth as number|undefined)??-1}};
  }
  if(node.cornerRelief!==undefined){
   const c=node.cornerRelief as unknown;
   if(record(c)&&c.kind==='round')throw new Error(t('A corner relief is rectangular or tear: a round one would have to be wrapped onto the bends, and the exact kernel cannot cut that so that the part still lays flat.'));
   if(!record(c)||!RELIEF_KINDS.includes(c.kind as ReliefKind)||Object.keys(c).some(key=>key!=='kind'&&key!=='size')||c.size!==undefined&&!(finite(c.size)&&c.size>=.05&&c.size<=1000))
    throw new Error(t('A corner relief is rectangular or tear, with a size from 0.05 to 1000 mm, measured from where the two bend lines meet.'));
   partial={...partial,cornerRelief:{kind:c.kind as ReliefKind,size:(c.size as number|undefined)??-1}};
  }
  return {operation,size,edges,angle,bendPosition:node.bendPosition,...bending(),...partial};
 }
 if(operation==='bend'){
  // 180° folds it flat onto itself, the gap between the layers twice the inside radius (version 67).
  if(!(size>=1&&size<=180))throw new Error(t('A sheet is folded by 1 to 180 degrees. To fold it the other way, choose the other side of the sheet.'));
  const line=numbersOf(node.line,4,doc,()=>t('Give the bend line as two points on the sheet.')) as [number,number,number,number];
  if(Math.hypot(line[2]-line[0],line[3]-line[1])<.01)throw new Error(t('The two points of a bend line must be at least 0.01 mm apart.'));
  if(node.moves!==undefined&&node.moves!=='left'&&node.moves!=='right')throw new Error(t('Choose the side of the bend line that moves: left or right.'));
  return {operation,size,line,moves:node.moves??'right',...on,...bending()};
 }
 if(operation==='hem'){
  if(!isEdgeReferences(node.edges))throw new Error(t('Choose the edges a hem goes on.'));
  const edges=checkEdgeReferences(node.edges);
  if(edges.references.length>MAX_FLANGE_EDGES)throw new Error(t`Choose at most ${MAX_FLANGE_EDGES} edges for one hem feature.`);
  const hem=node.hem;if(!HEM_KINDS.includes(hem as HemKind))throw new Error(t('Choose the kind of hem: single, double, rolled or teardrop.'));
  const kFactor=node.kFactor===undefined?undefined:node.kFactor==='din6935'?'din6935' as const:featureValue(node.kFactor,doc);
  if(typeof kFactor==='number'&&!(kFactor>=0&&kFactor<=1))throw new Error(t('The K-factor must be between 0 (inside) and 1 (outside).'));
  const folded=hem==='single'||hem==='double',gap=node.gap===undefined?undefined:featureValue(node.gap,doc);
  if(folded&&gap===undefined)throw new Error(t('A single or double hem needs the gap between its layers.'));
  if(gap!==undefined&&!(gap>=2*MIN_BEND_RADIUS&&gap<=1000)&&folded)throw new Error(t`The gap of a hem must be at least ${2*MIN_BEND_RADIUS} mm: the fold's inside radius is half of it.`);
  if(gap!==undefined&&!(gap>=0&&gap<=1000))throw new Error(t('The gap of a hem must be between 0 and 1000 mm.'));
  if(!(size>0&&size<=1e5))throw new Error(folded?t('A hem must be longer than 0 mm.'):t('A rolled or teardrop hem needs an inside radius above 0 mm.'));
  if(!folded&&size<MIN_BEND_RADIUS)throw new Error(t`The inside radius of a bend must be at least ${MIN_BEND_RADIUS} mm.`);
  if(folded&&node.angle!==undefined)throw new Error(t('A single or double hem is folded by 180°; only a rolled or teardrop hem takes an angle.'));
  const angle=node.angle===undefined?hem==='teardrop'?250:180:featureValue(node.angle,doc,'deg');
  if(hem==='rolled'&&!(angle>=90&&angle<360))throw new Error(t('A rolled hem turns by 90 to 359 degrees.'));
  if(hem==='teardrop'&&!(angle>180&&angle<360))throw new Error(t('A teardrop hem turns by more than 180 and less than 360 degrees.'));
  return {operation,size,edges,hem:hem as HemKind,angle,...(gap!==undefined?{gap}:{}),...(kFactor!==undefined?{kFactor}:{})};
 }
 const at=node.at===undefined?[0,0] as const:numbersOf(node.at,2,doc,()=>t('Give the place of a cut-out as X and Y on the sheet.')) as [number,number];
 const angle=node.angle===undefined?0:featureValue(node.angle,doc,'deg'),positive=(value:number)=>{if(!(value>=.01&&value<=1e5))throw new Error(t('The size of a cut-out must be between 0.01 and 100000 mm.'));return value;};
 if(Math.abs(angle)>360)throw new Error(t('Turn a cut-out by at most 360 degrees.'));
 if(node.loops!==undefined){
  if(node.height!==undefined)throw new Error(t('A cut-out is a circle, a rectangle or a drawn shape, not two of them.'));
  if(!(size>=1e-3&&size<=1000))throw new Error(t('The scale of a drawn cut-out must be between 0.001 and 1000.'));
  return {operation,size,at,angle,loops:checkLoops(node.loops,doc),...on};
 }
 return {operation,size:positive(size),at,angle,...(node.height!==undefined?{height:positive(featureValue(node.height,doc))}:{}),...on};
}
/** Every formula of the sheet-metal settings, and the settings with each rewritten. */
export function mapSheetMetalScalars<T extends SheetMetalSettings>(node:T,map:(value:FeatureScalar)=>FeatureScalar):T{
 const out={...node};
 for(const key of ['radius','height','gap'] as const)if(node[key]!==undefined)out[key]=map(node[key]!);
 if(node.kFactor!==undefined&&node.kFactor!=='din6935')out.kFactor=map(node.kFactor);
 if(node.line)out.line=node.line.map(map) as typeof node.line;
 if(node.inset)out.inset=node.inset.map(map) as typeof node.inset;
 if(node.at)out.at=node.at.map(map) as typeof node.at;
 if(node.loops)out.loops=node.loops.map(loop=>loop.kind==='circle'?{...loop,center:loop.center.map(map) as [FeatureScalar,FeatureScalar],radius:map(loop.radius)}:loop);
 return out;
}
export function sheetMetalExpressions(node:SheetMetalSettings):string[]{
 const found:string[]=[];mapSheetMetalScalars(node,value=>{if(typeof value==='string')found.push(value);return value;});return found;
}

/** What a flange or bend came to, reported when it is built. */
export interface BendReport {readonly radius:number;readonly kFactor:number;readonly kSource:'feature'|'din6935';readonly allowance:number;/** Flanges: the choice made, and how far the plate was cut back. */readonly bendPosition?:BendPosition;readonly cutBack?:number}
/** One bend of a flat pattern, as the bend table lists it (millimetres and degrees). */
export interface FlatPatternBend {
 /** The feature that made it, or none for bends found on an imported body. */
 readonly feature?:string;readonly name?:string;
 readonly angle:number;readonly radius:number;
 /** The K-factor used, and where it comes from. */
 readonly kFactor:number;readonly kSource:'feature'|'din6935'|'assumed';
 /** The width of its strip in the flat, and its length along the line. */
 readonly allowance:number;readonly length:number;
 /** Seen from above the flat pattern. */
 readonly direction:'up'|'down';
 readonly line:readonly [readonly [number,number],readonly [number,number]];
 /** Its outlines on the bent part [x, y, z, …], to mark it there. */
 readonly marks?:readonly (readonly number[])[];
}
/** Two parts of the sheet that lie on each other in the flat: they cannot be cut from one sheet. */
export interface FlatPatternOverlap {readonly features:readonly [string|undefined,string|undefined];readonly names:readonly [string,string];readonly area:number;
 /** The triangles of the bent part that lie on each other in the flat, flat x, y, z, three points each: shown in red there. */
 readonly marks?:readonly number[]}
/** A flat part of a bent sheet: the plate, a flange, or the far side of a fold, in the frame its body is placed in. */
export interface SheetRegionReport {
 readonly feature:string;
 /** The names of its two sides; `n` points out of `a`. */
 readonly a:string;readonly b:string;
 /** Its place 0,0 on `a`, and the directions of X and Y. */
 readonly origin:readonly number[];readonly u:readonly number[];readonly v:readonly number[];readonly n:readonly number[];
}
/** The unfolded part, its longer side along X, its box starting at the origin. */
export interface FlatPatternReport {
 readonly id:string;readonly name:string;
 readonly thickness:number;readonly size:readonly [number,number];readonly area:number;
 /** The cut contour as polylines [x0, y0, x1, y1, …], each edge by itself (for display; the DXF has true arcs). */
 readonly outline:readonly (readonly number[])[];
 readonly bends:readonly FlatPatternBend[];
 readonly overlaps:readonly FlatPatternOverlap[];
 /** For tools: the flat parts of the bent body, and what its bends take unless they have their own. */
 readonly regions?:readonly SheetRegionReport[];
 readonly defaults?:{readonly radius:number;readonly kFactor:number|'din6935'};
 /** The drawing for cutting, when asked for and nothing overlaps. */
 readonly dxf?:string;
 /** The order of the bends, bent one by one from the flat (P12c): `steps` (indexes into `bends`) only when that order was
  * checked, each bend swung from flat to bent without the part running into itself or an earlier flange. `blocked`: which
  * bend runs into which part (feature name) in the order the features were made, or, without `steps`, why no order was found.
  * Only the part is checked, not the tools of a press brake. Absent for bodies not made as sheet metal here. */
 readonly order?:{readonly steps?:readonly number[];readonly blocked:readonly {readonly bend:number;readonly by:string}[]};
}
export interface FlatPatternRequest {
 /** Write the DXF, with the bend lines on layers of their own only when asked: a cutter may cut along them. */
 readonly dxf?:boolean;readonly bendLines?:boolean;
 /** Only `thickness`, `regions` and `defaults`, without unfolding. */
 readonly partsOnly?:boolean;
 /** For bends without a K-factor of their own (imported bodies): STEP does not carry it. */
 readonly kFactor?:number|'din6935';
 /** Check the bend order (`order` in the report): bending from the flat costs time, so only when asked. */
 readonly order?:boolean;
 /** Laser-cut kerf width (mm, 0–5): offsets the DXF contour outward by kerf/2 (outer edges grow, holes shrink). */
 readonly kerfMm?:number;
}
