// SPDX-License-Identifier: BSD-3-Clause
/**
 * `face-sketch …` (alias `onface`): sketches on flat faces by command (face-sketch.ts, document version 62).
 *
 *   face-sketch extrude <distance> ["body"|id] --face <face> <shape>   the shape, extruded outward from the face
 *   face-sketch cut <depth>|through ["body"|id] --face <face> <shape>   the shape, cut into the body
 *   face-sketch sketch ["body"|id] --face <face> <shape> [--name "…"]  only the sketch, to extrude or cut later
 *   face-sketch edit <feature> [--distance <mm>|--depth <mm>|--through] [--face <face>]
 *   face-sketch frame ["body"|id] --face <face>                       where 0, 0 lies and where X, Y and the normal point
 *
 * `<face>` is a stable face name (cad_faces, the faces command) or top, bottom, front, back, left, right, +x … -z, the
 * outermost flat face that looks that way, which is stored by its name. `<shape>` is `--rect <width>x<height>`,
 * `--circle <diameter>`, `--outline "X,Y X,Y …"` or `--sketch "name"|id` (a sketch of the model: one on the face is used
 * as it is, one on XY, XZ or YZ gives its shape), with `--at X,Y` for the middle of a rectangle or circle. On a curved face
 * (version 95, curved-sketch.ts) `--on X,Y,Z` is the spot that the sketch touches; on a cylinder or cone it is rolled on, or
 * with `--straight` pushed straight on; `edit … --rolled` rolls it on again. Like the other
 * exact commands they run on the exact kernel of the host, and each is one Undo step.
 */
import {t} from './i18n.js';
import {commandTokens} from './command-arguments.js';
import type {CommandToken} from './command-arguments.js';
import {modelInputs,newId} from './document.js';
import {loftBodies} from './loft-feature.js';
import type {CadDocument,Vec3} from './document.js';
import {isOpenProfile,featureValue} from './features.js';
import type {FeatureScalar,PlanarSketch,SketchFacePlane,SketchProfile} from './features.js';
import {evaluateExactFeature,EXACT_FEATURE_SETTING_KEYS} from './exact-feature.js';
import type {ExactFeature,ExactFeatureSettings} from './exact-feature.js';
import {describeFaceName,isExactFaceName} from './exact-edge-references.js';
import {editExactFeatureWithKernel,kernelLabel,parseFaceNormal,resolveExactTargets,timingLine,featureLines} from './exact-commands.js';
import type {CommitWrapper,ExactCommandHost,ExactKernelReport} from './exact-commands.js';
import {createCadSession} from './session.js';
import type {CadSession} from './session.js';
import {faceSketchBody,faceSketchFrame,flatFaceOf,upToFaceBody} from './face-sketch.js';
import type {FaceFrame,FaceSketchOperation} from './face-sketch.js';
import {frameAtSpot,nearestOnFace,planeAtSpot,sketchSpot} from './curved-sketch.js';
import {createRoundedRectangleProfile} from './sketch-modify.js';
import type {MateFaceGeometry} from './mates.js';

const usage=()=>t('Usage: face-sketch extrude <distance>|up-to <face> | cut <depth>|through|up-to <face> | split | sketch ["body"|id] --face <face> --rect <width>x<height> [--corner-radius <mm>]|--circle <diameter>|--slot <length>x<width>|--polygon <sides>x<size> [--across-corners]|--outline "X,Y X,Y …"|--sketch "name"|id [--at X,Y] [--angle <deg>] [--offset <mm>] [--on X,Y,Z on a curved face [--straight]] [--name "name"]; face-sketch edit <feature> [--distance <mm>|--depth <mm>|--through|--up-to <face> [--offset <mm>]] [--straight|--rolled] [--face <face> [--on X,Y,Z]]; face-sketch frame ["body"|id] --face <face> [--on X,Y,Z].');
export type FaceSketchCommand=
 |{readonly kind:'feature'|'sketch';readonly body:string;readonly face:string;readonly upTo?:string;readonly on?:Vec3;readonly shape:{readonly sketch:string}|{readonly profile:SketchProfile};readonly name?:string;readonly settings?:ExactFeatureSettings;readonly invocation:string}
 |{readonly kind:'edit';readonly id:string;readonly settings:ExactFeatureSettings;readonly face?:string;readonly upTo?:string;readonly on?:Vec3;readonly invocation:string}
 |{readonly kind:'frame';readonly body:string;readonly face:string;readonly on?:Vec3;readonly invocation:string};

const quote=(value:string)=>/^[A-Za-z0-9_.,:#~/+@()!=*|-]+$/.test(value)?value:'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
const number=(value:number)=>String(Number(value.toPrecision(12))+0);
const written=(value:FeatureScalar)=>typeof value==='number'?number(value):value;
const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const FACE_WORDS=new Set(['top','bottom','front','back','left','right','+x','-x','+y','-y','+z','-z']);
const tidy=(value:number)=>Number(value.toFixed(9))+0;
const place2d=(x:number,y:number,at:[number,number],angleDeg:number):[number,number]=>{
 if(!angleDeg)return [tidy(at[0]+x),tidy(at[1]+y)];
 const rad=angleDeg*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad);
 return [tidy(at[0]+x*c-y*s),tidy(at[1]+x*s+y*c)];
};

function readOptions(tokens:readonly CommandToken[],valued:readonly string[],flags:readonly string[]):{words:CommandToken[];values:Map<string,string>;flags:Set<string>}{
 const words:CommandToken[]=[],values=new Map<string,string>(),found=new Set<string>();
 for(let i=0;i<tokens.length;i++){
  const token=tokens[i],word=token.quoted?'':token.value.toLowerCase();
  if(word.startsWith('--')){
   if(flags.includes(word)){found.add(word);continue;}
   const next=tokens[++i];
   if(!valued.includes(word)||!next||values.has(word))throw new Error(usage());
   values.set(word,next.value);
  }else words.push(token);
 }
 return {words,values,flags:found};
}
/** A face as given: a name, or a word that the kernel turns into the name of the outermost flat face that looks that way. */
function checkFaceWord(text:string):string{
 if(isExactFaceName(text))return text;
 const word=(text as string).toLowerCase();if(FACE_WORDS.has(word))return word;
 parseFaceNormal(text);return text;
}

export function parseFaceSketchCommand(session:CadSession,tail:string):FaceSketchCommand{
 const doc=session.state.document,[head,...rest]=commandTokens(tail),action=head&&!head.quoted?head.value.toLowerCase():'';
 const scalar=(text:string):FeatureScalar=>{const value=text.trim();if(decimal.test(value))return Number(value);featureValue(value,doc);return value;};
 const pair=(text:string)=>{const parts=text.split(',');if(parts.length!==2||parts.some(p=>!p.trim()))throw new Error(t('Give a place as X,Y on the face.'));return parts.map(p=>featureValue(scalar(p),doc)) as [number,number];};
 const body=(words:readonly CommandToken[],face:string|undefined):string=>{
  if(words.length>1)throw new Error(usage());
  if(words.length){const found=resolveExactTargets(session,JSON.stringify(words[0].value));if(found.length!==1)throw new Error(t('Name or select one body.'));return found[0];}
  const owner=face&&isExactFaceName(face)?faceSketchBody(doc,face):undefined;if(owner)return owner;
  const selected=session.state.selection.filter(id=>doc.roots.includes(id));
  if(selected.length!==1)throw new Error(t('Name or select one body.'));
  return selected[0];
 };
 const sketchOf=(name:string):PlanarSketch=>{const sketches=Object.values(doc.sketches??{}),found=sketches.filter(s=>s.id===name),named=found.length?found:sketches.filter(s=>s.name===name);if(named.length!==1)throw new Error(t`Choose one sketch by its ID or unique name: ${name}`);return named[0];};
 /** The spot on a curved face, and how it is written. */
 const spot=(values:ReadonlyMap<string,string>):{on?:Vec3;onText:string}=>{
  const text=values.get('--on');if(text===undefined)return {onText:''};
  const parts=text.split(',');if(parts.length!==3||parts.some(p=>!p.trim()))throw new Error(t('Give a spot on a curved face as X,Y,Z.'));
  const on=parts.map(p=>featureValue(scalar(p),doc)) as Vec3;return {on,onText:` --on ${quote(on.map(number).join(','))}`};
 };
 /** The shape and how it was written. */
 const shape=(values:ReadonlyMap<string,string>,flags:ReadonlySet<string>):{shape:{sketch:string}|{profile:SketchProfile};text:string;onFace?:string}=>{
  const given=['--rect','--circle','--slot','--polygon','--outline','--sketch'].filter(key=>values.has(key));
  if(given.length!==1)throw new Error(t('Give one shape: --rect, --circle, --slot, --polygon, --outline or --sketch.'));
  const at=values.has('--at')?pair(values.get('--at')!):[0,0] as [number,number],atText=values.has('--at')?` --at ${quote(values.get('--at')!)}`:'';
  const hasAngle=values.has('--angle'),angleDeg=hasAngle?featureValue(scalar(values.get('--angle')!),doc):0;
  if(hasAngle&&!(Number.isFinite(angleDeg)&&Math.abs(angleDeg)<=360))throw new Error(t('Give a rotation angle between -360 and 360 degrees.'));
  const angleText=hasAngle?` --angle ${quote(number(angleDeg))}`:'';
  const hasCornerRadius=values.has('--corner-radius'),acrossCorners=flags.has('--across-corners');
  const [key]=given,text=values.get(key)!;
  if(hasCornerRadius&&key!=='--rect')throw new Error(t('Corner radius (--corner-radius) is only for --rect.'));
  if(acrossCorners&&key!=='--polygon')throw new Error(t('Across corners (--across-corners) is only for --polygon.'));
  if(key==='--sketch'){
   if(values.has('--at')||hasAngle)throw new Error(t('A sketch keeps its own place; --at and --angle are for --rect, --slot and --polygon.'));
   const sketch=sketchOf(text);if(isOpenProfile(sketch.profile))throw new Error(t('Close the sketch path before creating a solid.'));
   return typeof sketch.plane==='object'&&'face' in sketch.plane?{shape:{sketch:sketch.id},text:` --sketch ${quote(sketch.id)}`,onFace:sketch.plane.face}:{shape:{profile:{...structuredClone(sketch.profile),id:newId()}},text:` --sketch ${quote(sketch.id)}`};
  }
  if(key==='--circle'){
   if(hasAngle)throw new Error(t('A circle is rotationally symmetric; omit --angle.'));
   const diameter=scalar(text),d=featureValue(diameter,doc);if(!(d>=.02))throw new Error(t('A circle needs a diameter of at least 0.02 mm.'));return {shape:{profile:{kind:'circle',id:newId(),radius:typeof diameter==='number'?diameter/2:`(${diameter})/2`,segments:64,...(at[0]||at[1]?{center:at}:{})}},text:` --circle ${quote(written(diameter))}${atText}`};
  }
  if(key==='--rect'){
   const parts=text.trim().split(/\s+[x×]\s+|(?<=[\d)])[x×](?=[\d(.])/i);if(parts.length!==2)throw new Error(t('Give a rectangle as <width>x<height>.'));
   const [w,h]=parts.map(p=>featureValue(scalar(p),doc));if(!(w>=.01&&h>=.01))throw new Error(t('A rectangle needs sides of at least 0.01 mm.'));
   const cornerRadius=hasCornerRadius?featureValue(scalar(values.get('--corner-radius')!),doc):0;
   if(hasCornerRadius&&!(Number.isFinite(cornerRadius)&&cornerRadius>=0))throw new Error(t('Corner radius must be zero or positive.'));
   const radiusText=hasCornerRadius&&cornerRadius>0?` --corner-radius ${quote(number(cornerRadius))}`:'';
   const profile:SketchProfile=cornerRadius>0
    ?createRoundedRectangleProfile(w,h,cornerRadius,at,angleDeg)
    :at[0]||at[1]||angleDeg?{kind:'outline',id:newId(),points:[[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]].map(([x,y])=>place2d(x,y,at,angleDeg))}:{kind:'rectangle',id:newId(),width:w,depth:h};
   return {shape:{profile},text:` --rect ${quote(`${number(w)}x${number(h)}`)}${radiusText}${atText}${angleText}`};
  }
  if(key==='--slot'){
   const parts=text.trim().split(/\s+[x×]\s+|(?<=[\d)])[x×](?=[\d(.])/i);if(parts.length!==2)throw new Error(t('Give a slot as <length>x<width>.'));
   const [length,width]=parts.map(p=>featureValue(scalar(p),doc));
   if(!(width>=.02&&length>=width))throw new Error(t('A slot needs width at least 0.02 mm and length at least its width.'));
   const r=width/2,half=(length-width)/2;
   const profile:SketchProfile=half<1e-6
    ?{kind:'circle',id:newId(),radius:r,segments:64,...(at[0]||at[1]?{center:at}:{})}
    :{kind:'outline',id:newId(),points:[[-half,-r],[half,-r],[half,r],[-half,r]].map(([x,y])=>place2d(x,y,at,angleDeg)),bulges:[0,1,0,1]};
   return {shape:{profile},text:` --slot ${quote(`${number(length)}x${number(width)}`)}${atText}${angleText}`};
  }
  if(key==='--polygon'){
   const parts=text.trim().split(/\s+[x×]\s+|(?<=[\d)])[x×](?=[\d(.])/i);if(parts.length!==2)throw new Error(t('Give a regular polygon as <sides>x<across-flats>.'));
   const sides=featureValue(scalar(parts[0]),doc),size=featureValue(scalar(parts[1]),doc);
   if(!Number.isInteger(sides)||sides<3||sides>64)throw new Error(t('A polygon has from 3 to 64 sides.'));
   if(!(size>=.02))throw new Error(t('A polygon needs an across-flats size of at least 0.02 mm.'));
   const R=acrossCorners?size/2:(size/2)/Math.cos(Math.PI/sides),start=-Math.PI/2+Math.PI/sides;
   const points=Array.from({length:sides},(_,i)=>{const a=start+i*2*Math.PI/sides;return place2d(R*Math.cos(a),R*Math.sin(a),at,angleDeg);});
   return {shape:{profile:{kind:'outline',id:newId(),points}},text:` --polygon ${quote(`${sides}x${number(size)}`)}${acrossCorners?' --across-corners':''}${atText}${angleText}`};
  }
  const points=text.trim().split(/\s+|;/).filter(Boolean).map(pair);
  if(points.length<3)throw new Error(t('An outline needs at least three points.'));
  if(values.has('--at')||hasAngle)throw new Error(t('An outline gives its points on the face; --at and --angle are for --rect, --slot and --polygon.'));
  return {shape:{profile:{kind:'outline',id:newId(),points}},text:` --outline ${quote(points.map(p=>p.map(number).join(',')).join(' '))}`};
 };
 const checked=(settings:ExactFeatureSettings)=>{evaluateExactFeature({...settings,sketchId:settings.sketchId??'pending',kind:'exact-feature',featureVersion:1,source:'',id:'face-sketch'} as ExactFeature&{id:string},doc);return settings;};
 switch(action){
  case 'extrude':case 'cut':case 'split':{
   const split=action==='split',amount=split?undefined:rest[0];if(!amount&&!split)throw new Error(usage());
   const isUpTo=!split&&!amount!.quoted&&amount!.value.toLowerCase()==='up-to';
   if(isUpTo&&!rest[1])throw new Error(usage());
   const upToWord=isUpTo?checkFaceWord(rest[1].value):undefined;
   const others=split?rest:isUpTo?rest.slice(2):rest.slice(1);
   const {words,values,flags}=readOptions(others,['--face','--rect','--corner-radius','--circle','--slot','--polygon','--outline','--sketch','--at','--angle','--on',...(isUpTo?['--offset']:[])],split?['--across-corners']:['--straight','--across-corners']),{on,onText}=spot(values),straight=flags.has('--straight');
   const made=shape(values,flags),face=values.has('--face')?checkFaceWord(values.get('--face')!):made.onFace;
   if(!face)throw new Error(t('Choose the face with --face (a face name, or top, bottom, front, back, left, right).'));
   if(made.onFace&&face!==made.onFace)throw new Error(t`That sketch lies on ${describeFaceName(doc,made.onFace)}; leave out --face or give that face.`);
   if(isUpTo&&on)throw new Error(t('Up to face is only supported for sketches on a flat face.'));
   const through=!isUpTo&&action==='cut'&&!amount!.quoted&&amount!.value.toLowerCase()==='through';
   const size=split?0:isUpTo?(values.has('--offset')?scalar(values.get('--offset')!):0):through?10:scalar(amount!.value);
   if(split&&on)throw new Error(t('Only a sketch on a flat face splits it.'));
   const upToChoice=upToWord?(isExactFaceName(upToWord)?{face:upToWord}:{faceNormal:parseFaceNormal(upToWord),outermost:true as const}):undefined;
   const settings=checked({operation:split?'mark':action as FaceSketchOperation,size,...(through?{through:true as const}:{}),...(upToChoice?{upTo:upToChoice}:{}),...(straight?{projected:true as const}:{})});
   const target=body(words,face);
   const offsetText=isUpTo&&values.has('--offset')?` --offset ${quote(written(size))}`:'';
   return {kind:'feature',body:target,face,...(upToWord?{upTo:upToWord}:{}),...(on?{on}:{}),shape:made.shape,settings,invocation:`face-sketch ${action} ${split?'':isUpTo?`up-to ${quote(upToWord!)} `:`${through?'through':quote(written(size))} `}${quote(target)} --face ${quote(face)}${offsetText}${onText}${straight?' --straight':''}${made.text}`};
  }
  case 'sketch':{
   const {words,values,flags}=readOptions(rest,['--face','--rect','--corner-radius','--circle','--slot','--polygon','--outline','--sketch','--at','--angle','--name','--on'],['--across-corners']),{on,onText}=spot(values);
   const made=shape(values,flags);if(made.onFace)throw new Error(t('That sketch already lies on a face.'));
   if(!values.has('--face'))throw new Error(t('Choose the face with --face (a face name, or top, bottom, front, back, left, right).'));
   const face=checkFaceWord(values.get('--face')!),target=body(words,face),name=values.get('--name')?.trim().slice(0,160);
   return {kind:'sketch',body:target,face,...(on?{on}:{}),shape:made.shape,...(name?{name}:{}),invocation:`face-sketch sketch ${quote(target)} --face ${quote(face)}${onText}${made.text}${name?` --name ${quote(name)}`:''}`};
  }
  case 'frame':{
   const {words,values}=readOptions(rest,['--face','--on'],[]),{on,onText}=spot(values);
   if(!values.has('--face'))throw new Error(usage());
   const face=checkFaceWord(values.get('--face')!),target=body(words,face);
   return {kind:'frame',body:target,face,...(on?{on}:{}),invocation:`face-sketch frame ${quote(target)} --face ${quote(face)}${onText}`};
  }
  case 'edit':{
   const [which,...others]=rest;if(!which)throw new Error(usage());
   const {words,values,flags}=readOptions(others,['--distance','--depth','--up-to','--offset','--face','--on'],['--through','--straight','--rolled']),{on,onText}=spot(values);
   if(words.length)throw new Error(usage());
   const ids=Object.keys(doc.nodes).filter(id=>id===which.value||doc.nodes[id].name===which.value),id=ids.length===1?ids[0]:undefined,node=id?doc.nodes[id]:undefined;
   if(node?.kind!=='exact-feature'||!node.sketchId)throw new Error(t`No extrusion or cut on a face is called ${which.value}.`);
   const kept=Object.fromEntries(EXACT_FEATURE_SETTING_KEYS.filter(key=>node[key]!==undefined).map(key=>[key,node[key]])) as unknown as ExactFeatureSettings;
   const amount=values.get('--distance')??values.get('--depth'),upToRaw=values.get('--up-to'),offsetRaw=values.get('--offset');
   if(values.has('--distance')&&values.has('--depth')||flags.has('--through')&&(amount!==undefined||upToRaw!==undefined||offsetRaw!==undefined)||amount!==undefined&&(upToRaw!==undefined||offsetRaw!==undefined))throw new Error(usage());
   const upToWord=upToRaw!==undefined?checkFaceWord(upToRaw):undefined;
   const settings:ExactFeatureSettings={...kept};
   if(node.operation==='mark'&&(amount!==undefined||upToWord!==undefined||offsetRaw!==undefined||flags.size))throw new Error(t('A split face has no depth.'));
   if(upToWord!==undefined){
    delete settings.through;delete settings.projected;
    settings.upTo=isExactFaceName(upToWord)?{face:upToWord}:{faceNormal:parseFaceNormal(upToWord),outermost:true as const};
    settings.size=offsetRaw!==undefined?scalar(offsetRaw):0;
   }else if(offsetRaw!==undefined){
    if(!settings.upTo)throw new Error(usage());
    settings.size=scalar(offsetRaw);
   }else if(flags.has('--through')){
    settings.through=true;delete settings.upTo;
   }else if(amount!==undefined){
    settings.size=scalar(amount);delete settings.through;delete settings.upTo;
   }
   if(flags.has('--straight')&&flags.has('--rolled')||on&&!values.has('--face'))throw new Error(usage());
   if(flags.has('--straight'))settings.projected=true;else if(flags.has('--rolled'))delete settings.projected;
   checked(settings);
   const face=values.has('--face')?checkFaceWord(values.get('--face')!):undefined;
   return {kind:'edit',id:id!,settings,...(face?{face}:{}),...(upToWord?{upTo:upToWord}:{}),...(on?{on}:{}),invocation:`face-sketch edit ${quote(id!)}${amount!==undefined?` --${values.has('--depth')?'depth':'distance'} ${quote(amount)}`:''}${upToWord!==undefined?` --up-to ${quote(upToWord)}`:''}${offsetRaw!==undefined?` --offset ${quote(offsetRaw)}`:''}${flags.has('--through')?' --through':''}${flags.has('--straight')?' --straight':flags.has('--rolled')?' --rolled':''}${face?` --face ${quote(face)}${onText}`:''}`};
  }
  default:throw new Error(usage());
 }
}

export interface FaceSketchOutput {readonly output:string;readonly edited:boolean;readonly kernel?:ExactKernelReport;readonly invocation:string;readonly ids?:readonly string[];readonly frame?:FaceFrame;/** The result is this many separate solids (a cut through the body that splits it). */readonly pieces?:number}
const plain:CommitWrapper=(_invocation,run)=>run();
const formatVector=(v:readonly number[])=>`[${v.map(c=>number(c)).join(', ')}]`;
export const formatFaceFrame=(frame:FaceFrame)=>t`0, 0 at ${formatVector(frame.origin)} · X along ${formatVector(frame.u)} · Y along ${formatVector(frame.v)} · normal ${formatVector(frame.n)}`;

/** The model with `id` as its only body, so that the kernel can list the faces of a feature's source. */
export function bodyAlone(doc:CadDocument,...ids:string[]):CadDocument{
 const keep=new Set<string>(),visit=(key:string)=>{if(keep.has(key)||!doc.nodes[key])return;keep.add(key);modelInputs(doc.nodes[key]).forEach(visit);};
 ids.forEach(visit);
 const {joints:_j,tracers:_t,drawings:_d,assembly:_a,modelSource:_m,...rest}=doc as CadDocument&Record<string,unknown>;
 const parts=[...keep].flatMap(key=>{const node=doc.nodes[key];if(node.kind==='instance'&&!ids.includes(node.source))return [node.source];if(node.kind==='loft')return loftBodies(node).filter(body=>!ids.includes(body));if(node.kind==='exact-feature'&&node.upTo){const other=upToFaceBody(doc,key,node.upTo);return other&&!ids.includes(other)?[other]:[];}return [];});
 parts.forEach(visit);
 return {...rest,roots:[...ids,...new Set(parts)],nodes:Object.fromEntries([...keep].map(key=>[key,doc.nodes[key]])),
  ...(doc.parametric?{parametric:{...doc.parametric,bindings:doc.parametric.bindings.filter(binding=>keep.has(binding.nodeId))}}:{})} as CadDocument;
}
/** The flat faces of a body with their names, as the kernel lists them (in the frame the body is placed in). */
async function bodyFaces(host:ExactCommandHost,doc:CadDocument,body:string,signal?:AbortSignal):Promise<readonly MateFaceGeometry[]>{
 const result=await host.run({operation:'faces',document:doc,bodies:[body]},signal);
 if(result.operation!=='faces')throw new Error(t('The exact kernel returned an unexpected result.'));
 return result.bodies[0]?.faces??[];
}
/** A face word becomes the name of the outermost flat face that looks that way; a name must be a flat face of the body. */
export function chooseFace(doc:CadDocument,body:string,faces:readonly MateFaceGeometry[],given:string,on?:Vec3):{name:string;plane:SketchFacePlane;frame?:FaceFrame}{
 let name=given;
 if(!isExactFaceName(given)){
  const normal=parseFaceNormal(given),length=Math.hypot(...normal),n=normal.map(v=>v/length) as Vec3,along=(p:readonly number[])=>p[0]*n[0]+p[1]*n[1]+p[2]*n[2];
  const facing=faces.filter(face=>face.surface==='plane'&&along(face.normal)>1-1e-9);
  if(!facing.length)throw new Error(t`${doc.nodes[body]?.name??body} has no flat face that looks ${given}. Choose a face by its name (faces command).`);
  const far=Math.max(...facing.map(face=>along(face.point))),outer=facing.filter(face=>far-along(face.point)<1e-6*Math.max(1,Math.abs(far)));
  const names=new Set(outer.map(face=>face.name));
  if(names.size!==1)throw new Error(t`Several flat faces of ${doc.nodes[body]?.name??body} look ${given}; choose one by its name (faces command).`);
  name=[...names][0];
 }
 const own=faces.filter(face=>face.name===name),curved=own.find(face=>face.surface!=='plane');
 if(curved){
  if(!on)throw new Error(t`The face ${describeFaceName(doc,name)} is curved. Say where on it the sketch lies, with --on X,Y,Z.`);
  const plane=planeAtSpot(doc,body,name,on),at=nearestOnFace(curved,on);return {name,plane,...(at?{frame:frameAtSpot(doc,body,curved,at)}:{})};
 }
 if(on&&own.length)throw new Error(t`The face ${describeFaceName(doc,name)} is flat; leave out --on.`);
 const frame=faceSketchFrame(doc,body,name,flatFaceOf(own,()=>describeFaceName(doc,name)));
 return {name,plane:{face:name},frame};
}

/** Runs a parsed `face-sketch` command: the kernel finds the face and builds the result first, then one commit records it. */
export async function runFaceSketchCommand(session:CadSession,host:ExactCommandHost|undefined,command:FaceSketchCommand,options:{signal?:AbortSignal;record?:CommitWrapper}={}):Promise<FaceSketchOutput>{
 if(!host)throw new Error(t('The exact kernel is not available in this host.'));
 const revision=session.state.revision,doc=session.state.document,record=options.record??plain;
 const unchanged=()=>{if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));};
 if(command.kind==='edit'){
  const node=doc.nodes[command.id] as ExactFeature&{id:string;name:string};
  let face:string|undefined,plane:SketchFacePlane|undefined,settings=command.settings,invocation=command.invocation;
  if(command.face||(command.upTo&&!isExactFaceName(command.upTo))){
   // Another face of the same body: the feature's source, as it is listed for a feature on it.
   const listed=await bodyFaces(host,bodyAlone(doc,node.source),node.source,options.signal);
   if(command.face)({name:face,plane}=chooseFace(doc,node.source,listed,command.face,command.on));
   if(command.upTo&&!isExactFaceName(command.upTo)){
    const upToName=chooseFace(doc,node.source,listed,command.upTo).name;
    settings={...settings,upTo:{face:upToName}};
    invocation=invocation.replace(` --up-to ${quote(command.upTo)}`,` --up-to ${quote(upToName)}`);
   }
  }
  const done=await editExactFeatureWithKernel(session,host,command.id,settings,{signal:options.signal,record:options.record,invocation,...(plane?{sketch:{plane}}:{})});
  return {...done,output:done.output+(face?'\n'+t`On ${describeFaceName(session.state.document,face)}.`:'')};
 }
 const faces=await bodyFaces(host,doc,command.body,options.signal);unchanged();
 const stored=command.kind==='feature'&&'sketch' in command.shape?doc.sketches?.[command.shape.sketch]?.plane:undefined,on=stored&&typeof stored==='object'&&'at' in stored?sketchSpot(doc,command.body,stored):command.on;
 const {name,plane,frame}=chooseFace(doc,command.body,faces,command.face,on),places=frame?formatFaceFrame(frame):t`0, 0 at the point of the face nearest to ${formatVector(on!)}`,where=describeFaceName(doc,name);
 if(command.kind==='frame')return {output:`${where} (${name}): ${places}`,edited:false,invocation:command.invocation,...(frame?{frame}:{})};
 let invocation=command.invocation.replace(` --face ${quote(command.face)}`,` --face ${quote(name)}`);
 let settings=command.settings;
 if(command.kind==='feature'&&command.upTo&&!isExactFaceName(command.upTo)&&settings){
  const upToName=chooseFace(doc,command.body,faces,command.upTo).name;
  settings={...settings,upTo:{face:upToName}};
  invocation=invocation.replace(` up-to ${quote(command.upTo)} `,` up-to ${quote(upToName)} `);
 }
 if(command.kind==='sketch'){
  const profile=(command.shape as {profile:SketchProfile}).profile;
  const id=record(invocation,()=>session.addSketch(profile,{name:command.name??t('Sketch on face'),plane}));
  return {output:t`Sketch ${id} on ${where} (${name}): ${places}`,edited:true,invocation,ids:[id],...(frame?{frame}:{})};
 }
 const done=await runFaceSketchFeature(session,host,{source:command.body,sketch:'sketch' in command.shape?command.shape.sketch:{profile:command.shape.profile,plane,name:t('Sketch on face')},settings:settings!},{...options,invocation});
 const label=command.settings!.operation==='cut'?t('Cut into a face'):command.settings!.operation==='mark'?t('Split face'):t('Extrusion on a face');
 return {...done,output:[t`${label} (${kernelLabel(done.kernel!)}), on ${where}:`,done.output,places].join('\n'),...(frame?{frame}:{})};
}
/**
 * A sketch on a face extruded from it or cut into it, as one Undo step: the kernel builds the result on a copy of the
 * model first, then the session commits the sketch (when it is new), the feature and its display mesh together. The
 * editor's tool, the command, MCP and the CLI all come here.
 */
export async function runFaceSketchFeature(session:CadSession,host:ExactCommandHost,given:{source:string;sketch:Parameters<CadSession['addFaceSketchFeature']>[0]['sketch'];settings:ExactFeatureSettings},options:{signal?:AbortSignal;record?:CommitWrapper;invocation?:string}={}):Promise<FaceSketchOutput>{
 const revision=session.state.revision,entry={...given,id:newId(),sketchId:newId()},invocation=options.invocation??'';
 const trial=createCadSession(session.state.document);let candidate:CadDocument;
 try{trial.addFaceSketchFeature(entry);candidate=trial.state.document;}finally{trial.dispose();}
 const result=await host.run({operation:'feature-display',document:candidate,bodies:[entry.id]},options.signal);
 if(result.operation!=='feature-display')throw new Error(t('The exact kernel returned an unexpected result.'));
 if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
 (options.record??plain)(invocation,()=>session.withKernel(result.kernel,()=>session.addFaceSketchFeature({...entry,display:result.features[0].display})));
 const pieces=result.features[0].pieces;
 return {output:featureLines(result).join('\n')+timingLine(result.timing).join(''),edited:true,kernel:result.kernel,invocation,ids:[entry.id],...(pieces?{pieces}:{})};
}
