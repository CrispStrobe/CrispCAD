// SPDX-License-Identifier: BSD-3-Clause
/**
 * Seeing an agent's change before it applies (P16). In a live session (apps/mcp/live.mjs, the editor's
 * live-panel.ts) an edit proposed by an agent waits for the user's Apply or Discard. This module holds what
 * both sides agree on and what can be tested without a screen: the comparison shown to the user (the
 * revision diff of the two documents, and from the built bodies the number of parts, the volume and the
 * size before and after), when a model is too large to build the preview without being asked, and the
 * answer the agent gets, with the reason the user typed. Nothing here changes a model or adds saved data.
 */
import {constructionInputs} from './document.js';
import type {CadDocument} from './document.js';
import {diffDocuments,diffGeometry} from './revision-diff.js';
import type {DiffBodyGeometry,RevisionDiff} from './revision-diff.js';
import {formatNumber,t} from './i18n.js';

/** Above this many triangles in the model as built now, the preview of a change is built only on request. */
export const AGENT_PREVIEW_TRIANGLES=400_000;
/** How long the agent waits for the user's decision, in milliseconds (10 minutes). */
export const AGENT_REVIEW_MS=10*60_000;
/** Longest reason the user can send with a decision. */
export const AGENT_REASON_MAX=500;

/** A body as the mesh kernel built it: enough to compare. */
export interface ReviewBody {
 readonly id:string;readonly name:string;readonly volume:number;
 readonly bounds:{readonly min:readonly number[];readonly max:readonly number[]};
 readonly reference?:boolean;readonly hole?:boolean;
}
export interface ReviewTotals {
 /** Bodies that are parts: not reference helpers, not hole cutters. */
 readonly parts:number;
 readonly volumeMm3:number;
 /** Size of the box around all parts (X, Y, Z); absent without parts. */
 readonly sizeMm?:readonly [number,number,number];
}
export interface AgentChangeReview {
 readonly label:string;
 readonly diff:RevisionDiff;
 /** With the built bodies only. */
 readonly before?:ReviewTotals;
 readonly after?:ReviewTotals;
 readonly bodies?:readonly DiffBodyGeometry[];
 /** Bodies to mark in the picture before (removed or changed) and after (added or changed). */
 readonly marked:{readonly before:readonly string[];readonly after:readonly string[]};
 /** The comparison in plain sentences, in the current language. */
 readonly lines:readonly string[];
}

const parts=(bodies:readonly ReviewBody[])=>bodies.filter(b=>!b.reference&&!b.hole);
export function reviewTotals(bodies:readonly ReviewBody[]):ReviewTotals{
 const solid=parts(bodies);
 if(!solid.length)return {parts:0,volumeMm3:0};
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const b of solid)for(let i=0;i<3;i++){min[i]=Math.min(min[i],b.bounds.min[i]);max[i]=Math.max(max[i],b.bounds.max[i]);}
 const sizeMm=[0,1,2].map(i=>Math.max(0,max[i]-min[i])) as [number,number,number];
 return {parts:solid.length,volumeMm3:solid.reduce((sum,b)=>sum+b.volume,0),...(sizeMm.every(Number.isFinite)?{sizeMm}:{})};
}
const mm=(value:number)=>formatNumber(value,{maximumFractionDigits:value!==0&&Math.abs(value)<10?2:1});
const volume=(value:number)=>formatNumber(value,{maximumFractionDigits:Math.abs(value)<100?2:0});
const signed=(value:number,format:(v:number)=>string)=>(value>0?'+':value<0?'−':'±')+format(Math.abs(value));
const size=(s:readonly number[]|undefined)=>s?s.map(mm).join(' × ')+' mm':t('nothing');
const names=(list:readonly {name:string}[])=>{const shown=list.slice(0,6).map(n=>n.name).join(', ');return list.length>6?t`${shown} and ${list.length-6} more`:shown;};

/** Field names of a node as the user knows them. */
const FIELD_WORDS:Record<string,string>={transform:'position',color:'colour',program:'script',size:'size',radius:'size',height:'size',name:'name',children:'parts',inputs:'parts',operation:'combination',physics:'material',role:'role'};
const fieldWords=(fields:readonly string[])=>[...new Set(fields.map(f=>t(FIELD_WORDS[f]??f)))].join(', ');

/**
 * What the agent's change does: `from` is the model now, `to` the proposed one. `built` holds the bodies of
 * both as the mesh kernel built them; without it (a large model whose preview was not asked for) only the
 * structural diff is said.
 */
export function reviewAgentChange(from:CadDocument,to:CadDocument,label:string,built?:{before:readonly ReviewBody[];after:readonly ReviewBody[]}):AgentChangeReview{
 const diff=diffDocuments(from,to,{from:t('Now'),to:t('After the change')}),lines:string[]=[];
 const marked={before:new Set<string>(),after:new Set<string>()};
 let before:ReviewTotals|undefined,after:ReviewTotals|undefined,bodies:DiffBodyGeometry[]|undefined;
 if(built){
  before=reviewTotals(built.before);after=reviewTotals(built.after);
  const measured=(list:readonly ReviewBody[])=>parts(list).map(b=>({id:b.id,name:b.name,volumeMm3:b.volume,areaMm2:0,boundsMm:b.bounds}));
  bodies=diffGeometry(measured(built.before),measured(built.after));
  lines.push(before.parts===after.parts?t`Parts: ${before.parts}, unchanged`:t`Parts: ${before.parts} → ${after.parts}`);
  const dv=after.volumeMm3-before.volumeMm3,scale=Math.max(1,before.volumeMm3,after.volumeMm3);
  lines.push(Math.abs(dv)<=1e-6*scale?t`Volume: ${volume(after.volumeMm3)} mm³, unchanged`:t`Volume: ${volume(before.volumeMm3)} → ${volume(after.volumeMm3)} mm³ (${signed(dv,volume)})`);
  const s0=before.sizeMm,s1=after.sizeMm,same=s0&&s1?s0.every((v,i)=>Math.abs(v-s1[i])<1e-6):s0===s1;
  lines.push(same?t`Size: ${size(s1)}, unchanged`:t`Size: ${size(s0)} → ${size(s1)}`);
  for(const b of bodies){
   if(b.status==='removed'||b.status==='changed')marked.before.add(b.id);
   if(b.status==='added'||b.status==='changed')marked.after.add(b.id);
  }
 }
 // Whole bodies: the diff's top-level nodes; a changed part inside a body marks the body it is built from.
 const rootOf=(doc:CadDocument,id:string)=>{if(doc.roots.includes(id))return id;for(const root of doc.roots){const seen=new Set<string>(),stack=[root];while(stack.length){const n=stack.pop()!;if(n===id)return root;if(seen.has(n))continue;seen.add(n);stack.push(...constructionInputs(doc.nodes[n]));}}return undefined;};
 const added=diff.nodes.added.filter(n=>n.root),removed=diff.nodes.removed.filter(n=>n.root);
 if(added.length)lines.push(t`Added: ${names(added)}`);
 if(removed.length)lines.push(t`Removed: ${names(removed)}`);
 const changedRoots=new Map<string,{name:string;fields:string[]}>();
 for(const c of diff.nodes.changed){const root=rootOf(to,c.id);if(!root)continue;const entry=changedRoots.get(root)??{name:to.nodes[root].name,fields:[]};entry.fields.push(...(c.root?c.fields:['children']));changedRoots.set(root,entry);}
 for(const n of diff.nodes.added)if(!n.root){const root=rootOf(to,n.id);if(root&&!added.some(a=>a.id===root)){const entry=changedRoots.get(root)??{name:to.nodes[root].name,fields:[]};entry.fields.push('children');changedRoots.set(root,entry);}}
 for(const [id,c] of changedRoots){lines.push(t`Changed: ${c.name} (${fieldWords(c.fields)})`);if(!built){marked.before.add(id);marked.after.add(id);}}
 if(!built){for(const n of added)marked.after.add(n.id);for(const n of removed)marked.before.add(n.id);}
 const p=diff.parameters,pc=p.added.length+p.removed.length+p.changed.length;
 if(pc)lines.push(t`Parameters: ${[...p.changed.map(x=>`${x.name} ${x.from} → ${x.to}`),...p.added.map(x=>`+${x.name} = ${x.to}`),...p.removed.map(x=>`−${x.name}`)].join(', ')}`);
 if(diff.document.fields.length&&!added.length&&!removed.length&&!changedRoots.size&&!pc)lines.push(t`Other settings of the model: ${diff.document.fields.join(', ')}`);
 if(diff.identical)lines.push(t('The change leaves the model as it is.'));
 return {label,diff,...(before?{before}:{}),...(after?{after}:{}),...(bodies?{bodies}:{}),marked:{before:[...marked.before],after:[...marked.after]},lines};
}
/** The preview of a change is built at once unless the model as built now is large. */
export const previewOnRequest=(triangles:number)=>triangles>AGENT_PREVIEW_TRIANGLES;

/** How a proposed change ended, as the editor tells the host. */
export type AgentAnswerOutcome='applied'|'discarded'|'stale'|'failed'|'busy'|'timeout';
export interface AgentAnswer {
 readonly outcome:AgentAnswerOutcome;
 /** Applied after the user looked at it, or at once because the user switched reviewing off. */
 readonly by?:'user'|'automatic';
 /** What the user typed (discarded or applied), or why it failed. */
 readonly reason?:string;
}
const OUTCOMES=new Set<AgentAnswerOutcome>(['applied','discarded','stale','failed','busy','timeout']);
/** An answer from the editor, checked; anything else is read as "the model changed meanwhile". */
export function readAgentAnswer(value:unknown):AgentAnswer{
 const v=(value&&typeof value==='object'?value:{}) as Record<string,unknown>;
 const outcome=typeof v.outcome==='string'&&OUTCOMES.has(v.outcome as AgentAnswerOutcome)?v.outcome as AgentAnswerOutcome:v.applied===true?'applied':'stale';
 const reason=typeof v.reason==='string'?v.reason.trim().slice(0,AGENT_REASON_MAX):'';
 return {outcome,...(outcome==='applied'?{by:v.by==='user'?'user' as const:'automatic' as const}:{}),...(reason?{reason}:{})};
}
/** The sentence the agent gets when its change was not applied. */
export function agentRefusal(answer:AgentAnswer):string{
 switch(answer.outcome){
  case 'discarded':return answer.reason?t`The user looked at this change and discarded it. Their reason: “${answer.reason}”. Nothing was changed.`:t('The user looked at this change and discarded it without a reason. Nothing was changed; ask them what they want.');
  case 'failed':return t`The change did not build in the editor: ${answer.reason??''} Nothing was changed.`;
  case 'busy':return t('The user is in the middle of an edit in the editor. Nothing was changed; try again in a moment.');
  case 'timeout':return t`The user did not decide within ${Math.round(AGENT_REVIEW_MS/60_000)} minutes. Nothing was changed.`;
  default:return t('The user changed the model in the editor. Read the model again and retry.');
 }
}
