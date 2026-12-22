// SPDX-License-Identifier: BSD-3-Clause
// The sides of the view that its tool bars are docked to. Each bar has a grip: drag it to another side
// (or focus it and press an arrow key) and the bar turns to lie along that side. Where a bar is, is a
// view preference: it is kept in this browser and never in the model.
import {t} from '@brickwright/cad-core';
import {iconButton} from './icons.js';

export type DockSide='left'|'top'|'right'|'bottom';
const SIDES:readonly DockSide[]=['left','top','right','bottom'];
const key=(name:string)=>`crispcad.bar.${name}`;
const read=(name:string):DockSide=>{try{const v=globalThis.localStorage?.getItem(key(name));return SIDES.find(side=>side===v)??'left';}catch{return 'left';}};
const write=(name:string,side:DockSide)=>{try{globalThis.localStorage?.setItem(key(name),side);}catch{/* Not kept in a private window. */}};

/** The side of the box that a point lies nearest to, measured against the box's own proportions. */
export function nearestSide(box:{left:number;top:number;width:number;height:number},x:number,y:number):DockSide{
 const u=(x-box.left)/box.width,v=(y-box.top)/box.height,far:[DockSide,number][]=[['left',u],['top',v],['right',1-u],['bottom',1-v]];
 return far.reduce((best,next)=>next[1]<best[1]?next:best)[0];
}

export function mountBarDock(host:HTMLElement,moved:()=>void){
 const docks=new Map(SIDES.map(side=>{const dock=document.createElement('div');dock.className='bar-dock';dock.dataset.side=side;host.append(dock);return [side,dock] as const;}));
 const order:HTMLElement[]=[];
 function put(bar:HTMLElement,side:DockSide){
  bar.dataset.dock=side;bar.setAttribute('aria-orientation',side==='left'||side==='right'?'vertical':'horizontal');
  // Bars on one side keep the order they were made in.
  docks.get(side)!.append(...order.filter(other=>other.dataset.dock===side));
 }
 // Bars that do not fit above each other stand side by side, so that none hides its last buttons.
 const fit=()=>{for(const side of ['left','right'] as const){const dock=docks.get(side)!,shown=[...dock.children].filter(bar=>!(bar as HTMLElement).hidden);dock.toggleAttribute('data-beside',shown.reduce((sum,bar)=>sum+bar.scrollHeight+10,-8)>dock.clientHeight);}};
 const sizes=typeof ResizeObserver==='undefined'?undefined:new ResizeObserver(fit);sizes?.observe(host);
 return {
  dispose(){sizes?.disconnect();},
  add(bar:HTMLElement,name:string){
   order.push(bar);
   const grip=iconButton('Move bar',t('Move this bar to another side'),undefined,'bar-grip');bar.prepend(grip);
   const move=(side:DockSide)=>{if(side===bar.dataset.dock)return;put(bar,side);write(name,side);moved();};
   grip.addEventListener('keydown',event=>{
    const side=({ArrowLeft:'left',ArrowUp:'top',ArrowRight:'right',ArrowDown:'bottom'} as Record<string,DockSide>)[event.key];if(!side)return;
    event.preventDefault();event.stopPropagation();move(side);grip.focus();
   });
   grip.addEventListener('pointerdown',event=>{
    if(event.button)return;event.preventDefault();event.stopPropagation();grip.setPointerCapture(event.pointerId);
    const before=bar.dataset.dock as DockSide;let to=before;host.dataset.docking=to;
    const follow=(e:PointerEvent)=>{to=nearestSide(host.getBoundingClientRect(),e.clientX,e.clientY);host.dataset.docking=to;};
    const end=(e:PointerEvent)=>{grip.removeEventListener('pointermove',follow);grip.removeEventListener('pointerup',end);grip.removeEventListener('pointercancel',end);delete host.dataset.docking;if(e.type==='pointerup')move(to);};
    grip.addEventListener('pointermove',follow);grip.addEventListener('pointerup',end);grip.addEventListener('pointercancel',end);
   });
   put(bar,read(name));sizes?.observe(bar);
  },
 };
}
