// SPDX-License-Identifier: BSD-3-Clause
/**
 * Agents ask by pointing (P21). In a live session an agent can read what the user has selected, as stable
 * names (bodies by id, faces by their saved names, edges by reference), ask the user to point at bodies,
 * edges or faces ("which edge?"), or offer two or three variants of a change to choose from. The editor
 * shows the question beside the model; the answer goes back to the agent, with the reason the user typed
 * when they decline. This module holds the shapes both sides agree on, their checks and the sentences.
 * Nothing here changes a model or adds saved data.
 */
import type {CadDocument} from './document.js';
import {describeFaceName} from './exact-edge-references.js';
import {AGENT_REASON_MAX,AGENT_REVIEW_MS} from './agent-review.js';
import {t} from './i18n.js';

export const AGENT_ASK_MAX_VARIANTS=3;
export const AGENT_QUESTION_MAX=300;
export const AGENT_VARIANT_LABEL_MAX=80;
export const AGENT_PICK_MAX=64;
export type AgentPickKind='bodies'|'edges'|'faces'|'points'|'sketch';
export type AgentQuestion=
 |{readonly kind:'selection'}
 |{readonly kind:'pick';readonly text:string;readonly pick:AgentPickKind;readonly min:number;readonly max:number;/** Only parts of this body. */readonly body?:string}
 |{readonly kind:'choose';readonly text:string;readonly variants:readonly {readonly label:string;readonly document:CadDocument}[]};
export interface AgentPickedBody {readonly id:string;readonly name:string}
export interface AgentPickedPoint {readonly point:readonly [number,number,number];readonly body?:AgentPickedBody}
export interface AgentPickedSketch {readonly id:string;readonly name:string;readonly plane:string}
export interface AgentPicked {
 readonly bodies:readonly AgentPickedBody[];
 /** With edges or faces: the body they belong to. */
 readonly body?:AgentPickedBody;
 /** Edges: listing number and stable reference (`faceA+faceB`, as fillet, chamfer and mates take it), when it has one. */
 readonly edges?:readonly {readonly number:number;readonly reference?:string}[];
 /** Faces: stable name, and what it is in words. */
 readonly faces?:readonly {readonly name:string;readonly description:string}[];
 /** Points: world mm coordinates picked in the view, and the body hit if any. */
 readonly points?:readonly AgentPickedPoint[];
 /** Sketches: chosen sketch ids, names and planes. */
 readonly sketches?:readonly AgentPickedSketch[];
}
/** What the editor has chosen of a body's edges or faces (its part selection). */
export interface AgentPartChoice {readonly body:string;readonly edges:readonly {readonly number:number;readonly reference?:string}[];readonly faces:readonly string[]}

/** The editor's selection, as an agent can use it in commands. */
export function describeSelection(doc:CadDocument,selection:readonly string[],parts?:AgentPartChoice):AgentPicked{
 const named=(id:string):AgentPickedBody=>({id,name:doc.nodes[id]?.name??id});
 const bodies=selection.filter(id=>Object.hasOwn(doc.nodes,id)).map(named);
 if(!parts||!Object.hasOwn(doc.nodes,parts.body)||!parts.edges.length&&!parts.faces.length)return {bodies};
 const describe=(name:string)=>{try{return describeFaceName(doc,name);}catch{return name;}};
 return {bodies,body:named(parts.body),...(parts.edges.length?{edges:parts.edges.map(e=>({number:e.number,...(e.reference?{reference:e.reference}:{})}))}:{}),...(parts.faces.length?{faces:parts.faces.map(name=>({name,description:describe(name)}))}:{})};
}

const text=(value:unknown,max:number,what:string)=>{if(typeof value!=='string'||!value.trim())throw new Error(t`${what} is required.`);const v=value.trim();if(v.length>max)throw new Error(t`${what} has more than ${max} characters.`);return v;};
/** Checks a pick question from an agent: what to pick, how many (1 to 64; min ≤ max), an optional body. */
export function checkPickQuestion(input:{question?:unknown;pick?:unknown;min?:unknown;max?:unknown;body?:unknown},doc:CadDocument):Extract<AgentQuestion,{kind:'pick'}>{
 const question=text(input.question,AGENT_QUESTION_MAX,t('The question'));
 if(input.pick!=='bodies'&&input.pick!=='edges'&&input.pick!=='faces'&&input.pick!=='points'&&input.pick!=='sketch')throw new Error(t('pick is bodies, edges, faces, points or sketch.'));
 const whole=(v:unknown,fallback:number)=>v===undefined?fallback:Number.isSafeInteger(v)&&(v as number)>=1&&(v as number)<=AGENT_PICK_MAX?v as number:NaN;
 const min=whole(input.min,1),max=whole(input.max,Math.max(min,1));
 if(!Number.isFinite(min)||!Number.isFinite(max)||min>max)throw new Error(t`min and max are whole numbers from 1 to ${AGENT_PICK_MAX}, min not above max.`);
 let body:string|undefined;
 if(input.body!==undefined){
  const key=String(input.body),found=doc.roots.find(id=>id===key)??doc.roots.find(id=>doc.nodes[id].name===key);
  if(!found)throw new Error(t`There is no top-level body ${key}.`);
  if(input.pick==='bodies'||input.pick==='sketch')throw new Error(t('body only goes with pick edges, faces or points.'));
  body=found;
 }
 return {kind:'pick',text:question,pick:input.pick,min,max,...(body?{body}:{})};
}
/** Checks the variants' labels (two or three, each named) before they are built. */
export function checkVariantLabels(question:unknown,variants:unknown):{text:string;labels:string[]}{
 const q=text(question,AGENT_QUESTION_MAX,t('The question'));
 if(!Array.isArray(variants)||variants.length<2||variants.length>AGENT_ASK_MAX_VARIANTS)throw new Error(t`Offer 2 or ${AGENT_ASK_MAX_VARIANTS} variants.`);
 const labels=variants.map((v,i)=>text((v as {label?:unknown})?.label,AGENT_VARIANT_LABEL_MAX,t`The label of variant ${i+1}`));
 if(new Set(labels).size!==labels.length)throw new Error(t('Give each variant its own label.'));
 return {text:q,labels};
}
/** Whether a pick has as many parts as the question wants, and of the right body. */
export function pickFits(question:Extract<AgentQuestion,{kind:'pick'}>,picked:AgentPicked):string|undefined{
 const count=question.pick==='bodies'?picked.bodies.length:question.pick==='edges'?picked.edges?.length??0:question.pick==='faces'?picked.faces?.length??0:question.pick==='points'?picked.points?.length??0:picked.sketches?.length??0;
 const what=question.pick==='bodies'?t('bodies'):question.pick==='edges'?t('edges'):question.pick==='faces'?t('faces'):question.pick==='points'?t('points'):t('sketches');
 if(question.body&&count){
  if(question.pick==='points'){if(picked.points?.some(pt=>pt.body?.id!==question.body))return t('Choose them on the body the agent named.');}
  else if(question.pick!=='bodies'&&question.pick!=='sketch'&&picked.body?.id!==question.body)return t('Choose them on the body the agent named.');
 }
 if(count<question.min||count>question.max)return question.min===question.max?t`Choose ${question.min} ${what}.`:t`Choose ${question.min} to ${question.max} ${what}.`;
 return undefined;
}

export type AgentAskOutcome='answered'|'declined'|'stale'|'busy'|'timeout';
export interface AgentAskAnswer {
 readonly outcome:AgentAskOutcome;
 readonly picked?:AgentPicked;
 /** The variant chosen: its number from 1 and label. */
 readonly chosen?:{readonly index:number;readonly label:string};
 readonly reason?:string;
}
const OUTCOMES=new Set<AgentAskOutcome>(['answered','declined','stale','busy','timeout']);
/** The editor's answer, checked against the question that was asked. */
export function readAskAnswer(value:unknown,question:AgentQuestion):AgentAskAnswer{
 const v=(value&&typeof value==='object'?value:{}) as Record<string,unknown>;
 const outcome=typeof v.outcome==='string'&&OUTCOMES.has(v.outcome as AgentAskOutcome)?v.outcome as AgentAskOutcome:'stale';
 const reason=typeof v.reason==='string'?v.reason.trim().slice(0,AGENT_REASON_MAX):'';
 if(outcome!=='answered')return {outcome,...(reason?{reason}:{})};
 if(question.kind==='choose'){
  // The number from 1, or {index, label} as the editor sends it.
  const raw=v.chosen,index=Number(raw&&typeof raw==='object'?(raw as {index?:unknown}).index:raw);
  if(!Number.isSafeInteger(index)||index<1||index>question.variants.length)return {outcome:'stale'};
  return {outcome,chosen:{index,label:question.variants[index-1].label},...(reason?{reason}:{})};
 }
 const p=(v.picked&&typeof v.picked==='object'?v.picked:{}) as AgentPicked;
 const readPoints=Array.isArray(p.points)?p.points.slice(0,AGENT_PICK_MAX).flatMap(pt=>{
  const c=(pt as {point?:unknown})?.point;
  if(!Array.isArray(c)||c.length!==3||c.some(n=>typeof n!=='number'||!Number.isFinite(n)))return [];
  const b=(pt as {body?:AgentPickedBody}).body;
  return [{point:[c[0],c[1],c[2]] as readonly [number,number,number],...(b&&typeof b.id==='string'&&typeof b.name==='string'?{body:{id:b.id,name:b.name}}:{})}];
 }):undefined;
 const readSketches=Array.isArray(p.sketches)?p.sketches.slice(0,AGENT_PICK_MAX).map(s=>({id:String(s.id),name:String(s.name),plane:String(s.plane)})):undefined;
 const picked:AgentPicked={bodies:Array.isArray(p.bodies)?p.bodies.slice(0,AGENT_PICK_MAX).map(b=>({id:String(b.id),name:String(b.name)})):[],
  ...(p.body?{body:{id:String(p.body.id),name:String(p.body.name)}}:{}),
  ...(Array.isArray(p.edges)?{edges:p.edges.slice(0,AGENT_PICK_MAX).map(e=>({number:Number(e.number),...(typeof e.reference==='string'?{reference:e.reference}:{})}))}:{}),
  ...(Array.isArray(p.faces)?{faces:p.faces.slice(0,AGENT_PICK_MAX).map(f=>({name:String(f.name),description:String(f.description)}))}:{}),
  ...(readPoints?{points:readPoints}:{}),
  ...(readSketches?{sketches:readSketches}:{})};
 if(question.kind==='pick'&&pickFits(question,picked))return {outcome:'stale'};
 return {outcome,picked,...(reason?{reason}:{})};
}
/** The sentence the agent gets when its question was not answered. */
export function agentAskRefusal(answer:AgentAskAnswer):string{
 switch(answer.outcome){
  case 'declined':return answer.reason?t`The user did not answer. Their reason: “${answer.reason}”.`:t('The user did not answer and gave no reason. Ask in words, or go on without it.');
  case 'busy':return t('The user is in the middle of an edit in the editor. Ask again in a moment.');
  case 'timeout':return t`The user did not answer within ${Math.round(AGENT_REVIEW_MS/60_000)} minutes.`;
  default:return t('The user changed the model while the question was open. Read the model again and ask again.');
 }
}
