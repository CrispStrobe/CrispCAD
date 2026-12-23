// SPDX-License-Identifier: BSD-3-Clause
// Making and changing a loft: the exact kernel builds it first, then one Undo step holds it with its mesh.
import {edgeGroupChangedOn} from './edge-group-rule.js';
import {displayResult,featureLines,kernelLabel,timingLine} from './exact-commands.js';
import type {CommitWrapper,ExactCommandHost,ExactEditOutput} from './exact-commands.js';
import {newId} from './document.js';
import {staleExactFeatures} from './exact-feature.js';
import {t} from './i18n.js';
import {loftInvocation} from './loft-feature.js';
import type {LoftCommand,LoftInputs} from './loft-feature.js';
import {createCadSession} from './session.js';
import type {CadSession} from './session.js';

export interface LoftRunOptions {signal?:AbortSignal;record?:CommitWrapper}
/** Make a loft, or change the one named by `id`. Where it cannot be built, nothing changes. */
export async function loftWithKernel(session:CadSession,host:ExactCommandHost|undefined,inputs:LoftInputs,options:LoftRunOptions&{id?:string;name?:string}={}):Promise<ExactEditOutput&{id:string}>{
 if(!host)throw new Error(t('The exact kernel is not available in this host.'));
 const record=options.record??((_line:string,commit:()=>unknown)=>commit()),revision=session.state.revision,trial=createCadSession(session.state.document),{name}=options,id=options.id??newId(),invocation=loftInvocation(inputs,options);
 const run=async(bodies:string[])=>displayResult(await host.run({operation:'feature-display',document:trial.state.document,bodies},options.signal));
 try{
  let result:Awaited<ReturnType<typeof run>>,note:string|undefined;
  if(options.id){
   const before=new Set(staleExactFeatures(session.state.document));
   trial.editLoft(id,inputs);
   const above=staleExactFeatures(trial.state.document).filter(key=>key!==id&&!before.has(key));
   try{result=await run([id,...above]);}catch(error){note=above.length?edgeGroupChangedOn(error,above):undefined;if(!note)throw error;result=await run([id]);}
  }else{trial.addLoft(inputs,{id});result=await run([id]);}
  if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
  const display=result.features[0].display;
  record(invocation,()=>session.withKernel(result.kernel,()=>options.id?session.editLoft(id,inputs,{name,display,above:note?[]:result.features.slice(1)}):session.addLoft(inputs,{id,name,display})));
  return {id,output:[t`Loft (${kernelLabel(result.kernel)}):`,...featureLines(result),...(note?[note]:[])].join('\n')+timingLine(result.timing).join(''),edited:true,kernel:result.kernel,invocation};
 }finally{trial.dispose();}
}
export const runLoftCommand=(session:CadSession,host:ExactCommandHost|undefined,command:LoftCommand,options:LoftRunOptions={})=>loftWithKernel(session,host,command.inputs,{...options,id:command.id,name:command.name});
