// SPDX-License-Identifier: BSD-3-Clause
// Interactive 3D Tape Measure & Construction Guides overlay (PLAN.md P44b, P52).
// Transient view/sketch helper only: never modifies the document or undo history.
import {measurePointDistance,t} from '@brickwright/cad-core';
import type {Vec3} from '@brickwright/cad-core';
import {guideLineFromPoints,guideLineOffsetFromEdge,guidePointAlong,guidePointOffsetFromFace} from './construction-guides.js';
import type {ConstructionGuide} from './construction-guides.js';
import type {GuidePickResult} from './viewport.js';

export interface RulerPanelOptions {
 readonly pickGuidePoint:(done:(hit:GuidePickResult|null)=>void)=>()=>void;
 readonly showOverlay:(a?:Vec3,b?:Vec3)=>void;
 readonly setGuides:(guides:readonly ConstructionGuide[])=>void;
 readonly setGuidesVisible:(visible:boolean)=>void;
 readonly done?:()=>void;
}

type Mode='measure'|'edge'|'face';
const fmt=(v:number)=>String(Number(v.toFixed(2))+0);
const parseOffset=(raw:string):number|undefined=>{
 const v=Number(raw.trim().replace(',','.'));
 return Number.isFinite(v)&&Math.abs(v)<=100_000?v:undefined;
};

export function mountRulerPanel(parent:HTMLElement,options:RulerPanelOptions){
 const panel=document.createElement('section');
 panel.className='align-panel ruler-panel';
 panel.hidden=true;
 panel.setAttribute('role','dialog');
 panel.setAttribute('aria-label',t('Measure distance (Ruler)'));

 const head=document.createElement('div');
 head.className='align-panel-head';
 const title=document.createElement('strong');
 title.textContent=t('Tape measure & guides');
 const close=document.createElement('button');
 close.type='button';
 close.className='align-panel-close';
 close.textContent='×';
 close.setAttribute('aria-label',t('Close'));
 close.onclick=()=>stop();
 head.append(title,close);

 // Mode selector: Measure / Offset from edge / Offset from face.
 const modes=document.createElement('div');
 modes.className='align-row guide-modes';
 modes.setAttribute('role','group');
 modes.setAttribute('aria-label',t('Tape measure mode'));
 const modeButtons=new Map<Mode,HTMLButtonElement>();
 const modeLabels:[Mode,string][]=[['measure',t('Measure')],['edge',t('Offset edge')],['face',t('Offset face')]];
 for(const [key,label] of modeLabels){
  const btn=document.createElement('button');
  btn.type='button';
  btn.textContent=label;
  btn.setAttribute('aria-pressed',String(key==='measure'));
  btn.onclick=()=>setMode(key);
  modeButtons.set(key,btn);
  modes.append(btn);
 }

 const readout=document.createElement('p');
 readout.className='hint';
 readout.setAttribute('aria-live','polite');

 // Numeric distance / offset input row.
 const valueRow=document.createElement('div');
 valueRow.className='align-row guide-value-row';
 const valueLabel=document.createElement('label');
 valueLabel.className='guide-field';
 const valueText=document.createElement('span');
 valueText.textContent=t('Offset (mm)');
 const valueInput=document.createElement('input');
 valueInput.type='number';
 valueInput.step='any';
 valueInput.value='10';
 valueInput.setAttribute('aria-label',t('Offset (mm)'));
 valueLabel.append(valueText,valueInput);
 valueRow.append(valueLabel);
 valueRow.hidden=true;

 const actions=document.createElement('div');
 actions.className='align-row guide-actions';
 const addPointBtn=document.createElement('button');
 addPointBtn.type='button';
 addPointBtn.textContent=t('Add guide point');
 const addLineBtn=document.createElement('button');
 addLineBtn.type='button';
 addLineBtn.textContent=t('Add guide line');
 const againBtn=document.createElement('button');
 againBtn.type='button';
 againBtn.textContent=t('Pick again');
 actions.append(addPointBtn,addLineBtn,againBtn);

 // Persistent guide controls: show/hide toggle + clear + compact list.
 const guideBar=document.createElement('div');
 guideBar.className='align-row guide-bar';
 const showLabel=document.createElement('label');
 showLabel.className='section-check';
 const showBox=document.createElement('input');
 showBox.type='checkbox';
 showBox.checked=true;
 showBox.setAttribute('aria-label',t('Show construction guides'));
 const showSpan=document.createElement('span');
 showSpan.textContent=t('Show guides');
 showLabel.append(showBox,showSpan);
 const clearBtn=document.createElement('button');
 clearBtn.type='button';
 clearBtn.textContent=t('Clear guides');
 clearBtn.disabled=true;
 guideBar.append(showLabel,clearBtn);

 const guideList=document.createElement('div');
 guideList.className='guide-list';
 guideList.hidden=true;

 panel.append(head,modes,readout,valueRow,actions,guideBar,guideList);
 parent.append(panel);

 let mode:Mode='measure';
 let cancelPick:(()=>void)|undefined;
 let hitA:GuidePickResult|undefined;
 let hitB:GuidePickResult|undefined;
 let guides:ConstructionGuide[]=[];
 let guidesVisible=true;

 function syncGuides(){
  options.setGuides(guides);
  options.setGuidesVisible(guidesVisible);
  showBox.checked=guidesVisible;
  clearBtn.disabled=guides.length===0;
  guideList.hidden=guides.length===0;
  guideList.replaceChildren();
  for(const g of guides){
   const row=document.createElement('div');
   row.className='guide-item';
   const name=document.createElement('span');
   name.className='guide-item-label';
   name.textContent=g.label??(g.kind==='point'?t`Guide point (${fmt(g.at[0])}, ${fmt(g.at[1])}, ${fmt(g.at[2])} mm)`:t('Guide line'));
   const del=document.createElement('button');
   del.type='button';
   del.className='guide-item-remove';
   del.textContent='×';
   del.setAttribute('aria-label',t`Remove ${name.textContent}`);
   del.onclick=()=>{guides=guides.filter(item=>item.id!==g.id);syncGuides();};
   row.append(name,del);
   guideList.append(row);
  }
 }

 function addGuide(guide:ConstructionGuide|undefined){
  if(!guide)return;
  guides=[...guides,guide];
  if(!guidesVisible)guidesVisible=true;
  syncGuides();
 }

 showBox.onchange=()=>{
  guidesVisible=showBox.checked;
  syncGuides();
 };
 clearBtn.onclick=()=>{
  guides=[];
  syncGuides();
 };

 function setMode(next:Mode){
  mode=next;
  for(const [key,btn] of modeButtons)btn.setAttribute('aria-pressed',String(key===mode));
  startPick();
 }

 function snapNote(hit:GuidePickResult):string{
  return hit.snapLabel?` [${hit.snapLabel}]`:'';
 }

 function startPick(){
  cancelPick?.();cancelPick=undefined;
  hitA=undefined;hitB=undefined;
  options.showOverlay(undefined,undefined);
  panel.hidden=false;
  valueRow.hidden=true;
  addPointBtn.hidden=true;
  addLineBtn.hidden=true;
  againBtn.hidden=true;

  if(mode==='measure'){
   valueText.textContent=t('Guide distance (mm)');
   valueInput.setAttribute('aria-label',t('Guide distance (mm)'));
   readout.textContent=t('Click the first point on any body, guide, or the workplane…');
   cancelPick=options.pickGuidePoint(first=>{
    cancelPick=undefined;
    if(!first){stop();return;}
    hitA=first;
    options.showOverlay(hitA.point,undefined);
    readout.textContent=t`First point (${fmt(hitA.point[0])}, ${fmt(hitA.point[1])}, ${fmt(hitA.point[2])} mm)${snapNote(hitA)}. Click the second point…`;
    cancelPick=options.pickGuidePoint(second=>{
     cancelPick=undefined;
     if(!second){stop();return;}
     hitB=second;
     options.showOverlay(hitA!.point,hitB.point);
     const m=measurePointDistance(hitA!.point,hitB.point);
     readout.textContent=t`Distance: ${fmt(m.distance)} mm · ΔX ${fmt(m.dx)} · ΔY ${fmt(m.dy)} · ΔZ ${fmt(m.dz)} mm${snapNote(hitB)}`;
     valueInput.value=fmt(m.distance);
     valueRow.hidden=false;
     addPointBtn.textContent=t('Add guide point');
     addPointBtn.hidden=false;
     addLineBtn.textContent=t('Add guide line');
     addLineBtn.hidden=!(m.distance>1e-6);
     againBtn.textContent=t('Measure again');
     againBtn.hidden=false;
    });
   });
   return;
  }

  if(mode==='edge'){
   valueText.textContent=t('Offset (mm)');
   valueInput.setAttribute('aria-label',t('Offset (mm)'));
   if(!parseOffset(valueInput.value))valueInput.value='10';
   readout.textContent=t('Click near a straight edge on any flat face…');
   cancelPick=options.pickGuidePoint(hit=>{
    cancelPick=undefined;
    if(!hit){stop();return;}
    hitA=hit;
    if(!hit.edge){
     readout.textContent=t('No straight face edge found there. Click on a flat face of a body.');
     againBtn.textContent=t('Pick edge again');
     againBtn.hidden=false;
     return;
    }
    options.showOverlay(hit.edge.a,hit.edge.b);
    const who=hit.bodyName?` (${hit.bodyName})`:'';
    readout.textContent=t`Edge${who} · length ${fmt(hit.edge.length)} mm. Set offset and add a parallel guide line.`;
    valueRow.hidden=false;
    addLineBtn.textContent=t('Add offset guide line');
    addLineBtn.hidden=false;
    againBtn.textContent=t('Pick edge again');
    againBtn.hidden=false;
   });
   return;
  }

  // mode === 'face'
  valueText.textContent=t('Offset (mm)');
  valueInput.setAttribute('aria-label',t('Offset (mm)'));
  if(!parseOffset(valueInput.value))valueInput.value='10';
  readout.textContent=t('Click any flat face or the workplane to offset a guide point…');
  cancelPick=options.pickGuidePoint(hit=>{
   cancelPick=undefined;
   if(!hit){stop();return;}
   hitA=hit;
   options.showOverlay(hit.point,undefined);
   const who=hit.bodyName??t('workplane');
   readout.textContent=t`Face on ${who} at (${fmt(hit.point[0])}, ${fmt(hit.point[1])}, ${fmt(hit.point[2])} mm). Set offset along the face normal.`;
   valueRow.hidden=false;
   addPointBtn.textContent=t('Add offset guide point');
   addPointBtn.hidden=false;
   againBtn.textContent=t('Pick face again');
   againBtn.hidden=false;
  });
 }

 addPointBtn.onclick=()=>{
  if(mode==='measure'&&hitA&&hitB){
   const d=parseOffset(valueInput.value);
   if(d===undefined){readout.textContent=t('Enter a valid distance in millimetres.');return;}
   const pt=guidePointAlong(hitA.point,hitB.point,d,t`Guide point · ${fmt(d)} mm`);
   addGuide(pt);
   options.showOverlay(hitA.point,pt.at);
   readout.textContent=t`Added guide point at (${fmt(pt.at[0])}, ${fmt(pt.at[1])}, ${fmt(pt.at[2])} mm).`;
  }else if(mode==='face'&&hitA){
   const offset=parseOffset(valueInput.value);
   if(offset===undefined){readout.textContent=t('Enter a valid offset in millimetres.');return;}
   const who=hitA.bodyName??t('workplane');
   const pt=guidePointOffsetFromFace(hitA.point,hitA.normal,offset,t`Face offset ${fmt(offset)} mm (${who})`);
   addGuide(pt);
   options.showOverlay(hitA.point,pt.at);
   readout.textContent=t`Added guide point at (${fmt(pt.at[0])}, ${fmt(pt.at[1])}, ${fmt(pt.at[2])} mm).`;
  }
 };

 addLineBtn.onclick=()=>{
  if(mode==='measure'&&hitA&&hitB){
   const line=guideLineFromPoints(hitA.point,hitB.point,t`Guide line (${fmt(hitA.point[0])},${fmt(hitA.point[1])},${fmt(hitA.point[2])})`);
   addGuide(line);
   if(line)readout.textContent=t('Added construction guide line.');
  }else if(mode==='edge'&&hitA?.edge){
   const offset=parseOffset(valueInput.value);
   if(offset===undefined){readout.textContent=t('Enter a valid offset in millimetres.');return;}
   const who=hitA.bodyName?` (${hitA.bodyName})`:'';
   const line=guideLineOffsetFromEdge(hitA.edge.a,hitA.edge.b,hitA.edge.inward,offset,t`Edge offset ${fmt(offset)} mm${who}`);
   addGuide(line);
   if(line)readout.textContent=t`Added offset guide line (${fmt(offset)} mm from edge).`;
  }
 };

 againBtn.onclick=()=>startPick();

 function stop(){
  cancelPick?.();cancelPick=undefined;
  hitA=undefined;hitB=undefined;
  options.showOverlay(undefined,undefined);
  if(!panel.hidden){panel.hidden=true;options.done?.();}
 }

 return {
  get active(){return !panel.hidden;},
  get guides():readonly ConstructionGuide[]{return guides;},
  get guidesVisible(){return guidesVisible;},
  open:startPick,
  close:stop,
  toggleGuides(){
   guidesVisible=!guidesVisible;
   syncGuides();
   return guidesVisible;
  },
  clearGuides(){
   guides=[];
   syncGuides();
  },
  dispose(){stop();guides=[];options.setGuides([]);panel.remove();},
 };
}
