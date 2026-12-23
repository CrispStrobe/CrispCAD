// SPDX-License-Identifier: BSD-3-Clause
/**
 * `script-number …` (alias `code-number`): read and change the numbers inside a script body (PLAN.md P13, code-numbers.ts).
 *
 *   script-number list ["body"|id] [--face <face>]           the numbers of a script, or those that made one face
 *   script-number set ["body"|id] <site> <old> <new> [--face <face>]   change one: <site> is @<offset> from the list or
 *                                                             a parameter's name; <old> is the number as listed there
 *
 * `set` names the number it expects at the place; when the script reads otherwise now, nothing changes. A number that is
 * a parameter's value changes the parameter, where its value is set. A parameter that names a printer fit changes, while a
 * printer profile is active, the fit's value in that profile (site `fit:<id>`, set by hand with the date, P28): every part
 * that names the fit changes with it. Exact features built on the body are computed again
 * in the same Undo step where the host has the exact kernel; elsewhere they are left out of date for `recompute exact`.
 */
import {t} from './i18n.js';
import {commandTokens} from './command-arguments.js';
import type {CommandToken} from './command-arguments.js';
import {compileCode} from './code.js';
import type {CodeProgram} from './code.js';
import {changedInstances,editScriptNumber,scriptFace,scriptNodeOfFace,scriptNumberReach,scriptNumbersOfBody,scriptNumbersOfFace,sourcePosition} from './code-numbers.js';
import type {ScriptNumber,ScriptNumberChange} from './code-numbers.js';
import type {CadDocument} from './document.js';
import {staleExactFeatures} from './exact-feature.js';
import {computedAlong} from './face-edges.js';
import {edgeGroupChangedOn} from './edge-group-rule.js';
import type {ExactFeatureDisplay} from './exact-feature.js';
import {kernelLabel} from './exact-commands.js';
import type {CommitWrapper,ExactCommandHost,ExactKernelReport} from './exact-commands.js';
import {createCadSession} from './session.js';
import type {CadSession} from './session.js';
import {describeFaceName} from './exact-edge-references.js';
import {fitUsers,setFitByHand} from './printer-fits.js';

export type ScriptNumberCommand=
 |{readonly kind:'list';readonly node:string;readonly face?:string;readonly invocation:string}
 |{readonly kind:'set';readonly node:string;readonly site:string;readonly expected:string;readonly value:string;readonly invocation:string};
const usage=()=>t('Usage: script-number list ["body"|id] [--face <face>]; script-number set ["body"|id] <@offset|parameter> <old> <new> [--face <face>].');
const quote=(value:string)=>/^[A-Za-z0-9_.,:#~/+@()!=*|-]+$/.test(value)?value:'"'+value.replace(/\\/g,'\\\\').replace(/"/g,'\\"')+'"';

/** The script object meant: named, the one a face belongs to, or the one selected. */
function scriptNode(session:CadSession,word:CommandToken|undefined,face:string|undefined):string{
 const doc=session.state.document,code=Object.values(doc.nodes).filter(node=>node.kind==='code');
 if(word){
  const found=code.filter(node=>node.id===word.value||node.name===word.value);
  if(found.length!==1)throw new Error(t`Choose one script object by its ID or unique name: ${word.value}`);
  return found[0].id;
 }
 if(face){const owner=scriptNodeOfFace(doc,face);if(owner)return owner;throw new Error(t('This face was not made by a script. Choose a face of a script body.'));}
 const selected=session.state.selection.filter(id=>doc.nodes[id]?.kind==='code');
 if(selected.length!==1)throw new Error(t('Name or select one script object.'));
 return selected[0];
}
export function parseScriptNumberCommand(session:CadSession,tail:string):ScriptNumberCommand{
 const tokens=commandTokens(tail),head=tokens[0],action=head&&!head.quoted?head.value.toLowerCase():'';
 const words:CommandToken[]=[];let face:string|undefined;
 for(let i=1;i<tokens.length;i++){
  if(!tokens[i].quoted&&tokens[i].value.toLowerCase()==='--face'){if(face!==undefined||!tokens[i+1])throw new Error(usage());face=tokens[++i].value;continue;}
  words.push(tokens[i]);
 }
 const faceText=face===undefined?'':` --face ${quote(face)}`;
 if(action==='list'){
  if(words.length>1)throw new Error(usage());
  const node=scriptNode(session,words[0],face),name=session.state.document.nodes[node].name;
  return {kind:'list',node,...(face===undefined?{}:{face}),invocation:`script-number list ${quote(name)}${faceText}`};
 }
 if(action==='set'){
  if(words.length!==3&&words.length!==4)throw new Error(usage());
  const named=words.length===4?words[0]:undefined,[site,expected,value]=words.slice(-3).map(word=>word.value);
  const node=scriptNode(session,named,face),name=session.state.document.nodes[node].name;
  return {kind:'set',node,site,expected,value,invocation:`script-number set ${quote(name)} ${quote(site)} ${quote(expected)} ${quote(value)}`};
 }
 throw new Error(usage());
}

const unitText=(number:ScriptNumber)=>number.unit==='mm'?' mm':number.unit==='deg'?'°':'';
const shown=(value:number|undefined)=>value===undefined?'?':String(Number(value.toPrecision(10))+0);
/** One line per number: where to change it, what it is and what changes with it. */
export function formatScriptNumberLine(doc:CadDocument,node:string,number:ScriptNumber,reach?:number):string{
 const source=(doc.nodes[node] as {program:{source:string}}).program.source,{line,column}=sourcePosition(source,number.argument.at);
 const head=`${number.label} ${shown(number.value)}${unitText(number)} · ${number.call.name}(…) ${t`line ${line}, column ${column}`}: ${number.argument.text}`;
 if(!number.target)return `  ${head}\n    ${t('refused')}: ${number.refused}`;
 const {target}=number,what=target.kind==='fit'?t`fit “${t(target.fit!.name)}” in the profile ${target.fit!.profileName}, for every part that names it`:target.kind==='design-parameter'?t`design parameter ${target.name!}`:target.kind==='parameter'?target.via==='override'?t`parameter ${target.name!} of the object`:t`parameter ${target.name!}`:target.kind==='constant'?t`constant ${target.name!}`:t('the number itself');
 return `  ${head}\n    ${t('change')}: ${target.site} ${JSON.stringify(target.text)} · ${what}${reach===undefined?'':` · ${reach===1?t('changes 1 shape'):t`changes all ${reach}`}`}${number.whole?` · ${t('whole numbers, typed')}`:''}`;
}

export interface ScriptNumberOutput {readonly output:string;readonly edited:boolean;readonly invocation:string;readonly kernel?:ExactKernelReport;readonly numbers?:readonly ScriptNumber[]}
const plain:CommitWrapper=(_invocation,run)=>run();
/** `script-number list|set`: with `host`, exact features built on the body are computed again in the same Undo step. */
export async function runScriptNumberCommand(session:CadSession,host:ExactCommandHost|undefined,command:ScriptNumberCommand,options:{signal?:AbortSignal;record?:CommitWrapper}={}):Promise<ScriptNumberOutput>{
 if(command.kind==='list'||!host)return runScriptNumberCommandSync(session,command,options);
 const doc=session.state.document,{change,candidate,above}=prepare(doc,command);
 if(!above.length)return runScriptNumberCommandSync(session,command,options);
 const revision=session.state.revision;
 let result:Awaited<ReturnType<ExactCommandHost['run']>>;
 try{result=await host.run({operation:'feature-display',document:candidate,bodies:above},options.signal);}
 catch(error){
  // P15c: if a feature above keeps an edge-group rule whose count changed, commit the script edit and leave `above` stale so the question follows.
  const groupNote=edgeGroupChangedOn(error,above);
  if(!groupNote)throw error;
  if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
  (options.record??plain)(command.invocation,()=>commitChange(session,command.node,change));
  return {output:changed(doc,command.node,change,groupNote),edited:true,invocation:command.invocation};
 }
 if(result.operation!=='feature-display')throw new Error(t('The exact kernel returned an unexpected result.'));
 if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
 const displays=result.features.map(({id,display})=>({id,display}));
 (options.record??plain)(command.invocation,()=>session.withKernel(result.kernel,()=>commitChange(session,command.node,change,displays)));
 const note=above.length===1?t`The feature built on it was computed again (${kernelLabel(result.kernel)}).`:t`The ${above.length} features built on it were computed again (${kernelLabel(result.kernel)}).`;
 return {output:changed(doc,command.node,change,note),edited:true,invocation:command.invocation,kernel:result.kernel};
}
const today=()=>new Date().toISOString().slice(0,10);
/** One commit: the script, or the fit's value in the printer profile (set by hand, today), which every part naming it follows. */
function commitChange(session:CadSession,node:string,change:ScriptNumberChange,above:readonly {id:string;display:ExactFeatureDisplay}[]=[]){
 if(change.fit){const {profile,id,value}=change.fit,date=today();session.editPrinters('Set fit by hand',settings=>setFitByHand(settings,profile,id,value,date),above);}
 else if(change.designParameter){
  const parametric=structuredClone(session.state.document.parametric!);
  parametric.parameters[change.designParameter.name]={...parametric.parameters[change.designParameter.name],expression:change.designParameter.expression};
  session.setParametric(parametric,above);
 }
 else session.updateCode(node,change.program,above);
}
function prepare(doc:CadDocument,command:Extract<ScriptNumberCommand,{kind:'set'}>){
 const change=editScriptNumber(doc,command.node,{site:command.site,expected:command.expected,value:command.value});
 const trial=createCadSession(doc);let candidate:CadDocument;
 try{commitChange(trial,command.node,change);candidate=trial.state.document;}finally{trial.dispose();}
 const stale=new Set(staleExactFeatures(doc));
 return {change,candidate,above:computedAlong(candidate,staleExactFeatures(candidate).filter(id=>!stale.has(id)))};
}
function changed(doc:CadDocument,node:string,change:ScriptNumberChange,note:string):string{
 if(change.fit){
  const users=fitUsers(doc,change.fit.id,program=>{try{return compileCode({...program,parameters:{}}).fits;}catch{return undefined;}}).length;
  return [t`${doc.nodes[node].name}: ${change.description}.`,users===1?t('1 part uses it.'):t`${users} parts use it; all change.`,...(note?[note]:[])].join(' ');
 }
 let reach:number|undefined;
 try{reach=changedInstances(compileCode((doc.nodes[node] as {program:CodeProgram}).program).shape,compileCode(change.program).shape).length;}catch{reach=undefined;}
 return [t`${doc.nodes[node].name}: ${change.description}.`,...(reach===undefined?[]:[reach===1?t('1 shape changed.'):t`${reach} shapes changed.`]),...(note?[note]:[])].join(' ');
}
/** The same without the exact kernel: features built on the body are left out of date (`recompute exact`, or the editor). */
export function runScriptNumberCommandSync(session:CadSession,command:ScriptNumberCommand,options:{record?:CommitWrapper}={}):ScriptNumberOutput{
 const doc=session.state.document,node=command.node,name=doc.nodes[node].name;
 if(command.kind==='list'){
  if(command.face){
   const face=scriptFace(doc,command.face),numbers=scriptNumbersOfFace(doc,command.face,face),leaf=face.map.shape(face.path[face.path.length-1]);
   const line=leaf?sourcePosition(face.program.source,leaf.call.at).line:undefined;
   const lines=numbers.map(number=>formatScriptNumberLine(doc,node,number,number.target&&!number.whole?scriptNumberReach(doc,node,number.target,face.compiled):undefined));
   return {output:[t`${name}: ${numbers.length} numbers made ${describeFaceName(doc,command.face)}${line===undefined?'':`, ${t`line ${line}`}`}`,...lines].join('\n'),edited:false,invocation:command.invocation,numbers};
  }
  const numbers=scriptNumbersOfBody(doc,node);
  return {output:[t`${name}: ${numbers.length} numbers`,...numbers.map(number=>formatScriptNumberLine(doc,node,number))].join('\n'),edited:false,invocation:command.invocation,numbers};
 }
 const {change,above}=prepare(doc,command);
 (options.record??plain)(command.invocation,()=>commitChange(session,node,change));
 return {output:changed(doc,node,change,above.length?t`${above.length} features built on it are out of date: recompute exact.`:''),edited:true,invocation:command.invocation};
}
