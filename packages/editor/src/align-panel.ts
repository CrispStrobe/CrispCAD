// SPDX-License-Identifier: BSD-3-Clause
// Compact Align & Distribute popover for 2+ / 3+ selected bodies (PLAN.md P44a).
// Uses evaluated body bounds synchronously and commits one Undo step via session.transform().
import {axisIndex,computeAlignOffsets,computeDistributeOffsets,t} from '@brickwright/cad-core';
import type {AlignAxis,AlignBodyBox,AlignMode,CadSession,DistributeMode} from '@brickwright/cad-core';

export interface AlignPanelOptions {
 readonly session:CadSession;
 readonly bounds:()=>readonly AlignBodyBox[];
 readonly say:(message:string)=>void;
 readonly done?:()=>void;
}

export function mountAlignPanel(parent:HTMLElement,options:AlignPanelOptions){
 const {session}=options;
 const panel=document.createElement('section');
 panel.className='align-panel';
 panel.hidden=true;
 panel.setAttribute('role','dialog');
 panel.setAttribute('aria-label',t('Align & Distribute'));

 const head=document.createElement('div');
 head.className='align-panel-head';
 const title=document.createElement('strong');
 title.textContent=t('Align & Distribute');
 const close=document.createElement('button');
 close.type='button';
 close.className='align-panel-close';
 close.textContent='×';
 close.setAttribute('aria-label',t('Close'));
 close.onclick=()=>hide();
 head.append(title,close);

 const note=document.createElement('p');
 note.className='hint';

 const rows=document.createElement('div');
 rows.className='align-panel-grid';

 function selectedBoxes():AlignBodyBox[]{
  const doc=session.state.document;
  const sel=new Set(session.state.selection.filter(id=>doc.roots.includes(id)));
  return options.bounds().filter(b=>sel.has(b.id));
 }

 function runAlign(axis:AlignAxis,mode:AlignMode){
  const boxes=selectedBoxes();
  if(boxes.length<2){options.say(t('Select at least two bodies to align.'));return;}
  const doc=session.state.document,k=axisIndex(axis),offsets=computeAlignOffsets(boxes,axis,mode);
  const updates=boxes.map(b=>{const transform=structuredClone(doc.nodes[b.id].transform);transform.position[k]+=offsets.get(b.id)??0;return {id:b.id,transform};});
  session.transform(updates);
  options.say(t`Aligned ${boxes.length} bodies on ${axis.toUpperCase()} (${mode}).`);
  update();
 }

 function runDistribute(axis:AlignAxis,mode:DistributeMode='gaps'){
  const boxes=selectedBoxes();
  if(boxes.length<3){options.say(t('Select at least three bodies to distribute.'));return;}
  const doc=session.state.document,k=axisIndex(axis),offsets=computeDistributeOffsets(boxes,axis,mode);
  const updates=boxes.map(b=>{const transform=structuredClone(doc.nodes[b.id].transform);transform.position[k]+=offsets.get(b.id)??0;return {id:b.id,transform};});
  session.transform(updates);
  options.say(t`Distributed ${boxes.length} bodies along ${axis.toUpperCase()}.`);
  update();
 }

 const alignButtons:HTMLButtonElement[]=[];
 const distributeButtons:HTMLButtonElement[]=[];

 const axisRows:readonly {axis:AlignAxis;label:string;minLabel:string;maxLabel:string}[]=[
  {axis:'x',label:'X',minLabel:t('Left'),maxLabel:t('Right')},
  {axis:'y',label:'Y',minLabel:t('Front'),maxLabel:t('Back')},
  {axis:'z',label:'Z',minLabel:t('Bottom'),maxLabel:t('Top')},
 ];
 for(const row of axisRows){
  const line=document.createElement('div');
  line.className='align-row';
  const lbl=document.createElement('span');
  lbl.className='align-axis';
  lbl.textContent=row.label;
  line.append(lbl);
  for(const [mode,text] of [['min',row.minLabel],['center',t('Center')],['max',row.maxLabel]] as const){
   const btn=document.createElement('button');
   btn.type='button';
   btn.textContent=text;
   btn.onclick=()=>runAlign(row.axis,mode);
   alignButtons.push(btn);
   line.append(btn);
  }
  const distBtn=document.createElement('button');
  distBtn.type='button';
  distBtn.textContent=t('Distribute');
  distBtn.title=t`Distribute evenly along ${row.label}`;
  distBtn.onclick=()=>runDistribute(row.axis,'gaps');
  distributeButtons.push(distBtn);
  line.append(distBtn);
  rows.append(line);
 }

 panel.append(head,note,rows);
 parent.append(panel);

 function update(){
  if(panel.hidden)return;
  const count=selectedBoxes().length;
  note.textContent=count<2?t('Select 2+ bodies to align, or 3+ to distribute evenly.'):count===2?t('2 bodies selected: align on X, Y or Z.'):t`${count} bodies selected: align or distribute evenly.`;
  for(const b of alignButtons)b.disabled=count<2;
  for(const b of distributeButtons)b.disabled=count<3;
 }

 function open(){
  panel.hidden=false;
  update();
 }
 function hide(){
  if(panel.hidden)return;
  panel.hidden=true;
  options.done?.();
 }

 const unsub=session.subscribe(()=>update());
 return {
  get active(){return !panel.hidden;},
  open,
  close:hide,
  dispose(){unsub();panel.remove();},
 };
}
