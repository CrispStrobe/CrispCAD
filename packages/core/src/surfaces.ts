// SPDX-License-Identifier: BSD-3-Clause
/**
 * Surfaces (document version 63): open sheets, and the solids made of them.
 *
 * A **sheet** is a body of its own kind: an open surface with no inside. It is shown, but never exported, printed or measured
 * as a solid; it is always a reference body (`reference: true`), so every export, print and measure leaves it out.
 *
 * - A `surface` node is a sheet made from what it stores: a grid of points (`grid`, rows of equal length, at least 4 × 4,
 *   a bicubic surface through them), a cloud of points (`cloud`, fitted; a cloud that is no height field fits badly without
 *   an error, so the fit's largest distance is kept with the display and checked against `tolerance`), two curves
 *   (`between`, the ruled surface; the second runs the way the first does, or it would twist), one curve pulled `along` a
 *   direction by `distance`, or a closed loop of curves (`fill`). Curves are stored in the node's own frame. A surface made
 *   from edges of a body keeps their shape as it was: it does not follow the body afterwards.
 * - Three exact-feature operations make solids of sheets (exact-feature.ts): `thicken` (one sheet, `size` the thickness along
 *   its normals, negative against them, `both` half to each side), `join` (the sheet `source` and the sheets `others` sewn
 *   along common edges within `size` mm; with `close`, flat openings are capped first) and `split` (the solid `source` cut by the
 *   sheet `others[0]`, keeping the side its normals point to, `above`, or the other). A join that does not close around a
 *   volume stays a sheet: its display says so (`sheet`) and lists the open edges (`openEdges`), and it is a reference body.
 *
 * Display meshes of sheets are open; `sheet: true` marks them. The mesh kernel shows a sheet and refuses to build anything
 * from it. What the exact results are checked against is in packages/exact/src/surfaces.ts.
 */
import {t} from './i18n.js';
import {featureValue} from './features.js';
import type {FeatureScalar} from './features.js';
import {geometrySignature} from './hash.js';
import {evaluateParameters} from './parameters.js';
import type {CadDocument,SolidNode,Vec3} from './document.js';

import {COONS_SURFACE_DOCUMENT_VERSION,SURFACE_NETWORK_EXTEND_DOCUMENT_VERSION} from './document-version.js';
export {COONS_SURFACE_DOCUMENT_VERSION,SURFACE_NETWORK_EXTEND_DOCUMENT_VERSION};
/** The first document version with surfaces. */
export const SURFACE_DOCUMENT_VERSION=63;
/** Document version 75: sheet-to-sheet fillet (`sheet-fillet`) and trimming a sheet by a solid (`trim`). */
export const SURFACE_ADVANCED_DOCUMENT_VERSION=75;
export const SURFACE_KINDS=['grid','cloud','between','along','fill','coons','network'] as const;
export type SurfaceFrom=typeof SURFACE_KINDS[number];
export const SURFACE_OPERATIONS=['thicken','join','split','sheet-fillet','trim','extend'] as const;
export type SurfaceOperation=typeof SURFACE_OPERATIONS[number];
export const isSurfaceOperation=(value:unknown):value is SurfaceOperation=>(SURFACE_OPERATIONS as readonly unknown[]).includes(value);
export const needsAdvancedSurfaceVersion=(feature:object&{operation?:unknown}):boolean=>feature.operation==='sheet-fillet'||feature.operation==='trim';
export const needsSurfaceNetworkExtendVersion=(feature:object&{operation?:unknown}):boolean=>feature.operation==='extend';
/** Bounds of what one surface holds. */
export const MAX_GRID_SIDE=100,MAX_CLOUD_POINTS=20000,MAX_SURFACE_CURVES=64,MAX_CURVE_POINTS=4096,MAX_JOIN_PIECES=64;
/** A cloud may lie this far from its fitted surface unless the surface says otherwise: 1 % of its size, at least 0.05 mm. */
export const cloudTolerance=(size:number)=>Math.max(.05,size*.01);

/** One piece of a space curve, from where the piece before ends. `spline` runs through its points, the last is its end. */
export type SurfaceSegment={kind:'line';to:Vec3}|{kind:'arc';via:Vec3;to:Vec3}|{kind:'spline';through:Vec3[]};
export interface SurfaceCurve {start:Vec3;segments:SurfaceSegment[]}
/** What a surface is made from. */
export interface SurfaceDefinition {
 from:SurfaceFrom;
 /** grid: rows of points, all of the same length. */
 rows?:Vec3[][];
 /** cloud: points in any order, and how the fit is made (control points each way, smoothing 0 to 1). */
 points?:Vec3[];
 controls?:number;smoothing?:number;
 /** cloud: how far a point may lie from the fitted surface (mm). */
 tolerance?:number;
 /** between: two; along: one; fill: a closed loop of one or more, end to end; coons: four forming a closed loop. */
 curves?:SurfaceCurve[];
 /** network (version 82): intersecting families of U and V curves (at least 2 each). */
 uCurves?:SurfaceCurve[];
 vCurves?:SurfaceCurve[];
 /** along: the direction (normalised when stored) and how far. */
 direction?:Vec3;
 distance?:FeatureScalar;
}
export const SURFACE_DEFINITION_KEYS=['from','rows','points','controls','smoothing','tolerance','curves','uCurves','vCurves','direction','distance'] as const;
/** The display mesh of a sheet: open; the open edges as polylines [x, y, z, …]; a fitted cloud's distances. */
export interface SheetDisplayFields {
 sheet?:true;
 openEdges?:number[][];
 fit?:{maxDistance:number;rmsDistance:number};
}
export interface SurfaceShape extends SurfaceDefinition {
 kind:'surface';surfaceVersion:1;
 display?:{sourceKey:string;positions:number[];indices:number[]}&SheetDisplayFields;
}
/** What only the surface operations of an exact feature hold. */
export interface SurfaceFeatureSettings {
 /** thicken: half the thickness to each side. */
 both?:true;
 /** join: cap flat openings, then sew. */
 close?:true;
 /** split: `above` or `below`; trim: `outside` or `inside` the solid; extend: `all`, `u0`, `u1`, `v0`, or `v1`. */
 keep?:'above'|'below'|'outside'|'inside'|'all'|'u0'|'u1'|'v0'|'v1';
}
export const SURFACE_SETTING_KEYS=['both','close','keep'] as const;
export interface EvaluatedSurfaceFeature {readonly operation:SurfaceOperation;readonly size:number;readonly both?:true;readonly close?:true;readonly keep?:'above'|'below'|'outside'|'inside'|'all'|'u0'|'u1'|'v0'|'v1'}

const finite=(v:unknown,limit=1e6):v is number=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=limit;
const point=(v:unknown):v is Vec3=>Array.isArray(v)&&v.length===3&&v.every(c=>finite(c));
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const scalar=(v:unknown):v is FeatureScalar=>finite(v)||typeof v==='string'&&!!v.trim()&&v.length<=1024;
const bad=(message:string):never=>{throw new Error(message);};

/** A curve as stored, or why not. Returns the number of points it holds. */
function checkCurve(value:unknown):number{
 const message=t('A curve is a start point and pieces: lines, arcs through a point, and splines through points.');
 if(!record(value)||Object.keys(value).some(key=>key!=='start'&&key!=='segments')||!point(value.start)||!Array.isArray(value.segments)||!value.segments.length||value.segments.length>MAX_CURVE_POINTS)return bad(message);
 let count=1;
 for(const segment of value.segments as unknown[]){
  if(!record(segment))return bad(message);
  if(segment.kind==='line'&&Object.keys(segment).length===2&&point(segment.to))count++;
  else if(segment.kind==='arc'&&Object.keys(segment).length===3&&point(segment.via)&&point(segment.to))count+=2;
  else if(segment.kind==='spline'&&Object.keys(segment).length===2&&Array.isArray(segment.through)&&segment.through.length>=1&&segment.through.every(point))count+=segment.through.length;
  else return bad(message);
 }
 return count;
}
/** The end of a curve. */
export const curveEnd=(curve:SurfaceCurve):Vec3=>{const last=curve.segments[curve.segments.length-1];return last.kind==='spline'?last.through[last.through.length-1]:last.to;};
const distance=(a:readonly number[],b:readonly number[])=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);

/** A surface's definition checked, with its distance resolved. `doc` gives the parameters of a formula. */
export function checkSurfaceDefinition(value:Record<string,unknown>,doc?:Pick<CadDocument,'parametric'>):SurfaceDefinition&{distanceValue?:number}{
 const from=value.from as SurfaceFrom;
 if(!(SURFACE_KINDS as readonly unknown[]).includes(from))return bad(t('A surface is made from a grid of points, a cloud of points, two curves (between), one curve pulled along a direction, a closed loop of curves (fill), four boundary curves (coons), or a network of U and V curves (network).'));
 const takes:Record<SurfaceFrom,readonly string[]>={grid:['rows'],cloud:['points','controls','smoothing','tolerance'],between:['curves'],along:['curves','direction','distance'],fill:['curves'],coons:['curves'],network:['uCurves','vCurves']};
 const extra=SURFACE_DEFINITION_KEYS.filter(key=>key!=='from'&&value[key]!==undefined&&!takes[from].includes(key));
 if(extra.length)return bad(t`A surface ${from} has no ${extra.join(', ')}.`);
 const out:SurfaceDefinition&{distanceValue?:number}={from};
 if(from==='grid'){
  const rows=value.rows;
  if(!Array.isArray(rows)||rows.length<4||rows.length>MAX_GRID_SIDE||!rows.every(row=>Array.isArray(row)&&row.length===(rows[0] as unknown[]).length&&row.length>=4&&row.length<=MAX_GRID_SIDE&&row.every(point)))
   return bad(t`A surface through a grid needs rows of equal length, from 4 × 4 to ${MAX_GRID_SIDE} × ${MAX_GRID_SIDE} points.`);
  out.rows=(rows as Vec3[][]).map(row=>row.map(p=>[...p] as Vec3));
 }else if(from==='cloud'){
  const points=value.points;
  if(!Array.isArray(points)||points.length<16||points.length>MAX_CLOUD_POINTS||!points.every(point))return bad(t`A surface fitted to points needs from 16 to ${MAX_CLOUD_POINTS} points.`);
  out.points=(points as Vec3[]).map(p=>[...p] as Vec3);
  if(value.controls!==undefined){if(!Number.isInteger(value.controls)||(value.controls as number)<4||(value.controls as number)>64)return bad(t('A fitted surface takes from 4 to 64 control points each way.'));out.controls=value.controls as number;}
  if(value.smoothing!==undefined){if(!finite(value.smoothing)||value.smoothing<0||value.smoothing>1)return bad(t('The smoothing must lie between 0 and 1.'));out.smoothing=value.smoothing;}
  if(value.tolerance!==undefined){if(!finite(value.tolerance)||value.tolerance<=0||value.tolerance>1000)return bad(t('The tolerance of a fitted surface lies between 0 and 1000 mm.'));out.tolerance=value.tolerance;}
 }else if(from==='network'){
  const uCurves=value.uCurves,vCurves=value.vCurves;
  if(!Array.isArray(uCurves)||uCurves.length<2||uCurves.length>32||!Array.isArray(vCurves)||vCurves.length<2||vCurves.length>32)
   return bad(t('A curve-network surface takes at least two U curves and two V curves (up to 32 each).'));
  let total=0;for(const curve of [...uCurves,...vCurves])total+=checkCurve(curve);
  if(total>MAX_CURVE_POINTS)return bad(t`The curves of one surface may hold at most ${MAX_CURVE_POINTS} points.`);
  out.uCurves=structuredClone(uCurves as SurfaceCurve[]);
  out.vCurves=structuredClone(vCurves as SurfaceCurve[]);
  const size=Math.max(1,...[...out.uCurves,...out.vCurves].flatMap(c=>c.start.map(Math.abs)));
  const tol=1e-4*size+1e-6,uLast=out.uCurves.length-1,vLast=out.vCurves.length-1;
  if(distance(out.uCurves[0].start,out.vCurves[0].start)>tol||distance(curveEnd(out.uCurves[0]),out.vCurves[vLast].start)>tol||distance(out.uCurves[uLast].start,curveEnd(out.vCurves[0]))>tol||distance(curveEnd(out.uCurves[uLast]),curveEnd(out.vCurves[vLast]))>tol)
   return bad(t('The outer U and V curves of a curve-network surface must meet at all four corners.'));
 }else{
  const curves=value.curves,count=from==='between'?2:from==='along'?1:from==='coons'?4:undefined;
  if(!Array.isArray(curves)||!curves.length||curves.length>MAX_SURFACE_CURVES||count!==undefined&&curves.length!==count)
   return bad(from==='between'?t('A surface between curves takes two curves.'):from==='along'?t('A surface along a direction takes one curve.'):from==='coons'?t('A Coons surface takes four boundary curves forming a closed loop.'):t`A filled surface takes a closed loop of 1 to ${MAX_SURFACE_CURVES} curves.`);
  let total=0;for(const curve of curves)total+=checkCurve(curve);
  if(total>MAX_CURVE_POINTS)return bad(t`The curves of one surface may hold at most ${MAX_CURVE_POINTS} points.`);
  out.curves=structuredClone(curves as SurfaceCurve[]);
  if(from==='fill'||from==='coons'){
   const size=Math.max(1,...out.curves.flatMap(c=>c.start.map(Math.abs)));
   // The pieces of the loop follow on each other, and the last ends where the first starts.
   for(let i=0;i<out.curves.length;i++)if(distance(curveEnd(out.curves[i]),out.curves[(i+1)%out.curves.length].start)>1e-6*size)return bad(from==='coons'?t('The four boundary curves of a Coons surface must form a closed loop, each starting where the one before ends.'):t('The curves around a filled surface must form a closed loop, each starting where the one before ends.'));
  }
  if(from==='along'){
   const direction=value.direction;
   if(!point(direction)||Math.hypot(...direction)<1e-9)return bad(t('Give the direction a surface is pulled along as X,Y,Z, not 0,0,0.'));
   const length=Math.hypot(...direction);out.direction=direction.map(v=>v/length) as Vec3;
   if(!scalar(value.distance))return bad(t('Give how far the curve is pulled.'));
   out.distance=value.distance;
   if(doc){const d=featureValue(value.distance,doc);if(!(Math.abs(d)>=.01&&Math.abs(d)<=1e5))return bad(t('A surface is pulled 0.01 to 100000 mm along its direction.'));out.distanceValue=d;}
  }
 }
 return out;
}
/** The definition stored on a surface node. */
export const surfaceDefinition=(node:SurfaceDefinition):SurfaceDefinition=>Object.fromEntries(SURFACE_DEFINITION_KEYS.filter(key=>node[key]!==undefined).map(key=>[key,node[key]])) as unknown as SurfaceDefinition;

const keyPattern=/^\d{1,8}:\d{1,10}:\d{1,10}$/;
/** Structural checks during document validation. */
export function checkSurfaceShape(raw:Record<string,unknown>,version:number):boolean{
 if(version<SURFACE_DOCUMENT_VERSION||raw.surfaceVersion!==1||raw.reference!==true||raw.role!==undefined)return false;
 if(raw.from==='coons'&&version<COONS_SURFACE_DOCUMENT_VERSION)return false;
 if(raw.from==='network'&&version<SURFACE_NETWORK_EXTEND_DOCUMENT_VERSION)return false;
 if(Object.keys(raw).some(key=>!['id','name','color','transform','reference','provenance','physics','kind','surfaceVersion','display',...SURFACE_DEFINITION_KEYS].includes(key)))return false;
 try{checkSurfaceDefinition(raw);}catch{return false;}
 return raw.display===undefined||checkSheetDisplay(raw.display,true);
}
/** A display mesh of a sheet (open: one triangle is enough) or of a solid, with the fields sheets add. */
export function checkSheetDisplay(value:unknown,sheet:boolean):boolean{
 if(!record(value)||Object.keys(value).some(key=>!['sourceKey','positions','indices','sheet','openEdges','fit'].includes(key))||typeof value.sourceKey!=='string'||!keyPattern.test(value.sourceKey))return false;
 const {positions,indices}=value;
 if(!Array.isArray(positions)||positions.length<9||positions.length>750000||positions.length%3||!positions.every(v=>finite(v)))return false;
 const vertices=positions.length/3;
 if(!Array.isArray(indices)||indices.length<(sheet?3:12)||indices.length>1500000||indices.length%3||!indices.every(i=>Number.isInteger(i)&&i>=0&&i<vertices))return false;
 if(sheet!==(value.sheet===true)||value.sheet!==undefined&&value.sheet!==true)return false;
 if(value.openEdges!==undefined&&(!sheet||!Array.isArray(value.openEdges)||value.openEdges.length>4096||!value.openEdges.every(line=>Array.isArray(line)&&line.length>=6&&line.length<=3000&&line.length%3===0&&line.every(v=>finite(v)))))return false;
 if(value.fit!==undefined&&(!record(value.fit)||Object.keys(value.fit).some(key=>key!=='maxDistance'&&key!=='rmsDistance')||!finite(value.fit.maxDistance)||!finite(value.fit.rmsDistance)||value.fit.maxDistance<0||value.fit.rmsDistance<0))return false;
 return true;
}

/** Sorted-key JSON. */
function canonical(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(record(value))return '{'+Object.keys(value).filter(key=>value[key]!==undefined).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
 return JSON.stringify(value)??'null';
}
/** The key a surface's display must carry: its definition, with a formula's value. */
export function surfaceKey(doc:CadDocument,id:string):string{
 const node=doc.nodes[id];
 if(node?.kind!=='surface')throw new Error(t`${id} is not a surface`);
 const definition=surfaceDefinition(node);let value:number|null=null;
 if(typeof definition.distance==='string')try{value=featureValue(definition.distance,doc);}catch{value=null;}
 let parameters:unknown=null;
 if(typeof definition.distance==='string'&&doc.parametric)try{parameters=evaluateParameters(doc.parametric);}catch{parameters=doc.parametric.parameters;}
 return geometrySignature(canonical([1,'surface',definition,value,parameters]));
}
/** The formulas of a surface. */
export const surfaceExpressions=(node:SurfaceDefinition):string[]=>typeof node.distance==='string'?[node.distance]:[];

/** Whether settings hold what only document version 63 can. */
export const needsSurfaceVersion=(feature:object&{operation?:unknown}):boolean=>isSurfaceOperation(feature.operation)||SURFACE_SETTING_KEYS.some(key=>(feature as Record<string,unknown>)[key]!==undefined)||(feature as {others?:unknown}).others!==undefined;
/** The surface operation of an exact feature, checked, with its size resolved. */
export function evaluateSurfaceFeature(node:{operation:string;size:FeatureScalar;others?:readonly string[]}&SurfaceFeatureSettings&Record<string,unknown>,doc:Pick<CadDocument,'parametric'>):EvaluatedSurfaceFeature{
 const operation=node.operation as SurfaceOperation;
 const takes:Record<SurfaceOperation,readonly string[]>={thicken:['both'],join:['close','others'],split:['keep','others'],'sheet-fillet':['others'],trim:['keep','others'],extend:['keep']};
 const foreign=['endSize','edges','openFaces','direction','corners','distance2','angle','measuredOn','faces','neutral','shift','turn','bendPosition','radius','kFactor','on','line','moves','at','height','loops','both','close','keep','others'].filter(key=>node[key]!==undefined&&!takes[operation].includes(key));
 if(foreign.length)throw new Error(t('This surface feature has settings that belong to another one.'));
 const size=featureValue(node.size,doc);
 if(operation==='thicken'){
  if(!(Math.abs(size)>=.01&&Math.abs(size)<=1000))throw new Error(t('A sheet is thickened by 0.01 to 1000 mm, along its normals or, negative, against them.'));
  if(node.both!==undefined&&node.both!==true)throw new Error(t('Thicken to both sides, or leave it out.'));
  return {operation,size,...(node.both?{both:true}:{})};
 }
 const others=node.others;
 if(others!==undefined&&(!Array.isArray(others)||others.some(id=>typeof id!=='string')||new Set(others).size!==others.length))throw new Error(t('Name each piece once.'));
 if(operation==='join'){
  if(others!==undefined&&others.length>MAX_JOIN_PIECES-1)throw new Error(t`Join at most ${MAX_JOIN_PIECES} pieces at once.`);
  if(!others?.length&&!node.close)throw new Error(t('Join two or more sheets, or close one.'));
  if(!(size>0&&size<=10))throw new Error(t('The widest gap a join closes lies between 0 and 10 mm.'));
  if(node.close!==undefined&&node.close!==true)throw new Error(t('Close the openings, or leave it out.'));
  return {operation,size,...(node.close?{close:true}:{})};
 }
 if(operation==='sheet-fillet'){
  if(others?.length!==1)throw new Error(t('Fillet between two sheets.'));
  if(!(size>0&&size<=1000))throw new Error(t('The fillet radius between sheets lies between 0 and 1000 mm.'));
  return {operation,size};
 }
 if(operation==='trim'){
  if(others?.length!==1)throw new Error(t('Trim a sheet with one solid.'));
  if(size!==0)throw new Error(t('Trimming a sheet has no size; give 0.'));
  if(node.keep!==undefined&&node.keep!=='outside'&&node.keep!=='inside')throw new Error(t('Keep the part of the sheet outside the solid or inside it.'));
  return {operation,size,keep:node.keep??'outside'};
 }
 if(operation==='extend'){
  if(!(size>=.01&&size<=1000))throw new Error(t('A sheet is extended by 0.01 to 1000 mm.'));
  const sides=['all','u0','u1','v0','v1'] as const;
  if(node.keep!==undefined&&!(sides as readonly unknown[]).includes(node.keep))throw new Error(t('Extend all sides of a sheet, or one side: u0, u1, v0 or v1.'));
  return {operation,size,keep:(node.keep as 'all'|'u0'|'u1'|'v0'|'v1'|undefined)??'all'};
 }
 if(others?.length!==1)throw new Error(t('Cut a solid with one sheet.'));
 if(size!==0)throw new Error(t('A cut with a sheet has no size; give 0.'));
 if(node.keep!==undefined&&node.keep!=='above'&&node.keep!=='below')throw new Error(t('Keep the side above the sheet (where its normals point) or below it.'));
 return {operation,size,keep:node.keep??'above'};
}

/** Whether a node is a sheet: a surface, a sheet-fillet/trim, or a join that did not close. Undefined while a join has not been built. */
export function isSheetNode(doc:CadDocument,id:string):boolean|undefined{
 const node=doc.nodes[id];
 if(node?.kind==='surface')return true;
 if(node?.kind!=='exact-feature')return false;
 if(node.operation==='sheet-fillet'||node.operation==='trim'||node.operation==='extend')return true;
 if(node.operation!=='join')return false;
 return node.display?node.display.sheet===true:undefined;
}
/** Top-level sheets: shown, never exported, printed or measured as solids. */
export const sheetRoots=(doc:CadDocument):string[]=>doc.roots.filter(id=>isSheetNode(doc,id));
/** Why a node cannot be used as a solid, if it is a sheet. */
export function sheetMessage(node:Pick<SolidNode,'name'>):string{
 return t`${node.name} is an open sheet, not a solid: it has no inside. Thicken it, or join it with other sheets until it is closed. Sheets are never exported, printed or measured as solids.`;
}
