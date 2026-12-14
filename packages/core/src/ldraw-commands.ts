// SPDX-License-Identifier: BSD-3-Clause
// LDraw by command: `import ldraw <file>`, `ldraw part <number>` and `export ldraw [targets]`, one
// parser and one commit for the terminal, scripts, MCP and the CLI. The host reads LDraw files and
// evaluates meshes (the geometry package's ldraw module); nothing here touches files or the network.
import {commandNumber,commandTokens,parseCommandPoint} from './command-arguments.js';
import type {CadDocument,Vec3} from './document.js';
import {resolveExactTargets} from './exact-commands.js';
import type {ExactCommandFile} from './exact-commands.js';
import {t} from './i18n.js';
import type {CadSession} from './session.js';

export interface LdrawPartRequest {
 readonly part:string;
 /** LDraw colour code (default 71, light bluish grey). */
 readonly colour?:string;
 /** Middle of the part's underside. */
 readonly at?:Vec3;
 /** An ordinary solid body (printed, exported, checked for interference) instead of a reference. */
 readonly solid?:boolean;
 /** Read the part from the online mirror (network access, only when asked for). */
 readonly online?:boolean;
 /** The user confirmed non-commercial use (needed for -NC files). */
 readonly nonCommercial?:boolean;
}
export interface LdrawModelRequest {readonly split?:'part'|'colour';readonly online?:boolean;readonly nonCommercial?:boolean}
export interface LdrawExportRequest {
 readonly title?:string;readonly author?:string;readonly license?:string;
 /** The user confirmed non-commercial use (needed for -NC sources). */
 readonly nonCommercial?:boolean;
 readonly edgeAngle?:number;readonly conditionalLines?:boolean;readonly keepOrigin?:boolean;
}
export interface LdrawRead {readonly fragment:CadDocument;readonly output:string}
/** What a host provides for the LDraw commands. */
export interface LdrawHost {
 part?(request:LdrawPartRequest,signal?:AbortSignal):Promise<LdrawRead>;
 model?(file:{name:string;bytes:Uint8Array},request:LdrawModelRequest,signal?:AbortSignal):Promise<LdrawRead>;
 /** The bodies (empty: all solid ones) as one LDraw part file. */
 export?(document:CadDocument,bodies:readonly string[],request:LdrawExportRequest,signal?:AbortSignal):Promise<{file:ExactCommandFile;output:string}>;
}
export type LdrawCommand=
 |{readonly kind:'part';readonly request:LdrawPartRequest;readonly invocation:string}
 |{readonly kind:'model';readonly file?:string;readonly request:LdrawModelRequest;readonly invocation:string}
 |{readonly kind:'export';readonly bodies:readonly string[];readonly request:LdrawExportRequest;readonly invocation:string};
export const LDRAW_MODEL_LABEL='Import LDraw model',LDRAW_PART_LABEL='Insert LDraw part';
const quote=(text:string)=>JSON.stringify(text);

/** Takes `--flag` and `--option value` out of a tail; the rest keeps its quoting. */
function splitOptions(tail:string,flags:readonly string[],valued:readonly string[],usage:()=>string){
 const tokens=commandTokens(tail),found=new Map<string,string>();let rest='';
 for(let i=0;i<tokens.length;i++){
  const token=tokens[i],name=token.value.toLowerCase();
  if(token.quoted||!name.startsWith('--')){rest+=' '+tail.slice(token.start,token.end);continue;}
  const key=name==='--color'?'--colour':name;
  if(found.has(key))throw new Error(usage());
  if(flags.includes(key))found.set(key,'');
  else if(valued.includes(key)&&tokens[i+1]!==undefined)found.set(key,tokens[++i].value);
  else throw new Error(usage());
 }
 return {found,rest:rest.trim()};
}
const partUsage=()=>t('Usage: ldraw part <number> [--colour <code>] [--at X,Y,Z] [--solid] [--online] [--non-commercial].');
const importUsage=()=>t('Usage: import ldraw [file] [--by-colour] [--online] [--non-commercial].');
const exportUsage=()=>t('Usage: export ldraw [all|"name"|id ...] [--title <text>] [--author <name>] [--license <text>] [--edge-angle <deg>] [--conditional] [--keep-origin] [--non-commercial].');

/** The LDraw command in a line, or undefined when `import` or `export` name another format. */
export function parseLdrawCommand(session:CadSession,name:string,tail:string):LdrawCommand|undefined{
 const tokens=commandTokens(tail),first=tokens[0];
 if(name==='ldraw'){
  if(!first||first.value.toLowerCase()!=='part')throw new Error(partUsage());
  const {found,rest}=splitOptions(tail.slice(first.end),['--solid','--online','--non-commercial'],['--colour','--at'],partUsage),numbers=commandTokens(rest);
  if(numbers.length!==1)throw new Error(partUsage());
  const colour=found.get('--colour'),at=found.has('--at')?parseCommandPoint(found.get('--at')!):undefined;
  const request:LdrawPartRequest={part:numbers[0].value,...(colour!==undefined?{colour}:{}),...(at?{at}:{}),...(found.has('--solid')?{solid:true}:{}),...(found.has('--online')?{online:true}:{}),...(found.has('--non-commercial')?{nonCommercial:true}:{})};
  return {kind:'part',request,invocation:`ldraw part ${quote(request.part)}${colour!==undefined?` --colour ${colour}`:''}${at?` --at ${at.join(',')}`:''}${request.solid?' --solid':''}${request.online?' --online':''}${request.nonCommercial?' --non-commercial':''}`};
 }
 if(!first||first.quoted||first.value.toLowerCase()!=='ldraw')return undefined;
 if(name==='import'){
  const {found,rest}=splitOptions(tail.slice(first.end),['--by-colour','--online','--non-commercial'],[],importUsage),files=commandTokens(rest);
  if(files.length>1)throw new Error(importUsage());
  const request:LdrawModelRequest={...(found.has('--by-colour')?{split:'colour' as const}:{}),...(found.has('--online')?{online:true}:{}),...(found.has('--non-commercial')?{nonCommercial:true}:{})};
  return {kind:'model',...(files[0]?{file:files[0].value}:{}),request,invocation:`import ldraw${files[0]?' '+quote(files[0].value):''}${request.split?' --by-colour':''}${request.online?' --online':''}${request.nonCommercial?' --non-commercial':''}`};
 }
 if(name==='export'){
  const {found,rest}=splitOptions(tail.slice(first.end),['--conditional','--keep-origin','--non-commercial'],['--title','--author','--license','--edge-angle'],exportUsage),bodies=resolveExactTargets(session,rest);
  const angle=found.get('--edge-angle'),text=(key:string)=>found.get(key);
  const request:LdrawExportRequest={...(text('--title')!==undefined?{title:text('--title')}:{}),...(text('--author')!==undefined?{author:text('--author')}:{}),...(text('--license')!==undefined?{license:text('--license')}:{}),
   ...(angle!==undefined?{edgeAngle:commandNumber(angle)}:{}),...(found.has('--conditional')?{conditionalLines:true}:{}),...(found.has('--keep-origin')?{keepOrigin:true}:{}),...(found.has('--non-commercial')?{nonCommercial:true}:{})};
  const options=[...found].map(([key,value])=>value===''&&['--conditional','--keep-origin','--non-commercial'].includes(key)?key:`${key} ${quote(value)}`).join(' ');
  return {kind:'export',bodies,request,invocation:`export ldraw ${bodies.length?bodies.map(quote).join(' '):'all'}${options?' '+options:''}`};
 }
 return undefined;
}

export interface LdrawCommandResult {readonly output:string;readonly ids:readonly string[];readonly file?:ExactCommandFile}
/** Adds what an LDraw reader built, in one Undo step; returns the new root ids. */
export function insertLdraw(session:CadSession,fragment:CadDocument,label:typeof LDRAW_MODEL_LABEL|typeof LDRAW_PART_LABEL):string[]{
 const before=new Set(session.state.document.roots);
 session.insert(fragment,[0,0,0],{label});
 return session.state.document.roots.filter(id=>!before.has(id));
}
/** Runs a parsed command: the host reads or evaluates, then one commit. `file` is the model to import. */
export async function runLdrawCommand(session:CadSession,host:LdrawHost|undefined,command:LdrawCommand,options:{file?:{name:string;bytes:Uint8Array};signal?:AbortSignal;record?:<T>(line:string,commit:()=>T)=>T}={}):Promise<LdrawCommandResult>{
 const unavailable=()=>new Error(t('This host has no LDraw support.'));
 if(command.kind==='export'){
  if(!host?.export)throw unavailable();
  const {file,output}=await host.export(session.state.document,command.bodies,command.request,options.signal);
  return {output,ids:[],file};
 }
 const expected=session.state.revision;let read:LdrawRead;
 if(command.kind==='part'){if(!host?.part)throw unavailable();read=await host.part(command.request,options.signal);}
 else{if(!host?.model||!options.file)throw unavailable();read=await host.model(options.file,command.request,options.signal);}
 options.signal?.throwIfAborted();
 if(session.state.revision!==expected)throw new Error(t('The model changed while importing. Try importing again.'));
 const commit=()=>insertLdraw(session,read.fragment,command.kind==='part'?LDRAW_PART_LABEL:LDRAW_MODEL_LABEL);
 return {output:read.output,ids:options.record?options.record(command.invocation,commit):commit()};
}
