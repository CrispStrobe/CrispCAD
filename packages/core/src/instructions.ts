// SPDX-License-Identifier: BSD-3-Clause
// Building instructions (document version 66): the order in which a model is built, kept with the model.
// A step adds bodies; a sub-assembly is built in steps of its own and then added whole in a step of the
// model (or of another sub-assembly), as many times as `count` says. LDraw imports keep each body's part
// number and colour, so the parts list counts ten equal bricks as one row. The booklet (parts page, one
// page per step, credits) is planned here; the pictures and the PDF are the geometry package's.
//
// Original code. The idea of steps and sub-assemblies follows LDraw's published file format (`0 STEP`) and
// what printed building instructions show; no code, layout or artwork of other programs was used.
import {t} from './i18n.js';
import type {CadDocument,Vec3} from './document.js';
import {activeRoots} from './assembly.js';
import {recordedSources,recordTerms} from './content-licence.js';
import {commandTokens} from './command-arguments.js';
import type {CommandToken} from './command-arguments.js';
import type {CadSession} from './session.js';

export const INSTRUCTIONS_DOCUMENT_VERSION=66;
/** Document version 74: per-step viewing direction (`BuildStep.view`, from LDraw `0 ROTSTEP` or `steps view`). */
export const INSTRUCTIONS_VIEW_DOCUMENT_VERSION=74;
export const INSTRUCTIONS_LIMITS={steps:2000,subassemblies:500,count:999} as const;

/** What an LDraw import knows about a body: the library part and its colour. */
export interface BuildPart {
 /** Part number as the library names it, without `.dat` (3001, 3062b, s/…, a sub-model's name never). */
 part:string;
 /** LDraw colour code (4) or direct colour (0x2RRGGBB). */
 colour:string;
 /** Colour name from the library (Red, Light_Bluish_Grey). */
 colourName?:string;
 /** The part's title in the library (Brick  2 x  4). */
 title?:string;
}
/** Viewing direction for one building step (world millimetres, Z up): `eye` towards the viewer. */
export interface BuildStepView {
 readonly eye:Vec3;
 readonly up?:Vec3;
}
/** One building step: bodies added in it, and whole sub-assemblies added in it. */
export interface BuildStep {
 id:string;
 /** Top-level bodies this step adds, in order. */
 bodies:string[];
 /** The sub-assembly this step builds; absent: the model itself. */
 sub?:string;
 /** Sub-assemblies finished before and added whole in this step. */
 add?:string[];
 /** Optional per-step viewing direction (document version 74; from `0 ROTSTEP` or `steps view`). */
 view?:BuildStepView;
}
/** Something built on its own and added whole (a sub-model of an LDraw file, a wheel built four times). */
export interface BuildSubassembly {
 id:string;
 name:string;
 /** How often it is built (default 1). Its steps show one; the further ones are `copies`. */
 count?:number;
 /** Bodies of the further copies: not drawn in the sub-assembly's own steps, added with it. */
 copies?:string[];
}
export interface BuildInstructions {
 version:1;
 /** In building order. A body is in at most one step (or among a sub-assembly's copies). */
 steps:BuildStep[];
 subassemblies?:BuildSubassembly[];
 /** LDraw part and colour of bodies, by body id. */
 parts?:Record<string,BuildPart>;
}

const idOk=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
const text=(v:unknown,limit=160):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=limit&&!/[\u0000-\u001f]/.test(v);
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export const LDRAW_PART_PATTERN=/^[a-z0-9][a-z0-9_.\/-]{0,63}$/i,LDRAW_COLOUR_PATTERN=/^(?:\d{1,5}|0x2[0-9A-Fa-f]{6})$/;

/** Refuses a malformed instructions block, or one that names bodies or sub-assemblies that do not exist. */
export function checkInstructions(doc:CadDocument){
 const b=doc.instructions;if(b===undefined)return;
 const fail=(why:string):never=>{throw new Error(t`Invalid building instructions: ${why}`);};
 if((doc.version as number)<INSTRUCTIONS_DOCUMENT_VERSION)fail(t('building instructions require document version 66'));
 if(!record(b)||b.version!==1||!Array.isArray(b.steps)||Object.keys(b).some(k=>!['version','steps','subassemblies','parts'].includes(k)))fail(t('unknown format'));
 if(b.steps.length>INSTRUCTIONS_LIMITS.steps)fail(t`more than ${INSTRUCTIONS_LIMITS.steps} steps`);
 const roots=new Set(doc.roots),placed=new Set<string>(),stepIds=new Set<string>(),subs=new Map<string,BuildSubassembly>();
 const body=(id:unknown)=>{if(!idOk(id)||!roots.has(id))fail(t`a step names a body that is not in the model: ${String(id).slice(0,96)}`);if(placed.has(id as string))fail(t`a body is in two steps: ${id as string}`);placed.add(id as string);};
 if(b.subassemblies!==undefined){
  if(!Array.isArray(b.subassemblies)||b.subassemblies.length>INSTRUCTIONS_LIMITS.subassemblies)fail(t('bad sub-assemblies'));
  for(const s of b.subassemblies){
   if(!record(s)||!idOk(s.id)||subs.has(s.id)||!text(s.name)||Object.keys(s).some(k=>!['id','name','count','copies'].includes(k)))fail(t('bad sub-assembly'));
   if(s.count!==undefined&&(!Number.isInteger(s.count)||s.count<2||s.count>INSTRUCTIONS_LIMITS.count))fail(t('a sub-assembly is built 2 to 999 times'));
   if(s.copies!==undefined){if(!Array.isArray(s.copies)||!s.copies.length)fail(t('bad sub-assembly copies'));s.copies.forEach(body);}
   subs.set(s.id,s);
  }
 }
 const addedIn=new Map<string,BuildStep>(),builtIn=new Set<string>();
 const vecOk=(v:unknown):v is Vec3=>Array.isArray(v)&&v.length===3&&v.every(n=>typeof n==='number'&&Number.isFinite(n))&&Math.hypot(v[0],v[1],v[2])>1e-6;
 for(const s of b.steps){
  if(!record(s)||!idOk(s.id)||stepIds.has(s.id)||!Array.isArray(s.bodies)||Object.keys(s).some(k=>!['id','bodies','sub','add','view'].includes(k)))fail(t('bad step'));
  if(s.view!==undefined){
   if((doc.version as number)<INSTRUCTIONS_VIEW_DOCUMENT_VERSION)fail(t('per-step views require document version 74'));
   if(!record(s.view)||!vecOk(s.view.eye)||(s.view.up!==undefined&&!vecOk(s.view.up))||Object.keys(s.view).some(k=>!['eye','up'].includes(k)))fail(t('bad step view'));
  }
  stepIds.add(s.id);s.bodies.forEach(body);
  if(s.sub!==undefined){if(!subs.has(s.sub))fail(t('a step builds a sub-assembly that does not exist'));builtIn.add(s.sub);}
  if(s.add!==undefined){
   if(!Array.isArray(s.add)||!s.add.length)fail(t('bad step'));
   for(const a of s.add){if(!subs.has(a))fail(t('a step adds a sub-assembly that does not exist'));if(addedIn.has(a))fail(t('a sub-assembly is added twice'));if(a===s.sub)fail(t('a sub-assembly cannot be added to itself'));addedIn.set(a,s);}
  }
  if(!s.bodies.length&&!s.add?.length)fail(t('a step adds nothing'));
 }
 // Sub-assemblies nest without a loop: follow each one's parent (the sub-assembly of the step that adds it).
 for(const id of subs.keys()){
  const seen=new Set<string>();let at:string|undefined=id;
  while(at!==undefined){if(seen.has(at))fail(t('sub-assemblies contain each other'));seen.add(at);at=addedIn.get(at)?.sub;}
 }
 for(const id of subs.keys())if(!builtIn.has(id)&&!subs.get(id)!.copies)fail(t('a sub-assembly has no step'));
 if(b.parts!==undefined){
  if(!record(b.parts))fail(t('bad part list'));
  for(const [id,p] of Object.entries(b.parts)){
   if(!idOk(id)||!roots.has(id))fail(t`a part names a body that is not in the model: ${id.slice(0,96)}`);
   if(!record(p)||typeof p.part!=='string'||!LDRAW_PART_PATTERN.test(p.part)||typeof p.colour!=='string'||!LDRAW_COLOUR_PATTERN.test(p.colour)||(p.colourName!==undefined&&!text(p.colourName,64))||(p.title!==undefined&&!text(p.title))||Object.keys(p).some(k=>!['part','colour','colourName','title'].includes(k)))fail(t`bad part of ${id}`);
  }
 }
}

/** Without bodies that are no longer top-level; empty steps and sub-assemblies go too. A new block, never a mutation. */
export function prunedInstructions(doc:Pick<CadDocument,'roots'|'instructions'>):BuildInstructions|undefined{
 const b=doc.instructions;if(!b)return undefined;
 const roots=new Set(doc.roots),keep=(ids:readonly string[])=>ids.filter(id=>roots.has(id));
 let subs:BuildSubassembly[]=(b.subassemblies??[]).map(s=>{const {copies,...rest}=s,kept=copies?keep(copies):[];return kept.length?{...rest,copies:kept}:rest;});
 let steps:BuildStep[]=b.steps.map(s=>({...s,bodies:keep(s.bodies)}));
 // A sub-assembly without steps or copies is gone; then the steps that only added it, and so on.
 for(let round=0;round<64;round++){
  const built=new Set(steps.filter(s=>s.sub!==undefined&&(s.bodies.length||s.add?.length)).map(s=>s.sub!));
  const alive=new Set(subs.filter(s=>built.has(s.id)||s.copies).map(s=>s.id));
  const next:BuildStep[]=steps.map((s):BuildStep=>{const {add,...rest}=s,kept=add?.filter(a=>alive.has(a));return kept?.length?{...rest,add:kept}:rest;})
   .filter(s=>s.bodies.length||s.add?.length).filter(s=>s.sub===undefined||alive.has(s.sub));
  const nextSubs=subs.filter(s=>alive.has(s.id)),stable=next.length===steps.length&&nextSubs.length===subs.length&&next.every((s,i)=>(s.add?.length??0)===(steps[i].add?.length??0));
  steps=next;subs=nextSubs;if(stable)break;
 }
 const parts=b.parts?Object.fromEntries(Object.entries(b.parts).filter(([id])=>roots.has(id))):undefined;
 if(!steps.length&&!(parts&&Object.keys(parts).length))return undefined;
 return {version:1,steps,...(subs.length?{subassemblies:subs}:{}),...(parts&&Object.keys(parts).length?{parts}:{})};
}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
/** Keeps the instructions in step with the model's bodies (every commit). */
export function pruneInstructions(doc:CadDocument){
 if(!doc.instructions)return;
 const next=prunedInstructions(doc);
 if(!next)delete doc.instructions;else if(!same(next,doc.instructions))doc.instructions=next;
}
/** The instructions of a fragment, with its new body ids, appended to a document's (insert, import). */
export function mergeInstructions(into:BuildInstructions|undefined,from:BuildInstructions,ids:ReadonlyMap<string,string>,newId:()=>string):BuildInstructions{
 const body=(id:string)=>ids.get(id)??id,subIds=new Map((from.subassemblies??[]).map(s=>[s.id,newId()]));
 const steps=from.steps.map(s=>({id:newId(),bodies:s.bodies.map(body),...(s.sub!==undefined?{sub:subIds.get(s.sub)!}:{}),...(s.add?{add:s.add.map(a=>subIds.get(a)!)}:{}),...(s.view?{view:structuredClone(s.view)}:{})}));
 const subs=(from.subassemblies??[]).map(s=>({...structuredClone(s),id:subIds.get(s.id)!,...(s.copies?{copies:s.copies.map(body)}:{})}));
 const parts=Object.fromEntries(Object.entries(from.parts??{}).map(([id,p])=>[body(id),structuredClone(p)]));
 const allSubs=[...(into?.subassemblies??[]),...subs],allParts={...(into?.parts??{}),...parts};
 return {version:1,steps:[...(into?.steps??[]),...steps],...(allSubs.length?{subassemblies:allSubs}:{}),...(Object.keys(allParts).length?{parts:allParts}:{})};
}

// ---- The parts list ----

/** The key bodies share when they are the same part: LDraw part and colour, else what the bill of materials uses. */
export function buildPartKey(doc:CadDocument,id:string):string{
 const tag=doc.instructions?.parts?.[id];
 if(tag)return `ldraw:${tag.part.toLowerCase()}|${tag.colour.toLowerCase()}`;
 const node=doc.nodes[id];if(!node)return `body:${id}`;
 const colour=node.color.toLowerCase();
 if(node.kind==='instance')return `part:${node.source}|${colour}`;
 if(Object.values(doc.nodes).some(n=>n.kind==='instance'&&n.source===id))return `part:${id}|${colour}`;
 if(node.generator)return `recipe:${JSON.stringify(node.generator)}|${node.kind}|${colour}`;
 if(node.kind==='code')return `code:${JSON.stringify(node.program)}|${colour}`;
 return `body:${id}`;
}
export interface BuildPartRow {
 readonly key:string;
 /** Shown name: the library title for LDraw parts, else the body's name. */
 readonly name:string;
 readonly part?:string;readonly colour?:string;readonly colourName?:string;
 /** #rrggbb. */
 readonly color:string;
 readonly quantity:number;
 readonly bodies:readonly string[];
 /** Some of these bodies are open surfaces (a part that did not close on import): counted, without volume. */
 readonly open?:boolean;
}
const plainName=(name:string)=>name.replace(/\s+\d+$/,'');
/** Bodies grouped into parts, in the order of their first body. */
export function buildPartRows(doc:CadDocument,bodies:readonly string[]):BuildPartRow[]{
 const rows=new Map<string,{key:string;name:string;part?:string;colour?:string;colourName?:string;color:string;bodies:string[];open:boolean}>();
 for(const id of bodies){
  const node=doc.nodes[id];if(!node)continue;
  const key=buildPartKey(doc,id),tag=doc.instructions?.parts?.[id],row=rows.get(key),open=(node as {surface?:boolean}).surface===true;
  if(row){row.bodies.push(id);row.open||=open;continue;}
  const source=node.kind==='instance'?doc.nodes[node.source]:undefined;
  rows.set(key,{key,name:tag?(tag.title??plainName(node.name)):plainName(source?.name??node.name),...(tag?{part:tag.part,colour:tag.colour,...(tag.colourName?{colourName:tag.colourName}:{})}:{}),color:node.color.toLowerCase(),bodies:[id],open});
 }
 return [...rows.values()].map(({open,...row})=>({...row,quantity:row.bodies.length,...(open?{open:true}:{})}));
}

// ---- The booklet ----

export interface BookletStep {
 /** 1-based, in booklet order. */
 readonly number:number;
 readonly id:string;
 /** The sub-assembly this step builds, and how often it is built. */
 readonly sub?:{readonly id:string;readonly name:string;readonly count:number};
 /** Bodies drawn in the picture: what is built so far of this model or sub-assembly. */
 readonly drawn:readonly string[];
 /** Bodies new in this step (highlighted): its own, and the sub-assemblies it adds. */
 readonly fresh:readonly string[];
 /** The loose parts of this step (one build of a sub-assembly). */
 readonly parts:readonly BuildPartRow[];
 /** Sub-assemblies added whole. */
 readonly adds:readonly {readonly id:string;readonly name:string;readonly count:number}[];
 /** Optional per-step viewing direction (from `0 ROTSTEP` or `steps view`). */
 readonly view?:BuildStepView;
}
export interface BookletCredit {
 /** `model`: files of the model itself and other recorded sources; `library`: the LDraw.org Parts Library. */
 readonly kind:'model'|'library';
 readonly title:string;
 readonly authors:readonly string[];
 readonly licence:string;
 readonly source?:string;
}
export interface Booklet {
 readonly title:string;
 /** Every part of the booklet, the open ones included. */
 readonly parts:readonly BuildPartRow[];
 readonly steps:readonly BookletStep[];
 /** Bodies that are in no step: not in the booklet. */
 readonly unplaced:readonly string[];
 readonly credits:readonly BookletCredit[];
 /** What the licences ask of whoever shares the booklet. */
 readonly obligations:readonly string[];
 /** Titles of sources that allow non-commercial use only. */
 readonly nonCommercial:readonly string[];
 readonly warnings:readonly string[];
}
const LDRAW_TRADEMARKS_NOTE='LEGO® and Technic are trademarks of the LEGO Group, which does not sponsor, authorize or endorse this project. LDraw™ is a trademark of the Estate of James Jessiman.';
export const bookletTrademarkNote=()=>t(LDRAW_TRADEMARKS_NOTE);

/** Everything one sub-assembly adds where it is added: its own steps' bodies, its copies, and what it adds itself. */
function subassemblyBodies(b:BuildInstructions,id:string,seen=new Set<string>()):string[]{
 if(seen.has(id))return [];seen.add(id);
 const own=b.steps.filter(s=>s.sub===id),sub=b.subassemblies?.find(s=>s.id===id);
 return [...own.flatMap(s=>[...s.bodies,...(s.add??[]).flatMap(a=>subassemblyBodies(b,a,seen))]),...(sub?.copies??[])];
}
/** The pages of the booklet: who is drawn and highlighted in each step, the parts of each step, the credits. */
export function planBooklet(doc:CadDocument):Booklet{
 const b=doc.instructions,active=new Set(activeRoots(doc)),solid=(id:string)=>active.has(id)&&doc.nodes[id]?.role!=='hole';
 const warnings:string[]=[];
 const steps:BookletStep[]=[],built=new Map<string,string[]>();
 const subs=new Map((b?.subassemblies??[]).map(s=>[s.id,s]));
 const placed=new Set<string>();
 for(const s of b?.steps??[]){
  const context=s.sub??'',sofar=built.get(context)??[];
  const adds=(s.add??[]).map(a=>{const sub=subs.get(a)!;if(!b!.steps.slice(0,b!.steps.indexOf(s)).some(x=>x.sub===a)&&b!.steps.some(x=>x.sub===a))warnings.push(t`Step ${steps.length+1} adds “${sub.name}” before it is built.`);return {id:a,name:sub.name,count:sub.count??1};});
  const addedBodies=(s.add??[]).flatMap(a=>subassemblyBodies(b!,a)).filter(solid),own=s.bodies.filter(solid);
  const fresh=[...own,...addedBodies],drawn=[...sofar,...fresh];
  built.set(context,drawn);fresh.forEach(id=>placed.add(id));(s.sub?subs.get(s.sub)?.copies??[]:[]).forEach(id=>placed.add(id));
  if(!fresh.length)continue;
  const sub=s.sub?subs.get(s.sub):undefined;
  steps.push({number:steps.length+1,id:s.id,...(sub?{sub:{id:sub.id,name:sub.name,count:sub.count??1}}:{}),drawn,fresh,parts:buildPartRows(doc,own),adds,...(s.view?{view:s.view}:{})});
 }
 const all=doc.roots.filter(solid),unplaced=all.filter(id=>!placed.has(id));
 if(b&&b.steps.length&&unplaced.length)warnings.push(t`${unplaced.length} bodies are in no step and are not in the booklet.`);
 // Credits: the records behind the booklet's bodies, the LDraw library's merged into one entry per licence.
 const bodies=steps.length?[...placed]:all,records=recordedSources(doc,bodies),credits:BookletCredit[]=[];
 const library=new Map<string,Set<string>>();
 for(const r of records){
  const a=r.asset,isLibrary=a.id.startsWith('ldraw-')&&a.licence.review==='accepted';
  const authors=a.author.split(/,\s*(?![^[]*\])/).map(s=>s.trim()).filter(s=>s&&s!=='unknown');
  if(isLibrary){const set=library.get(a.licence.spdx)??new Set<string>();authors.forEach(x=>set.add(x));library.set(a.licence.spdx,set);continue;}
  // The model's files by the same authors under the same licence are one entry, their titles listed.
  const people=a.author.split(/;\s*/).filter(x=>x&&x!=='not stated'),title=a.title.replace(/ and \d+ more files$/,''),same=credits.findIndex(c=>c.kind==='model'&&c.licence===a.licence.spdx&&c.authors.join('\n')===people.join('\n'));
  if(same<0)credits.push({kind:'model',title,authors:people,licence:a.licence.spdx,...(/^https:/.test(a.sourceUrl)?{source:a.sourceUrl}:{})});
  else if(!credits[same].title.split('; ').includes(title))credits[same]={...credits[same],title:`${credits[same].title}; ${title}`};
 }
 for(const [licence,authors] of library)credits.push({kind:'library',title:'LDraw.org Parts Library',authors:[...authors].sort((x,y)=>x.localeCompare(y)),licence,source:'https://library.ldraw.org'});
 const terms=recordTerms(records);
 return {title:doc.title,parts:buildPartRows(doc,steps.length?all.filter(id=>placed.has(id)):all),steps,unplaced,credits,obligations:terms.obligations,nonCommercial:terms.nonCommercial,warnings};
}

// ---- Editing ----

/** Steps made from the model's order, as a start for ordering by hand: one per body, one per assembly group, or one for all. */
export function stepsFromModel(doc:CadDocument,per:'body'|'group'|'all',newId:()=>string):BuildInstructions{
 const bodies=activeRoots(doc).filter(id=>doc.nodes[id]?.role!=='hole'&&!doc.nodes[id]?.reference||(doc.nodes[id] as {surface?:boolean}).surface);
 const parts=doc.instructions?.parts;
 let groups:string[][];
 if(per==='all')groups=bodies.length?[bodies]:[];
 else if(per==='body')groups=bodies.map(id=>[id]);
 else{
  const of=new Map<string,string>();
  for(const g of doc.assembly?.groups??[]){let top=g;while(top.parent){const up=doc.assembly!.groups!.find(x=>x.id===top.parent);if(!up)break;top=up;}for(const m of g.members)of.set(m,top.id);}
  const byGroup=new Map<string,string[]>();groups=[];
  for(const id of bodies){const g=of.get(id);if(!g){groups.push([id]);continue;}let list=byGroup.get(g);if(!list){byGroup.set(g,list=[]);groups.push(list);}list.push(id);}
 }
 return {version:1,steps:groups.map(list=>({id:newId(),bodies:list})),...(parts?{parts}:{})};
}
const blank=(b:BuildInstructions|undefined):BuildInstructions=>b?structuredClone(b):{version:1,steps:[]};
const removeBodies=(b:BuildInstructions,ids:ReadonlySet<string>)=>{
 b.steps=b.steps.map(s=>({...s,bodies:s.bodies.filter(id=>!ids.has(id))}));
 b.subassemblies=b.subassemblies?.map(s=>s.copies?{...s,copies:s.copies.filter(id=>!ids.has(id))}:s).map(s=>s.copies&&!s.copies.length?(({copies:_c,...rest})=>rest)(s):s);
};
const tidy=(b:BuildInstructions,roots:readonly string[]):BuildInstructions|undefined=>prunedInstructions({roots:[...roots],instructions:b});
/** Moves a step to another place (both 1-based, in the steps' order). */
export function moveStep(b:BuildInstructions,from:number,to:number):BuildInstructions{
 const next=blank(b),n=next.steps.length;
 if(!Number.isInteger(from)||!Number.isInteger(to)||from<1||to<1||from>n||to>n)throw new Error(t`There are ${n} steps; give numbers from 1 to ${n}.`);
 const [step]=next.steps.splice(from-1,1);next.steps.splice(to-1,0,step);return next;
}
/** Puts bodies into a step (1-based), taking them out of any other; `at` past the end makes a new step. */
export function putBodies(doc:CadDocument,bodies:readonly string[],at:number,options:{newStep?:boolean;newId:()=>string}):BuildInstructions|undefined{
 const next=blank(doc.instructions),n=next.steps.length,ids=new Set(bodies);
 if(!bodies.length)throw new Error(t('Name or select the bodies to put into the step.'));
 for(const id of bodies)if(!doc.roots.includes(id))throw new Error(t`Unknown body: ${id}`);
 if(!Number.isInteger(at)||at<1||at>n+1)throw new Error(t`Give a step from 1 to ${n+1}.`);
 const target=options.newStep||at===n+1?undefined:next.steps[at-1];
 removeBodies(next,ids);
 if(target)next.steps[at-1]={...next.steps[at-1],bodies:[...next.steps[at-1].bodies.filter(id=>!ids.has(id)),...bodies]};
 else next.steps.splice(at-1,0,{id:options.newId(),bodies:[...bodies],...(n&&at>1&&next.steps[at-2]?.sub?{sub:next.steps[at-2].sub}:{})});
 return tidy(next,doc.roots);
}
/** Joins step `at` (1-based) with the one after it. */
export function mergeSteps(doc:CadDocument,at:number):BuildInstructions|undefined{
 const next=blank(doc.instructions),n=next.steps.length;
 if(!Number.isInteger(at)||at<1||at>=n)throw new Error(t`Give a step from 1 to ${Math.max(1,n-1)} that has a step after it.`);
 const [a,b]=[next.steps[at-1],next.steps[at]];
 if((a.sub??'')!==(b.sub??''))throw new Error(t('These two steps build different things (the model and a sub-assembly) and cannot be joined.'));
 const add=[...(a.add??[]),...(b.add??[])];
 next.steps.splice(at-1,2,{id:a.id,bodies:[...a.bodies,...b.bodies],...(a.sub?{sub:a.sub}:{}),...(add.length?{add}:{}),...(a.view?{view:a.view}:b.view?{view:b.view}:{})});
 return tidy(next,doc.roots);
}
/** Sets or clears a step's viewing direction (1-based). */
export function setStepView(doc:CadDocument,at:number,view:BuildStepView|undefined):BuildInstructions|undefined{
 const next=blank(doc.instructions),n=next.steps.length;
 if(!Number.isInteger(at)||at<1||at>n)throw new Error(t`There are ${n} steps; give numbers from 1 to ${n}.`);
 const {view:_old,...rest}=next.steps[at-1];
 next.steps[at-1]=view?{...rest,view}:rest;
 return tidy(next,doc.roots);
}
const NAMED_STEP_VIEWS:Record<string,BuildStepView>={
 front:{eye:[0,-1,0.25],up:[0,0,1]},
 back:{eye:[0,1,0.25],up:[0,0,1]},
 left:{eye:[-1,0,0.25],up:[0,0,1]},
 right:{eye:[1,0,0.25],up:[0,0,1]},
 top:{eye:[0,-0.01,1],up:[0,1,0]},
 bottom:{eye:[0,0.01,-1],up:[0,1,0]},
 iso:{eye:[-1,-1.35,1.05],up:[0,0,1]},
};
/** Removes a step: its bodies are in no step afterwards. */
export function removeStep(doc:CadDocument,at:number):BuildInstructions|undefined{
 const next=blank(doc.instructions),n=next.steps.length;
 if(!Number.isInteger(at)||at<1||at>n)throw new Error(t`There are ${n} steps; give numbers from 1 to ${n}.`);
 next.steps.splice(at-1,1);return tidy(next,doc.roots);
}

const STEPS_USAGE='steps | steps new [--per body|group|all] | steps put <bodies…> in <n> | steps add <bodies…> [at <n>] | steps move <n> to <m> | steps merge <n> | steps view <n> <front|back|left|right|top|bottom|iso|default|az el> | steps remove <n> | steps clear';
export const stepsUsage=()=>t`Usage: ${STEPS_USAGE}.`;
const usageError=()=>new Error(stepsUsage());
const quote=(s:string)=>JSON.stringify(s);

/** The steps in words, for the terminal, MCP and the CLI. */
export function formatSteps(doc:CadDocument):string{
 const b=doc.instructions;
 if(!b?.steps.length)return t('No building steps yet. steps new makes one step per body in the model’s order, to be ordered by hand.');
 const booklet=planBooklet(doc),subs=new Map((b.subassemblies??[]).map(s=>[s.id,s])),name=(id:string)=>doc.nodes[id]?.name??id;
 const lines=b.steps.map((s,i)=>{
  const sub=s.sub?subs.get(s.sub):undefined,rows=buildPartRows(doc,s.bodies);
  const what=[...rows.map(r=>`${r.quantity} × ${r.name}${r.colourName?` (${r.colourName.replace(/_/g,' ')})`:''}`),...(s.add??[]).map(a=>t`the sub-assembly “${subs.get(a)?.name??a}”${(subs.get(a)?.count??1)>1?` × ${subs.get(a)!.count}`:''}`)];
  return `  ${i+1}. ${sub?`[${sub.name}${(sub.count??1)>1?` × ${sub.count}`:''}] `:''}${what.join(', ')||t('nothing')}`;
 });
 const parts=booklet.parts.reduce((n,r)=>n+r.quantity,0);
 return [t`Building steps: ${b.steps.length} steps, ${parts} parts in ${booklet.parts.length} kinds.`,...lines,
  ...(booklet.unplaced.length?[t`In no step: ${booklet.unplaced.slice(0,12).map(name).join(', ')}${booklet.unplaced.length>12?', …':''}.`]:[]),
  ...booklet.warnings.filter(w=>!/are in no step/.test(w)&&!/in keinem Schritt/.test(w))].join('\n');
}
export interface StepsCommand {readonly invocation:string;readonly edits:boolean;run(session:CadSession):string}
const stepNumber=(token:CommandToken|undefined)=>{const n=Number(token?.value);if(!token||!Number.isInteger(n))throw usageError();return n;};
function bodiesOf(session:CadSession,tokens:readonly CommandToken[]):string[]{
 const doc=session.state.document;
 if(!tokens.length)return session.state.selection.filter(id=>doc.roots.includes(id));
 return [...new Set(tokens.map(({value})=>{
  if(doc.roots.includes(value))return value;
  const matches=doc.roots.filter(id=>doc.nodes[id].name===value);
  if(matches.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${value}`);
  return matches[0];
 }))];
}
/** `steps …`: list, make, reorder and change building steps; every change is one Undo step. */
export function parseStepsCommand(session:CadSession,tail:string,newId:()=>string):StepsCommand{
 const tokens=commandTokens(tail),word=(i:number)=>tokens[i]&&!tokens[i].quoted?tokens[i].value.toLowerCase():'';
 const action=word(0)||'list';
 const edit=(invocation:string,make:(doc:CadDocument)=>BuildInstructions|undefined,say:(doc:CadDocument)=>string):StepsCommand=>({invocation,edits:true,run(target){target.setInstructions(make(target.state.document));return say(target.state.document);}});
 const count=(doc:CadDocument)=>doc.instructions?.steps.length??0;
 switch(action){
  case 'list':if(tokens.length>1)throw usageError();return {invocation:'steps',edits:false,run:target=>formatSteps(target.state.document)};
  case 'new':{
   let per:'body'|'group'|'all'='body';
   if(tokens.length===3&&word(1)==='--per'&&['body','group','all'].includes(word(2)))per=word(2) as typeof per;else if(tokens.length!==1)throw usageError();
   return edit(`steps new --per ${per}`,doc=>stepsFromModel(doc,per,newId),doc=>t`Made ${count(doc)} steps from the model’s order. Order them by hand: steps move, steps put, steps merge.`+'\n'+formatSteps(doc));
  }
  case 'put':case 'add':{
   const inAt=tokens.findIndex((tk,i)=>i>0&&!tk.quoted&&['in','at','into'].includes(tk.value.toLowerCase()));
   if(action==='put'&&inAt<0)throw usageError();
   const bodies=bodiesOf(session,tokens.slice(1,inAt<0?undefined:inAt)),n=count(session.state.document);
   const at=inAt<0?n+1:stepNumber(tokens[inAt+1]);if(inAt>=0&&tokens.length>inAt+2)throw usageError();
   return edit(`steps ${action} ${bodies.map(quote).join(' ')} ${action==='put'?'in':'at'} ${at}`,doc=>putBodies(doc,bodies,at,{newStep:action==='add',newId}),doc=>(action==='add'?t`New step ${at} with ${bodies.length} bodies.`:t`${bodies.length} bodies are in step ${at} now.`)+'\n'+formatSteps(doc));
  }
  case 'move':{
   const from=stepNumber(tokens[1]);if(word(2)!=='to'||tokens.length!==4)throw usageError();const to=stepNumber(tokens[3]);
   return edit(`steps move ${from} to ${to}`,doc=>moveStep(blank(doc.instructions),from,to),doc=>t`Step ${from} is step ${to} now.`+'\n'+formatSteps(doc));
  }
  case 'merge':{if(tokens.length!==2)throw usageError();const at=stepNumber(tokens[1]);return edit(`steps merge ${at}`,doc=>mergeSteps(doc,at),doc=>t`Joined steps ${at} and ${at+1}.`+'\n'+formatSteps(doc));}
  case 'view':{
   const at=stepNumber(tokens[1]);
   if(tokens.length===3){
    const name=word(2);
    if(name==='default'||name==='reset'||name==='clear')return edit(`steps view ${at} default`,doc=>setStepView(doc,at,undefined),doc=>t`Step ${at} uses the default view.`+'\n'+formatSteps(doc));
    const named=NAMED_STEP_VIEWS[name];if(!named)throw usageError();
    return edit(`steps view ${at} ${name}`,doc=>setStepView(doc,at,named),doc=>t`Step ${at} looks from ${name}.`+'\n'+formatSteps(doc));
   }
   if(tokens.length===4){
    const az=Number(tokens[2].value),el=Number(tokens[3].value);
    if(!Number.isFinite(az)||!Number.isFinite(el)||el<-89||el>89)throw usageError();
    const a=az*Math.PI/180,e=el*Math.PI/180,eye:Vec3=[Math.cos(e)*Math.sin(a),-Math.cos(e)*Math.cos(a),Math.sin(e)];
    return edit(`steps view ${at} ${az} ${el}`,doc=>setStepView(doc,at,{eye,up:[0,0,1]}),doc=>t`Step ${at} view set.`+'\n'+formatSteps(doc));
   }
   throw usageError();
  }
  case 'remove':case 'delete':{if(tokens.length!==2)throw usageError();const at=stepNumber(tokens[1]);return edit(`steps remove ${at}`,doc=>removeStep(doc,at),doc=>t`Removed step ${at}; its bodies are in no step now.`+'\n'+formatSteps(doc));}
  case 'clear':{if(tokens.length!==1)throw usageError();return edit('steps clear',doc=>{const parts=doc.instructions?.parts;return parts?{version:1,steps:[],parts}:undefined;},()=>t('Removed all building steps. Part numbers and colours stay.'));}
  default:throw usageError();
 }
}
