// SPDX-License-Identifier: BSD-3-Clause
// Change an earlier step (P19, docs/CHANGE-EARLIER-STEP.md):
// 1. `bodySteps(doc, rootId)` reads a body's DAG trunk (leaf -> root) as numbered steps, with Boolean/other
//    inputs as indented branches.
// 2. `documentAtStep(doc, rootId, stepId)` returns a view-only document showing `rootId` as it is right after
//    `stepId` (never saved), plus the steps above `stepId` ("After this point").
// 3. `spliceStepBefore(doc, targetId, wrapper)` splices a new wrapper step between `targetId` and what it is
//    built on (or wraps a leaf), returning the spliced document and the downstream steps to trial-check.
import {t} from './i18n.js';
import {constructionInputs} from './document.js';
import type {CadDocument,SolidNode} from './document.js';

export interface BodyStep {
 /** 1-based step number along this trunk/branch (1 = leaf, N = top). */
 readonly step:number;
 readonly id:string;
 readonly name:string;
 readonly kind:string;
 readonly suppressed?:true;
 /** Secondary inputs of a Boolean (inputs[1..]) or multi-input feature (others), each as its own step sequence. */
 readonly branches:readonly (readonly BodyStep[])[];
}

/** Primary upstream input of a node along its trunk (`source` for wrappers, `inputs[0]` for Booleans). */
export function primaryStepInput(node:SolidNode|undefined):string|undefined{
 if(!node)return undefined;
 if(node.kind==='boolean')return node.inputs[0];
 if(node.kind==='exact-feature'||node.kind==='mirror'||node.kind==='pattern'||node.kind==='split'||node.kind==='rib')return node.source;
 return undefined;
}

/** Secondary (branch) inputs of a node (`inputs[1..]` for Booleans, `others` for exact features). */
export function branchStepInputs(node:SolidNode|undefined):string[]{
 if(!node)return [];
 if(node.kind==='boolean')return node.inputs.slice(1);
 if(node.kind==='exact-feature'&&node.others?.length)return [...node.others];
 return [];
}

/** Walk a body's trunk from leaf (step 1) to `topId` (step N), with branches indented beneath their merge step. */
export function bodySteps(doc:CadDocument,topId:string,seen=new Set<string>()):BodyStep[]{
 const chain:SolidNode[]=[];
 for(let cur:string|undefined=topId;cur&&!seen.has(cur);){
  const node=doc.nodes[cur];
  if(!node)break;
  seen.add(cur);
  chain.push(node);
  cur=primaryStepInput(node);
 }
 chain.reverse();
 return chain.map((node,index)=>({
  step:index+1,
  id:node.id,
  name:node.name,
  kind:node.kind==='exact-feature'?node.operation:node.kind,
  ...(node.suppressed?{suppressed:true as const}:{}),
  branches:branchStepInputs(node)
   .filter(id=>Boolean(doc.nodes[id])&&!seen.has(id))
   .map(id=>bodySteps(doc,id,new Set(seen))),
 }));
}

/** Find the top-level root body that contains `stepId` along its construction graph. */
export function rootOfStep(doc:CadDocument,stepId:string):string|undefined{
 if(doc.roots.includes(stepId))return stepId;
 const visit=(id:string,seen=new Set<string>()):boolean=>{
  if(id===stepId)return true;
  if(seen.has(id))return false;
  seen.add(id);
  const node=doc.nodes[id];
  return node?constructionInputs(node).some(child=>visit(child,seen)):false;
 };
 return doc.roots.find(root=>visit(root));
}

/** View-only document showing `rootId` right after `stepId`, with steps strictly above `stepId` listed as `after`. */
export function documentAtStep(doc:CadDocument,rootId:string,stepId:string):{
 document:CadDocument;
 after:readonly BodyStep[];
 step:BodyStep;
}{
 if(!doc.roots.includes(rootId))throw new Error(t`Body not found: ${rootId}`);
 const steps=bodySteps(doc,rootId);
 const index=steps.findIndex(s=>s.id===stepId);
 if(index<0)throw new Error(t`Step not found on this body: ${stepId}`);
 const after=steps.slice(index+1);
 const roots=doc.roots.map(id=>id===rootId?stepId:id);
 return {document:{...doc,roots},after,step:steps[index]};
}

/** Downstream steps strictly above `nodeId` up to `rootId` (innermost first). */
export function stepsAbove(doc:CadDocument,nodeId:string):string[]{
 const above:string[]=[];
 for(let cur=nodeId,guard=0;!doc.roots.includes(cur)&&guard<64;guard++){
  const parent=Object.values(doc.nodes).find(n=>constructionInputs(n).includes(cur));
  if(!parent)break;
  above.push(parent.id);
  cur=parent.id;
 }
 return above;
}

/**
 * Rewire `doc` (returning a cloned document) to insert `newId` between `targetId` and what `targetId` is built on.
 * If `targetId` is a leaf (no primary input), `newNode` wraps `targetId` instead.
 * `buildNode(inputId)` creates the new wrapper node pointing at `inputId`.
 */
export function spliceStepBefore(
 doc:CadDocument,
 targetId:string,
 buildNode:(inputId:string)=>SolidNode,
 branchIndex=0
):{document:CadDocument;insertedId:string;downstream:string[]}{
 const clone=structuredClone(doc);
 const target=clone.nodes[targetId];
 if(!target)throw new Error(t`Step not found: ${targetId}`);
 const upstream=target.kind==='boolean'?target.inputs[branchIndex]:primaryStepInput(target);
 if(upstream){
  // Insert between `upstream` and `target`
  const inserted=buildNode(upstream);
  clone.nodes[inserted.id]=inserted;
  if(target.kind==='boolean'){
   target.inputs=target.inputs.map((id,i)=>i===branchIndex?inserted.id:id);
  }else if(target.kind==='exact-feature'||target.kind==='mirror'||target.kind==='pattern'||target.kind==='split'||target.kind==='rib'){
   target.source=inserted.id;
  }
  return {document:clone,insertedId:inserted.id,downstream:[targetId,...stepsAbove(clone,targetId)]};
 }
 // `target` is a leaf: wrap `target` and point `target`'s parent (or roots) at `inserted`
 const inserted=buildNode(targetId);
 clone.nodes[inserted.id]=inserted;
 const parent=Object.values(clone.nodes).find(n=>n.id!==inserted.id&&constructionInputs(n).includes(targetId));
 if(parent){
  if(parent.kind==='boolean')parent.inputs=parent.inputs.map(id=>id===targetId?inserted.id:id);
  else if(parent.kind==='exact-feature'){
   if(parent.source===targetId)parent.source=inserted.id;
   if(parent.others)parent.others=parent.others.map(id=>id===targetId?inserted.id:id);
  }else if(parent.kind==='mirror'||parent.kind==='pattern'||parent.kind==='split'||parent.kind==='rib'){
   if(parent.source===targetId)parent.source=inserted.id;
  }
  return {document:clone,insertedId:inserted.id,downstream:[parent.id,...stepsAbove(clone,parent.id)]};
 }
 clone.roots=clone.roots.map(id=>id===targetId?inserted.id:id);
 return {document:clone,insertedId:inserted.id,downstream:[]};
}

/** True when a node is a single-input wrapper step that can be suppressed or reordered on a timeline. */
export function isSingleInputWrapper(node:SolidNode|undefined):node is Extract<SolidNode,{kind:'mirror'|'pattern'|'split'|'rib'|'exact-feature'}> {
 if(!node)return false;
 if(node.kind==='mirror'||node.kind==='pattern'||node.kind==='split'||node.kind==='rib')return true;
 if(node.kind==='exact-feature'&&!node.others?.length)return true;
 return false;
}

/**
 * Swap a single-input wrapper step (`stepId`) with its immediate adjacent single-input wrapper step
 * (`earlier` = swap with its upstream `source`; `later` = swap with its downstream parent).
 * Returns a mutated clone of `doc` with stale exact display caches cleared on the swapped steps.
 */
export function reorderStep(doc:CadDocument,stepId:string,direction:'earlier'|'later'):CadDocument{
 const clone=structuredClone(doc);
 const node=clone.nodes[stepId];
 if(!isSingleInputWrapper(node))throw new Error(t('Only single-input feature steps (mirror, pattern, split, exact feature) can be reordered.'));
 // Identify the adjacent pair (lower -> upper) where upper.source === lower.id
 let lowerId:string,upperId:string;
 if(direction==='earlier'){
  lowerId=node.source;upperId=stepId;
 }else{
  const parent=Object.values(clone.nodes).find(n=>isSingleInputWrapper(n)&&n.source===stepId);
  if(!parent)throw new Error(t('This step is already at the end of its feature chain.'));
  lowerId=stepId;upperId=parent.id;
 }
 const lower=clone.nodes[lowerId],upper=clone.nodes[upperId];
 if(!isSingleInputWrapper(lower)||!isSingleInputWrapper(upper))throw new Error(t('Cannot reorder past a base solid or multi-input feature.'));
 const grandSource=lower.source;
 // Rewire: grandSource -> upper -> lower -> (old parent of upper, or roots)
 const aboveUpper=Object.values(clone.nodes).find(n=>n.id!==lowerId&&n.id!==upperId&&constructionInputs(n).includes(upperId));
 upper.source=grandSource;
 lower.source=upperId;
 if(aboveUpper){
  if(aboveUpper.kind==='boolean')aboveUpper.inputs=aboveUpper.inputs.map(id=>id===upperId?lowerId:id);
  else if(aboveUpper.kind==='exact-feature'){
   if(aboveUpper.source===upperId)aboveUpper.source=lowerId;
   if(aboveUpper.others)aboveUpper.others=aboveUpper.others.map(id=>id===upperId?lowerId:id);
  }else if(aboveUpper.kind==='mirror'||aboveUpper.kind==='pattern'||aboveUpper.kind==='split'||aboveUpper.kind==='rib'){
   if(aboveUpper.source===upperId)aboveUpper.source=lowerId;
  }
 }else{
  clone.roots=clone.roots.map(id=>id===upperId?lowerId:id);
 }
 // Clear cached exact displays on swapped steps and any downstream exact features so they recompute in the new order.
 for(const id of [upperId,lowerId,...stepsAbove(clone,lowerId)]){
  const n=clone.nodes[id];
  if(n?.kind==='exact-feature'&&'display' in n)delete n.display;
 }
 return clone;
}
