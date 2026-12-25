// SPDX-License-Identifier: BSD-3-Clause
import * as T from 'three';
import {dimensionLabel} from './resize-label-layout.js';
import {t} from '@brickwright/cad-core';
import type {Vec3} from '@brickwright/cad-core';
import {toolIcon} from './icons.js';
import {TOUCH_SLOP_PX} from './vendor/touch-gestures.js';
import {precisionTracker,fineNumberKeys} from './precision.js';
import {resizeSelection,resizeToDimension} from './resize-math.js';
import type {ResizeFrame,ResizeResult,ResizeSigns} from './resize-math.js';
interface Options {frame:()=>ResizeFrame|undefined;project:(p:T.Vector3)=>[number,number,number];ray:(x:number,y:number)=>T.Ray;camera:()=>T.Camera;grid:()=>number;fine:()=>boolean;begin:()=>void;preview:(r:ResizeResult)=>void;commit:(r:ResizeResult)=>void;cancel:()=>void;error:(e:unknown)=>void;
 /** Release the linked edges of Cubes, so that they resize like a Box. */
 unlink:(ids:readonly string[])=>void;
 /** A dimension was entered or left with the keyboard: the view takes the keys again. */
 leaveField:()=>void;
 /** A handle was tapped, not dragged: the tap is meant for the body under it. */
 tap?:(at:{x:number;y:number;pointer:string})=>void}
/** A size as it is written beside the body: two decimals, more only where a small one would lose its digits. */
export const sizeLabel=(mm:number)=>String(Number(Math.abs(mm)<1?mm.toPrecision(2):mm.toFixed(2)));
const fullSize=(mm:number)=>String(Number(mm.toFixed(5)));
export function mountResizeControls(parent:HTMLElement,o:Options){
 const panel=document.createElement('section');panel.className='resize-controls';panel.setAttribute('aria-label',t('Resize selection'));parent.append(panel);
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.classList.add('resize-guides');panel.append(svg);
 const tools=document.createElement('div');tools.className='resize-options';panel.append(tools);let locked=false,centered=false,alt=false;
 const lock=document.createElement('button'),center=document.createElement('button');for(const [button,label]of [[lock,'Keep proportions'],[center,'Resize about center']]as const){button.type='button';button.append(toolIcon(label)!);button.setAttribute('aria-label',t(label));button.title=t(label);tools.append(button);}
 lock.onclick=()=>{if(displayed?.linkedCubes){try{o.unlink(displayed.ids);locked=false;}catch(error){o.error(error);}}else locked=!locked;update();};center.onclick=()=>{centered=!centered;update();};
 const definitions:{name:string;signs:ResizeSigns;corner?:boolean}[]=[...[-1,1].flatMap(x=>[-1,1].map(y=>({name:`X${x<0?'-':'+'} Y${y<0?'-':'+'}`,signs:[x,y,0] as ResizeSigns,corner:true}))),{name:'X-',signs:[-1,0,0]},{name:'X+',signs:[1,0,0]},{name:'Y-',signs:[0,-1,0]},{name:'Y+',signs:[0,1,0]},{name:'Z+',signs:[0,0,1]}];
 let drag:{id:number;x:number;y:number;button:HTMLButtonElement;frame:ResizeFrame;signs:ResizeSigns;plane:T.Plane;start:T.Vector3;precision:ReturnType<typeof precisionTracker>;result?:ResizeResult;invalid?:unknown}|undefined;
 let displayed:ResizeFrame|undefined;
 const world=(f:ResizeFrame,p:readonly number[])=>new T.Vector3(...p as Vec3).applyQuaternion(f.rotation).add(new T.Vector3(...f.center));
 const handles=definitions.map(def=>{const b=document.createElement('button');b.type='button';b.className='resize-handle'+(def.corner?' corner':'');b.setAttribute('aria-label',t`Resize ${def.name}`);b.title=t('Drag to resize · Shift: proportions · Alt: center · Ctrl/⌘: fine');panel.append(b);
  b.onpointerdown=e=>{if(e.button!==0||!displayed||drag)return;e.preventDefault();e.stopPropagation();const f=displayed,signs=[...def.signs] as [number,number,number],axes=[0,1,2].map(i=>new T.Vector3(i===0?1:0,i===1?1:0,i===2?1:0).applyQuaternion(f.rotation)),point=world(f,f.size.map((v,i)=>signs[i]?signs[i]*v/2:i===2?-v/2:0)),view=o.camera().getWorldDirection(new T.Vector3());let normal:T.Vector3;
   if(def.corner&&Math.abs(view.dot(axes[2]))>.08)normal=axes[2];else{const candidates=[0,1,2].filter(i=>signs[i]),axis=candidates.reduce((a,i)=>Math.abs(view.dot(axes[i]))<Math.abs(view.dot(axes[a]))?i:a,candidates[0]);for(let i=0;i<3;i++)if(i!==axis)signs[i]=0;normal=view.clone().addScaledVector(axes[axis],-view.dot(axes[axis]));if(normal.lengthSq()<1e-8)return;normal.normalize();}
   const plane=new T.Plane().setFromNormalAndCoplanarPoint(normal,point),start=o.ray(e.clientX,e.clientY).intersectPlane(plane,new T.Vector3());if(!start)return;
   try{o.begin();drag={id:e.pointerId,x:e.clientX,y:e.clientY,button:b,frame:f,signs,plane,start,precision:precisionTracker([0,0,0])};b.setPointerCapture(e.pointerId);panel.dataset.dragging='true';delete panel.dataset.valid;move(e);}catch(error){o.error(error);}
  };
  const move=(e:PointerEvent)=>{if(!drag||e.pointerId!==drag.id)return;e.preventDefault();e.stopPropagation();const p=o.ray(e.clientX,e.clientY).intersectPlane(drag.plane,new T.Vector3());if(!p)return;const fine=o.fine()||e.ctrlKey||e.metaKey,travel=drag.precision.sample(p.sub(drag.start).applyQuaternion(drag.frame.rotation.clone().invert()).toArray(),fine);try{const r=resizeSelection(drag.frame,drag.signs,travel,{grid:o.grid(),uniform:locked||e.shiftKey,center:centered||e.altKey,fine});drag.result=r;drag.invalid=undefined;displayed=r.frame;panel.dataset.valid='true';o.preview(r);}catch(error){drag.invalid=error;panel.dataset.valid='false';}};
  b.onpointermove=move;b.onpointerup=e=>{if(drag?.id!==e.pointerId)return;e.preventDefault();e.stopPropagation();const tapped=Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<=TOUCH_SLOP_PX;finish(tapped);if(tapped)o.tap?.({x:e.clientX,y:e.clientY,pointer:e.pointerType});};b.onpointercancel=()=>finish(true);b.onlostpointercapture=()=>{if(drag)finish(true);};return b;});
 function finish(cancel:boolean){if(!drag)return;const d=drag;drag=undefined;delete panel.dataset.dragging;delete panel.dataset.valid;if(d.button.hasPointerCapture(d.id))d.button.releasePointerCapture(d.id);try{if(cancel||d.invalid||!d.result||d.result.factors.every(v=>Math.abs(v-1)<1e-12)){displayed=undefined;o.cancel();}else{displayed=d.result.frame;o.commit(d.result);}if(d.invalid&&!cancel)o.error(d.invalid);}catch(error){displayed=undefined;o.cancel();o.error(error);}update();}
 const dimensions=['X','Y','Z'].map((axis,i)=>{const line=document.createElementNS(ns,'line');svg.append(line);const input=document.createElement('input');input.type='number';input.min='.001';input.step='.1';input.className='resize-number';input.setAttribute('aria-label',t`Resize ${axis} (mm)`);input.title=t`Size ${axis} (mm)`;panel.append(input);
  // On the model a size is short; to change it, it is there in full. The browser does not always tell of a change
  // after that, so what is there on leaving is compared with what was there on coming.
  let entered='';input.onfocus=()=>{const size=displayed?.size[i];if(size!==undefined&&!drag){if(input.value!==fullSize(size))input.value=fullSize(size);input.select();}entered=input.value;};input.onblur=()=>{enter();update();};
  // Taking it over may shorten what is written here already: that is no new entry.
  const enter=()=>{if(!displayed||drag||input.value===entered)return;take();entered=input.value;},take=()=>{if(!displayed)return;try{const r=resizeToDimension(displayed,i,Number(input.value),{uniform:locked,center:centered||alt});if(r.factors.every(v=>Math.abs(v-1)<1e-12)){update();return;}o.begin();o.preview(r);o.commit(r);}catch(error){o.cancel();o.error(error);}update();};input.onchange=enter;input.onkeydown=e=>{e.stopPropagation();if(fineNumberKeys(input,e))return;if(e.key==='Enter'){e.preventDefault();input.blur();o.leaveField();}if(e.key==='Escape'){e.preventDefault();input.value=entered=displayed?fullSize(displayed.size[i]):'';input.blur();o.leaveField();}};
  return {input,line};});
 const edges=Array.from({length:12},()=>{const line=document.createElementNS(ns,'line');line.classList.add('resize-box-edge');svg.append(line);return line;});
 function update(){const f=drag?(displayed??drag.frame):o.frame();displayed=f;panel.hidden=!f;if(!f)return;lock.setAttribute('aria-pressed',String(locked||f.uniformOnly));lock.disabled=f.uniformOnly&&!f.linkedCubes;center.setAttribute('aria-pressed',String(centered));
  const middle=o.project(new T.Vector3(...f.center)),corners=Array.from({length:8},(_,i)=>o.project(world(f,f.size.map((v,j)=>(i&(1<<j)?1:-1)*v/2))));let edge=0;for(let i=0;i<8;i++)for(let j=0;j<3;j++)if(!(i&(1<<j))){const a=corners[i],b=corners[i|(1<<j)],line=edges[edge++];line.setAttribute('x1',String(a[0]));line.setAttribute('y1',String(a[1]));line.setAttribute('x2',String(b[0]));line.setAttribute('y2',String(b[1]));}
  const view=o.camera().getWorldDirection(new T.Vector3()),axisVisible=(i:number)=>Math.abs(view.dot(new T.Vector3(i===0?1:0,i===1?1:0,i===2?1:0).applyQuaternion(f.rotation)))<.995;
  handles.forEach((b,i)=>{const s=definitions[i].signs,p=o.project(world(f,f.size.map((v,j)=>s[j]?s[j]*v/2:j===2?-v/2:0))),visible=(s.filter(Boolean).length>1||axisVisible(s.findIndex(Boolean)))&&p[2]>=-1&&p[2]<=1&&p[0]>8&&p[0]<parent.clientWidth-8&&p[1]>8&&p[1]<parent.clientHeight-44;b.hidden=!visible;b.style.left=`${p[0]}px`;b.style.top=`${p[1]}px`;});
  const footprint={left:Math.min(...corners.map(p=>p[0])),right:Math.max(...corners.map(p=>p[0])),top:Math.min(...corners.map(p=>p[1])),bottom:Math.max(...corners.map(p=>p[1]))},toolX=Math.max(4,Math.min(parent.clientWidth-74,footprint.right-70)),toolY=Math.max(4,footprint.top-42);tools.style.left=`${toolX}px`;tools.style.top=`${toolY}px`;
  const occupied=[{left:toolX,top:toolY,right:toolX+64,bottom:toolY+28}];
  dimensions.forEach(({input,line},i)=>{input.readOnly=!!drag;if((input.getRootNode() as Document|ShadowRoot).activeElement!==input||drag)input.value=sizeLabel(f.size[i]);const width=Math.max(36,Math.min(82,input.value.length*7+12));input.style.width=`${width}px`;
   const others=[0,1,2].filter(j=>j!==i),choices=Array.from({length:4},(_,mask)=>{const a=f.size.map(v=>-v/2);others.forEach((j,k)=>a[j]=(mask&(1<<k)?1:-1)*f.size[j]/2);const b=[...a];b[i]=f.size[i]/2;const p=o.project(world(f,a)),q=o.project(world(f,b));return {a,p,q,score:Math.hypot((p[0]+q[0])/2-middle[0],(p[1]+q[1])/2-middle[1])};}).filter(c=>i===2||c.a[2]<0).sort((a,b)=>b.score-a.score),layout=axisVisible(i)?dimensionLabel(choices,footprint,{width:parent.clientWidth,height:parent.clientHeight},occupied,width):undefined;
   input.hidden=!layout;line.style.display=layout?'':'none';if(!layout)return;occupied.push(layout.rect);input.style.left=`${layout.x}px`;input.style.top=`${layout.y}px`;line.setAttribute('x1',String(layout.p[0]));line.setAttribute('y1',String(layout.p[1]));line.setAttribute('x2',String(layout.q[0]));line.setAttribute('y2',String(layout.q[1]));
  });
 }
 const keys=(e:KeyboardEvent)=>{alt=e.altKey;if(e.key==='Escape'&&drag){e.preventDefault();e.stopPropagation();finish(true);}};window.addEventListener('keydown',keys,true);window.addEventListener('keyup',keys,true);const blur=()=>{alt=false;finish(true);};window.addEventListener('blur',blur);
 return {update,get active(){return !!drag;},cancel:()=>finish(true),dispose(){finish(true);window.removeEventListener('keydown',keys,true);window.removeEventListener('keyup',keys,true);window.removeEventListener('blur',blur);panel.remove();}};
}
