// SPDX-License-Identifier: BSD-3-Clause
/**
 * `edge-group ["name"|id] [take|keep]` (P15 part two): the way out when a fillet or chamfer that keeps a rule for its edges
 * finds another number of edges than were chosen. Without a word it says what the rule finds now. `take` chooses every edge
 * the rule finds now and keeps the rule with the new number; `keep` keeps the edges chosen and drops the rule. Either is one
 * Undo step, recomputed on the exact kernel with everything built on the feature.
 */
import {t} from './i18n.js';
import {commandTokens} from './command-arguments.js';
import {EXACT_FEATURE_SETTING_KEYS} from './exact-feature.js';
import type {ExactFeatureSettings} from './exact-feature.js';
import {editExactFeatureWithKernel} from './exact-commands.js';
import type {CommitWrapper,ExactCommandHost} from './exact-commands.js';
import {checkEdgeReferences,isEdgeReferences} from './exact-edge-references.js';
import type {ExactEdgeGroup,ExactEdgeReference} from './exact-edge-references.js';
import {describeEdgeGroup} from './edge-group-rule.js';
import type {CadSession} from './session.js';
import type {SolidNode} from './document.js';

export type EdgeGroupAction='show'|'take'|'keep';
export interface EdgeGroupCommand {readonly id:string;readonly action:EdgeGroupAction}
type Feature=Extract<SolidNode,{kind:'exact-feature'}>;
const quoted=(id:string)=>/^[A-Za-z0-9_-]+$/.test(id)?id:JSON.stringify(id);

/** The fillet or chamfer that keeps a rule, and its rule. */
function ruled(session:CadSession,id:string):{node:Feature;group:ExactEdgeGroup;references:ExactEdgeReference[]}{
 const node=session.state.document.nodes[id];
 if(node?.kind!=='exact-feature'||node.operation!=='fillet'&&node.operation!=='chamfer')throw new Error(t('Name one exact fillet or chamfer, or select it.'));
 if(!isEdgeReferences(node.edges)||!node.edges.group)throw new Error(t`${node.name} keeps no rule for its edges: they were chosen one by one.`);
 return {node,group:node.edges.group,references:node.edges.references};
}

export function parseEdgeGroupCommand(session:CadSession,tail:string):EdgeGroupCommand{
 const tokens=commandTokens(tail),doc=session.state.document,usage=t('Usage: edge-group ["name"|id] [take|keep].');
 const last=tokens.at(-1),action=last&&!last.quoted&&['take','keep','show'].includes(last.value.toLowerCase())?last.value.toLowerCase() as EdgeGroupAction:undefined;
 const named=action?tokens.slice(0,-1):tokens;
 if(named.length>1)throw new Error(usage);
 const wanted=named[0]?.value??(session.state.selection.length===1?session.state.selection[0]:undefined);
 const found=Object.values(doc.nodes).filter(node=>node.kind==='exact-feature'&&(node.id===wanted||node.name===wanted));
 if(found.length!==1)throw new Error(t('Name one exact fillet or chamfer, or select it.'));
 ruled(session,found[0].id);
 return {id:found[0].id,action:action??'show'};
}

/** The edges the rule finds on the current model, by their names now. */
async function foundNow(session:CadSession,host:ExactCommandHost,id:string,signal?:AbortSignal):Promise<ExactEdgeReference[]>{
 const result=await host.run({operation:'edge-names',document:session.state.document,bodies:[id]},signal);
 if(result.operation!=='edge-names')throw new Error(t('The exact kernel returned an unexpected result.'));
 const [feature]=result.features;
 if(!feature?.references)throw new Error(feature?.problem??t('The exact kernel returned an unexpected result.'));
 return [...feature.references];
}

export async function runEdgeGroupCommand(session:CadSession,host:ExactCommandHost,command:EdgeGroupCommand,options:{signal?:AbortSignal;record?:CommitWrapper}={}):Promise<{output:string;invocation:string;edited:boolean}>{
 const {node,group,references}=ruled(session,command.id),doc=session.state.document,rule=describeEdgeGroup(doc,group);
 const invocation=`edge-group ${quoted(node.id)}${command.action==='show'?'':` ${command.action}`}`;
 const settings=(edges:ExactFeatureSettings['edges'])=>({...Object.fromEntries(EXACT_FEATURE_SETTING_KEYS.filter(key=>node[key]!==undefined).map(key=>[key,node[key]])),edges} as ExactFeatureSettings);
 if(command.action==='show'){
  const now=await foundNow(session,host,node.id,options.signal);
  return {output:now.length===group.count?t`${node.name}: ${group.count} edges ${rule}, as chosen.`:t`${node.name}: ${group.count} edges ${rule} were chosen, now there are ${now.length}. Take all ${now.length} (edge-group ${quoted(node.id)} take) or keep the ${group.count} chosen (edge-group ${quoted(node.id)} keep).`,invocation,edited:false};
 }
 if(command.action==='keep'){
  const done=await editExactFeatureWithKernel(session,host,node.id,settings({references}),{...options,invocation});
  return {output:t`${node.name} keeps its ${references.length} edges; the rule (${rule}) is dropped.`+'\n'+done.output,invocation,edited:done.edited};
 }
 const now=await foundNow(session,host,node.id,options.signal);
 if(!now.length)throw new Error(t`The rule (${rule}) finds no edge now. Choose the edges again.`);
 const edges=checkEdgeReferences(now.length>=2?{references:now,group:{...group,count:now.length}}:{references:now},true);
 const done=await editExactFeatureWithKernel(session,host,node.id,settings(edges),{...options,invocation});
 return {output:(now.length>=2?t`${node.name} now has all ${now.length} edges ${rule}.`:t`${node.name} now has the one edge ${rule}; the rule is dropped.`)+'\n'+done.output,invocation,edited:done.edited};
}
