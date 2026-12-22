// SPDX-License-Identifier: BSD-3-Clause
// The Rib dialog: an open sketch line becomes a wall of the chosen body (packages/core/src/rib-feature.ts).
import {RIB_SIDES,evaluateRib,t} from '@brickwright/cad-core';
import type {CadDocument,CadSession,RibSide} from '@brickwright/cad-core';
import {mountBodyOperationPanel,operationField,operationScalar} from './body-operation-panel.js';

type Box={min:ArrayLike<number>;max:ArrayLike<number>};
export function mountRibPanel(parent:HTMLElement,session:CadSession,evaluate:(doc:CadDocument)=>Promise<unknown>,afterApply:()=>Promise<unknown>,bounds:(id:string)=>Box|undefined){
 const panel=mountBodyOperationPanel(parent,session,evaluate,afterApply);
 function open(id:string,edit=false){
  const doc=session.state.document,node=doc.nodes[id];
  if(!node||(edit?node.kind!=='rib':node.reference||node.role==='hole'||!doc.roots.includes(id)))throw new Error(edit?t('Select a body with a rib'):t('Select one top-level body for the rib'));
  const previous=edit&&node.kind==='rib'?node:undefined,lines=Object.values(doc.sketches??{}).filter(s=>s.profile.kind==='path');
  if(!lines.length)throw new Error(t('Draw an open line first: Sketch path.'));
  const fields=document.createElement('div'),select=(options:readonly (readonly [string,string])[],value:string)=>{const s=document.createElement('select');for(const [v,label] of options)s.append(new Option(label,v));s.value=value;return s;};
  const input=(value:unknown)=>{const i=document.createElement('input');i.type='text';i.inputMode='decimal';i.value=String(value);return i;};
  const line=select(lines.map(s=>[s.id,s.name] as const),previous?.sketchId??lines[lines.length-1].id),thickness=input(previous?.thickness??2),draft=input(previous?.draft??0);
  const names:Record<RibSide,string>={back:t('Behind the sketch'),front:t('In front of the sketch'),left:t('Left of the line'),right:t('Right of the line')},side=select(RIB_SIDES.map(s=>[s,names[s]] as const),previous?.side??'back');
  // A line in plan grows down or up to the body; one drawn from the side fills the corner beside it.
  const guess=()=>{
   const box=bounds(id);if(!box)return;
   const on=(one:RibSide)=>evaluateRib({id:'rib',sketchId:line.value,side:one,thickness:1},doc);
   let best=-Infinity;try{for(const one of Math.abs(on('front').direction[2])>.7?['back','front'] as const:['left','right'] as const){
    const {path,direction}=on(one),end=path.segments[path.segments.length-1].to,towards=direction.reduce((sum,d,i)=>sum+d*((box.min[i]+box.max[i])/2-(path.start[i]+end[i])/2),0);
    if(towards>best){best=towards;side.value=one;}
   }}catch{/* The dialog says what is wrong with the line when it is applied. */}
  };
  if(!previous)guess();line.addEventListener('change',guess);
  fields.append(operationField(t('Line'),line).label,operationField(t('Thickness (mm)'),thickness).label,operationField(t('Grows'),side).label,operationField(t('Draft (°)'),draft).label);
  panel.open({title:previous?t('Edit rib'):t('Rib'),closeLabel:t('Close rib'),applyLabel:previous?t('Apply rib changes'):t('Add rib'),hint:'',fields,
   read:()=>{const inputs={sketchId:line.value,side:side.value as RibSide,thickness:operationScalar(thickness),draft:operationScalar(draft)};return target=>{if(previous)target.editRib(id,inputs);else target.addRib(id,inputs);};}});
 }
 return {open,dispose:panel.dispose};
}
