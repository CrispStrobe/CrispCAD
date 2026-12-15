// SPDX-License-Identifier: BSD-3-Clause
/**
 * Requirements kept in the model (document version 64): "at most 88 mm wide", "under 40 g", "at least 0.2 mm
 * between the board and the base", "the M3 hole stays 3.2", "wall between 1.2 and 3". Each one is a bound (at most
 * or at least) on one measured value:
 *
 *   size        a body's extent along X, Y or Z (or of all solid bodies together)      mm   mesh
 *   volume      a body's volume (or all solid bodies')                                mm³  mesh
 *   mass        volume × the body's material density                                    g   mesh
 *   clearance   the smallest gap between two bodies (0 when they overlap), or (version 65) how far the first can   mm   mesh
 *               move along an axis, or sideways in X and Y, before it runs into the second
 *   hole        the diameter of the cylindrical face nearest a point on a body          mm   exact
 *   parameter   a document parameter, or a coded body's `body.param`               its unit  model
 *
 * They are checked with what the sweep and the interference check already compute (`DesignMeasureHost`, with
 * `gaps` for clearances) and, for holes, with the exact kernel's named faces. Every result says which it used:
 * the mesh, the exact body, or the model's own numbers. Core holds the data, its checks, the command and the
 * formatting; hosts measure.
 */
import type {CadDocument,Vec3} from './document.js';
import type {CadSession} from './session.js';
import type {DesignMeasureHost,DesignMeasurement} from './parameter-sweep.js';
import {sweepParameters} from './parameter-sweep.js';
import type {ExactCommandHost} from './exact-commands.js';
import {listFaces} from './face-listing.js';
import {bodyMaterial} from './materials.js';
import {commandTokens,parseCommandPoint} from './command-arguments.js';
import type {CommandToken} from './command-arguments.js';
import {t} from './i18n.js';

export const REQUIREMENTS_DOCUMENT_VERSION=64;
/** A clearance along a direction and a hole chosen by its face name. */
export const REQUIREMENT_DETAILS_DOCUMENT_VERSION=65;
export const CLEARANCE_DIRECTIONS=['x','y','z','xy'] as const;
export type ClearanceDirection=typeof CLEARANCE_DIRECTIONS[number];
export const MAX_REQUIREMENTS=64;
export const REQUIREMENT_KINDS=['size','volume','mass','clearance','hole','parameter'] as const;
export type RequirementKind=typeof REQUIREMENT_KINDS[number];
export interface Requirement {
 id:string;
 kind:RequirementKind;
 /** `max`: the value may be at most `value`; `min`: at least. */
 bound:'max'|'min';
 value:number;
 /** size, volume, mass: one top-level body (absent: all solid bodies together); clearance: the first body; hole: the body. */
 body?:string;
 /** clearance: the second body. */
 other?:string;
 /** size: the axis. */
 axis?:'x'|'y'|'z';
 /** hole: a point (world mm) on or near the hole. */
 at?:Vec3;
 /** hole (version 65): the stable name of its cylindrical face (`faces <body> --kind cylinder` lists them). */
 face?:string;
 /** clearance (version 65): measured as the free travel of `body` along ±this axis, or in ±X and ±Y (`xy`, sideways),
  * before it runs into `other`; resting on it is no collision. Without it: the smallest gap. */
 direction?:ClearanceDirection;
 /** parameter: a document parameter's name, or `<body id>.<param>` of a coded body. */
 parameter?:string;
 /** A few words of the user's own ("fits the drawer"). */
 note?:string;
}
export type RequirementBasis='mesh'|'exact'|'model';
export interface RequirementResult {
 readonly id:string;
 /** The requirement in words, in the current language. */
 readonly text:string;
 /** True: holds; false: broken; null: could not be checked (`message` says why). */
 readonly ok:boolean|null;
 readonly measured?:number;
 /** clearance: the gap is at least `measured` (no closer pair was found within the search). */
 readonly atLeast?:true;
 readonly unit:string;
 readonly basis:RequirementBasis;
 /** One sentence: "Base: width (X) at most 88 mm: 87.8 mm, holds (mesh)." */
 readonly message:string;
 /** Bodies to mark when it is broken. */
 readonly bodies:readonly string[];
}

const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const finite=(v:unknown,min=-1e9,max=1e9):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const idOk=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9_.:-]{1,128}$/.test(v);
const KEYS:Record<RequirementKind,readonly string[]>={size:['axis'],volume:[],mass:[],clearance:['other','direction'],hole:['at','face'],parameter:['parameter']};

/** Validates `doc.requirements` (checkDocument). */
export function checkRequirements(doc:CadDocument){
 const list=(doc as {requirements?:unknown}).requirements;
 if(list===undefined)return;
 if((doc.version as number)<REQUIREMENTS_DOCUMENT_VERSION)throw new Error(t('Requirements need document version 64'));
 if(!Array.isArray(list)||!list.length||list.length>MAX_REQUIREMENTS)throw new Error(t`At most ${MAX_REQUIREMENTS} requirements, and no empty list`);
 const ids=new Set<string>();
 for(const r of list){
  const bad=()=>new Error(t`Invalid requirement ${record(r)&&typeof r.id==='string'?r.id:'?'}`);
  if(!record(r)||!idOk(r.id)||ids.has(r.id)||!(REQUIREMENT_KINDS as readonly string[]).includes(String(r.kind))||(r.bound!=='max'&&r.bound!=='min')||!finite(r.value))throw bad();
  ids.add(r.id);
  const kind=r.kind as RequirementKind,allowed=new Set(['id','kind','bound','value','body','note',...KEYS[kind]]);
  if(Object.keys(r).some(k=>!allowed.has(k)))throw bad();
  if(r.note!==undefined&&(typeof r.note!=='string'||!r.note.trim()||r.note.length>120))throw bad();
  if(r.body!==undefined&&(!idOk(r.body)||!doc.roots.includes(r.body)))throw bad();
  if((kind==='clearance'||kind==='hole')&&r.body===undefined)throw bad();
  if(kind==='size'&&!['x','y','z'].includes(String(r.axis)))throw bad();
  if(kind==='clearance'&&(!idOk(r.other)||!doc.roots.includes(r.other)||r.other===r.body))throw bad();
  if(kind==='hole'&&(r.at===undefined)===(r.face===undefined))throw bad();
  if(r.at!==undefined&&(!Array.isArray(r.at)||r.at.length!==3||!r.at.every(v=>finite(v))))throw bad();
  if(r.face!==undefined&&(typeof r.face!=='string'||!/^\S{1,200}$/.test(r.face)))throw bad();
  if(r.direction!==undefined&&!(CLEARANCE_DIRECTIONS as readonly string[]).includes(String(r.direction)))throw bad();
  if((r.face!==undefined||r.direction!==undefined)&&(doc.version as number)<REQUIREMENT_DETAILS_DOCUMENT_VERSION)throw new Error(t('A clearance along a direction and a hole by its face name need document version 65'));
  if(kind==='parameter'&&(typeof r.parameter!=='string'||!r.parameter.trim()||r.parameter.length>160))throw bad();
  if(kind!=='parameter'&&(r.value<0))throw bad();
 }
}
/** Requirements whose bodies are gone go with them (pruneDocument). */
export function pruneRequirements(doc:CadDocument){
 const list=doc.requirements;if(!list)return;
 const roots=new Set(doc.roots),kept=list.filter(r=>(r.body===undefined||roots.has(r.body))&&(r.other===undefined||roots.has(r.other)));
 if(kept.length!==list.length){if(kept.length)doc.requirements=kept;else delete doc.requirements;}
}

const nameOf=(doc:CadDocument,id:string|undefined)=>id===undefined?t('all bodies'):doc.nodes[id]?.name??id;
const unitOf=(doc:CadDocument,r:Requirement):string=>{
 if(r.kind==='volume')return 'mm³';if(r.kind==='mass')return 'g';
 if(r.kind==='parameter'){const p=parameterOf(doc,r.parameter!);return p?.unit==='deg'?'°':p?.unit==='scalar'?'':'mm';}
 return 'mm';
};
export const formatRequirementNumber=(value:number)=>String(Number(value.toPrecision(6))+0);
const amount=(value:number,unit:string)=>unit?`${formatRequirementNumber(value)} ${unit}`.replace(' °','°'):formatRequirementNumber(value);
function parameterOf(doc:CadDocument,key:string){
 try{return sweepParameters(doc).find(p=>p.key===key||p.kind==='code'&&p.nodeId!==undefined&&`${p.nodeId}.${p.name}`===key);}catch{return undefined;}
}
const directionWords=(d:ClearanceDirection)=>d==='xy'?t('sideways (X, Y)'):d==='x'?t('along X'):d==='y'?t('along Y'):t('along Z');
/** The requirement in words: "Base: width (X) at most 88 mm". */
export function describeRequirement(doc:CadDocument,r:Requirement):string{
 const bound=r.bound==='max'?t('at most'):t('at least'),limit=amount(r.value,unitOf(doc,r));
 let text:string;
 switch(r.kind){
  case 'size':text=t`${nameOf(doc,r.body)}: ${r.axis==='x'?t('width (X)'):r.axis==='y'?t('depth (Y)'):t('height (Z)')} ${bound} ${limit}`;break;
  case 'volume':text=t`${nameOf(doc,r.body)}: volume ${bound} ${limit}`;break;
  case 'mass':text=t`${nameOf(doc,r.body)}: mass ${bound} ${limit}`;break;
  case 'clearance':text=r.direction===undefined?t`Clearance between ${nameOf(doc,r.body)} and ${nameOf(doc,r.other)} ${bound} ${limit}`
   :t`Clearance of ${nameOf(doc,r.body)} to ${nameOf(doc,r.other)} ${directionWords(r.direction)} ${bound} ${limit}`;break;
  // The face's name starts with the body's id, which the words already say by its name.
  case 'hole':text=r.face!==undefined?t`${nameOf(doc,r.body)}: hole ${r.face.startsWith(`${r.body}:`)?r.face.slice(r.body!.length+1):r.face} ${bound} ${limit} across`:t`${nameOf(doc,r.body)}: hole at ${r.at!.map(formatRequirementNumber).join(', ')} ${bound} ${limit} across`;break;
  case 'parameter':{const p=parameterOf(doc,r.parameter!);text=t`Parameter ${p?.key??r.parameter!} ${bound} ${limit}`;break;}
 }
 return r.note?`${text} (${r.note})`:text;
}

/** What a measurement must include for these requirements: the pairs whose gap is wanted. */
export function requirementGaps(requirements:readonly Requirement[]):{a:string;b:string;searchMm:number;direction?:ClearanceDirection}[]{
 return requirements.filter(r=>r.kind==='clearance').map(r=>({a:r.body!,b:r.other!,searchMm:Math.max(r.value,0)+0.5,...(r.direction?{direction:r.direction}:{})}));
}
const BASIS_WORD=(basis:RequirementBasis)=>basis==='mesh'?t('mesh'):basis==='exact'?t('exact body'):t('model');
function result(doc:CadDocument,r:Requirement,basis:RequirementBasis,bodies:readonly string[],measured:number|undefined,error?:string,atLeast?:boolean):RequirementResult{
 const text=describeRequirement(doc,r),unit=unitOf(doc,r);
 if(measured===undefined)return {id:r.id,text,ok:null,unit,basis,bodies,message:t`${text}: not checked: ${error??t('no value')} (${BASIS_WORD(basis)}).`};
 const tolerance=1e-9*Math.max(1,Math.abs(r.value));
 // A gap known only as "at least x": enough for a lower bound at x or below; for an upper bound it is broken.
 const ok=r.bound==='max'?(!atLeast&&measured<=r.value+tolerance):(measured>=r.value-tolerance);
 const shown=atLeast?t`at least ${amount(measured,unit)}`:amount(measured,unit);
 return {id:r.id,text,ok,measured,...(atLeast?{atLeast:true as const}:{}),unit,basis,bodies,message:ok?t`${text}: ${shown}, holds (${BASIS_WORD(basis)}).`:t`${text}: ${shown}, broken (${BASIS_WORD(basis)}).`};
}
const solidIds=(doc:CadDocument)=>doc.roots.filter(id=>!doc.nodes[id].reference&&doc.nodes[id].role!=='hole');

/** Holes measured on the exact body: diameter of the nearest cylindrical face, or why not. */
export type HoleMeasures=ReadonlyMap<string,{diameterMm:number}|{error:string}>;
/**
 * The results for a measured model. `measurement` comes from a `DesignMeasureHost` asked for `requirementGaps`;
 * `holes` from `measureRequirementHoles` (absent: hole requirements are reported as not checked yet).
 */
export function evaluateRequirements(doc:CadDocument,measurement:DesignMeasurement|undefined,holes?:HoleMeasures,requirements:readonly Requirement[]=doc.requirements??[]):RequirementResult[]{
 const bodies=new Map((measurement?.bodies??[]).map(b=>[b.id,b]));
 return requirements.map(r=>{
  switch(r.kind){
   case 'size':case 'volume':case 'mass':{
    const ids=r.body!==undefined?[r.body]:solidIds(doc).filter(id=>bodies.has(id));
    if(!measurement)return result(doc,r,'mesh',ids,undefined,t('the model is not built yet'));
    const found=ids.map(id=>bodies.get(id)).filter(b=>!!b);
    if(!found.length)return result(doc,r,'mesh',ids,undefined,t('the body has no solid geometry'));
    if(r.kind==='size'){const k=['x','y','z'].indexOf(r.axis!);return result(doc,r,'mesh',ids,Math.max(...found.map(b=>b!.boundsMm.max[k]))-Math.min(...found.map(b=>b!.boundsMm.min[k])));}
    if(r.kind==='volume')return result(doc,r,'mesh',ids,found.reduce((n,b)=>n+b!.volumeMm3,0));
    return result(doc,r,'mesh',ids,found.reduce((n,b)=>n+b!.volumeMm3*bodyMaterial(doc.nodes[b!.id]).densityKgM3*1e-6,0));
   }
   case 'clearance':{
    const pair=[r.body!,r.other!];
    // A directional clearance moves the first body; a plain gap is the same either way round.
    const gap=measurement?.gaps?.find(g=>g.direction===r.direction&&(g.a===r.body&&g.b===r.other||r.direction===undefined&&g.a===r.other&&g.b===r.body));
    if(!gap)return result(doc,r,'mesh',pair,undefined,measurement?t('a body has no solid geometry'):t('the model is not built yet'));
    const said=(base:RequirementResult,why:string):RequirementResult=>({...base,message:base.message.replace(/ \(([^()]*)\)\.$/,` (${why}; $1).`)});
    if(gap.overlapMm3>0)return said(result(doc,r,'mesh',pair,0),t`they overlap by ${formatRequirementNumber(gap.overlapMm3)} mm³`);
    if(gap.gapMm===0&&r.direction===undefined)return said(result(doc,r,'mesh',pair,0),t('they touch'));
    if(r.direction!==undefined&&gap.gapMm!==null&&gap.towards)return said(result(doc,r,'mesh',pair,gap.gapMm),t`first in ${gap.towards}`);
    return gap.gapMm===null?result(doc,r,'mesh',pair,gap.searchMm,undefined,true):result(doc,r,'mesh',pair,gap.gapMm);
   }
   case 'hole':{
    const hole=holes?.get(r.id);
    if(!hole)return result(doc,r,'exact',[r.body!],undefined,t('waiting for the exact kernel'));
    return 'error' in hole?result(doc,r,'exact',[r.body!],undefined,hole.error):result(doc,r,'exact',[r.body!],hole.diameterMm);
   }
   case 'parameter':{
    const p=parameterOf(doc,r.parameter!);
    return p?result(doc,r,'model',p.nodeId?[p.nodeId]:[],p.value):result(doc,r,'model',[],undefined,t`there is no parameter ${r.parameter!}`);
   }
  }
 });
}

/** Diameters of the holes that hole requirements point at, from the exact kernel's named faces. */
export async function measureRequirementHoles(doc:CadDocument,exact:ExactCommandHost,requirements:readonly Requirement[]=doc.requirements??[],signal?:AbortSignal):Promise<Map<string,{diameterMm:number}|{error:string}>>{
 const out=new Map<string,{diameterMm:number}|{error:string}>(),holes=requirements.filter(r=>r.kind==='hole');
 const bodies=[...new Set(holes.map(r=>r.body!))];
 if(!bodies.length)return out;
 let listed:Awaited<ReturnType<ExactCommandHost['run']>>;
 try{listed=await exact.run({operation:'faces',document:doc,bodies,...(holes.some(r=>r.at)?{faceMesh:true}:{})},signal);}
 catch(error){for(const r of holes)out.set(r.id,{error:error instanceof Error?error.message:String(error)});return out;}
 if(listed.operation!=='faces'){for(const r of holes)out.set(r.id,{error:t('The exact kernel returned an unexpected result.')});return out;}
 for(const r of holes){
  if(r.face!==undefined){
   // By name: the face itself, whatever else changed around it.
   const named=listFaces(listed.bodies.filter(b=>b.id===r.body),{})[0]?.faces.find(f=>f.name===r.face);
   if(!named)out.set(r.id,{error:t`the body has no face ${r.face} any more; faces ${r.body} --kind cylinder lists its holes`});
   else if(named.radiusMm===undefined)out.set(r.id,{error:t`face ${r.face} is not round (${named.surface})`});
   else out.set(r.id,{diameterMm:2*named.radiusMm});
   continue;
  }
  const nearest=listFaces(listed.bodies.filter(b=>b.id===r.body),{kind:'cylinder',near:r.at!,limit:1})[0]?.faces[0];
  if(!nearest||nearest.radiusMm===undefined)out.set(r.id,{error:t('no cylindrical face on this body')});
  else if((nearest.distanceMm??0)>Math.max(2,nearest.radiusMm))out.set(r.id,{error:t`no hole within ${formatRequirementNumber(Math.max(2,nearest.radiusMm))} mm of the point`});
  else out.set(r.id,{diameterMm:2*nearest.radiusMm});
 }
 return out;
}

/** The round faces of a body, for choosing a hole by name (the Requirements panel): name, diameter and a point on it. */
export async function listHoleFaces(doc:CadDocument,exact:ExactCommandHost,body:string,signal?:AbortSignal):Promise<{name:string;diameterMm:number;point:Vec3;surface:string}[]>{
 const listed=await exact.run({operation:'faces',document:doc,bodies:[body]},signal);
 if(listed.operation!=='faces')throw new Error(t('The exact kernel returned an unexpected result.'));
 return (listFaces(listed.bodies,{kind:'cylinder'})[0]?.faces??[]).filter(f=>f.radiusMm!==undefined).map(f=>({name:f.name,diameterMm:2*f.radiusMm!,point:f.point,surface:f.surface}));
}
export interface RequirementHosts {measure?:DesignMeasureHost;exact?:ExactCommandHost}
/** Checks every requirement of a document: measured on the mesh, holes on the exact body when a kernel is there. */
export async function checkDocumentRequirements(doc:CadDocument,hosts:RequirementHosts,signal?:AbortSignal):Promise<RequirementResult[]>{
 const requirements=doc.requirements??[];if(!requirements.length)return [];
 const meshNeeded=requirements.some(r=>r.kind!=='parameter'&&r.kind!=='hole');
 const measurement=meshNeeded&&hosts.measure?await hosts.measure.measure(doc,{gaps:requirementGaps(requirements)},signal):undefined;
 const holes=hosts.exact&&requirements.some(r=>r.kind==='hole')?await measureRequirementHoles(doc,hosts.exact,requirements,signal):undefined;
 return evaluateRequirements(doc,measurement,holes,requirements);
}
/** One line per result; broken ones first. */
export function formatRequirementResults(results:readonly RequirementResult[]):string{
 if(!results.length)return t('No requirements. Add one with require size|volume|mass|clearance|hole|param ….');
 const broken=results.filter(r=>r.ok===false).length,open=results.filter(r=>r.ok===null).length;
 const head=broken?t`${broken} of ${results.length} requirements broken.`:open?t`${results.length-open} of ${results.length} requirements hold; ${open} not checked.`:t`All ${results.length} requirements hold.`;
 const order=[...results].sort((a,b)=>(a.ok===false?0:a.ok===null?1:2)-(b.ok===false?0:b.ok===null?1:2));
 return [head,...order.map(r=>`${r.ok===false?'✗':r.ok===null?'…':'✓'} ${r.message}`)].join('\n');
}

// The require command: terminal, MCP cad_run_commands and the CLI run.
//   require [list|check]
//   require size x|y|z max|min <mm> [body]          require volume max|min <mm³> [body]      require mass max|min <g> [body]
//   require clearance <body> <body> [sideways|along x|y|z] max|min <mm>   require hole <body> face <name>|at X,Y,Z max|min <mm>  require param <name> max|min <value>
//   require set <number|id> max|min <value>          require remove <number|id>
//   [--note "text"] after an added requirement
export const REQUIRE_USAGE='require [list|check] | require size x|y|z max|min <mm> ["body"] | require volume|mass max|min <value> ["body"] | require clearance "A" "B" [sideways|along x|y|z] max|min <mm> | require hole "body" face <name>|at X,Y,Z max|min <mm> | require param <name> max|min <value> | require set <number> max|min <value> | require remove <number> [--note "text"]';
export interface RequireCommand {
 readonly invocation:string;
 /** Adds, changes or removes a requirement (one Undo step); otherwise it lists or checks. */
 readonly edits:boolean;
 /** Measures the model (check, list with hosts). */
 readonly measures:boolean;
 run(session:CadSession,hosts?:RequirementHosts,signal?:AbortSignal):Promise<string>;
 /** The edit or the plain list, without measuring. */
 runNow(session:CadSession):string;
}
const quoteWord=(value:string)=>/^[A-Za-z0-9_.:-]+$/.test(value)?value:'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';
const usageError=()=>new Error(t`Usage: ${REQUIRE_USAGE}`);
function boundOf(token:CommandToken|undefined):'max'|'min'{
 const word=token&&!token.quoted?token.value.toLowerCase():'';
 if(['max','at-most','atmost','<='].includes(word))return 'max';
 if(['min','at-least','atleast','>='].includes(word))return 'min';
 throw usageError();
}
function numberOf(token:CommandToken|undefined,positive=true):number{
 const value=token&&!token.quoted?Number(token.value):NaN;
 if(!Number.isFinite(value)||positive&&value<0||Math.abs(value)>1e9)throw usageError();
 return value;
}
function bodyOf(doc:CadDocument,token:CommandToken|undefined):string{
 if(!token)throw usageError();
 if(doc.roots.includes(token.value))return token.value;
 const matches=doc.roots.filter(id=>doc.nodes[id].name===token.value);
 if(matches.length!==1)throw new Error(t`Choose one existing object ID or unique name: ${token.value}`);
 return matches[0];
}
function requirementOf(doc:CadDocument,token:CommandToken|undefined):Requirement{
 const list=doc.requirements??[];if(!token)throw usageError();
 const byNumber=/^\d+$/.test(token.value)?list[Number(token.value)-1]:undefined,found=byNumber??list.find(r=>r.id===token.value);
 if(!found)throw new Error(t`There is no requirement ${token.value}; require list shows them, numbered.`);
 return found;
}
/** Parses `require …` (everything after the word). Nothing changes until run. */
export function parseRequireCommand(session:CadSession,tail:string):RequireCommand{
 const all=commandTokens(tail),doc=session.state.document;
 let note:string|undefined;const tokens:CommandToken[]=[];
 for(let i=0;i<all.length;i++){if(!all[i].quoted&&all[i].value==='--note'){if(!all[i+1])throw usageError();note=all[++i].value.trim().slice(0,120)||undefined;}else tokens.push(all[i]);}
 const action=tokens[0]&&!tokens[0].quoted?tokens[0].value.toLowerCase():'list';
 const list=(output:(results?:readonly RequirementResult[])=>string):RequireCommand=>({invocation:`require ${action==='check'?'check':'list'}`,edits:false,measures:true,
  async run(target,hosts,signal){return output(await checkDocumentRequirements(target.state.document,hosts??{},signal));},
  runNow(target){return output(evaluateRequirements(target.state.document,undefined));}});
 if(tokens.length<=1&&(action==='list'||action==='check'))return list(results=>{
  const reqs=session.state.document.requirements??[];
  if(!reqs.length)return formatRequirementResults([]);
  return formatRequirementResults(results??[])+'\n'+reqs.map((r,i)=>`  ${i+1}. ${describeRequirement(session.state.document,r)} [${r.id}]`).join('\n');
 });
 const edit=(invocation:string,apply:(target:CadSession)=>string):RequireCommand=>({invocation,edits:true,measures:false,async run(target){return apply(target);},runNow:apply});
 if(action==='remove'||action==='delete'){
  const r=requirementOf(doc,tokens[1]);if(tokens.length>2)throw usageError();
  return edit(`require remove ${r.id}`,target=>{const text=describeRequirement(target.state.document,r);target.removeRequirement(r.id);return t`Removed the requirement: ${text}.`;});
 }
 if(action==='set'){
  const r=requirementOf(doc,tokens[1]),bound=boundOf(tokens[2]),value=numberOf(tokens[3],r.kind!=='parameter');if(tokens.length>4)throw usageError();
  return edit(`require set ${r.id} ${bound} ${formatRequirementNumber(value)}${note?` --note ${quoteWord(note)}`:''}`,target=>{target.updateRequirement(r.id,{bound,value,...(note?{note}:{})});return t`Changed: ${describeRequirement(target.state.document,target.state.document.requirements!.find(x=>x.id===r.id)!)}.`;});
 }
 let draft:Omit<Requirement,'id'>,words:string[];
 switch(action){
  case 'size':{
   const axis=tokens[1]&&!tokens[1].quoted?tokens[1].value.toLowerCase():'';if(!['x','y','z'].includes(axis))throw usageError();
   const bound=boundOf(tokens[2]),value=numberOf(tokens[3]),body=tokens[4]?bodyOf(doc,tokens[4]):undefined;if(tokens.length>5)throw usageError();
   draft={kind:'size',axis:axis as 'x'|'y'|'z',bound,value,...(body?{body}:{})};words=['size',axis,bound,formatRequirementNumber(value),...(body?[body]:[])];break;
  }
  case 'volume':case 'mass':{
   const bound=boundOf(tokens[1]),value=numberOf(tokens[2]),body=tokens[3]?bodyOf(doc,tokens[3]):undefined;if(tokens.length>4)throw usageError();
   draft={kind:action,bound,value,...(body?{body}:{})};words=[action,bound,formatRequirementNumber(value),...(body?[body]:[])];break;
  }
  case 'clearance':case 'gap':{
   const body=bodyOf(doc,tokens[1]),other=bodyOf(doc,tokens[2]);if(body===other)throw new Error(t('Choose two different bodies for a clearance'));
   // Optional: along x|y|z, or sideways (x and y): the free travel of the first body instead of the smallest gap.
   let next=3,direction:ClearanceDirection|undefined;
   const word=tokens[3]&&!tokens[3].quoted?tokens[3].value.toLowerCase():'';
   if(word==='sideways'){direction='xy';next=4;}
   else if(word==='along'){const axis=tokens[4]?.value.toLowerCase();if(!['x','y','z','xy'].includes(axis??''))throw usageError();direction=axis as ClearanceDirection;next=5;}
   const bound=boundOf(tokens[next]),value=numberOf(tokens[next+1]);if(tokens.length>next+2)throw usageError();
   draft={kind:'clearance',body,other,bound,value,...(direction?{direction}:{})};
   words=['clearance',body,other,...(direction?(direction==='xy'?['sideways']:['along',direction]):[]),bound,formatRequirementNumber(value)];break;
  }
  case 'hole':{
   const body=bodyOf(doc,tokens[1]),how=tokens[2]?.value.toLowerCase();if((how!=='at'&&how!=='face')||!tokens[3])throw usageError();
   const bound=boundOf(tokens[4]),value=numberOf(tokens[5]);if(tokens.length>6)throw usageError();
   if(how==='face'){const face=tokens[3].value;if(!/^\S{1,200}$/.test(face))throw usageError();draft={kind:'hole',body,face,bound,value};words=['hole',body,'face',face,bound,formatRequirementNumber(value)];break;}
   const at=parseCommandPoint(tokens[3].value);
   draft={kind:'hole',body,at,bound,value};words=['hole',body,'at',at.map(formatRequirementNumber).join(','),bound,formatRequirementNumber(value)];break;
  }
  case 'param':case 'parameter':{
   const name=tokens[1]?.value;if(!name)throw usageError();
   const found=sweepParameters(doc).find(p=>p.key===name);if(!found)throw new Error(t`there is no parameter ${name}`);
   const key=found.kind==='code'?`${found.nodeId}.${found.name}`:found.key;
   const bound=boundOf(tokens[2]),value=numberOf(tokens[3],false);if(tokens.length>4)throw usageError();
   draft={kind:'parameter',parameter:key,bound,value};words=['param',quoteWord(key),bound,formatRequirementNumber(value)];break;
  }
  default:throw usageError();
 }
 if(note)draft={...draft,note};
 const fixed=draft;
 return edit(['require',...words.map(quoteWord),...(note?['--note',quoteWord(note)]:[])].join(' '),target=>{
  if((target.state.document.requirements?.length??0)>=MAX_REQUIREMENTS)throw new Error(t`At most ${MAX_REQUIREMENTS} requirements, and no empty list`);
  const id=target.addRequirement(fixed);
  return t`Added: ${describeRequirement(target.state.document,target.state.document.requirements!.find(r=>r.id===id)!)}. require check measures it.`;
 });
}
