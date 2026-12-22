// SPDX-License-Identifier: BSD-3-Clause
// The `rib` feature of a body (document version 91): a wall along an open sketch line, joined to its source body, and its command.
import {commandNumber,commandTokens} from './command-arguments.js';
import type {CadDocument,Vec3} from './document.js';
import {RIB_DOCUMENT_VERSION} from './document-version.js';
import {FeatureEvaluationError,featureValue} from './features.js';
import type {FeatureScalar} from './features.js';
import {t} from './i18n.js';
import {sketchPath} from './loft-sweep.js';
import {MAX_RIB_DRAFT} from './rib.js';
import type {RibDefinition} from './rib.js';
import type {CadSession} from './session.js';

/** Where the wall grows from the line: square to the sketch plane (behind it, or in front), or in the plane, to the left or
 * right of the way from the line's start to its end. */
export type RibSide='back'|'front'|'left'|'right';
export const RIB_SIDES:readonly RibSide[]=Object.freeze(['back','front','left','right']);
export interface RibInputs {sketchId:string;side:RibSide;thickness:FeatureScalar;/** Degrees each side leans outwards from the line on. */draft?:FeatureScalar}
export interface RibFeature extends RibInputs {kind:'rib';ribVersion:1;source:string}

/** Structural check of a `rib` node (document.ts calls it). */
export function checkRibShape(raw:Record<string,unknown>,version:number,hasNode:(id:unknown)=>boolean,hasSketch:(id:unknown)=>boolean):boolean{
 const scalar=(v:unknown)=>typeof v==='number'?Number.isFinite(v)&&Math.abs(v)<=1e6:typeof v==='string'&&!!v.trim()&&v.length<=500;
 return version>=RIB_DOCUMENT_VERSION&&raw.ribVersion===1&&hasNode(raw.source)&&raw.source!==raw.id&&hasSketch(raw.sketchId)&&(RIB_SIDES as readonly unknown[]).includes(raw.side)&&scalar(raw.thickness)&&(raw.draft===undefined||scalar(raw.draft));
}
export const ribExpressions=(node:RibInputs):string[]=>[node.thickness,node.draft].filter((v):v is string=>typeof v==='string');
/** The line, thickness and direction of a rib node. The kernels check whether the body closes it in. */
export function evaluateRib(node:RibInputs&{id:string},doc:CadDocument):RibDefinition{
 try{
  const sketch=doc.sketches?.[node.sketchId];if(!sketch)throw new Error(t`Sketch not found: ${node.sketchId}`);
  if(sketch.profile.kind!=='path')throw new Error(t`Sketch ${sketch.name} is not an open line. A rib needs one.`);
  const {path,place}=sketchPath(doc,sketch),thickness=featureValue(node.thickness,doc),draft=node.draft===undefined?0:featureValue(node.draft,doc,'deg');
  if(!(thickness>=.01&&thickness<=100000))throw new Error(t('Give the rib a thickness in millimetres.'));
  if(!(draft>=0&&draft<=MAX_RIB_DRAFT))throw new Error(t`The draft of a rib must be between 0 and ${MAX_RIB_DRAFT} degrees.`);
  const o=place([0,0]),axis=(q:[number,number]):Vec3=>place(q).map((v,i)=>v-o[i]) as Vec3,u=axis([1,0]),v=axis([0,1]),n:Vec3=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  const end=path.segments[path.segments.length-1].to,along=end.map((x,i)=>x-path.start[i]) as Vec3,length=Math.hypot(...along);
  let direction:Vec3=n;
  if(node.side==='left'||node.side==='right'){if(!(length>1e-6))throw new Error(t('A rib needs an open line. This one is closed.'));direction=[n[1]*along[2]-n[2]*along[1],n[2]*along[0]-n[0]*along[2],n[0]*along[1]-n[1]*along[0]].map(x=>x/length) as Vec3;}
  if(node.side==='back'||node.side==='right')direction=direction.map(x=>-x) as Vec3;
  return {path,thickness,direction,draft};
 }catch(error){throw new FeatureEvaluationError({source:'feature',id:node.id,message:error instanceof Error?error.message:String(error)});}
}

const quote=(value:string)=>/^[A-Za-z0-9_-]+$/.test(value)?value:'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
/** `rib ["body"] "Line" <thickness> [back|front|left|right] [draft <deg>] [--name "name"]`. A thickness may be a parameter expression. */
export function parseRibCommand(session:CadSession,tail:string):{invocation:string;edits:true;run(session:CadSession):string}{
 const usage=t('Usage: rib ["body"|id] "Line sketch" <thickness> [back|front|left|right] [draft <degrees>] [--name "name"].'),doc=session.state.document,tokens=commandTokens(tail);
 let i=0;const next=()=>{if(i>=tokens.length)throw new Error(usage);return tokens[i++].value;};
 const lines=(key:string)=>Object.values(doc.sketches??{}).filter(s=>s.id===key||s.name===key),bodies=(key:string)=>doc.roots.includes(key)?[key]:doc.roots.filter(id=>doc.nodes[id].name===key);
 if(tokens.length<2)throw new Error(usage);
 let body:string;
 // With two names in front, the first is the body.
 if(bodies(tokens[0].value).length&&lines(tokens[1].value).length){const key=next(),found=bodies(key);if(found.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${key}`);body=found[0];}
 else{const chosen=session.state.selection.filter(id=>doc.roots.includes(id));if(!lines(tokens[0].value).length)throw new Error(bodies(tokens[0].value).length?t`Sketch not found: ${tokens[1].value}`:t`Sketch not found: ${tokens[0].value}`);if(chosen.length!==1)throw new Error(t('Select one top-level body for the rib'));body=chosen[0];}
 const key=next(),found=lines(key);if(found.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${key}`);
 const scalar=(text:string):FeatureScalar=>{const plain=text.replace(',','.');return Number.isFinite(Number(plain))&&plain.trim()?commandNumber(plain):text;};
 const thickness=scalar(next());let side:RibSide='back',draft:FeatureScalar|undefined,name:string|undefined;
 while(i<tokens.length){
  const word=next(),lower=word.toLowerCase();
  if((RIB_SIDES as readonly string[]).includes(lower))side=lower as RibSide;else if(lower==='draft')draft=scalar(next());else if(lower==='--name')name=next();else throw new Error(usage);
 }
 const inputs:RibInputs={sketchId:found[0].id,side,thickness,...(draft===undefined||draft===0?{}:{draft})};
 evaluateRib({...inputs,id:'rib'},doc);
 const write=(v:FeatureScalar)=>typeof v==='number'?String(v):quote(v);
 return {invocation:['rib',quote(body),quote(found[0].id),write(thickness),side,...(inputs.draft===undefined?[]:['draft',write(inputs.draft)]),...(name===undefined?[]:['--name',quote(name)])].join(' '),edits:true,
  run(into){const id=into.addRib(body,inputs,name);return t`Added ${into.state.document.nodes[id].name}.`;}};
}
/** Only the settings of a rib, without a draft of nothing. */
export const ribInputs=({sketchId,side,thickness,draft}:RibInputs):RibInputs=>({sketchId,side,thickness,...(draft===undefined||draft===0||draft===''?{}:{draft})});
