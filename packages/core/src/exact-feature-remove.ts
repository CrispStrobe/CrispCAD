// SPDX-License-Identifier: BSD-3-Clause
/**
 * Taking an exact feature (fillet, chamfer, shell, …) out of a body again: the body it was made on takes
 * its place, at the place the feature has now. Features made on top of it are computed again by the exact
 * kernel and committed in the same Undo step; when one of them cannot be built any more, nothing changes.
 */
import type {CadDocument,SolidNode,Transform,Vec3} from './document.js';
import {constructionInputs} from './document.js';
import {localToWorldPoint} from './simulation.js';
import {eulerFromMatrix,rotationMatrix} from './fasteners.js';
import {uniqueObjectName} from './fragments.js';
import {staleExactFeatures} from './exact-feature.js';
import {computedAlong} from './face-edges.js';
import {edgeGroupChangedOn} from './edge-group-rule.js';
import {createCadSession} from './session.js';
import type {CadSession} from './session.js';
import type {ExactCommandHost} from './exact-commands.js';
import {commandTokens} from './command-arguments.js';
import {t} from './i18n.js';

/** `inner` placed by `outer`, as one transform; refused when stretching and turning do not make one. */
export function placedTransform(outer:Transform,inner:Transform):Transform{
 const [x,y,z]=outer.scale,even=Math.abs(x-y)<1e-9&&Math.abs(y-z)<1e-9,turned=inner.rotation.some(angle=>Math.abs(angle)>1e-9);
 if(!even&&turned)throw new Error(t('The feature was stretched after it was made, so it cannot be removed. Reset its scale first.'));
 const a=rotationMatrix(outer.rotation) as readonly number[],b=rotationMatrix(inner.rotation) as readonly number[];
 const product=[0,1,2].flatMap(i=>[0,1,2].map(j=>a[3*i]*b[j]+a[3*i+1]*b[3+j]+a[3*i+2]*b[6+j]));
 const flat=outer.rotation.every(angle=>angle===0)?[...inner.rotation]:!turned?[...outer.rotation]:eulerFromMatrix(product as never);
 return {position:localToWorldPoint(inner.position,outer),rotation:flat as Vec3,scale:inner.scale.map((v,i)=>v*outer.scale[i]) as Vec3};
}
/** Edit `doc`: the source of exact feature `id` takes the feature's place everywhere. Returns the source's id. */
export function replaceFeatureBySource(doc:CadDocument,id:string):string{
 const node=doc.nodes[id];if(node?.kind!=='exact-feature')throw new Error(t('Select an exact feature'));
 const source=doc.nodes[node.source],at=doc.roots.indexOf(id);
 const swap=(value:unknown):unknown=>value===id?source.id:Array.isArray(value)?value.map(swap):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([key,item])=>[key,swap(item)])):value;
 const {physics:_old,role:_role,...rest}=source as SolidNode&{physics?:unknown;role?:unknown};
 const used=new Set(doc.roots.filter(root=>root!==id).map(root=>doc.nodes[root].name));
 doc.nodes[source.id]={...rest,color:node.color,transform:placedTransform(node.transform,source.transform),...(node.physics?{physics:node.physics}:{}),...(node.role?{role:node.role}:{}),
  ...(at>=0?{name:uniqueObjectName(source.name,used)}:{})} as SolidNode;
 for(const other of Object.values(doc.nodes))if(other.id!==id&&('source' in other&&other.source===id||constructionInputs(other).includes(id)))
  doc.nodes[other.id]={...other,...('source' in other&&other.source===id?{source:source.id}:{}),...('inputs' in other?{inputs:(other.inputs as string[]).map(input=>input===id?source.id:input)}:{})} as SolidNode;
 if(at>=0)doc.roots[at]=source.id;
 delete doc.nodes[id];
 // The sheets a join or cut used are bodies of their own again, unless something else still uses them.
 for(const other of node.others??[])if(!doc.roots.includes(other)&&!Object.values(doc.nodes).some(n=>constructionInputs(n).includes(other)))doc.roots.splice(at>=0?doc.roots.indexOf(source.id)+1:doc.roots.length,0,other);
 if(doc.parametric)doc.parametric.bindings=doc.parametric.bindings.filter(binding=>binding.nodeId!==id);
 for(const key of ['assembly','joints','tracers','drawings'] as const)if(doc[key])(doc as unknown as Record<string,unknown>)[key]=swap(doc[key]);
 return source.id;
}
/** Remove exact feature `id` in one Undo step, computing the features above it again. */
export async function removeExactFeatureWithKernel(session:CadSession,host:ExactCommandHost,id:string,options:{signal?:AbortSignal;record?:<T>(line:string,run:()=>T)=>T}={}):Promise<{output:string;invocation:string}>{
 const doc=session.state.document,node=doc.nodes[id],revision=session.state.revision;
 if(node?.kind!=='exact-feature')throw new Error(t('Select an exact feature'));
 const before=new Set(staleExactFeatures(doc)),trial=createCadSession(doc);let candidate:CadDocument;
 try{trial.removeExactFeature(id);candidate=trial.state.document;}finally{trial.dispose();}
 const above=computedAlong(candidate,staleExactFeatures(candidate).filter(key=>!before.has(key))),invocation=`remove-feature ${JSON.stringify(id)}`,record=options.record??((_line,run)=>run());
 if(above.length){
  let result:Awaited<ReturnType<ExactCommandHost['run']>>|undefined,groupNote:string|undefined;
  try{result=await host.run({operation:'feature-display',document:candidate,bodies:above},options.signal);}
  catch(error){groupNote=edgeGroupChangedOn(error,above);if(!groupNote)throw error;}
  if(session.state.revision!==revision)throw new Error(t('The model changed while the exact kernel was running. Run the command again.'));
  if(groupNote){record(invocation,()=>session.removeExactFeature(id));return {output:`${t`Removed ${node.name}; ${doc.nodes[node.source].name} is as it was before.`}\n${groupNote}`,invocation};}
  if(result!.operation!=='feature-display')throw new Error(t('The exact kernel returned an unexpected result.'));
  record(invocation,()=>session.withKernel(result!.kernel,()=>session.removeExactFeature(id,result!.features)));
 }else record(invocation,()=>session.removeExactFeature(id));
 return {output:t`Removed ${node.name}; ${doc.nodes[node.source].name} is as it was before.`,invocation};
}
/** `remove-feature "name"|id`: the exact feature meant, anywhere in the construction. */
export function parseRemoveFeature(session:CadSession,tail:string):string{
 const tokens=commandTokens(tail),doc=session.state.document;
 if(tokens.length>1)throw new Error(t('Usage: remove-feature ["name"|id].'));
 const wanted=tokens[0]?.value??(session.state.selection.length===1?session.state.selection[0]:undefined);
 const found=Object.values(doc.nodes).filter(node=>node.kind==='exact-feature'&&(node.id===wanted||node.name===wanted));
 if(found.length!==1)throw new Error(t('Name one exact feature (fillet, chamfer, shell), or select it.'));
 return found[0].id;
}
