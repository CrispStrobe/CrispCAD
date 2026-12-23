// SPDX-License-Identifier: BSD-3-Clause
import {mapSweepScalars,sweepExpressions} from './sweep-feature.js';
import {loftBodies,loftExpressions,mapLoftScalars,nodeSketchIds} from './loft-feature.js';
import {pruneGearMeshes} from './physics.js';
import {updateModelSource} from './model-source.js';
import {t} from './i18n.js';
import {pruneModelProvenance} from './model-provenance.js';
import {constructionInputs,pruneAssemblyReferences,validateDocument} from './document.js';
import type {CadDocument} from './document.js';
import {ribExpressions} from './rib-feature.js';
import {isSketchFeature,sketchExpressions,rewriteSketchExpressions,sketchFeatureExpressions,mapPatternScalars,patternExpressions} from './features.js';
import {evaluateExpression,evaluateParameters} from './parameters.js';
import {exactFeatureExpressions,mapExactFeatureExpressions} from './exact-feature.js';
import {materializeInstance} from './instances.js';
import {remapMateFaces} from './mates.js';

export function uniqueObjectName(base:string,used:ReadonlySet<string>,limit=160):string {
  const stem=base.slice(0,limit-8);if(!used.has(base)&&base.length<=limit)return base;
  for(let index=2;index<10000;index++){const name=`${stem} ${index}`;if(!used.has(name))return name;}
  throw new Error(t('Too many objects with the same name'));
}
export function offsetPositionExpression(expression:string,design:NonNullable<CadDocument['parametric']>,offset:number){const values=evaluateParameters(design),q=evaluateExpression(expression,name=>values[name]);return `(${expression})${q.length===0&&q.angle===0?' * 1 mm':''} + ${offset} mm`;}
/** A complete, independently valid selection, with only referenced parameters. */
export function selectionFragment(input:CadDocument,selection:readonly string[]):CadDocument {
 const doc=validateDocument(input),chosen=new Set(selection);doc.roots=doc.roots.filter(id=>chosen.has(id));
 delete doc.drawings;
 if(!doc.roots.length)throw new Error(t('Select an object to copy'));
 // A linked instance copied without its source becomes an independent copy of it.
 let fresh=0;
 const inside=new Set<string>(),within=(id:string)=>{if(inside.has(id))return;inside.add(id);constructionInputs(doc.nodes[id]).forEach(within);};doc.roots.forEach(within);
 for(const id of inside){const n=doc.nodes[id];if(n.kind==='instance'&&!chosen.has(n.source)){const map=materializeInstance(doc,id,doc,()=>`${id.slice(0,80)}-part-${++fresh}`);if(doc.assembly?.mates?.length)doc.assembly={...doc.assembly,mates:remapMateFaces(doc.assembly.mates,id,old=>map.get(old))};}}
 const keep=new Set<string>();const visit=(id:string)=>{if(keep.has(id))return;keep.add(id);const node=doc.nodes[id];constructionInputs(node).forEach(visit);};doc.roots.forEach(visit);
 for(const id of keep){const node=doc.nodes[id],lost=node.kind==='loft'?loftBodies(node).find(body=>!keep.has(body)):undefined;if(lost)throw new Error(t`Copy ${doc.nodes[lost].name} as well: ${node.name} starts at one of its faces.`);}
 for(const id of Object.keys(doc.nodes))if(!keep.has(id))delete doc.nodes[id];
 const sketches=new Set(Object.values(doc.nodes).flatMap(nodeSketchIds));for(const id of [...sketches]){const profile=doc.sketches?.[id]?.profile;if(profile?.kind==='space'&&profile.on)sketches.add(profile.on.sketch);}if(doc.sketches)doc.sketches=Object.fromEntries(Object.entries(doc.sketches).filter(([id])=>sketches.has(id)));
 if(doc.datumPlanes){const used=new Set(Object.values(doc.sketches??{}).flatMap(s=>typeof s.plane==='object'&&'datum' in s.plane?[s.plane.datum]:[]));doc.datumPlanes=Object.fromEntries(Object.entries(doc.datumPlanes).filter(([id])=>used.has(id)));if(!used.size)delete doc.datumPlanes;}
 if(doc.version>=8&&doc.tracers)doc.tracers=doc.tracers.filter(trace=>doc.roots.includes(trace.bodyId));
 if(doc.joints)doc.joints=pruneGearMeshes(doc.joints.filter(j=>doc.roots.includes(j.bodyA)&&doc.roots.includes(j.bodyB)));
 // Copied bodies keep their groups (pruned to the copy); views and configurations stay behind.
 if(doc.assembly){const {groups,mates}=doc.assembly;delete doc.assembly;if(groups?.length||mates?.length){doc.assembly={version:1,...(groups?.length?{groups}:{}),...(mates?.length?{mates}:{})};pruneAssemblyReferences(doc);}}
 if(doc.parametric){
  const original=doc.parametric,values=evaluateParameters(original);original.bindings=original.bindings.filter(binding=>keep.has(binding.nodeId));
  const required=new Set<string>();const references=(expression:string)=>{const names=new Set<string>();evaluateExpression(expression,name=>values[name],{references:names});for(const name of names)if(Object.hasOwn(original.parameters,name))required.add(name);};
  original.bindings.forEach(binding=>references(binding.expression));for(const s of Object.values(doc.sketches??{}))sketchExpressions(s).forEach(references);for(const p of Object.values(doc.datumPlanes??{}))for(const v of [p.offset,p.angleX,p.angleY,p.angleZ])if(typeof v==='string')references(v);for(const n of Object.values(doc.nodes)){
   if(isSketchFeature(n))sketchFeatureExpressions(n).forEach(references);
   if(n.kind==='rib')ribExpressions(n).forEach(references);
   if(n.kind==='loft')loftExpressions(n).forEach(references);
   if(n.kind==='code'&&n.sweep)sweepExpressions(n.sweep).forEach(references);
   if((n.kind==='mirror'||n.kind==='split')&&typeof n.offset==='string')references(n.offset);
   if(n.kind==='pattern')patternExpressions(n.pattern).forEach(references);
   if(n.kind==='exact-feature')exactFeatureExpressions(n).forEach(references);
  }const scanned=new Set<string>();
  while([...required].some(name=>!scanned.has(name)))for(const name of [...required])if(!scanned.has(name)){scanned.add(name);references(original.parameters[name].expression);}
  original.parameters=Object.fromEntries(Object.entries(original.parameters).filter(([name])=>required.has(name)));
  if(!original.bindings.length&&!required.size)delete doc.parametric;
 }
 pruneModelProvenance(doc);
 if(doc.version>=6&&doc.modelSource)doc.modelSource={...doc.modelSource,source:updateModelSource(doc.modelSource.source,doc)};
 return validateDocument(doc);
}
/** Keep formulas on paste; collisions get a separate parameter namespace. */
export function mergeFragmentParameters(target:CadDocument,source:CadDocument,ids:ReadonlyMap<string,string>,offset:[number,number,number],sketches:ReadonlyMap<string,string>=new Map(),datums:readonly string[]=[]) {
 if(!source.parametric)return;
 if(target.version===1)target.version=2;target.parametric??={version:1,parameters:{},bindings:[]};
 const used=new Set(Object.keys(target.parametric.parameters)),names=new Map<string,string>(),values=evaluateParameters(source.parametric);
 for(const name of Object.keys(source.parametric.parameters)){let next=name;for(let index=2;used.has(next);index++)next=`${name.slice(0,30)}_${index}`;names.set(name,next);used.add(next);}
 const rewrite=(expression:string)=>expression.replace(/\b[A-Za-z][A-Za-z0-9_]*\b/g,name=>names.get(name)??name);
 for(const [name,p] of Object.entries(source.parametric.parameters))target.parametric.parameters[names.get(name)!]={...p,expression:rewrite(p.expression)};
 for(const [old,id] of sketches){const sketch=target.sketches?.[id];if(sketch)rewriteSketchExpressions(sketch,rewrite);}
 for(const id of datums){const plane=target.datumPlanes?.[id];if(plane)for(const key of ['offset','angleX','angleY','angleZ'] as const)if(typeof plane[key]==='string')plane[key]=rewrite(plane[key]);}
 for(const n of Object.values(source.nodes)) {
  const pasted=target.nodes[ids.get(n.id)!];
  if(n.kind==='extrusion'&&pasted.kind==='extrusion'&&typeof n.distance==='string')pasted.distance=rewrite(n.distance);
  if((n.kind==='mirror'&&pasted.kind==='mirror'||n.kind==='split'&&pasted.kind==='split')&&typeof n.offset==='string')pasted.offset=rewrite(n.offset);
  if(n.kind==='rib'&&pasted.kind==='rib'){if(typeof n.thickness==='string')pasted.thickness=rewrite(n.thickness);if(typeof n.draft==='string')pasted.draft=rewrite(n.draft);}
  if(n.kind==='code'&&pasted.kind==='code'&&pasted.sweep)pasted.sweep=mapSweepScalars(pasted.sweep,value=>typeof value==='string'?rewrite(value):value);
  if(n.kind==='loft'&&pasted.kind==='loft')Object.assign(pasted,mapLoftScalars(pasted,value=>typeof value==='string'?rewrite(value):value));
  if(n.kind==='pattern'&&pasted.kind==='pattern')pasted.pattern=mapPatternScalars(n.pattern,value=>typeof value==='string'?rewrite(value):value);
  if(n.kind==='exact-feature'&&pasted.kind==='exact-feature')Object.assign(pasted,mapExactFeatureExpressions(pasted,rewrite));
  if(n.kind==='revolution'&&pasted.kind==='revolution'){
   if(typeof n.angle==='string')pasted.angle=rewrite(n.angle);
   if(typeof n.axisOffset==='string')pasted.axisOffset=rewrite(n.axisOffset);
  }
 }
 for(const binding of source.parametric.bindings){let expression=rewrite(binding.expression);const axis=['positionX','positionY','positionZ'].indexOf(binding.property);
  if(source.roots.includes(binding.nodeId)&&axis>=0&&offset[axis]){const q=evaluateExpression(binding.expression,name=>values[name]);expression=`(${expression})${q.length===0&&q.angle===0?' * 1 mm':''} + ${offset[axis]} mm`;}
  target.parametric.bindings.push({...binding,nodeId:ids.get(binding.nodeId)!,expression});
 }
}
