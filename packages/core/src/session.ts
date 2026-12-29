import {INSTRUCTIONS_DOCUMENT_VERSION,INSTRUCTIONS_VIEW_DOCUMENT_VERSION,checkInstructions,mergeInstructions} from './instructions.js';
import type {BuildInstructions} from './instructions.js';
import {REQUIREMENTS_DOCUMENT_VERSION,REQUIREMENT_DETAILS_DOCUMENT_VERSION} from './requirements.js';
import {PRINTER_FITS_DOCUMENT_VERSION,JOINT_FITS_DOCUMENT_VERSION,BRICK_FIT_DOCUMENT_VERSION,needsBrickFitVersion,needsThreadFitVersion,MAX_PRINTER_PROFILES,activeProfile,applyPrinterFits,findFit,fitExpression,fitValue} from './printer-fits.js';
import type {PrinterProfile,PrinterSettings} from './printer-fits.js';
import type {Requirement} from './requirements.js';
import {DIMENSION_SET_DOCUMENT_VERSION,FEATURE_DIMENSION_DOCUMENT_VERSION,DIMENSION_IDENTITY_DOCUMENT_VERSION,dimensionIdentityUsed,isAssemblyCircleSource,EXACT_DRAWING_DOCUMENT_VERSION,GDT_DRAWING_DOCUMENT_VERSION,ZONE_GRID_DOCUMENT_VERSION,BEND_TABLE_DOCUMENT_VERSION,drawingAssemblyAvailable,initializeDrawingOutlineIds,isAssemblyDrawingSource,isDrawingArc,isDrawingVertex,resolveDrawingSource,retainDrawingVertexIds} from './drawing-sheet.js';
import type {DrawingInputs} from './drawing-sheet.js';
import {defaultSimulationSettings,upgradeSimulation,jointAtWorldFrame,localToWorldPoint,materialPhysics,simulationTracers} from './simulation.js';
import {eulerFromMatrix,rotationMatrix} from './fasteners.js';
import type {HoleFeature} from './fasteners.js';
import {SPLIT_DOCUMENT_VERSION,splitSideName} from './split.js';
import type {SplitFeature,SplitSide} from './split.js';
import {ribInputs} from './rib-feature.js';
import type {RibFeature,RibInputs} from './rib-feature.js';
import {mapSweepSketches,refreshSweeps,sweepInputs,sweepSource} from './sweep-feature.js';
import type {SweepInputs} from './sweep-feature.js';
import {LOFT_INPUT_KEYS,followCopiedLoftBodies,loftBodies,loftInputs,loftVersion,withLoftBodies,loftKey,mapLoftSketches,nodeSketchIds} from './loft-feature.js';
import type {LoftInputs} from './loft-feature.js';
import {hasTextAlong,otherBodies} from './sketch-made.js';
import {copyFollowedBodies} from './followed-bodies.js';
import {FINISHES,faceLooks,isFinish,mapLookIds,paintFacesOf} from './face-looks.js';
import type {FacePaint,Finish} from './face-looks.js';
import {EDGE_LINE_DOCUMENT_VERSION,FACE_LOOKS_DOCUMENT_VERSION,KEPT_TOOL_DOCUMENT_VERSION,MEETING_CURVES_DOCUMENT_VERSION,PRINTABLE_THREAD_DOCUMENT_VERSION,SPACE_RULES_DOCUMENT_VERSION,SPACE_CURVE_DOCUMENT_VERSION,OTHER_BODY_EDGES_DOCUMENT_VERSION,TEXT_ALONG_DOCUMENT_VERSION,CURVED_SKETCH_DOCUMENT_VERSION} from './document-version.js';
import type {SimulationSettings} from './simulation.js';
import {mapMakerFaces} from './sketch-made.js';
import {drawingHolds,solveDrawingFor} from './sketch-rules.js';
import {spaceHolds,solveSpaceFor} from './space-rules.js';
import {hasEdgeLine,hasSpaceRules,hasSpaceWays} from './space-curve.js';
import type {SpaceProfile} from './space-curve.js';
import type {SketchSolver} from './sketch-rules.js';
// SPDX-License-Identifier: BSD-3-Clause
import {generateModelSource,compileModelSource,updateModelSource,sameModelValue} from './model-source.js';
import {t} from './i18n.js';
import {extractPrismaticProfile} from './prismatic-mesh.js';
import type {ModelProvenanceRecord} from './model-provenance.js';
import {declaredRecord,DECLARED_LICENCE_DOCUMENT_VERSION} from './content-licence.js';
import type {LicencedSource} from './content-licence.js';
import {assertProvenanceUpgrade,pruneModelProvenance} from './model-provenance.js';
import {pruneAssemblyReferences,constructionInputs,isCube,constrainCubeEdit,constrainCubeTransform, checkDocument, createDocument, freezeDocument, identityTransform, newId, parseDocument, pruneDocument, serializeDocument, validateDocument } from './document.js';
import type { CadDocument, Primitive, SolidNode, Transform, Vec3 } from './document.js';
import {applyConfiguration,captureConfiguration,groupBodies as assemblyGroupBodies} from './assembly.js';
import type {AssemblyDesign,AssemblyGroup,ExplodedView} from './assembly.js';
import {applyDocumentCommand,checkKernelIdentity,copySessionCommand,createDocumentCommand,parseSessionCommand,sameSessionValue,sessionCommandRecord} from './session-commands.js';
import type {KernelIdentity} from './session-commands.js';
import type {SessionCommand,SessionCommandRecord} from './session-commands.js';
import type {CadJoint, PartMassOverride, PartPhysics } from './physics.js';
import { COLLISION_PROXY_DOCUMENT_VERSION, JOINT_DRIVE_DOCUMENT_VERSION, MASS_OVERRIDE_DOCUMENT_VERSION, defaultPartPhysics, allocateMotorPort, pruneGearMeshes } from './physics.js';
import {CODE_BINDING_DOCUMENT_VERSION,codeParameter, applyParametricBindings, assertDrivenEdit } from './parameters.js';
import type {CodeProgram} from './code.js';
import {compileCode} from './code.js';
import {hasTriangulatedLofts,normalizeCodeRevisions} from './code-revision.js';
import {isOpenProfile,checkSketchCollection,closePathProfile,evaluateSketch,featureValue,hasPatternGrid,mapPatternSketch,isDatumPlane,isFacePlane,isSketchFeature} from './features.js';
import type {DatumPlane,PlanarSketch,SketchFaceFrame,SketchFacePlane,SketchPlane,SketchProfile,FeatureScalar,RevolutionFeature,MirrorFeature,PatternFeature,PatternSettings} from './features.js';
import {DRAWN_SKETCH_DOCUMENT_VERSION,SKETCH_MAKERS_DOCUMENT_VERSION,DATUM_AND_CODE_POSTOP_DOCUMENT_VERSION,FEATURE_TIMELINE_DOCUMENT_VERSION,RIB_DOCUMENT_VERSION} from './document-version.js';
import {isSingleInputWrapper,moveBodyStep,reorderStep,stepReach,spliceStepBefore,stepsAbove} from './body-steps.js';
import {EXTENDED_SKETCH_CONSTRAINTS_DOCUMENT_VERSION,isOutlineCurveRule,needsExtendedSketchConstraintsVersion,outlineBulgesForCurves,outlineCurvesSatisfied,outlineRelationsForSolve,outlineSatisfiesRelations} from './outline-relations.js';
import type {OutlineSolveRequest} from './outline-relations.js';
import type {SketchPoint} from './sketch-outline.js';
import {hasOutlineRelations,positionRegionLoops,sketchOutlineProfiles} from './sketch-region.js';
import {solveRegionEdgeLengths} from './region-edge-lengths.js';
import type { ParametricDesign } from './parameters.js';
import {mergeFragmentParameters,selectionFragment,uniqueObjectName,offsetPositionExpression} from './fragments.js';
import {CORNER_RELIEF_DOCUMENT_VERSION,HEM_DOCUMENT_VERSION,PARTIAL_FLANGE_DOCUMENT_VERSION,SHEET_METAL_DOCUMENT_VERSION,needsCornerReliefVersion,needsHemVersion,needsPartialFlangeVersion,needsSheetMetalVersion} from './sheet-metal.js';
import {documentUsesCurvedSketches,documentUsesFacePathFrames,FACE_SKETCH_DOCUMENT_VERSION,checkFacePlane,documentUsesFaceSketches,isFaceSketchOperation,needsFaceSketchVersion,needsUpToFaceVersion} from './face-sketch.js';
import {COONS_SURFACE_DOCUMENT_VERSION,SURFACE_ADVANCED_DOCUMENT_VERSION,SURFACE_DEFINITION_KEYS,SURFACE_DOCUMENT_VERSION,SURFACE_NETWORK_EXTEND_DOCUMENT_VERSION,checkSurfaceDefinition,isSheetNode,isSurfaceOperation,needsAdvancedSurfaceVersion,needsSurfaceNetworkExtendVersion,needsSurfaceVersion,sheetMessage,surfaceKey} from './surfaces.js';
import type {SurfaceDefinition} from './surfaces.js';
import {EXACT_DRAFT_DOCUMENT_VERSION,EXACT_FEATURE_SETTING_KEYS,carryExactFeatureKeys,exactCodeKey,exactFeatureKey,mapExactFeatureIds,needsDirectFaceVersion,needsExactDraftVersion,needsMoveFacesVersion,isDomeOrSplit,needsOffsetFaceVersion,needsVariableFilletVersion} from './exact-feature.js';
import {DIRECT_FACE_DOCUMENT_VERSION,FACE_PATH_DOCUMENT_VERSION,UP_TO_FACE_DOCUMENT_VERSION,FACE_BOUNDARY_PULL_DOCUMENT_VERSION,POINT_PATTERN_DOCUMENT_VERSION,GRID_PATTERN_DOCUMENT_VERSION,REVOLVE_AXIS_AND_FACE_DOCUMENT_VERSION,MATE_CONNECTOR_DOCUMENT_VERSION,DRAWING_DETAIL_DOCUMENT_VERSION,MOVE_FACES_DOCUMENT_VERSION,REPLACE_FACE_DOCUMENT_VERSION,HOLE_TABLE_DOCUMENT_VERSION,DOME_SPLIT_DOCUMENT_VERSION,PATH_PATTERN_DOCUMENT_VERSION,OFFSET_FACE_DOCUMENT_VERSION,VARIABLE_FILLET_DOCUMENT_VERSION} from './document-version.js';
import {EDGE_GROUP_DOCUMENT_VERSION,needsEdgeGroupVersion} from './edge-group-rule.js';
import {EXACT_EDGE_REFERENCE_DOCUMENT_VERSION,FACE_PROVENANCE_DOCUMENT_VERSION,checkEdgeReferences,documentUsesFaceProvenance,documentUsesFeatureFaces,exactFaceName,isEdgeReferences,mapEdgeReferenceIds,mapFaceNameIds} from './exact-edge-references.js';
import type {ExactEdgeReferences} from './exact-edge-references.js';
import {FREEFORM_DOCUMENT_VERSION,exactBodyNode} from './exact-body.js';
import type {ExactBodyData,ExactBodyEntry} from './exact-body.js';
import type {ExactFeature,ExactFeatureDisplay,ExactFeatureSettings} from './exact-feature.js';
import {replaceFeatureBySource} from './exact-feature-remove.js';
import {INSTANCE_DOCUMENT_VERSION,MAX_INSTANCES,leadsTo,materializeInstance,retargetedPlacement} from './instances.js';
import {MATE_KINDS_DOCUMENT_VERSION,checkMates,copiedMateConnectors,copiedMates,isMotionMateKind,mateDocumentVersion,remapAssemblyMateNames} from './mates.js';
import type {AssemblyMate} from './mates.js';
import {checkMateConnectors} from './mate-connectors.js';
import type {MateConnector} from './mate-connectors.js';
function copyAssemblyJoints(joints:readonly CadJoint[],ids:Map<string,string>,existing:readonly CadJoint[]):CadJoint[]{const result:CadJoint[]=[];for(const joint of joints){const next={...structuredClone(joint),id:newId(),bodyA:ids.get(joint.bodyA)!,bodyB:ids.get(joint.bodyB)!};if(next.control&&[...existing,...result].some(j=>j.control?.port===next.control!.port))next.control={port:allocateMotorPort([...existing,...result])};result.push(next);}
 // Gear meshes follow their copied partner; a partner outside the copy is dropped.
 const copied=new Map(joints.map((joint,i)=>[joint.id,result[i].id]));for(const next of result)if(next.gearMesh){const partner=copied.get(next.gearMesh.joint);if(partner)next.gearMesh={...next.gearMesh,joint:partner};else delete next.gearMesh;}return result;}
type RevolutionInputs=Pick<RevolutionFeature,'angle'|'axisOffset'|'axisCurve'>;
type SketchPatch=Partial<Pick<PlanarSketch,'name'|'plane'|'profile'|'artworkSourceId'|'artworkProfile'>>;
const applyFaceFrames=(d:CadDocument,frames?:ReadonlyMap<string,SketchFaceFrame>)=>{
  if(!frames?.size)return;
  for(const [sketchId,frame] of frames){
    const sketch=d.sketches?.[sketchId];
    if(sketch&&typeof sketch.plane==='object'&&'face' in sketch.plane&&!sketch.plane.at){
      d.sketches![sketchId]={...sketch,plane:{face:sketch.plane.face,frame:structuredClone(frame)}};
    }
  }
};
export function upgradeModelFeatures(doc:CadDocument,version:12|13|14|15|16|28|31|32|33|34|35|36|37|38|41|44|45|47|48|49|50|51|53|59|60|61|62|63|64|65|66|67|68|69|70|71|72|73|74|75|76|77|78|79|80|81|82|83|84|85|86|87|91|92|93|94|95|96|97|98|99|100|101|102 | 103 | 104 | 105 | 106 | 107 | 108 | 109 | 110 | 111 | 112 | 113 | 114 | 115 | 116 | 117 | 118 | 119){
  if(doc.version>=version)return;
  assertProvenanceUpgrade(doc);
  if(doc.version<6&&Object.hasOwn(doc,'modelSource'))throw new Error(t('Legacy modelSource data cannot be overwritten'));
  upgradeSimulation(doc);
  doc.version=version;
}
function upgradeSketchProfile(doc:CadDocument,profile:SketchProfile){
  if(sketchOutlineProfiles(profile).some(outline=>needsExtendedSketchConstraintsVersion(outline.relations)))upgradeModelFeatures(doc,EXTENDED_SKETCH_CONSTRAINTS_DOCUMENT_VERSION);
  if(profile.kind==='space')upgradeModelFeatures(doc,hasEdgeLine(profile)?EDGE_LINE_DOCUMENT_VERSION:profile.meets||hasSpaceWays(profile)?MEETING_CURVES_DOCUMENT_VERSION:hasSpaceRules(profile)?SPACE_RULES_DOCUMENT_VERSION:SPACE_CURVE_DOCUMENT_VERSION);
  else if(profile.kind==='drawing')upgradeModelFeatures(doc,otherBodies(profile).length?OTHER_BODY_EDGES_DOCUMENT_VERSION:hasTextAlong(profile)?TEXT_ALONG_DOCUMENT_VERSION:profile.made?.length?SKETCH_MAKERS_DOCUMENT_VERSION:DRAWN_SKETCH_DOCUMENT_VERSION);
  else if(profile.kind==='region'&&profile.edgeMatches!==undefined)upgradeModelFeatures(doc,38);
  else if(profile.kind==='region'&&profile.placements!==undefined)
    upgradeModelFeatures(doc,Array.isArray(profile.placements)&&profile.placements.some(
      placement=>placement?.referenceEdge!==undefined||placement?.targetEdge!==undefined)?37:36);
  else if(profile.kind==='region'&&hasOutlineRelations(profile))upgradeModelFeatures(doc,35);
  else if(profile.kind==='outline'&&profile.relations!==undefined){
    const kinds=new Set(profile.relations.map(rule=>rule.kind));
    upgradeModelFeatures(doc,kinds.has('arc-tangent')?34:kinds.has('tangent')?33:kinds.has('radius')?32:31);
  }
  else if(profile.kind==='path')upgradeModelFeatures(doc,profile.segmentConstraints!==undefined?28:profile.anchors!==undefined||profile.vertexIds!==undefined?16:15);
  else if(doc.version<3)doc.version=3;
}
function appendRevolution(doc:CadDocument,id:string,sketchId:string,inputs:RevolutionInputs,position:Vec3){
  const facePlane=isFacePlane(doc.sketches?.[sketchId]?.plane);
  upgradeModelFeatures(doc,inputs.axisCurve!==undefined||facePlane?REVOLVE_AXIS_AND_FACE_DOCUMENT_VERSION:12);
  doc.nodes[id]={id,kind:'revolution',featureVersion:1,sketchId,angle:inputs.angle,
    ...(inputs.axisOffset===undefined?{}:{axisOffset:inputs.axisOffset}),
    ...(inputs.axisCurve===undefined?{}:{axisCurve:inputs.axisCurve}),
    name:uniqueObjectName(t('Revolution'),new Set(doc.roots.map(key=>doc.nodes[key].name))),
    color:'#eea52b',transform:{...identityTransform(),position}};
  doc.roots.push(id);
  return [id];
}
const operationGuard=(kind:'mirror'|'pattern'|'exact-feature'|'split'|'rib')=>kind==='rib'?{
  selection:t('Select one top-level body for the rib'),
  joints:t('Detach this body’s joints before adding a rib'),
  tracers:t('Remove this body’s motion tracers before adding a rib')
}:kind==='split'?{
  selection:t('Select one top-level body to split'),
  joints:t('Detach this body’s joints before splitting it'),
  tracers:t('Remove this body’s motion tracers before splitting it')
}:kind==='mirror'?{
  selection:t('Select one top-level body to mirror'),
  joints:t('Detach this body’s joints before mirroring'),
  tracers:t('Remove this body’s motion tracers before mirroring')
}:kind==='exact-feature'?{
  selection:t('Select a top-level body for the exact feature'),
  joints:t('Detach this body’s joints before adding an exact feature'),
  tracers:t('Remove this body’s motion tracers before adding an exact feature')
}:{
  selection:t('Select one top-level body to pattern'),
  joints:t('Detach this body’s joints before patterning'),
  tracers:t('Remove this body’s motion tracers before patterning')
};
const exactOperationName=(operation:ExactFeature['operation'],body:string)=>operation==='thicken'?t`Thickened ${body}`:operation==='join'?t`Join of ${body}`:operation==='split'?t`${body}, cut`:operation==='sheet-fillet'?t`Fillet of ${body}`:operation==='trim'?t`${body} trimmed`:operation==='extend'?t`${body} extended`:operation==='fillet'?t`Fillet of ${body}`:operation==='chamfer'?t`Chamfer of ${body}`:operation==='shell'?t`Shell of ${body}`:operation==='draft'?t`Draft of ${body}`:operation==='remove-faces'?t`Defeatured ${body}`:operation==='remove-fillets'?t`Unfilleted ${body}`:operation==='offset-pull'?t`Offset and pull on ${body}`:operation==='offset-faces'?t`Push-pull on ${body}`:operation==='move-faces'?t`${body}, moved faces`:operation==='replace-faces'?t`${body}, replaced face`:operation==='dome-faces'?t`Dome on ${body}`:operation==='split-faces'||operation==='mark'?t`${body}, split face`:operation==='sheet'?t`Sheet of ${body}`:operation==='flange'?t('Flange'):operation==='bend'?t('Bend'):operation==='hem'?t('Hem'):operation==='extrude'?t`Extrusion on ${body}`:operation==='cut'?t`Cut in ${body}`:t('Cut-out');
/** The lowest document version that can hold these settings of an exact feature. */
const exactFeatureVersion=(settings:ExactFeatureSettings)=>settings.operation==='offset-pull'?FACE_BOUNDARY_PULL_DOCUMENT_VERSION:needsUpToFaceVersion(settings)?UP_TO_FACE_DOCUMENT_VERSION:isDomeOrSplit(settings.operation)?DOME_SPLIT_DOCUMENT_VERSION:settings.operation==='replace-faces'?REPLACE_FACE_DOCUMENT_VERSION:needsMoveFacesVersion(settings)?MOVE_FACES_DOCUMENT_VERSION:needsOffsetFaceVersion(settings)?OFFSET_FACE_DOCUMENT_VERSION:needsDirectFaceVersion(settings)?DIRECT_FACE_DOCUMENT_VERSION:needsVariableFilletVersion(settings)?VARIABLE_FILLET_DOCUMENT_VERSION:needsSurfaceNetworkExtendVersion(settings)?SURFACE_NETWORK_EXTEND_DOCUMENT_VERSION:needsAdvancedSurfaceVersion(settings)?SURFACE_ADVANCED_DOCUMENT_VERSION:needsEdgeGroupVersion(settings)?EDGE_GROUP_DOCUMENT_VERSION:needsCornerReliefVersion(settings)?CORNER_RELIEF_DOCUMENT_VERSION:needsPartialFlangeVersion(settings)?PARTIAL_FLANGE_DOCUMENT_VERSION:needsHemVersion(settings)?HEM_DOCUMENT_VERSION:needsSurfaceVersion(settings)?SURFACE_DOCUMENT_VERSION:needsFaceSketchVersion(settings)?FACE_SKETCH_DOCUMENT_VERSION:needsSheetMetalVersion(settings)?SHEET_METAL_DOCUMENT_VERSION:needsExactDraftVersion(settings)?EXACT_DRAFT_DOCUMENT_VERSION:isEdgeReferences(settings.edges)?EXACT_EDGE_REFERENCE_DOCUMENT_VERSION:41;
const patternVersion=(settings:PatternSettings)=>settings.mode==='path'?PATH_PATTERN_DOCUMENT_VERSION:
  settings.mode==='points'?POINT_PATTERN_DOCUMENT_VERSION:
  settings.mode==='linear'&&hasPatternGrid(settings)?GRID_PATTERN_DOCUMENT_VERSION:14;
function appendBodyOperation(doc:CadDocument,id:string,operation:MirrorFeature|PatternFeature|RibFeature|ExactFeature){
  const {kind,source}=operation,body=doc.nodes[source],index=doc.roots.indexOf(source),guard=operationGuard(kind);
  if(index<0||!body||body.reference)throw new Error(guard.selection);
  if(doc.joints?.some(j=>j.bodyA===source||j.bodyB===source))throw new Error(guard.joints);
  if(doc.tracers?.some(trace=>trace.bodyId===source))throw new Error(guard.tracers);
  upgradeModelFeatures(doc,kind==='mirror'?13:kind==='pattern'?patternVersion(operation.pattern):kind==='rib'?RIB_DOCUMENT_VERSION:exactFeatureVersion(operation));
  const material=body.physics;
  const name=kind==='mirror'?t`Mirror of ${body.name}`:kind==='pattern'?t`Pattern of ${body.name}`:kind==='rib'?body.name:exactOperationName(operation.operation,body.name);
  doc.nodes[id]={...operation,id,name:uniqueObjectName(name,new Set(doc.roots.map(key=>doc.nodes[key].name))),
    color:body.color,transform:identityTransform(),...(body.role?{role:body.role}:{}),
    ...(material?{physics:{version:1,motion:material.motion,densityKgM3:material.densityKgM3,
      friction:material.friction,restitution:material.restitution,intent:'rigid',...(material.material?{material:material.material}:{})}}:{})
  };
  doc.roots[index]=id;
  return [id];
}
function guardBodyOperationEdit(doc:CadDocument,id:string,kind:'mirror'|'pattern'|'exact-feature'|'split'|'rib'){
  guardConstructionEdit(doc,id);
  const guard=operationGuard(kind);
  const contains=(key:string,seen=new Set<string>()):boolean=>{
    if(key===id)return true;
    if(seen.has(key))return false;
    seen.add(key);
    return constructionInputs(doc.nodes[key]).some(child=>contains(child,seen));
  };
  if(doc.joints?.some(j=>contains(j.bodyA)||contains(j.bodyB)))throw new Error(guard.joints);
  if(doc.tracers?.some(trace=>contains(trace.bodyId)))throw new Error(guard.tracers);
}
const reachesNode=(doc:CadDocument,from:string,id:string):boolean=>from===id||constructionInputs(doc.nodes[from]).some(input=>reachesNode(doc,input,id));
function exactSettings(settings:ExactFeatureSettings):ExactFeatureSettings{
  return Object.fromEntries(EXACT_FEATURE_SETTING_KEYS.filter(key=>settings[key]!==undefined).map(key=>[key,structuredClone(settings[key])])) as unknown as ExactFeatureSettings;
}
export interface SessionState { document: CadDocument; selection: readonly string[]; revision: number; canUndo: boolean; canRedo: boolean; label: string }
const cloneNode = (node: SolidNode): SolidNode => ({ ...node,
  ...(node.provenance!==undefined?{provenance:structuredClone(node.provenance)}:{}),
  transform: { position: [...node.transform.position], rotation: [...node.transform.rotation], scale: [...node.transform.scale] },
  ...(node.kind === 'box' ? { size: [...node.size] } : {}),
  ...(node.kind === 'boolean' ? { inputs: [...node.inputs] } : {}),
  ...(node.kind === 'split' ? { normal: [...node.normal] } : {}),
}) as SolidNode;
const equivalent = (a: SolidNode, b: SolidNode) => {
  if (a.kind === 'mesh' && b.kind === 'mesh') {
    if (a.positions!==b.positions&&(a.positions.length!==b.positions.length||!a.positions.every((v,i)=>v===b.positions[i]))||a.indices!==b.indices&&(a.indices.length!==b.indices.length||!a.indices.every((v,i)=>v===b.indices[i]))) return false;
    return sameModelValue({ ...a, positions: null, indices: null },{ ...b, positions: null, indices: null });
  }
  return sameModelValue(a,b);
};
type Snapshot = { document: CadDocument; selection: string[]; label: string };
function replaceDocumentContents(target:CadDocument,source:CadDocument){
  for(const key of Object.keys(target))delete (target as unknown as Record<string,unknown>)[key];
  // Saved legacy extensions may use names such as __proto__. Copy them as own
  // data properties, never through Object.assign's inherited setters.
  for(const [key,value] of Object.entries(source))Object.defineProperty(target,key,{value,enumerable:true,writable:true,configurable:true});
}
function guardConstructionEdit(doc:CadDocument,id:string){
  for(const root of Object.values(doc.nodes)){if(!root.generator||root.id===id)continue;const visited=new Set<string>();const contains=(key:string):boolean=>{if(key===id)return true;if(visited.has(key))return false;visited.add(key);const n=doc.nodes[key];return constructionInputs(n).some(contains);};if(contains(root.id))throw new Error(t`Edit ${root.name} through its shape parameters, or detach its generator first`);}
}
function assertSketchJointsEditable(d:CadDocument,id:string){
  const uses=(key:string):boolean=>{const n=d.nodes[key];return n.kind==='loft'||n.kind==='code'?nodeSketchIds(n).includes(id):isSketchFeature(n)||n.kind==='rib'&&n.sketchId===id?n.sketchId===id:n.kind==='pattern'&&nodeSketchIds(n).includes(id)||constructionInputs(n).some(uses);};
  if(d.joints?.some(j=>uses(j.bodyA)||uses(j.bodyB)))throw new Error(t('Detach joints before editing their sketches'));
}
function editSketch(d:CadDocument,id:string,patch:SketchPatch) {
  const sketch=d.sketches?.[id];if(!sketch)throw new Error(t('Sketch does not exist'));
  assertSketchJointsEditable(d,id);
  const next={...sketch,...structuredClone(patch)};
  if(next.profile.id!==sketch.profile.id||next.profile.kind!==sketch.profile.kind&&next.profile.kind!=='drawing')throw new Error(t('Keep sketch profile identity and kind when editing'));
  if(patch.profile){
    upgradeSketchProfile(d,next.profile);
    // A sketch opened in the sketcher becomes a drawn one.
    if(next.profile.kind===sketch.profile.kind)retainDrawingVertexIds(sketch.profile,next.profile,newId);
  }
  if(next.artworkProfile!==undefined&&d.version<40)d.version=40;
  else if(next.artworkSourceId!==undefined&&d.version<39)d.version=39;
  d.sketches![id]=next;
}
function positionSketchRegions(d:CadDocument){
  const changed:string[]=[];
  for(const [id,sketch] of Object.entries(d.sketches??{})){
    if(sketch.profile?.kind!=='region'||sketch.profile.placements===undefined)continue;
    const profile=positionRegionLoops(sketch.profile,value=>featureValue(value,d));
    if(profile===sketch.profile)continue;
    d.sketches![id]={...sketch,profile};
    changed.push(id);
  }
  return changed;
}
type OutlineSolver=SketchSolver;
/** Drawn sketches whose rules do not hold any more with the values of `next`. */
const affectedDrawings=(next:CadDocument)=>Object.values(next.sketches??{}).flatMap(sketch=>sketch.profile?.kind==='drawing'&&!drawingHolds(sketch.profile,next)?[{sketch,profile:sketch.profile}]:[]);
const affectedCurves=(next:CadDocument)=>Object.values(next.sketches??{}).flatMap(sketch=>sketch.profile?.kind==='space'&&!spaceHolds(sketch.profile,next)?[{sketch,profile:sketch.profile}]:[]);
function affectedOutlines(document:CadDocument,next:CadDocument){
  return Object.values(next.sketches??{}).flatMap(sketch=>sketchOutlineProfiles(sketch.profile).flatMap(profile=>{
    if(!profile.relations?.length)return [];
    const previous=document.sketches?.[sketch.id]?.profile;
    const before=previous&&sketchOutlineProfiles(previous).find(loop=>loop.id===profile.id);
    const unchanged=profile===before||sameModelValue(profile,before);
    if(unchanged&&next.parametric===document.parametric)return [];
    const rules=outlineRelationsForSolve(profile,value=>featureValue(value,next),value=>featureValue(value,next,'deg'));
    if(unchanged&&sameModelValue(rules,outlineRelationsForSolve(profile,value=>featureValue(value,document),value=>featureValue(value,document,'deg'))))return [];
    const request={points:profile.points,constraints:rules.filter(rule=>!isOutlineCurveRule(rule))};
    const curves=rules.filter(isOutlineCurveRule);
    const chordsSatisfied=outlineSatisfiesRelations(request,profile.points);
    return chordsSatisfied&&outlineCurvesSatisfied(profile.points,profile.bulges,curves)?[]:[{sketch,profile,request,curves,chordsSatisfied}];
  }));
}
export interface CadSessionOptions {
  /** Kernels this host provides. Recorded commands built by another kernel version are refused. */
  kernels?: readonly KernelIdentity[];
}
/** Copy a validated fragment into a draft with fresh ids (paste, library insert, standard parts). */
function insertFragment(d:CadDocument,source:CadDocument,placeRoot:(root:SolidNode)=>void,mergeOffset?:[number,number,number],keepSuppressed=false):string[]{
 const ids = new Map(Object.keys(source.nodes).map(id => [id, newId()]));

        if(Math.max(d.version,source.version)>=5){assertProvenanceUpgrade(d);assertProvenanceUpgrade(source);}
        if(source.version>=8&&d.version<8)upgradeSimulation(d);
        // A first assembly may provide its world defaults. Existing scene settings,
        // including an intentionally configured empty scene, remain host-owned.
        const inherited=!d.roots.length&&d.simulation===undefined;
        if(inherited&&source.version>=8&&source.simulation)d.simulation=structuredClone(source.simulation);
        // Pair exclusions belong to the inserted bodies, even in a configured scene.
        // Replace copied source ids once, or append to the host's own pairs.
        if(source.version>=COLLISION_PROXY_DOCUMENT_VERSION&&source.simulation?.collisionExclusions?.length){
          const pairs=source.simulation.collisionExclusions.map(([a,b]):[string,string]=>[ids.get(a)!,ids.get(b)!]);
          const settings=d.simulation??defaultSimulationSettings();
          d.simulation={...settings,collisionExclusions:inherited?pairs:[...(settings.collisionExclusions??[]),...pairs]};
        }
        d.version=Math.max(d.version,source.version) as CadDocument['version'];
        const provenanceIds=new Map((source.version>=5?source.provenance?.records??[]:[]).map(r=>[r.id,newId()]));
        if(source.version>=5&&source.provenance)d.provenance={version:1,records:[...(d.provenance?.records??[]),...source.provenance.records.map(r=>({...structuredClone(r),id:provenanceIds.get(r.id)!}))]};
        const sketches=new Map(Object.keys(source.sketches??{}).map(id=>[id,newId()]));
        // Datum planes that its sketches lie on come along; the same plane is not made twice.
        const datums=new Map<string,string>();
        for(const id of new Set(Object.values(source.sketches??{}).flatMap(s=>typeof s.plane==='object'&&'datum' in s.plane?[s.plane.datum]:[]))){
          const plane=source.datumPlanes?.[id];if(!plane)continue;if(sameModelValue(d.datumPlanes?.[id],plane)){datums.set(id,id);continue;}
          const next=newId();datums.set(id,next);d.datumPlanes={...d.datumPlanes,[next]:{...structuredClone(plane),id:next,name:uniqueObjectName(plane.name,new Set(Object.values(d.datumPlanes??{}).map(p=>p.name)))}};
        }
        for(const [id,sketch] of Object.entries(source.sketches??{})){d.sketches??={};const next=structuredClone(sketch);next.id=sketches.get(id)!;next.profile.id=newId();delete next.artworkSourceId;delete next.artworkProfile;if(typeof next.plane==='object'&&'face' in next.plane)next.plane={...next.plane,face:mapFaceNameIds(next.plane.face,key=>ids.get(key))};else if(typeof next.plane==='object')next.plane={datum:datums.get(next.plane.datum)??next.plane.datum};if(next.profile.kind==='drawing')mapMakerFaces(next.profile,key=>ids.get(key));if(next.profile.kind==='space'&&next.profile.on)next.profile.on.sketch=sketches.get(next.profile.on.sketch)??next.profile.on.sketch;d.sketches[next.id]=next;}
        const names=new Set(d.roots.map(id=>d.nodes[id].name));
        for (const [id, original] of Object.entries(source.nodes)) { const node = cloneNode(original); if(source.version>=5&&node.provenance)node.provenance=node.provenance.map(ref=>provenanceIds.get(ref)!); node.id = ids.get(id)!; if(isSketchFeature(node)||node.kind==='rib')node.sketchId=sketches.get(node.sketchId)!; if(node.kind==='loft')mapLoftSketches(node,key=>sketches.get(key)!,key=>ids.get(key));if(node.kind==='code'&&node.sweep)node.sweep=mapSweepSketches(node.sweep,key=>sketches.get(key)!);if(node.kind==='pattern')node.pattern=mapPatternSketch(node.pattern,key=>sketches.get(key)!); if(node.kind==='exact-feature'&&node.sketchId)node.sketchId=sketches.get(node.sketchId)!; if (node.kind === 'boolean') node.inputs = node.inputs.map(input => ids.get(input)!); if(node.kind==='mirror'||node.kind==='split'||node.kind==='rib'||node.kind==='pattern'||node.kind==='exact-feature'||node.kind==='instance')node.source=ids.get(node.source)!; if(node.kind==='exact-feature')Object.assign(node,mapExactFeatureIds(node,key=>ids.get(key))); if (source.roots.includes(id)) placeRoot(node); d.nodes[node.id] = node; }
        mapLookIds(d,ids.values(),key=>ids.get(key));copyFollowedBodies(source,d,ids,sketches.values());if(!source.parametric)carryExactFeatureKeys(source,d,ids);
        const roots = source.roots.map(id => ids.get(id)!); d.roots.push(...roots);
        for(const id of roots){d.nodes[id].name=uniqueObjectName(d.nodes[id].name,names);names.add(d.nodes[id].name);}
        if(mergeOffset)mergeFragmentParameters(d,source,ids,mergeOffset,sketches,[...datums.values()].filter(id=>!source.datumPlanes?.[id]));
        if(source.version>=8&&source.tracers?.length){if(d.version<8)upgradeSimulation(d);d.tracers=[...(d.tracers??[]),...source.tracers.map(trace=>({...structuredClone(trace),id:newId(),bodyId:ids.get(trace.bodyId)!}))];}
        if (source.joints?.length) d.joints = [...(d.joints ?? []), ...copyAssemblyJoints(source.joints,ids,d.joints??[])];
        // Groups and exploded views come along (renumbered); configurations stay with their design.
        if(source.assembly?.groups?.length){
          const groupIds=new Map(source.assembly.groups.map(g=>[g.id,newId()])),a=d.assembly??{version:1 as const};
          const views=(source.assembly.views??[]).map(v=>({...structuredClone(v),id:newId(),steps:v.steps.map(step=>({...structuredClone(step),id:newId(),...(step.group!==undefined?{group:groupIds.get(step.group)!}:{}),...(step.bodies?{bodies:step.bodies.map(b=>ids.get(b)!)}:{})}))}));
          d.assembly={...a,groups:[...(a.groups??[]),...source.assembly.groups.map(g=>({...structuredClone(g),id:groupIds.get(g.id)!,members:g.members.map(m=>ids.get(m)!),...(g.parent!==undefined?{parent:groupIds.get(g.parent)!}:{})}))],...(views.length?{views:[...(a.views??[]),...views]}:{})};
        }
        // Connectors and mates come along with their bodies, remapped to the new copies.
        if(source.assembly?.mates?.length||source.assembly?.connectors?.length){
          const a=d.assembly??{version:1 as const},connectors=source.assembly.connectors??[];
          const refs=new Map(connectors.map(c=>[c.id,newId()]));
          d.assembly={...a,
            ...(connectors.length?{connectors:[...(a.connectors??[]),...copiedMateConnectors(connectors,ids,refs)]}:{}),
            ...(source.assembly.mates?.length?{mates:[...(a.mates??[]),...copiedMates(source.assembly.mates,ids,newId,refs)]}:{}),
          };
        }
        // Building steps and LDraw part numbers come along (an LDraw import, a project inserted into another).
        if(source.instructions)d.instructions=mergeInstructions(d.instructions,source.instructions,ids,newId);
        // Suppressed bodies stay suppressed only when the caller asks (a file import); a paste brings them in.
        if(keepSuppressed&&source.assembly?.suppressed?.length){
          const a=d.assembly??{version:1 as const};
          d.assembly={...a,suppressed:[...(a.suppressed??[]),...source.assembly.suppressed.map(m=>ids.get(m)!)]};
        }
        
 return roots;
}
function composeTransforms(outer:Transform,inner:Transform):Transform{
 const position=localToWorldPoint(inner.position,{...outer,scale:[1,1,1]});
 if(inner.rotation.every(v=>v===0))return {position,rotation:[...outer.rotation] as Vec3,scale:[...inner.scale] as Vec3};
 return {position,rotation:eulerFromMatrix(mulRotation(rotationMatrix(outer.rotation),rotationMatrix(inner.rotation))),scale:[...inner.scale] as Vec3};
}
const mulRotation=(a:number[],b:number[])=>{const o=new Array(9).fill(0);for(let i=0;i<3;i++)for(let j=0;j<3;j++)for(let k=0;k<3;k++)o[i*3+j]+=a[i*3+k]*b[k*3+j];return o as Parameters<typeof eulerFromMatrix>[0];};

/** A group of an imported STEP file: entry indices of its bodies, the index of its parent group. */
export interface ImportGroup {name:string;members:number[];parent?:number;source?:AssemblyGroup['source']}
const assemblyOf=(d:CadDocument):AssemblyDesign=>d.assembly??{version:1};
function addImportGroups(d:CadDocument,groups:readonly ImportGroup[],ids:readonly string[]){
  upgradeModelFeatures(d,50);
  const a=assemblyOf(d),groupIds=groups.map(()=>newId());
  const added:AssemblyGroup[]=groups.map((g,i)=>{
    if(g.parent!==undefined&&!(g.parent>=0&&g.parent<i))throw new Error('Import groups must list parents first');
    return {id:groupIds[i],name:g.name.trim().slice(0,160)||t('STEP assembly'),members:g.members.map(index=>ids[index]),...(g.parent!==undefined?{parent:groupIds[g.parent]}:{}),...(g.source?{source:structuredClone(g.source)}:{})};
  });
  d.assembly={...a,groups:[...(a.groups??[]),...added]};
}
/** A linked instance of top-level body `id` where it stands, to cut with while the body itself stays. */
function keptTool(d:CadDocument,id:string):string{
  const given=d.nodes[id],source=given.kind==='instance'?d.nodes[given.source]:given,next=newId();
  if(source.reference||given.role==='hole'||source.role==='hole')throw new Error(t('A hole or a reference helper cannot be kept as a tool'));
  if(Object.values(d.nodes).filter(n=>n.kind==='instance').length>=MAX_INSTANCES)throw new Error(t`At most ${MAX_INSTANCES} linked instances`);
  upgradeModelFeatures(d,KEPT_TOOL_DOCUMENT_VERSION);
  d.nodes[next]={id:next,kind:'instance',instanceVersion:1,source:source.id,name:given.name,color:given.color,transform:{position:[...given.transform.position],rotation:[...given.transform.rotation],scale:[1,1,1]}} as SolidNode;
  return next;
}
/** A kept tool became a body of its own, with new ids: what is built on the cut names its faces by them from now on. */
function renameToolFaces(d:CadDocument,id:string,map:ReadonlyMap<string,string>){
  if(d.roots.includes(id))return;
  mapLookIds(d,Object.keys(d.nodes).filter(key=>key!==id&&![...map.values()].includes(key)&&reachesNode(d,key,id)),old=>map.get(old));
  for(const [key,node] of Object.entries(d.nodes)){
    if(node.kind!=='exact-feature'||!reachesNode(d,node.source,id))continue;
    d.nodes[key]=mapExactFeatureIds(node,old=>map.get(old));
    const sketch=node.sketchId?d.sketches?.[node.sketchId]:undefined;
    if(sketch&&typeof sketch.plane==='object'&&'face' in sketch.plane)d.sketches![node.sketchId!]={...sketch,plane:{...sketch.plane,face:mapFaceNameIds(sketch.plane.face,old=>map.get(old))}};
  }
}
/**
 * After an edit, every linked instance must still have a top-level source (instances.ts). When the
 * source was rounded, bevelled, hollowed or had holes cut into it in place, the instances follow the
 * new body (their placement adjusted so they keep their place); otherwise each becomes an
 * independent copy of the source as it was (taken from `before` when the edit deleted it), and its
 * mates' face names follow the copy.
 */
function followInstanceSources(d:CadDocument,before:CadDocument){
  const linked=[...d.roots,...Object.keys(d.nodes).filter(id=>!d.roots.includes(id))].filter(id=>d.nodes[id]?.kind==='instance');
  if(!linked.length)return;
  const roots=new Set(d.roots),unit=(n:SolidNode)=>n.transform.scale.every(v=>v===1);
  for(const id of linked){
    const node=d.nodes[id];
    if(node?.kind!=='instance'||roots.has(node.source)&&d.nodes[node.source].kind!=='instance')continue;
    const sourceId=node.source,source=d.nodes[sourceId];
    if(source){
      const users=d.roots.filter(r=>constructionInputs(d.nodes[r]).includes(sourceId)),user=users.length===1?d.nodes[users[0]]:undefined;
      const inPlace=!!user&&unit(user)&&(user.kind==='exact-feature'||user.kind==='boolean'&&user.inputs[0]===sourceId&&(user.operation==='subtract'||!!user.useHoleRoles&&user.inputs.slice(1).every(i=>d.nodes[i].role==='hole')));
      if(inPlace&&!leadsTo(d,user!.id,id)){d.nodes[id]={...node,source:user!.id,transform:retargetedPlacement(node.transform,source.transform)};continue;}
    }
    const map=materializeInstance(d,id,source?d:before,newId);renameToolFaces(d,id,map);
    if(d.assembly)d.assembly=remapAssemblyMateNames(d.assembly,id,old=>map.get(old));
  }
}
/** A quick look before compiling: only sources that say `fit "` can name a fit. */
export type PrinterEditLabel='Add printer profile'|'Edit printer profile'|'Remove printer profile'|'Use printer profile'|'Set fit from test piece'|'Set fit by hand';
const namesFit=(program:CodeProgram)=>/\bfit\s*"/.test(program.source);
const fitsCache=new Map<string,Readonly<Record<string,string>>|undefined>();
/** The parameters of a script that name a fit (compiled once per source). */
function scriptFits(program:CodeProgram):Readonly<Record<string,string>>|undefined{
  if(!namesFit(program))return undefined;
  if(fitsCache.has(program.source))return fitsCache.get(program.source);
  let fits:Readonly<Record<string,string>>|undefined;try{fits=compileCode({...program,parameters:{}}).fits;}catch{fits=undefined;}
  if(fitsCache.size>64)fitsCache.delete(fitsCache.keys().next().value!);fitsCache.set(program.source,fits);return fits;
}
/** A parameter whose value comes from the printer profile cannot be set by hand: it says where to change it. */
function assertFitsFromProfile(doc:CadDocument,program:CodeProgram){
  const profile=activeProfile(doc),fits=profile?scriptFits(program):undefined;if(!profile||!fits)return;
  for(const [parameter,name] of Object.entries(fits)){
    const fit=findFit(name);if(!fit)throw new Error(t`There is no fit “${name}”; printer fits lists them.`);
    const given=program.parameters[parameter];
    if(given!==undefined&&given.replace(/\s+/g,' ').trim()!==fitExpression(fitValue(profile,fit).value))throw new Error(t`${parameter} comes from the printer profile ${profile.name} (fit “${fit.name}”); change it there.`);
  }
}
export function createCadSession(initial: CadDocument = createDocument(), options: CadSessionOptions = {}) {
  const kernels:readonly KernelIdentity[]=Object.freeze((options.kernels??[]).map(kernel=>{checkKernelIdentity(kernel);return Object.freeze({id:kernel.id,package:kernel.package,version:kernel.version});}));
  let activeKernel:KernelIdentity|undefined;
  function attachExactDisplay(d:CadDocument,id:string,display:ExactFeatureDisplay){
    const node=d.nodes[id];
    if(node?.kind!=='exact-feature'&&node?.kind!=='surface'&&node?.kind!=='loft'&&node?.kind!=='code')throw new Error(t('Select an exact feature'));
    if(!activeKernel)throw new Error(t('Exact display meshes can only be committed by the exact kernel.'));
    const expectedKey=node.kind==='surface'?surfaceKey(d,id):node.kind==='loft'?loftKey(d,id):node.kind==='code'?exactCodeKey(node.program):exactFeatureKey(d,id);
    if(display.sourceKey!==expectedKey)throw new Error(t('The model changed while the exact kernel was running. Recompute the exact features again.'));
    if(node.kind==='code'){
      d.version=Math.max(d.version,DATUM_AND_CODE_POSTOP_DOCUMENT_VERSION) as CadDocument['version'];
      d.nodes[id]={...node,display:{sourceKey:display.sourceKey,positions:Array.from(display.positions),indices:Array.from(display.indices)}} as SolidNode;
      return;
    }
    if(node.kind==='loft'){node.display={sourceKey:display.sourceKey,positions:Array.from(display.positions),indices:Array.from(display.indices)};return;}
    // Sheets (version 62): open meshes, their open edges, and how far fitted points lie.
    const sheet=display.sheet?{sheet:true as const,...(display.openEdges?.length?{openEdges:display.openEdges.map(line=>Array.from(line))}:{})}:{},fit=display.fit?{fit:{maxDistance:display.fit.maxDistance,rmsDistance:display.fit.rmsDistance}}:{};
    const next={...node,display:{sourceKey:display.sourceKey,positions:Array.from(display.positions),indices:Array.from(display.indices),...sheet,...fit,...(display.seams?.length?{seams:display.seams.map(line=>Array.from(line))}:{})}} as SolidNode;
    // A join that does not close stays a sheet, and a sheet is a reference body: never exported or printed.
    if(node.kind==='exact-feature'&&node.operation==='join'){if(display.sheet)next.reference=true;else delete next.reference;}
    d.nodes[id]=next;
  }
  let document = freezeDocument(validateDocument(initial)); let selection: string[] = []; let revision = 0; let label = 'Opened';let liveModelSource=false;
  let disposed=false;
  const undo: Snapshot[] = []; const redo: Snapshot[] = []; const listeners = new Set<(state: SessionState) => void>();
  const commandListeners=new Set<(record:SessionCommandRecord)=>void>();
  const publishCommand=(record:SessionCommandRecord)=>{
    // A presentation observer cannot undo an already accepted model operation.
    for(const listener of [...commandListeners]){try{listener(record);}catch{/* Other observers still receive the command. */}}
  };
  const emitCommand=(command:SessionCommand,summary:string)=>{
    if(commandListeners.size)publishCommand(sessionCommandRecord(command,summary));
  };
  const state = (): SessionState => ({ document, selection: Object.freeze([...selection]), revision, canUndo: !!undo.length, canRedo: !!redo.length, label });
  const emit = () => { for (const listener of [...listeners]) listener(state()); };
  const snapshot = (): Snapshot => ({ document, selection: [...selection], label });
  function commit(title: string, edit: (draft: CadDocument) => string[] | void, expected?:CadDocument) {
    const draft = { ...document, ...(document.version>=8&&document.tracers?{tracers:structuredClone(document.tracers)}:{}), roots: [...document.roots], ...(document.joints ? {joints: structuredClone(document.joints)} : {}), ...(document.parametric ? {parametric:structuredClone(document.parametric)} : {}), ...(document.sketches?{sketches:structuredClone(document.sketches)}:{}), ...(document.datumPlanes?{datumPlanes:structuredClone(document.datumPlanes)}:{}), nodes: Object.fromEntries(Object.entries(document.nodes).map(([id, node]) => [id, cloneNode(node)])) };
    const nextSelection = edit(draft);
    followInstanceSources(draft,document);
    const positioned=positionSketchRegions(draft);
    applyParametricBindings(draft);
    refreshSweeps(draft);
    // Fits by name (version 69): every script parameter that names a fit takes the active printer profile's value.
    if(draft.printers||Object.values(draft.nodes).some(n=>n.kind==='code'&&namesFit(n.program)||n.kind==='hole'&&!!n.standard.printerFit)){if(draft.version<PRINTER_FITS_DOCUMENT_VERSION)upgradeModelFeatures(draft,PRINTER_FITS_DOCUMENT_VERSION);applyPrinterFits(draft,scriptFits);}
    if(draft.printers&&draft.version<JOINT_FITS_DOCUMENT_VERSION&&draft.printers.profiles.some(p=>Object.keys(p.fits).some(id=>findFit(id)?.kind==='play')))upgradeModelFeatures(draft,JOINT_FITS_DOCUMENT_VERSION);
    // The brick fits under their new ids or names (version 73); former ones keep the document's version.
    if(draft.version<BRICK_FIT_DOCUMENT_VERSION&&(draft.printers?.profiles.some(p=>Object.keys(p.fits).some(needsBrickFitVersion))||Object.values(draft.nodes).some(n=>n.kind==='hole'&&!!n.standard.printerFit&&needsBrickFitVersion(n.standard.printerFit)||n.kind==='code'&&Object.values(scriptFits(n.program)??{}).some(needsBrickFitVersion))))upgradeModelFeatures(draft,BRICK_FIT_DOCUMENT_VERSION);
    if(draft.version<PRINTABLE_THREAD_DOCUMENT_VERSION&&(draft.printers?.profiles.some(p=>Object.keys(p.fits).some(needsThreadFitVersion))||Object.values(draft.nodes).some(n=>n.kind==='code'&&Object.values(scriptFits(n.program)??{}).some(needsThreadFitVersion))))upgradeModelFeatures(draft,PRINTABLE_THREAD_DOCUMENT_VERSION);
    normalizeCodeRevisions(document,draft);
    pruneAssemblyReferences(draft);
    if(liveModelSource||draft.version>=6&&draft.modelSource){assertProvenanceUpgrade(draft);draft.version=Math.max(6,draft.version) as CadDocument['version'];draft.modelSource={version:1,language:'brickwright-design',source:updateModelSource(draft.modelSource?.source,draft)};}
    if(draft.version<FACE_PROVENANCE_DOCUMENT_VERSION&&documentUsesFaceProvenance(draft))upgradeModelFeatures(draft,FACE_PROVENANCE_DOCUMENT_VERSION);
    if(draft.version<EXACT_DRAFT_DOCUMENT_VERSION&&documentUsesFeatureFaces(draft))upgradeModelFeatures(draft,EXACT_DRAFT_DOCUMENT_VERSION);
    if(draft.version<FACE_SKETCH_DOCUMENT_VERSION&&documentUsesFaceSketches(draft))upgradeModelFeatures(draft,FACE_SKETCH_DOCUMENT_VERSION);
    if(draft.version<CURVED_SKETCH_DOCUMENT_VERSION&&documentUsesCurvedSketches(draft))upgradeModelFeatures(draft,CURVED_SKETCH_DOCUMENT_VERSION);
    if(draft.version<FACE_PATH_DOCUMENT_VERSION&&documentUsesFacePathFrames(draft))upgradeModelFeatures(draft,FACE_PATH_DOCUMENT_VERSION);
    checkDocument(draft);
    for(const id of positioned)assertSketchJointsEditable(draft,id);
    if(expected&&!sameModelValue(draft,expected))throw new Error('Recorded command no longer matches the current model rules');
    for (const [id, node] of Object.entries(draft.nodes)) {
      const previous = document.nodes[id];
      if (previous && equivalent(node, previous)) draft.nodes[id] = previous;
    }
    const header=(doc:CadDocument)=>{const {nodes,...rest}=doc;return rest;};
    if (sameSessionValue(header(draft),header(document)) && Object.keys(draft.nodes).length===Object.keys(document.nodes).length && Object.entries(draft.nodes).every(([id,node])=>document.nodes[id]===node)) return;
    const validated = freezeDocument(draft);
    const acceptedSelection=nextSelection??selection.filter(id=>!!validated.nodes[id]);
    // Capture only accepted commits, at their common boundary. Large headless
    // sessions pay no delta/serialization cost unless someone is observing.
    const record=commandListeners.size?sessionCommandRecord(createDocumentCommand(document,validated,title,acceptedSelection,activeKernel),title):undefined;
    undo.push(snapshot()); if (undo.length > 100) undo.shift(); redo.length = 0;
    document = validated; selection = acceptedSelection; label = title; revision++;
    if(record)publishCommand(record);
    emit();
  }
  function editPrinters(label:PrinterEditLabel,edit:(settings:PrinterSettings)=>void,above:readonly {id:string;display:ExactFeatureDisplay}[]=[]){
    commit(label,d=>{
      const next:PrinterSettings=structuredClone(d.printers??{profiles:[]});edit(next);
      if(next.profiles.length>MAX_PRINTER_PROFILES)throw new Error(t`At most ${MAX_PRINTER_PROFILES} printer profiles`);
      if(next.active!==undefined&&!next.profiles.some(p=>p.id===next.active))delete next.active;
      if(next.profiles.length)d.printers=next;else delete d.printers;
      // Exact features built on bodies that follow a fit, computed for the new values: the values first, then their displays.
      if(above.length){if(d.version<PRINTER_FITS_DOCUMENT_VERSION)upgradeModelFeatures(d,PRINTER_FITS_DOCUMENT_VERSION);applyPrinterFits(d,scriptFits);for(const {id,display} of above)attachExactDisplay(d,id,display);}
    });
  }
  function editParameters(design:ParametricDesign,profiles:ReadonlyMap<string,SketchProfile>=new Map(),above:readonly {id:string;display:ExactFeatureDisplay}[]=[]){
    commit('Edit parameters',draft=>{
      if(draft.version===1)draft.version=2;
      if(draft.version<CODE_BINDING_DOCUMENT_VERSION&&design.bindings.some(b=>codeParameter(b.property)!==undefined)){assertProvenanceUpgrade(draft);draft.version=CODE_BINDING_DOCUMENT_VERSION;}
      draft.parametric=structuredClone(design);
      for(const [id,profile] of profiles)editSketch(draft,id,{profile});
      if(above.length){applyParametricBindings(draft);for(const {id,display} of above)attachExactDisplay(draft,id,display);}
    });
  }
  function checkOutlineSolve(expected:number,signal:AbortSignal){
    signal.throwIfAborted();
    if(disposed||revision!==expected)throw new Error(t('The model changed while solving outline constraints. Apply again.'));
  }
  async function solveAffectedOutlines(previous:CadDocument,next:CadDocument,solve:OutlineSolver,signal:AbortSignal,expected:number){
    checkOutlineSolve(expected,signal);
    const profiles=new Map<string,SketchProfile>();
    for(const {sketch,profile,request,curves,chordsSatisfied} of affectedOutlines(previous,next)){
      try{
        const points=chordsSatisfied?profile.points:await solve(structuredClone(request),signal);
        checkOutlineSolve(expected,signal);
        if(!outlineSatisfiesRelations(request,points))throw new Error(t('The solved outline did not meet every constraint.'));
        const bulges=outlineBulgesForCurves(points,profile.bulges,curves);
        const solved={...profile,points:structuredClone(points),...(bulges?{bulges}:{})};
        const updated=profiles.get(sketch.id)??sketch.profile;
        profiles.set(sketch.id,updated.kind==='region'
          ?{...updated,loops:updated.loops.map(loop=>loop.id===profile.id?solved:loop)}
          :solved);
      }catch(error){
        checkOutlineSolve(expected,signal);
        const message=error instanceof Error?error.message:String(error);
        throw new Error(t`Outline “${sketch.name}”: ${message}`);
      }
    }
    for(const {sketch,profile} of affectedCurves(next)){
      try{profiles.set(sketch.id,await solveSpaceFor(profile,next,solve,signal));checkOutlineSolve(expected,signal);}
      catch(error){checkOutlineSolve(expected,signal);const message=error instanceof Error?error.message:String(error);throw new Error(t`Sketch “${sketch.name}”: ${message}`);}
    }
    for(const {sketch,profile} of affectedDrawings(next)){
      try{profiles.set(sketch.id,await solveDrawingFor(profile,next,solve,signal));checkOutlineSolve(expected,signal);}
      catch(error){checkOutlineSolve(expected,signal);const message=error instanceof Error?error.message:String(error);throw new Error(t`Sketch “${sketch.name}”: ${message}`);}
    }
    for(const sketch of Object.values(next.sketches??{})){
      const profile=profiles.get(sketch.id)??sketch.profile;
      if(profile?.kind!=='region'||profile.edgeMatches===undefined)continue;
      try{
        const solved=await solveRegionEdgeLengths(profile,value=>featureValue(value,next),async(request,signal)=>{
          checkOutlineSolve(expected,signal);
          return solve(request,signal);
        },signal);
        checkOutlineSolve(expected,signal);
        if(solved!==profile)profiles.set(sketch.id,solved);
      }catch(error){
        checkOutlineSolve(expected,signal);
        const message=error instanceof Error?error.message:String(error);
        throw new Error(t`Outline “${sketch.name}”: ${message}`);
      }
    }
    return profiles;
  }
  type SourceOptions={expectedRevision?:number;regenerate?:(recipe:NonNullable<SolidNode['generator']>,name:string)=>CadDocument};
  type PreparedSource={readonly document:CadDocument;readonly revision:number};
  const preparedSources=new WeakSet<PreparedSource>();
  const sourceReady=()=>{if(document.version<6&&Object.hasOwn(document,'modelSource'))throw new Error(t('Legacy modelSource data cannot be overwritten'));assertProvenanceUpgrade(document);};
  function compileSourceCandidate(source:string,options:SourceOptions):CadDocument{
    sourceReady();if(options.expectedRevision!==undefined&&options.expectedRevision!==revision)throw new Error(t('The design changed while editing source. Reload or merge your draft.'));
    let candidate=compileModelSource(source,document,{regenerate:options.regenerate});
    for(const [id,before] of Object.entries(document.nodes)){
      const after=candidate.nodes[id];if(!after)continue;
      if(document.version>=5&&before.provenance?.some(ref=>!after.provenance?.includes(ref)))throw new Error(t('Keep source attribution on retained geometry'));
    }
    for(const node of Object.values(candidate.nodes))if(node.kind==='boolean'&&node.inputs.some(id=>candidate.nodes[id]?.reference))throw new Error(t('Reference helpers cannot be combined into printable solids'));
    const changedRecipes:string[]=[];
    const structural=(node:SolidNode)=>{const {name,color,finish,looks,transform,physics,provenance,generator,...geometry}=node;return geometry;};
    for(const [id,before] of Object.entries(document.nodes)){
      const after=candidate.nodes[id];if(!before.generator||!after?.generator)continue;
      const descendants=new Set<string>();const walk=(key:string)=>{if(descendants.has(key))return;descendants.add(key);const n=document.nodes[key];constructionInputs(n).forEach(walk);};walk(id);
      for(const child of descendants)if(child!==id&&!sameModelValue(document.nodes[child],candidate.nodes[child]))throw new Error(t('Edit generated construction through its recipe, or detach the generator'));
      if(!sameModelValue(structural(before),structural(after)))throw new Error(t('Edit generated construction through its recipe, or detach the generator'));
      if(!sameModelValue(before.generator,after.generator))changedRecipes.push(id);
    }
    for(const [id,node] of Object.entries(candidate.nodes))if(node.generator&&!document.nodes[id]?.generator)changedRecipes.push(id);
    // Explicitly detaching a recipe also clears its template-physics marker.
    for(const [id,before] of Object.entries(document.nodes))if(before.generator&&candidate.nodes[id]&&!candidate.nodes[id].generator&&candidate.nodes[id].physics)candidate.nodes[id].physics={...candidate.nodes[id].physics!,sourcePreset:undefined};
    if(changedRecipes.length){
      if(!options.regenerate)throw new Error(t('Generator source edits need the shape reconstruction callback'));
      const withoutSource={...candidate};delete withoutSource.modelSource;const trial=createCadSession(withoutSource);
      try{for(const id of changedRecipes)trial.replaceGenerated(id,options.regenerate(candidate.nodes[id].generator!,candidate.nodes[id].name));candidate=structuredClone(trial.state.document);}finally{trial.dispose();}
    }
    delete candidate.modelSource;
    return candidate;
  }
  function prepareSourceCandidate(source:string,candidate:CadDocument,expected:number):PreparedSource{
    if(disposed||revision!==expected)throw new Error(t('The design changed while editing source. Reload or merge your draft.'));
    candidate.modelSource={version:1,language:'brickwright-design',source:updateModelSource(source,candidate)};
    const prepared=Object.freeze({document:freezeDocument(validateDocument(candidate)),revision:expected});
    preparedSources.add(prepared);
    return prepared;
  }
  function prepareModelSource(source:string,options:SourceOptions={}):PreparedSource{
    const expected=revision,previous=document,candidate=compileSourceCandidate(source,options);
    checkSketchCollection(candidate);
    if(affectedOutlines(previous,candidate).length)throw new Error(t('This source edit requires solving its outline constraints.'));
    const positioned=positionSketchRegions(candidate);
    checkDocument(candidate);
    for(const id of positioned)assertSketchJointsEditable(candidate,id);
    return prepareSourceCandidate(source,candidate,expected);
  }
  /** Puts hole cutters at the top level, or into the body they cut. */
  const cutWith=(d:CadDocument,ids:string[],target:string|undefined,names:Set<string>):string[]=>{
    if(target===undefined){d.roots.push(...ids);return ids;}
    const body=d.nodes[target];
    if(!body||!d.roots.includes(target))throw new Error(t('Choose a top-level body for the hole'));
    if(body.reference||body.role==='hole')throw new Error(t('Holes cut solid bodies, not reference helpers or other holes'));
    const identity=JSON.stringify(body.transform)===JSON.stringify(identityTransform());
    if(body.kind==='boolean'&&body.useHoleRoles&&identity&&body.inputs.length+ids.length<=100){body.inputs=[...body.inputs,...ids];return ids;}
    if(d.joints?.some(j=>j.bodyA===target||j.bodyB===target))throw new Error(t('Detach the selected bodies’ joints before combining them'));
    const id=newId(),material=body.physics??defaultPartPhysics();
    d.nodes[id]={id,kind:'boolean',operation:'union',inputs:[target,...ids],useHoleRoles:true,name:body.name,color:body.color,transform:identityTransform(),physics:{...material,intent:'rigid',parameters:undefined,sourcePreset:undefined,collisionHint:undefined}};
    body.name=uniqueObjectName(t`${body.name} body`,names);
    d.roots.splice(d.roots.indexOf(target),1,id);
    return ids;
  };
  const session = {
    get state() { return state(); },
    // Labels describe the actions restored by each undo/redo, without copying geometry.
    get history() { return {past:undo.map((_,i)=>undo[i+1]?.label??label),future:[...redo].reverse().map(step=>step.label)}; },
    /** The model as it was `steps` Undo steps ago (1: before the last edit), read-only; undefined
     * past the start of the history. For comparisons (`diff undo <n>`); it changes nothing. */
    pastDocument(steps:number):CadDocument|undefined{return Number.isSafeInteger(steps)&&steps>=1?undo[undo.length-steps]?.document:undefined;},
    get modelSource(){return document.version>=6&&document.modelSource?document.modelSource.source:generateModelSource(document);},
    enableModelSource(){sourceReady();liveModelSource=true;},
    /** True after `enableModelSource`: every commit keeps the model source up to date. */
    get modelSourceLive(){return liveModelSource;},
    prepareModelSource,
    async prepareModelSourceWithOutlineSolve(source:string,options:SourceOptions,solve:OutlineSolver,signal:AbortSignal){
      const expected=revision,previous=document;
      checkOutlineSolve(expected,signal);
      const candidate=compileSourceCandidate(source,options);
      checkSketchCollection(candidate);
      const profiles=await solveAffectedOutlines(previous,candidate,solve,signal,expected);
      checkOutlineSolve(expected,signal);
      for(const [id,profile] of profiles)candidate.sketches![id]={...candidate.sketches![id],profile};
      const positioned=positionSketchRegions(candidate);
      checkDocument(candidate);
      for(const id of new Set([...profiles.keys(),...positioned]))assertSketchJointsEditable(candidate,id);
      return prepareSourceCandidate(source,candidate,expected);
    },
    applyPreparedModelSource(prepared:PreparedSource){
      if(disposed||!preparedSources.has(prepared)||prepared.revision!==revision)throw new Error(t('The design changed while editing source. Reload or merge your draft.'));
      const before=revision;commit('Edit model source',d=>{replaceDocumentContents(d,structuredClone(prepared.document));return selection.filter(id=>!!d.nodes[id]);});preparedSources.delete(prepared);return revision!==before;
    },
    applyModelSource(source:string,options:SourceOptions={}){return session.applyPreparedModelSource(prepareModelSource(source,options));},
    subscribe(listener: (state: SessionState) => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    /** Stream accepted model actions; this transient journal is not saved in the model. */
    subscribeCommands(listener:(record:SessionCommandRecord)=>void){commandListeners.add(listener);return ()=>{commandListeners.delete(listener);};},
    /** Kernels this session accepts in recorded commands. */
    get kernels(){return kernels;},
    /** Commits made while `run` executes contain this kernel's output; their records carry its
     * identity so replay can refuse another kernel version. The kernel must be one of `kernels`. */
    withKernel<T>(kernel:KernelIdentity,run:()=>T):T{
      const provided=kernels.find(entry=>entry.id===kernel.id&&entry.package===kernel.package&&entry.version===kernel.version);
      if(!provided)throw new Error(`This session does not provide the ${kernel.id} kernel (${kernel.package} ${kernel.version})`);
      if(activeKernel&&activeKernel!==provided)throw new Error('Only one kernel can record an edit');
      const previous=activeKernel;activeKernel=provided;
      try{return run();}finally{activeKernel=previous;}
    },
    /** Replay data through the same validation and Undo boundary used by the GUI. */
    executeCommand(value:SessionCommand|string):boolean{
      const command=typeof value==='string'?parseSessionCommand(value):copySessionCommand(value);
      const before=revision;
      if(command.kind==='undo'){session.undo();return revision!==before;}
      if(command.kind==='redo'){session.redo();return revision!==before;}
      if(command.kind==='select'){
        if(!command.ids.every(id=>Object.hasOwn(document.nodes,id)))throw new Error('Select existing objects');
        const changed=!sameModelValue(selection,command.ids);session.select(command.ids);return changed;
      }
      const candidate=applyDocumentCommand(document,command,{kernels});
      const replay=()=>commit(command.label,d=>{
        replaceDocumentContents(d,structuredClone(candidate));
        return [...command.selection];
      },candidate);
      // A replayed kernel edit is recorded again with the kernel it was checked against.
      if(command.context?.kernel)session.withKernel(command.context.kernel,replay);else replay();
      return revision!==before;
    },
    select(ids: readonly string[]) {
      const next=[...new Set(ids)].filter(id=>Object.hasOwn(document.nodes,id));
      if(sameModelValue(next,selection))return;
      selection=next;emitCommand({version:1,kind:'select',ids:[...selection]},selection.length?`Select ${selection.length} object${selection.length===1?'':'s'}`:'Clear selection');emit();
    },
    /** Record reviewed source metadata for existing geometry; no fetching or insertion. */
    attachProvenance(ids:readonly string[],record:ModelProvenanceRecord) {commit('Record model provenance',d=>{
      if(!ids.length||!ids.every(id=>Object.hasOwn(d.nodes,id)))throw new Error('Select existing objects for model provenance');
      assertProvenanceUpgrade(d);
      const source=structuredClone(record),existing=d.provenance?.records.find(r=>r.id===source.id);
      if(existing&&JSON.stringify(existing)!==JSON.stringify(source))throw new Error('Source record identity already exists with different metadata');
      d.version=Math.max(d.version,5) as CadDocument['version'];d.provenance={version:1,records:[...(d.provenance?.records??[]),...(existing?[]:[source])]};
      for(const id of ids)d.nodes[id].provenance=[...new Set([...(d.nodes[id].provenance??[]),source.id])];
    });},
    rename(title: string) { commit('Rename design', d => { d.title = title; }); },
    /** One atomic assembly edit, preserving project identity and all prior Undo.
     * A fully mutable candidate keeps extension code away from frozen snapshots. */
    editAssembly(title:string,edit:(draft:CadDocument)=>void,options:{expectedRevision?:number}={}){
      if(options.expectedRevision!==undefined&&options.expectedRevision!==revision)throw new Error(t('The design changed before this edit could be applied.'));
      const candidate=structuredClone(document),result=edit(candidate);
      if(result!==undefined)throw new Error('Assembly edits must finish synchronously');
      if(candidate.id!==document.id)throw new Error('Assembly edits must keep the project identity');
      commit(title,d=>{replaceDocumentContents(d,candidate);});
    },
    /** Groups top-level bodies under a name, in one Undo step (document version 50). The bodies
     * leave any group they were in. Returns the new group's id. */
    groupBodies(name:string,ids:readonly string[],options:{parent?:string}={}){
      const id=newId();
      commit('Group bodies',d=>{
        const chosen=[...new Set(ids)];
        if(!chosen.length||!chosen.every(key=>d.roots.includes(key)))throw new Error(t('Select top-level bodies to group'));
        const trimmed=name.trim();if(!trimmed||trimmed.length>160||/[\u0000-\u001f]/.test(trimmed))throw new Error(t('Name the group (at most 160 characters)'));
        upgradeModelFeatures(d,50);
        const a=assemblyOf(d);
        if(options.parent!==undefined&&!a.groups?.some(g=>g.id===options.parent))throw new Error(t('The parent group does not exist'));
        const groups=(a.groups??[]).map(g=>({...g,members:g.members.filter(m=>!chosen.includes(m))}));
        groups.push({id,name:trimmed,members:chosen,...(options.parent!==undefined?{parent:options.parent}:{})});
        d.assembly={...a,groups};
        return chosen;
      });
      return id;
    },
    renameGroup(id:string,name:string){
      commit('Rename group',d=>{
        const trimmed=name.trim();if(!trimmed||trimmed.length>160||/[\u0000-\u001f]/.test(trimmed))throw new Error(t('Name the group (at most 160 characters)'));
        const a=assemblyOf(d);if(!a.groups?.some(g=>g.id===id))throw new Error(t('The group does not exist'));
        d.assembly={...a,groups:a.groups.map(g=>g.id===id?{...g,name:trimmed}:g)};
      });
    },
    /** Linked instances of a top-level body (document version 51), one per placement (rotation and
     * position; an instance of an instance links to its source). One Undo step; returns the ids. */
    addInstances(sourceId:string,placements:readonly Pick<Transform,'position'|'rotation'>[],options:{names?:readonly string[]}={}):string[]{
      const ids=placements.map(()=>newId());
      commit('Add linked instances',d=>{
        const given=d.nodes[sourceId];
        if(!given||!d.roots.includes(sourceId))throw new Error(t('Select a top-level body to link'));
        const source=given.kind==='instance'?d.nodes[given.source]:given;
        if(source.reference||source.role==='hole')throw new Error(t('Reference helpers and holes cannot have linked instances'));
        if(!placements.length)throw new Error(t('Give at least one placement'));
        if(Object.values(d.nodes).filter(n=>n.kind==='instance').length+placements.length>MAX_INSTANCES)throw new Error(t`At most ${MAX_INSTANCES} linked instances`);
        upgradeModelFeatures(d,INSTANCE_DOCUMENT_VERSION);
        const names=new Set(d.roots.map(key=>d.nodes[key].name));
        placements.forEach((placement,i)=>{
          const name=uniqueObjectName(options.names?.[i]?.trim()||t`${source.name} instance`,names);names.add(name);
          d.nodes[ids[i]]={id:ids[i],kind:'instance',instanceVersion:1,source:source.id,name,color:source.color,transform:{position:[...placement.position] as Vec3,rotation:[...placement.rotation] as Vec3,scale:[1,1,1]},...(source.physics?{physics:structuredClone(source.physics)}:{})} as SolidNode;
          d.roots.push(ids[i]);
        });
        return ids;
      });
      return ids;
    },
    /** Makes linked instances independent copies of their source (same shape and place), in one Undo step. */
    unlinkInstances(ids:readonly string[]){
      commit('Unlink instances',d=>{
        const chosen=[...new Set(ids)];
        if(!chosen.length||!chosen.every(id=>d.nodes[id]?.kind==='instance'))throw new Error(t('Select linked instances'));
        for(const id of chosen){const map=materializeInstance(d,id,d,newId);renameToolFaces(d,id,map);if(d.assembly)d.assembly=remapAssemblyMateNames(d.assembly,id,old=>map.get(old));}
        return chosen;
      });
    },
    /** Adds, edits or removes named connectors without changing the modelled pose. */
    setMateConnectors(title:string,connectors:readonly MateConnector[]){
      commit(title,d=>{
        const assembly=assemblyOf(d),byId=new Map(connectors.map(connector=>[connector.id,connector.body]));
        for(const mate of assembly.mates??[])for(const side of [mate.a,mate.b]){
          if('connector' in side&&byId.get(side.connector)!==side.body)
            throw new Error(t('Delete the mate that uses this connector before removing it or changing its body.'));
        }
        const next:AssemblyDesign={...assembly};
        if(connectors.length){
          upgradeModelFeatures(d,MATE_CONNECTOR_DOCUMENT_VERSION);
          checkMateConnectors(d,connectors,why=>{throw new Error(why);});
          next.connectors=structuredClone([...connectors]);
        }
        else delete next.connectors;
        d.assembly=next;
      });
    },
    /** Replaces the mates (document version 51) and moves bodies to the placements solved for them,
     * in one Undo step. */
    setMates(title:string,mates:readonly AssemblyMate[],placements:readonly {id:string;transform:Transform}[]=[]){
      commit(title,d=>{
        if(mates.length)upgradeModelFeatures(d,mateDocumentVersion(mates));
        if(mates.some(m=>isMotionMateKind(m.kind)))checkMates(d,mates,why=>{throw new Error(why);});
        const a=assemblyOf(d),next:AssemblyDesign={...a};
        if(mates.length)next.mates=structuredClone([...mates]);else delete next.mates;
        d.assembly=next;
        for(const {id,transform} of placements){
          if(!d.roots.includes(id))throw new Error(t('Object does not exist'));
          const moved={...d.nodes[id],transform:structuredClone(transform)};assertDrivenEdit(d,moved);d.nodes[id]=moved;
        }
      });
    },
    /** Sets the bodies the mates never move (document version 53). With none, each connected set
     * of mated bodies keeps the first body of its first mate in place, as before. Moves nothing. */
    setGroundedBodies(ids:readonly string[]){
      commit('Ground bodies',d=>{
        const chosen=[...new Set(ids)];
        if(chosen.some(id=>!d.roots.includes(id)))throw new Error(t('Object does not exist'));
        const a=assemblyOf(d),next:AssemblyDesign={...a};
        if(chosen.length){upgradeModelFeatures(d,MATE_KINDS_DOCUMENT_VERSION);next.grounded=chosen;}else delete next.grounded;
        d.assembly=next;
      });
    },
    /** Dissolves a group: its bodies and subgroups move to its parent (or the top level). */
    ungroup(id:string){
      commit('Ungroup',d=>{
        const a=assemblyOf(d),group=a.groups?.find(g=>g.id===id);if(!group)throw new Error(t('The group does not exist'));
        let groups=a.groups!.filter(g=>g.id!==id).map(g=>g.parent===id?(group.parent!==undefined?{...g,parent:group.parent}:(({parent:_p,...rest})=>rest)(g)):g);
        if(group.parent!==undefined)groups=groups.map(g=>g.id===group.parent?{...g,members:[...g.members,...group.members]}:g);
        const views=a.views?.map(v=>({...v,steps:v.steps.flatMap(step=>{if(step.group!==id)return [step];const bodies=assemblyGroupBodies(a,id);return bodies.length?[{id:step.id,bodies,direction:step.direction,distance:step.distance}]:[];})}));
        d.assembly={...a,groups,...(views?{views}:{})};
      });
    },
    /** Adds an exploded view, or replaces the one with the same id. */
    setExplodedView(view:ExplodedView){
      commit('Edit exploded view',d=>{
        upgradeModelFeatures(d,50);
        const a=assemblyOf(d),views=a.views??[],next=structuredClone(view);
        d.assembly={...a,views:views.some(v=>v.id===view.id)?views.map(v=>v.id===view.id?next:v):[...views,next]};
      });
    },
    removeExplodedView(id:string){
      commit('Remove exploded view',d=>{
        const a=assemblyOf(d);if(!a.views?.some(v=>v.id===id))throw new Error(t('The exploded view does not exist'));
        d.assembly={...a,views:a.views.filter(v=>v.id!==id)};
      });
    },
    /** Leaves top-level bodies out of the model (or puts them back), in one Undo step. */
    setSuppressed(ids:readonly string[],suppressed:boolean){
      commit(suppressed?'Suppress bodies':'Unsuppress bodies',d=>{
        const chosen=[...new Set(ids)];
        if(!chosen.length||!chosen.every(key=>d.roots.includes(key)))throw new Error(t('Select top-level bodies'));
        if(suppressed)upgradeModelFeatures(d,50);
        const a=assemblyOf(d),current=new Set(a.suppressed??[]);
        for(const key of chosen)if(suppressed)current.add(key);else current.delete(key);
        if(suppressed&&d.roots.every(key=>current.has(key)))throw new Error(t('At least one body must stay in the model'));
        const next={...a};if(current.size)next.suppressed=d.roots.filter(key=>current.has(key));else delete next.suppressed;
        d.assembly=next;
      });
    },
    /** Saves the current parameters and suppression as a named configuration (replacing one of
     * that name), and makes it the active one. Returns its id. */
    saveConfiguration(name:string){
      let id=newId();
      commit('Save configuration',d=>{
        upgradeModelFeatures(d,50);
        const a=assemblyOf(d),existing=a.configurations?.find(c=>c.name===name.trim());
        if(existing)id=existing.id;
        const config=captureConfiguration(d,name,id);
        if(!existing&&(a.configurations?.length??0)>=64)throw new Error(t('At most 64 configurations'));
        d.assembly={...a,configurations:existing?a.configurations!.map(c=>c.id===id?config:c):[...(a.configurations??[]),config],active:id};
      });
      return id;
    },
    /** Switches to a configuration: its parameter values and suppressed bodies, in one Undo step. */
    useConfiguration(id:string){
      const config=document.assembly?.configurations?.find(c=>c.id===id||c.name===id);
      if(!config)throw new Error(t`Unknown configuration: ${id}`);
      if(affectedOutlines(document,{...document,parametric:document.parametric?{...document.parametric,parameters:Object.fromEntries(Object.entries(document.parametric.parameters).map(([k,p])=>[k,config.parameters[k]!==undefined?{...p,expression:config.parameters[k]}:p]))}:undefined}).length)
        throw new Error(t('This configuration changes parameters that drive constrained outlines; apply it from the Parameters panel.'));
      commit('Use configuration',d=>{applyConfiguration(d,config);});
    },
    removeConfiguration(id:string){
      commit('Remove configuration',d=>{
        const a=assemblyOf(d),config=a.configurations?.find(c=>c.id===id||c.name===id);if(!config)throw new Error(t`Unknown configuration: ${id}`);
        const next:AssemblyDesign={...a,configurations:a.configurations!.filter(c=>c!==config)};if(next.active===config.id)delete next.active;
        d.assembly=next;
      });
    },
    /** `newSheetId`: the id of a new sheet (a replayed `drawing new`); otherwise a fresh one. */
    saveDrawingSheet(inputs:DrawingInputs,sheetId?:string,newSheetId?:string){
      const id=sheetId??newSheetId??newId();
      commit(sheetId?'Edit drawing sheet':'Add drawing sheet',d=>{
        const assembly=isAssemblyDrawingSource(inputs.source);
        const source=isAssemblyDrawingSource(inputs.source)?undefined:resolveDrawingSource(d,inputs.source);
        if(assembly?!drawingAssemblyAvailable(d):!source)throw new Error(t('Choose an available drawing source.'));
        const sheets=d.drawings??[];
        if(sheetId&&!sheets.some(sheet=>sheet.id===id))throw new Error(t('Drawing sheet does not exist.'));
        if(!sheetId&&sheets.some(sheet=>sheet.id===id))throw new Error(t`A drawing sheet with id ${id} exists.`);
        const sheet={...structuredClone(inputs),id};
        const outlineAnnotations=sheet.annotations?.filter(annotation=>
          [annotation.from,annotation.to].some(anchor=>isDrawingVertex(anchor)||isDrawingArc(anchor)))??[];
        const outlineDimensions=outlineAnnotations.filter(annotation=>annotation.sketchId===source?.sketch.id);
        // Dimension sets (version 55) on outline points get the same persistent vertex identities.
        const outlineSets=sheet.dimensionSets?.filter(set=>set.sketchId===source?.sketch.id&&[set.origin,...set.anchors].some(isDrawingVertex))??[];
        if(source&&(outlineDimensions.length||outlineSets.length)){
          const links=initializeDrawingOutlineIds(source.sketch.profile,newId);
          for(const annotation of outlineDimensions){
            annotation.from=links.get(annotation.from)??annotation.from;
            if(annotation.to)annotation.to=links.get(annotation.to)??annotation.to;
          }
          for(const set of outlineSets){
            set.origin=links.get(set.origin)??set.origin;
            set.anchors=set.anchors.map(anchor=>links.get(anchor)??anchor);
          }
        }
        const outlineLinks=new Map<string,Map<string,string>>();
        const distanceCurves=(Array.isArray(sheet.distanceDimensions)?sheet.distanceDimensions:[]).flatMap(item=>[item?.from,item?.to])
          .flatMap(anchor=>anchor&&'curve' in anchor?[{bodyId:anchor.bodyId,source:anchor.curve}]:[]);
        for(const dimension of [...Array.isArray(sheet.curveDimensions)?sheet.curveDimensions:[],...distanceCurves]){
          const ref=dimension?.source;
          if(!ref||ref==='cylinder'||isAssemblyCircleSource(ref)||!isDrawingArc(ref.anchor))continue;
          const linked=resolveDrawingSource(d,{...ref,featureId:dimension.bodyId});
          if(!linked)continue;
          let links=outlineLinks.get(ref.sketchId);
          if(!links){
            links=initializeDrawingOutlineIds(linked.sketch.profile,newId);
            outlineLinks.set(ref.sketchId,links);
          }
          ref.anchor=links.get(ref.anchor)??ref.anchor;
        }
        const aligned=sheet.annotations?.some(annotation=>annotation.kind==='aligned');
        const curved=sheet.annotations?.some(annotation=>annotation.kind==='radius'||annotation.kind==='arc-length');
        const version=sheet.explode!==undefined?50:sheet.exactEdges!==undefined||sheet.autoDimensions!==undefined?EXACT_DRAWING_DOCUMENT_VERSION:sheet.titleBlock!==undefined?29:assembly?(sheet.curveDimensions!==undefined?27:sheet.section?.additionalJogs!==undefined?26:sheet.edgeDimensions!==undefined?25:sheet.section?.jog!==undefined?24:sheet.section!==undefined?23:sheet.partsList===undefined?21:22):curved?20:aligned?19:outlineAnnotations.length?18:sheet.section?.jog!==undefined?17:sheet.annotations!==undefined?11:sheet.section?10:9;
        // Datums and tolerances (version 52) take precedence over every older field.
        // The zone grid (version 54) takes precedence over every older field, and dimension sets (version 55) over the zone grid.
        const needed=sheet.dimensionSets!==undefined?DIMENSION_SET_DOCUMENT_VERSION:sheet.zones!==undefined?ZONE_GRID_DOCUMENT_VERSION:sheet.datums!==undefined||sheet.tolerances!==undefined?GDT_DRAWING_DOCUMENT_VERSION:version;
        if(d.version<needed)d.version=needed as CadDocument['version'];
        // Distances and circles of the exact model (version 57) over every older field.
        const features=sheet.distanceDimensions!==undefined||Array.isArray(sheet.edgeDimensions)&&sheet.edgeDimensions.some(item=>item?.faces!==undefined)||Array.isArray(sheet.curveDimensions)&&sheet.curveDimensions.some(item=>item?.source&&isAssemblyCircleSource(item.source));
        if(features&&d.version<FEATURE_DIMENSION_DOCUMENT_VERSION)d.version=FEATURE_DIMENSION_DOCUMENT_VERSION;
        if(dimensionIdentityUsed(sheet)&&d.version<DIMENSION_IDENTITY_DOCUMENT_VERSION)d.version=DIMENSION_IDENTITY_DOCUMENT_VERSION;
        if(sheet.bendTable!==undefined&&d.version<BEND_TABLE_DOCUMENT_VERSION)d.version=BEND_TABLE_DOCUMENT_VERSION;
        if(sheet.holeTable!==undefined&&d.version<HOLE_TABLE_DOCUMENT_VERSION)d.version=HOLE_TABLE_DOCUMENT_VERSION;
        if((sheet.centerMarks!==undefined||sheet.detail!==undefined)&&d.version<DRAWING_DETAIL_DOCUMENT_VERSION)d.version=DRAWING_DETAIL_DOCUMENT_VERSION;
        d.drawings=sheetId?sheets.map(item=>item.id===id?sheet:item):[...sheets,sheet];
      });
      return id;
    },
    removeDrawingSheet(id:string){
      commit('Remove drawing sheet',d=>{
        if(!d.drawings?.some(sheet=>sheet.id===id))throw new Error(t('Drawing sheet does not exist.'));
        d.drawings=d.drawings.filter(sheet=>sheet.id!==id);
      });
    },
    setParametric(design: ParametricDesign, above?: readonly {id:string;display:ExactFeatureDisplay}[]) {
      if(affectedOutlines(document,{...document,parametric:design}).length||affectedDrawings({...document,parametric:design}).length||affectedCurves({...document,parametric:design}).length)throw new Error(t('This parameter edit requires solving its outline constraints.'));
      editParameters(design,new Map(),above);
    },
    async setParametricWithOutlineSolve(design:ParametricDesign,solve:OutlineSolver,signal:AbortSignal){
      const expected=revision,next=structuredClone(design);
      const profiles=await solveAffectedOutlines(document,{...document,parametric:next},solve,signal,expected);
      checkOutlineSolve(expected,signal);
      editParameters(next,profiles);
    },
    /** Cubes become Boxes of the same size, whose edges are independent. */
    unlinkCubes(ids:readonly string[]=selection){commit('Release cube edges',d=>{const cubes=ids.filter(id=>d.nodes[id]&&isCube(d.nodes[id]));if(!cubes.length)throw new Error(t('Select a Cube'));for(const id of cubes){guardConstructionEdit(d,id);const node=d.nodes[id];delete node.generator;if(node.physics)node.physics={...node.physics,sourcePreset:undefined};}});},
    detachGenerator(id:string){commit('Detach shape generator',d=>{if(!d.nodes[id]?.generator)throw new Error(t('No generator to detach'));if(isCube(d.nodes[id]))throw new Error(t('Cube edges are linked; use a Box for independent dimensions'));delete d.nodes[id].generator;if(d.nodes[id].physics)d.nodes[id].physics={...d.nodes[id].physics!,sourcePreset:undefined};});},
    replaceGenerated(id:string,fragment:CadDocument,options:{resetScale?:boolean;label?:string}={}){
      const source=validateDocument(fragment);if(source.roots.length!==1||source.joints?.length||source.parametric||source.sketches||(source.version>=5&&source.provenance))throw new Error(t('Expected one generated body'));
      commit(options.label??'Edit shape parameters',d=>{
        if(d.version>=5)assertProvenanceUpgrade(source);
        const previous=d.nodes[id];if(!previous)throw new Error(t('Object does not exist'));if(options.resetScale&&d.parametric?.bindings.some(b=>b.nodeId===id&&['scaleX','scaleY','scaleZ'].includes(b.property)))throw new Error(t('Detach driving scale expressions before rebuilding'));
        if(options.resetScale){const seen=new Set<string>(),visitParents=(key:string)=>{if(seen.has(key))return;seen.add(key);for(const parent of Object.values(d.nodes))if(constructionInputs(parent).includes(key)){if(parent.transform.scale.some(v=>Math.abs(v-1)>1e-9))throw new Error(t('Reset parent scaling before rebuilding this body'));visitParents(parent.id);}};visitParents(id);}
        const descendants=new Set<string>();const walk=(key:string)=>{if(descendants.has(key))return;descendants.add(key);const n=d.nodes[key];constructionInputs(n).forEach(walk);};walk(id);
        if(d.parametric?.bindings.some(b=>descendants.has(b.nodeId)&&b.nodeId!==id))throw new Error(t('Detach driving expressions on the construction operands before regenerating'));
        const connected=(key:string,seen=new Set<string>()):boolean=>{if(key===id)return true;if(seen.has(key))return false;seen.add(key);const n=d.nodes[key];return constructionInputs(n).some(child=>connected(child,seen));};
        if(d.joints?.some(j=>connected(j.bodyA)||connected(j.bodyB)))throw new Error(t('Detach joints before regenerating their bodies'));
        const map=new Map(Object.keys(source.nodes).map(key=>[key,key===source.roots[0]?id:newId()]));
        for(const [key,node] of Object.entries(source.nodes)){const next=cloneNode(node);next.id=map.get(key)!;if(next.kind==='boolean')next.inputs=next.inputs.map(input=>map.get(input)!);if(next.kind==='mirror'||next.kind==='split'||next.kind==='rib'||next.kind==='pattern'||next.kind==='exact-feature')next.source=map.get(next.source)!;if(next.kind==='exact-feature')Object.assign(next,mapExactFeatureIds(next,key=>map.get(key)));d.nodes[next.id]=next;}
        const retained=d.version>=5?[...new Set([...descendants].flatMap(key=>document.nodes[key]?.provenance??[]))]:[];
        if(d.version<5&&Object.hasOwn(previous,'provenance'))d.nodes[id].provenance=structuredClone(previous.provenance);
        const next=d.nodes[id];if(retained.length)next.provenance=retained;next.name=previous.name;next.color=previous.color;if(previous.finish)next.finish=previous.finish;if(previous.role)next.role=previous.role;next.transform=structuredClone(previous.transform);if(options.resetScale)next.transform.scale=[1,1,1];
        if(previous.physics&&next.physics)next.physics={...next.physics,densityKgM3:previous.physics.densityKgM3,friction:previous.physics.friction,restitution:previous.physics.restitution,motion:previous.physics.motion};
        if(d.version===1)d.version=2;pruneDocument(d);return [id];
      });
    },
    /** Convert a Z-prismatic imported triangle mesh into an editable sketch + extrusion solid in one Undo step (PLAN.md P44d). */
    convertMeshToSolid(id:string):string{
      const newBodyId=newId();
      commit('Convert mesh to solid',d=>{
        const node=d.nodes[id];
        if(!node||node.kind!=='mesh'||node.surface||!d.roots.includes(id))
          throw new Error(t('Select one imported triangle mesh body to convert.'));
        if(d.joints?.some(j=>j.bodyA===id||j.bodyB===id))
          throw new Error(t('Detach this body’s joints before converting it.'));
        const profile=extractPrismaticProfile(node.positions,node.indices);
        const sketchId=newId(),profileId=newId();
        upgradeModelFeatures(d,profile.holes.length?32:12);
        d.sketches??={};
        d.sketches[sketchId]={
          version:1,id:sketchId,name:t`${node.name} profile`,plane:'XY',
          profile:profile.holes.length
            ?{kind:'region',id:profileId,loops:[{kind:'outline',id:newId(),points:profile.outer.map(p=>[p[0],p[1]] as [number,number])},...profile.holes.map(h=>({kind:'outline' as const,id:newId(),points:h.map(p=>[p[0],p[1]] as [number,number])}))]}
            :{kind:'outline',id:profileId,points:profile.outer.map(p=>[p[0],p[1]] as [number,number])},
        };
        const transform=structuredClone(node.transform);
        // Shift local Z origin by zMin (rotated and scaled into world space).
        if(Math.abs(profile.zMin)>1e-9){
          const [rx,ry,rz]=transform.rotation.map(deg=>deg*Math.PI/180);
          const lz=profile.zMin*transform.scale[2];
          // Fixed-axis X -> Y -> Z rotation of [0, 0, lz]
          const y1=-lz*Math.sin(rx),z1=lz*Math.cos(rx);
          const x2=z1*Math.sin(ry),z2=z1*Math.cos(ry);
          const x3=x2*Math.cos(rz)-y1*Math.sin(rz),y3=x2*Math.sin(rz)+y1*Math.cos(rz);
          transform.position=[transform.position[0]+x3,transform.position[1]+y3,transform.position[2]+z2];
        }
        d.nodes[newBodyId]={
          id:newBodyId,kind:'extrusion',featureVersion:1,sketchId,distance:profile.height,symmetric:false,
          name:node.name,color:node.color,transform,...(node.physics?{physics:structuredClone(node.physics)}:{}),
        };
        const at=d.roots.indexOf(id);
        d.roots.splice(at,1,newBodyId);
        delete d.nodes[id];
        return [newBodyId];
      });
      return newBodyId;
    },
    addCode(program:CodeProgram,name='Code object',options:{position?:Vec3;transform?:Transform;/** Cuts instead of standing by itself, `target` if one is named. */cutter?:{target?:string}}={}){const id=newId();commit('Add code object',d=>{const compiled=compileCode(program);const minV=compiled.usesExactPostOp?DATUM_AND_CODE_POSTOP_DOCUMENT_VERSION:compiled.usesSmoothLoft?43:compiled.usesLoft&&program.version===2?42:4;d.version=Math.max(d.version,minV) as CadDocument['version'];d.nodes[id]={id,kind:'code',program:structuredClone(program),name:uniqueObjectName(name,new Set(d.roots.map(key=>d.nodes[key].name))),color:'#76b7ce',transform:options.transform?structuredClone(options.transform):{...identityTransform(),position:options.position??[0,0,0]}};if(options.cutter){d.nodes[id]={...d.nodes[id],color:'#7d8794',role:'hole'};return cutWith(d,[id],options.cutter.target,new Set(Object.values(d.nodes).map(node=>node.name)));}d.roots.push(id);return [id];});return id;},
    /** `above`: exact features built on the object, computed again for the new program, in the same Undo step. */
    updateCode(id:string,program:CodeProgram,above:readonly {id:string;display:ExactFeatureDisplay}[]=[]){commit('Edit code object',d=>{assertFitsFromProfile(d,program);const node=d.nodes[id];if(node?.kind!=='code')throw new Error(t('Select a code object'));guardConstructionEdit(d,id);const compiled=compileCode(program);if(compiled.usesExactPostOp)d.version=Math.max(d.version,DATUM_AND_CODE_POSTOP_DOCUMENT_VERSION) as CadDocument['version'];const next={...node,program:structuredClone(program)};if('display' in next&&!sameModelValue(node.program,program))delete next.display;if(node.program.source!==program.source)delete next.sweep;assertDrivenEdit(d,next);if(next.physics&&!sameModelValue(node.program,program)){next.physics={...next.physics};delete next.physics.collisionAssembly;}d.nodes[id]=next;for(const {id:key,display} of above)attachExactDisplay(d,key,display);});},
    /** Rebuild the revision-1 (triangulated) lofts of these code objects, or of every code object,
     * as ruled surfaces (CAD Script revision 2): one Undo step that changes their geometry. */
    upgradeLofts(ids?:readonly string[]){
      let upgraded:string[]=[];
      commit('Upgrade lofts to ruled surfaces',d=>{
        const chosen=ids?[...new Set(ids)]:Object.keys(d.nodes);
        if(ids&&chosen.some(id=>d.nodes[id]?.kind!=='code'))throw new Error(t('Select a code object'));
        upgraded=chosen.filter(id=>{const node=d.nodes[id];return node.kind==='code'&&hasTriangulatedLofts(node.program);});
        if(!upgraded.length)throw new Error(t('No triangulated lofts to upgrade'));
        for(const id of upgraded){
          guardConstructionEdit(d,id);
          const node=d.nodes[id] as Extract<SolidNode,{kind:'code'}>,next={...node,program:{...structuredClone(node.program),version:2 as const}};
          if(next.physics){next.physics={...next.physics};delete next.physics.collisionAssembly;}
          d.nodes[id]=next;
        }
      });
      return upgraded;
    },
    /** A pipe or sweep that follows its sketches (document version 98). */
    addSweep(inputs:SweepInputs,name?:string,/** The same along these lines too. */also:readonly string[]=[],faceFrames?:ReadonlyMap<string,SketchFaceFrame>) {
      const id=newId();
      commit('Add sweep',d=>{
        applyFaceFrames(d,faceFrames);
        upgradeModelFeatures(d,SPACE_CURVE_DOCUMENT_VERSION);const all:string[]=[];
        for(const path of [inputs.path,...also]){const key=all.length?newId():id,sweep=sweepInputs({...inputs,path}),made=sweepSource(d,sweep,undefined,key);all.push(key);
        d.nodes[key]={id:key,kind:'code',program:{version:made.version,language:'brickwright-cad-script',parameters:{},source:made.source},sweep,name:uniqueObjectName(name??(sweep.profile===undefined?t('Pipe'):t('Sweep')),new Set(d.roots.map(key=>d.nodes[key].name))),color:'#76b7ce',transform:identityTransform()};d.roots.push(key);}
        return all;
      });
      return id;
    },
    editSweep(id:string,inputs:SweepInputs,name?:string,faceFrames?:ReadonlyMap<string,SketchFaceFrame>) {
      commit('Edit sweep',d=>{
        applyFaceFrames(d,faceFrames);
        const node=d.nodes[id];if(node?.kind!=='code'||!node.sweep)throw new Error(t('Select a pipe or sweep that follows a line'));
        guardConstructionEdit(d,id);d.nodes[id]={...node,sweep:sweepInputs(inputs),...(name?{name}:{})};
      });
    },
    addDatumPlane(input:{base:SketchPlane;offset?:FeatureScalar;angleX?:FeatureScalar;angleY?:FeatureScalar;angleZ?:FeatureScalar;name?:string}) {
      const id=newId();
      commit('Add datum plane',d=>{
        d.version=Math.max(d.version,DATUM_AND_CODE_POSTOP_DOCUMENT_VERSION) as CadDocument['version'];
        d.datumPlanes??={};
        const existingNames=new Set(Object.values(d.datumPlanes).map(p=>p.name));
        const plane:DatumPlane={
          version:1,id,
          name:uniqueObjectName(input.name?.trim()||`${input.base} datum`,existingNames),
          base:input.base,
          offset:input.offset??0,
          ...(input.angleX!==undefined&&input.angleX!==0?{angleX:input.angleX}:{}),
          ...(input.angleY!==undefined&&input.angleY!==0?{angleY:input.angleY}:{}),
          ...(input.angleZ!==undefined&&input.angleZ!==0?{angleZ:input.angleZ}:{}),
        };
        d.datumPlanes[id]=plane;
      });
      return id;
    },
    updateDatumPlane(id:string,patch:Partial<Pick<DatumPlane,'name'|'base'|'offset'|'angleX'|'angleY'|'angleZ'>>) {
      commit('Edit datum plane',d=>{
        const cur=d.datumPlanes?.[id];
        if(!cur)throw new Error(t`Datum plane not found: ${id}`);
        d.datumPlanes![id]={...cur,...patch};
      });
    },
    deleteDatumPlane(id:string) {
      commit('Delete datum plane',d=>{
        if(!d.datumPlanes?.[id])throw new Error(t`Datum plane not found: ${id}`);
        const inUse=Object.values(d.sketches??{}).find(sk=>isDatumPlane(sk.plane)&&sk.plane.datum===id);
        if(inUse)throw new Error(t`Datum plane is used by sketch ${inUse.name}.`);
        delete d.datumPlanes[id];
        if(!Object.keys(d.datumPlanes).length)delete d.datumPlanes;
      });
    },
    /** `above`: the exact features that follow from it, computed already, in the same Undo step. */
    setFeatureSuppressed(stepId:string,suppressed:boolean,above:readonly {id:string;display:ExactFeatureDisplay}[]=[]) {
      commit(suppressed?'Suppress feature step':'Unsuppress feature step',d=>{
        const node=d.nodes[stepId];
        if(!isSingleInputWrapper(node))throw new Error(t('Only single-input feature steps (mirror, pattern, split, exact feature) can be suppressed.'));
        if(suppressed){
          d.version=Math.max(d.version,FEATURE_TIMELINE_DOCUMENT_VERSION) as CadDocument['version'];
          d.nodes[stepId]={...node,suppressed:true as const} as SolidNode;
        }else{
          const next={...node} as SolidNode&{suppressed?:true};
          delete next.suppressed;
          d.nodes[stepId]=next;
        }
        // Clear cached exact displays on downstream exact features so they recompute cleanly.
        for(const aboveId of stepsAbove(d,stepId)){
          const n=d.nodes[aboveId];
          if(n?.kind==='exact-feature'&&'display' in n){const c={...n};delete c.display;d.nodes[aboveId]=c;}
        }
        for(const other of above)attachExactDisplay(d,other.id,other.display);
      });
    },
    reorderFeatureStep(stepId:string,direction:'earlier'|'later') {
      commit(direction==='earlier'?'Move feature step earlier':'Move feature step later',d=>{Object.assign(d,reorderStep(d,stepId,direction));});
    },
    /** Move a step to place `to` of its body's steps (0 is the base) in one Undo step; `above` as with setFeatureSuppressed. */
    moveFeatureStep(stepId:string,to:number,above:readonly {id:string;display:ExactFeatureDisplay}[]=[]) {
      commit(to<(stepReach(document,stepId)?.from??0)?'Move feature step earlier':'Move feature step later',d=>{
        Object.assign(d,moveBodyStep(d,stepId,to));for(const other of above)attachExactDisplay(d,other.id,other.display);
      });
    },
    /** The parts of a line laid onto a body, new or anew, and those that are gone, in one Undo step. */
    saveCurves(curves:readonly {id?:string;profile:SpaceProfile;name:string;plane:PlanarSketch['plane']}[],gone:readonly string[]=[]):string[] {
      const ids=curves.map(curve=>curve.id??newId());
      commit(curves.some(curve=>curve.id)||gone.length?'Edit sketch':'Add sketch',d=>{
        d.sketches??={};
        curves.forEach(({id,profile,name,plane},i)=>{
          if(id)editSketch(d,id,{profile,name,plane});
          else{upgradeSketchProfile(d,profile);d.sketches![ids[i]]={version:1,id:ids[i],name,plane,profile:structuredClone(profile)};}
        });
        for(const id of gone){const user=Object.values(d.nodes).find(n=>nodeSketchIds(n).includes(id));if(user)throw new Error(t`${user.name} follows “${d.sketches![id].name}”, a part of the line that is no longer on the body. Delete it first.`);delete d.sketches![id];}
      });
      return ids;
    },
    addSketch(profile:SketchProfile,options:Pick<SketchPatch,'name'|'plane'|'artworkSourceId'|'artworkProfile'>={}) {
      const id=newId();
      commit('Add sketch',d=>{
        upgradeSketchProfile(d,profile);d.sketches??={};
        if(isDatumPlane(options.plane))d.version=Math.max(d.version,DATUM_AND_CODE_POSTOP_DOCUMENT_VERSION) as CadDocument['version'];
        const artwork=options.artworkSourceId===undefined?{}:{artworkSourceId:options.artworkSourceId};
        if(options.artworkProfile!==undefined&&d.version<40)d.version=40;
        else if(options.artworkSourceId!==undefined&&d.version<39)d.version=39;
        d.sketches[id]={version:1,id,name:options.name??'Sketch',plane:options.plane??'XY',profile:structuredClone(profile),...artwork,
          ...(options.artworkProfile===undefined?{}:{artworkProfile:structuredClone(options.artworkProfile)})};
      });
      return id;
    },
    extrudeSketch(sketchId:string,options:{distance?:FeatureScalar;symmetric?:boolean}={}) {const id=newId();commit('Extrude sketch',d=>{
      d.version=Math.max(d.version,3) as CadDocument['version'];d.nodes[id]={id,kind:'extrusion',featureVersion:1,sketchId,distance:options.distance??10,symmetric:options.symmetric??false,name:uniqueObjectName(t('Extrusion'),new Set(d.roots.map(key=>d.nodes[key].name))),color:'#eea52b',transform:identityTransform()};d.roots.push(id);return [id];});return id;},
    addSketchExtrusion(profile:SketchProfile,options:{name?:string;plane?:PlanarSketch['plane'];distance?:FeatureScalar;symmetric?:boolean;position?:Vec3}={}) {
      const sketchId=newId(),id=newId();
      commit('Add sketch extrusion',d=>{upgradeSketchProfile(d,profile);if(isDatumPlane(options.plane))d.version=Math.max(d.version,DATUM_AND_CODE_POSTOP_DOCUMENT_VERSION) as CadDocument['version'];d.sketches??={};d.sketches[sketchId]={version:1,id:sketchId,name:options.name??'Sketch',plane:options.plane??'XY',profile:structuredClone(profile)};
        d.nodes[id]={id,kind:'extrusion',featureVersion:1,sketchId,distance:options.distance??10,symmetric:options.symmetric??false,name:uniqueObjectName(t('Extrusion'),new Set(d.roots.map(id=>d.nodes[id].name))),color:'#eea52b',transform:{...identityTransform(),position:options.position??[0,0,0]}};d.roots.push(id);return [id];});return id;
    },
    revolveSketch(sketchId:string,options:RevolutionInputs&{position?:Vec3},faceFrames?:ReadonlyMap<string,SketchFaceFrame>) {
      const id=newId();
      commit('Revolve sketch',d=>{
        applyFaceFrames(d,faceFrames);
        return appendRevolution(d,id,sketchId,options,options.position??[0,0,0]);
      });
      return id;
    },
    addSketchRevolution(profile:SketchProfile,options:RevolutionInputs&{name:string;plane:PlanarSketch['plane'];position?:Vec3},faceFrames?:ReadonlyMap<string,SketchFaceFrame>) {
      const id=newId(),sketchId=newId();
      commit('Revolve sketch',d=>{
        upgradeSketchProfile(d,profile);
        if(isDatumPlane(options.plane))upgradeModelFeatures(d,DATUM_AND_CODE_POSTOP_DOCUMENT_VERSION);
        d.sketches??={};
        d.sketches[sketchId]={version:1,id:sketchId,name:options.name,plane:options.plane,profile:structuredClone(profile)};
        applyFaceFrames(d,faceFrames);
        return appendRevolution(d,id,sketchId,options,options.position??[0,0,0]);
      });
      return id;
    },
    editRevolution(id:string,inputs:RevolutionInputs&{sketch?:SketchPatch}) {
      commit('Edit sketch revolution',d=>{
        const node=d.nodes[id];
        if(node?.kind!=='revolution')throw new Error(t('Object is not a revolution'));
        guardConstructionEdit(d,id);
        if(inputs.sketch)editSketch(d,node.sketchId,inputs.sketch);
        if(inputs.axisCurve!==undefined||isFacePlane(d.sketches?.[node.sketchId]?.plane))upgradeModelFeatures(d,REVOLVE_AXIS_AND_FACE_DOCUMENT_VERSION);
        node.angle=inputs.angle;
        if(inputs.axisOffset===undefined)delete node.axisOffset;
        else node.axisOffset=inputs.axisOffset;
        if(inputs.axisCurve===undefined)delete node.axisCurve;
        else node.axisCurve=inputs.axisCurve;
      });
    },
    closeSketchPath(id:string,profile:Extract<SketchProfile,{kind:'path'}>,options:Pick<PlanarSketch,'name'|'plane'>) {
      commit('Close sketch path',d=>{
        const sketch=d.sketches?.[id];
        if(sketch?.profile.kind!=='path'||sketch.profile.id!==profile.id)throw new Error(t('Select an open sketch path'));
        evaluateSketch({...sketch,...options,profile},d);
        const outline=closePathProfile(profile,d);
        d.sketches![id]={...sketch,name:options.name,plane:options.plane,profile:outline};
      });
    },
    removeSketchPath(id:string){
      commit('Delete sketch path',d=>{
        if(!d.sketches?.[id]||!isOpenProfile(d.sketches[id].profile))throw new Error(t('Select an open sketch path'));
        const sweep=Object.values(d.nodes).find(n=>(n.kind==='code'||n.kind==='pattern')&&nodeSketchIds(n).includes(id));if(sweep)throw new Error(t`${sweep.name} follows this line. Delete it first.`);
        const rib=Object.values(d.nodes).find(n=>n.kind==='rib'&&n.sketchId===id);if(rib)throw new Error(t`${rib.name} follows this line. Delete the rib first.`);
        const loft=Object.values(d.nodes).find(n=>n.kind==='loft'&&nodeSketchIds(n).includes(id));if(loft)throw new Error(t`${loft.name} follows this line. Delete the loft first.`);
        delete d.sketches[id];
      });
    },
    updateSketch(id:string,patch:SketchPatch) {commit('Edit sketch',d=>{
      editSketch(d,id,patch);
    });},
    editExtrusion(id:string,inputs:{sketch?:Partial<Pick<PlanarSketch,'name'|'plane'|'profile'>>;distance:FeatureScalar;symmetric:boolean}) {commit('Edit sketch extrusion',d=>{
      const n=d.nodes[id];if(n?.kind!=='extrusion')throw new Error(t('Object is not an extrusion'));guardConstructionEdit(d,id);
      if(inputs.sketch)editSketch(d,n.sketchId,inputs.sketch);n.distance=inputs.distance;n.symmetric=inputs.symmetric;
    });},
    mirrorBody(source:string,inputs:Pick<MirrorFeature,'plane'|'offset'>) {
      const id=newId();
      commit('Mirror body',d=>appendBodyOperation(d,id,{kind:'mirror',source,plane:inputs.plane,offset:inputs.offset}));
      return id;
    },
    editMirror(id:string,inputs:Pick<MirrorFeature,'plane'|'offset'>) {
      commit('Edit mirror',d=>{
        const node=d.nodes[id];
        if(node?.kind!=='mirror')throw new Error(t('Select a mirrored body'));
        guardBodyOperationEdit(d,id,node.kind);
        node.plane=inputs.plane;
        node.offset=inputs.offset;
      });
    },
    /** Split a top-level body at the plane `dot(point, n) = offset` (n the normalised `normal`,
     * world millimetres) into split nodes on the same source (document version 49), in one Undo
     * step: `both` (the default) replaces the body with its two sides, `positive` or `negative`
     * keeps one. Returns the new body ids, positive side first. */
    splitBody(source:string,inputs:{normal:Vec3;offset:FeatureScalar;keep?:'both'|SplitSide}):string[]{
      const sides:SplitSide[]=!inputs.keep||inputs.keep==='both'?['positive','negative']:[inputs.keep];
      const ids=sides.map(()=>newId());
      commit('Split body',d=>{
        const body=d.nodes[source],index=d.roots.indexOf(source);
        if(index<0||!body||body.reference)throw new Error(t('Select one top-level body to split'));
        if(body.role==='hole')throw new Error(t('Hole cutters cannot be split; split the body they cut'));
        if(d.joints?.some(j=>j.bodyA===source||j.bodyB===source))throw new Error(t('Detach this body’s joints before splitting it'));
        if(d.tracers?.some(trace=>trace.bodyId===source))throw new Error(t('Remove this body’s motion tracers before splitting it'));
        if(!(Math.hypot(...inputs.normal)>1e-9)||!inputs.normal.every(Number.isFinite))throw new Error(t('The split plane needs a non-zero normal'));
        upgradeModelFeatures(d,SPLIT_DOCUMENT_VERSION);
        const names=new Set(d.roots.map(key=>d.nodes[key].name)),material=body.physics;
        sides.forEach((side,i)=>{
          const name=uniqueObjectName(splitSideName(body.name,side),names);names.add(name);
          d.nodes[ids[i]]={id:ids[i],kind:'split',splitVersion:1,source,normal:[...inputs.normal] as Vec3,offset:inputs.offset,side,name,color:body.color,transform:identityTransform(),
            ...(material?{physics:{version:1,motion:material.motion,densityKgM3:material.densityKgM3,friction:material.friction,restitution:material.restitution,intent:'rigid',...(material.material?{material:material.material}:{})}}:{})};
        });
        d.roots.splice(index,1,...ids);
        return ids;
      });
      return ids;
    },
    /** Split a top-level body by another one (document version 101 when the tool stays): what lies `outside` the tool, what
     * lies `inside` it, or both, in one Undo step. Every part follows later edits of the body and of the tool's shape. */
    splitByBody(source:string,tool:string,options:{keep?:'both'|'outside'|'inside';keepTool?:boolean}={}):string[]{
      const parts=!options.keep||options.keep==='both'?['outside','inside'] as const:[options.keep],ids=parts.map(()=>newId());
      commit('Split body',d=>{
        const body=d.nodes[source],index=d.roots.indexOf(source);
        if(source===tool||index<0||!d.roots.includes(tool)||body.reference||d.nodes[tool].reference)throw new Error(t('Select the body to split, then the body that cuts it'));
        if(body.role==='hole'||d.nodes[tool].role==='hole')throw new Error(t('Hole cutters cannot be split; split the body they cut'));
        if(body.kind==='instance')throw new Error(t('Unlink this instance before splitting it'));
        const used=options.keepTool?[source]:[source,tool];
        if(d.joints?.some(j=>used.includes(j.bodyA)||used.includes(j.bodyB)))throw new Error(t('Detach this body’s joints before splitting it'));
        if(d.tracers?.some(trace=>used.includes(trace.bodyId)))throw new Error(t('Remove this body’s motion tracers before splitting it'));
        const names=new Set(d.roots.map(key=>d.nodes[key].name)),material=body.physics;
        parts.forEach((part,i)=>{
          const name=uniqueObjectName(part==='outside'?t`${body.name} (outside)`:t`${body.name} (inside)`,names);names.add(name);
          // A linked instance is no operand of its own: it cuts through an instance of its part.
          const linked=options.keepTool||d.nodes[tool].kind==='instance';
          d.nodes[ids[i]]={id:ids[i],kind:'boolean',operation:part==='outside'?'subtract':'intersect',inputs:[source,linked?keptTool(d,tool):tool],name,color:body.color,transform:identityTransform(),
            ...(material?{physics:{version:1,motion:material.motion,densityKgM3:material.densityKgM3,friction:material.friction,restitution:material.restitution,intent:'rigid',...(material.material?{material:material.material}:{})}}:{})} as SolidNode;
        });
        d.roots.splice(index,1,...ids);if(!options.keepTool){d.roots=d.roots.filter(id=>id!==tool);pruneDocument(d);}
        return ids;
      });
      return ids;
    },
    /** Move a split's plane. The other side of the same split (a split node on the same source
     * with the same plane) moves with it, so the two halves stay complementary. */
    editSplit(id:string,inputs:{normal:Vec3;offset:FeatureScalar}){
      commit('Edit split',d=>{
        const node=d.nodes[id];
        if(node?.kind!=='split')throw new Error(t('Select a split body'));
        if(!(Math.hypot(...inputs.normal)>1e-9)||!inputs.normal.every(Number.isFinite))throw new Error(t('The split plane needs a non-zero normal'));
        const same=(n:SolidNode)=>n.kind==='split'&&n.source===node.source&&n.offset===node.offset&&n.normal.every((v,i)=>v===node.normal[i]);
        const halves=Object.values(d.nodes).filter(same);
        for(const half of halves){
          guardBodyOperationEdit(d,half.id,'split');
          const target=d.nodes[half.id] as SolidNode&SplitFeature;
          target.normal=[...inputs.normal] as Vec3;target.offset=inputs.offset;
        }
      });
    },
    /** A wall along an open sketch line, joined to the body it runs through (rib-feature.ts, document version 91). The body keeps its name. */
    addRib(source:string,inputs:RibInputs,name?:string) {
      const id=newId();
      commit('Add rib',d=>{
        if(d.nodes[source]?.role==='hole')throw new Error(t('Select one top-level body for the rib'));
        const made=appendBodyOperation(d,id,{kind:'rib',ribVersion:1,source,...ribInputs(inputs)});
        d.nodes[id].name=name??d.nodes[source].name;
        return made;
      });
      return id;
    },
    editRib(id:string,inputs:RibInputs) {
      commit('Edit rib',d=>{
        const node=d.nodes[id];
        if(node?.kind!=='rib')throw new Error(t('Select a body with a rib'));
        guardBodyOperationEdit(d,id,node.kind);
        delete node.draft;Object.assign(node,ribInputs(inputs));
      });
    },
    patternBody(source:string,settings:PatternSettings,faceFrames?:ReadonlyMap<string,SketchFaceFrame>) {
      const id=newId();
      commit('Pattern body',d=>{applyFaceFrames(d,faceFrames);return appendBodyOperation(d,id,{kind:'pattern',source,pattern:structuredClone(settings)});});
      return id;
    },
    editPattern(id:string,settings:PatternSettings,faceFrames?:ReadonlyMap<string,SketchFaceFrame>) {
      commit('Edit pattern',d=>{
        applyFaceFrames(d,faceFrames);
        const node=d.nodes[id];
        if(node?.kind!=='pattern')throw new Error(t('Select a patterned body'));
        guardBodyOperationEdit(d,id,node.kind);
        upgradeModelFeatures(d,patternVersion(settings));
        node.pattern=structuredClone(settings);
      });
    },
    /** Exact fillet, chamfer, shell or draft of top-level bodies, in one Undo step (document version 41).
     * A `display` mesh is accepted only inside `withKernel` and only for the current model. */
    addExactFeatures(entries:readonly {source:string;settings:ExactFeatureSettings;id?:string;display?:ExactFeatureDisplay}[]):string[]{
      if(!entries.length)throw new Error(t('Select a top-level body for the exact feature'));
      const ids=entries.map(entry=>entry.id??newId()),operations=new Set(entries.map(entry=>entry.settings.operation));
      const op=operations.size===1?entries[0].settings.operation:undefined;
      commit(op==='fillet'?'Fillet body':op==='chamfer'?'Chamfer body':op==='shell'?'Shell body':op==='draft'?'Draft body':op==='sheet'?'Make sheet metal':op==='flange'?'Add flange':op==='bend'?'Bend sheet':op==='cutout'?'Cut sheet':op==='extrude'?'Extrude on face':op==='cut'?'Cut into face':'Add exact features',d=>{
        entries.forEach((entry,i)=>{
          if(Object.hasOwn(d.nodes,ids[i]))throw new Error(t('Object identity already exists'));
          appendBodyOperation(d,ids[i],{kind:'exact-feature',featureVersion:1,source:entry.source,...exactSettings(entry.settings)});
          if(entry.display)attachExactDisplay(d,ids[i],entry.display);
        });
        return ids;
      });
      return ids;
    },
    /** Insert a new exact feature before `targetId` in one Undo step (P19, no new document version). */
    insertExactFeatureBefore(targetId:string,entry:{settings:ExactFeatureSettings;id?:string;display?:ExactFeatureDisplay},above:readonly {id:string;display:ExactFeatureDisplay}[]=[]):{id:string;downstream:string[]}{
      const id=entry.id??newId();
      let downstream:string[]=[];
      commit('Insert exact feature before step',d=>{
        if(Object.hasOwn(d.nodes,id))throw new Error(t('Object identity already exists'));
        const target=d.nodes[targetId];
        if(!target)throw new Error(t`Step not found: ${targetId}`);
        upgradeModelFeatures(d,exactFeatureVersion(entry.settings));
        const spliced=spliceStepBefore(d,targetId,inputId=>{
          const src=d.nodes[inputId];
          const names=new Set(Object.values(d.nodes).map(n=>n.name));
          return {
            kind:'exact-feature',featureVersion:1,id,source:inputId,...exactSettings(entry.settings),
            name:uniqueObjectName(exactOperationName(entry.settings.operation,src?.name??target.name),names),
            color:src?.color??target.color,transform:identityTransform(),
          } as SolidNode;
        });
        d.nodes=spliced.document.nodes;
        d.roots=spliced.document.roots;
        downstream=spliced.downstream;
        if(entry.display)attachExactDisplay(d,id,entry.display);
        for(const other of above)attachExactDisplay(d,other.id,other.display);
        // Drop stale displays on downstream exact features that were not recomputed (e.g. --anyway).
        const refreshed=new Set(above.map(o=>o.id));
        for(const downId of downstream){
          const node=d.nodes[downId];
          if(node?.kind==='exact-feature'&&!refreshed.has(downId))delete node.display;
        }
      });
      return {id,downstream};
    },
    /** A plate of sheet metal in one Undo step (document version 61): a closed sketch extruded by the thickness,
     * as a sheet with its bend radius and K-factor. `sketch` is one of the model, or a new outline. */
    addSheetPlate(entry:{sketch:string|SketchProfile;thickness:FeatureScalar;settings:ExactFeatureSettings;plateId?:string;sketchId?:string;id?:string;position?:Vec3;physics?:PartPhysics;display?:ExactFeatureDisplay}):string{
      const id=entry.id??newId(),plate=entry.plateId??newId(),sketchId=typeof entry.sketch==='string'?entry.sketch:entry.sketchId??newId();
      commit('Make sheet metal',d=>{
        if([id,plate].some(key=>Object.hasOwn(d.nodes,key)))throw new Error(t('Object identity already exists'));
        if(typeof entry.sketch!=='string'){upgradeSketchProfile(d,entry.sketch);d.sketches??={};d.sketches[sketchId]={version:1,id:sketchId,name:t('Plate'),plane:'XY',profile:structuredClone(entry.sketch)};}
        d.version=Math.max(d.version,3) as CadDocument['version'];
        d.nodes[plate]={id:plate,kind:'extrusion',featureVersion:1,sketchId,distance:entry.thickness,symmetric:false,name:uniqueObjectName(t('Plate'),new Set(d.roots.map(key=>d.nodes[key].name))),color:'#9aa7b4',transform:{...identityTransform(),...(entry.position?{position:[...entry.position] as Vec3}:{})},...(entry.physics?{physics:structuredClone(entry.physics)}:{})};
        d.roots.push(plate);
        appendBodyOperation(d,id,{kind:'exact-feature',featureVersion:1,source:plate,...exactSettings(entry.settings)});
        d.nodes[id].name=uniqueObjectName(t('Sheet'),new Set(d.roots.filter(key=>key!==id).map(key=>d.nodes[key].name)));
        if(entry.display)attachExactDisplay(d,id,entry.display);
        return [id];
      });
      return id;
    },
    /** A sketch on a face of a top-level body, extruded from it or cut into it, in one Undo step (document version 62).
     * `sketch` is a sketch of the model that lies on a face of `source`, or a new one. */
    addFaceSketchFeature(entry:{source:string;sketch:string|{profile:SketchProfile;plane:SketchFacePlane;name?:string};settings:ExactFeatureSettings;id?:string;sketchId?:string;display?:ExactFeatureDisplay}):string{
      const id=entry.id??newId(),sketchId=typeof entry.sketch==='string'?entry.sketch:entry.sketchId??newId();
      if(!isFaceSketchOperation(entry.settings.operation))throw new Error(t('Extrude or cut a sketch on a face.'));
      commit(entry.settings.operation==='cut'?'Cut into face':entry.settings.operation==='mark'?'Split face':'Extrude on face',d=>{
        if(Object.hasOwn(d.nodes,id))throw new Error(t('Object identity already exists'));
        if(typeof entry.sketch!=='string'){
          if(d.sketches?.[sketchId])throw new Error(t('Object identity already exists'));
          upgradeSketchProfile(d,entry.sketch.profile);d.sketches??={};
          d.sketches[sketchId]={version:1,id:sketchId,name:entry.sketch.name??t('Sketch on face'),plane:checkFacePlane(entry.sketch.plane),profile:structuredClone(entry.sketch.profile)};
        }
        appendBodyOperation(d,id,{kind:'exact-feature',featureVersion:1,source:entry.source,...exactSettings({...entry.settings,sketchId})});
        if(entry.display)attachExactDisplay(d,id,entry.display);
        return [id];
      });
      return id;
    },
    /** A sheet (document version 63) made from points or curves, as a reference body in one Undo step. */
    addSurface(entry:{definition:SurfaceDefinition;id?:string;name?:string;color?:string;display?:ExactFeatureDisplay}):string{
      const id=entry.id??newId();
      commit('Add surface',d=>{
        if(Object.hasOwn(d.nodes,id))throw new Error(t('Object identity already exists'));
        upgradeModelFeatures(d,entry.definition.from==='network'?SURFACE_NETWORK_EXTEND_DOCUMENT_VERSION:entry.definition.from==='coons'?COONS_SURFACE_DOCUMENT_VERSION:SURFACE_DOCUMENT_VERSION);
        const definition=checkSurfaceDefinition(entry.definition as unknown as Record<string,unknown>,d);delete definition.distanceValue;
        const name=uniqueObjectName(entry.name?.trim()||t('Surface'),new Set(d.roots.map(key=>d.nodes[key].name)));
        d.nodes[id]={id,kind:'surface',surfaceVersion:1,...definition,name,color:entry.color??'#5fa8d3',reference:true,transform:identityTransform()} as SolidNode;
        d.roots.push(id);
        if(entry.display)attachExactDisplay(d,id,entry.display);
        return [id];
      });
      return id;
    },
    /** A body through closed sketches where they lie (loft-feature.ts, document version 94). */
    addLoft(inputs:LoftInputs,options:{id?:string;name?:string;display?:ExactFeatureDisplay}={}):string{
      const id=options.id??newId();
      commit('Loft sketches',d=>{
        if(Object.hasOwn(d.nodes,id))throw new Error(t('Object identity already exists'));
        const settled=loftInputs(withLoftBodies(d,inputs));upgradeModelFeatures(d,loftVersion(settled));
        d.nodes[id]={id,kind:'loft',loftVersion:1,...settled,name:uniqueObjectName(options.name?.trim()||t('Loft'),new Set(d.roots.map(key=>d.nodes[key].name))),color:'#eea52b',transform:identityTransform()};
        d.roots.push(id);
        if(options.display)attachExactDisplay(d,id,options.display);
        return [id];
      });
      return id;
    },
    /** Change a loft. `above`: what is made of it, computed again, in the same Undo step. */
    editLoft(id:string,inputs:LoftInputs,options:{name?:string;display?:ExactFeatureDisplay;above?:readonly {id:string;display:ExactFeatureDisplay}[]}={}){
      commit('Edit loft',d=>{
        const node=d.nodes[id];
        if(node?.kind!=='loft')throw new Error(t('Select a loft'));
        guardConstructionEdit(d,id);
        for(const key of [...LOFT_INPUT_KEYS,'display'] as const)delete (node as Partial<typeof node>)[key];
        const settled=loftInputs(withLoftBodies(d,inputs));upgradeModelFeatures(d,loftVersion(settled));Object.assign(node,settled);if(options.name?.trim())node.name=options.name.trim();
        if(options.display)attachExactDisplay(d,id,options.display);
        for(const other of options.above??[])attachExactDisplay(d,other.id,other.display);
      });
    },
    /** Change what a surface is made from. `above`: what is made of it, computed again, in the same Undo step. */
    editSurface(id:string,definition:SurfaceDefinition,display?:ExactFeatureDisplay,above:readonly {id:string;display:ExactFeatureDisplay}[]=[]){
      commit('Edit surface',d=>{
        const node=d.nodes[id];
        if(node?.kind!=='surface')throw new Error(t('Select a surface'));
        guardConstructionEdit(d,id);
        const checked=checkSurfaceDefinition(definition as unknown as Record<string,unknown>,d);delete checked.distanceValue;
        if(checked.from==='network')upgradeModelFeatures(d,SURFACE_NETWORK_EXTEND_DOCUMENT_VERSION);
        else if(checked.from==='coons')upgradeModelFeatures(d,COONS_SURFACE_DOCUMENT_VERSION);
        const {id:_id,name,color,transform,reference,provenance,physics}=node;
        d.nodes[id]={id,kind:'surface',surfaceVersion:1,...checked,name,color,transform,reference,...(provenance?{provenance}:{}),...(physics?{physics}:{})} as SolidNode;
        if(display)attachExactDisplay(d,id,display);
        for(const other of above)attachExactDisplay(d,other.id,other.display);
      });
    },
    /** Thicken, join or split with sheets (document version 63), in one Undo step. The bodies an entry uses (`source`, `others`)
     * leave the top level; the new ones take the place of the first. Two cuts may share their source and sheet (both sides). */
    addSurfaceFeatures(entries:readonly {source:string;others?:readonly string[];settings:ExactFeatureSettings;id?:string;display?:ExactFeatureDisplay}[]):string[]{
      if(!entries.length)throw new Error(t('Select a sheet'));
      const ids=entries.map(entry=>entry.id??newId()),op=entries[0].settings.operation;
      commit(op==='thicken'?'Thicken sheet':op==='join'?'Join sheets':op==='sheet-fillet'?'Fillet sheets':op==='trim'?'Trim sheet':op==='extend'?'Extend sheet':'Cut with a sheet',d=>{
        const used=[...new Set(entries.flatMap(entry=>[entry.source,...(entry.others??[])]))],names=new Set(d.roots.map(key=>d.nodes[key].name));
        for(const key of used){
          if(!d.roots.includes(key))throw new Error(t('Select top-level bodies'));
          if(d.joints?.some(j=>j.bodyA===key||j.bodyB===key))throw new Error(t('Detach this body’s joints before adding an exact feature'));
          if(d.tracers?.some(trace=>trace.bodyId===key))throw new Error(t('Remove this body’s motion tracers before adding an exact feature'));
          if(d.nodes[key].role==='hole')throw new Error(t('Hole cutters cannot be split; split the body they cut'));
        }
        upgradeModelFeatures(d,entries.some(entry=>needsSurfaceNetworkExtendVersion(entry.settings))?SURFACE_NETWORK_EXTEND_DOCUMENT_VERSION:entries.some(entry=>needsAdvancedSurfaceVersion(entry.settings))?SURFACE_ADVANCED_DOCUMENT_VERSION:SURFACE_DOCUMENT_VERSION);
        const at=d.roots.indexOf(entries[0].source),made:string[]=[];
        entries.forEach((entry,i)=>{
          const {operation}=entry.settings,source=d.nodes[entry.source],sheets=operation==='split'?(entry.others??[]):operation==='trim'?[entry.source]:[entry.source,...(entry.others??[])];
          if(!isSurfaceOperation(operation))throw new Error(t('Choose thicken, join or cut'));
          if(Object.hasOwn(d.nodes,ids[i]))throw new Error(t('Object identity already exists'));
          for(const key of sheets)if(isSheetNode(d,key)===false)throw new Error(t`${d.nodes[key].name} is a solid, not a sheet. Thicken, join and cut take sheets.`);
          if(operation==='split'&&(isSheetNode(d,entry.source)!==false||source.reference))throw new Error(isSheetNode(d,entry.source)?sheetMessage(source):t('Reference helpers cannot be combined into printable solids'));
          if(operation==='trim'){const cutter=entry.others?.[0]?d.nodes[entry.others[0]]:undefined;if(!cutter||isSheetNode(d,cutter.id)!==false||cutter.reference)throw new Error(cutter&&isSheetNode(d,cutter.id)?sheetMessage(cutter):t('Reference helpers cannot be combined into printable solids'));}
          const material=source.physics,name=uniqueObjectName(operation==='join'&&!entry.others?.length?t`${source.name}, closed`:operation==='split'?entry.settings.keep==='below'?t`${source.name} below the sheet`:t`${source.name} above the sheet`:exactOperationName(operation,source.name),names);names.add(name);
          d.nodes[ids[i]]={kind:'exact-feature',featureVersion:1,source:entry.source,...(entry.others?.length?{others:[...entry.others]}:{}),...exactSettings(entry.settings),id:ids[i],name,color:operation==='thicken'?'#8fa3b5':source.color,transform:identityTransform(),
            ...(operation==='join'||operation==='sheet-fillet'||operation==='trim'||operation==='extend'?{reference:true}:{}),...(material&&operation==='split'?{physics:structuredClone(material)}:{})} as SolidNode;
          if(entry.display)attachExactDisplay(d,ids[i],entry.display);
          made.push(ids[i]);
        });
        d.roots=d.roots.filter(key=>!used.includes(key));
        d.roots.splice(Math.min(at,d.roots.length),0,...made);
        return ids;
      });
      return ids;
    },
    /** Change an exact feature's settings. Without a new display the old mesh is dropped (stale). */
    /** `above`: features made on it, computed again for the new settings, in the same Undo step. `thickness`: of the plate a sheet is made of. */
    editExactFeature(id:string,settings:ExactFeatureSettings,display?:ExactFeatureDisplay,above:readonly {id:string;display:ExactFeatureDisplay}[]=[],thickness?:FeatureScalar,sketch?:SketchPatch){
      commit('Edit exact feature',d=>{
        const node=d.nodes[id];
        if(node?.kind!=='exact-feature')throw new Error(t('Select an exact feature'));
        // The sketch on a face it extrudes or cuts, in the same step (another face, another shape).
        if(sketch){
          if(!node.sketchId)throw new Error(t('Only an extrusion or cut on a face has a sketch'));
          if(sketch.plane!==undefined&&typeof sketch.plane!=='object')throw new Error(t('Choose another face; the sketch stays on a face.'));
          const was=d.sketches?.[node.sketchId];let patch:SketchPatch=sketch.plane?{...sketch,plane:checkFacePlane(sketch.plane)}:{...sketch};
          // Drawn again in the view as another kind of shape (a rectangle as an outline): the shape is replaced whole.
          if(patch.profile&&was&&patch.profile.kind!==was.profile.kind){upgradeSketchProfile(d,patch.profile);d.sketches![node.sketchId]={...was,profile:{...structuredClone(patch.profile),id:was.profile.id}};const {profile:_profile,...rest}=patch;patch=rest;}
          else if(patch.profile&&was)patch={...patch,profile:{...patch.profile,id:was.profile.id}};
          editSketch(d,node.sketchId,patch);
        }
        guardBodyOperationEdit(d,id,node.kind);
        upgradeModelFeatures(d,exactFeatureVersion(settings));
        const rest:Record<string,unknown>={...node};delete rest.display;for(const key of EXACT_FEATURE_SETTING_KEYS)delete rest[key];
        d.nodes[id]={...rest,...exactSettings(settings)} as unknown as SolidNode;
        if(thickness!==undefined){
          const plate=d.nodes[node.source];
          if(plate.kind!=='extrusion')throw new Error(t('Only a plate drawn as a sketch has a thickness to change here. Change the body the sheet was made of.'));
          d.nodes[plate.id]={...plate,distance:thickness};
        }
        if(display)attachExactDisplay(d,id,display);
        for(const other of above)attachExactDisplay(d,other.id,other.display);
      });
    },
    /** Take an exact feature out again: its source takes its place. `above`: the features made on it, computed again. */
    removeExactFeature(id:string,above:readonly {id:string;display:ExactFeatureDisplay}[]=[]){
      commit('Remove exact feature',d=>{
        if(d.nodes[id]?.kind!=='exact-feature')throw new Error(t('Select an exact feature'));
        guardBodyOperationEdit(d,id,'exact-feature');
        const root=d.roots.find(key=>reachesNode(d,key,id)),source=replaceFeatureBySource(d,id);
        for(const {id:key,display} of above)attachExactDisplay(d,key,display);
        return [root===undefined||root===id?source:root];
      });
    },
    /** Bodies read from a STEP file by the exact kernel, as `exact-body` nodes in one Undo step
     * (document version 45). Only inside `withKernel`: the B-rep and display are the kernel's. */
    /** With `groups` (a STEP file's product structure), the bodies are grouped as the file
     * assembles them: each group lists the indices of its entries and of its parent group. */
    addExactBodies(entries:readonly ExactBodyEntry[],label='Import STEP',groups:readonly ImportGroup[]=[]):string[]{
      if(!entries.length)throw new Error(t('The STEP file holds no solid to import.'));
      if(!activeKernel)throw new Error(t('Imported exact bodies can only be committed by the exact kernel.'));
      // A copy names an earlier entry that is a body of its own (linked instances, version 51).
      entries.forEach((entry,i)=>{if(entry.copyOf&&!(Number.isInteger(entry.copyOf.source)&&entry.copyOf.source>=0&&entry.copyOf.source<i&&!entries[entry.copyOf.source].copyOf))throw new Error(t('A repeated part must follow the body it repeats.'));});
      const ids=entries.map(entry=>entry.id??newId());
      commit(label,d=>{
        const required=entries.some(entry=>!entry.copyOf&&entry.body.freeform)?FREEFORM_DOCUMENT_VERSION:entries.some(entry=>entry.copyOf)?INSTANCE_DOCUMENT_VERSION:45;
        upgradeModelFeatures(d,required);
        if(entries.some(entry=>!entry.copyOf&&entry.looks?.length))upgradeModelFeatures(d,FACE_LOOKS_DOCUMENT_VERSION);
        const names=new Set(d.roots.map(key=>d.nodes[key].name));
        entries.forEach((entry,i)=>{
          if(Object.hasOwn(d.nodes,ids[i]))throw new Error(t('Object identity already exists'));
          const name=uniqueObjectName(entry.name.trim()||t('STEP body'),names);names.add(name);
          const color=entry.color&&/^#[0-9a-fA-F]{6}$/.test(entry.color)?entry.color:'#9aa7b4';
          if(entry.copyOf){
            const {position,rotation}=entry.copyOf.transform;
            d.nodes[ids[i]]={id:ids[i],kind:'instance',instanceVersion:1,source:ids[entry.copyOf.source],name,color,transform:{position:[...position] as Vec3,rotation:[...rotation] as Vec3,scale:[1,1,1]}} as SolidNode;
          }else d.nodes[ids[i]]={...exactBodyNode(entry.body),id:ids[i],name,color,...(entry.looks?.length?{looks:entry.looks.map(([face,color])=>({face:exactFaceName(ids[i],face),color}))}:{}),
            transform:{...identityTransform(),position:entry.position?[...entry.position] as Vec3:[0,0,0]}} as SolidNode;
          d.roots.push(ids[i]);
        });
        if(groups.length)addImportGroups(d,groups,ids);
        return ids;
      });
      return ids;
    },
    /** Replace an existing exact-body's B-rep, display and saved freeform cage in one Undo step (P12d slice 1). */
    updateExactBody(id:string,body:import('./exact-body.js').ExactBodyData,label='Edit freeform'){
      if(!activeKernel)throw new Error(t('Imported exact bodies can only be committed by the exact kernel.'));
      commit(label,d=>{
        const prev=d.nodes[id];
        if(prev?.kind!=='exact-body')throw new Error(t('Select an exact body'));
        if(body.freeform)upgradeModelFeatures(d,FREEFORM_DOCUMENT_VERSION);
        const {name,color,transform,reference,role,provenance,physics}=prev;
        d.nodes[id]={...exactBodyNode(body),id,name,color,transform,...(reference?{reference}:{}),...(role?{role}:{}),...(provenance?{provenance}:{}),...(physics?{physics}:{})} as SolidNode;
      });
    },
    /** Commit display meshes the exact kernel computed for the current model, in one Undo step. */
    /** With `edges`, the feature's edges as they are named now (it was chosen before document version 59). */
    setExactFeatureDisplays(displays:readonly {id:string;display:ExactFeatureDisplay;edges?:ExactEdgeReferences}[],/** Sketches whose face edges moved. */sketches?:ReadonlyMap<string,SketchProfile>,/** Face-path sketch frames updated after a body shape change. */faceFrames?:ReadonlyMap<string,SketchFaceFrame>){
      if(!displays.length&&!sketches?.size&&!faceFrames?.size)return;
      commit('Recompute exact features',d=>{
        for(const [id,profile] of sketches??[])if(d.sketches?.[id])d.sketches[id]={...d.sketches[id],profile:structuredClone(profile)};
        applyFaceFrames(d,faceFrames);
        if(sketches?.size||faceFrames?.size)refreshSweeps(d);
        for(const {id,edges} of displays)if(edges){const node=d.nodes[id];if(node?.kind!=='exact-feature')throw new Error(t('Select an exact feature'));d.nodes[id]={...node,edges:checkEdgeReferences(edges,true)} as SolidNode;}
        for(const {id,display} of displays)attachExactDisplay(d,id,display);
      });
    },
    fragment(ids:readonly string[]=selection){return selectionFragment(document,ids);},
    insert(fragment: CadDocument, offset: [number, number, number] = [0, 0, 0],options:{mergeParameters?:boolean;label?:string;keepSuppressed?:boolean;/** Top-level bodies this fragment takes the place of, in the same Undo step. */replace?:readonly string[]}={}) {
      const source = validateDocument(fragment);
      if(source.parametric&&!options.mergeParameters)throw new Error(t('Enable parameter namespace merging when inserting a parametric model'));
      const replace=options.replace??[];
      commit(options.label??'Add shape', d => {if(replace.length){if(replace.some(id=>!d.roots.includes(id)))throw new Error(t('Select a top-level body'));d.roots=d.roots.filter(id=>!replace.includes(id));if(d.joints)d.joints=pruneGearMeshes(d.joints.filter(j=>d.roots.includes(j.bodyA)&&d.roots.includes(j.bodyB)));pruneDocument(d);}return insertFragment(d,source,root=>{root.transform.position = root.transform.position.map((v, i) => v + offset[i]) as [number, number, number];},options.mergeParameters?offset:undefined,options.keepSuppressed);});
    },
    /** Records where bodies come from and under which licence (document version 56). Exports carry it. */
    recordLicence(ids:readonly string[],source:LicencedSource){
      if(!ids.length||ids.some(id=>!document.roots.includes(id)))throw new Error(t('Select top-level bodies, or name them'));
      commit('Record source and licence',d=>{
        assertProvenanceUpgrade(d);d.version=Math.max(DECLARED_LICENCE_DOCUMENT_VERSION,d.version) as CadDocument['version'];
        const content=new TextEncoder().encode(JSON.stringify(ids.map(id=>document.nodes[id])));
        const record=declaredRecord(source,{bytes:content,format:'crispcad-body'},'Recorded for the body as it was in CrispCAD at this time');
        d.provenance={version:1,records:[...(d.provenance?.records??[]).map(r=>structuredClone(r)),record]};
        for(const id of ids)d.nodes[id]={...d.nodes[id],provenance:[...(d.nodes[id].provenance??[]),record.id]} as SolidNode;
        return [...ids];
      });
    },
    /** Takes back licences the user recorded. Records from a library or an imported file stay. */
    clearRecordedLicence(ids:readonly string[]):number{
      const own=new Set((document.version>=5?document.provenance?.records??[]:[]).filter(r=>r.asset.licence.review==='declared'&&r.selectedFile.format==='crispcad-body').map(r=>r.id));
      const affected=ids.filter(id=>document.nodes[id]?.provenance?.some(ref=>own.has(ref)));
      if(affected.length)commit('Remove recorded licence',d=>{
        for(const id of affected){const {provenance,...node}=d.nodes[id],kept=provenance!.filter(ref=>!own.has(ref));d.nodes[id]={...node,...(kept.length?{provenance:kept}:{})} as SolidNode;}
        pruneModelProvenance(d);if(!d.provenance?.records.length)delete d.provenance;
        return [...ids];
      });
      return affected.length;
    },
    /** Standard parts (fasteners.ts) placed by world transforms, in one Undo step. Each fragment
     * root gets `transform` composed with its own. Returns the new root ids. */
    insertPlaced(entries:readonly {fragment:CadDocument;transform:Transform}[],label='Insert standard parts'):string[]{
      if(!entries.length)throw new Error(t('Nothing to insert'));
      const sources=entries.map(entry=>validateDocument(entry.fragment));
      if(sources.some(source=>source.parametric))throw new Error(t('Enable parameter namespace merging when inserting a parametric model'));
      let roots:string[]=[];
      commit(label,d=>{roots=sources.flatMap((source,i)=>insertFragment(d,source,root=>{root.transform=composeTransforms(entries[i].transform,root.transform);}));return roots;});
      return roots;
    },
    /** Standard holes (`hole` nodes, document version 47) in one Undo step. With `target`, the
     * holes cut that top-level body: they join it when it is already a solid/hole union, otherwise
     * the body and the holes become one. Returns the hole ids. */
    addStandardHoles(entries:readonly {hole:HoleFeature;transform:Transform;name?:string}[],target?:string,label='Add standard hole'):string[]{
      if(!entries.length)throw new Error(t('Nothing to insert'));
      const ids=entries.map(()=>newId());
      commit(label,d=>{
        upgradeModelFeatures(d,47);
        const names=new Set(Object.values(d.nodes).map(node=>node.name));
        entries.forEach((entry,i)=>{
          const name=uniqueObjectName(entry.name??t`${entry.hole.standard.thread} hole`,names);names.add(name);
          d.nodes[ids[i]]={...structuredClone(entry.hole),id:ids[i],name,color:'#7d8794',role:'hole',transform:structuredClone(entry.transform)} as SolidNode;
        });
        return cutWith(d,ids,target,names);
      });
      return ids;
    },
    add(shape: Primitive | Extract<SolidNode, { kind: 'mesh' }>, options: Partial<Pick<SolidNode, 'name' | 'color' | 'transform'>> = {}) {
      const id = newId();
      commit(`Add ${shape.kind}`, d => {
        d.nodes[id] = { ...structuredClone(shape), id, name: uniqueObjectName(options.name ?? `${shape.kind[0].toUpperCase()}${shape.kind.slice(1)}`,new Set(d.roots.map(id=>d.nodes[id].name))), color: options.color ?? '#eea52b', transform: structuredClone(options.transform ?? identityTransform()) } as SolidNode;
        d.roots.push(id); return [id];
      }); return id;
    },
    /** Colour and finish of whole bodies (document version 103). `finish: null`: like the body they were made from; `faces: null`: no face looks different any more. */
    dressBodies(look:{color?:string;finish?:Finish|null;faces?:null},ids:readonly string[]=selection){commit('Change finish',d=>{
      const chosen=[...new Set(ids)];if(!chosen.length||!chosen.every(id=>d.roots.includes(id)))throw new Error(t('Select a top-level body'));
      if(look.finish!=null&&!isFinish(look.finish))throw new Error(t`A finish is one of ${FINISHES.join(', ')}.`);if(look.finish!==undefined&&chosen.some(id=>d.nodes[id].reference))throw new Error(t('Reference helpers have no finish.'));
      if(look.finish)upgradeModelFeatures(d,FACE_LOOKS_DOCUMENT_VERSION);
      for(const id of chosen){
        if(look.faces===null){const faces=[...faceLooks(d,id).keys()];if(faces.length)paintFacesOf(d,id,faces,{color:null,finish:null});}
        const next={...d.nodes[id],...(look.color?{color:look.color.toLowerCase()}:{})};if(look.finish===null)delete next.finish;else if(look.finish)next.finish=look.finish;d.nodes[id]=next;
      }
    });},
    /** Colour or finish of single faces, by their stable names (document version 103). */
    paintFaces(id:string,faces:readonly string[],paint:FacePaint){commit('Paint faces',d=>{upgradeModelFeatures(d,FACE_LOOKS_DOCUMENT_VERSION);paintFacesOf(d,id,faces,paint);});},
    update(id: string, patch: Partial<SolidNode>) { commit('Edit object', d => {
      if (!d.nodes[id]) throw new Error(t('Object does not exist'));
      guardConstructionEdit(d,id);
      if(d.version>=5&&'provenance' in patch)throw new Error('Use attachProvenance to record sources');
      if('looks' in patch||'finish' in patch)throw new Error(t('Change how a body looks with paintFaces or dressBodies'));
      if('program' in patch)throw new Error(t('Use updateCode to edit a code program'));
      if('generator' in patch)throw new Error(t('Use shape regeneration to change generator inputs'));
      if(d.nodes[id].kind==='exact-body'&&['brep','display','measures','origin','bodyVersion'].some(key=>key in patch))throw new Error(t('An imported exact body keeps its B-rep; import the STEP file again to replace it'));
      if(d.nodes[id].kind==='surface'&&['display','surfaceVersion','reference',...SURFACE_DEFINITION_KEYS].some(key=>key in patch))throw new Error(t('A surface is a sheet: it stays a reference body. Change what it is made from with surface edit.'));
      if(d.nodes[id].kind==='loft'&&['display','loftVersion',...LOFT_INPUT_KEYS].some(key=>key in patch))throw new Error(t('Change a loft with Edit loft'));
      if(d.nodes[id].kind==='exact-feature'&&['display','source','others','featureVersion',...EXACT_FEATURE_SETTING_KEYS].some(key=>key in patch))throw new Error(t('Edit an exact feature with Edit exact feature, or recompute it with the exact kernel'));
      // Kind and identity cannot be changed by inspector edits.
      if ((patch.id && patch.id !== id) || (patch.kind && patch.kind !== d.nodes[id].kind)) throw new Error(t('Cannot change object identity or kind'));
      if(patch.physics?.massOverride!==undefined)upgradeModelFeatures(d,MASS_OVERRIDE_DOCUMENT_VERSION);
      if(patch.physics?.collisionMode!==undefined)upgradeModelFeatures(d,COLLISION_PROXY_DOCUMENT_VERSION);
      const next = constrainCubeEdit(d.nodes[id],{ ...d.nodes[id], ...structuredClone(patch) } as SolidNode);
      assertDrivenEdit(d,next); d.nodes[id] = next;
    }); },
    transform(updates: Array<{ id: string; transform: Transform }>) { commit('Transform selection', d => { for (const { id, transform } of updates) { if (!d.nodes[id]) throw new Error(t('Object does not exist'));guardConstructionEdit(d,id); const next={...d.nodes[id],transform:constrainCubeTransform(d.nodes[id],structuredClone(transform))};assertDrivenEdit(d,next);d.nodes[id]=next; } }); },
    setRole(role:'solid'|'hole',ids:readonly string[]=selection){commit('Change solid/hole role',d=>{const chosen=[...new Set(ids)];if(!chosen.length||!chosen.every(id=>d.roots.includes(id)))throw new Error(t('Select a top-level body'));if(chosen.some(id=>d.nodes[id].reference))throw new Error(t('Reference helpers cannot be hole cutters'));if(role==='hole'&&d.joints?.some(j=>chosen.includes(j.bodyA)||chosen.includes(j.bodyB)))throw new Error(t('Detach the selected bodies’ joints before changing them to holes'));d.version=Math.max(d.version,7) as CadDocument['version'];for(const id of chosen)d.nodes[id]={...d.nodes[id],role};pruneDocument(d);});},
    /** `keepTools`: the bodies after the first stay as they are (document version 101). The cut follows their shape, not their place. */
    combine(operation: 'union' | 'subtract' | 'intersect', ids: readonly string[] = selection,options:{keepTools?:boolean}={}) {
      const chosen = [...new Set(ids)]; const id = newId(),kept=options.keepTools?chosen.slice(1):[];
      if(kept.length&&operation==='union')throw new Error(t('Only cutting and intersecting can keep the tool'));
      commit(operation === 'subtract' ? 'Subtract (first selected is the base)' : operation, d => {
        if (chosen.length < 2 || !chosen.every(x => d.roots.includes(x))) throw new Error(t('Select at least two top-level bodies'));
        if (chosen.some(x => d.nodes[x].reference)) throw new Error(t('Reference helpers cannot be combined into printable solids'));
        const used=chosen.filter(x=>!kept.includes(x));const linked=used.find(x=>d.nodes[x].kind==='instance');if(linked)throw new Error(t`${d.nodes[linked].name} must stay a top-level body; unlink it before combining or changing it`);if (d.joints?.some(j => used.includes(j.bodyA) || used.includes(j.bodyB))) throw new Error(t('Detach the selected bodies’ joints before combining them'));
        const holes=operation==='union'?chosen.filter(id=>d.nodes[id].role==='hole'):[],solids=chosen.filter(id=>!holes.includes(id)),useHoleRoles=holes.length>0;
        const materialIds=solids.length?solids:chosen,first=materialIds[0];
        const material = d.nodes[first].physics ?? defaultPartPhysics();
        if(materialIds.some(x=>{if(kept.includes(x))return false;const p=d.nodes[x].physics??defaultPartPhysics();return p.densityKgM3!==material.densityKgM3||p.friction!==material.friction||p.restitution!==material.restitution||p.motion!==material.motion;}))throw new Error(t('Combined solids must share density, contact material and motion type. Keep different materials as separate bodies.'));
        d.nodes[id] = { id, kind: 'boolean', operation, inputs: chosen.map(x=>kept.includes(x)?keptTool(d,x):x),...(useHoleRoles?{useHoleRoles:true,...(!solids.length?{role:'hole' as const}:{})}:{}), name: operation[0].toUpperCase() + operation.slice(1), color: d.nodes[first].color, transform: identityTransform(), physics:{...material,intent:'rigid',parameters:undefined,sourcePreset:undefined,collisionHint:undefined,massOverride:undefined} };
        if(useHoleRoles)d.version=Math.max(d.version,7) as CadDocument['version'];
        const at = Math.min(...chosen.map(x => d.roots.indexOf(x)));
        d.roots = d.roots.filter(x => !used.includes(x)); d.roots.splice(Math.min(at,d.roots.length), 0, id); return [id];
      }); return id;
    },
    separate(id: string) { commit('Separate operands', d => {
      const node = d.nodes[id]; if (node?.kind !== 'boolean' || !d.roots.includes(id)) throw new Error(t('Select a top-level operation'));
      if(d.joints?.some(j=>j.bodyA===id||j.bodyB===id))throw new Error(t('Detach this body’s joints before separating its operands'));
      if (JSON.stringify(node.transform) !== JSON.stringify(identityTransform())) throw new Error(t('Reset the operation transform before separating its operands'));
      if(d.version>=5&&node.provenance)for(const child of node.inputs)d.nodes[child].provenance=[...new Set([...(d.nodes[child].provenance??[]),...node.provenance])];
      const back=node.inputs.filter(x=>d.nodes[x].kind!=='instance');d.roots.splice(d.roots.indexOf(id), 1, ...back);pruneDocument(d);pruneModelProvenance(d);if(d.parametric)d.parametric.bindings=d.parametric.bindings.filter(b=>b.nodeId!==id); return back;
    }); },
    duplicate(ids: readonly string[] = selection, offset?: { position?: Vec3; rotation?: Vec3; scale?: Vec3 }) { commit('Duplicate', d => {
      const roots = ids.filter(id => d.roots.includes(id)); if (!roots.length) throw new Error(t('Select a top-level body'));
      const dx=offset?.position?.[0]??10,dy=offset?.position?.[1]??0,dz=offset?.position?.[2]??0;
      const sourceBindings=d.parametric?.bindings.slice()??[];
      const copied: string[] = []; const copiedSketches=new Map<string,string>(); const allCopied = new Map<string,string>();
      for (const root of roots) {
        const map = new Map<string, string>();
        const copy = (id: string): string => {
          if (map.has(id)) return map.get(id)!;
          const next = newId(); map.set(id, next); const n = cloneNode(d.nodes[id]); n.id = next;
          if (n.kind === 'boolean') n.inputs = n.inputs.map(copy);
          if(n.kind==='mirror'||n.kind==='split'||n.kind==='rib'||n.kind==='pattern'||n.kind==='exact-feature')n.source=copy(n.source);
          if(n.kind==='exact-feature')Object.assign(n,mapExactFeatureIds(n,key=>map.get(key)));
          // A sketch on a face goes with the feature that uses it, on the copy's face.
          if(n.kind==='exact-feature'&&n.sketchId&&d.sketches?.[n.sketchId]){const sketch=structuredClone(d.sketches[n.sketchId]);sketch.id=newId();sketch.profile.id=newId();delete sketch.artworkSourceId;delete sketch.artworkProfile;if(typeof sketch.plane==='object'&&'face' in sketch.plane)sketch.plane={...sketch.plane,face:mapFaceNameIds(sketch.plane.face,key=>map.get(key))};if(sketch.profile.kind==='drawing')mapMakerFaces(sketch.profile,key=>map.get(key));d.sketches[sketch.id]=sketch;n.sketchId=sketch.id;}
          const copySketch=(old:string)=>{let sketchId=copiedSketches.get(old);if(!sketchId){sketchId=newId();copiedSketches.set(old,sketchId);const sketch=structuredClone(d.sketches![old]);sketch.id=sketchId;sketch.profile.id=newId();delete sketch.artworkSourceId;delete sketch.artworkProfile;d.sketches![sketchId]=sketch;}return sketchId;};
          if(isSketchFeature(n)||n.kind==='rib')n.sketchId=copySketch(n.sketchId);
          if(n.kind==='loft')mapLoftSketches(n,copySketch);
          if(n.kind==='code'&&n.sweep)n.sweep=mapSweepSketches(n.sweep,copySketch);
          if(n.kind==='pattern')n.pattern=mapPatternSketch(n.pattern,copySketch);
          d.nodes[next] = n; return next;
        };
        const id = copy(root);followCopiedLoftBodies(d,map);mapLookIds(d,map.values(),key=>map.get(key));const n = d.nodes[id]; n.name=uniqueObjectName(n.name.replace(/(?: copy| Kopie)(?: \d+)?$/,'')+t(' copy'),new Set(d.roots.map(id=>d.nodes[id].name)));
        n.transform.position[0] += dx; n.transform.position[1] += dy; n.transform.position[2] += dz;
        if(offset?.rotation){n.transform.rotation[0]+=offset.rotation[0];n.transform.rotation[1]+=offset.rotation[1];n.transform.rotation[2]+=offset.rotation[2];}
        if(offset?.scale){n.transform.scale[0]*=offset.scale[0];n.transform.scale[1]*=offset.scale[1];n.transform.scale[2]*=offset.scale[2];}
        d.roots.push(id); copied.push(id); for(const [old,next] of map)allCopied.set(old,next);
        if(d.parametric)d.parametric.bindings.push(...sourceBindings.filter(b=>map.has(b.nodeId)).map(b=>({...b,nodeId:map.get(b.nodeId)!,expression:b.nodeId===root&&b.property==='positionX'&&dx!==0?offsetPositionExpression(b.expression,d.parametric!,dx):b.expression})));
      }
      // A feature on a feature names the inner one's faces by id: its mesh stays valid, its key changes.
      copyFollowedBodies(d,d,allCopied,[...allCopied.values()].flatMap(id=>nodeSketchIds(d.nodes[id])));
      carryExactFeatureKeys(d,d,allCopied);
      if(d.version>=8&&d.tracers){const sourceTraces=d.tracers.slice();d.tracers.push(...sourceTraces.filter(trace=>allCopied.has(trace.bodyId)).map(trace=>({...structuredClone(trace),id:newId(),bodyId:allCopied.get(trace.bodyId)!})));}
      if(d.joints)d.joints.push(...copyAssemblyJoints(d.joints.filter(j=>roots.includes(j.bodyA)&&roots.includes(j.bodyB)),allCopied,d.joints));
      return copied;
    }); },
    remove(ids: readonly string[] = selection,title='Delete') { commit(title, d => {
      if (!ids.some(id => d.roots.includes(id))) throw new Error(t('Select a top-level body'));
      d.roots = d.roots.filter(id => !ids.includes(id)); if(d.joints)d.joints=pruneGearMeshes(d.joints.filter(j=>d.roots.includes(j.bodyA)&&d.roots.includes(j.bodyB)));const bodies=d.nodes;d.nodes={...bodies};pruneDocument(d);
      for(const node of Object.values(d.nodes))if(node.kind==='loft'){const gone=loftBodies(node).find(body=>!d.nodes[body]);if(gone)throw new Error(t`${node.name} starts at a face of ${bodies[gone].name}. Delete it as well, or take that sketch out of it first.`);}
      return [];
    }); },
    setInitialVelocity(bodyId:string,linear:Vec3,angular:Vec3){commit('Set initial velocity',d=>{upgradeSimulation(d);if(!d.roots.includes(bodyId))throw new Error(t('Select a top-level body'));d.nodes[bodyId].physics={...(d.nodes[bodyId].physics??defaultPartPhysics()),initialVelocityMmS:[...linear],initialAngularVelocityDps:[...angular]};});},
    setSimulation(settings:SimulationSettings){commit('Configure simulation',d=>{upgradeSimulation(d);if(settings.ignoreJointedCollisions!==undefined||settings.collisionExclusions!==undefined)upgradeModelFeatures(d,COLLISION_PROXY_DOCUMENT_VERSION);d.simulation=structuredClone(settings);});},
    applyPhysicsMaterial(materialId:string,ids:readonly string[]=selection){commit('Change physics material',d=>{if(!ids.length)throw new Error(t('Select a top-level body'));for(const id of ids){if(!d.roots.includes(id)||d.nodes[id].reference||d.nodes[id].role==='hole')throw new Error(t('Select a top-level body'));d.nodes[id].physics=materialPhysics(d.nodes[id].physics??defaultPartPhysics(),materialId);}});},
    /** Set or clear explicit mass, centre-of-mass or inertia overrides (document version 78). */
    setMassOverride(bodyId:string,override:PartMassOverride|undefined){commit(override?'Set mass override':'Clear mass override',d=>{
      if(!d.roots.includes(bodyId)||d.nodes[bodyId].reference||d.nodes[bodyId].role==='hole')throw new Error(t('Select a top-level body'));
      const current=d.nodes[bodyId].physics??defaultPartPhysics();
      if(override===undefined){
        const next={...current};delete next.massOverride;
        d.nodes[bodyId].physics=next;
        return;
      }
      upgradeModelFeatures(d,MASS_OVERRIDE_DOCUMENT_VERSION);
      const clean:PartMassOverride={};
      if(override.massKg!==undefined)clean.massKg=override.massKg;
      if(override.centerOfMassMm!==undefined)clean.centerOfMassMm=[...override.centerOfMassMm];
      if(override.inertiaKgMm2!==undefined)clean.inertiaKgMm2=[...override.inertiaKgMm2];
      d.nodes[bodyId].physics={...current,massOverride:clean};
    });},
    addJoint(kind:CadJoint['kind'],bodyA:string,bodyB:string,anchor:Vec3,axis:Vec3,options:{limits?:[number,number];coneAngle?:number}={}){let id='';commit('Add connector',d=>{upgradeSimulation(d);const joint=jointAtWorldFrame(d,kind,bodyA,bodyB,anchor,axis,options);if(['hinge','slider'].includes(kind))joint.control={port:allocateMotorPort(d.joints??[])};id=joint.id;(d.joints??=[]).push(joint);});return id;},
    moveJoint(id:string,anchor:Vec3,axis:Vec3){commit('Move connector',d=>{const joint=d.joints?.find(j=>j.id===id);if(!joint)throw new Error(t('Unknown connector'));const next=jointAtWorldFrame(d,joint.kind,joint.bodyA,joint.bodyB,anchor,axis);for(const key of ['anchorA','anchorB','axisA','axisB'] as const)joint[key]=next[key];});},
    updateJoint(id:string,patch:Partial<Pick<CadJoint,'limits'|'coneAngle'|'collideConnected'|'spring'|'drive'>>){commit('Edit connector',d=>{const joint=d.joints?.find(j=>j.id===id);if(!joint)throw new Error(t('Unknown connector'));if(patch.spring!==undefined||patch.drive!==undefined)upgradeModelFeatures(d,JOINT_DRIVE_DOCUMENT_VERSION);Object.assign(joint,structuredClone(patch));if('spring' in patch&&patch.spring===undefined)delete joint.spring;if('drive' in patch&&patch.drive===undefined)delete joint.drive;});},
    /** Printer profiles (document version 69): one Undo step each. The active one sizes every script parameter that names a fit. */
    editPrinters(label:PrinterEditLabel,edit:(settings:PrinterSettings)=>void,above:readonly {id:string;display:ExactFeatureDisplay}[]=[]){editPrinters(label,edit,above);},
    addPrinterProfile(profile:Omit<PrinterProfile,'id'>&{id?:string},use=true):string{
      const id=profile.id??newId();
      editPrinters('Add printer profile',settings=>{if(settings.profiles.some(p=>p.id===id))throw new Error(t('That printer profile exists already'));settings.profiles.push(structuredClone({...profile,id}));if(use)settings.active=id;});
      return id;
    },
    /** Requirements kept in the model (document version 64): one Undo step each; returns the new one's id. */
    addRequirement(requirement:Omit<Requirement,'id'>&{id?:string}):string{
      const id=requirement.id??newId();
      commit('Add requirement',d=>{upgradeModelFeatures(d,requirement.face!==undefined||requirement.direction!==undefined?REQUIREMENT_DETAILS_DOCUMENT_VERSION:REQUIREMENTS_DOCUMENT_VERSION);d.requirements=[...(d.requirements??[]),structuredClone({...requirement,id})];});
      return id;
    },
    updateRequirement(id:string,patch:Partial<Omit<Requirement,'id'|'kind'>>){commit('Edit requirement',d=>{
      const list=d.requirements??[],index=list.findIndex(r=>r.id===id);if(index<0)throw new Error(t('No such requirement'));
      const next={...list[index],...structuredClone(patch)} as Requirement;for(const key of Object.keys(next) as (keyof Requirement)[])if(next[key]===undefined)delete next[key];
      if(next.face!==undefined||next.direction!==undefined)upgradeModelFeatures(d,REQUIREMENT_DETAILS_DOCUMENT_VERSION);
      d.requirements=list.map((r,i)=>i===index?next:r);
    });},
    /** Building instructions (document version 66): the whole block replaced in one Undo step; undefined removes it. */
    setInstructions(next:BuildInstructions|undefined,label:'Edit building steps'='Edit building steps'){commit(label,d=>{
      if(!next){delete d.instructions;return;}
      upgradeModelFeatures(d,next.steps.some(s=>s.view!==undefined)?INSTRUCTIONS_VIEW_DOCUMENT_VERSION:INSTRUCTIONS_DOCUMENT_VERSION);d.instructions=structuredClone(next);checkInstructions(d);
    });},
    removeRequirement(id:string){commit('Remove requirement',d=>{
      const list=d.requirements??[];if(!list.some(r=>r.id===id))throw new Error(t('No such requirement'));
      const rest=list.filter(r=>r.id!==id);if(rest.length)d.requirements=rest;else delete d.requirements;
    });},
    removeJoint(id:string){commit('Remove connector',d=>{if(d.joints)d.joints=pruneGearMeshes(d.joints.filter(j=>j.id!==id));});},
    /** Couple two hinges as meshing gears: ω(second) = ratio · ω(first), relative to each hinge frame. */
    meshGears(first:string,second:string,ratio:number){commit('Mesh gears',d=>{const a=d.joints?.find(j=>j.id===first),b=d.joints?.find(j=>j.id===second);if(a?.kind!=='hinge'||b?.kind!=='hinge'||a===b)throw new Error(t('Choose two different hinge connectors'));if(!Number.isFinite(ratio)||Math.abs(ratio)<1e-3||Math.abs(ratio)>1e3)throw new Error(t('Gear ratio must be between 0.001 and 1000 in magnitude'));upgradeSimulation(d);delete b.gearMesh;a.gearMesh={joint:b.id,ratio};});},
    unmeshGears(id:string){commit('Unmesh gears',d=>{const joint=d.joints?.find(j=>j.id===id);if(!joint?.gearMesh)throw new Error(t('This connector has no gear mesh'));delete joint.gearMesh;});},
    addTracer(bodyId:string,point:Vec3,color='#ef8354'){let id='';commit('Add motion tracer',d=>{upgradeSimulation(d);id=newId();(d.tracers??=[]).push({id,bodyId,point:[...point],color});});return id;},
    removeTracer(id:string){commit('Remove motion tracer',d=>{if(d.version>=8)d.tracers=d.tracers?.filter(trace=>trace.id!==id);});},
    setMotorPort(jointId:string,port:string|null){commit('Configure motor port',d=>{const joint=d.joints?.find(j=>j.id===jointId);if(!joint||!['hinge','slider'].includes(joint.kind))throw new Error(t('Unknown hinge joint'));if(port===null)delete joint.control;else joint.control={port};});},
    detachJoints(ids: readonly string[] = selection) { commit('Detach joints',d=>{if(d.joints)d.joints=pruneGearMeshes(d.joints.filter(j=>!ids.includes(j.bodyA)&&!ids.includes(j.bodyB)));}); },
    undo() { const prev = undo.pop(); if (!prev) return; const undone=label;redo.push(snapshot()); ({ document, selection, label } = prev); revision++;emitCommand({version:1,kind:'undo'},`Undo: ${undone}`); emit(); },
    redo() { const next = redo.pop(); if (!next) return; undo.push(snapshot()); ({ document, selection, label } = next); revision++;emitCommand({version:1,kind:'redo'},`Redo: ${label}`); emit(); },
    /** Takes another state of this project (from a connected agent) as one Undo step. */
    replaceDocument(next:CadDocument,label:string){
      const target=validateDocument(next);if(target.id!==document.id)throw new Error(t('The change belongs to another project.'));
      commit(label,d=>{const draft=d as unknown as Record<string,unknown>;for(const key of Object.keys(draft))delete draft[key];Object.assign(draft,structuredClone(target));return selection.filter(id=>target.roots.includes(id));});
    },
    load(next: CadDocument | string) {
      const validated = freezeDocument(typeof next === 'string' ? parseDocument(next) : validateDocument(next));
      document = validated;liveModelSource=false; selection = []; undo.length = 0; redo.length = 0; label = 'Opened'; revision++; emit();
    },
    serialize() { return serializeDocument(document); },
    dispose() { disposed=true; listeners.clear();commandListeners.clear(); undo.length = 0; redo.length = 0; },
  };
  return session;
}
export type CadSession = ReturnType<typeof createCadSession>;

