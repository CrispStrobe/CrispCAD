// SPDX-License-Identifier: BSD-3-Clause
// Compact GUI dialog for Sketch Loft and Sketch Sweep along Path (PLAN.md P44f).
import {buildSketchLoftSource,buildSketchSweepSource,t} from '@brickwright/cad-core';
import type {CadSession} from '@brickwright/cad-core';

export interface LoftSweepPanelOptions {
 readonly session:CadSession;
 readonly say:(message:string)=>void;
}

export function mountLoftSweepPanel(parent:HTMLElement,options:LoftSweepPanelOptions){
 const {session}=options;
 const panel=document.createElement('section');
 panel.className='align-panel loft-panel';
 panel.hidden=true;
 panel.setAttribute('role','dialog');

 const head=document.createElement('div');
 head.className='align-panel-head';
 const title=document.createElement('strong');
 const close=document.createElement('button');
 close.type='button';close.className='align-panel-close';close.textContent='×';close.setAttribute('aria-label',t('Close'));
 close.onclick=()=>hide();
 head.append(title,close);

 const body=document.createElement('div');
 body.className='align-panel-grid';
 const err=document.createElement('p');
 err.className='hint';

 panel.append(head,body,err);
 parent.append(panel);

 function closedSketches(){
  return Object.values(session.state.document.sketches??{}).filter(s=>s.profile.kind!=='path');
 }
 function pathSketches(){
  return Object.values(session.state.document.sketches??{});
 }

 function open(mode:'loft'|'sweep'){
  body.replaceChildren();
  err.textContent='';
  panel.setAttribute('aria-label',mode==='loft'?t('Loft sketches'):t('Sweep along path'));
  title.textContent=mode==='loft'?t('Loft sketches'):t('Sweep along path');
  const closed=closedSketches();
  if(mode==='loft'){
   if(closed.length<2){
    err.textContent=t('Create at least two closed sketches first (Sketch menu), then Loft between them.');
    panel.hidden=false;return;
   }
   const s1=document.createElement('select'),s2=document.createElement('select');
   for(const sk of closed){
    s1.append(new Option(sk.name,sk.id));
    s2.append(new Option(sk.name,sk.id));
   }
   s2.selectedIndex=Math.min(1,closed.length-1);
   const height=document.createElement('input');
   height.type='number';height.value='25';height.min='0.1';height.step='1';height.setAttribute('aria-label',t('Height (mm)'));
   const apply=document.createElement('button');
   apply.type='button';apply.textContent=t('Create loft');
   apply.onclick=()=>{
    try{
     const h=Number(height.value);
     const built=buildSketchLoftSource(session.state.document,[s1.value,s2.value],[0,h],false);
     const id=session.addCode({version:built.version,language:'brickwright-cad-script',parameters:{},source:built.source},t('Loft'));
     options.say(t`Created loft ${session.state.document.nodes[id].name}.`);
     hide();
    }catch(e){err.textContent=e instanceof Error?e.message:String(e);}
   };
   body.append(s1,s2,height,apply);
  }else{
   const paths=pathSketches();
   if(!closed.length||paths.length<2){
    err.textContent=t('Create a closed profile sketch and a path sketch first, then Sweep along path.');
    panel.hidden=false;return;
   }
   const prof=document.createElement('select'),rail=document.createElement('select');
   for(const sk of closed)prof.append(new Option(sk.name,sk.id));
   for(const sk of paths)rail.append(new Option(sk.name,sk.id));
   const pathIdx=paths.findIndex(s=>s.profile.kind==='path');
   rail.selectedIndex=pathIdx>=0?pathIdx:Math.min(1,paths.length-1);
   const apply=document.createElement('button');
   apply.type='button';apply.textContent=t('Create sweep');
   apply.onclick=()=>{
    try{
     const built=buildSketchSweepSource(session.state.document,prof.value,rail.value,16);
     const id=session.addCode({version:built.version,language:'brickwright-cad-script',parameters:{},source:built.source},t('Sweep'));
     options.say(t`Created sweep ${session.state.document.nodes[id].name}.`);
     hide();
    }catch(e){err.textContent=e instanceof Error?e.message:String(e);}
   };
   body.append(prof,rail,apply);
  }
  panel.hidden=false;
 }

 function hide(){panel.hidden=true;}
 return {get active(){return !panel.hidden;},open,close:hide,dispose(){panel.remove();}};
}
