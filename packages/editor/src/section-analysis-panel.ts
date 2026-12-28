// SPDX-License-Identifier: BSD-3-Clause
// Live 3D viewport section analysis (interactive clipping plane, PLAN.md P45a).
// Pure transient view preference: never modifies the document or undo history.
import {t} from '@brickwright/cad-core';
import type {Vec3} from '@brickwright/cad-core';
import type {SectionPlaneSpec} from './viewport.js';

export interface SectionAnalysisPanelOptions {
 readonly setSectionPlane:(spec:SectionPlaneSpec|null)=>void;
 readonly modelBounds:()=>{min:Vec3;max:Vec3}|null;
 readonly pickPoint:(done:(hit:{point:Vec3;normal:Vec3}|null)=>void)=>()=>void;
 readonly say?:(text:string)=>void;
}

/** Min, max, and midpoint projection of an axis-aligned bounding box onto unit `normal`. */
export function sectionPlaneProjectionRange(bounds:{min:Vec3;max:Vec3},normal:Vec3):{min:number;max:number;mid:number}{
 const len=Math.hypot(normal[0],normal[1],normal[2])||1;
 const nx=normal[0]/len,ny=normal[1]/len,nz=normal[2]/len;
 let min=Infinity,max=-Infinity;
 for(const x of [bounds.min[0],bounds.max[0]])
  for(const y of [bounds.min[1],bounds.max[1]])
   for(const z of [bounds.min[2],bounds.max[2]]){
    const d=x*nx+y*ny+z*nz;
    if(d<min)min=d;
    if(d>max)max=d;
   }
 return {min,max,mid:(min+max)/2};
}

const fmt=(v:number)=>String(Number(v.toFixed(2))+0);

export function mountSectionAnalysisPanel(parent:HTMLElement,options:SectionAnalysisPanelOptions){
 const panel=document.createElement('section');
 panel.className='align-panel section-analysis-panel';
 panel.hidden=true;
 panel.setAttribute('role','dialog');
 panel.setAttribute('aria-label',t('Section analysis'));

 const head=document.createElement('div');
 head.className='align-panel-head';
 const title=document.createElement('strong');
 title.textContent=t('Section analysis');
 const close=document.createElement('button');
 close.type='button';
 close.className='align-panel-close';
 close.textContent='×';
 close.setAttribute('aria-label',t('Close'));
 close.onclick=()=>hidePanel();
 head.append(title,close);

 const axisRow=document.createElement('div');
 axisRow.className='align-row';
 const axisButtons:Record<'x'|'y'|'z',HTMLButtonElement>={} as Record<'x'|'y'|'z',HTMLButtonElement>;
 for(const [key,label,vec] of [['x','X',[1,0,0]],['y','Y',[0,1,0]],['z','Z',[0,0,1]]] as const){
  const btn=document.createElement('button');
  btn.type='button';
  btn.textContent=label;
  btn.onclick=()=>selectNormal([vec[0],vec[1],vec[2]],true);
  axisButtons[key]=btn;
  axisRow.append(btn);
 }
 const pickFace=document.createElement('button');
 pickFace.type='button';
 pickFace.textContent=t('Pick face');
 pickFace.onclick=()=>startPickFace();
 axisRow.append(pickFace);

 const offsetWrap=document.createElement('label');
 offsetWrap.className='section-offset-row';
 const offsetLabel=document.createElement('span');
 offsetLabel.textContent=t('Offset (mm)');
 const slider=document.createElement('input');
 slider.type='range';
 slider.step='0.25';
 const numInput=document.createElement('input');
 numInput.type='number';
 numInput.step='0.5';
 numInput.setAttribute('aria-label',t('Offset (mm)'));
 offsetWrap.append(offsetLabel,slider,numInput);

 const actions=document.createElement('div');
 actions.className='align-row';
 const flipBtn=document.createElement('button');
 flipBtn.type='button';
 flipBtn.textContent=t('Flip side');
 flipBtn.onclick=()=>flip();

 const showWrap=document.createElement('label');
 showWrap.className='section-check';
 const showBox=document.createElement('input');
 showBox.type='checkbox';
 showBox.checked=true;
 showWrap.append(showBox,document.createTextNode(' '+t('Show plane')));

 const offBtn=document.createElement('button');
 offBtn.type='button';
 offBtn.textContent=t('Turn off');
 offBtn.onclick=()=>clearCut();

 actions.append(flipBtn,showWrap,offBtn);

 const hint=document.createElement('p');
 hint.className='hint';
 hint.setAttribute('aria-live','polite');

 panel.append(head,axisRow,offsetWrap,actions,hint);
 parent.append(panel);

 let normal:Vec3=[0,0,1];
 let offset=0;
 let activeCut=false;
 let cancelPick:(()=>void)|undefined;

 function updateSliderBounds(resetOffset:boolean){
  const b=options.modelBounds()??{min:[-50,-50,0] as Vec3,max:[50,50,50] as Vec3};
  const range=sectionPlaneProjectionRange(b,normal);
  const pad=Math.max(2,(range.max-range.min)*0.1);
  slider.min=String(Number((range.min-pad).toFixed(2)));
  slider.max=String(Number((range.max+pad).toFixed(2)));
  if(resetOffset)offset=Number(range.mid.toFixed(2));
  slider.value=String(offset);
  numInput.value=fmt(offset);
 }

 function apply(){
  activeCut=true;
  options.setSectionPlane({normal:[...normal] as Vec3,offset,showPlane:showBox.checked});
  const key=Math.abs(normal[0])>0.99?'x':Math.abs(normal[1])>0.99?'y':Math.abs(normal[2])>0.99?'z':null;
  for(const k of ['x','y','z'] as const)axisButtons[k].setAttribute('aria-pressed',String(k===key));
  hint.textContent=t`Section plane normal (${fmt(normal[0])}, ${fmt(normal[1])}, ${fmt(normal[2])}) at ${fmt(offset)} mm.`;
 }

 function selectNormal(next:Vec3,resetOffset:boolean){
  cancelPick?.();cancelPick=undefined;
  const len=Math.hypot(next[0],next[1],next[2])||1;
  normal=[next[0]/len,next[1]/len,next[2]/len];
  updateSliderBounds(resetOffset);
  apply();
 }

 function flip(){
  normal=[-normal[0],-normal[1],-normal[2]];
  offset=Number((-offset).toFixed(2));
  updateSliderBounds(false);
  apply();
 }

 function startPickFace(){
  cancelPick?.();cancelPick=undefined;
  hint.textContent=t('Click any face on a body to align the section plane…');
  cancelPick=options.pickPoint(hit=>{
   cancelPick=undefined;
   if(!hit){apply();return;}
   const n=hit.normal,len=Math.hypot(n[0],n[1],n[2])||1;
   normal=[n[0]/len,n[1]/len,n[2]/len];
   offset=Number((hit.point[0]*normal[0]+hit.point[1]*normal[1]+hit.point[2]*normal[2]).toFixed(2));
   updateSliderBounds(false);
   apply();
  });
 }

 slider.oninput=()=>{
  offset=Number(slider.value);
  numInput.value=fmt(offset);
  apply();
 };
 numInput.onchange=()=>{
  const v=Number(numInput.value);
  if(!Number.isFinite(v))return;
  offset=v;
  if(v<Number(slider.min))slider.min=String(v);
  if(v>Number(slider.max))slider.max=String(v);
  slider.value=String(v);
  apply();
 };
 showBox.onchange=()=>apply();
 panel.onkeydown=(event)=>{
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();hidePanel();}
 };

 function open(){
  panel.hidden=false;
  if(!activeCut)selectNormal(normal,true);
  else{updateSliderBounds(false);apply();}
 }
 function hidePanel(){
  cancelPick?.();cancelPick=undefined;
  panel.hidden=true;
 }
 function clearCut(){
  cancelPick?.();cancelPick=undefined;
  activeCut=false;
  options.setSectionPlane(null);
  panel.hidden=true;
  options.say?.(t('Section analysis turned off.'));
 }
 function restore(spec:SectionPlaneSpec|null){
  cancelPick?.();cancelPick=undefined;
  if(!spec){
   activeCut=false;
   options.setSectionPlane(null);
   panel.hidden=true;
   return;
  }
  const len=Math.hypot(spec.normal[0],spec.normal[1],spec.normal[2])||1;
  normal=[spec.normal[0]/len,spec.normal[1]/len,spec.normal[2]/len];
  offset=Number(spec.offset.toFixed(2));
  showBox.checked=spec.showPlane!==false;
  updateSliderBounds(false);
  if(offset<Number(slider.min))slider.min=String(offset);
  if(offset>Number(slider.max))slider.max=String(offset);
  slider.value=String(offset);
  numInput.value=fmt(offset);
  apply();
 }

 return {
  get active(){return !panel.hidden;},
  get cutting(){return activeCut;},
  get state():SectionPlaneSpec|null{return activeCut?{normal:[...normal] as Vec3,offset,showPlane:showBox.checked}:null;},
  open,
  close:hidePanel,
  clear:clearCut,
  restore,
  dispose(){clearCut();panel.remove();},
 };
}
