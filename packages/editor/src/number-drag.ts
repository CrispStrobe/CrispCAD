// SPDX-License-Identifier: BSD-3-Clause
// Change a number by dragging sideways on its field, with a mouse, a pen or a finger. A click still puts
// the cursor in it. Shift moves ten times finer; Escape puts the old value back.
import {precisionTracker} from './precision.js';

const START=5,PIXELS=4;
/** A step that suits the size of a value: about a hundredth of it, 1, 2 or 5 of a power of ten. */
export function dragStep(value:number):number{
 const size=Math.abs(value)/100;if(!(size>0))return .1;
 const ten=10**Math.floor(Math.log10(size)),part=size/ten;return Math.min(10,Math.max(.01,ten*(part<1.5?1:part<3.5?2:5)));
}
export interface NumberDragOptions{
 /** The number in the field now, or undefined when it holds no plain number (a formula). */
 read():number|undefined;
 show(value:number):void;
 /** While it moves; undefined when the drag was given up. */
 preview?(value:number|undefined):void;
 commit(value:number):void;
 readonly min?:number;readonly max?:number;
}
export function dragNumber(target:HTMLElement,options:NumberDragOptions){
 target.classList.add('number-drag');
 target.addEventListener('pointerdown',event=>{
  const start=options.read();
  if(event.button||start===undefined||document.activeElement===target&&event.pointerType==='mouse')return;
  const step=dragStep(start),digits=Math.max(0,-Math.floor(Math.log10(step))),x=event.clientX,y=event.clientY;let moving=false,value=start,travel=precisionTracker([0]);
  const move=(e:PointerEvent)=>{
   if(e.pointerId!==event.pointerId)return;
   if(!moving){
    const dx=Math.abs(e.clientX-x),dy=Math.abs(e.clientY-y);
    if(dy>START&&dy>dx){end();return;}
    if(dx<START)return;
    moving=true;target.setPointerCapture(e.pointerId);target.dataset.dragging='';target.blur();travel=precisionTracker([e.clientX-x]);
   }
   e.preventDefault();
   const [way]=travel.sample([e.clientX-x],e.shiftKey),fine=e.shiftKey?1:0;
   value=Number((start+Math.round(way/PIXELS*(fine?10:1))/(fine?10:1)*step).toFixed(digits+fine));
   if(options.min!==undefined)value=Math.max(options.min,value);if(options.max!==undefined)value=Math.min(options.max,value);
   options.show(value);options.preview?.(value);
  };
  const up=(e:PointerEvent)=>{if(e.pointerId!==event.pointerId)return;const was=moving;end();if(!was)return;e.preventDefault();if(e.type==='pointerup'&&value!==start)options.commit(value);else giveUp();};
  const giveUp=()=>{options.show(start);options.preview?.(undefined);};
  const escape=(e:KeyboardEvent)=>{if(e.key!=='Escape'||!moving)return;e.preventDefault();e.stopPropagation();end();giveUp();};
  const end=()=>{
   window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up);window.removeEventListener('keydown',escape,true);
   if(moving){delete target.dataset.dragging;target.addEventListener('click',e=>e.preventDefault(),{once:true,capture:true});setTimeout(()=>target.blur());}moving=false;
  };
  window.addEventListener('pointermove',move,{passive:false});window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);window.addEventListener('keydown',escape,true);
 });
}
