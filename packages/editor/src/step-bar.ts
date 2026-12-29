// SPDX-License-Identifier: BSD-3-Clause
// The steps of the selected body as a row of icons, docked at the bottom of the view (bar-dock.ts). Tap a step to choose it,
// drag it to another place, or drag the marker to look at the body as it was after that step. What the drag cannot reach
// (past the first shape, past a joining of two bodies) it stops at.
import {rootOfStep,stepMarks,t} from '@brickwright/cad-core';
import type {CadSession,StepChange,StepMark} from '@brickwright/cad-core';
import {iconButton,toolIcon} from './icons.js';

export interface StepBarOptions {
 readonly session:CadSession;
 /** Whether the bar may show now (no tool, sketch or simulation has the view). */
 available():boolean;
 /** The body looked at as it was after one of its steps. */
 viewed():{readonly rootId:string;readonly stepId:string}|undefined;
 /** Look at the body as it was after a step, or as it is. */
 view(root:string,step:string|undefined):void;
 change(change:StepChange):void;
 editable(id:string):boolean;
 edit(id:string):void;
 say(text:string):void;
}
const ICONS:Record<string,string>={box:'Box',cylinder:'Cylinder',sphere:'Sphere',extrusion:'Extrude',revolution:'Revolve',loft:'Loft',code:'Code',surface:'Surface',mirror:'Mirror',pattern:'Pattern',rib:'Level',split:'Cut with sheet',
 union:'Union',subtract:'Subtract',intersect:'Intersect',fillet:'Round edges',chamfer:'Bevel edges',shell:'Hollow body',draft:'Tilt faces','remove-faces':'Hollow body','offset-faces':'Tilt faces','offset-pull':'Extrude','move-faces':'Move','replace-faces':'Replace face','dome-faces':'Dome','split-faces':'Split face',mark:'Split face',sheet:'Sheet',flange:'Flange',bend:'Bend',hem:'Hem',cutout:'Cut-out',extrude:'Extrude',cut:'Cut-out',
 thicken:'Thicken',join:'Join','sheet-fillet':'Round edges',trim:'Trim lines',extend:'Extrude'};
/** How many of these places along the bar lie before the pointer. */
export const placesBefore=(middles:readonly number[],at:number):number=>middles.filter(middle=>middle<at).length;

export function mountStepBar(parent:HTMLElement,options:StepBarOptions){
 const {session}=options,bar=document.createElement('div'),row=document.createElement('div');
 bar.className='view-bar step-bar';bar.hidden=true;bar.setAttribute('role','toolbar');bar.setAttribute('aria-label',t('Steps of the body'));row.className='step-bar-row';
 const edit=iconButton('Edit',t('Change this step'),()=>{if(chosen)options.edit(chosen.id);},'step-bar-edit');
 const off=iconButton('Shown in the view',t('Switch this step off'),()=>{if(chosen)options.change({step:chosen.id,suppressed:!chosen.off});},'step-bar-off');
 const marker=document.createElement('button');marker.type='button';marker.className='step-bar-marker';marker.setAttribute('role','slider');
 bar.append(row,edit,off);parent.append(bar);
 let marks:StepMark[]=[],root='',chosen:StepMark|undefined,shown=0,drawn='',dragged=false;
 const upright=()=>bar.getAttribute('aria-orientation')==='vertical';
 const along=(event:PointerEvent)=>upright()?event.clientY:event.clientX;
 const middle=(element:Element)=>{const box=element.getBoundingClientRect();return upright()?(box.top+box.bottom)/2:(box.left+box.right)/2;};
 const buttons=()=>[...row.querySelectorAll<HTMLElement>('.step-bar-step')];
 const look=(index:number)=>{const at=Math.max(0,Math.min(marks.length-1,index));if(at!==shown)options.view(root,at===marks.length-1?undefined:marks[at].id);};
 /** Shown elsewhere along the bar. Nothing is rearranged while it is dragged: the browser would let go of the pointer. */
 const slide=(element:HTMLElement,by:number)=>{element.style.transform=by?upright()?`translateY(${by}px)`:`translateX(${by}px)`:'';};
 /** Follow the pointer until it is let go; `end` is not called when the drag is broken off. */
 function follow(event:PointerEvent,on:HTMLElement,move:(e:PointerEvent)=>void,end:()=>void){
  const stop=(e:PointerEvent)=>{on.removeEventListener('pointermove',move);on.removeEventListener('pointerup',stop);on.removeEventListener('pointercancel',stop);if(e.type==='pointerup')end();else{drawn='';update();}};
  on.setPointerCapture(event.pointerId);on.addEventListener('pointermove',move);on.addEventListener('pointerup',stop);on.addEventListener('pointercancel',stop);
 }
 marker.addEventListener('pointerdown',event=>{
  if(event.button)return;event.preventDefault();event.stopPropagation();marker.focus();let at=shown;const from=along(event),all=buttons(),middles=all.map(middle);
  follow(event,marker,e=>{at=Math.max(0,placesBefore(middles,along(e))-1);slide(marker,along(e)-from);all.forEach((button,i)=>button.toggleAttribute('data-later',i>at));},()=>{slide(marker,0);look(at);});
 });
 marker.addEventListener('keydown',event=>{
  const by=({ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1,Home:-Infinity,End:Infinity} as Record<string,number>)[event.key];if(by===undefined)return;
  event.preventDefault();event.stopPropagation();look(shown+by);
 });
 function stepButton(mark:StepMark,index:number){
  const label=`${index+1}. ${mark.name}${mark.off?` (${t('suppressed')})`:''}`,button=iconButton(ICONS[mark.kind]??'Solid',label,()=>{if(dragged){dragged=false;return;}session.select([mark.id]);options.say(label);},'step-bar-step');
  if(!button.querySelector('svg')){const icon=toolIcon('Solid');if(icon)button.replaceChildren(icon);}
  button.dataset.step=mark.id;button.toggleAttribute('data-off',mark.off);button.toggleAttribute('data-free',mark.free&&mark.last>mark.first);button.toggleAttribute('data-later',index>shown);
  button.setAttribute('aria-pressed',String(mark===chosen));
  button.addEventListener('dblclick',()=>{if(options.editable(mark.id))options.edit(mark.id);});
  if(!mark.free||mark.last===mark.first)return button;
  button.addEventListener('keydown',event=>{
   const by=({ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1} as Record<string,number>)[event.key],to=index+(by??0);if(!by||!event.altKey)return;
   event.preventDefault();event.stopPropagation();if(to>=mark.first&&to<=mark.last)options.change({step:mark.id,to});
  });
  button.addEventListener('pointerdown',event=>{
   // On a touch screen the row scrolls under the finger; the step chosen already is the one that can be dragged.
   if(event.button||event.pointerType==='touch'&&mark.id!==chosen?.id)return;
   const from=along(event),all=buttons(),others=all.filter(other=>other!==button),middles=others.map(middle),width=all.length>1?Math.abs(middle(all[1])-middle(all[0])):0;let to=index;dragged=false;
   follow(event,button,e=>{
    if(!dragged&&Math.abs(along(e)-from)<6)return;dragged=true;button.dataset.dragging='';
    to=Math.max(mark.first,Math.min(mark.last,placesBefore(middles,along(e))));slide(button,along(e)-from);
    others.forEach((other,i)=>slide(other,i>=index&&i<to?-width:i<index&&i>=to?width:0));
   },()=>{delete button.dataset.dragging;if(!dragged)return;setTimeout(()=>{dragged=false;});if(to!==index)options.change({step:mark.id,to});else{all.forEach(other=>slide(other,0));}});
  });
  return button;
 }
 function update(){
  const {document:doc,selection}=session.state,viewed=options.viewed();
  root=viewed?.rootId??(selection.length===1?rootOfStep(doc,selection[0])??'':'');
  marks=options.available()&&root?stepMarks(doc,root):[];bar.hidden=!marks.length;
  if(!marks.length){drawn='';return;}
  shown=viewed?marks.findIndex(mark=>mark.id===viewed.stepId):marks.length-1;if(shown<0)shown=marks.length-1;
  chosen=marks.find(mark=>mark.id===selection[0])??marks[shown];
  const key=JSON.stringify([marks,shown,chosen.id]);if(key===drawn)return;drawn=key;
  const focus=(row.contains(document.activeElement)?document.activeElement:undefined) as HTMLElement|undefined,step=focus?.dataset.step;
  row.replaceChildren(...marks.map(stepButton));buttons()[shown].after(marker);
  marker.title=t('Drag to look at the body as it was after an earlier step');marker.setAttribute('aria-label',t('Shown up to step'));
  marker.setAttribute('aria-valuemin','1');marker.setAttribute('aria-valuemax',String(marks.length));marker.setAttribute('aria-valuenow',String(shown+1));marker.setAttribute('aria-valuetext',`${shown+1}. ${marks[shown].name}`);
  const again=step?buttons().find(button=>button.dataset.step===step):focus;again?.focus({preventScroll:true});
  const seen=marker.offsetLeft+marker.offsetWidth-row.offsetLeft-row.clientWidth;if(!upright())row.scrollLeft=Math.max(0,seen);else row.scrollTop=Math.max(0,marker.offsetTop+marker.offsetHeight-row.offsetTop-row.clientHeight);
  edit.hidden=!options.editable(chosen.id);off.hidden=!chosen.free;
  const label=chosen.off?t('Switch this step on'):t('Switch this step off');off.title=label;off.setAttribute('aria-label',label);off.replaceChildren(toolIcon(chosen.off?'Hidden in the view':'Shown in the view')!);
 }
 const unsubscribe=session.subscribe(()=>update());update();
 return {element:bar,update,/** After a drag that came to nothing. */redraw(){drawn='';update();},dispose(){unsubscribe();bar.remove();}};
}
export const stepBarStyle=`
:has(>.bar-dock[data-side=right]:empty)>.bar-dock[data-side=bottom]{right:12px}
.step-bar-row{display:flex;gap:2px;align-items:center;min-width:0;overflow:auto;scrollbar-width:none}.step-bar[aria-orientation=vertical] .step-bar-row{flex-direction:column}
.step-bar .step-bar-step[data-later]{opacity:.35}.step-bar .step-bar-step[data-off] .tool-icon{opacity:.35}.step-bar .step-bar-step[data-off]{position:relative}.step-bar .step-bar-step[data-off]:before{content:'';position:absolute;left:8px;right:8px;top:50%;border-top:2px solid currentColor;transform:rotate(-45deg)}
.step-bar .step-bar-step[data-free]{cursor:grab}.step-bar .step-bar-step[data-free][aria-pressed=true]{touch-action:none}.step-bar .step-bar-step[data-dragging]{position:relative;z-index:1;cursor:grabbing;border-color:#fac15a!important;background:#3a3423!important}
.view-bar.step-bar button.step-bar-marker{width:16px;min-width:16px;cursor:ew-resize;touch-action:none;display:grid;place-items:center}.step-bar-marker:before{content:'';width:4px;height:26px;border-radius:2px;background:#fac15a}
.view-bar.step-bar[aria-orientation=vertical] button.step-bar-marker{width:38px;height:16px;min-height:16px;cursor:ns-resize}.step-bar[aria-orientation=vertical] .step-bar-marker:before{width:26px;height:4px}
@media(pointer:coarse){.view-bar.step-bar button.step-bar-marker{width:30px;min-width:30px}.view-bar.step-bar[aria-orientation=vertical] button.step-bar-marker{width:44px;height:30px;min-height:30px}}
`;
