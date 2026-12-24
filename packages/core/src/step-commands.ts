// SPDX-License-Identifier: BSD-3-Clause
// Moving a step of a body and switching it off, with the exact kernel: what follows from it is computed first, and the whole
// is one Undo step. Where the body cannot be built that way, nothing changes.
import {bodySteps,isSingleInputWrapper,rootOfStep,stepChain,stepReach} from './body-steps.js';
import {computedAlong} from './face-edges.js';
import {displayResult} from './exact-commands.js';
import type {CommitWrapper,ExactCommandHost} from './exact-commands.js';
import {staleExactFeatures} from './exact-feature.js';
import type {CadDocument} from './document.js';
import type {ExactFeatureDisplay} from './exact-feature.js';
import {createCadSession} from './session.js';
import type {CadSession} from './session.js';
import {commandTokens} from './command-arguments.js';
import {t} from './i18n.js';

export type StepChange={readonly step:string}&({readonly to:number}|{readonly suppressed:boolean});
export interface StepChangeOutput {readonly output:string;readonly invocation:string;/** The top-level body the step belongs to now. */readonly root:string}
/** `step suppress|unsuppress|move …` as a change for `changeStepWithKernel`; undefined for `step list` and what does not parse. */
export function parseStepChange(session:CadSession,tail:string):StepChange|undefined{
 const [sub,step,way,place,...rest]=commandTokens(tail).map(token=>token.value),word=sub?.toLowerCase(),doc=session.state.document;
 if(!step||rest.length||!doc.nodes[step])return undefined;
 if((word==='suppress'||word==='unsuppress')&&way===undefined)return {step,suppressed:word==='suppress'};
 if(word!=='move')return undefined;
 if(way==='to'&&place!==undefined&&/^\d+$/.test(place))return {step,to:Number(place)-1};
 const from=stepReach(doc,step)?.from;
 return from!==undefined&&place===undefined&&(way==='earlier'||way==='later')?{step,to:from+(way==='earlier'?-1:1)}:undefined;
}
type Above=readonly {id:string;display:ExactFeatureDisplay}[];
const apply=(session:CadSession,change:StepChange,above:Above)=>'to' in change?session.moveFeatureStep(change.step,change.to,above):session.setFeatureSuppressed(change.step,change.suppressed,above);
export async function changeStepWithKernel(session:CadSession,host:ExactCommandHost|undefined,change:StepChange,options:{signal?:AbortSignal;record?:CommitWrapper}={}):Promise<StepChangeOutput>{
 const doc=session.state.document,node=doc.nodes[change.step],{revision}=session.state,record=options.record??((_line:string,run:()=>unknown)=>run());
 if(!node)throw new Error(t`Step not found: ${change.step}`);
 const before=new Set(staleExactFeatures(doc)),trial=createCadSession(doc);let next:CadDocument;
 try{apply(trial,change,[]);next=trial.state.document;}finally{trial.dispose();}
 const quoted=JSON.stringify(change.step),invocation='to' in change?`step move ${quoted} to ${change.to+1}`:`step ${change.suppressed?'suppress':'unsuppress'} ${quoted}`;
 // Switched-off features have nothing to show; they are computed when they are switched on again.
 const above=computedAlong(next,staleExactFeatures(next).filter(id=>!before.has(id)));
 if(above.length){
  if(!host)throw new Error(t('The exact kernel is not available in this host.'));
  const result=displayResult(await host.run({operation:'feature-display',document:next,bodies:above},options.signal));
  if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
  record(invocation,()=>session.withKernel(result.kernel,()=>apply(session,change,result.features)));
 }else record(invocation,()=>apply(session,change,[]));
 const now=session.state.document,root=rootOfStep(now,change.step)!;
 return {root,invocation,output:'to' in change?t`${node.name} is step ${change.to+1} of ${stepChain(now,change.step).length} now.`:change.suppressed?t`Suppressed feature step ${node.name}.`:t`Unsuppressed feature step ${node.name}.`};
}
/** What a bar of steps shows for a body, or nothing where there is only one step or the steps are those of a preset. */
export interface StepMark {readonly id:string;readonly name:string;readonly kind:string;readonly off:boolean;/** Can be switched off and moved. */readonly free:boolean;readonly first:number;readonly last:number}
export function stepMarks(doc:CadDocument,root:string):StepMark[]{
 const top=doc.nodes[root];if(!top||!doc.roots.includes(root)||top.generator||top.physics?.sourcePreset)return [];
 const steps=bodySteps(doc,root);if(steps.length<2)return [];
 return steps.map(({id,name,kind,suppressed},i)=>{const node=doc.nodes[id],reach=stepReach(doc,id);return {id,name,kind:node.kind==='boolean'?node.operation:kind,off:!!suppressed,free:!!reach&&isSingleInputWrapper(node),first:reach?.first??i,last:reach?.last??i};});
}
