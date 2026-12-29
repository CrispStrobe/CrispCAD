// SPDX-License-Identifier: BSD-3-Clause
// The `loft` body (document version 94): a solid through closed sketches where they lie, along guide curves or leaving its
// ends square to their sketches. It follows its sketches. Only the exact kernel builds it; `display` is that kernel's mesh.
import {commandTokens} from './command-arguments.js';
import {modelInputs,newId} from './document.js';
import type {CadDocument,SolidNode,Vec3} from './document.js';
import {FACE_LOFT_DOCUMENT_VERSION,LOFT_DOCUMENT_VERSION,RING_LOFT_DOCUMENT_VERSION} from './document-version.js';
import {bodyFollowKey,checkCodeDisplay} from './exact-feature.js';
import {describeFaceName,mapFaceNameIds} from './exact-edge-references.js';
import {faceLeafPlacement,faceSketchBody,ownPlacement,placementAfter,placementAround,placementBack} from './face-sketch.js';
import {leadsTo} from './instances.js';
import type {ExactFeatureDisplay} from './exact-feature.js';
import {sweepSketchIds} from './sweep-feature.js';
import {isFacePlane,isOpenProfile,FeatureEvaluationError,evaluateSketch,featureValue,patternSketchId,sketchExpressions} from './features.js';
import type {FeatureScalar,PlanarSketch} from './features.js';
import {geometrySignature} from './hash.js';
import {t} from './i18n.js';
import {sketchPath,sketchPlaneFrame} from './loft-sweep.js';
import type {FaceFrame} from './face-sketch.js';
import type {SweepPath} from './code-sweep.js';
import {evaluateParameters} from './parameters.js';
import {drawingRegions} from './sketch-drawing.js';

export const MAX_LOFT_SECTIONS=32,MAX_LOFT_GUIDES=16,MAX_LOFT_HOLD=10;
/** A sketch the loft runs through; `offset` moves it square to its plane (mm). */
export interface LoftSectionInput {sketchId:string;offset?:FeatureScalar;
 /** The body whose face the sketch lies on (document version 102). The loft follows that face. */
 on?:string}
export interface LoftInputs {
 sections:LoftSectionInput[];
 /** Open sketches the skin follows. Each touches every outline. */
 guides?:string[];
 /** The loft leaves its first sketch (`start`) or reaches its last (`end`) square to it, holding on to that direction this strongly (1: usual). */
 start?:FeatureScalar;end?:FeatureScalar;
 /** Straight from sketch to sketch, with an edge at each. */
 straight?:true;
 /** On from the last sketch to the first again, without ends (document version 104). */
 ring?:true;
}
export interface LoftFeature extends LoftInputs {kind:'loft';loftVersion:1;display?:ExactFeatureDisplay}
export const LOFT_INPUT_KEYS=['sections','guides','start','end','straight','ring'] as const;

const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
/** Structural check of a `loft` node (document.ts calls it). */
export function checkLoftShape(raw:Record<string,unknown>,version:number,hasSketch:(id:unknown)=>boolean,hasNode:(id:unknown)=>boolean):boolean{
 const scalar=(v:unknown)=>v===undefined||(typeof v==='number'?Number.isFinite(v)&&Math.abs(v)<=1e6:typeof v==='string'&&!!v.trim()&&v.length<=500);
 const {sections,guides}=raw;
 return version>=LOFT_DOCUMENT_VERSION&&raw.loftVersion===1&&Array.isArray(sections)&&sections.length>=2&&sections.length<=MAX_LOFT_SECTIONS&&
  sections.every(s=>record(s)&&hasSketch(s.sketchId)&&scalar(s.offset)&&(s.on===undefined||version>=FACE_LOFT_DOCUMENT_VERSION&&s.on!==raw.id&&hasNode(s.on))&&Object.keys(s).every(key=>key==='sketchId'||key==='offset'||key==='on'))&&
  (guides===undefined||Array.isArray(guides)&&guides.length>0&&guides.length<=MAX_LOFT_GUIDES&&new Set(guides).size===guides.length&&guides.every(hasSketch))&&
  scalar(raw.start)&&scalar(raw.end)&&(raw.straight===undefined||raw.straight===true)&&(raw.ring===undefined||raw.ring===true&&version>=RING_LOFT_DOCUMENT_VERSION)&&(raw.display===undefined||checkCodeDisplay(raw.display));
}
/** Every sketch a body is made from directly. */
export const nodeSketchIds=(node:SolidNode):string[]=>node.kind==='code'?node.sweep?sweepSketchIds(node.sweep):[]:node.kind==='loft'?[...node.sections.map(s=>s.sketchId),...(node.guides??[])]:node.kind==='pattern'?node.pattern?[patternSketchId(node.pattern)].filter((id):id is string=>id!==undefined):[]:'sketchId' in node&&node.sketchId?[node.sketchId]:[];
/** The bodies whose faces a loft starts from, ends on or runs through. */
export const loftBodies=(node:Pick<LoftInputs,'sections'>):string[]=>[...new Set(node.sections.flatMap(s=>s.on===undefined?[]:[s.on]))];
/** The same loft with the bodies of its sketches on faces filled in. */
export function withLoftBodies(doc:CadDocument,inputs:LoftInputs):LoftInputs{
 return {...inputs,sections:inputs.sections.map(section=>{
  const {on,...rest}=section,plane=doc.sketches?.[section.sketchId]?.plane;if(!plane||!isFacePlane(plane))return rest;
  const holds=(body:string)=>{try{faceLeafPlacement(doc,body,plane.face);return true;}catch{return false;}},body=on&&doc.nodes[on]&&holds(on)?on:faceSketchBody(doc,plane.face);
  if(!body)throw new Error(t`The face ${describeFaceName(doc,plane.face)} no longer exists after a change. Choose another face; nothing was rebuilt.`);
  return {...rest,on:body};
 })};
}
/** The same loft on other sketches (copies). */
export function mapLoftSketches(node:LoftInputs,map:(id:string)=>string,body:(id:string)=>string|undefined=()=>undefined):void{
 node.sections=node.sections.map(s=>({...s,sketchId:map(s.sketchId),...(s.on===undefined?{}:{on:body(s.on)??s.on})}));if(node.guides)node.guides=node.guides.map(map);
}
/** Lofts copied together with the bodies they start from: they follow the copies, on the same faces. */
export function followCopiedLoftBodies(doc:CadDocument,ids:ReadonlyMap<string,string>):void{
 for(const id of ids.values()){
  const node=doc.nodes[id];if(node?.kind!=='loft')continue;
  node.sections=node.sections.map(section=>{
   const body=section.on===undefined?undefined:ids.get(section.on),sketch=doc.sketches?.[section.sketchId];if(!body||!sketch||!isFacePlane(sketch.plane))return section;
   doc.sketches![section.sketchId]={...sketch,plane:{...sketch.plane,face:mapFaceNameIds(sketch.plane.face,key=>ids.get(key))}};return {...section,on:body};
  });
 }
}
export const mapLoftScalars=<T extends LoftInputs,>(node:T,change:(value:FeatureScalar)=>FeatureScalar):T=>({...node,sections:node.sections.map(s=>s.offset===undefined?s:{...s,offset:change(s.offset)}),...(node.start===undefined?{}:{start:change(node.start)}),...(node.end===undefined?{}:{end:change(node.end)})});
export const loftExpressions=(node:LoftInputs):string[]=>[...node.sections.map(s=>s.offset),node.start,node.end].filter((v):v is string=>typeof v==='string');
/** Only the settings of a loft, without empty ones. */
export function loftInputs({sections,guides,start,end,straight,ring}:LoftInputs):LoftInputs{
 const none=(v:FeatureScalar|undefined)=>v===undefined||v===0||v==='';
 return {sections:sections.map(({sketchId,offset,on})=>({sketchId,...(none(offset)?{}:{offset}),...(on===undefined?{}:{on})})),...(guides?.length?{guides:[...guides]}:{}),...(none(start)?{}:{start}),...(none(end)?{}:{end}),...(straight?{straight:true as const}:{}),...(ring?{ring:true as const}:{})};
}
/** The document version a loft with these settings needs. */
export const loftVersion=(inputs:LoftInputs)=>inputs.ring?RING_LOFT_DOCUMENT_VERSION:loftBodies(inputs).length?FACE_LOFT_DOCUMENT_VERSION:LOFT_DOCUMENT_VERSION;

export interface EvaluatedLoft {
 /** In order; `frame.n` is u × v. A sketch on a face has a frame only where the kernel was asked for the face. */
 readonly sections:readonly {readonly sketch:PlanarSketch;readonly frame?:FaceFrame;readonly on?:string}[];
 readonly guides:readonly {readonly sketch:PlanarSketch;readonly path:SweepPath}[];
 readonly start?:number;readonly end?:number;readonly straight?:true;readonly ring?:true;
}
const apart=(a:Vec3,b:Vec3)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
/** From where body `on` is placed to where the loft is, before the loft's own placement. */
export const loftBodyPlace=(doc:CadDocument,loft:string,on:string)=>placementAfter(placementBack(placementAround(doc,loft)),placementAround(doc,on));
/** The sketches and curves of a loft in the model. The kernel checks whether a solid runs through them. `faceFrame`: where a face lies, in the frame of the loft. */
export function evaluateLoft(node:LoftInputs&{id:string},doc:CadDocument,faceFrame?:(on:string,face:string)=>FaceFrame):EvaluatedLoft{
 try{
  const sketchOf=(id:string)=>{const sketch=doc.sketches?.[id];if(!sketch)throw new Error(t`Sketch not found: ${id}`);return sketch;};
  if(node.sections.length<2)throw new Error(t('Loft requires at least two closed sketches.'));
  if(node.ring&&node.sections.length<3)throw new Error(t('A loft closed into a ring needs at least three sketches.'));
  const sections=node.sections.map(({sketchId,offset,on})=>{
   const sketch=sketchOf(sketchId),face=isFacePlane(sketch.plane)?sketch.plane:undefined;
   if(face?.at)throw new Error(t`Sketch ${sketch.name} lies on a curved face. A loft runs through flat sketches.`);
   if(face&&(on===undefined||!doc.nodes[on]))throw new Error(t`The body with the face of sketch ${sketch.name} is gone. Take the sketch out of the loft, or choose another one.`);
   if(!face&&on!==undefined)throw new Error(t`Sketch ${sketch.name} does not lie on a face.`);
   if(on!==undefined&&leadsTo(doc,on,node.id))throw new Error(t`Sketch ${sketch.name} lies on a body that is made of this loft.`);
   const place=face?faceFrame?.(on!,face.face):sketchPlaneFrame(doc,sketch.plane);
   if(isOpenProfile(sketch.profile))throw new Error(t`Sketch ${sketch.name} is not a closed profile.`);
   if(sketch.profile.kind==='drawing'){const areas=drawingRegions(sketch.profile).length;if(!areas)throw new Error(t`Sketch ${sketch.name} is not a closed profile.`);if(areas>1)throw new Error(t`Sketch ${sketch.name} has ${areas} separate areas. A loft runs through one.`);}
   else evaluateSketch(sketch,doc);
   const by=offset===undefined?0:featureValue(offset,doc);
   if(!(Math.abs(by)<=1e5))throw new Error(t('A loft’s sketch can be moved by up to 100000 mm.'));
   if(!place)return {sketch,on};
   const {origin,u,v}=place,n:Vec3=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
   return {sketch,...(on===undefined?{}:{on}),frame:{origin:origin.map((x,i)=>x+n[i]*by) as Vec3,u,v,n}};
  });
  const guides=(node.guides??[]).map(id=>{
   const sketch=sketchOf(id),{path}=sketchPath(doc,sketch);
   if(apart(path.start,path.segments[path.segments.length-1].to)<1e-6)throw new Error(t`Guide curve ${sketch.name} is closed. A guide runs from the first sketch to the last.`);
   return {sketch,path};
  });
  const hold=(value:FeatureScalar|undefined)=>{if(value===undefined)return undefined;const strength=featureValue(value,doc,'scalar');if(!(strength>=.05&&strength<=MAX_LOFT_HOLD))throw new Error(t`How strongly a loft holds its direction is a number from 0.05 to ${MAX_LOFT_HOLD}.`);return strength;};
  const start=hold(node.start),end=hold(node.end);
  if(node.ring&&(guides.length||start!==undefined||end!==undefined))throw new Error(t('A loft closed into a ring has no ends: it takes no guide curves and no directions at its ends.'));
  if(guides.length&&(start!==undefined||end!==undefined))throw new Error(t('With guide curves, the guides give the direction at the ends. Leave out the start and end directions.'));
  if(node.straight&&(guides.length||start!==undefined||end!==undefined))throw new Error(t('A straight loft takes no guide curves and no directions at its ends.'));
  return {sections,guides,...(start===undefined?{}:{start}),...(end===undefined?{}:{end}),...(node.straight?{straight:true as const}:{}),...(node.ring?{ring:true as const}:{})};
 }catch(error){throw new FeatureEvaluationError({source:'feature',id:node.id,message:error instanceof Error?error.message:String(error)});}
}

/** Sorted-key JSON. */
function canonical(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(record(value))return '{'+Object.keys(value).filter(key=>value[key]!==undefined).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
 return JSON.stringify(value)??'null';
}
/** The key a loft's display must carry: its sketches where they lie, and its settings. Names and identifiers do not matter. */
export function loftKey(doc:CadDocument,id:string):string{
 const node=doc.nodes[id];
 if(node?.kind!=='loft')throw new Error(t`${id} is not a loft`);
 const {sections,guides,start,end,straight,ring}=evaluateLoft(node,doc),names=new Set<string>();
 const outline=(sketch:PlanarSketch)=>{const {id:_id,made:_made,...profile}=sketch.profile as PlanarSketch['profile']&{made?:unknown};for(const text of sketchExpressions(sketch))for(const name of text.match(/[A-Za-z_]\w*/g)??[])names.add(name);return profile;};
 // A face is known by the shape and the place of its body: the kernel finds where it lies.
 const face=(sketch:PlanarSketch,on:string,i:number)=>{const order=new Map<string,string>(),visit=(key:string)=>{if(order.has(key)||!doc.nodes[key])return;order.set(key,`n${order.size}`);modelInputs(doc.nodes[key]).forEach(visit);};visit(on);
  const {m,d}=placementAfter(loftBodyPlace(doc,id,on),ownPlacement({...doc.nodes[on].transform,scale:[1,1,1]})),tidy=(v:number)=>Math.round(v*1e9)/1e9+0;
  return [outline(sketch),mapFaceNameIds((sketch.plane as {face:string}).face,key=>order.get(key)),bodyFollowKey(doc,on),m.map(tidy),d.map(tidy),node.sections[i].offset===undefined?0:featureValue(node.sections[i].offset!,doc)];};
 const parts=[sections.map(({sketch,frame,on},i)=>frame?[outline(sketch),frame.origin,frame.u,frame.v]:face(sketch,on!,i)),guides.map(({path})=>path),start??null,end??null,!!straight,...(ring?['ring']:[])];
 let values:unknown=null;
 if(names.size&&doc.parametric){const all=evaluateParameters(doc.parametric);values=Object.keys(all).filter(name=>names.has(name)).sort().map(name=>[name,all[name]]);}
 return geometrySignature(canonical([1,'loft',parts,values]));
}

export interface LoftCommand {readonly id?:string;readonly inputs:LoftInputs;readonly name?:string;readonly invocation:string}
const quote=(value:string)=>/^[A-Za-z0-9_-]+$/.test(value)?value:'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
/** The command line that makes or changes a loft. */
export const loftInvocation=(inputs:LoftInputs,options:{id?:string;name?:string}={}):string=>{
 const write=(v:FeatureScalar)=>typeof v==='number'?String(v):quote(v),{sections,guides,start,end,straight,ring}=loftInputs(inputs);
 return ['loft-through',...(options.id?['edit',quote(options.id)]:[]),...sections.flatMap(s=>[quote(s.sketchId),...(s.offset===undefined?[]:['--offset',write(s.offset)])]),...(guides??[]).flatMap(id=>['--guide',quote(id)]),
  ...(start===undefined?[]:['--start',write(start)]),...(end===undefined?[]:['--end',write(end)]),...(straight?['--straight']:[]),...(ring?['--ring']:[]),...(options.name?['--name',quote(options.name)]:[])].join(' ');
};
/** `loft-through ["edit" "Loft"] "Sketch" [--offset mm] "Sketch" … [--guide "Path"]… [--start n] [--end n] [--straight] [--ring] [--name "name"]`. */
export function parseLoftCommand(doc:CadDocument,tail:string):LoftCommand{
 const usage=t('Usage: loft-through [edit "Loft"] "Sketch1" [--offset <mm>] "Sketch2" … [--guide "Path"] … [--start <strength>] [--end <strength>] [--straight] [--ring] [--name "name"].'),tokens=commandTokens(tail);
 const sketch=(key:string)=>{const found=Object.values(doc.sketches??{}).filter(s=>s.id===key||s.name===key);if(!found.length)throw new Error(t`Sketch not found: ${key}`);if(found.length>1)throw new Error(t`Choose one existing sketch ID or unique name: ${key}`);return found[0].id;};
 const scalar=(text:string):FeatureScalar=>{const plain=text.trim().replace(',','.');if(!plain)throw new Error(usage);return Number.isFinite(Number(plain))?Number(plain):text;};
 const inputs:LoftInputs={sections:[]},guides:string[]=[];let i=0,id:string|undefined,name:string|undefined;
 const value=()=>{const token=tokens[++i];if(!token)throw new Error(usage);return token.value;};
 if(tokens[0]&&!tokens[0].quoted&&tokens[0].value.toLowerCase()==='edit'){
  const key=value(),found=Object.values(doc.nodes).filter(n=>n.kind==='loft'&&(n.id===key||n.name===key));i++;
  if(found.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${key}`);id=found[0].id;
 }
 for(;i<tokens.length;i++){
  const token=tokens[i],word=token.quoted?'':token.value.toLowerCase();
  if(word==='--guide')guides.push(sketch(value()));
  else if(word==='--offset'){const last=inputs.sections[inputs.sections.length-1];if(!last)throw new Error(usage);last.offset=scalar(value());}
  else if(word==='--start')inputs.start=scalar(value());
  else if(word==='--end')inputs.end=scalar(value());
  else if(word==='--straight')inputs.straight=true;
  else if(word==='--ring')inputs.ring=true;
  else if(word==='--name'){name=value().trim();if(!name)throw new Error(usage);}
  else if(word.startsWith('--'))throw new Error(usage);
  else inputs.sections.push({sketchId:sketch(token.value)});
 }
 if(inputs.sections.length<2)throw new Error(usage);
 if(inputs.sections.length>MAX_LOFT_SECTIONS||guides.length>MAX_LOFT_GUIDES)throw new Error(t`A loft takes up to ${MAX_LOFT_SECTIONS} sketches and ${MAX_LOFT_GUIDES} guide curves.`);
 if(guides.length)inputs.guides=[...new Set(guides)];
 const settled=loftInputs(withLoftBodies(doc,inputs));evaluateLoft({...settled,id:id??newId()},doc);
 return {...(id?{id}:{}),inputs:settled,...(name?{name}:{}),invocation:loftInvocation(settled,{id,name})};
}
const works=(check:()=>boolean)=>{try{return check();}catch{return false;}};
/** The closed sketches a loft can run through. */
export const loftSectionSketches=(doc:CadDocument):PlanarSketch[]=>Object.values(doc.sketches??{}).filter(sketch=>works(()=>{if(isFacePlane(sketch.plane)){if(sketch.plane.at||!faceSketchBody(doc,sketch.plane.face))return false;}else sketchPlaneFrame(doc,sketch.plane);return !isOpenProfile(sketch.profile)&&(sketch.profile.kind!=='drawing'||drawingRegions(sketch.profile).length===1);}));
/** The open sketches a loft can follow. */
export const loftGuideSketches=(doc:CadDocument):PlanarSketch[]=>Object.values(doc.sketches??{}).filter(sketch=>works(()=>{const {path}=sketchPath(doc,sketch);return apart(path.start,path.segments[path.segments.length-1].to)>1e-6;}));
