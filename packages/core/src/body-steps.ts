// SPDX-License-Identifier: BSD-3-Clause
// Change an earlier step (P19, docs/CHANGE-EARLIER-STEP.md):
// 1. `bodySteps(doc, rootId)` reads a body's DAG trunk (leaf -> root) as numbered steps, with Boolean/other
//    inputs as indented branches.
// 2. `documentAtStep(doc, rootId, stepId)` returns a view-only document showing `rootId` as it is right after
//    `stepId` (never saved), plus the steps above `stepId` ("After this point").
// 3. `spliceStepBefore(doc, targetId, wrapper)` splices a new wrapper step between `targetId` and what it is
//    built on (or wraps a leaf), returning the spliced document and the downstream steps to trial-check.
import {t} from './i18n.js';
import {constructionInputs,modelInputs} from './document.js';
import {prunedAssembly} from './assembly.js';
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
 if(!after.length)return {document:doc,after,step:steps[index]};
 // Later steps, and what only they use, are left out: a model with parts that nothing uses is refused. Linked copies show the same step.
 const nodes=Object.fromEntries(Object.entries(doc.nodes).map(([id,node])=>[id,node.kind==='instance'&&node.source===rootId?{...node,source:stepId}:node])),keep=new Set<string>();
 const visit=(id:string)=>{if(keep.has(id)||!nodes[id])return;keep.add(id);modelInputs(nodes[id]).forEach(visit);};
 const {drawings:_drawings,assembly,joints,tracers,...rest}=doc,document={...rest,roots:doc.roots.map(id=>id===rootId?stepId:id)} as CadDocument;
 document.roots.forEach(visit);document.nodes=Object.fromEntries(Object.entries(nodes).filter(([id])=>keep.has(id)));
 if(doc.parametric)document.parametric={...doc.parametric,bindings:doc.parametric.bindings.filter(binding=>keep.has(binding.nodeId))};
 // What holds the finished body holds nothing while an earlier step is shown.
 const held=joints?.filter(joint=>joint.bodyA!==rootId&&joint.bodyB!==rootId&&!joint.gearMesh);if(held?.length)document.joints=held;
 const traced=tracers?.filter(trace=>trace.bodyId!==rootId);if(traced?.length)document.tracers=traced;
 const design=assembly&&prunedAssembly({...document,assembly});if(design)document.assembly=design;
 return {document,after,step:steps[index]};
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

/** The steps that `stepId` stands among, base first: down and up along the first inputs. */
export function stepChain(doc:Pick<CadDocument,'nodes'>,stepId:string):string[]{
 const chain:string[]=[],seen=new Set<string>();
 for(let id:string|undefined=stepId;id!==undefined&&doc.nodes[id]&&!seen.has(id);id=primaryStepInput(doc.nodes[id])){seen.add(id);chain.unshift(id);}
 for(;;){const top=chain[chain.length-1],above=Object.values(doc.nodes).find(n=>primaryStepInput(n)===top&&!seen.has(n.id));if(!above)return chain;seen.add(above.id);chain.push(above.id);}
}
/** The places (0 is the base) that a step can be moved to: among the changes next to it that have a single input. */
export function stepReach(doc:Pick<CadDocument,'nodes'>,stepId:string):{from:number;first:number;last:number}|undefined{
 const chain=stepChain(doc,stepId),from=chain.indexOf(stepId),can=(i:number)=>i>0&&i<chain.length&&isSingleInputWrapper(doc.nodes[chain[i]]);
 if(!can(from))return undefined;let first=from,last=from;while(can(first-1))first--;while(can(last+1))last++;
 return {from,first,last};
}
const PLACED=new Set(['positionX','positionY','positionZ','rotationX','rotationY','rotationZ','scaleX','scaleY','scaleZ']);
/** What belongs to the place in the chain, not to the change made there: where the body is, how it looks and what it is made of. */
const DRESS=['transform','color','finish','physics','role','reference'] as const;
/**
 * Move a step to place `to` of its chain (0 is the base), in a clone. The body stays the body: its place, colour, material,
 * joints, mates and linked instances go to whatever step is the last one now. Exact displays from there on are dropped, so
 * that they are computed in the new order.
 */
export function moveBodyStep(doc:CadDocument,stepId:string,to:number):CadDocument{
 if(!doc.nodes[stepId])throw new Error(t`Step not found: ${stepId}`);
 const reach=stepReach(doc,stepId);
 if(!reach)throw new Error(t('Only single-input feature steps (mirror, pattern, split, exact feature) can be reordered.'));
 if(!Number.isInteger(to)||to===reach.from)throw new Error(t('The step is there already.'));
 if(to<reach.first)throw new Error(t('Cannot reorder past a base solid or multi-input feature.'));
 if(to>reach.last)throw new Error(reach.last===stepChain(doc,stepId).length-1?t('This step is already at the end of its feature chain.'):t('Cannot reorder past a base solid or multi-input feature.'));
 const chain=stepChain(doc,stepId),order=[...chain];order.splice(reach.from,1);order.splice(to,0,stepId);
 const low=Math.min(reach.from,to),high=Math.max(reach.from,to),before=chain[high],after=order[high],nodes={...doc.nodes};
 const wrapper=(id:string)=>doc.nodes[id] as SolidNode&{source:string}&Record<string,unknown>;
 for(let i=low;i<=high;i++){
  const next:Record<string,unknown>={...wrapper(order[i]),source:order[i-1]},dress=wrapper(chain[i]);
  for(const key of DRESS)if(dress[key]===undefined)delete next[key];else next[key]=structuredClone(dress[key]);
  if(next.kind==='exact-feature')delete next.display;
  nodes[order[i]]=next as unknown as SolidNode;
 }
 // A name somebody gave the body stays with the body; "Fillet of …" stays with the fillet.
 const named=wrapper(before),was=doc.nodes[named.source];
 if(!doc.nodes[named.source]||!named.name.includes(was.name)&&named.kind!=='rib'){nodes[after]={...nodes[after],name:named.name};nodes[before]={...nodes[before],name:doc.nodes[after].name};}
 const out:CadDocument={...doc,nodes};
 if(before!==after){
  const swap=(value:unknown):unknown=>value===before?after:Array.isArray(value)?value.map(swap):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([key,item])=>[key,swap(item)])):value;
  const inside=new Set(chain.slice(0,high+1));
  for(const [id,node] of Object.entries(nodes)){
   if(inside.has(id))continue;const next=node as SolidNode&Record<string,unknown>;let changed:Record<string,unknown>|undefined;
   for(const key of ['source','inputs','others','sections'])if(next[key]!==undefined&&JSON.stringify(next[key]).includes(before)){changed??={...next};changed[key]=swap(next[key]);}
   if(changed)nodes[id]=changed as unknown as SolidNode;
  }
  out.roots=doc.roots.map(id=>id===before?after:id);
  for(const key of ['assembly','joints','tracers','drawings','requirements','instructions','simulation','sketches'] as const)if(doc[key])(out as unknown as Record<string,unknown>)[key]=swap(doc[key]);
 }
 if(doc.parametric)out.parametric={...doc.parametric,bindings:doc.parametric.bindings.map(b=>{const at=PLACED.has(b.property)?chain.indexOf(b.nodeId):-1;return at>=low&&at<=high?{...b,nodeId:order[at]}:b;})};
 for(const id of [...order.slice(high+1),...stepsAbove(out,order[order.length-1])]){const node=nodes[id];if(node?.kind==='exact-feature'&&node.display){const next={...node};delete next.display;nodes[id]=next;}}
 return structuredClone(out);
}
/** One place earlier or later. */
export function reorderStep(doc:CadDocument,stepId:string,direction:'earlier'|'later'):CadDocument{
 const reach=stepReach(doc,stepId);
 if(!reach)throw new Error(t('Only single-input feature steps (mirror, pattern, split, exact feature) can be reordered.'));
 return moveBodyStep(doc,stepId,reach.from+(direction==='earlier'?-1:1));
}
