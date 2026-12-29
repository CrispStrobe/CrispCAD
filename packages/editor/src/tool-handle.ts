// SPDX-License-Identifier: BSD-3-Clause
// The handle of a modelling tool in the 3D view: an arrow beside the model with its number. Pulling
// the arrow along its direction changes the number; tapping the number types it. The arrow is a
// 44 px target a finger's width away from the point it belongs to, and the number sits beyond it,
// so neither the point nor the number is under the fingertip.
import {snapAlongAxis,t} from '@brickwright/cad-core';
import type {AxisSnapTarget,Vec3} from '@brickwright/cad-core';
import {bodiesAxisTargets} from './move-snap.js';
import type {MoveSnapBody} from './move-snap.js';
import {fineNumberKeys,precisionTracker} from './precision.js';
import {roundStep} from './tool-preview.js';
import type {HandleSpot} from './tool-preview.js';

/** "3 mm", "3°". */
export const withUnit=(value:number,unit:string)=>unit==='°'?`${value}°`:`${value} ${unit}`;

/** What the handle needs of the view (CSS px from the view's top left). */
export interface HandleView {
 /** Screen position of a world point, undefined outside the view's depth range. */
 project(point:Vec3):readonly [number,number]|undefined;
 /** Millimetres that one CSS pixel covers at a world point. */
 scaleAt(point:Vec3):number;
 visible(point:Vec3):boolean;
 readonly size:{readonly width:number;readonly height:number};
 readonly fine:boolean;
 onDraw(listener:()=>void):()=>void;
 /** Bodies in the view that a length arrow can snap to (world boxes). */
 snapBodies?():readonly MoveSnapBody[];
 /** Optional extra 3D snap targets (e.g. visible construction guide points and crossings). */
 snapAxisExtras?():readonly AxisSnapTarget[];
 /** Whether snapping is enabled in the view (defaults to true). */
 readonly snapping?:boolean;
 /** Show or clear a 3D guide line while a tool arrow snaps. */
 showSnapGuide?(line:readonly [Vec3,Vec3]|undefined):void;
}
export interface ToolHandleOptions {
 readonly view:HandleView;
 readonly label:string;
 readonly unit:string;
 value():number;
 /** After a value that does not fit: the last one that did. The arrow waits there, to be pulled on from it. */
 rest?():number|undefined;
 /** Short word before the number: the axis the arrow runs along. */
 readonly prefix?:string;
 readonly min:number;readonly max:number;
 spots():readonly HandleSpot[];
 /** The value while it is dragged, then once more when the drag ends. */
 drag(value:number,done:boolean):void;
 /** The drag was given up (Escape, a lost pointer): the value from before it. */
 cancelled(value:number):void;
 /** Text typed into the number; throws when it is no value. */
 type(text:string):void;
 /** Space the handle keeps clear of at the view's edges, and boxes in the view it must not cover. */
 inset?():{left:number;top:number;right:number;bottom:number;boxes?:readonly {left:number;top:number;right:number;bottom:number}[]};
 /** How far (px) the arrow stands from its point at rest, when several arrows share one point; else ARROW_PX. */
 reach?():number;
}
/** Distance (px) of the arrow from its point and of the number from the arrow; the arrow's size. */
export const ARROW_PX=54;
const GAP_PX=8,TARGET_PX=44;
const MAX_DEGREES_PER_PX=.4;

/** Rounding step for pulling or nudging a tool handle: finer steps for small values (< 2 mm drag, < 1 mm nudge). */
export function handleStep(scale:number,value:number,fine:boolean,nudge=false):number{
 if(nudge){
  const small=Math.abs(value)>0&&Math.abs(value)<1;
  if(fine)return small?.001:.01;
  return roundStep(Math.abs(value)*.1,small?.01:.1);
 }
 const small=Math.abs(value)>0&&Math.abs(value)<2;
 const floor=fine?(small?.001:.01):(small?.01:.1);
 const raw=5*scale*(fine?.1:1);
 const capped=small?Math.min(raw,Math.max(floor,Math.abs(value)*(fine?.05:.2))):raw;
 return roundStep(capped,floor);
}

export function mountToolHandle(parent:HTMLElement,options:ToolHandleOptions){
 const {view}=options,ns='http://www.w3.org/2000/svg';
 const layer=document.createElement('div');layer.className='tool-handle-layer';
 const svg=document.createElementNS(ns,'svg'),lead=document.createElementNS(ns,'line'),dot=document.createElementNS(ns,'circle');dot.setAttribute('r','4');svg.append(lead,dot);
 const knob=document.createElement('button');knob.type='button';knob.className='tool-handle';knob.setAttribute('role','slider');knob.setAttribute('aria-label',options.label);knob.title=t('Drag, or use the arrow keys. Shift: fine');
 knob.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12h20M7 7l-5 5 5 5M17 7l5 5-5 5"/></svg>';
 const bubble=document.createElement('label');bubble.className='tool-handle-number';
 const input=document.createElement('input');input.type='text';input.inputMode='decimal';input.autocomplete='off';input.setAttribute('aria-label',`${options.label} (${options.unit})`);
 const unit=document.createElement('span');unit.textContent=options.unit;if(options.prefix){const prefix=document.createElement('b');prefix.textContent=options.prefix;prefix.dataset.axis=options.prefix;bubble.append(prefix);}bubble.append(input,unit);
 const snapBadge=document.createElement('span');snapBadge.className='tool-handle-snap';snapBadge.hidden=true;
 layer.append(svg,knob,bubble,snapBadge);parent.append(layer);
 let held:{px?:readonly [number,number];id:number;x:number;y:number;from:number;before:number;axis:readonly [number,number];scale:number;value:number;precision:ReturnType<typeof precisionTracker>;snapTargets?:readonly AxisSnapTarget[]}|undefined;
 let current:HandleSpot|undefined,axis:readonly [number,number]=[0,1],snapLabelText='';
 function clearSnap(){snapLabelText='';snapBadge.hidden=true;delete layer.dataset.snap;view.showSnapGuide?.(undefined);}
 const editing=()=>(layer.getRootNode() as Document|ShadowRoot).activeElement===input;
 /** How much the value changes per pixel pulled: as the model moves, but for angles never too fast for a finger. */
 const gain=(spot:HandleSpot)=>{if(spot.on){const at=screen(spot);return at?.perPx??view.scaleAt(spot.on(options.value()));}const own=view.scaleAt(spot.at)*(spot.perMm??1);return spot.perMm===undefined||options.unit!=='°'?own:Math.min(own,MAX_DEGREES_PER_PX);};
 /** The value whose place on the screen is `px` along the arrow from where the drag began: exact in perspective too. */
 function pulled(px:number):number{
  const from=held!,spot=current!,linear=from.from+px*from.scale;if(!spot.on||!from.px)return linear;
  const reach=(value:number)=>{const at=view.project(spot.on!(value));return at&&(at[0]-from.px![0])*from.axis[0]+(at[1]-from.px![1])*from.axis[1];};
  let low=options.min,high=options.max;const a=reach(low),b=reach(high);if(a===undefined||b===undefined||b-a<20)return linear;
  if(px<=a)return low;if(px>=b)return high;
  for(let i=0;i<40;i++){const middle=(low+high)/2,at=reach(middle);if(at===undefined)return linear;if(at<px)low=middle;else high=middle;}
  return (low+high)/2;
 }
 const tidy=(value:number)=>Number(value.toFixed(4))+0;
 /** On the screen: where the point is and which way the arrow pulls. Seen end-on it pulls downwards. */
 function screen(spot:HandleSpot):{at:readonly [number,number];axis:readonly [number,number];perPx?:number}|undefined{
  if(spot.on){
   const value=held?.value??options.rest?.()??options.value(),point=spot.on(value),at=view.project(point);if(!at)return undefined;
   const step=60*view.scaleAt(point),to=view.project(spot.on(value+step));if(!to)return undefined;
   const dx=to[0]-at[0],dy=to[1]-at[1],length=Math.hypot(dx,dy);
   return {at,axis:length<9?[0,1]:[dx/length,dy/length],perPx:step/Math.max(9,length)};
  }
  const at=view.project(spot.at);if(!at)return undefined;
  const reach=60*view.scaleAt(spot.at),to=view.project([0,1,2].map(i=>spot.at[i]+spot.direction[i]*reach) as Vec3);if(!to)return undefined;
  const dx=to[0]-at[0],dy=to[1]-at[1],length=Math.hypot(dx,dy);
  return {at,axis:length<9?[0,1]:[dx/length,dy/length]};
 }
 /** `look`: find out what can be seen from here, which takes a ray through every body; without, the spot is kept. */
 function choose(look:boolean):HandleSpot|undefined{
  // Keep the spot while it can be seen, so the handle does not jump about when the view turns.
  const spots=options.spots(),same=current&&spots.find(spot=>spot.at.every((v,i)=>v===current!.at[i]));
  if(same&&(!look||view.visible(same.at)))return same;
  // Seen from the side an arrow says most; one that points at the eye is taken only when there is no other.
  const turned=(spot:HandleSpot)=>{const at=view.project(spot.at),to=view.project(spot.at.map((v,i)=>v+spot.direction[i]*60*view.scaleAt(spot.at)) as Vec3);return at&&to?Math.hypot(to[0]-at[0],to[1]-at[1])/60:0;};
  const seen=spots.filter(spot=>view.visible(spot.at)),clear=seen.find(spot=>turned(spot)>.35);
  return clear??seen.sort((a,b)=>turned(b)-turned(a))[0]??same??spots[0];
 }
 function update(look=true){
  if(!held)current=choose(look);
  const place=current&&screen(current);
  layer.hidden=!place;if(!place||!current)return;
  if(!held)axis=place.axis;
  const {width,height}=view.size,inset=options.inset?.()??{left:0,top:0,right:0,bottom:0},value=options.value();
  const moved=(held?value:options.rest?.()??value)/gain(current),half=TARGET_PX/2+4;
  const clamp=(x:number,y:number,halfW=half,halfH=half):[number,number]=>{
   const at:[number,number]=[Math.max(inset.left+halfW,Math.min(width-inset.right-halfW,x)),Math.max(inset.top+halfH,Math.min(height-inset.bottom-halfH,y))];
   // Out of a control's box sideways, towards the middle of the view.
   for(const box of inset.boxes??[])if(at[0]+halfW>box.left&&at[0]-halfW<box.right&&at[1]+halfH>box.top&&at[1]-halfH<box.bottom)at[0]=(box.left+box.right)/2<width/2?box.right+halfW:box.left-halfW;
   return at;
  };
  const reach=options.reach?.()??ARROW_PX,knobAt=clamp(...(current.on?[place.at[0],place.at[1]] as const:[place.at[0]+axis[0]*(moved-reach),place.at[1]+axis[1]*(moved-reach)] as const));
  // The number goes beyond the arrow, away from the model; where that has no room, to the side that covers least of
  // what the tool works on: never back along the arrow unless nothing else is left.
  const w=bubble.offsetWidth/2,h=bubble.offsetHeight/2,wide=w+TARGET_PX/2+GAP_PX,high=h+TARGET_PX/2+GAP_PX;
  const ways=[[-axis[0],-axis[1]],[0,-1],[-1,0],[1,0],[0,1]].map(([x,y],order)=>({x,y,order,back:x*axis[0]+y*axis[1]})).sort((a,b)=>a.order===0?-1:b.order===0?1:a.back-b.back);
  let numberAt:[number,number]=knobAt;
  for(const {x,y} of ways){
   const apart=Math.min(wide/Math.max(1e-6,Math.abs(x)),high/Math.max(1e-6,Math.abs(y))),wanted=[knobAt[0]+x*apart,knobAt[1]+y*apart],found=clamp(wanted[0],wanted[1],w+4,h+4);
   numberAt=found;if(Math.abs(found[0]-knobAt[0])>=wide-1||Math.abs(found[1]-knobAt[1])>=high-1)break;
  }
  knob.style.transform=`translate(${knobAt[0]-TARGET_PX/2}px,${knobAt[1]-TARGET_PX/2}px)`;
  (knob.firstElementChild as SVGElement).style.transform=`rotate(${Math.atan2(axis[1],axis[0])}rad)`;
  bubble.style.left=`${numberAt[0]}px`;bubble.style.top=`${numberAt[1]}px`;
  if(snapLabelText){snapBadge.textContent=snapLabelText;snapBadge.hidden=false;snapBadge.style.left=`${numberAt[0]}px`;snapBadge.style.top=`${Math.max(inset.top+16,numberAt[1]-h-18)}px`;}
  else snapBadge.hidden=true;
  for(const [name,number] of [['x1',place.at[0]],['y1',place.at[1]],['x2',knobAt[0]],['y2',knobAt[1]]] as const)lead.setAttribute(name,String(number));
  svg.style.display=current.on?'none':'';
  dot.setAttribute('cx',String(place.at[0]));dot.setAttribute('cy',String(place.at[1]));
  knob.setAttribute('aria-valuenow',String(tidy(value)));knob.setAttribute('aria-valuetext',withUnit(tidy(value),options.unit));
  if(!editing()){input.value=String(tidy(value));input.style.width=`${Math.max(1,input.value.length)+.6}ch`;}
 }
 const fine=(event:{shiftKey:boolean})=>view.fine||event.shiftKey;
 const snap=(value:number,step:number)=>tidy(Math.max(options.min,Math.min(options.max,Math.round(value/step)*step)));
 knob.onpointerdown=event=>{
  if(event.button!==0||held||!current)return;event.preventDefault();event.stopPropagation();
  knob.focus({preventScroll:true});knob.setPointerCapture(event.pointerId);
  const snapTargets=options.unit==='mm'&&(current.perMm??1)===1&&view.snapBodies?bodiesAxisTargets(view.snapBodies(),view.snapAxisExtras?.()):undefined;
  const began=options.rest?.()??options.value(),px=current.on&&view.project(current.on(began));
  held={...(px?{px}:{}),id:event.pointerId,x:event.clientX,y:event.clientY,from:options.rest?.()??options.value(),before:options.value(),axis,scale:gain(current),value:options.value(),precision:precisionTracker([0,0,0]),snapTargets};
  layer.dataset.dragging='true';
 };
 knob.onpointermove=event=>{
  if(held?.id!==event.pointerId)return;event.preventDefault();
  const along=((event.clientX-held.x)*held.axis[0]+(event.clientY-held.y)*held.axis[1]),[travel]=held.precision.sample([along,0,0],fine(event));
  // Steps of at least 5 px, so a finger can hold a round value, and finer for small values (P13b).
  const step=handleStep(held.scale,held.from,fine(event)),raw=pulled(travel);
  let value:number;
  if(held.snapTargets&&current){
   const hit=snapAlongAxis(raw,current.at,current.direction,held.snapTargets,{tolerance:(fine(event)?1:10)*held.scale,step,min:options.min,max:options.max,off:event.altKey||view.snapping===false});
   value=tidy(hit.value);
   if(hit.reason!=='step'){snapLabelText=hit.label;layer.dataset.snap=hit.reason;view.showSnapGuide?.(hit.guide);}
   else clearSnap();
  }else value=snap(raw,step);
  if(value!==held.value){held.value=value;options.drag(value,false);}
  update();
 };
 function end(commit:boolean){
  const was=held;if(!was)return;held=undefined;delete layer.dataset.dragging;clearSnap();
  if(knob.hasPointerCapture(was.id))knob.releasePointerCapture(was.id);
  if(!commit)options.cancelled(was.before);else if(was.value!==was.before)options.drag(was.value,true);
  update();
 }
 knob.onpointerup=event=>{if(held?.id===event.pointerId){event.preventDefault();end(true);}};
 knob.onpointercancel=()=>end(false);knob.onlostpointercapture=()=>end(false);
 /** One round step up or down, as the arrow keys do. */
 function nudge(direction:number,small=false){
  const value=options.value(),step=handleStep(0,value,small,true);
  options.drag(snap(Math.abs(value/step-Math.round(value/step))<1e-6?value+direction*step:direction>0?Math.ceil(value/step)*step:Math.floor(value/step)*step,step),true);update();
 }
 knob.onkeydown=event=>{
  const direction=event.key==='ArrowUp'||event.key==='ArrowRight'?1:event.key==='ArrowDown'||event.key==='ArrowLeft'?-1:0;
  if(direction){event.preventDefault();event.stopPropagation();nudge(direction,fine(event));}
 };
 function take(){
  const text=input.value.trim();if(text===String(tidy(options.value())))return false;
  try{options.type(text);input.removeAttribute('aria-invalid');return true;}catch{input.setAttribute('aria-invalid','true');return true;}
 }
 input.onfocus=()=>{input.select();};
 input.onblur=()=>{take();input.removeAttribute('aria-invalid');update();};
 input.onkeydown=event=>{
  if(fineNumberKeys(input,event)){event.stopPropagation();return;}
  if(event.key==='Enter'&&take()){event.preventDefault();event.stopPropagation();if(!input.hasAttribute('aria-invalid'))knob.focus({preventScroll:true});}
  else if(event.key==='Escape'&&input.value!==String(tidy(options.value()))){event.preventDefault();event.stopPropagation();input.value=String(tidy(options.value()));input.removeAttribute('aria-invalid');knob.focus({preventScroll:true});}
 };
 // The arrow follows every frame; whether its edge has gone behind something is looked at once the view rests.
 let resting:ReturnType<typeof setTimeout>|undefined;
 const unsubscribe=view.onDraw(()=>{update(false);clearTimeout(resting);resting=setTimeout(update,120);});update();
 return {
  update:()=>update(),nudge,
  get dragging(){return !!held;},
  cancel:()=>end(false),
  focus(){knob.focus({preventScroll:true});},
  /** Start typing the number, with a first character when a digit was pressed in the view. */
  edit(first?:string){input.focus({preventScroll:true});if(first!==undefined){input.value=first;input.setSelectionRange(first.length,first.length);}},
  set state(value:'preview'|'exact'|'failed'){layer.dataset.state=value;},
  dispose(){clearTimeout(resting);held=undefined;clearSnap();unsubscribe();layer.remove();},
 };
}
