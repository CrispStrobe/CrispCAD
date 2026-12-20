// SPDX-License-Identifier: BSD-3-Clause
// Interactive 2-point 3D Measure / Ruler overlay (PLAN.md P44b).
// Transient view helper only: never modifies the document or undo history.
import {measurePointDistance,t} from '@brickwright/cad-core';
import type {Vec3} from '@brickwright/cad-core';

export interface RulerPanelOptions {
 readonly pickPoint:(done:(hit:{point:Vec3}|null)=>void)=>()=>void;
 readonly showOverlay:(a?:Vec3,b?:Vec3)=>void;
 readonly done?:()=>void;
}

const fmt=(v:number)=>String(Number(v.toFixed(2))+0);

export function mountRulerPanel(parent:HTMLElement,options:RulerPanelOptions){
 const panel=document.createElement('section');
 panel.className='align-panel ruler-panel';
 panel.hidden=true;
 panel.setAttribute('role','dialog');
 panel.setAttribute('aria-label',t('Measure distance (Ruler)'));

 const head=document.createElement('div');
 head.className='align-panel-head';
 const title=document.createElement('strong');
 title.textContent=t('Measure distance (Ruler)');
 const close=document.createElement('button');
 close.type='button';
 close.className='align-panel-close';
 close.textContent='×';
 close.setAttribute('aria-label',t('Close'));
 close.onclick=()=>stop();
 head.append(title,close);

 const readout=document.createElement('p');
 readout.className='hint';
 readout.setAttribute('aria-live','polite');

 const actions=document.createElement('div');
 actions.className='align-row';
 const again=document.createElement('button');
 again.type='button';
 again.textContent=t('Measure again');
 again.onclick=()=>startPick();
 actions.append(again);

 panel.append(head,readout,actions);
 parent.append(panel);

 let cancelPick:(()=>void)|undefined;
 let pointA:Vec3|undefined;

 function startPick(){
  cancelPick?.();cancelPick=undefined;
  pointA=undefined;
  options.showOverlay(undefined,undefined);
  panel.hidden=false;
  again.hidden=true;
  readout.textContent=t('Click the first point on any body or the workplane…');
  cancelPick=options.pickPoint(hit=>{
   cancelPick=undefined;
   if(!hit){stop();return;}
   pointA=hit.point;
   options.showOverlay(pointA,undefined);
   readout.textContent=t`First point (${fmt(pointA[0])}, ${fmt(pointA[1])}, ${fmt(pointA[2])} mm). Click the second point…`;
   cancelPick=options.pickPoint(hit2=>{
    cancelPick=undefined;
    if(!hit2){stop();return;}
    const pointB=hit2.point;
    options.showOverlay(pointA,pointB);
    const m=measurePointDistance(pointA!,pointB);
    readout.textContent=t`Distance: ${fmt(m.distance)} mm · ΔX ${fmt(m.dx)} · ΔY ${fmt(m.dy)} · ΔZ ${fmt(m.dz)} mm`;
    again.hidden=false;
   });
  });
 }

 function stop(){
  cancelPick?.();cancelPick=undefined;
  pointA=undefined;
  options.showOverlay(undefined,undefined);
  if(!panel.hidden){panel.hidden=true;options.done?.();}
 }

 return {
  get active(){return !panel.hidden;},
  open:startPick,
  close:stop,
  dispose(){stop();panel.remove();},
 };
}
