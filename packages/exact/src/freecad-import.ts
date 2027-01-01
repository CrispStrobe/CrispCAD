// SPDX-License-Identifier: BSD-3-Clause
// FreeCAD documents (.FCStd) as CrispCAD bodies. The clean-room reader (packages/geometry/src/freecad/)
// decides what becomes what; here the exact kernel reads the stored shapes (OpenCASCADE .brep, through
// the kernel's importBrepBodies) and every PartDesign step CrispCAD can replay (pads and pockets of
// sketches of lines and arcs, fillets and chamfers) is rebuilt as a CrispCAD feature and kept only
// when it matches the shape FreeCAD stored for that step (volume, box and the volume of the
// difference both ways). Otherwise the stored shape is used from that step on, and the report says
// so, step by step. Nothing is imported in part without being named.
//
// Original CrispCAD code under BSD-3-Clause (2026-12-15); FreeCAD (LGPL) source was not read. See
// docs/FREECAD-IMPORT.md.
import {LATEST_DOCUMENT_VERSION,MAX_EXACT_FEATURE_FACES,MAX_EXACT_OPEN_FACES,MAX_FACE_LOOKS,MAX_INSTANCES,MAX_STEP_IMPORT_BODIES,bodyAlone,edgeReferenceAt,eulerFromMatrix,exactFaceName,identityTransform,isExactFaceName,newId,sha256HexSync,t} from '@brickwright/cad-core';
import type {CadDocument,ExactFaceChoice,ExactFeature,ExactNeutralPlane,ExactProgress,FaceLook,FreecadStepOutcome,FeatureScalar,PlanarSketch,SolidNode,Transform,Vec3} from '@brickwright/cad-core';
import {FREECAD_LIMITS_DESKTOP,FreecadError,BrepFormatError,IDENTITY_PLACEMENT,composePlacements,invertPlacement,planFreecadImport,readBrepTopology,readFreecadDocument,rotateVector,sketchIslands} from '@brickwright/cad-geometry';
import type {BrepEdge,BrepTopology,FreecadBody,FreecadLimits,FreecadPlacement,FreecadPrimitive,FreecadScalar,FreecadStep,FreecadTool,SketchLoop} from '@brickwright/cad-geometry';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactSolid,ExactTopology} from '@crispcad/exact-kernel';
import {readStoredBody,storedBody} from './step-import.js';
import {bodyAndFaceColours,coloursByPlace} from './step-colours.js';
import {compareSolids,isFatal} from './solid-compare.js';

const HEALED_STEP_REL=1e-5,HEALED_STEP_BOX_MM=1e-4;
const relDiff=(a:number,b:number)=>Math.abs(a-b)/Math.max(Math.abs(b),1e-12);
/**
 * Whether a stored body reads back from its STEP as it was measured (exact work on it needs that).
 * Some healed FreeCAD `.brep` shapes (e.g. faces of revolution with seams, like `PartDesignExample`'s
 * `Pozidriv-Bit`) shift by ~1e-7..1e-6 on the first `.brep -> STEP` normalization while reading back
 * identically (0 drift) from the resulting STEP thereafter. When the STEP round-trip is a single valid
 * solid agreeing with the `.brep` within 1e-5 volume/area and 1e-4 mm box, adopt the stabilized STEP
 * measures so the body stays an editable exact B-rep; otherwise return null (mesh-only fallback).
 */
function stabilizeStoredBody(k:ExactKernel,data:ReturnType<typeof storedBody>,name:string):ReturnType<typeof storedBody>|null{
 try{k.scope(()=>readStoredBody(k,data,name));return data;}
 catch(error){
  if(!(error instanceof ExactKernelError&&error.code==='kernel-failure'&&!isFatal(error)))throw error;
 }
 try{
  return k.scope(()=>{
   const read=k.importStepBodies(data.brep.text,{maxBodies:1});
   if(read.bodies.length!==1)return null;
   const solid=read.bodies[0].solid;
   if(!k.isValid(solid))return null;
   const volume=k.volume(solid),area=k.area(solid),box=k.bbox(solid),m=data.measures;
   if(!(volume>0)||relDiff(volume,m.volume)>HEALED_STEP_REL||relDiff(area,m.area)>HEALED_STEP_REL
     ||[0,1,2].some(i=>Math.abs(box.min[i]-m.min[i])>HEALED_STEP_BOX_MM||Math.abs(box.max[i]-m.max[i])>HEALED_STEP_BOX_MM))return null;
   const stabilized:ReturnType<typeof storedBody>={...data,measures:{volume,area,min:[box.min[0],box.min[1],box.min[2]],max:[box.max[0],box.max[1],box.max[2]]}};
   readStoredBody(k,stabilized,name);
   return stabilized;
  });
 }catch(error){
  if(error instanceof ExactKernelError&&!isFatal(error))return null;
  throw error;
 }
}

/** What a .brep file holds, as the kernel (0.1.16 and later) reads it. */
interface BrepRead {bodies:{solid:ExactSolid}[];sheets:number;notes:string[]}
type BrepKernel=ExactKernel&{importBrepBodies?:(data:string|Uint8Array,options?:{maxBodies?:number})=>BrepRead};

export type FreecadStepReport=FreecadStepOutcome;
export interface FreecadImport {
 /** The bodies, sketches, parameters and groups, to insert as one step. */
 readonly fragment:CadDocument;
 /** Translated lines: bodies, steps, parameters, what was left out. */
 readonly report:string[];
 readonly steps:readonly FreecadStepReport[];
 readonly bodies:number;
 /** Exact features whose display mesh is still to be computed (ids in the fragment). */
 readonly features:readonly string[];
}
export interface FreecadImportHooks {
 /** The exact solid of a node of `doc` (faces named for edge references when `named`). */
 lower(doc:CadDocument,id:string,named:boolean):ExactSolid;
}

const DEFAULT_COLOR='#ccccd0';

const matrixOf=(q:readonly number[])=>{
 const [x,y,z,w]=q;
 return [1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w),2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w),2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)] as Parameters<typeof eulerFromMatrix>[0];
};
const transformOf=(p:FreecadPlacement):Transform=>({position:[...p.position] as Vec3,rotation:eulerFromMatrix(matrixOf(p.rotation)),scale:[1,1,1]});
const fmt=(v:number)=>String(Number(v.toPrecision(6))+0);
const cleanName=(name:string)=>name.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,120)||'FreeCAD body';

/** The solids of a stored shape. Throws ExactKernelError with a reason. */
function readShape(k:BrepKernel,data:Uint8Array):BrepRead{
 if(typeof k.importBrepBodies!=='function')throw new ExactKernelError('unsupported',t('This exact kernel cannot read FreeCAD shapes (.brep); it needs @crispcad/exact-kernel 0.1.16 or later.'));
 if(!data.byteLength)return {bodies:[],sheets:0,notes:[]};
 return k.importBrepBodies(data,{maxBodies:MAX_STEP_IMPORT_BODIES});
}

/** A length of a feature, linear in the feature's lengths: `c + Σ f·L`. */
interface Linear {constant:number;terms:{factor:number;scalar:FreecadScalar}[]}
const lin=(constant:number,...terms:[number,FreecadScalar][]):Linear=>({constant,terms:terms.filter(([f])=>f!==0).map(([factor,scalar])=>({factor,scalar}))});
const linValue=(l:Linear)=>l.constant+l.terms.reduce((s,{factor,scalar})=>s+factor*scalar.value,0);
const linBound=(l:Linear)=>l.terms.some(term=>term.scalar.expression!==undefined);
/** As a parameter expression (mm), or undefined when no term is bound to a parameter. */
function linExpression(l:Linear):string|undefined{
 if(!linBound(l))return undefined;
 const parts=l.terms.map(({factor,scalar})=>{const e=scalar.expression??`${fmt(scalar.value)} mm`,grouped=/^[A-Za-z_][A-Za-z0-9_]*$/.test(e)?e:`(${e})`;return factor===1?grouped:`${fmt(factor)} * ${grouped}`;});
 if(Math.abs(l.constant)>1e-12)parts.push(`${fmt(l.constant)} mm`);
 return parts.join(' + ').replace(/\+ -/g,'- ');
}
const linSub=(a:Linear,b:Linear):Linear=>({constant:a.constant-b.constant,terms:[...a.terms,...b.terms.map(t=>({factor:-t.factor,scalar:t.scalar}))]});

/** The extents a pad or pocket may have, along its sketch's normal, most likely first. FreeCAD's
 * settings differ between versions (Midplane, Type, SideType), so the step keeps the first that
 * matches the stored shape. */
function extents(step:Extract<FreecadStep,{kind:'pad'|'pocket'}>,through:number):{from:Linear;to:Linear;label:string}[]{
 const L=step.length,L2=step.length2,pocket=step.kind==='pocket';
 const out:{from:Linear;to:Linear;label:string}[]=[];
 const add=(from:Linear,to:Linear,label:string)=>{if(linValue(to)-linValue(from)>1e-9&&!out.some(o=>Math.abs(linValue(o.from)-linValue(from))<1e-9&&Math.abs(linValue(o.to)-linValue(to))<1e-9))out.push({from,to,label});};
 const sign=(pocket?-1:1)*(step.reversed?-1:1);
 const type=step.type.toLowerCase();
 const throughAll=type==='1'&&pocket||/through/.test(type);
 const twoLengths=type==='4'||/two/.test(type);
 if(throughAll){
  if(step.midplane)add(lin(-through),lin(through),t('through all, both ways'));
  add(sign>0?lin(0):lin(-through),sign>0?lin(through):lin(0),t('through all'));
  add(lin(-through),lin(through),t('through all, both ways'));
  return out;
 }
 if(!(type==='0'||type==='length'||twoLengths))return out;
 const one=(s:number)=>s>0?{from:lin(0),to:lin(0,[1,L])}:{from:lin(0,[-1,L]),to:lin(0)};
 const symmetric={from:lin(0,[-0.5,L]),to:lin(0,[0.5,L])};
 if(twoLengths){
  add(sign>0?lin(0,[-1,L2]):lin(0,[-1,L]),sign>0?lin(0,[1,L]):lin(0,[1,L2]),t('two lengths'));
 }
 if(step.midplane)add(symmetric.from,symmetric.to,t('symmetric'));
 const first=one(sign);add(first.from,first.to,t('one way'));
 add(symmetric.from,symmetric.to,t('symmetric'));
 const other=one(-sign);add(other.from,other.to,t('the other way'));
 return out.slice(0,4);
}

/** The sketch loops as a CrispCAD profile: one outline or circle, or a region (one outside boundary
 * and holes in it; a sketch of separate islands is refused by the region's own check). */
function sketchProfile(loops:readonly SketchLoop[]):PlanarSketch['profile']{
 const loop=(l:SketchLoop)=>l.kind==='circle'
  ?{kind:'circle' as const,id:newId(),center:[l.center[0],l.center[1]] as [number,number],radius:l.radius,segments:64}
  :{kind:'outline' as const,id:newId(),points:l.points.map(p=>[p[0],p[1]] as [number,number]),bulges:[...l.bulges]};
 if(loops.length===1)return loop(loops[0]) as PlanarSketch['profile'];
 return {kind:'region',id:newId(),loops:loops.map(loop)} as PlanarSketch['profile'];
}

/** FreeCAD's edge (from the stored shape it names it on) on the replayed solid, or why not. */
function matchEdge(topology:ExactTopology,edge:BrepEdge,span:number):number|string{
 const tolerance=1e-5*span+1e-6;
 const near=(p:readonly number[],q:readonly number[])=>Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2])<=tolerance;
 const toPolyline=(p:readonly number[],points:readonly (readonly number[])[])=>{
  let best=Infinity;
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],l2=d[0]*d[0]+d[1]*d[1]+d[2]*d[2];
   const u=l2?Math.max(0,Math.min(1,((p[0]-a[0])*d[0]+(p[1]-a[1])*d[1]+(p[2]-a[2])*d[2])/l2)):0;
   best=Math.min(best,Math.hypot(a[0]+u*d[0]-p[0],a[1]+u*d[1]-p[1],a[2]+u*d[2]-p[2]));
  }
  return best;
 };
 const found:number[]=[];
 topology.edges.forEach((candidate,i)=>{
  const pts=candidate.points;if(!pts.length)return;
  const a=pts[0],b=pts[pts.length-1];
  if(!(near(a,edge.start)&&near(b,edge.end)||near(a,edge.end)&&near(b,edge.start)))return;
  if(edge.middle&&toPolyline(edge.middle,pts)>Math.max(tolerance,0.02*candidate.length))return;
  found.push(i);
 });
 if(found.length===1)return found[0];
 return found.length?t`more than one edge of the replayed body lies where ${'Edge'+edge.index} is`:t`${'Edge'+edge.index} has no counterpart on the replayed body`;
}

interface Replay {
 nodes:Record<string,SolidNode>;
 sketches:Record<string,PlanarSketch>;
 bindings:{nodeId:string;property:'positionX'|'positionY'|'positionZ';expression:string}[];
 features:string[];
 /** The node of the body's current state. */
 current?:string;
 /** Unbound expressions met: FreeCAD expressions kept as values. */
 unbound:string[];
 /** The end faces of replayed extrusions whose place depends on parameters: the feature (FreeCAD name), the
  * face's normal, its coordinate along it now, and that coordinate as a parameter expression (mm). A sketch
  * attached to such a face moves with it. */
 ends?:{feature:string;normal:Vec3;value:number;expression:string}[];
 /** Replayed steps whose sketch is attached to a non-origin support (side face or datum plane) that stays
  * at FreeCAD's computed place. */
 fixedAttachments?:{feature:string;attachedTo:string}[];
}

export interface FreecadImportOptions {limits?:FreecadLimits;progress?:(progress:ExactProgress)=>void}

/**
 * Read a FreeCAD file and build its bodies. Call inside `k.scope`. Refuses (ExactKernelError) a file the
 * reader refuses and a file with nothing to import; a body whose shape the kernel cannot read is left
 * out and named in the report.
 */
export function importFreecadFile(k:ExactKernel,bytes:Uint8Array,file:string,hooks:FreecadImportHooks,options:FreecadImportOptions={}):FreecadImport{
 const kernel=k as BrepKernel;
 let doc:ReturnType<typeof readFreecadDocument>;
 options.progress?.({phase:'read',done:0,total:1});
 try{doc=readFreecadDocument(bytes,options.limits??FREECAD_LIMITS_DESKTOP);}
 catch(error){if(error instanceof FreecadError)throw new ExactKernelError('invalid-input',error.message,{cause:error});throw error;}
 const plan=planFreecadImport(doc);
 const sha256=sha256HexSync(bytes);
 const fragment:CadDocument={format:'brickwright-cad',version:LATEST_DOCUMENT_VERSION as CadDocument['version'],units:'mm',id:newId(),title:file.replace(/\.fcstd$/i,''),nodes:{},roots:[]};
 const report:string[]=[],stepReports:FreecadStepReport[]=[],features:string[]=[],leftOut=[...plan.leftOut];
 const suppressed:string[]=[],groupMembers=new Map<string,string[]>(),meshOnly:string[]=[];
 const bodyTargets=new Map<string,{rootId:string;color:string;ownPlacement:FreecadPlacement;localBase:FreecadPlacement}>();
 const shapes=new Map<string,BrepRead>();
 const shape=(name:string|undefined):BrepRead|string=>{
  if(!name)return t('the file holds no shape for it');
  const cached=shapes.get(name);if(cached)return cached;
  const data=doc.file(name);
  if(!data)return t`the file lacks its shape ${name}`;
  try{const read=readShape(kernel,data);shapes.set(name,read);return read;}
  // A shape the kernel cannot read leaves that object out (named); only a broken kernel ends the import.
  catch(error){if(isFatal(error)||!(error instanceof ExactKernelError))throw error;return error.message.replace(/^The \.brep file/,t('its stored shape'));}
 };
 // Parameters first: replayed steps refer to them.
 if(plan.parameters.length){
  fragment.parametric={version:1,parameters:Object.fromEntries(plan.parameters.map(p=>[p.name,{expression:p.unit==='scalar'?fmt(p.value):`${fmt(p.value)} ${p.unit}`,unit:p.unit}])),bindings:[]};
 }
 const total=plan.bodies.length;
 plan.bodies.forEach((body,bodyIndex)=>{
  options.progress?.({phase:'body',done:bodyIndex,total});
  const name=cleanName(body.name),color=body.color??DEFAULT_COLOR;
  const rootTransform=transformOf(composePlacements(body.placement,body.bodyPlacement));
  let roots:string[]=[];
  let localBase:FreecadPlacement=IDENTITY_PLACEMENT;
  const replay=body.steps?.length?replayBody(kernel,body,name,color,hooks,shape,name=>doc.file(name),stepReports,fragment):undefined;
  if(replay?.current){
   Object.assign(fragment.nodes,replay.nodes);
   fragment.sketches={...(fragment.sketches??{}),...replay.sketches};
   if(replay.bindings.length){fragment.parametric??={version:1,parameters:{},bindings:[]};fragment.parametric.bindings.push(...replay.bindings);}
   features.push(...replay.features);
   const root=fragment.nodes[replay.current];
   fragment.nodes[replay.current]={...root,name,color,transform:rootTransform} as SolidNode;
   roots=[replay.current];
   if(replay.unbound.length)report.push(t`${name}: these FreeCAD expressions could not be written as CrispCAD parameters and were imported as their values: ${[...new Set(replay.unbound)].slice(0,6).join('; ')}.`);
   for(const a of replay.fixedAttachments??[])report.push(t`${name} › ${a.feature}: its sketch is attached to ${a.attachedTo} and stays where FreeCAD placed it.`);
  }else{
   // The stored shape of the body or object, one exact body per solid.
   const read=shape(body.shape);
   if(typeof read==='string'){leftOut.push({label:body.name,type:body.object.type,reason:read});return;}
   if(!read.bodies.length){leftOut.push({label:body.name,type:body.object.type,reason:read.sheets?t('its shape is an open surface, not a closed solid'):t('its shape holds no solid')});return;}
   // A Part box, cylinder or sphere: an editable CrispCAD primitive where it matches the stored shape.
   if(body.primitive&&read.bodies.length===1){
    const built=primitiveNode(k,body,name,color,read.bodies[0].solid,hooks,fragment,stepReports);
    if(built){
     Object.assign(fragment.nodes,built.nodes);roots.push(built.root.id);
     const p=body.primitive;
     localBase=p.kind==='box'?{position:[p.size[0]/2,p.size[1]/2,p.size[2]/2],rotation:[0,0,0,1]}:p.kind==='cylinder'?{position:[0,0,p.height/2],rotation:[0,0,0,1]}:IDENTITY_PLACEMENT;
    }
   }
   // A body's stored result (Body.Shape) already holds the body's own placement.
   const transform=transformOf(body.placement);
   if(!roots.length)try{
    localBase=invertPlacement(body.ownPlacement);
    read.bodies.forEach(({solid},i)=>{
     const label=read.bodies.length>1?`${name} ${i+1}`:name,id=newId(),raw=storedBody(k,solid,label),data=stabilizeStoredBody(k,raw,label);
     if(!data){
      // Its exact form does not survive being stored: the shape comes in as its mesh, and says so.
      fragment.nodes[id]={id,name:label,color,transform:{...transform},kind:'mesh',positions:[...raw.display.positions],indices:[...raw.display.indices]} as SolidNode;
      meshOnly.push(label);roots.push(id);return;
     }
     fragment.nodes[id]={id,name:label,color,transform:{...transform},kind:'exact-body',bodyVersion:1,...data,origin:{file:file.split(/[\\/]/).pop()!.slice(-255),sha256,bytes:bytes.byteLength,body:bodyIndex+1,bodies:Math.max(total,bodyIndex+1)}} as SolidNode;
     roots.push(id);
    });
   }catch(error){
    if(error instanceof ExactKernelError&&(error.code==='unsupported'||error.code==='invalid-input')){leftOut.push({label:body.name,type:body.object.type,reason:error.message});for(const id of roots)delete fragment.nodes[id];return;}
    throw error;
   }
   if(read.sheets)report.push(t`${name}: ${read.sheets} open surfaces of its shape are not imported (only closed solids are).`);
  }
  if(body.faceColors&&body.faceColorCount&&body.faceColorCount>1){
   const painted=roots.length===1&&paintRoot(k,body,color,shape(body.shape),fragment,roots[0],hooks);
   report.push(painted?t`${name}: kept the FreeCAD colours of single faces (${painted}).`:t`${name}: has ${body.faceColorCount} face colours that could not be matched to its faces; it has one colour (the first is used).`);
  }
  if(roots.length===1)bodyTargets.set(body.object.name,{rootId:roots[0],color,ownPlacement:body.ownPlacement,localBase});
  fragment.roots.push(...roots);
  if(body.hidden)suppressed.push(...roots);
  if(body.groups.length){const key=body.groups.join('\u0000');groupMembers.set(key,[...(groupMembers.get(key)??[]),...roots]);}
 });
 // App::Link objects become CrispCAD linked instances of their target body.
 let instanceCount=0;
 for(const link of plan.links){
  const target=bodyTargets.get(link.target);
  if(!target){leftOut.push({label:link.name,type:link.object.type,reason:t('its linked object was not imported as a body')});continue;}
  if(instanceCount>=MAX_INSTANCES){leftOut.push({label:link.name,type:link.object.type,reason:t`At most ${MAX_INSTANCES} linked instances`});continue;}
  const id=newId(),world=link.linkTransform?composePlacements(link.placement,composePlacements(link.linkPlacement,target.ownPlacement)):composePlacements(link.placement,link.linkPlacement);
  fragment.nodes[id]={id,name:cleanName(link.name),color:link.color??target.color,transform:transformOf(composePlacements(world,target.localBase)),kind:'instance',instanceVersion:1,source:target.rootId} as SolidNode;
  fragment.roots.push(id);
  instanceCount++;
  if(link.hidden)suppressed.push(id);
  if(link.groups.length){const key=link.groups.join('\u0000');groupMembers.set(key,[...(groupMembers.get(key)??[]),id]);}
 }
 options.progress?.({phase:'body',done:total,total});
 if(!fragment.roots.length)throw new ExactKernelError('unsupported',plan.leftOut.length||leftOut.length?t`The FreeCAD file holds nothing CrispCAD can import as a solid: ${leftOut.slice(0,4).map(l=>`${l.label} (${l.reason})`).join('; ')}.`:t('The FreeCAD file holds no solid.'));
 // Groups: FreeCAD's parts and folders, nested as in the file.
 if(groupMembers.size||suppressed.length){
  const groups:NonNullable<NonNullable<CadDocument['assembly']>['groups']>=[],ids=new Map<string,string>();
  for(const [key,members] of groupMembers){
   const path=key.split('\u0000');let parent:string|undefined;
   path.forEach((label,i)=>{
    const sub=path.slice(0,i+1).join('\u0000');
    let id=ids.get(sub);
    if(!id){id=newId();ids.set(sub,id);groups.push({id,name:label.slice(0,160)||t('FreeCAD part'),members:[],...(parent?{parent}:{})});}
    parent=id;
   });
   groups.find(g=>g.id===parent)!.members.push(...members);
  }
  fragment.assembly={version:1,...(groups.length?{groups}:{}),...(suppressed.length?{suppressed}:{})};
 }
 // The report: bodies, steps, parameters, left out.
 const replayed=stepReports.filter(s=>s.outcome==='replayed').length,tools=stepReports.filter(s=>s.outcome==='tool'||s.outcome==='change').length,stored=stepReports.length-replayed-tools;
 report.unshift(t`Read ${file} (FreeCAD ${doc.programVersion||'?'}): ${fragment.roots.length} bodies, ${plan.parameters.length} parameters.`);
 if(stepReports.length)report.push(t`PartDesign steps: ${replayed} replayed as CrispCAD features and matching FreeCAD's stored shapes, ${tools} added as FreeCAD's shapes for the step, ${stored} taken from the stored shapes or not kept.`);
 for(const s of stepReports){
  const diff=s.difference?t` (volume ${s.difference.volume.toExponential(1)}, box ${fmt(s.difference.box)} mm, difference ${Number.isNaN(s.difference.mismatch)?'–':fmt(s.difference.mismatch)} mm³)`:'';
  report.push(s.outcome==='replayed'?(s.reason?t`  ${s.body} › ${s.feature}: replayed (${s.reason})${diff}.`:t`  ${s.body} › ${s.feature}: replayed${diff}.`)
   :s.outcome==='tool'?t`  ${s.body} › ${s.feature}: FreeCAD's tool shape for this step, as an exact body, joined or cut by a CrispCAD Boolean (${s.reason??''})${diff}.`
   :s.outcome==='change'?t`  ${s.body} › ${s.feature}: the change FreeCAD made in this step, as exact bodies joined or cut by CrispCAD Booleans (${s.reason??''})${diff}.`
   :s.outcome==='superseded'?t`  ${s.body} › ${s.feature}: replayed, but not kept: a later step uses FreeCAD's whole shape.`
   :t`  ${s.body} › ${s.feature}: stored shape used: ${s.reason??''}${diff}.`);
 }
 for(const p of plan.parameters)report.push(t`Parameter ${p.name} = ${fmt(p.value)}${p.unit==='scalar'?'':' '+p.unit} (from ${p.source}).`);
 for(const note of plan.notes)report.push(note);
 // Left out, by reason: every name when there are few, the count and the first names otherwise.
 const reasons=new Map<string,string[]>();
 for(const l of leftOut)reasons.set(l.reason,[...(reasons.get(l.reason)??[]),l.label]);
 for(const [reason,labels] of reasons)report.push(labels.length<=4?t`Not imported: ${labels.join(', ')} (${reason}).`:t`Not imported: ${labels.length} objects (${reason}): ${labels.slice(0,6).join(', ')} …`);
 if(plan.construction)report.push(t`${plan.construction} construction objects, sketches and features inside bodies are part of the bodies above, not bodies of their own.`);
 if(meshOnly.length)report.push(t`Imported as meshes, not exact bodies (their exact shape does not read back the same once stored, so exact work on them would not be exact): ${meshOnly.slice(0,8).join(', ')}${meshOnly.length>8?' …':''}.`);
 if(!doc.hasGui)report.push(t('The file was saved without its view settings (GuiDocument.xml), so it has no colours.'));
 return {fragment,report,steps:stepReports,bodies:fragment.roots.length,features};
}

/** Gives the faces of an imported body the colours FreeCAD lists for its shape. How many there are, or nothing where the list
 * does not fit the shape. */
function paintRoot(k:ExactKernel,body:FreecadBody,color:string,read:BrepRead|string,fragment:CadDocument,root:string,hooks:FreecadImportHooks):number|undefined{
 if(typeof read==='string'||read.bodies.length!==1)return undefined;
 const {solid}=read.bodies[0],{faces}=k.topology(solid),node=fragment.nodes[root];
 if(faces.length!==body.faceColors!.length||node.kind==='mesh')return undefined;
 const {looks}=bodyAndFaceColours(faces,body.faceColors!,color);let named:FaceLook[]=[];
 if(node.kind==='exact-body')named=looks.map(([face,color])=>({face:exactFaceName(root,face),color}));
 else try{
  const colours:(string|undefined)[]=[];for(const [face,color] of looks)colours[face]=color;
  // The body is lowered where it stands; its shape is stored without the placement of the parts it is in.
  const found=coloursByPlace(k,hooks.lower(bodyAlone(fragment,root),root,true),solid,colours,point=>{const p=rotateVector(body.placement.rotation,point);return p.map((v,i)=>v+body.placement.position[i]);});
  named=[...found??[]].filter(([face])=>isExactFaceName(face)).slice(0,MAX_FACE_LOOKS).map(([face,color])=>({face,color}));
 }catch(error){if(isFatal(error))throw error;return undefined;}
 if(!named.length)return undefined;
 fragment.nodes[root]={...node,looks:named} as SolidNode;return named.length;
}

/** A Part box, cylinder or sphere as a CrispCAD primitive (centred on its transform), kept when it
 * matches the stored shape; reported like a step. */
function primitiveNode(k:ExactKernel,body:FreecadBody,name:string,color:string,stored:ExactSolid,hooks:FreecadImportHooks,fragment:CadDocument,reports:FreecadStepReport[]):{root:SolidNode;nodes:Record<string,SolidNode>}|undefined{
 const p=body.primitive!,nodes:Record<string,SolidNode>={};
 // Nodes of a primitive (centred on its transform) or of a Boolean of them; transforms in the parent's frame.
 const build=(q:FreecadPrimitive,label:string):SolidNode=>{
  const id=newId();
  if(q.kind==='boolean'){
   const inputs=q.operands.map((o,i)=>build(o,q.labels[i]).id);
   return nodes[id]={id,name:label,color,transform:transformOf(q.placement),kind:'boolean',operation:q.operation,inputs} as SolidNode;
  }
  const offset:Vec3=q.kind==='box'?[q.size[0]/2,q.size[1]/2,q.size[2]/2]:q.kind==='cylinder'?[0,0,q.height/2]:[0,0,0];
  const shape=q.kind==='box'?{kind:'box' as const,size:[...q.size] as Vec3}:q.kind==='cylinder'?{kind:'cylinder' as const,radius:q.radius,height:q.height,segments:64}:{kind:'sphere' as const,radius:q.radius,segments:64};
  return nodes[id]={id,name:label,color,transform:transformOf(composePlacements(q.placement,{position:offset,rotation:[0,0,0,1]})),...shape} as SolidNode;
 };
 const root=build(p,name);
 const unbound=(q:FreecadPrimitive):string[]=>[...q.unbound,...(q.kind==='boolean'?q.operands.flatMap(unbound):[])];
 const report=(outcome:FreecadStepReport['outcome'],reason?:string,difference?:FreecadStepReport['difference'])=>reports.push({body:name,feature:body.object.label,type:body.object.type,outcome,...(reason?{reason}:{}),...(difference?{difference}:{})});
 const kind=p.kind==='boolean'?t('Boolean'):p.kind;
 try{
  const solid=hooks.lower({...fragment,nodes,roots:[root.id],sketches:{}},root.id,false);
  const compared=compareSolids(k,solid,stored),difference={volume:compared.volume,box:compared.box,mismatch:compared.mismatch};
  if(!compared.same){report('stored',t`the ${kind} differs from the stored shape`,difference);return undefined;}
  const kept=unbound(p);
  report('replayed',kept.length?t`expressions kept as values: ${kept.join('; ')}`:undefined,difference);
  const placed={...root,transform:transformOf(composePlacements(body.placement,p.kind==='boolean'?p.placement:composePlacements(p.placement,{position:p.kind==='box'?[p.size[0]/2,p.size[1]/2,p.size[2]/2]:p.kind==='cylinder'?[0,0,p.height/2]:[0,0,0],rotation:[0,0,0,1]})))} as SolidNode;
  return {root:placed,nodes:{...nodes,[root.id]:placed}};
 }catch(error){
  if(isFatal(error))throw error;
  report('stored',t`the kernel could not build the ${kind}: ${errorText(error)}`);return undefined;
 }
}

/** Replays a PartDesign body's steps. Returns undefined when no step could be kept and the body is
 * better imported from its stored result as a whole. */
function replayBody(k:BrepKernel,body:FreecadBody,name:string,color:string,hooks:FreecadImportHooks,shape:(name:string|undefined)=>BrepRead|string,file:(name:string)=>Uint8Array|undefined,allReports:FreecadStepReport[],fragment:CadDocument):Replay|undefined{
 const steps=body.steps!,reports:FreecadStepReport[]=[];
 const state:Replay={nodes:{},sketches:{},bindings:[],features:[],unbound:[]};
 // The document the kernel lowers: the fragment so far (parameters) plus this body's nodes.
 const scratch=():CadDocument=>({...fragment,nodes:{...state.nodes},sketches:{...state.sketches},roots:state.current?[state.current]:[],...(fragment.parametric?{parametric:{...fragment.parametric,bindings:[...fragment.parametric.bindings,...state.bindings]}}:{})});
 const solidOf=(file:string|undefined):ExactSolid|string=>{
  const read=shape(file);
  if(typeof read==='string')return read;
  if(read.bodies.length!==1)return read.bodies.length?t`its stored shape holds ${read.bodies.length} solids`:t('its stored shape holds no solid');
  return read.bodies[0].solid;
 };
 const useStored=(step:FreecadStep,reason:string,difference?:FreecadStepReport['difference']):boolean=>{
  const solid=solidOf(step.shape);
  reports.push({body:name,feature:step.object.label,type:step.object.type,outcome:'stored',reason,...(difference?{difference}:{})});
  if(typeof solid==='string')return false;
  const id=newId(),raw=storedBody(k,solid,step.object.label),data=stabilizeStoredBody(k,raw,step.object.label);
  if(!data){reports[reports.length-1]={...reports[reports.length-1],reason:t`${reason}; its stored shape does not read back exactly, so the body is FreeCAD's result`};return false;}
  // Earlier replayed nodes are no longer used; the body continues from FreeCAD's shape.
  state.nodes={};state.sketches={};state.bindings=[];state.features=[];state.ends=[];state.fixedAttachments=[];
  state.nodes[id]={id,name:`${step.object.label}`,color,transform:identityTransform(),kind:'exact-body',bodyVersion:1,...data} as SolidNode;
  state.current=id;
  return true;
 };
 /** FreeCAD's tool shape of the step (AddSubShape) as an exact body, joined to or cut from the body. */
 const tryTool=(step:FreecadStep,tool:FreecadTool,stored:ExactSolid,why:string):Attempt=>{
  if(!state.current&&tool.operation==='subtract')return {ok:false,reason:why};
  const solid=solidOf(tool.shape);
  if(typeof solid==='string')return {ok:false,reason:why};
  const id=newId(),nodes:Record<string,SolidNode>={...state.nodes};
  nodes[id]={id,name:t`${step.object.label} (FreeCAD shape)`,color,transform:identityTransform(),kind:'exact-body',bodyVersion:1,...storedBody(k,solid,step.object.label)} as SolidNode;
  let current=id;
  if(state.current){const booleanId=newId();nodes[booleanId]={id:booleanId,name:step.object.label,color,transform:identityTransform(),kind:'boolean',operation:tool.operation,inputs:[state.current,id]} as SolidNode;current=booleanId;}
  const before={nodes:state.nodes,current:state.current};
  try{
   Object.assign(state,{nodes,current});
   let result:ExactSolid;
   try{result=hooks.lower(scratch(),current,false);}finally{Object.assign(state,before);}
   const compared=compareSolids(k,result,stored),difference={volume:compared.volume,box:compared.box,mismatch:compared.mismatch};
   if(compared.same)return {ok:true,state:{...state,nodes,current},difference,reason:why};
   return {ok:false,reason:why,difference};
  }catch(error){if(isFatal(error))throw error;return {ok:false,reason:why};}
 };
 /** The change the step made, as FreeCAD computed it: what its stored shape has that the body before it lacks
  * (joined) and what it lost (cut), as exact bodies. Earlier steps stay editable. */
 const tryDelta=(step:FreecadStep,stored:ExactSolid,why:string):Attempt=>{
  if(!state.current)return {ok:false,reason:why};
  let before:ExactSolid;
  try{before=hooks.lower(scratch(),state.current,false);}catch(error){if(isFatal(error))throw error;return {ok:false,reason:why};}
  const pieces=(solid:ExactSolid)=>{const volume=k.volume(stored);return k.solidCount(solid)?k.components(solid).filter(p=>k.volume(p)>1e-9*Math.max(volume,1)):[];};
  let added:ExactSolid[],removed:ExactSolid[];
  try{added=pieces(k.subtract(stored,before));removed=pieces(k.subtract(before,stored));}
  catch(error){if(isFatal(error))throw error;return {ok:false,reason:why};}
  if(!added.length&&!removed.length||added.length+removed.length>64)return {ok:false,reason:why};
  const nodes:Record<string,SolidNode>={...state.nodes};
  const body=(solid:ExactSolid,label:string)=>{const id=newId();nodes[id]={id,name:label,color,transform:identityTransform(),kind:'exact-body',bodyVersion:1,...storedBody(k,solid,label)} as SolidNode;return id;};
  let current=state.current;
  try{
   if(removed.length){const ids=removed.map((p,i)=>body(p,t`${step.object.label}: removed ${i+1}`)),id=newId();nodes[id]={id,name:step.object.label,color,transform:identityTransform(),kind:'boolean',operation:'subtract',inputs:[current,...ids]} as SolidNode;current=id;}
   if(added.length){const ids=added.map((p,i)=>body(p,t`${step.object.label}: added ${i+1}`)),id=newId();nodes[id]={id,name:step.object.label,color,transform:identityTransform(),kind:'boolean',operation:'union',inputs:[current,...ids]} as SolidNode;current=id;}
  }catch(error){if(error instanceof ExactKernelError&&!isFatal(error))return {ok:false,reason:why};throw error;}
  const saved={nodes:state.nodes,current:state.current};
  try{
   Object.assign(state,{nodes,current});
   let result:ExactSolid;
   try{result=hooks.lower(scratch(),current,false);}finally{Object.assign(state,saved);}
   const compared=compareSolids(k,result,stored),difference={volume:compared.volume,box:compared.box,mismatch:compared.mismatch};
   if(compared.same)return {ok:true,state:{...state,nodes,current},difference,reason:why};
   return {ok:false,reason:why,difference};
  }catch(error){if(isFatal(error))throw error;return {ok:false,reason:why};}
 };
 let complete=true;
 for(const step of steps){
  const stored=solidOf(step.shape);
  if(typeof stored==='string'){
   // Without a stored shape nothing can be checked; the body is imported from its result.
   reports.push({body:name,feature:step.object.label,type:step.object.type,outcome:'stored',reason:stored});
   complete=false;break;
  }
  let attempt:Attempt;
  if(step.kind==='other')attempt={ok:false,reason:t`CrispCAD does not replay ${step.object.type.replace(/^PartDesign::/,'')} features yet`};
  else if('problem' in step&&step.problem)attempt={ok:false,reason:step.problem};
  else attempt=step.kind==='fillet'||step.kind==='chamfer'?tryEdgeFeature(k,step as EdgeStep,state,scratch,hooks,stored,color,file):step.kind==='thickness'?tryThicknessFeature(k,step,state,scratch,hooks,stored,color,file):step.kind==='draft'?tryDraftFeature(k,step,state,scratch,hooks,stored,color,file):tryExtrusion(k,step as ExtrusionStep,state,scratch,hooks,stored,color);
  let outcome:FreecadStepReport['outcome']='replayed';
  const tool='tool' in step?step.tool:undefined;
  if(!attempt.ok&&tool){
   const viaTool=tryTool(step,tool,stored,attempt.reason);
   if(viaTool.ok){attempt=viaTool;outcome='tool';}
  }
  if(!attempt.ok&&state.current){
   const viaDelta=tryDelta(step,stored,attempt.reason);
   if(viaDelta.ok){attempt=viaDelta;outcome='change';}
  }
  if(attempt.ok){
   Object.assign(state,attempt.state);
   reports.push({body:name,feature:step.object.label,type:step.object.type,outcome,difference:attempt.difference,...(outcome!=='replayed'&&attempt.reason?{reason:attempt.reason}:{})});
  }else if(!useStored(step,attempt.reason,attempt.difference)){complete=false;break;}
 }
 // Steps before one that took FreeCAD's whole shape are not part of the body any more.
 const lastStored=complete?reports.map(r=>r.outcome).lastIndexOf('stored'):reports.length;
 const final=reports.map((r,i)=>i<lastStored&&r.outcome!=='stored'?{...r,outcome:'superseded' as const}:r);
 allReports.push(...final);
 return complete&&final.some(r=>r.outcome==='replayed'||r.outcome==='tool'||r.outcome==='change')?state:undefined;
}

type EdgeStep=Extract<FreecadStep,{kind:'fillet'|'chamfer'}>;
type ExtrusionStep=Extract<FreecadStep,{kind:'pad'|'pocket'}>;
type Attempt={ok:true;state:Replay;difference:FreecadStepReport['difference'];reason?:string}|{ok:false;reason:string;difference?:FreecadStepReport['difference']};
const errorText=(error:unknown)=>error instanceof Error?error.message:String(error);

function tryExtrusion(k:ExactKernel,step:Extract<FreecadStep,{kind:'pad'|'pocket'}>,state:Replay,scratch:()=>CadDocument,hooks:FreecadImportHooks,stored:ExactSolid,color:string):Attempt{
 if('problem' in step.loops)return {ok:false,reason:step.loops.problem};
 if(step.kind==='pocket'&&!state.current)return {ok:false,reason:t('a pocket without a body before it')};
 const box=k.bbox(stored),through=2*Math.hypot(box.max[0]-box.min[0],box.max[1]-box.min[1],box.max[2]-box.min[2])+10;
 const candidates=extents(step,through);
 if(!candidates.length)return {ok:false,reason:t`CrispCAD does not replay a ${step.kind} of type ${step.type} (up to a face or shape)`};
 const normal=rotateVector(step.plane.rotation,[0,0,1]);
 const unbound=[step.length,step.length2,...(step.planeOffset?[step.planeOffset]:[])].filter(s=>s.unbound).map(s=>s.unbound!);
 // A sketch on the end face of an earlier pad or pocket whose length is a parameter follows that face, as in FreeCAD.
 // A sketch on a datum plane (or with a parametric normal offset) follows its offset expression along its normal.
 const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
 const planeAt=dot(normal,step.plane.position);
 const offsetVal=step.planeOffset?.value??0;
 const follows=step.attachedTo?(state.ends??[]).find(end=>end.feature===step.attachedTo&&Math.abs(Math.abs(dot(end.normal,normal))-1)<1e-9&&Math.abs(dot(end.normal,step.plane.position)-(end.value+(dot(end.normal,normal)>0?offsetVal:-offsetVal)))<1e-6*Math.max(1,Math.abs(end.value),Math.abs(offsetVal))):undefined;
 const offsetExpr=step.planeOffset?.expression;
 const fixedAttachments=[...(state.fixedAttachments??[]),...(!follows&&!offsetExpr&&step.attachedLabel?[{feature:step.object.label,attachedTo:step.attachedLabel}]:[])];
 let last:Attempt|undefined;
 for(const candidate of candidates){
  const from=linValue(candidate.from),distance=linValue(candidate.to)-from;
  const position=step.plane.position.map((v,i)=>v+normal[i]*from) as Vec3;
  const transform:Transform={...transformOf(step.plane),position};
  const distanceExpression=linExpression(linSub(candidate.to,candidate.from));
  const fromExpression=linExpression(candidate.from);
  // One extrusion per separate piece of the sketch (an outside boundary with its holes).
  const islands=sketchIslands(step.loops.loops);
  const sketches:Record<string,PlanarSketch>={},nodes:Record<string,SolidNode>={...state.nodes},bindings:Replay['bindings']=[],tools:string[]=[];
  islands.forEach((island,i)=>{
   const sketchId=newId(),extrusionId=newId();
   sketches[sketchId]={version:1,id:sketchId,name:(step.sketch?.label??t('Sketch'))+(islands.length>1?` ${i+1}`:''),plane:'XY',profile:sketchProfile(island)};
   nodes[extrusionId]={id:extrusionId,name:step.object.label+(islands.length>1?` ${i+1}`:''),color,transform:{...transform,position:[...position] as Vec3},kind:'extrusion',featureVersion:1,sketchId,distance:(distanceExpression??distance) as FeatureScalar,symmetric:false} as SolidNode;
   if(fromExpression||follows||offsetExpr)(['positionX','positionY','positionZ'] as const).forEach((property,a)=>{
    const terms=[`${fmt(step.plane.position[a])} mm`];
    if(fromExpression&&Math.abs(normal[a])>1e-12)terms.push(`${fmt(normal[a])} * (${fromExpression})`);
    else if(Math.abs(normal[a]*from)>1e-12)terms.push(`${fmt(normal[a]*from)} mm`);
    if(follows&&Math.abs(follows.normal[a])>1e-12)terms.push(`${fmt(follows.normal[a])} * ((${follows.expression}) - ${fmt(follows.value)} mm)`);
    if(offsetExpr&&Math.abs(normal[a])>1e-12)terms.push(`${fmt(normal[a])} * ((${offsetExpr}) - ${fmt(offsetVal)} mm)`);
    if(terms.length>1)bindings.push({nodeId:extrusionId,property,expression:terms.join(' + ')});
   });
   tools.push(extrusionId);
  });
  let current=tools[0];
  if(state.current||tools.length>1){
   const booleanId=newId();
   nodes[booleanId]={id:booleanId,name:step.object.label,color,transform:identityTransform(),kind:'boolean',operation:step.kind==='pad'||!state.current?'union':'subtract',inputs:state.current?[state.current,...tools]:tools} as SolidNode;
   current=booleanId;
  }
  // This step's end faces, for sketches attached to them later: where the plane and the lengths are parameters.
  const basePlaneExpr=follows?`(${follows.expression})${dot(follows.normal,normal)<0?' * -1':''}`:undefined;
  const planeExpression=basePlaneExpr&&offsetExpr?`(${basePlaneExpr}) + (${offsetExpr})`:basePlaneExpr??(offsetExpr?`${fmt(planeAt-offsetVal)} mm + (${offsetExpr})`:undefined);
  const ends=[...(state.ends??[])];
  for(const at of [candidate.from,candidate.to]){
   const e=linExpression(at);
   if(!e&&!planeExpression)continue;
   ends.push({feature:step.object.name,normal,value:planeAt+linValue(at),expression:`${planeExpression??`${fmt(planeAt)} mm`} + ${e??`${fmt(linValue(at))} mm`}`});
  }
  const next:Replay={...state,nodes,sketches:{...state.sketches,...sketches},bindings:[...state.bindings,...bindings],current,unbound:[...state.unbound,...unbound],ends,fixedAttachments};
  try{
   const before={nodes:state.nodes,sketches:state.sketches,bindings:state.bindings,current:state.current};
   Object.assign(state,{nodes:next.nodes,sketches:next.sketches,bindings:next.bindings,current:next.current});
   let solid:ExactSolid;
   try{solid=hooks.lower(scratch(),current,false);}finally{Object.assign(state,before);}
   const compared=compareSolids(k,solid,stored),difference={volume:compared.volume,box:compared.box,mismatch:compared.mismatch};
   if(compared.same)return {ok:true,state:next,difference};
   last={ok:false,reason:t`the replayed ${step.kind} differs from the stored shape (tried: ${candidates.map(c=>c.label).join(', ')})`,difference:last&&!last.ok&&last.difference&&last.difference.volume<difference.volume?last.difference:difference};
  }catch(error){
   if(isFatal(error))throw error;
   last={ok:false,reason:t`the kernel could not build the replayed ${step.kind}: ${errorText(error)}`};
  }
 }
 return last!;
}

type ExactEdgeSelectorValue=NonNullable<ExactFeature['edges']>;
function tryEdgeFeature(k:ExactKernel,step:Extract<FreecadStep,{kind:'fillet'|'chamfer'}>,state:Replay,scratch:()=>CadDocument,hooks:FreecadImportHooks,stored:ExactSolid,color:string,file:(name:string)=>Uint8Array|undefined):Attempt{
 if(!state.current)return {ok:false,reason:t`a ${step.kind} without a body before it`};
 const ct=step.kind==='chamfer'?step.chamferType:undefined;
 const isEqual=ct===undefined||/^(0|Equal distance)$/i.test(ct);
 const isTwoDist=ct!==undefined&&/^(1|Two distances)$/i.test(ct);
 const isDistAngle=ct!==undefined&&/^(2|Distance and angle)$/i.test(ct);
 if(step.kind==='chamfer'&&!isEqual&&!isTwoDist&&!isDistAngle)return {ok:false,reason:t`CrispCAD does not replay chamfer type ${ct}`};
 if(!(step.size.value>0))return {ok:false,reason:t`its size is ${fmt(step.size.value)} mm`};
 if(isTwoDist&&!(step.size2&&step.size2.value>0))return {ok:false,reason:t`its second size is ${fmt(step.size2?.value??0)} mm`};
 if(isDistAngle&&!(step.angle&&step.angle.value>=1&&step.angle.value<=89))return {ok:false,reason:t`its chamfer angle is ${fmt(step.angle?.value??0)}°`};
 const unbound=[step.size,isTwoDist?step.size2:undefined,isDistAngle?step.angle:undefined].flatMap(s=>s?.unbound?[s.unbound]:[]);
 let edges:ExactEdgeSelectorValue;
 const references:NonNullable<Extract<ExactEdgeSelectorValue,{references:unknown}>['references']>=[];
 if(step.allEdges&&isEqual)edges='all';
 else{
  if(!step.edges.length)return {ok:false,reason:t('it names no edges')};
  // FreeCAD names edges on its base feature's stored shape: their ends and middles find them on the replay.
  const baseFile=step.baseShape?file(step.baseShape):undefined;
  if(!baseFile)return {ok:false,reason:t('the shape of the feature it rounds is not stored')};
  let topology;
  try{topology=readBrepTopology(baseFile);}catch(error){if(error instanceof BrepFormatError)return {ok:false,reason:error.message};throw error;}
  let solid:ExactSolid,named:ExactTopology;
  try{solid=hooks.lower(scratch(),state.current,true);named=k.topology(solid);}
  catch(error){if(isFatal(error))throw error;return {ok:false,reason:t`the kernel could not build the body before it: ${errorText(error)}`};}
  const box=k.bbox(solid),span=Math.max(1,...[0,1,2].map(i=>Math.max(Math.abs(box.min[i]),Math.abs(box.max[i]))));
  for(const edgeName of step.edges){
   const m=/^Edge(\d+)$/.exec(edgeName);
   if(!m)return {ok:false,reason:t`it names ${edgeName}, not an edge`};
   const edge=topology.edges[Number(m[1])-1];
   if(!edge)return {ok:false,reason:t`${edgeName} does not exist on the stored shape of the feature before it`};
   const index=matchEdge(named,edge,span);
   if(typeof index==='string')return {ok:false,reason:index};
   const ref=edgeReferenceAt(named as Parameters<typeof edgeReferenceAt>[0],index);
   if(!ref.reference)return {ok:false,reason:ref.reason==='seam'?t`${edgeName} is a seam`:t`${edgeName} lies on a face without a stable name (a rounding made before it)`};
   references.push(ref.reference);
  }
  edges={references};
 }
 const candidateMeasured:Array<ExactFaceChoice[]|undefined>=[];
 if(isEqual){
  candidateMeasured.push(undefined);
 }else{
  const seenKey=new Set<string>();
  const addCandidate=(faces:string[])=>{
   const uniq=[...new Set(faces)];
   if(!uniq.length)return;
   const key=uniq.join('|');
   if(seenKey.has(key))return;
   seenKey.add(key);
   candidateMeasured.push(uniq.map(face=>({face})));
  };
  // Prefer a single common face shared by all selected edges (e.g., top perimeter), then per-edge sides.
  for(const f of references[0].faces)if(references.every(r=>r.faces.includes(f)))addCandidate([f]);
  const first=step.flipDirection?1:0,second=1-first;
  addCandidate(references.map(r=>r.faces[first]));
  addCandidate(references.map(r=>r.faces[second]));
 }
 let last:Attempt|undefined;
 for(const measuredOn of candidateMeasured){
  const id=newId();
  const extra=isTwoDist?{distance2:(step.size2!.expression??step.size2!.value) as FeatureScalar,measuredOn}:isDistAngle?{angle:(step.angle!.expression??step.angle!.value) as FeatureScalar,measuredOn}:{};
  const node={id,name:step.object.label,color,transform:identityTransform(),kind:'exact-feature',featureVersion:1,source:state.current,operation:step.kind,size:(step.size.expression??step.size.value) as FeatureScalar,edges,...extra} as SolidNode;
  const next:Replay={...state,nodes:{...state.nodes,[id]:node},current:id,features:[...state.features,id],unbound:[...state.unbound,...unbound]};
  const before={nodes:state.nodes,current:state.current};
  try{
   Object.assign(state,{nodes:next.nodes,current:id});
   let solid:ExactSolid;
   try{solid=hooks.lower(scratch(),id,false);}finally{Object.assign(state,before);}
   const compared=compareSolids(k,solid,stored),difference={volume:compared.volume,box:compared.box,mismatch:compared.mismatch};
   if(compared.same)return {ok:true,state:next,difference};
   last={ok:false,reason:t`the replayed ${step.kind} differs from the stored shape`,difference:last&&!last.ok&&last.difference&&last.difference.volume<difference.volume?last.difference:difference};
  }catch(error){
   if(isFatal(error))throw error;
   last={ok:false,reason:t`the kernel could not build the replayed ${step.kind}: ${errorText(error)}`};
  }
 }
 return last??{ok:false,reason:t`the replayed ${step.kind} differs from the stored shape`};
}

function matchFace(named:ExactTopology,topology:BrepTopology,faceName:string,span:number):{face:string}|string{
 const m=/^Face(\d+)$/.exec(faceName);
 if(!m)return t`it names ${faceName}, not a face`;
 const edgeNums=topology.faceEdges[Number(m[1])-1];
 if(!edgeNums?.length)return t`${faceName} does not exist on the stored shape of the feature before it`;
 let common:number[]|undefined;
 for(const eNum of edgeNums){
  const edge=topology.edges[eNum-1];
  if(!edge||edge.degenerated)continue;
  const eIdx=matchEdge(named,edge,span);
  if(typeof eIdx==='string')return eIdx;
  const inc=[...named.edges[eIdx].faces];
  common=common?common.filter(f=>inc.includes(f)):inc;
 }
 if(!common||common.length!==1)return t`${faceName} has no unique counterpart on the replayed body`;
 const fName=named.faces[common[0]]?.name;
 if(!isExactFaceName(fName))return t`${faceName} has no stable name on the replayed body`;
 return {face:fName};
}

function tryThicknessFeature(k:ExactKernel,step:Extract<FreecadStep,{kind:'thickness'}>,state:Replay,scratch:()=>CadDocument,hooks:FreecadImportHooks,stored:ExactSolid,color:string,file:(name:string)=>Uint8Array|undefined):Attempt{
 if(!state.current)return {ok:false,reason:t('a thickness without a body before it')};
 if(step.mode!==undefined&&!/^(0|Skin)$/i.test(step.mode))return {ok:false,reason:t`CrispCAD replays Skin thickness only (this one: ${step.mode})`};
 if(!(step.size.value>0))return {ok:false,reason:t`its size is ${fmt(step.size.value)} mm`};
 if(step.faces.length>MAX_EXACT_OPEN_FACES)return {ok:false,reason:t`it opens ${step.faces.length} faces (at most ${MAX_EXACT_OPEN_FACES} are supported)`};
 const openFaces:ExactFaceChoice[]=[];
 if(step.faces.length){
  const baseFile=step.baseShape?file(step.baseShape):undefined;
  if(!baseFile)return {ok:false,reason:t('the shape of the feature it hollows is not stored')};
  let topology;
  try{topology=readBrepTopology(baseFile);}catch(error){if(error instanceof BrepFormatError)return {ok:false,reason:error.message};throw error;}
  let solid:ExactSolid,named:ExactTopology;
  try{solid=hooks.lower(scratch(),state.current,true);named=k.topology(solid);}
  catch(error){if(isFatal(error))throw error;return {ok:false,reason:t`the kernel could not build the body before it: ${errorText(error)}`};}
  const box=k.bbox(solid),span=Math.max(1,...[0,1,2].map(i=>Math.max(Math.abs(box.min[i]),Math.abs(box.max[i]))));
  for(const faceName of step.faces){
   const matched=matchFace(named,topology,faceName,span);
   if(typeof matched==='string')return {ok:false,reason:matched};
   openFaces.push(matched);
  }
 }
 const corners:'round'|'sharp'|undefined=step.join===undefined?undefined:/^(0|Arc)$/i.test(step.join)?'round':/^(2|Intersection)$/i.test(step.join)?'sharp':undefined;
 const unbound=step.size.unbound?[step.size.unbound]:[];
 const dirs:Array<'inward'|'outward'>=step.reversed?['inward','outward']:['outward','inward'];
 let last:Attempt|undefined;
 for(const dir of dirs){
  const id=newId();
  const node={id,name:step.object.label,color,transform:identityTransform(),kind:'exact-feature',featureVersion:1,source:state.current,operation:'shell',size:(step.size.expression??step.size.value) as FeatureScalar,openFaces,...(dir==='outward'?{direction:'outward' as const}:{}),...(corners?{corners}:{})} as SolidNode;
  const next:Replay={...state,nodes:{...state.nodes,[id]:node},current:id,features:[...state.features,id],unbound:[...state.unbound,...unbound]};
  const before={nodes:state.nodes,current:state.current};
  try{
   Object.assign(state,{nodes:next.nodes,current:id});
   let solid:ExactSolid;
   try{solid=hooks.lower(scratch(),id,false);}finally{Object.assign(state,before);}
   const compared=compareSolids(k,solid,stored),difference={volume:compared.volume,box:compared.box,mismatch:compared.mismatch};
   if(compared.same)return {ok:true,state:next,difference};
   last={ok:false,reason:t('the replayed thickness differs from the stored shape'),difference:last&&!last.ok&&last.difference&&last.difference.volume<difference.volume?last.difference:difference};
  }catch(error){
   if(isFatal(error))throw error;
   last={ok:false,reason:t`the kernel could not build the replayed thickness: ${errorText(error)}`};
  }
 }
 return last??{ok:false,reason:t('the replayed thickness differs from the stored shape')};
}

function tryDraftFeature(k:ExactKernel,step:Extract<FreecadStep,{kind:'draft'}>,state:Replay,scratch:()=>CadDocument,hooks:FreecadImportHooks,stored:ExactSolid,color:string,file:(name:string)=>Uint8Array|undefined):Attempt{
 if(!state.current)return {ok:false,reason:t('a draft without a body before it')};
 if(!step.faces.length)return {ok:false,reason:t('it names no faces')};
 if(step.faces.length>MAX_EXACT_FEATURE_FACES)return {ok:false,reason:t`it drafts ${step.faces.length} faces (at most ${MAX_EXACT_FEATURE_FACES} are supported)`};
 if(!(Math.abs(step.angle.value)>0&&Math.abs(step.angle.value)<89))return {ok:false,reason:t`its draft angle is ${fmt(step.angle.value)}°`};
 const baseFile=step.baseShape?file(step.baseShape):undefined;
 if(!baseFile)return {ok:false,reason:t('the shape of the feature it drafts is not stored')};
 let topology;
 try{topology=readBrepTopology(baseFile);}catch(error){if(error instanceof BrepFormatError)return {ok:false,reason:error.message};throw error;}
 let solid:ExactSolid,named:ExactTopology;
 try{solid=hooks.lower(scratch(),state.current,true);named=k.topology(solid);}
 catch(error){if(isFatal(error))throw error;return {ok:false,reason:t`the kernel could not build the body before it: ${errorText(error)}`};}
 const box=k.bbox(solid),span=Math.max(1,...[0,1,2].map(i=>Math.max(Math.abs(box.min[i]),Math.abs(box.max[i]))));
 const faces:ExactFaceChoice[]=[];
 const draftedNames=new Set<string>();
 for(const faceName of step.faces){
  const matched=matchFace(named,topology,faceName,span);
  if(typeof matched==='string')return {ok:false,reason:matched};
  faces.push(matched);draftedNames.add(matched.face);
 }
 const neutrals:ExactNeutralPlane[]=[];
 if(step.neutralFace){
  const matched=matchFace(named,topology,step.neutralFace,span);
  if(typeof matched==='string')return {ok:false,reason:matched};
  neutrals.push(matched);
 }else{
  for(const f of named.faces){
   if(f.surface==='plane'&&isExactFaceName(f.name)&&!draftedNames.has(f.name))neutrals.push({face:f.name});
  }
 }
 if(!neutrals.length)return {ok:false,reason:t('no neutral plane face was found on the replayed body')};
 const unbound=step.angle.unbound?[step.angle.unbound]:[];
 const signs=step.reversed?[-1,1]:[1,-1];
 let last:Attempt|undefined;
 for(const neutral of neutrals){
  for(const sign of signs){
   const size=(sign>0?(step.angle.expression??step.angle.value):(step.angle.expression?`-(${step.angle.expression})`:-step.angle.value)) as FeatureScalar;
   const id=newId();
   const node={id,name:step.object.label,color,transform:identityTransform(),kind:'exact-feature',featureVersion:1,source:state.current,operation:'draft',size,faces,neutral} as SolidNode;
   const next:Replay={...state,nodes:{...state.nodes,[id]:node},current:id,features:[...state.features,id],unbound:[...state.unbound,...unbound]};
   const before={nodes:state.nodes,current:state.current};
   try{
    Object.assign(state,{nodes:next.nodes,current:id});
    let built:ExactSolid;
    try{built=hooks.lower(scratch(),id,false);}finally{Object.assign(state,before);}
    const compared=compareSolids(k,built,stored),difference={volume:compared.volume,box:compared.box,mismatch:compared.mismatch};
    if(compared.same)return {ok:true,state:next,difference};
    last={ok:false,reason:t('the replayed draft differs from the stored shape'),difference:last&&!last.ok&&last.difference&&last.difference.volume<difference.volume?last.difference:difference};
   }catch(error){
    if(isFatal(error))throw error;
    last={ok:false,reason:t`the kernel could not build the replayed draft: ${errorText(error)}`};
   }
  }
 }
 return last??{ok:false,reason:t('the replayed draft differs from the stored shape')};
}
