// SPDX-License-Identifier: BSD-3-Clause
/**
 * Model edits that were reachable only from editor dialogs and toolbar buttons, as typed commands
 * for every front end (terminal, MCP `cad_run_commands`, the CLI `run`): booleans, delete,
 * duplicate, drop to workplane, mirror, pattern, revolve, rename, colour, material and parameters.
 * Each command calls the same session method the editor action calls, so it makes the same commit
 * and the same history entry; nothing here writes a persisted field the editor would not.
 */
import {t} from './i18n.js';
import type {CadSession} from './session.js';
import type {CadDocument,Vec3} from './document.js';
import {commandTokens} from './command-arguments.js';
import {assertLicenceForImport,exportTerms,recordedSources} from './content-licence.js';
import type {CommandToken} from './command-arguments.js';
import {featureValue,isFacePlane,isOpenProfile,pointPatternSettings,revolveConstructionLines,evaluateMirror,evaluatePattern,evaluateRevolution,FeatureEvaluationError} from './features.js';
import type {FeatureScalar,PathPatternSettings,PatternSettings,SketchFaceFrame,SketchPlane} from './features.js';
import {faceSketchBehind} from './exact-feature.js';
import {resolveFaceSketchFrame} from './face-edges.js';
import {nearestOnDrawn} from './sketch-drawing.js';
import type {ExactCommandHost} from './exact-commands.js';
import {codeParameter,drivenProperties,evaluateParameters,propertyValue} from './parameters.js';
import type {ParameterUnit,ParametricDesign} from './parameters.js';
import {physicsMaterials} from './simulation.js';
import type {ExplodeBodyBounds} from './assembly.js';
import {deletionImpact,unknownDeletionImpact} from './deletion-impact.js';
import {buildSketchLoftSource} from './loft-sweep.js';
import {sweepOf,sweepSource} from './sweep-feature.js';
import type {SweepInputs} from './sweep-feature.js';
import {parseRibCommand} from './rib-feature.js';
import {parseHelixCommand} from './helix-commands.js';
import {buildProjectedSketchProfile,resolvePlaneChoice} from './sketch-project.js';
import {bodySteps,stepChain} from './body-steps.js';
import {formatModelReview,reviewDocument} from './model-review.js';
import {axisIndex,computeAlignOffsets,computeDistributeOffsets,measureBoxDistance,measurePointDistance} from './align.js';
import type {AlignAxis,AlignMode,DistributeMode} from './align.js';

export const EDIT_COMMANDS=['union','subtract','intersect','delete','dependents','duplicate','drop','align','distribute','distance','text','convert-solid','loft','sweep-path','pipe','thread','coil','rib','datum-plane','step','project-sketch','extrude-sketch','review','mirror','pattern','revolve','rename','color','place','material','param','licence'] as const;
export type EditCommandName=typeof EDIT_COMMANDS[number];
/** Body bounds in world millimetres, for `drop` (the assembly host's `bounds`). */
export interface EditHost {bounds(doc:CadDocument,signal?:AbortSignal):Promise<ExplodeBodyBounds[]>}
export interface EditCommand {
 /** Canonical, absolute form of the command (ids, not the selection). */
 invocation:string;
 edits:boolean;
 /** Needs evaluated geometry (`drop`, or locating a path drawn on a face): run it with a host, inside `record`. */
 async?:true;
 /** Makes at most the commits the editor action makes. Async commands commit inside `record`. */
 run(session:CadSession,host?:EditHost,signal?:AbortSignal,record?:<T>(line:string,commit:()=>T)=>T,exact?:ExactCommandHost):string|Promise<string>;
}

const quote=(value:string)=>/^[A-Za-z0-9_.:-]+$/.test(value)?value:'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
const numberPattern=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const formatScalar=(value:FeatureScalar)=>typeof value==='number'?String(Number(value.toPrecision(12))+0):quote(value);
const names=(doc:CadDocument,ids:readonly string[])=>ids.map(id=>doc.nodes[id]?.name??id).join(', ');
const isWord=(token:CommandToken|undefined,...words:string[])=>!!token&&!token.quoted&&words.includes(token.value.toLowerCase());
/** A number, or a parameter expression (quoted, or a bare parameter name). */
function scalar(token:CommandToken|undefined,usage:string):FeatureScalar{
 if(!token)throw new Error(usage);
 if(!token.quoted&&numberPattern.test(token.value)&&Number.isFinite(Number(token.value)))return Number(token.value);
 if(/^[A-Za-z_][A-Za-z0-9_+\-*/(). ]*$/.test(token.value)&&token.value.length<=256)return token.value.trim();
 throw new Error(usage);
}
/** Runs a feature evaluation on a trial node so a bad value fails before the commit, as the dialog's preview does. */
function check<T>(evaluate:()=>T):T{try{return evaluate();}catch(error){throw new Error(error instanceof FeatureEvaluationError?error.diagnostic.message:error instanceof Error?error.message:String(error));}}

/** Every recorded source with the bodies that use it, then what the licences ask for. */
export function formatLicences(doc:CadDocument):string{
 const records=recordedSources(doc,doc.roots);
 if(!records.length)return t('No sources are recorded. Bodies you import without one need a look at their licence.');
 const terms=exportTerms(doc,doc.roots);
 return [...records.map(r=>t`${r.asset.title} · ${r.asset.licence.spdx} · ${r.asset.author} (used by ${doc.roots.filter(id=>recordedSources(doc,[id]).some(x=>x.id===r.id)).map(id=>doc.nodes[id].name).join(', ')})`),...terms.obligations,...terms.conflicts].join('\n');
}
function bodyId(doc:CadDocument,value:string):string{
 if(doc.roots.includes(value))return value;
 const matches=doc.roots.filter(id=>doc.nodes[id].name===value);
 if(matches.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${value}`);
 return matches[0];
}
/** Named bodies (`all` for every top-level body), or the selected top-level bodies when none are named. */
function bodiesFrom(session:CadSession,tokens:readonly CommandToken[]):string[]{
 const doc=session.state.document;
 if(!tokens.length){const ids=session.state.selection.filter(id=>doc.roots.includes(id));if(!ids.length)throw new Error(t('Select top-level bodies, or name them'));return ids;}
 if(tokens.length===1&&isWord(tokens[0],'all'))return [...doc.roots];
 return [...new Set(tokens.map(token=>bodyId(doc,token.value)))];
}
/** One body: the named one, or the one selected top-level body. */
function oneBody(session:CadSession,token:CommandToken|undefined,message:string):string{
 const doc=session.state.document;
 if(token)return bodyId(doc,token.value);
 const selected=session.state.selection.filter(id=>doc.roots.includes(id));
 if(selected.length!==1)throw new Error(message);
 return selected[0];
}
const invocationOf=(name:string,words:readonly string[])=>[name,...words].join(' ');

/**
 * Parses one edit command line (`tail` is everything after the command word). Throws the usage
 * when the line does not parse; nothing changes until `run`.
 */
export function parseEditCommand(session:CadSession,name:EditCommandName,tail:string):EditCommand{
 const tokens=commandTokens(tail),doc=session.state.document;
 if(name==='union'||name==='subtract'||name==='intersect'){
  // Named bodies or the selection; subtract keeps the first as the base, as the editor does.
  const keepTools=tokens.some(token=>isWord(token,'--keep-tool')),rest=tokens.filter(token=>!isWord(token,'--keep-tool'));
  if(keepTools&&name==='union')throw new Error(t('Only cutting and intersecting can keep the tool'));
  const named=rest.length?bodiesFrom(session,rest):undefined,flag=keepTools?['--keep-tool']:[];
  return {invocation:invocationOf(name,[...(named??[]).map(quote),...flag]).trim(),edits:true,run(target){
   const label=t(name==='union'?'Union':name==='subtract'?'Subtract':'Intersect'),inputs=named??target.state.selection.filter(id=>target.state.document.roots.includes(id));
   const before=names(target.state.document,inputs),id=target.combine(name,named??target.state.selection,{keepTools});
   return t`${label}: ${before} → ${target.state.document.nodes[id].name}.`;
  }};
 }
 if(name==='delete'||name==='duplicate'){
  const named=tokens.length?bodiesFrom(session,tokens):undefined;
  return {invocation:named?invocationOf(name,named.map(quote)):name,edits:true,run(target){
   const ids=named??target.state.selection.filter(id=>target.state.document.roots.includes(id)),before=names(target.state.document,ids);
   if(name==='delete'){
    // What goes with the bodies is named in the answer (the same sentence the editor asks with); Undo brings it back.
    let along='';try{along=deletionImpact(target.state.document,ids).sentence;}catch(error){along=unknownDeletionImpact(target.state.document,ids,error).sentence;}
    target.remove(named??target.state.selection);return [t`Deleted ${before}.`,along].filter(Boolean).join(' ');
   }
   target.duplicate(named??target.state.selection);
   return t`Duplicated ${before}: ${names(target.state.document,target.state.selection)}.`;
  }};
 }
 if(name==='dependents'){
  // Read-only: what a delete of these bodies would take along, before deleting.
  const named=tokens.length?bodiesFrom(session,tokens):undefined;
  return {invocation:named?invocationOf(name,named.map(quote)):name,edits:false,run(target){
   const ids=named??target.state.selection.filter(id=>target.state.document.roots.includes(id));
   if(!ids.length)throw new Error(t('Select top-level bodies, or name them'));
   const impact=deletionImpact(target.state.document,ids);
   return impact.sentence?t`Deleting ${names(target.state.document,ids)}: ${impact.sentence}`:t`Deleting ${names(target.state.document,ids)} takes nothing else along.`;
  }};
 }
 if(name==='drop'){
  // The editor drops each selected body so its lowest point rests on Z = 0 (the workplane).
  const ids=bodiesFrom(session,tokens);
  return {invocation:invocationOf('drop',ids.map(quote)),edits:true,async:true,async run(target,host,signal,record){
   if(!host)throw new Error(t('drop needs evaluated geometry; run it in a host that provides it.'));
   const document=target.state.document,bounds=new Map((await host.bounds(document,signal)).map(entry=>[entry.id,entry.bounds]));
   signal?.throwIfAborted();
   if(target.state.document!==document)throw new Error(t('The model changed while measuring. Run the command again.'));
   const updates=ids.filter(id=>document.roots.includes(id)&&bounds.has(id)&&Number.isFinite(bounds.get(id)!.min[2])).map(id=>{
    const transform=structuredClone(document.nodes[id].transform);transform.position[2]-=bounds.get(id)!.min[2];return {id,transform};
   });
   if(!updates.length)throw new Error(t('No body to drop: the named bodies have no evaluated geometry.'));
   const commit=()=>target.transform(updates);
   if(record)record(invocationOf('drop',ids.map(quote)),commit);else commit();
   return t`Dropped ${names(document,updates.map(u=>u.id))} to the workplane.`;
  }};
 }
 if(name==='align'){
  const usage=t('Usage: align <x|y|z> <min|center|max> [all|"name"|id ...].');
  const axisWord=tokens[0]&&!tokens[0].quoted?tokens[0].value.toLowerCase():'';
  const modeWord=tokens[1]&&!tokens[1].quoted?tokens[1].value.toLowerCase():'';
  if(!['x','y','z'].includes(axisWord)||!['min','center','max'].includes(modeWord))throw new Error(usage);
  const axis=axisWord as AlignAxis,mode=modeWord as AlignMode;
  const ids=bodiesFrom(session,tokens.slice(2));
  if(ids.length<2)throw new Error(t('Select or name at least two top-level bodies to align.'));
  const invocation=invocationOf('align',[axis,mode,...ids.map(quote)]);
  return {invocation,edits:true,async:true,async run(target,host,signal,record){
   if(!host)throw new Error(t('align needs evaluated geometry; run it in a host that provides it.'));
   const document=target.state.document,bounds=new Map((await host.bounds(document,signal)).map(entry=>[entry.id,entry.bounds]));
   signal?.throwIfAborted();
   if(target.state.document!==document)throw new Error(t('The model changed while measuring. Run the command again.'));
   const boxes=ids.filter(id=>document.roots.includes(id)&&bounds.has(id)).map(id=>({id,min:bounds.get(id)!.min,max:bounds.get(id)!.max}));
   if(boxes.length<2)throw new Error(t('At least two bodies with evaluated geometry are needed to align.'));
   const k=axisIndex(axis),offsets=computeAlignOffsets(boxes,axis,mode);
   const updates=boxes.map(b=>{const transform=structuredClone(document.nodes[b.id].transform);transform.position[k]+=offsets.get(b.id)??0;return {id:b.id,transform};});
   const commit=()=>target.transform(updates);
   if(record)record(invocation,commit);else commit();
   return t`Aligned ${names(document,boxes.map(b=>b.id))} on ${axis.toUpperCase()} (${mode}).`;
  }};
 }
 if(name==='distribute'){
  const usage=t('Usage: distribute <x|y|z> [gaps|centers] [all|"name"|id ...].');
  const axisWord=tokens[0]&&!tokens[0].quoted?tokens[0].value.toLowerCase():'';
  if(!['x','y','z'].includes(axisWord))throw new Error(usage);
  const axis=axisWord as AlignAxis;
  let rest=tokens.slice(1),mode:DistributeMode='gaps';
  if(rest[0]&&!rest[0].quoted&&['gaps','centers'].includes(rest[0].value.toLowerCase())){mode=rest[0].value.toLowerCase() as DistributeMode;rest=rest.slice(1);}
  const ids=bodiesFrom(session,rest);
  if(ids.length<3)throw new Error(t('Select or name at least three top-level bodies to distribute.'));
  const invocation=invocationOf('distribute',[axis,mode,...ids.map(quote)]);
  return {invocation,edits:true,async:true,async run(target,host,signal,record){
   if(!host)throw new Error(t('distribute needs evaluated geometry; run it in a host that provides it.'));
   const document=target.state.document,bounds=new Map((await host.bounds(document,signal)).map(entry=>[entry.id,entry.bounds]));
   signal?.throwIfAborted();
   if(target.state.document!==document)throw new Error(t('The model changed while measuring. Run the command again.'));
   const boxes=ids.filter(id=>document.roots.includes(id)&&bounds.has(id)).map(id=>({id,min:bounds.get(id)!.min,max:bounds.get(id)!.max}));
   if(boxes.length<3)throw new Error(t('At least three bodies with evaluated geometry are needed to distribute.'));
   const k=axisIndex(axis),offsets=computeDistributeOffsets(boxes,axis,mode);
   const updates=boxes.map(b=>{const transform=structuredClone(document.nodes[b.id].transform);transform.position[k]+=offsets.get(b.id)??0;return {id:b.id,transform};});
   const commit=()=>target.transform(updates);
   if(record)record(invocation,commit);else commit();
   return t`Distributed ${names(document,boxes.map(b=>b.id))} along ${axis.toUpperCase()} (${mode}).`;
  }};
 }
 if(name==='distance'){
  const usage=t('Usage: distance <x1,y1,z1> <x2,y2,z2> | distance "bodyA" "bodyB".');
  if(tokens.length!==2)throw new Error(usage);
  const parseVec=(tok:CommandToken):[number,number,number]|undefined=>{
   const parts=tok.value.split(',');
   if(parts.length!==3||!parts.every(p=>numberPattern.test(p.trim())))return undefined;
   return parts.map(p=>Number(p.trim())) as [number,number,number];
  };
  const p1=parseVec(tokens[0]),p2=parseVec(tokens[1]);
  const fmt=(v:number)=>String(Number(v.toFixed(4))+0);
  if(p1&&p2){
   const m=measurePointDistance(p1,p2);
   return {invocation:invocationOf('distance',[p1.join(','),p2.join(',')]),edits:false,run:()=>t`Distance: ${fmt(m.distance)} mm (ΔX ${fmt(m.dx)}, ΔY ${fmt(m.dy)}, ΔZ ${fmt(m.dz)} mm).`};
  }
  const idA=bodyId(doc,tokens[0].value),idB=bodyId(doc,tokens[1].value);
  return {invocation:invocationOf('distance',[quote(idA),quote(idB)]),edits:false,async:true,async run(target,host,signal){
   if(!host)throw new Error(t('distance between bodies needs evaluated geometry; run it in a host that provides it.'));
   const document=target.state.document,bounds=new Map((await host.bounds(document,signal)).map(e=>[e.id,e.bounds]));
   signal?.throwIfAborted();
   const bA=bounds.get(idA),bB=bounds.get(idB);
   if(!bA||!bB)throw new Error(t('Both bodies must have evaluated geometry to measure their distance.'));
   const m=measureBoxDistance({id:idA,min:bA.min,max:bA.max},{id:idB,min:bB.min,max:bB.max});
   return t`${document.nodes[idA].name} to ${document.nodes[idB].name}: center distance ${fmt(m.distance)} mm (ΔX ${fmt(m.dx)}, ΔY ${fmt(m.dy)}, ΔZ ${fmt(m.dz)} mm) · box clearance ${fmt(m.clearance)} mm.`;
  }};
 }
 if(name==='text'){
  const usage=t('Usage: text "<label>" [size] [height] [--font sans|serif|mono] [--name "name"].');
  if(!tokens.length)throw new Error(usage);
  const label=tokens[0].value.trim();
  if(!label||[...label].length>48||/[\u0000-\u001f]/.test(label))throw new Error(t('Enter 1–48 printable characters for 3D text.'));
  let size=12,height=3,font:'sans'|'serif'|'mono'='sans',customName:string|undefined;
  const nums:number[]=[];
  for(let i=1;i<tokens.length;i++){
   const tok=tokens[i];
   if(!tok.quoted&&tok.value.toLowerCase()==='--font'){
    const f=tokens[++i]?.value.toLowerCase();
    if(f!=='sans'&&f!=='serif'&&f!=='mono')throw new Error(usage);
    font=f;
   }else if(!tok.quoted&&tok.value.toLowerCase()==='--name'){
    const n=tokens[++i]?.value.trim();
    if(!n)throw new Error(usage);
    customName=n;
   }else if(!tok.quoted&&numberPattern.test(tok.value)){
    const v=Number(tok.value);
    if(!(v>=0.5&&v<=5000))throw new Error(usage);
    nums.push(v);
   }else throw new Error(usage);
  }
  if(nums.length>2)throw new Error(usage);
  if(nums[0]!==undefined)size=nums[0];
  if(nums[1]!==undefined)height=nums[1];
  const source=`return extrudeProfile(${height}, text2d(${JSON.stringify(label)}, ${size}, ${JSON.stringify(font)}, "center", "center", 1, 8));`;
  const invocation=invocationOf('text',[quote(label),String(size),String(height),'--font',font,...(customName?['--name',quote(customName)]:[])]);
  return {invocation,edits:true,run(target){
   const id=target.addCode({version:1,language:'brickwright-cad-script',parameters:{},source},customName??label);
   return t`Added 3D text ${target.state.document.nodes[id].name} (${size} mm, height ${height} mm, ${font}).`;
  }};
 }
 if(name==='convert-solid'){
  const usage=t('Usage: convert-solid ["name"|id].');
  if(tokens.length>1)throw new Error(usage);
  const source=oneBody(session,tokens[0],t('Select one imported triangle mesh body to convert.'));
  const invocation=invocationOf('convert-solid',[quote(source)]);
  return {invocation,edits:true,run(target){
   const oldName=target.state.document.nodes[source]?.name??source;
   const madeId=target.convertMeshToSolid(source);
   return t`Converted prismatic mesh ${oldName} into an editable solid (${target.state.document.nodes[madeId].name}): Round, Bevel, Hollow and STEP export are now available.`;
  }};
 }
 if(name==='loft'){
  const usage=t('Usage: loft "Sketch1" "Sketch2" ["Sketch3" …] [--step <mm> | --heights z0,z1,…] [--smooth] [--name "name"].');
  const sketchNames:string[]=[];let step=20,heights:number[]|undefined,smooth=false,customName:string|undefined;
  for(let i=0;i<tokens.length;i++){
   const tok=tokens[i];
   if(!tok.quoted&&tok.value.toLowerCase()==='--step'){
    const v=Number(tokens[++i]?.value);if(!(v>0&&v<=10000))throw new Error(usage);step=v;
   }else if(!tok.quoted&&tok.value.toLowerCase()==='--heights'){
    const raw=(tokens[++i]?.value??'').split(',').map(s=>Number(s.trim()));
    if(raw.length<2||raw.some(v=>!Number.isFinite(v)))throw new Error(usage);
    heights=raw;
   }else if(!tok.quoted&&tok.value.toLowerCase()==='--smooth'){smooth=true;}
   else if(!tok.quoted&&tok.value.toLowerCase()==='--name'){customName=tokens[++i]?.value.trim();if(!customName)throw new Error(usage);}
   else sketchNames.push(tok.value);
  }
  if(sketchNames.length<2)throw new Error(usage);
  const resolveSketch=(label:string)=>{
   const all=Object.values(doc.sketches??{});
   if(doc.sketches?.[label])return label;
   const matches=all.filter(s=>s.name===label);
   if(matches.length!==1)throw new Error(t`Choose one existing sketch ID or unique name: ${label}`);
   return matches[0].id;
  };
  const ids=sketchNames.map(resolveSketch);
  const zList=heights??ids.map((_,i)=>i*step);
  const built=buildSketchLoftSource(doc,ids,zList,smooth);
  const invocation=invocationOf('loft',[...ids.map(quote),'--heights',zList.join(','),...(smooth?['--smooth']:[]),...(customName?['--name',quote(customName)]:[])]);
  return {invocation,edits:true,run(target){
   const madeId=target.addCode({version:built.version,language:'brickwright-cad-script',parameters:{},source:built.source},customName??t('Loft'));
   return t`Lofted ${ids.length} sketches into ${target.state.document.nodes[madeId].name}.`;
  }};
 }
 if(name==='thread'||name==='coil')return parseHelixCommand(session,name,tail);
 if(name==='rib')return parseRibCommand(session,tail);
 if(name==='sweep-path'||name==='pipe'){
  const pipe=name==='pipe',usage=pipe?t('Usage: pipe [edit "Pipe"] "PathSketch" <diameter mm> [--wall <mm>] [--name "name"].'):t('Usage: sweep-path [edit "Sweep"] "ProfileSketch" "PathSketch" [--twist <deg>] [--scale <factor>] [--name "name"].');
  const names2:string[]=[];let twist:FeatureScalar=0,scale:FeatureScalar=1,wall:FeatureScalar|undefined,customName:string|undefined;
  const editing=isWord(tokens[0],'edit')?bodyId(doc,tokens[1]?.value??''):undefined;if(editing&&!sweepOf(doc.nodes[editing]))throw new Error(t('Select a pipe or sweep that follows a line'));
  for(let i=editing?2:0;i<tokens.length;i++){
   const tok=tokens[i],flag=tok.quoted?'':tok.value.toLowerCase(),number=(least:number,most:number,unit?:'deg'|'scalar'):FeatureScalar=>{const text=tokens[++i]?.value;if(!text)throw new Error(usage);const raw=Number.isFinite(Number(text))?Number(text):text,v=featureValue(raw,doc,unit);if(!(v>=least&&v<=most))throw new Error(usage);return raw;};
   // Sweeps were made of so many straight pieces before document version 88; recorded commands still say how many.
   if(flag==='--steps'&&!pipe)number(2,64);
   else if(flag==='--twist'&&!pipe)twist=number(-36000,36000,'deg');
   else if(flag==='--scale'&&!pipe)scale=number(.01,100,'scalar');
   else if(flag==='--wall'&&pipe)wall=number(.01,50000);
   else if(flag==='--name'){customName=tokens[++i]?.value.trim();if(!customName)throw new Error(usage);}
   else if(flag.startsWith('--'))throw new Error(usage);
   else names2.push(tok.value);
  }
  if(names2.length!==2)throw new Error(usage);
  const resolveSketch=(label:string)=>{
   const all=Object.values(doc.sketches??{});
   if(doc.sketches?.[label])return label;
   const matches=all.filter(s=>s.name===label);
   if(matches.length!==1)throw new Error(t`Choose one existing sketch ID or unique name: ${label}`);
   return matches[0].id;
  };
  const pathId=resolveSketch(names2[pipe?0:1]),profileId=pipe?undefined:resolveSketch(names2[0]),diameter:FeatureScalar=pipe?Number.isFinite(Number(names2[1]))?Number(names2[1]):names2[1]:0;
  const inputs:SweepInputs=profileId===undefined?{path:pathId,diameter,...(wall===undefined?{}:{wall})}:{path:pathId,profile:profileId,twist,scale};
  const pathSketch=doc.sketches![pathId];
  const needsFaceFrame=isFacePlane(pathSketch.plane)&&(!pathSketch.plane.frame||faceSketchBehind(doc,pathId));
  if(isFacePlane(pathSketch.plane)&&pathSketch.plane.at)throw new Error(t('A sketch on a curved face cannot be used as a path.'));
  if(!needsFaceFrame)check(()=>sweepSource(doc,inputs));
  const named=customName?['--name',quote(customName)]:[];
  const invocation=profileId===undefined?invocationOf('pipe',[...(editing?['edit',quote(editing)]:[]),quote(pathId),formatScalar(diameter),...(wall===undefined?[]:['--wall',formatScalar(wall)]),...named]):invocationOf('sweep-path',[...(editing?['edit',quote(editing)]:[]),quote(profileId),quote(pathId),...(twist?['--twist',formatScalar(twist)]:[]),...(scale!==1?['--scale',formatScalar(scale)]:[]),...named]);
  if(needsFaceFrame){
   return {invocation,edits:true,async:true,async run(target,_host,signal,record,exact){
    if(!exact)throw new Error(t('A sketch on a face needs the exact kernel to locate its face first.'));
    const revision=target.state.revision,{frame,kernel}=await resolveFaceSketchFrame(target.state.document,exact,pathId,signal);
    if(target.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
    const now=target.state.document,cur=now.sketches![pathId],trial:CadDocument={...now,sketches:{...now.sketches,[pathId]:{...cur,plane:{...(cur.plane as Extract<typeof cur.plane,{face:string}>),frame}}}};
    check(()=>sweepSource(trial,inputs));
    const frames=new Map<string,SketchFaceFrame>([[pathId,frame]]);
    const commit=()=>target.withKernel(kernel,()=>{if(editing)target.editSweep(editing,inputs,customName,frames);return editing??target.addSweep(inputs,customName,[],frames);});
    const madeId=record?record(invocation,commit):commit(),made=target.state.document.nodes[madeId].name,along=cur.name;
    return profileId===undefined?t`Made ${made} along ${along}.`:t`Swept ${now.sketches![profileId].name} along ${along} into ${made}.`;
   }};
  }
  return {invocation,edits:true,run(target){
   if(editing)target.editSweep(editing,inputs,customName);const madeId=editing??target.addSweep(inputs,customName),made=target.state.document.nodes[madeId].name,along=doc.sketches![pathId].name;
   return profileId===undefined?t`Made ${made} along ${along}.`:t`Swept ${doc.sketches![profileId].name} along ${along} into ${made}.`;
  }};
 }
 if(name==='datum-plane'){
  const usage=t('Usage: datum-plane add <XY|XZ|YZ> [--offset <mm>] [--tilt-x <deg>] [--tilt-y <deg>] [--tilt-z <deg>] [--name "name"] | datum-plane list | datum-plane delete <name|id>.');
  const sub=tokens[0]?.value.toLowerCase();
  if(sub==='list'){
   if(tokens.length>1)throw new Error(usage);
   const list=Object.values(doc.datumPlanes??{});
   return {invocation:'datum-plane list',edits:false,run(){
    if(!list.length)return t('No datum planes in this model.');
    return list.map(p=>`${p.name} (${p.id}): ${p.base} offset ${p.offset} mm`+(p.angleX||p.angleY||p.angleZ?` tilt [${p.angleX??0}, ${p.angleY??0}, ${p.angleZ??0}]°`:'')).join('\n');
   }};
  }
  if(sub==='delete'){
   if(tokens.length!==2)throw new Error(usage);
   const key=tokens[1].value,all=Object.values(doc.datumPlanes??{});
   const found=doc.datumPlanes?.[key]??all.find(p=>p.name===key);
   if(!found)throw new Error(t`Datum plane not found: ${key}`);
   return {invocation:invocationOf('datum-plane',['delete',quote(found.id)]),edits:true,run(target){
    target.deleteDatumPlane(found.id);
    return t`Deleted datum plane ${found.name}.`;
   }};
  }
  if(sub==='add'){
   const baseWord=tokens[1]?.value.toUpperCase();
   if(baseWord!=='XY'&&baseWord!=='XZ'&&baseWord!=='YZ')throw new Error(usage);
   const base=baseWord as SketchPlane;
   let offset:FeatureScalar=0,angleX:FeatureScalar|undefined,angleY:FeatureScalar|undefined,angleZ:FeatureScalar|undefined,planeName:string|undefined;
   for(let i=2;i<tokens.length;i++){
    const tok=tokens[i];
    if(tok.value==='--offset'&&tokens[i+1]){offset=scalar(tokens[++i],usage);}
    else if(tok.value==='--tilt-x'&&tokens[i+1]){angleX=scalar(tokens[++i],usage);}
    else if(tok.value==='--tilt-y'&&tokens[i+1]){angleY=scalar(tokens[++i],usage);}
    else if(tok.value==='--tilt-z'&&tokens[i+1]){angleZ=scalar(tokens[++i],usage);}
    else if(tok.value==='--name'&&tokens[i+1]){planeName=tokens[++i].value;}
    else throw new Error(usage);
   }
   const args=['add',base,'--offset',formatScalar(offset),...(angleX!==undefined?['--tilt-x',formatScalar(angleX)]:[]),...(angleY!==undefined?['--tilt-y',formatScalar(angleY)]:[]),...(angleZ!==undefined?['--tilt-z',formatScalar(angleZ)]:[]),...(planeName?['--name',quote(planeName)]:[])];
   return {invocation:invocationOf('datum-plane',args),edits:true,run(target){
    const id=target.addDatumPlane({base,offset,angleX,angleY,angleZ,name:planeName});
    const created=target.state.document.datumPlanes![id];
    return t`Added datum plane ${created.name} (${created.base} offset ${String(created.offset)} mm).`;
   }};
  }
  throw new Error(usage);
 }
 if(name==='step'){
  const usage=t('Usage: step list ["body"] | step suppress <stepId> | step unsuppress <stepId> | step move <stepId> <earlier|later|to <number>>.');
  const sub=tokens[0]?.value.toLowerCase();
  if(sub==='list'){
   const rootId=oneBody(session,tokens[1],usage);
   const steps=bodySteps(doc,rootId);
   return {invocation:invocationOf('step',['list',quote(rootId)]),edits:false,run(){
    return steps.map(s=>`${s.step}. ${s.name} (${s.kind}, ${s.id})${s.suppressed?' [suppressed]':''}`).join('\n');
   }};
  }
  if(sub==='suppress'||sub==='unsuppress'){
   if(tokens.length!==2)throw new Error(usage);
   const stepId=tokens[1].value,suppressed=sub==='suppress';
   if(!doc.nodes[stepId])throw new Error(t`Step not found: ${stepId}`);
   return {invocation:invocationOf('step',[sub,quote(stepId)]),edits:true,run(target){
    target.setFeatureSuppressed(stepId,suppressed);
    const label=target.state.document.nodes[stepId]?.name??stepId;
    return suppressed?t`Suppressed feature step ${label}.`:t`Unsuppressed feature step ${label}.`;
   }};
  }
  if(sub==='move'){
   const stepId=tokens[1]?.value,dir=tokens[2]?.value.toLowerCase();
   if(dir==='to'&&tokens.length===4&&stepId&&/^\d+$/.test(tokens[3].value)){
    const to=Number(tokens[3].value);if(!doc.nodes[stepId])throw new Error(t`Step not found: ${stepId}`);
    return {invocation:invocationOf('step',['move',quote(stepId),'to',String(to)]),edits:true,run(target){target.moveFeatureStep(stepId,to-1);return t`${target.state.document.nodes[stepId].name} is step ${to} of ${stepChain(target.state.document,stepId).length} now.`;}};
   }
   if(tokens.length!==3||!stepId||(dir!=='earlier'&&dir!=='later'))throw new Error(usage);
   if(!doc.nodes[stepId])throw new Error(t`Step not found: ${stepId}`);
   return {invocation:invocationOf('step',['move',quote(stepId),dir]),edits:true,run(target){
    target.reorderFeatureStep(stepId,dir as 'earlier'|'later');
    const label=target.state.document.nodes[stepId]?.name??stepId;
    return dir==='earlier'?t`Moved feature step ${label} earlier.`:t`Moved feature step ${label} later.`;
   }};
  }
  throw new Error(usage);
 }
 if(name==='project-sketch'){
  const usage=t('Usage: project-sketch <sketch> <XY|XZ|YZ|datum> [--offset <mm>] [--extrude <mm>] [--name "name"].');
  if(tokens.length<2)throw new Error(usage);
  const srcKey=tokens[0].value,allSk=Object.values(doc.sketches??{});
  const src=doc.sketches?.[srcKey]??allSk.find(s=>s.name===srcKey);
  if(!src)throw new Error(t`Sketch not found: ${srcKey}`);
  const targetPlane=resolvePlaneChoice(doc,tokens[1].value);
  let offsetMm=0,extrudeMm=0,customName:string|undefined;
  for(let i=2;i<tokens.length;i++){
   const tok=tokens[i];
   if(tok.value==='--offset'&&tokens[i+1]){const n=Number(tokens[++i].value);if(!Number.isFinite(n))throw new Error(usage);offsetMm=n;}
   else if(tok.value==='--extrude'&&tokens[i+1]){const n=Number(tokens[++i].value);if(!Number.isFinite(n)||n<=0)throw new Error(usage);extrudeMm=n;}
   else if(tok.value==='--name'&&tokens[i+1]){customName=tokens[++i].value;}
   else throw new Error(usage);
  }
  const profile=buildProjectedSketchProfile(doc,src.id,offsetMm);
  const args=[quote(src.id),quote(tokens[1].value),...(offsetMm?['--offset',String(offsetMm)]:[]),...(extrudeMm?['--extrude',String(extrudeMm)]:[]),...(customName?['--name',quote(customName)]:[])];
  return {invocation:invocationOf('project-sketch',args),edits:true,run(target){
   const label=customName??`${src.name} projected`;
   if(extrudeMm>0){
    const made=target.addSketchExtrusion(profile,{name:label,plane:targetPlane,distance:extrudeMm});
    return t`Projected ${src.name} and extruded ${target.state.document.nodes[made].name}.`;
   }
   const madeSk=target.addSketch(profile,{name:label,plane:targetPlane});
   return t`Projected ${src.name} into sketch ${target.state.document.sketches![madeSk].name}.`;
  }};
 }
 if(name==='extrude-sketch'){
  const usage=t('Usage: extrude-sketch <sketch> <distance> [--symmetric].');
  if(tokens.length<2)throw new Error(usage);
  const srcKey=tokens[0].value,allSk=Object.values(doc.sketches??{});
  const src=doc.sketches?.[srcKey]??allSk.find(s=>s.name===srcKey);
  if(!src)throw new Error(t`Sketch not found: ${srcKey}`);
  const distance=scalar(tokens[1],usage);
  let symmetric=false;
  for(let i=2;i<tokens.length;i++){
   if(tokens[i].value==='--symmetric')symmetric=true;
   else throw new Error(usage);
  }
  return {invocation:invocationOf('extrude-sketch',[quote(src.id),formatScalar(distance),...(symmetric?['--symmetric']:[])]),edits:true,run(target){
   const made=target.extrudeSketch(src.id,{distance,symmetric});
   return t`Extruded shared sketch ${src.name} into ${target.state.document.nodes[made].name}.`;
  }};
 }
 if(name==='review'){
  if(tokens.length)throw new Error(t('Usage: review.'));
  return {invocation:'review',edits:false,run(target){
   return formatModelReview(reviewDocument(target.state.document));
  }};
 }
 if(name==='mirror'){
  const usage=t('Usage: mirror ["name"|id] <yz|xz|xy> [offset].');
  let i=0;
  const source=tokens[0]&&!isWord(tokens[0],'yz','xz','xy')?oneBody(session,tokens[i++],usage):oneBody(session,undefined,t('Select one top-level body to mirror'));
  const planeWord=tokens[i++]?.value.toUpperCase();
  if(planeWord!=='YZ'&&planeWord!=='XZ'&&planeWord!=='XY')throw new Error(usage);
  const plane=planeWord as SketchPlane,offset=i<tokens.length?scalar(tokens[i++],usage):0;
  if(i<tokens.length)throw new Error(usage);
  check(()=>evaluateMirror({kind:'mirror',id:'mirror',source,plane,offset},doc));
  const invocation=invocationOf('mirror',[quote(source),plane.toLowerCase(),formatScalar(offset)]);
  return {invocation,edits:true,run(target){
   const sourceName=target.state.document.nodes[source]?.name??source,id=target.mirrorBody(source,{plane,offset});
   return t`Mirrored ${sourceName} across ${plane} at ${String(offset)} mm: ${target.state.document.nodes[id].name}.`;
  }};
 }
 if(name==='pattern'){
  const usage=t('Usage: pattern ["name"|id] linear <x|y|z> <count> <spacing> [grid <axis> <count> <spacing>] | pattern ["name"|id] circular <x|y|z> <count> [sweep <deg>] [center <a>,<b>] | pattern ["name"|id] path <"line"> <count> [spacing <mm>] [start <mm>] [reverse] [upright] | pattern ["name"|id] points <"sketch"> <all|point-id|X,Y> … .');
  let i=0;
  const source=tokens[0]&&!isWord(tokens[0],'linear','circular','path','points')?oneBody(session,tokens[i++],usage):oneBody(session,undefined,t('Select one top-level body to pattern'));
  if(isWord(tokens[i],'path','points')){
   const mode=isWord(tokens[i],'points')?'points':'path',label=tokens[i+1]?.value,all=Object.values(doc.sketches??{});
   if(!label)throw new Error(usage);
   const matches=all.filter(sketch=>sketch.id===label),named=matches.length?matches:all.filter(sketch=>sketch.name===label);
   if(named.length!==1)throw new Error(t`Choose one existing sketch ID or unique name: ${label}`);
   const sketch=named[0],sketchId=sketch.id,words:string[]=[];
   let settings:PathPatternSettings|ReturnType<typeof pointPatternSettings>;
   if(mode==='points'){
    if(sketch.profile.kind!=='drawing')throw new Error(t('Choose a drawn sketch for the copies'));
    const points=sketch.profile.points,refs=tokens.slice(i+2);
    const selected=refs.length===1&&isWord(refs[0],'all')?Object.keys(points):refs.map(ref=>{
     if(Object.hasOwn(points,ref.value))return ref.value;
     const coords=ref.value.split(',').map(part=>part.trim()),pos=coords.map(Number);
     const found=coords.length===2&&coords.every(Boolean)?Object.entries(points).filter(([,at])=>Math.hypot(at[0]-pos[0],at[1]-pos[1])<=.002):[];
     if(found.length!==1)throw new Error(t`Choose one sketch point ID or unique X,Y position: ${ref.value}`);
     return found[0][0];
    });
    if(new Set(selected).size!==selected.length)throw new Error(t('Choose each sketch point only once'));
    settings=pointPatternSettings(sketchId,selected);
    words.push(...selected.map(quote));
   }else{
    settings={mode:'path',path:sketchId,count:scalar(tokens[i+2],usage)};
    words.push(formatScalar(settings.count));
    for(i+=3;i<tokens.length;i++){
     if(isWord(tokens[i],'spacing')||isWord(tokens[i],'start')){const key=tokens[i].value.toLowerCase() as 'spacing'|'start';settings[key]=scalar(tokens[++i],usage);words.push(key,formatScalar(settings[key]!));}
     else if(isWord(tokens[i],'reverse')){settings.reverse=true;words.push('reverse');}
     else if(isWord(tokens[i],'upright')){settings.fixed=true;words.push('upright');}
     else throw new Error(usage);
    }
   }
   if(isFacePlane(sketch.plane)&&sketch.plane.at)throw new Error(mode==='path'?t('A sketch on a curved face cannot be used as a path.'):t('Sketch-point patterns require a flat sketch'));
   const needsFaceFrame=isFacePlane(sketch.plane)&&(!sketch.plane.frame||faceSketchBehind(doc,sketchId));
   const invocation=invocationOf('pattern',[quote(source),mode,quote(sketchId),...words]);
   const summary=(target:CadSession,id:string)=>{
    const sourceName=target.state.document.nodes[source]?.name??source,output=target.state.document.nodes[id].name;
    return settings.mode==='path'?t`Patterned ${sourceName} along ${sketch.name} (${String(settings.count)} instances): ${output}.`
     :t`Patterned ${sourceName} at ${settings.points.length} points of ${sketch.name}: ${output}.`;
   };
   if(needsFaceFrame){
    return {invocation,edits:true,async:true,async run(target,_host,signal,record,exact){
     if(!exact)throw new Error(t('A sketch on a face needs the exact kernel to locate its face first.'));
     const revision=target.state.revision,{frame,kernel}=await resolveFaceSketchFrame(target.state.document,exact,sketchId,signal);
     if(target.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
     const now=target.state.document,cur=now.sketches![sketchId],trial:CadDocument={...now,sketches:{...now.sketches,[sketchId]:{...cur,plane:{...(cur.plane as Extract<typeof cur.plane,{face:string}>),frame}}}};
     check(()=>evaluatePattern({kind:'pattern',id:'pattern',source,pattern:settings},trial));
     const frames=new Map<string,SketchFaceFrame>([[sketchId,frame]]);
     const commit=()=>target.withKernel(kernel,()=>target.patternBody(source,settings,frames));
     return summary(target,record?record(invocation,commit):commit());
    }};
   }
   check(()=>evaluatePattern({kind:'pattern',id:'pattern',source,pattern:settings},doc));
   return {invocation,edits:true,run(target){
    return summary(target,target.patternBody(source,settings));
   }};
  }
  const mode=tokens[i++]?.value.toLowerCase(),axisWord=tokens[i++]?.value.toUpperCase();
  if(mode!=='linear'&&mode!=='circular'||axisWord!=='X'&&axisWord!=='Y'&&axisWord!=='Z')throw new Error(usage);
  const axis=axisWord as 'X'|'Y'|'Z',count=scalar(tokens[i++],usage);
  let settings:Extract<PatternSettings,{mode:'linear'|'circular'}>;
  if(mode==='linear'){
   settings={axis,count,mode:'linear',spacing:scalar(tokens[i++],usage)};
   if(isWord(tokens[i],'grid')){
    const axis2=tokens[++i]?.value.toUpperCase();
    if(axis2!=='X'&&axis2!=='Y'&&axis2!=='Z')throw new Error(usage);
    i++;
    settings={...settings,axis2,count2:scalar(tokens[i++],usage),spacing2:scalar(tokens[i++],usage)};
   }
  }
  else{
   // The editor's defaults: a full turn about the axis through the origin.
   let sweep:FeatureScalar=360,center:[FeatureScalar,FeatureScalar]=[0,0];
   while(i<tokens.length){
    if(isWord(tokens[i],'sweep')){sweep=scalar(tokens[i+1],usage);i+=2;}
    else if(isWord(tokens[i],'center','centre')){const parts=tokens[i+1]?.value.split(',');if(parts?.length!==2)throw new Error(usage);center=parts.map(part=>scalar({value:part.trim(),quoted:tokens[i+1].quoted,start:0,end:0},usage)) as [FeatureScalar,FeatureScalar];i+=2;}
    else throw new Error(usage);
   }
   settings={axis,count,mode:'circular',sweep,center};
  }
  if(i<tokens.length)throw new Error(usage);
  const evaluated=check(()=>evaluatePattern({kind:'pattern',id:'pattern',source,pattern:settings},doc));
  const words=settings.mode==='linear'?[formatScalar(settings.spacing)]:['sweep',formatScalar(settings.sweep),'center',settings.center.map(v=>typeof v==='number'?formatScalar(v):v).join(',')];
  let instances=count;
  if(settings.mode==='linear'&&settings.axis2!==undefined&&settings.count2!==undefined&&settings.spacing2!==undefined){
   words.push('grid',settings.axis2.toLowerCase(),formatScalar(settings.count2),formatScalar(settings.spacing2));
   instances=evaluated.count;
  }
  return {invocation:invocationOf('pattern',[quote(source),mode,axis.toLowerCase(),formatScalar(count),...words]),edits:true,run(target){
   const sourceName=target.state.document.nodes[source]?.name??source,id=target.patternBody(source,settings);
   return t`Patterned ${sourceName} (${mode}, ${axis}, ${String(instances)} instances): ${target.state.document.nodes[id].name}.`;
  }};
 }
 if(name==='revolve'){
  const usage=t('Usage: revolve <sketch ID or "name"> [angle] [axis <offset>|line [<curve ID or @X,Y>]].');
  if(!tokens.length)throw new Error(usage);
  const sketches=Object.values(doc.sketches??{}),target=tokens[0].value,byId=sketches.find(sketch=>sketch.id===target),matches=byId?[byId]:sketches.filter(sketch=>sketch.name===target);
  if(matches.length!==1||isOpenProfile(matches[0].profile))throw new Error(t('Choose one closed sketch by ID or unique name.'));
  const sketch=matches[0],sketchId=sketch.id;
  if(isFacePlane(sketch.plane)&&sketch.plane.at)throw new Error(t('Only a closed sketch on a flat face can be revolved.'));
  let i=1,angle:FeatureScalar=360,axisOffset:FeatureScalar|undefined,axisCurve:string|undefined;
  // Keep the unquoted parameter name accepted by revolve before line axes were introduced.
  const lineAngle=isWord(tokens[i],'line')&&Object.hasOwn(doc.parametric?.parameters??{},tokens[i].value)&&
   (tokens.length===2||tokens.length===4&&isWord(tokens[2],'axis')&&!isWord(tokens[3],'line'));
  if(i<tokens.length&&(lineAngle||!isWord(tokens[i],'axis','line')))angle=scalar(tokens[i++],usage);
  if(isWord(tokens[i],'axis')){
   if(isWord(tokens[i+1],'line')){
    i+=2;
    if(i<tokens.length)axisCurve=tokens[i++].value;
    else{
     const lines=revolveConstructionLines(sketch,doc);
     if(!lines.length)throw new Error(t('The sketch has no valid construction line for a revolve axis.'));
     axisCurve=lines[0].id;
    }
   }else{axisOffset=scalar(tokens[i+1],usage);i+=2;}
  }else if(isWord(tokens[i],'line')){
   i++;
   if(i<tokens.length)axisCurve=tokens[i++].value;
   else{
    const lines=revolveConstructionLines(sketch,doc);
    if(!lines.length)throw new Error(t('The sketch has no valid construction line for a revolve axis.'));
    axisCurve=lines[0].id;
   }
  }
  if(i<tokens.length)throw new Error(usage);
  if(axisCurve?.startsWith('@')){
   const xy=axisCurve.slice(1).split(',');
   if(xy.length!==2||!xy.every(value=>numberPattern.test(value)))throw new Error(usage);
   const profile=sketch.profile,point:[number,number]=[Number(xy[0]),Number(xy[1])];
   const axes=profile.kind==='drawing'?profile.curves.flatMap(curve=>{
    if(curve.kind!=='line'||!curve.construction)return [];
    const nearest=nearestOnDrawn(profile,curve,point);
    return nearest&&nearest.d<=.25?[{id:curve.id,distance:nearest.d}]:[];
   }).sort((a,b)=>a.distance-b.distance):[];
   if(!axes.length||axes.length>1&&axes[1].distance-axes[0].distance<1e-8)
    throw new Error(t('Choose a point on one straight construction line, or give its curve ID.'));
   axisCurve=axes[0].id;
  }
  const options={angle,...(axisOffset===undefined?{}:{axisOffset}),...(axisCurve===undefined?{}:{axisCurve})};
  const turn=typeof angle==='string'&&['axis','line'].includes(angle.toLowerCase())?JSON.stringify(angle):formatScalar(angle);
  const invocation=invocationOf('revolve',[quote(sketchId),turn,...(axisCurve!==undefined?['line',quote(axisCurve)]:axisOffset!==undefined?['axis',formatScalar(axisOffset)]:[])]);
  const needsFaceFrame=isFacePlane(sketch.plane)&&(!sketch.plane.frame||faceSketchBehind(doc,sketchId));
  if(needsFaceFrame){
   return {invocation,edits:true,async:true,async run(target,_host,signal,record,exact){
    if(!exact)throw new Error(t('A sketch on a face needs the exact kernel to locate its face first.'));
    const revision=target.state.revision,{frame,kernel}=await resolveFaceSketchFrame(target.state.document,exact,sketchId,signal);
    if(target.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
    const now=target.state.document,cur=now.sketches![sketchId],trial:CadDocument={...now,sketches:{...now.sketches,[sketchId]:{...cur,plane:{...(cur.plane as Extract<typeof cur.plane,{face:string}>),frame}}}};
    check(()=>evaluateRevolution({kind:'revolution',featureVersion:1,id:'revolution',sketchId,...options},trial));
    const frames=new Map<string,SketchFaceFrame>([[sketchId,frame]]);
    const commit=()=>target.withKernel(kernel,()=>target.revolveSketch(sketchId,options,frames));
    const id=record?record(invocation,commit):commit();
    return t`Revolved ${cur.name} by ${String(angle)}°: ${target.state.document.nodes[id].name}.`;
   }};
  }
  check(()=>evaluateRevolution({kind:'revolution',featureVersion:1,id:'revolution',sketchId,...options},doc));
  return {invocation,edits:true,run(session){
   // As the sketch dialog revolves a saved sketch: the angle, and the axis offset or construction line unless automatic.
   const id=session.revolveSketch(sketchId,options);
   return t`Revolved ${sketch.name} by ${String(angle)}°: ${session.state.document.nodes[id].name}.`;
  }};
 }
 if(name==='rename'){
  const usage=t('Usage: rename ["name"|id] "new name".');
  if(tokens.length!==1&&tokens.length!==2)throw new Error(usage);
  const id=tokens.length===2?bodyId(doc,tokens[0].value):oneBody(session,undefined,t('Select one top-level body to rename')),next=tokens.at(-1)!.value.trim();
  if(!next||next.length>160||/[\u0000-\u001f]/.test(next))throw new Error(t('Enter a name of at most 160 characters.'));
  return {invocation:invocationOf('rename',[quote(id),quote(next)]),edits:true,run(target){
   const before=target.state.document.nodes[id].name;target.update(id,{name:next});
   return t`Renamed ${before} to ${next}.`;
  }};
 }
 if(name==='licence'){
  const usage=t('Usage: licence [list], or licence [all|"name"|id ...] <licence|none> [--title <text>] [--author <name>] [--source <https address>].');
  if(!tokens.length||tokens.length===1&&isWord(tokens[0],'list'))return {invocation:'licence list',edits:false,run:target=>formatLicences(target.state.document)};
  const found=new Map<string,string>(),rest:CommandToken[]=[];
  for(let i=0;i<tokens.length;i++){
   const key=tokens[i].quoted?'':tokens[i].value.toLowerCase();
   if(!key.startsWith('--')){rest.push(tokens[i]);continue;}
   if(!['--title','--author','--source'].includes(key)||found.has(key)||!tokens[i+1])throw new Error(usage);
   found.set(key,tokens[++i].value.trim());
  }
  const last=rest.at(-1);if(!last)throw new Error(usage);
  const ids=bodiesFrom(session,rest.slice(0,-1));
  if(isWord(last,'none'))return {invocation:invocationOf('licence',[...ids.map(quote),'none']),edits:true,run:target=>target.clearRecordedLicence(ids)?t`Removed the recorded licence of ${names(doc,ids)}.`:t('These bodies have no licence you recorded.')};
  const title=found.get('--title')||doc.nodes[ids[0]].name,terms=assertLicenceForImport(last.value,title,{nonCommercial:true});
  const source={title,licence:terms,...(found.get('--author')?{author:found.get('--author')}:{}),...(found.get('--source')?{sourceUrl:found.get('--source')}:{})};
  return {invocation:invocationOf('licence',[...ids.map(quote),quote(terms.id),...[...found].flatMap(([key,value])=>[key,JSON.stringify(value)])]),edits:true,run(target){
   target.recordLicence(ids,source);
   return [t`${names(target.state.document,ids)}: ${terms.id}.`,...exportTerms(target.state.document,ids).obligations].join('\n');
  }};
 }
 if(name==='color'){
  // Each body is one inspector edit, as when its colour swatch changes.
  const usage=t('Usage: color [all|"name"|id ...] <#rrggbb>.'),last=tokens.at(-1);
  if(!last||!/^#?[0-9a-f]{6}$/i.test(last.value))throw new Error(usage);
  const color='#'+last.value.replace(/^#/,'').toLowerCase(),ids=bodiesFrom(session,tokens.slice(0,-1));
  return {invocation:invocationOf('color',[...ids.map(quote),quote(color)]),edits:true,run(target){
   for(const id of ids)target.update(id,{color});
   return t`Coloured ${names(target.state.document,ids)} ${color}.`;
  }};
 }
 if(name==='place'){
  const usage=t('Usage: place <"name"|id> [at X,Y,Z] [rotate RX,RY,RZ] [scale SX,SY,SZ] [color #rrggbb].');
  if(tokens.length<3)throw new Error(usage);
  const id=bodyId(doc,tokens[0].value),node=doc.nodes[id];
  const vec3=(raw:string,positive=false):Vec3=>{const parts=raw.split(',').map(Number);if(parts.length!==3||!parts.every(Number.isFinite)||positive&&parts.some(n=>n<=0))throw new Error(usage);return parts as Vec3;};
  let position:Vec3|undefined,rotation:Vec3|undefined,scale:Vec3|undefined,color:string|undefined;
  for(let i=1;i<tokens.length;i++){
   const k=tokens[i].quoted?'':tokens[i].value.toLowerCase();
   if(i+1>=tokens.length)throw new Error(usage);
   if(k==='at')position=vec3(tokens[++i].value);
   else if(k==='rotate')rotation=vec3(tokens[++i].value);
   else if(k==='scale')scale=vec3(tokens[++i].value,true);
   else if(k==='color'){const v=tokens[++i].value;if(!/^#?[0-9a-f]{6}$/i.test(v))throw new Error(usage);color='#'+v.replace(/^#/,'').toLowerCase();}
   else throw new Error(usage);
  }
  if(!position&&!rotation&&!scale&&!color)throw new Error(usage);
  const parts=[quote(id),...(position?['at',position.join(',')]:[]),...(rotation?['rotate',rotation.join(',')]:[]),...(scale?['scale',scale.join(',')]:[]),...(color?['color',quote(color)]:[])];
  return {invocation:invocationOf('place',parts),edits:true,run(target){
   const cur=target.state.document.nodes[id],transform=structuredClone(cur.transform);
   if(position)transform.position=[...position] as Vec3;
   if(rotation)transform.rotation=[...rotation] as Vec3;
   if(scale)transform.scale=[...scale] as Vec3;
   target.update(id,{transform,...(color?{color}:{})});
   return t`Placed ${node.name}.`;
  }};
 }
 if(name==='material'){
  const ids=physicsMaterials.map(material=>material.id),usage=t`Usage: material [all|"name"|id ...] <${ids.join('|')}>.`,last=tokens.at(-1);
  const material=last&&!last.quoted?physicsMaterials.find(entry=>entry.id===last.value.toLowerCase()):undefined;
  if(!material)throw new Error(usage);
  const bodies=bodiesFrom(session,tokens.slice(0,-1));
  return {invocation:invocationOf('material',[...bodies.map(quote),material.id]),edits:true,run(target){
   target.applyPhysicsMaterial(material.id,bodies);
   return t`Material ${t(material.name)} (${String(material.densityKgM3)} kg/m³): ${names(target.state.document,bodies)}.`;
  }};
 }
 // param: list, set or delete a named parameter (the Parameters panel's table, one row at a time).
 const usage=t('Usage: param [<name> <expression> [mm|deg|scalar] | delete <name> | drive <body> <property> <expression> | release <body> <property>].'),design=doc.parametric;
 if(!tokens.length)return {invocation:'param',edits:false,run(){
  if(!design||!Object.keys(design.parameters).length)return t('The model has no named parameters.');
  const values=evaluateParameters(design);
  return Object.entries(design.parameters).map(([key,p])=>`${key} = ${p.expression}  (${Number(values[key].value.toPrecision(12))}${p.unit==='scalar'?'':' '+p.unit})`).join('\n');
 }};
 const next:ParametricDesign=design?structuredClone(design):{version:1,parameters:Object.create(null),bindings:[]};
 if(isWord(tokens[0],'drive','release')&&tokens.length===(isWord(tokens[0],'drive')?4:3)){
  // One driving expression per property: a dimension, a position, or a parameter of a script.
  const drive=isWord(tokens[0],'drive'),id=bodyId(doc,tokens[1].value),node=doc.nodes[id],known=drivenProperties(node),wanted=tokens[2].value;
  const property=known.find(p=>p===wanted)??known.find(p=>codeParameter(p)===wanted);
  if(!property)throw new Error(t`${node.name} has no property ${wanted}. Available: ${known.map(p=>codeParameter(p)??p).join(', ')}`);
  const index=next.bindings.findIndex(b=>b.nodeId===id&&b.property===property);if(index>=0)next.bindings.splice(index,1);else if(!drive)throw new Error(t`${wanted} of ${node.name} is not driven.`);
  if(drive)next.bindings.push({nodeId:id,property,expression:tokens[3].value.trim()});
  return {invocation:invocationOf('param',[drive?'drive':'release',quote(id),quote(codeParameter(property)??property),...(drive?[quote(tokens[3].value.trim())]:[])]),edits:true,run(target){
   target.setParametric(next);
   return drive?t`${wanted} of ${node.name} = ${tokens[3].value.trim()} (${String(Number(propertyValue(target.state.document.nodes[id],property).toPrecision(12)))}).`:t`${wanted} of ${node.name} keeps its value and is free again.`;
  }};
 }
 let key:string,invocation:string;
 if(isWord(tokens[0],'delete')&&tokens.length===2){
  key=tokens[1].value;
  if(!Object.hasOwn(next.parameters,key))throw new Error(t`Unknown parameter “${key}”`);
  delete next.parameters[key];invocation=invocationOf('param',['delete',key]);
 }else{
  if(tokens.length<2||tokens.length>3)throw new Error(usage);
  key=tokens[0].value;
  const unitWord=tokens[2]?.value.toLowerCase();
  if(unitWord!==undefined&&!['mm','deg','scalar'].includes(unitWord))throw new Error(usage);
  const unit=(unitWord??next.parameters[key]?.unit??'mm') as ParameterUnit,expression=tokens[1].value.trim();
  if(!expression||expression.length>256)throw new Error(usage);
  next.parameters[key]={expression,unit};invocation=invocationOf('param',[key,quote(expression),unit]);
 }
 // A bad name, expression, cycle or a binding to a deleted parameter fails here, before the commit.
 const values=evaluateParameters(next);
 return {invocation,edits:true,run(target){
  try{target.setParametric(next);}
  catch(error){
   if(error instanceof Error&&error.message===t('This parameter edit requires solving its outline constraints.'))throw new Error(t('This parameter drives constrained sketch outlines; change it in the Parameters panel, which solves them.'));
   throw error;
  }
  if(!Object.hasOwn(values,key))return t`Deleted parameter ${key}.`;
  const p=next.parameters[key];
  return t`Parameter ${key} = ${p.expression} (${String(Number(values[key].value.toPrecision(12)))}${p.unit==='scalar'?'':' '+p.unit}).`;
 }};
}
