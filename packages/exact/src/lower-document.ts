// SPDX-License-Identifier: BSD-3-Clause
// Lowers the bodies of a CrispCAD document (GUI primitives, sketch features, mirror/pattern,
// Booleans and CAD Script objects) onto an ExactKernel. Placement and construction follow the
// Manifold evaluator in packages/geometry/src/kernel.ts; primitives and sketch curves are built
// exactly (segment counts are display resolution, not geometry).
//
// Nothing falls back to a mesh: a construction without an exact lowering is an ExactKernelError naming
// the body and the feature. A closed mesh is the solid of its own flat faces (mesh-solid.ts).
import {moveFaces} from './move-faces.js';
import {replaceFace} from './replace-faces.js';
import {domeFace} from './dome-faces.js';
import {halfSpace,hasSplitFaces,keepPieces,offsetPieces,pieceFaces,splitFaceName,splitFaces,wholeFace} from './split-faces.js';
import {lowerLoft} from './loft.js';
import {exactRib} from './rib.js';
import {t,smoothMeshForm,numberedMeshes,drawingRegions,modelInputs,crowdedMeshes,sheetMessage,compileCode,distanceToMesh,shortHash,holeProfile,evaluateExactFeature,exactFeatureFaceNames,describeFaceName,exactCopyFaceName,exactFaceName,exactFeatureKey,exactMadeFaceName,isEdgeReferences,isExactFaceName,isOldEdgeReference,resolveEdgeGroup,isOldFaceName,resolveEdgeReferences,ExactEdgeReferenceError,ExactEdgeGroupError,EXACT_DISPLAY_TOLERANCE,NUMBERED_FACE_KINDS,rotationMatrix,evaluateExtrusion,evaluateMirror,evaluatePattern,patternSketchId,evaluateSplit,evaluateRib,evaluateRevolution,evaluateSketchRegion,featureValue,identityTransform,sketchBulgeMidpoint,sketchOutline,bodyUsesSketch,facePathBody,faceSketchFrame,flatFaceOf,isFacePlane,ownPlacement,placeFaceFrame,placementAfter,placementBack,relativeBodyPlacement,sweepSource,upToFaceBody} from '@brickwright/cad-core';
import type {CadDocument,CodeShape,DrawnLoop,EvaluatedExactFeature,ExactEdgeReference,ExactFaceChoice,ExactFaceSelector,ExactNeutralPlane,FaceFrame,FaceOnBody,PlanarSketch,SketchLoop,SketchPoint,SolidNode,Vec3} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactProfile,ExactSolid,NeutralPlane,PathSegment} from '@crispcad/exact-kernel';
import {meshSolid,smoothMeshSolid} from './mesh-solid.js';
import {overlapCorners,unionParts} from './corner-touch.js';
import {MIN_JOINED_BOXES,joinedBoxes} from './box-union.js';
import {lowerCodeShape,revolveProfile} from './lower-cad-script.js';
import {nameExtruded,nameFeatureFaces,nameRevolved,polygonSource,scriptNames,settledNames,shiftedSource,sketchSource,steadyOrder} from './face-names.js';
import type {ScriptNames} from './face-names.js';
import {displayTessellation as displayTessellationOf,meshVolume} from './display-mesh.js';
import {checkExactFeatureCost} from './feature-cost.js';
import {createBrepCache} from './step-import.js';
import {applySheetMetal,keepSheetPart,moveSheetPart,putOn} from './sheet-metal.js';
import {applyFaceSketch} from './face-sketch.js';
import {applyFaceBoundaryPull} from './face-boundary-pull.js';
import {chamferEdges,filletEdges} from './edge-bevel.js';
import {overFlatSeams} from './flat-seams.js';
import {applySurfaceFeature,nameSurfaceFaces} from './surfaces.js';
import type {ExactSheet} from '@crispcad/exact-kernel';
import type {BrepCache} from './step-import.js';
import type {ExactLimits} from './limits.js';
import {checkedKernel,loweringChecks} from './cross-check.js';
import type {LoweringChecks} from './cross-check.js';

/** The pre-flight part of ExactLimits: what one exact feature may touch. */
export type ExactFeatureLimits=Pick<ExactLimits,'maxFeatureEdges'|'maxShellFaces'>&Partial<Pick<ExactLimits,'maxStepImportBytes'>>;

/** Where an exact lowering failed: the body, the node inside it and its feature kind. */
export interface ExactDiagnostic {
 code:ExactKernelError['code'];
 bodyId:string;
 nodeId:string;
 /** Document node kind (`mesh`, `code`, `extrusion`, …). */
 feature:string;
 /** `stale-edge-reference` when chosen edges no longer resolve (exact-edge-references.ts). */
 reason?:string;
 /** `edge-group-changed`: how many edges were chosen by the feature's rule and how many it finds now. */
 counts?:{chosen:number;found:number};
 message:string;
}
export class ExactLoweringError extends ExactKernelError {
 constructor(readonly diagnostic:ExactDiagnostic,options?:{cause?:unknown}){super(diagnostic.code,diagnostic.message,options);this.name='ExactLoweringError';}
}

const unsupported=(message:string):never=>{throw new ExactKernelError('unsupported',message);};

function outlineProfile(k:ExactKernel,points:readonly SketchPoint[],bulges?:readonly number[]):ExactProfile{
 if(!bulges?.some(b=>b!==0)){
  sketchOutline([...points]); // same validity rules as the Manifold contour
  return k.profile.polygon([points]);
 }
 sketchOutline([...points],[...bulges]);
 const segments:PathSegment[]=points.map((point,i)=>{
  const next=points[(i+1)%points.length],bulge=bulges[i]??0;
  return bulge?{kind:'arc',via:sketchBulgeMidpoint(point,next,bulge),to:next}:{kind:'line',to:next};
 });
 return k.profile.path(points[0],segments);
}
const circleProfile=(k:ExactKernel,center:readonly [number,number],radius:number)=>{
 const circle=k.profile.circle(radius);
 return center[0]||center[1]?k.profile.translate(circle,[center[0],center[1]]):circle;
};

const drawnLoopProfile=(k:ExactKernel,loop:DrawnLoop)=>loop.kind==='circle'?circleProfile(k,loop.center,loop.radius)
 :k.profile.path(loop.points[0],loop.points.map((point,i):PathSegment=>{
  const next=loop.points[(i+1)%loop.points.length],bulge=loop.bulges[i];
  return bulge?{kind:'arc',via:sketchBulgeMidpoint(point,next,bulge),to:next}:{kind:'line',to:next};
 }));

/** The closed sketch region as an exact planar profile (arcs and circles stay exact). */
export function sketchProfile(k:ExactKernel,sketch:PlanarSketch,doc:CadDocument):ExactProfile{
 const p=sketch.profile;
 switch(p.kind){
  case 'rectangle':return k.profile.rectangle(featureValue(p.width,doc),featureValue(p.depth,doc),true);
  case 'circle':return circleProfile(k,p.center??[0,0],featureValue(p.radius,doc));
  case 'outline':return outlineProfile(k,p.points,p.bulges);
  case 'region':{
   // Validates loops (containment, disjoint holes) exactly as the Manifold contour does.
   evaluateSketchRegion(p.loops,value=>featureValue(value,doc));
   const loop=(entry:SketchLoop)=>entry.kind==='circle'
    ?circleProfile(k,[featureValue(entry.center[0],doc),featureValue(entry.center[1],doc)],featureValue(entry.radius,doc))
    :outlineProfile(k,entry.points,entry.bulges);
   const loops=p.loops.map(loop).map(profile=>({profile,area:k.profile.area(profile)})).sort((a,b)=>b.area-a.area);
   return k.profile.subtract(loops[0].profile,...loops.slice(1).map(entry=>entry.profile));
  }
  case 'drawing':{
   const loop=(l:DrawnLoop)=>drawnLoopProfile(k,l);
   const regions=drawingRegions(p).map(({outer,holes})=>holes.length?k.profile.subtract(loop(outer),...holes.map(loop)):loop(outer));
   return regions.length>1?k.profile.union(regions[0],...regions.slice(1)):regions[0];
  }
  case 'path':return unsupported('Close the sketch path before creating a solid.');
  default:return unsupported(`Sketch profile '${(p as {kind:string}).kind}' has no exact lowering.`);
 }
}

/** Fixed-axis X, then Y, then Z rotation, as in Manifold and the viewport. */
function rotateXYZ(k:ExactKernel,solid:ExactSolid,degrees:readonly number[]):ExactSolid{
 let out=solid;
 ([[1,0,0],[0,1,0],[0,0,1]] as Vec3[]).forEach((axis,i)=>{if(degrees[i])out=k.rotate(out,axis,degrees[i]);});
 return out;
}

/** What naming the faces of a lowered body noted down. */
export interface FaceNotes {
 /** Take meshes by their flat faces ('flat'), or with their circles but without other curves ('round'). */
 form?:'round'|'flat';
 /** Where certain, the operation that made a face (ExactFaceOrigin), by face name. */
 readonly origins:Map<string,string>;
 /** `<leaf>:f<k>` as documents before version 59 numbered the faces of leaves that have had names since, in
  * the kernel's order of this evaluation; `sure` where that order is always the same. */
 readonly old:Map<string,{name:string;sure:boolean}>;
 /** The order of faces and edges may differ in another evaluation: lists need an order of their own. */
 unsteady?:boolean;
}
export const faceNotes=():FaceNotes=>({origins:new Map(),old:new Map()});
/** Leaf constructions: their faces get names when the result must carry them (exact-edge-references.ts). */
const LEAF_KINDS=new Set(['box','cylinder','sphere','hole','code','extrusion','revolution','loft','exact-body','mesh']);
function nameLeafFaces(k:ExactKernel,solid:ExactSolid,node:SolidNode,notes:FaceNotes,script?:{shape:CodeShape;names:ScriptNames},smooth=false):ExactSolid{
 const topology=k.topology(solid),{faces}=topology,{id}=node;
 // A mesh with smooth outlines: its faces are named after them, and no number ever stood for one of them.
 if(smooth){notes.unsteady=true;return k.nameFaces(solid,settledNames(topology).map(name=>exactMadeFaceName(id,name)));}
 if(NUMBERED_FACE_KINDS.has(node.kind)){
  if(node.kind!=='exact-body')for(const face of faces)notes.origins.set(exactFaceName(id,face.index),`${id}~${node.kind}.${face.index}/${faces.length}`);
  return k.nameFaces(solid,faces.map(face=>exactFaceName(id,face.index)));
 }
 const names=settledNames(topology).map(name=>exactMadeFaceName(id,name)),sure=script?steadyOrder(script.shape):node.kind!=='extrusion'&&node.kind!=='loft',text=node.kind==='code'?shortHash(node.program.version+node.program.source):'';
 if(!sure)notes.unsteady=true;
 names.forEach((name,i)=>{
  notes.old.set(exactFaceName(id,i),{name,sure});
  const origin=script&&faces[i].name&&script.names.origins.get(faces[i].name!);if(origin)notes.origins.set(name,`${id}~${text}.${origin}`);
 });
 return k.nameFaces(solid,names);
}
/** A pattern copy's faces get the prefix `<pattern>#<copy>/` (faces without our names are left). */
const nameCopyFaces=(k:ExactKernel,solid:ExactSolid,patternId:string,copy:number)=>k.nameFaces(solid,k.topology(solid).faces.map(face=>isExactFaceName(face.name)?exactCopyFaceName(patternId,copy,face.name):null));

/**
 * Edge indices on `source` (lowered with face names) for an exact feature's edge references. A
 * reference that no longer resolves is an ExactEdgeReferenceError (stale), never another edge.
 */
export function resolveFeatureEdges(k:ExactKernel,doc:CadDocument,source:ExactSolid,references:Parameters<typeof resolveEdgeReferences>[1]):number[]{
 return resolveEdgeReferences(k.topology(source),references,face=>describeFaceName(doc,face));
}

/** A face name from before version 59 as it is called now, or undefined when its leaf has no such face. */
export function currentFaceName(notes:FaceNotes,name:string):{name:string;sure:boolean}|undefined{
 const leaf=name.lastIndexOf('/')+1,now=notes.old.get(name.slice(leaf));
 return now?{name:name.slice(0,leaf)+now.name,sure:now.sure}:undefined;
}
/** The other way round: what a face was called before version 59 (nothing for leaves still numbered). */
export function oldFaceNames(notes:FaceNotes):(name:string)=>{name:string;sure:boolean}|undefined{
 const back=new Map([...notes.old].map(([old,{name,sure}])=>[name,{name:old,sure}]));
 return name=>{const leaf=name.lastIndexOf('/')+1,was=back.get(name.slice(leaf));return was&&{name:name.slice(0,leaf)+was.name,sure:was.sure};};
}
type ExactFeatureNode=Extract<SolidNode,{kind:'exact-feature'}>;
/**
 * The edges a feature means. References from before version 59 number the faces in an order the kernel does
 * not keep for extruded bodies. Where that matters, the numbers are only followed if the feature's stored
 * display mesh still belongs to this model and shows the same result; else the edges that are gone from that
 * mesh are the ones meant, if they give that result. Otherwise the reference is reported.
 */
export function featureEdges(k:ExactKernel,doc:CadDocument,node:ExactFeatureNode,source:ExactSolid,references:readonly ExactEdgeReference[],notes:FaceNotes):number[]{
 // A rule for the edges (version 72): the edges it finds now, while they are as many as were chosen (edge-group-rule.ts).
 const group=isEdgeReferences(node.edges)?node.edges.group:undefined;
 if(group)return resolveEdgeGroup(k.topology(source),group,doc,node);
 if(!references.some(reference=>isOldEdgeReference(doc,reference)))return resolveFeatureEdges(k,doc,source,references);
 let sure=true;
 const now=references.map(reference=>({...reference,faces:reference.faces.map(face=>{
  if(!isOldFaceName(doc,face))return face;
  const current=currentFaceName(notes,face);if(!current?.sure)sure=false;return current?.name??face;
 }).sort() as [string,string]}));
 if(sure)return resolveFeatureEdges(k,doc,source,now);
 const fail=():never=>{throw new ExactEdgeReferenceError([],t('Its edges were chosen in an older version by face numbers that can change, and nothing shows any more which edges were meant. Choose the edges again; nothing was rebuilt.'));};
 const {display}=node;
 if(!display||display.sourceKey!==exactFeatureKey(doc,node.id))return fail();
 const topology=k.topology(source),size=topology.edges.reduce((m,e)=>e.points.reduce((n,p)=>Math.max(n,...p.map(Math.abs)),m),1),{size:amount,endSize,operation}=evaluateExactFeature(node,doc),sag=2*EXACT_DISPLAY_TOLERANCE.tolerance;
 const gone=topology.edges.flatMap((edge,i)=>{
  const n=edge.points.length,straight=edge.curve==='line',probes=straight?[edge.points[0].map((v,a)=>(v+edge.points[n-1][a])/2)]:Array.from({length:Math.min(5,n)},(_,j)=>edge.points[Math.round((n-1)*(.3+.1*j))]);
  return Math.max(...probes.map(p=>distanceToMesh(p,display)))>(straight?1e-5*size:sag)?[i]:[];
 });
 const volume=meshVolume(display),same=(indices:readonly number[])=>{
  if(!indices.every(i=>gone.includes(i)))return false;
  try{
   const built=operation==='fillet'?k.fillet(source,endSize!==undefined?{start:amount,end:endSize}:amount,{edgeIndices:indices}):chamferEdges(k,source,amount,{edgeIndices:indices});
   return Math.abs(meshVolume(displayTessellationOf(k,built,node.name))-volume)<=1e-6*Math.abs(volume);
  }catch{return false;}
 };
 let numbered:number[]|undefined;try{numbered=resolveFeatureEdges(k,doc,source,now);}catch{/* The numbers came in another order. */}
 if(numbered&&same(numbered))return numbered;
 if(gone.length===references.length&&same(gone))return gone;
 return fail();
}

/**
 * Face indices on `source` (lowered with face names where a choice names one). A name stands for the face
 * with every piece a later cut made of it; a face that is gone, or a normal that fits no or several faces, is an error.
 */
export function featureFaces(k:ExactKernel,doc:CadDocument,source:ExactSolid,choices:readonly ExactFaceChoice[]):number[]{
 const {faces}=k.topology(source),chosen=new Set<number>();
 for(const choice of choices){
  let found:number[];
  if('face' in choice){
   found=faces.flatMap(face=>face.name===choice.face?[face.index]:[]);
   if(!found.length)throw new ExactKernelError('invalid-input',t`The face ${describeFaceName(doc,choice.face)} no longer exists after an upstream change. Choose the face again; nothing was rebuilt.`);
  }else{
   const [x,y,z]=choice.faceNormal,along=(p:readonly number[])=>p[0]*x+p[1]*y+p[2]*z,facing=faces.filter(face=>face.surface==='plane'&&along(face.normal)>1-1e-9);
   const far=Math.max(...facing.map(face=>along(face.point))),outer=choice.outermost?facing.filter(face=>far-along(face.point)<1e-6*Math.max(1,Math.abs(far))):facing;
   if(!outer.length||!choice.outermost&&outer.length>1)throw new ExactKernelError('invalid-input',outer.length?t`Several flat faces look in the direction ${choice.faceNormal.join(', ')}; choose one by its name.`:t`No flat face looks in the direction ${choice.faceNormal.join(', ')}.`);
   found=outer.map(face=>face.index);
  }
  for(const index of found)chosen.add(index);
 }
 return [...chosen];
}
/** The plane drafted faces keep their size in: with the normal pointing the way the body gets narrower. */
function replaceOnPlane(k:ExactKernel,doc:CadDocument,source:ExactSolid,feature:{readonly faces?:readonly ExactFaceChoice[];readonly neutral?:ExactNeutralPlane;readonly size:number}):ExactSolid{
 const faces=featureFaces(k,doc,source,feature.faces!),plane=neutralPlane(k,doc,source,feature.neutral!);
 if(faces.length===1)return replaceFace(k,source,faces[0],plane,feature.size);
 // A slot made several faces of this one: each goes to the plane.
 const own=k.topology(source).faces.map(face=>face.name),tag=(index:number)=>`piece-${index}`;
 let solid=k.nameFaces(source,own.map((name,index)=>faces.includes(index)?tag(index):name));
 for(const index of faces){const at=k.topology(solid).faces.findIndex(face=>face.name===tag(index));if(at>=0)solid=replaceFace(k,solid,at,plane,feature.size);}
 return k.nameFaces(solid,k.topology(solid).faces.map(face=>{const piece=/^piece-(\d+)$/.exec(face.name??'');return piece?own[Number(piece[1])]??'':face.name;}));
}
function neutralPlane(k:ExactKernel,doc:CadDocument,source:ExactSolid,neutral:ExactNeutralPlane):NeutralPlane{
 if('origin' in neutral)return neutral;
 const {faces}=k.topology(source),[first,...rest]=featureFaces(k,doc,source,[neutral]).map(index=>faces[index]);
 const level=(face:typeof first)=>face.surface==='plane'&&face.normal.every((v,i)=>Math.abs(v-first.normal[i])<1e-9)&&Math.abs(face.normal.reduce((sum,v,i)=>sum+v*(face.point[i]-first.point[i]),0))<1e-6;
 if(first.surface!=='plane'||!rest.every(level))throw new ExactKernelError('invalid-input',t('The face that keeps its size must be flat.'));
 return {origin:first.point,normal:first.normal.map(v=>-v) as [number,number,number]};
}
/** Domes on several faces, one after the other: a face is found again by a mark of its own. */
function eachFace(k:ExactKernel,source:ExactSolid,faces:readonly number[],make:(solid:ExactSolid,index:number)=>ExactSolid):ExactSolid{
 if(faces.length===1)return make(source,faces[0]);
 const own=k.topology(source).faces.map(face=>face.name),tag=(index:number)=>`piece-${index}`;
 let solid=k.nameFaces(source,own.map((name,index)=>faces.includes(index)?tag(index):name));
 for(const index of faces){const at=k.topology(solid).faces.findIndex(face=>face.name===tag(index));if(at>=0)solid=make(solid,at);}
 return k.nameFaces(solid,k.topology(solid).faces.map(face=>{const piece=/^piece-(\d+)$/.exec(face.name??'');return piece?own[Number(piece[1])]??'':face.name;}));
}
/** Pieces of a split face move alone; all other faces as the kernel moves them. */
function pushFaces(k:ExactKernel,doc:CadDocument,source:ExactSolid,faces:readonly number[],distance:number):ExactSolid{
 const topology=k.topology(source),pieces=pieceFaces(doc,topology,faces),rest=faces.filter(index=>!pieces.includes(index));
 if(!pieces.length)return k.offsetFaces(source,{faceIndices:[...faces]},distance);
 if(rest.length)throw new ExactKernelError('invalid-input',t('Push or pull the pieces of a split face on their own, without other faces.'));
 return offsetPieces(k,source,pieces,distance);
}
const isRounding=(operation:string)=>operation==='fillet'||operation==='chamfer';
type KernelEdges=Parameters<ExactKernel['fillet']>[2];
function applyExactFeature(k:ExactKernel,doc:CadDocument,source:ExactSolid,feature:EvaluatedExactFeature,edges:KernelEdges,id:string):ExactSolid{
 const {operation,size}=feature,indices=(choices:readonly ExactFaceChoice[])=>({faceIndices:featureFaces(k,doc,source,choices)});
 if(operation==='fillet'){
  if(feature.endSize===undefined)return overFlatSeams(k,source,edges,(solid,chosen)=>filletEdges(k,solid,size,chosen));
  return k.fillet(source,{start:size,end:feature.endSize},edges);
 }
 if(operation==='chamfer'){
  if(!feature.measuredOn)return overFlatSeams(k,source,edges,(solid,chosen)=>chamferEdges(k,solid,size,chosen));
  const reference=indices(feature.measuredOn);
  return chamferEdges(k,source,size,edges,feature.angle!==undefined?{angle:feature.angle,reference}:{distance2:feature.distance2!,reference});
 }
 if(operation==='shell'){
  const {openFaces=[],direction,corners}=feature,options={...(direction?{direction}:{}),...(corners?{corners}:{})};
  // Open faces by normal go to the kernel as they are (as before version 60).
  if(openFaces.every((face):face is ExactFaceSelector=>'faceNormal' in face)){
   if(openFaces.length&&hasSplitFaces(doc,id)){const topology=k.topology(source),faceIndices=[...new Set(openFaces.flatMap(face=>wholeFace(topology,face.faceNormal).faceIndices))];if(faceIndices.length)return k.shell(source,size,{faceIndices},options);}
   return k.shell(source,size,openFaces,options);
  }
  return k.shell(source,size,indices(openFaces),options);
 }
 if(operation==='remove-faces')return k.removeFaces(source,indices(feature.faces!));
 if(operation==='remove-fillets')return k.removeFillets(source,feature.faces?.length?indices(feature.faces):undefined);
 if(operation==='replace-faces')return replaceOnPlane(k,doc,source,feature);
 if(operation==='move-faces')return moveFaces(k,source,indices(feature.faces!).faceIndices,{shift:feature.shift!,...(feature.turn?{turn:feature.turn}:{})});
 if(operation==='offset-faces')return pushFaces(k,doc,source,indices(feature.faces!).faceIndices,size);
 if(operation==='dome-faces'){const names=k.topology(source).faces.map(face=>face.name),chosen=indices(feature.faces!).faceIndices;let at=0;return eachFace(k,source,chosen,(solid,index)=>{const name=names[chosen[at++]];return domeFace(k,solid,index,size,name?splitFaceName(id,name):'');});}
 if(operation==='split-faces'){const {origin,normal}=neutralPlane(k,doc,source,feature.neutral!);return splitFaces(k,source,indices(feature.faces!).faceIndices,halfSpace(k,source,origin.map((v,i)=>v+normal[i]*size) as unknown as Vec3,normal),name=>splitFaceName(id,name));}
 return k.draft(source,indices(feature.faces!),size,neutralPlane(k,doc,source,feature.neutral!));
}

/** Sheets lowered in one request, next to its solids. */
const sheetCaches=new WeakMap<Map<string,ExactSolid>,Map<string,ExactSheet>>();
const sheetCache=(cache:Map<string,ExactSolid>)=>{let sheets=sheetCaches.get(cache);if(!sheets){sheets=new Map();sheetCaches.set(cache,sheets);}return sheets;};
/** A mesh as a body with smooth outlines, unless something in the document counts its faces as they were without them. */
const smoothBody=(k:ExactKernel,doc:CadDocument,node:Extract<SolidNode,{kind:'mesh'}>,notes:FaceNotes)=>notes.form||!smoothMeshForm(node.positions,node.indices)||numberedMeshes(doc).has(node.id)?undefined:smoothMeshSolid(k,node.positions,node.indices);
const hasSmoothMesh=(doc:CadDocument,id:string):boolean=>{const node=doc.nodes[id];return node.kind==='mesh'?!node.surface&&!!smoothMeshForm(node.positions,node.indices)&&!numberedMeshes(doc).has(id):modelInputs(node).some(input=>hasSmoothMesh(doc,input));};
const hasMesh=(doc:CadDocument,id:string):boolean=>doc.nodes[id].kind==='mesh'||modelInputs(doc.nodes[id]).some(input=>hasMesh(doc,input));
/** What can take long enough to be kept between requests (kept-solids.ts). */
const KEPT_KINDS=new Set<SolidNode['kind']>(['boolean','pattern','mesh','extrusion','revolution','code','exact-feature']);
function lowerNode(k:ExactKernel,doc:CadDocument,id:string,bodyId:string,cache:Map<string,ExactSolid>,limits?:ExactFeatureLimits,named=false,breps?:BrepCache,notes:FaceNotes=faceNotes(),checks?:LoweringChecks):ExactSolid{
 const key=named?'named:'+id:id;
 const cached=cache.get(key);if(cached)return cached;
 const node=doc.nodes[id] as SolidNode,keep=KEPT_KINDS.has(node.kind)&&breps?.kept,made=keep?keep.key(doc,id,bodyId,notes.form):undefined,keepKey=made&&(node.kind==='exact-feature'?JSON.stringify(limits??null):'')+made; // What is too large for one host's limits stays refused there.
 if(keep&&keepKey!==undefined){
  const found=keep.find(keepKey,named);
  if(found){noteAll(notes,found.notes);cache.set(key,found.solid);return found.solid;}
  // Built with notes of its own, so that they can be kept with it.
  const own:FaceNotes={...faceNotes(),...(notes.form?{form:notes.form}:{})},started=performance.now(),solid=buildNode(k,doc,id,bodyId,cache,limits,named,breps,own,checks);
  noteAll(notes,own);if(!breps!.owns(solid))keep.offer(keepKey,named,solid,own,performance.now()-started);return solid;
 }
 return buildNode(k,doc,id,bodyId,cache,limits,named,breps,notes,checks);
}
/** Adds what was noted on one part to the notes on the whole. */
function noteAll(to:FaceNotes,from:Pick<FaceNotes,'origins'|'old'|'unsteady'>):void{
 for(const [name,origin] of from.origins)to.origins.set(name,origin);for(const [name,now] of from.old)to.old.set(name,now);if(from.unsteady)to.unsteady=true;
}
/** Live flat face frame in `consumerId`'s local evaluation frame, read directly from the exact B-rep of the face's body. */
function liveFacePathFrame(k:ExactKernel,doc:CadDocument,consumerId:string,sketch:PlanarSketch,lowerBody:(body:string)=>ExactSolid):FaceFrame|undefined{
 if(!isFacePlane(sketch.plane))return undefined;
 if(sketch.plane.at)throw new ExactKernelError('invalid-input',t('A sketch on a curved face cannot be used as a path.'));
 const face=sketch.plane.face,body=facePathBody(doc,sketch.plane,root=>bodyUsesSketch(doc,root,sketch.id));
 if(!body||!doc.nodes[body])return undefined;
 const faces=k.topology(lowerBody(body)).faces.filter(f=>f.name===face);
 const found=flatFaceOf(faces,()=>describeFaceName(doc,face));
 return placeFaceFrame(faceSketchFrame(doc,body,face,found),relativeBodyPlacement(doc,body,consumerId));
}
function buildNode(k:ExactKernel,doc:CadDocument,id:string,bodyId:string,cache:Map<string,ExactSolid>,limits:ExactFeatureLimits|undefined,named:boolean,breps:BrepCache|undefined,notes:FaceNotes,checks:LoweringChecks|undefined):ExactSolid{
 const key=named?'named:'+id:id,node=doc.nodes[id] as SolidNode;
 let solid:ExactSolid,script:{shape:CodeShape;names:ScriptNames}|undefined,smoothed:ExactSolid|undefined;
 try{
  switch(node.kind){
   case 'box':solid=k.box(node.size);break;
   case 'cylinder':solid=k.cylinder(node.radius,node.height);break;
   case 'sphere':solid=k.sphere(node.radius);break;
   // A standard hole: the same profile Manifold revolves; SMLib makes its walls true cylinders and cones.
   case 'hole':{const profile=holeProfile(node);solid=k.revolve(k.profile.polygon([profile]),360);if(named)solid=nameRevolved(k,solid,polygonSource(profile),false);break;}
   case 'code':{
    let program=node.program,rebuilt=false;
    if(node.sweep){
     const pathSketch=doc.sketches?.[node.sweep.path];
     if(pathSketch&&isFacePlane(pathSketch.plane)){
      const liveFrame=liveFacePathFrame(k,doc,id,pathSketch,body=>lowerNode(k,doc,body,bodyId,cache,limits,true,breps,notes,checks));
      if(liveFrame){
       const made=sweepSource(doc,node.sweep,liveFrame,id);
       if(made.source!==program.source){program={...program,version:made.version,source:made.source};rebuilt=true;}
      }
     }
    }
    const kept=rebuilt?undefined:breps?.script(program);
    if(kept){if(named){script=kept;solid=kept.solid;}else solid=k.nameFaces(kept.solid,k.topology(kept.solid).faces.map(()=>''));break;}
    const {shape}=compileCode(program),names=named?scriptNames(shape):undefined;
    const lowered=lowerCodeShape(k,shape,names);if(names)script={shape,names};
    if(!lowered)throw new ExactKernelError('invalid-input','Code produces no printable solid.');
    solid=lowered;break;
   }
   case 'extrusion':{
    const {distance,start,plane,datumTransform}=evaluateExtrusion(node,doc);
    const sketch=doc.sketches![node.sketchId];
    solid=k.extrude(sketchProfile(k,sketch,doc),distance);
    if(named)solid=nameExtruded(k,solid,sketchSource(sketch,v=>featureValue(v,doc)));
    if(start)solid=k.translate(solid,[0,0,start]);
    if(plane==='XZ')solid=rotateXYZ(k,solid,[90,0,0]);
    else if(plane==='YZ')solid=rotateXYZ(k,solid,[90,0,90]);
    if(datumTransform){
     if(datumTransform.rotation.some(v=>v!==0))solid=rotateXYZ(k,solid,datumTransform.rotation);
     if(datumTransform.position.some(v=>v!==0))solid=k.translate(solid,datumTransform.position);
    }
    break;
   }
   case 'revolution':{
    const sketch=doc.sketches![node.sketchId];
    const liveFrame=sketch&&isFacePlane(sketch.plane)?liveFacePathFrame(k,doc,id,sketch,body=>lowerNode(k,doc,body,bodyId,cache,limits,true,breps,notes,checks)):undefined;
    const {plane,datumTransform,angle,axisOffset,axis2d,revolveFrame}=evaluateRevolution(node,doc,liveFrame);
    let profile=sketchProfile(k,sketch,doc);
    if(axis2d){
     if(axis2d.origin[0]||axis2d.origin[1])profile=k.profile.translate(profile,[-axis2d.origin[0],-axis2d.origin[1]]);
     if(Math.abs(axis2d.angleDeg)>1e-9)profile=k.profile.rotate(profile,axis2d.angleDeg);
    }else if(axisOffset){
     profile=k.profile.translate(profile,[-axisOffset,0]);
    }
    solid=revolveProfile(k,profile,angle);
    if(named){
     const baseSource=sketchSource(sketch,v=>featureValue(v,doc));
     const namedSource=axis2d
      ?([u,v]:readonly [number,number])=>baseSource([axis2d.origin[0]+u*axis2d.radial[0]+v*axis2d.dir[0],axis2d.origin[1]+u*axis2d.radial[1]+v*axis2d.dir[1]])
      :shiftedSource(baseSource,-axisOffset);
     solid=nameRevolved(k,solid,namedSource,k.profile.bounds(profile).max[0]<=0);
    }
    if(revolveFrame){
     solid=putOn(k,solid,revolveFrame,revolveFrame.origin);
    }else{
     if(plane==='XY')solid=rotateXYZ(k,solid,[-90,0,0]);
     else if(plane==='YZ')solid=rotateXYZ(k,solid,[0,0,90]);
     if(axisOffset)solid=k.translate(solid,plane==='YZ'?[0,axisOffset,0]:[axisOffset,0,0]);
     if(datumTransform){
      if(datumTransform.rotation.some(v=>v!==0))solid=rotateXYZ(k,solid,datumTransform.rotation);
      if(datumTransform.position.some(v=>v!==0))solid=k.translate(solid,datumTransform.position);
     }
    }
    break;
   }
   case 'loft':{
    const lofted=lowerLoft(k,doc,node,sketch=>sketchProfile(k,sketch,doc),named?sketch=>sketchSource(sketch,v=>featureValue(v,doc)):undefined,body=>lowerNode(k,doc,body,bodyId,cache,limits,true,breps,notes,checks));
    checks?.shown(doc,node,()=>displayTessellationOf(k,lofted,node.name));
    solid=lofted;break;
   }
   case 'mirror':{
    if(node.suppressed){solid=lowerNode(k,doc,node.source,bodyId,cache,limits,named,breps,notes,checks);break;}
    const {axis,offset}=evaluateMirror(node,doc),normal:[number,number,number]=[0,0,0];
    normal[axis]=1;
    const source=lowerNode(k,doc,node.source,bodyId,cache,limits,named,breps,notes,checks);
    solid=k.mirror(source,normal);
    if(offset){const position:[number,number,number]=[0,0,0];position[axis]=2*offset;solid=k.translate(solid,position);}
    const turn=(v:Vec3)=>v.map((c,i)=>i===axis?-c:c) as Vec3;
    moveSheetPart(source,solid,turn,p=>turn(p).map((c,i)=>i===axis?c+2*offset:c) as Vec3);
    break;
   }
   case 'rib':{
    const source=lowerNode(k,doc,node.source,bodyId,cache,limits,named,breps,notes,checks);
    solid=node.suppressed?source:exactRib(k,source,evaluateRib(node,doc),shape=>lowerCodeShape(k,shape));
    if(!node.suppressed)notes.unsteady=true;
    break;
   }
   case 'split':{
    if(node.suppressed){solid=lowerNode(k,doc,node.source,bodyId,cache,limits,named,breps,notes,checks);break;}
    // The exact kernel cuts the B-rep: the cut face is an exact plane, the others keep their surfaces.
    const {normal,offset}=evaluateSplit(node,doc),source=lowerNode(k,doc,node.source,bodyId,cache,limits,named,breps,notes,checks);
    const empty=()=>new ExactKernelError('invalid-input',node.side==='positive'?t('Nothing of the body lies on the + side of the split plane'):t('Nothing of the body lies on the − side of the split plane'));
    let parts:[ExactSolid,ExactSolid];
    // The kernel refuses a plane that leaves one side empty; that is this node's error, in our words.
    try{parts=k.splitByPlane(source,normal,offset);}catch(error){if(error instanceof Error&&/nothing of the part lies/i.test(error.message))throw empty();throw error;}
    solid=node.side==='positive'?parts[0]:parts[1];
    if(k.solidCount(solid)<1||!(k.volume(solid)>1e-8))throw empty();
    keepSheetPart(source,solid);
    break;
   }
   case 'pattern':{
    if(node.suppressed){solid=lowerNode(k,doc,node.source,bodyId,cache,limits,named,breps,notes,checks);break;}
    const sketchId=patternSketchId(node.pattern),pathSketch=sketchId?doc.sketches?.[sketchId]:undefined;
    const liveFrame=pathSketch&&isFacePlane(pathSketch.plane)?liveFacePathFrame(k,doc,id,pathSketch,body=>lowerNode(k,doc,body,bodyId,cache,limits,true,breps,notes,checks)):undefined;
    const pattern=evaluatePattern(node,doc,liveFrame),source=lowerNode(k,doc,node.source,bodyId,cache,limits,named,breps,notes,checks),copies=pattern.mode==='points'?pattern.copies.map(({offset})=>k.translate(source,offset)):[source];
    if(pattern.mode==='path'){
     for(const {axis,angle,from,to} of pattern.moves){const by=to.map((v,i)=>v-from[i]) as [number,number,number],turned=angle?k.rotate(source,axis,angle,from):source;copies.push(k.translate(turned,by));}
    }else if(pattern.mode==='linear'){
     for(const {offset} of pattern.copies.slice(1))copies.push(k.translate(source,offset));
    }else if(pattern.mode==='circular'){
     const step=pattern.sweep/(Math.abs(pattern.sweep)===360?pattern.count:pattern.count-1),axis:[number,number,number]=[0,0,0];
     axis[pattern.axis]=1;
     for(let i=1;i<pattern.count;i++)copies.push(k.rotate(source,axis,i*step,pattern.center));
    }
    // Copies share their source's face names; each copy's faces get their own.
    if(named)copies.forEach((copy,i)=>{copies[i]=nameCopyFaces(k,copy,id,pattern.mode==='linear'||pattern.mode==='points'?pattern.copies[i].index:i);});
    solid=k.union(copies[0],...copies.slice(1));notes.unsteady=true;
    break;
   }
   case 'boolean':{
    if(node.useHoleRoles||node.operation!=='subtract')notes.unsteady=true;
    const crowded=crowdedMeshes(doc,id,!!notes.form);if(crowded)return unsupported(crowded);
    const touching=overlapCorners(doc,id);
    // Many boxes in one body, as in a QR code: drawn as a whole, unless something counts the faces of one of them.
    const parts=notes.form?undefined:unionParts(touching??doc,id);
    if(parts&&parts.boxes.length>=MIN_JOINED_BOXES&&!parts.boxes.some(box=>numberedMeshes(doc).has(box.id))){
     const joined=joinedBoxes(k,parts.boxes,named);
     if(joined)try{solid=parts.others.length?k.union(joined,...parts.others.map(input=>lowerNode(k,touching??doc,input,bodyId,touching?new Map():cache,limits,named,breps,notes,checks))):joined;break;}
     catch(error){if(!(error instanceof ExactKernelError)||error.code!=='kernel-failure')throw error;}
    }
    const join=(made:Map<string,ExactSolid>,noted:FaceNotes,from=doc)=>{
     let result:ExactSolid;
     const operands=node.inputs.map(input=>lowerNode(k,from,input,bodyId,made,limits,named,breps,noted,checks));
     if(node.useHoleRoles){
      const solids=operands.filter((_,i)=>doc.nodes[node.inputs[i]].role!=='hole'),holes=operands.filter((_,i)=>doc.nodes[node.inputs[i]].role==='hole');
      if(!solids.length)unsupported('A combination of holes only has no solid to export.');
      const base=solids.length>1?k.union(solids[0],...solids.slice(1)):solids[0];
      result=holes.length?k.subtract(base,...holes):base;
      if(solids.length===1)keepSheetPart(base,result);
     }else result=node.operation==='union'?k.union(operands[0],...operands.slice(1)):node.operation==='subtract'?k.subtract(operands[0],...operands.slice(1)):k.intersect(operands[0],...operands.slice(1));
     // A sheet with something drilled or cut away is still that sheet.
     if(!node.useHoleRoles&&node.operation==='subtract')keepSheetPart(operands[0],result);
     return result;
    };
    try{solid=touching?join(new Map(),notes,touching):join(cache,notes);}
    catch(error){
     // Round forms found in meshes can touch where their flat faces cross cleanly: then the flat faces are used.
     if(notes.form==='flat'||!(error instanceof ExactKernelError)||error.code!=='kernel-failure'||!hasMesh(doc,id))throw error;
     // By their flat faces the kernel would take minutes.
     if(crowdedMeshes(doc,id,true))throw error;
     // First the form saved face numbers stand for, so that numbers chosen on either result keep their meaning.
     const lesser=(['round','flat'] as const).slice(notes.form||!hasSmoothMesh(doc,id)?1:0);let found:ExactSolid|undefined;
     for(const form of lesser)try{found=join(new Map(),{...notes,form},touching??doc);break;}catch{/* The next one, or the first error. */}
     if(!found)throw error;solid=found;
    }
    break;
   }
   case 'exact-feature':{
    if(node.suppressed){solid=lowerNode(k,doc,node.source,bodyId,cache,limits,named,breps,notes,checks);break;}
    // Always rebuilt on the exact source; the stored display mesh is never used here.
    // Edge references need face names on the source (only then are faces named: documents
    // without them lower exactly as before).
    const feature=evaluateExactFeature(node,doc);
    if(feature.surface){
     // Thicken, join and split (version 63): sheets have no twin in the mesh kernel; surfaces.ts checks these results.
     const lowering={solid:(key:string)=>{const solid=lowerNode(k,doc,key,bodyId,cache,limits,named,breps,notes,checks);checks?.body(doc,key,solid);return solid;},cache:sheetCache(cache)};
     solid=applySurfaceFeature(k,doc,node,feature.surface,lowering);
     checks?.feature(doc,node,feature,solid,solid,()=>displayTessellationOf(k,solid,node.name));
     if(named)solid=nameSurfaceFaces(k,solid,node.id);
     notes.unsteady=true;
     break;
    }
    const references=isEdgeReferences(feature.edges)?feature.edges.references:undefined;
    let source=lowerNode(k,doc,node.source,bodyId,cache,limits,named||!!references||!!feature.sheet||!!feature.sketchId||feature.operation==='offset-pull'||exactFeatureFaceNames(feature).length>0,breps,notes,checks);
    checks?.body(doc,node.source,source);
    if(feature.sheet){
     solid=applySheetMetal(k,doc,source,id,feature.sheet,{edges:()=>resolveFeatureEdges(k,doc,source,references!),faces:choices=>featureFaces(k,doc,source,choices),profile:sketch=>sketchProfile(k,sketch,doc)});
     checks?.feature(doc,node,feature,source,solid,()=>displayTessellationOf(k,solid,node.name));
     break;
    }
    if(feature.sketchId){
     // A sketch on a face of the source, extruded from it or cut into it (face-sketch.ts); its new faces are named.
     const resolveUpTo=(choice:ExactFaceChoice):FaceOnBody=>{
      const otherBody=upToFaceBody(doc,id,choice);
      if(otherBody&&doc.nodes[otherBody]&&'face' in choice){
       const otherSolid=lowerNode(k,doc,otherBody,bodyId,cache,limits,true,breps,notes,checks);
       const pieces=k.topology(otherSolid).faces.filter(f=>f.name===choice.face);
       const found=flatFaceOf(pieces,()=>describeFaceName(doc,choice.face));
       const {m,d}=placementAfter(placementBack(ownPlacement(node.transform)),relativeBodyPlacement(doc,otherBody,id));
       const pt=found.point,nm=found.normal;
       const point:Vec3=[m[0]*pt[0]+m[1]*pt[1]+m[2]*pt[2]+d[0],m[3]*pt[0]+m[4]*pt[1]+m[5]*pt[2]+d[1],m[6]*pt[0]+m[7]*pt[1]+m[8]*pt[2]+d[2]];
       const {m:inv}=placementBack({m,d});
       const nx=inv[0]*nm[0]+inv[3]*nm[1]+inv[6]*nm[2],ny=inv[1]*nm[0]+inv[4]*nm[1]+inv[7]*nm[2],nz=inv[2]*nm[0]+inv[5]*nm[1]+inv[8]*nm[2];
       const nl=Math.hypot(nx,ny,nz)||1;
       return {point,normal:[nx/nl,ny/nl,nz/nl]};
      }
      const {faces}=k.topology(source),found=featureFaces(k,doc,source,[choice]).map(index=>faces[index]);
      return flatFaceOf(found,()=>'face' in choice?describeFaceName(doc,choice.face):choice.faceNormal.join(','));
     };
     solid=applyFaceSketch(k,doc,node,source,feature,sketch=>sketchProfile(k,sketch,doc),resolveUpTo);
     checks?.feature(doc,node,feature,source,solid,()=>displayTessellationOf(k,solid,node.name));
     break;
    }
    if(feature.operation==='offset-pull'){
     if(limits)checkExactFeatureCost(source,feature.operation,undefined,limits);
     solid=applyFaceBoundaryPull(k,doc,node,source,feature,featureFaces(k,doc,source,feature.faces!),loop=>drawnLoopProfile(k,loop));
     checks?.feature(doc,node,feature,source,solid,()=>displayTessellationOf(k,solid,node.name));
     notes.unsteady=true;
     break;
    }
    let edges=references?{edgeIndices:featureEdges(k,doc,node,source,references,notes)}:feature.edges as 'all'|{faceNormal:Vec3;outermost?:true}|undefined;
    // A face named by its direction is the whole face, also where it was split.
    if(edges&&typeof edges==='object'&&'faceNormal' in edges&&hasSplitFaces(doc,node.source)){const {edgeIndices}=wholeFace(k.topology(source),edges.faceNormal as Vec3);if(edgeIndices.length)edges={edgeIndices};}
    // Refuse a job that is too large for this host before the kernel runs it (see limits.ts).
    if(limits)checkExactFeatureCost(source,feature.operation,edges,limits);
    try{solid=applyExactFeature(k,doc,source,feature,edges,node.id);}
    catch(error){
     // A rule for the edges (all, or around a face) holds for the body without smooth outlines too. A round too large
     // for the smooth outline is too large for one of many short edges as well.
     if(references||exactFeatureFaceNames(feature).length||notes.form||!(error instanceof ExactKernelError)||error.code!=='kernel-failure'||/is too large; the rounds/.test(error.message)||!hasSmoothMesh(doc,node.source))throw error;
     try{source=lowerNode(k,doc,node.source,bodyId,new Map(),limits,named,breps,{...notes,form:'round'},checks);solid=applyExactFeature(k,doc,source,feature,edges,node.id);}catch{throw error;}
    }
    checks?.feature(doc,node,feature,source,solid,()=>displayTessellationOf(k,solid,node.name));
    if(named||references||exactFeatureFaceNames(feature).length)solid=nameFeatureFaces(k,solid,source,node.id,feature.operation,feature.size);
    if(isRounding(feature.operation))keepSheetPart(source,solid);
    break;
   }
   case 'exact-body':
    // An imported STEP body: its stored B-rep, read by the kernel (cached between requests).
    solid=breps?breps.solid(node):createBrepCache(k,0).solid(node);break;
   case 'instance':{
    // A linked instance (document version 51): the source's construction without its placement
    // (only its scale), lowered once per request and shared by every instance of it. Faces keep
    // the source's leaf names, so a mate names an instance's face as it names the source's.
    const source=doc.nodes[node.source] as SolidNode,localKey=(named?'named:':'')+'local:'+node.source;
    let base=cache.get(localKey);
    if(!base){
     const local={...doc,nodes:{...doc.nodes,[source.id]:{...source,transform:{...identityTransform(),scale:[...source.transform.scale] as Vec3}}}};
     base=lowerNode(k,local,source.id,bodyId,new Map(),limits,named,breps,notes,checks);cache.set(localKey,base);
    }
    solid=base;break;
   }
   case 'surface':return unsupported(sheetMessage(node));
   case 'mesh':solid=node.surface?unsupported('Reference surfaces have no exact solid.'):(smoothed=smoothBody(k,doc,node,notes))??meshSolid(k,node.positions,node.indices,notes.form==='flat');break;
   default:return unsupported(`'${(node as {kind:string}).kind}' has no exact lowering.`);
  }
  if(named&&LEAF_KINDS.has(node.kind))solid=nameLeafFaces(k,solid,node,notes,script,!!smoothed);
  // Later steps would join the pieces of a split face again (version 109). A face that is taken out takes its pieces along.
  const from=node.kind==='exact-feature'&&!node.suppressed&&node.operation!=='remove-faces'?[node.source]:node.kind==='boolean'?node.operation==='union'||node.useHoleRoles?node.inputs:node.inputs.slice(0,1):[];
  if(named)for(const input of from)if(hasSplitFaces(doc,input)&&doc.nodes[input].role!=='hole')solid=keepPieces(k,doc,lowerNode(k,doc,input,bodyId,cache,limits,true,breps,notes,checks),solid);
  const {scale,rotation,position}=node.transform,own=solid;
  if(scale.some(v=>v!==1))solid=k.scale(solid,scale);
  solid=rotateXYZ(k,solid,rotation);
  if(position.some(v=>v!==0))solid=k.translate(solid,position);
  if(solid!==own&&scale.every(v=>v===scale[0])){
   const m=rotationMatrix(rotation) as readonly number[],turn=(v:Vec3)=>[0,1,2].map(i=>m[3*i]*v[0]+m[3*i+1]*v[1]+m[3*i+2]*v[2]) as Vec3;
   moveSheetPart(own,solid,turn,p=>turn(p).map((v,i)=>v*scale[0]+position[i]) as Vec3,scale[0]);
  }
 }catch(error){
  if(error instanceof ExactLoweringError)throw error;
  const code=error instanceof ExactKernelError?error.code:'invalid-input';
  if(error instanceof ExactEdgeReferenceError)
   throw new ExactLoweringError({code:'invalid-input',bodyId,nodeId:id,feature:node.kind,reason:error.code,...(error instanceof ExactEdgeGroupError?{counts:{chosen:error.count,found:error.found}}:{}),message:`${node.name}: ${error.message}`},{cause:error});
  let message=error instanceof Error?error.message:String(error);
  // The kernel's own guard on shell/offset steps (`guardSeconds`: 20 s by default; the editor's
  // exact worker derives it from the request budget): its message ends in a developer hint
  // (setGuardSeconds), so say what happened instead.
  const guard=/the kernel did not finish within ([\d.]+) s/.exec(message);
  if(guard)message=t`The exact kernel stopped this step at its own ${guard[1]} s limit, so it was not built. The model was not changed. Try a simpler body.`;
  throw new ExactLoweringError({code,bodyId,nodeId:id,feature:node.kind,message:`${node.name} (${node.kind}): ${message}`},{cause:error});
 }
 cache.set(key,solid);return solid;
}

/** A node built and checked against the mesh kernel (cross-check.ts): the one way to an exact solid of a document. */
function checkedNode(k:ExactKernel,doc:CadDocument,id:string,bodyId:string,named:boolean,options:{limits?:ExactFeatureLimits;breps?:BrepCache;notes?:FaceNotes}):ExactSolid{
 const checks=loweringChecks(k),solid=lowerNode(checkedKernel(k),doc,id,bodyId,new Map(),options.limits,named||hasSplitFaces(doc,id),options.breps,options.notes,checks);
 checks?.body(doc,id,solid);return solid;
}
/** One top-level body as an exact solid, in world millimetres. Call inside `k.scope` (or dispose
 * the result); intermediate solids are owned by the caller's scope. */
export function lowerDocumentBody(k:ExactKernel,doc:CadDocument,bodyId:string,options:{limits?:ExactFeatureLimits;breps?:BrepCache;named?:boolean;notes?:FaceNotes}={}):ExactSolid{
 if(!doc.roots.includes(bodyId))throw new ExactKernelError('invalid-input',`${bodyId} is not a top-level body.`);
 return checkedNode(k,doc,bodyId,bodyId,!!options.named,options);
}

/** Any node as an exact solid in its parent's frame (its own transform applied). Call inside
 * `k.scope`. With `local`, the node's own transform is left out (the frame of its inputs). */
export function lowerDocumentNode(k:ExactKernel,doc:CadDocument,id:string,options:{local?:boolean;limits?:ExactFeatureLimits;named?:boolean;breps?:BrepCache;notes?:FaceNotes}={}):ExactSolid{
 const node=doc.nodes[id];
 if(!node)throw new ExactKernelError('invalid-input',`${id} is not a node of this model.`);
 const source=options.local?{...doc,nodes:{...doc.nodes,[id]:{...node,transform:identityTransform()}}}:doc;
 const bodyId=doc.roots.find(root=>root===id)??id;
 return checkedNode(k,source,id,bodyId,!!options.named,options);
}
